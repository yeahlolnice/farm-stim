#!/usr/bin/env node
// Sprout Rush pacing simulator. Usage: node tools/sim.js [engaged|casual] [hours] [-v]
// Greedy buyer on top of data.js formulas. See header comments for the throughput model.
'use strict';
const D = require('../data.js');

const args = process.argv.slice(2);
const scenario = args.find((a) => a === 'engaged' || a === 'casual') || 'engaged';
const HOURS = Number(args.find((a) => /^\d+$/.test(a))) || 72;
const VERBOSE = args.includes('-v');
const NOPRESTIGE = args.includes('-np');

// ---- model constants -------------------------------------------------------------
const WALK_PX = 1.2 * D.TILE;      // average walk per farmhand cycle
const PLAYER_HPS = 0.75;           // harvests/s of an actively tapping player (1.5 actions/s: plant+harvest)
const MIN = 60, HR = 3600;
const MIN_RUN = 25 * MIN, STALL = 180, MIN_GAIN = 5, PRESTIGE_MULT = 0.5; // prestige heuristic knobs
const OPP_WAIT = 60, OPP_RATIO = 0.01; // opportunistic cheap buys while saving

// Sessions: [startSec, lengthSec]. First run is one long session, then a daily rhythm.
function makeSessions() {
  const s = [[0, 120 * MIN]];
  const days = Math.ceil(HOURS / 24);
  const pat = scenario === 'engaged'
    ? [[8, 30], [13, 20], [19, 90]]      // [hour of day, minutes]
    : [[8, 15], [20, 40]];
  for (let d = 0; d < days; d++) for (const [h, m] of pat) {
    const st = d * 24 * HR + h * HR;
    if (st >= 150 * MIN && st < HOURS * HR) s.push([st, m * MIN]);
  }
  return s;
}
// How much of the time inside a session the player is hands-on (tapping): decays after 20 min.
const actAt = (tIn, first) => (tIn < 20 * MIN ? 1 : first ? 0.5 : 0.5);

// ---- state ------------------------------------------------------------------------
function zeroUpg() { const o = {}; for (const u of D.UPGRADES) o[u.id] = 0; return o; }
function zeroPerk() { const o = {}; for (const p of D.PERKS) o[p.id] = 0; return o; }
const S = {
  t: 0, coins: 0, runCoins: 0, stars: 0, starsEarned: 0, prestiges: 0, runStart: 0,
  upg: zeroUpg(), perks: zeroPerk(),
  unlocked: Object.fromEntries(D.CROPS.map((c, i) => [c.id, i === 0])),
  harv: Object.fromEntries(D.CROPS.map((c) => [c.id, 0])),
};

// ---- throughput model -------------------------------------------------------------
function cropIncome(st, d, crop, act, workersOnly) {
  const T = crop.grow / d.growMult;
  const cycle = WALK_PX / (D.WORKER.walk * d.speed) + 2 * D.WORKER.action / d.speed;
  const wCap = d.hands / cycle;
  const pCap = workersOnly ? 0 : PLAYER_HPS * act;
  const hps = Math.min(d.plots / T, wCap + pCap);
  const base = crop.value * d.valueMult * (1 + d.goldChance * (D.GOLD.mult - 1)) * (1 + d.bumperChance);
  const mm = D.masteryMult(D.masteryLevel(st.harv[crop.id]));
  // projected: mastery after 10 more minutes of harvesting this crop (a player commits to the best seed)
  const mmP = D.masteryMult(D.masteryLevel(st.harv[crop.id] + hps * 600));
  return { hps, income: hps * base * mm, proj: hps * base * mmP, crop, wCap, plotCap: d.plots / T };
}
function best(st, act, workersOnly, view) {
  view = view || st;
  const d = D.derive(view.upg, view.perks);
  let b = null;
  for (const c of D.CROPS) {
    if (!view.unlocked[c.id]) continue;
    const r = cropIncome(st, d, c, act, workersOnly);
    if (!b || r.proj > b.proj) b = r;
  }
  b.d = d;
  return b;
}

// advance time in sub-steps, earning and accumulating mastery
function advance(dt, act, workersOnly) {
  let left = dt;
  while (left > 1e-9) {
    const step = Math.min(left, Math.max(1, Math.min(30, left / 4)));
    const r = best(S, act, workersOnly);
    S.coins += r.income * step; S.runCoins += r.income * step;
    S.harv[r.crop.id] += r.hps * step;
    S.t += step; left -= step;
  }
}

// ---- purchase options ------------------------------------------------------------
function view(st, changes) {
  const v = { upg: { ...st.upg }, perks: st.perks, unlocked: st.unlocked };
  for (const ch of changes) {
    if (ch.kind === 'upg') v.upg[ch.id] += 1;
    else if (ch.kind === 'crop') { v.unlocked = { ...v.unlocked, [ch.id]: true }; }
  }
  return v;
}
function optionsList() {
  const opts = [];
  for (const u of D.UPGRADES) {
    if (u.id === 'thumb') continue; // active-only; ignored in the pacing model
    const cost = D.upgradeCost(u, S.upg[u.id], 1);
    if (!isFinite(cost)) continue;
    if (u.id === 'expand' && D.derive(S.upg, S.perks).fieldStep >= D.FIELD_STEPS.length - 1) continue;
    opts.push({ kind: 'upg', id: u.id, cost, name: u.id + ' L' + (S.upg[u.id] + 1) });
  }
  const next = D.CROPS.find((c) => !S.unlocked[c.id]);
  if (next) opts.push({ kind: 'crop', id: next.id, cost: next.cost, name: 'UNLOCK ' + next.id });
  return opts;
}
function chooseBest(act, maxCost, minRatio) {
  const cur = best(S, act, false).proj;
  const opts = optionsList();
  const cands = [];
  for (const o of opts) {
    const g = best(S, act, false, view(S, [o])).proj - cur;
    cands.push({ first: o, cost: o.cost, gain: g });
  }
  // pairs (plateau lookahead), and triples of the same upgrade
  for (let i = 0; i < opts.length; i++) {
    for (let j = i + 1; j < opts.length; j++) {
      const a = opts[i], b = opts[j];
      const g = best(S, act, false, view(S, [a, b])).proj - cur;
      // only genuine synergies (each alone gives ~nothing but together they do); else the singles already cover it
      if (g <= (cands[i].gain + cands[j].gain) * 1.001 + 1e-9) continue;
      cands.push({ first: a.cost <= b.cost ? a : b, cost: a.cost + b.cost, gain: g });
    }
    const a = opts[i];
    if (a.kind === 'upg') {
      const g = best(S, act, false, view(S, [a, a, a])).proj - cur;
      if (cands[i].gain > 0) continue; // plateau lookahead only
      cands.push({ first: a, cost: D.upgradeCost(D.UPGRADE[a.id], S.upg[a.id], 3), gain: g });
    }
  }
  let bst = null;
  for (const c of cands) {
    if (!isFinite(c.cost) || c.gain <= 0) continue;
    if (maxCost !== undefined && (c.first.cost > maxCost || c.cost > maxCost * 4)) continue;
    const r = c.gain / c.cost;
    if (minRatio !== undefined && r < minRatio) continue;
    if (!bst || r > bst.r) bst = { ...c, r };
  }
  return bst;
}

// ---- perks / prestige --------------------------------------------------------------
function perkScore(id) {
  const def = D.PERK[id], L = S.perks[id];
  const cost = D.upgradeCost(def, L, 1);
  if (!isFinite(cost)) return { score: 0, cost };
  let w = 0;
  const d = D.derive(S.upg, S.perks);
  if (id === 'power') w = (1 + 0.25 * (L + 1)) / (1 + 0.25 * L) - 1;
  else if (id === 'soil') w = 0.7 * ((1 + 0.2 * (L + 1)) / (1 + 0.2 * L) - 1);
  else if (id === 'head') w = d.fieldStep >= D.FIELD_STEPS.length - 1 ? 0 : 0.6 / (1 + L);
  else if (id === 'vault') w = S.prestiges >= 1 ? 0.9 : 0;
  else if (id === 'nap') w = scenario === 'casual' ? 0.15 : 0.08;
  else if (id === 'charm') w = ((D.GOLD.perCharm * 9 + (1 + d.goldChance * 9)) / (1 + d.goldChance * 9)) - 1;
  else if (id === 'bees') w = 0.04;
  return { score: w / cost, cost };
}
function spendStars(log) {
  for (;;) {
    let b = null;
    for (const p of D.PERKS) {
      const r = perkScore(p.id);
      if (r.score > 0 && (!b || r.score > b.score)) b = { id: p.id, ...r };
    }
    if (!b || b.cost > S.stars) return;
    S.stars -= b.cost; S.perks[b.id]++;
    log.push(b.id + S.perks[b.id]);
  }
}
const prestigeLog = [];
function doPrestige(extra) {
  const gain = D.starsFor(S.runCoins);
  const runTime = S.t - S.runStart;
  S.stars += gain; S.starsEarned += gain; S.prestiges++;
  const spent = [];
  const rec = { n: S.prestiges, at: S.t, runTime, runCoins: S.runCoins, gain, spent, extra };
  spendStars(spent);
  rec.starsLeft = S.stars;
  prestigeLog.push(rec);
  S.coins = 0; S.runCoins = 0; S.runStart = S.t; S.upg = zeroUpg();
  if (!S.perks.vault) S.unlocked = Object.fromEntries(D.CROPS.map((c, i) => [c.id, i === 0]));
  startRun();
}

// ---- run bookkeeping ---------------------------------------------------------------
let run;
function startRun() {
  run = { events: [], buys: [], checkpoints: {}, firstHand: null, expansions: [], unlocks: {} };
}
startRun();
const CHECK = [1 * MIN, 5 * MIN, 10 * MIN, 20 * MIN, 30 * MIN, 45 * MIN, 60 * MIN, 90 * MIN, 2 * HR, 3 * HR, 4 * HR];
const allRuns = [];
function recordBuy(o, act) {
  const rt = S.t - S.runStart;
  run.buys.push(rt);
  if (o.kind === 'upg') {
    if (o.id === 'hand' && S.upg.hand === 1 && !run.firstHand) run.firstHand = rt;
    if (o.id === 'expand') run.expansions.push([rt, S.upg.expand]);
  } else run.unlocks[o.id] = rt;
}
function checkpoints(act) {
  const rt = S.t - S.runStart;
  for (const c of CHECK) if (run.checkpoints[c] === undefined && rt >= c) {
    const r = best(S, act, false);
    run.checkpoints[c] = { rc: S.runCoins, rate: r.income, hands: r.d.hands, plots: r.d.plots, crop: r.crop.id, wcap: r.wCap, plotcap: r.plotCap };
  }
}
function endRun() { allRuns.push({ ...run, endT: S.t, startT: S.runStart }); }

function buy(o, cur) {
  S.coins -= o.cost;
  if (o.kind === 'upg') S.upg[o.id]++; else S.unlocked[o.id] = true;
  recordBuy(o);
  if (VERBOSE) console.log(D.fmtTime(S.t - S.runStart).padStart(8), o.name, 'rate', D.fmt(cur.income) + '/s');
}
// ---- main loop ---------------------------------------------------------------------
const sessions = makeSessions();
let sessIdx = 0;
for (const [ss, len] of sessions) {
  sessIdx++;
  // offline gap until this session
  if (ss > S.t) {
    const gap = ss - S.t;
    const off = Math.min(gap, best(S, 0, true).d.offlineHours * HR);
    // offline earnings: farmhands only, crops are ripe-waiting afterwards, so only the earned window counts
    advance(off, 0, true);
    S.t = ss;
  }
  const end = ss + len;
  let guard = 0;
  while (S.t < end && guard++ < 100000) {
    const tIn = S.t - ss;
    const act = actAt(tIn, sessIdx === 1);
    checkpoints(act);
    const cur = best(S, act, false);
    const bst = chooseBest(act);
    const wait = bst ? Math.max(0, (bst.cost - S.coins)) / Math.max(cur.income, 1e-9) : Infinity;
    // prestige decision
    const gain = D.starsFor(S.runCoins);
    if (gain >= 1 && run.availAt === undefined) { run.availAt = S.t - S.runStart; run.availStars = gain; }
    if (gain >= 1 && !NOPRESTIGE) {
      const rt = S.t - S.runStart;
      const need = Math.max(MIN_GAIN, PRESTIGE_MULT * S.starsEarned);
      if (rt >= MIN_RUN && gain >= need && wait > STALL) {
        endRun();
        doPrestige('wait=' + D.fmtTime(wait));
        continue;
      }
    }
    if (bst && wait > OPP_WAIT) {
      // opportunistic: while saving for a big thing, a player still buys decent cheap upgrades
      const cheap = chooseBest(act, S.coins, bst.r * OPP_RATIO);
      if (cheap) {
        buy(cheap.first, cur);
        continue;
      }
    }
    if (!bst) { advance(Math.min(60, end - S.t), act, false); continue; }
    if (S.coins >= bst.first.cost) {
      buy(bst.first, cur);
    } else {
      // time until the *first* step is affordable
      const w1 = (bst.first.cost - S.coins) / Math.max(cur.income, 1e-9);
      advance(Math.min(Math.max(w1, 0.05), end - S.t), act, false);
    }
  }
}
endRun();

// ---- report ------------------------------------------------------------------------
function gaps(buys, from, to) {
  const b = buys.filter((x) => x >= from && x <= to);
  let mx = 0, long = 0;
  for (let i = 1; i < b.length; i++) { const g = b[i] - b[i - 1]; mx = Math.max(mx, g); if (g > 180) long++; }
  return { n: b.length, max: mx, long };
}
console.log('=== Sprout Rush pacing sim (' + scenario + ', ' + HOURS + 'h) ===');
allRuns.forEach((r, i) => {
  console.log('\n--- Run ' + (i + 1) + ' (starts ' + D.fmtTime(r.startT) + ', lasts ' + D.fmtTime(r.endT - r.startT) + ' of wall time) ---');
  const u = Object.entries(r.unlocks).map(([k, v]) => k + '@' + D.fmtTime(v)).join('  ');
  console.log('prestige first possible at run-time', r.availAt === undefined ? 'never' : D.fmtTime(r.availAt));
console.log('first farmhand:', r.firstHand === null ? 'none' : D.fmtTime(r.firstHand));
  console.log('unlocks:', u || '(none)');
  console.log('expansions (run-time, level):', r.expansions.map((e) => D.fmtTime(e[0]) + '#' + e[1]).join(' '));
  const g1 = gaps(r.buys, 0, 3600), g2 = gaps(r.buys, 0, 600);
  const big=[];for(let i=1;i<r.buys.length;i++){const g=r.buys[i]-r.buys[i-1];if(g>150&&r.buys[i]<5400)big.push(D.fmtTime(r.buys[i-1])+'+'+D.fmtTime(g));}
console.log('gaps>2.5min (start+len):',big.join(' ')||'none');
console.log('purchases in first hr:', g1.n, ' max gap (1st hr):', D.fmtTime(g1.max), ' gaps>3min:', g1.long, ' max gap (first 10m):', D.fmtTime(g2.max));
  const cps = Object.entries(r.checkpoints).map(([k, v]) => D.fmtTime(k) + ': ' + D.fmt(v.rate) + '/s run=' + D.fmt(v.rc) + ' wcap=' + v.wcap.toFixed(1) + ' plotcap=' + v.plotcap.toFixed(1) + ' [' + v.crop + ' h' + v.hands + ' p' + v.plots + ']').join('\n    ');
  console.log('  checkpoints (run time):\n    ' + cps);
  const p = prestigeLog[i];
  if (p) console.log('PRESTIGE #' + p.n + ' at run-time ' + D.fmtTime(p.runTime) + ' (sim wall ' + D.fmtTime(p.at) + ') runCoins ' + D.fmt(p.runCoins) + ' -> ' + p.gain + ' stars (' + p.extra + '), bought: ' + p.spent.join(',') + ', left ' + p.starsLeft);
});
const last = best(S, 0, false);
console.log('\nFinal: stars earned ' + S.starsEarned + ', perks ' + JSON.stringify(S.perks));
console.log('Unlocked crops at end: ' + D.CROPS.filter((c) => S.unlocked[c.id]).map((c) => c.id).join(','));
console.log('Mastery levels: ' + D.CROPS.map((c) => c.id + ':' + D.masteryLevel(S.harv[c.id])).join(' '));
console.log('Final income (idle) ' + D.fmt(last.income) + '/s');
