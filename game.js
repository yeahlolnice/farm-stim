/* Sprout Rush core (SR.game): state, save/offline, simulation, farmhand AI, bee + buffs,
   canvas rendering and pointer input. Classic script, no dependencies. Reads every number from SR_DATA. */
window.SR = window.SR || {};
(function () {
  'use strict';
  const SR = window.SR;
  const D = window.SR_DATA;
  SR.data = D;

  // ---------------------------------------------------------------- constants (layout only; tuning lives in data.js)
  const TILE = D.TILE, MC = D.MAX_COLS, MR = D.MAX_ROWS, NPLOTS = MC * MR;
  const WW = 320, WH = 288;            // world canvas (native art px). Big enough to cover wide/tall stages.
  const FX = (WW - MC * TILE) >> 1;    // field origin (top-left of plot 0)
  const FY = 96;
  const PLUM = '#2b1d2e', INK = '#3b2a3f', CREAM = '#fff6e0', GOLD = '#ffd23f', GOLD_SH = '#c9961a',
    PINK = '#ff7eb6', TEAL = '#7fe9ff', GRASS = '#7fd36b', DGRASS = '#4fa84a', SOIL = '#8a5634';
  const FONT = '"Pixelify Sans", system-ui, sans-serif';
  const COMBO_MILESTONES = [5, 10, 25, 50, 100];
  const BUFF = {};
  for (const b of D.BEE.buffs) BUFF[b.id] = b;
  const CROP_INDEX = {};
  D.CROPS.forEach((c, i) => { CROP_INDEX[c.id] = i; });

  // plot geometry (fixed: field grows right/down from FX,FY)
  const plotX = new Int16Array(NPLOTS), plotY = new Int16Array(NPLOTS);
  for (let i = 0; i < NPLOTS; i++) { plotX[i] = FX + (i % MC) * TILE; plotY[i] = FY + ((i / MC) | 0) * TILE; }

  // ---------------------------------------------------------------- module state
  let state = null;
  let dcache = null;
  let canvas = null, ctx = null, world = null, wctx = null, stat = null, sctx = null;
  let started = false, wiping = false, silent = false;
  let timeScale = 1, lastTs = -1, clock = 0;
  let dpr = 1, rect = { left: 0, top: 0, width: 1, height: 1 };
  let reducedMotion = false;
  let shake = 0;
  let pendingOffline = null;
  const listeners = {};
  const L = { cols: 0, rows: 0, barnX: 0, barnY: 0, barnW: 30, barnH: 26, siloX: 0, siloY: 0, siloW: 10, siloH: 28,
    doorX: 0, doorY: 0, signX: -1, signY: -1, signW: 10, signH: 10 };
  const owned = new Int16Array(NPLOTS);
  let ownedN = 0;
  const plotPop = new Float32Array(NPLOTS);   // little hop when planted/harvested/boosted
  const plotFlash = new Float32Array(NPLOTS); // progress bar flash after boost
  const view = { x: 0, y: 0, w: 100, h: 100, init: false };
  const tview = { x: 0, y: 0, w: 100, h: 100 };
  const strokes = new Map();

  // ---------------------------------------------------------------- small helpers
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  function emit(ev, payload) {
    const l = listeners[ev];
    if (!l) return;
    for (let i = 0; i < l.length; i++) { try { l[i](payload); } catch (e) { console.error('[SR.game] listener', ev, e); } }
  }
  function on(ev, fn) {
    (listeners[ev] = listeners[ev] || []).push(fn);
    return function off() { const l = listeners[ev]; const i = l ? l.indexOf(fn) : -1; if (i >= 0) l.splice(i, 1); };
  }
  function sfx(name, opts) {
    if (silent) return;
    const A = SR.audio;
    if (!A || typeof A.play !== 'function') return;
    try { A.play(name, opts); } catch (e) { /* audio must never break the game */ }
  }
  function audioUnlock() { const A = SR.audio; if (A && typeof A.unlock === 'function') { try { A.unlock(); } catch (e) { } } }
  function buzz(p) {
    if (silent || !state || !state.settings.haptics) return;
    const ua = navigator.userActivation;
    if (ua && !ua.hasBeenActive) return; // vibrate is blocked (and logs an error) before the first tap
    if (navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { } }
  }
  // Every analytics push clears the other game keys: GTM's data layer model keeps old values, so a crop
  // from one event would otherwise be sent again with the next. Keep in step with deploy/gtm-sprout-rush-events.json.
  const DL_KEYS = ['crop', 'crop_tier', 'run_minutes', 'field_step', 'field_plots', 'upgrade_id', 'upgrade_level', 'perk_id',
    'perk_level', 'mastery_level', 'combo', 'buff_id', 'away_minutes', 'setting', 'setting_value', 'stars', 'stars_total',
    'farms_sold', 'new_player', 'crops_unlocked', 'farmhands'];
  function track(o) {
    try {
      const msg = {};
      for (const k of DL_KEYS) msg[k] = undefined;
      (window.dataLayer = window.dataLayer || []).push(Object.assign(msg, o));
    } catch (e) { }
  }
  const calm = () => (state && state.settings.calm) || reducedMotion;
  const fxMul = () => (calm() ? 0.35 : 1);
  function addShake(a) { if (!calm()) shake = Math.max(shake, a); }

  // ---------------------------------------------------------------- sprites (with fallbacks so the game runs without sprites.js)
  const FB_COL = { carrot: '#ff8a2b', radish: '#ff4f7b', potato: '#c99a5b', corn: '#ffd23f', tomato: '#ff3b3b',
    pumpkin: '#ff9a1f', strawberry: '#ff3f6c', watermelon: '#4fc35a', sunflower: '#ffd000', starfruit: '#fff07a',
    crystal: '#8ff0ff', goldapple: '#ffc93a' };
  function mk(w, h, fn) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); fn(x, w, h); return c;
  }
  function seeded(seed) { let s = (seed | 0) || 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
  const FB = {
    crop: (id, gold) => mk(9, 10, (x) => {
      x.fillStyle = PLUM; x.fillRect(1, 2, 7, 8); x.fillRect(0, 3, 9, 6);
      x.fillStyle = gold ? GOLD : (FB_COL[id] || '#f80'); x.fillRect(1, 3, 7, 6); x.fillRect(2, 2, 5, 7);
      x.fillStyle = gold ? '#fff' : 'rgba(255,255,255,.5)'; x.fillRect(2, 3, 2, 1);
      x.fillStyle = DGRASS; x.fillRect(3, 0, 3, 2);
    }),
    sprout: (st, id) => {
      const sz = [[3, 2], [5, 4], [7, 6]][st] || [3, 2];
      return mk(sz[0], sz[1], (x, w, h) => {
        x.fillStyle = DGRASS; x.fillRect(w >> 1, 0, 1, h); x.fillRect(0, 0, w, 1);
        if (st === 2) { x.fillStyle = FB_COL[id] || '#f80'; x.fillRect((w >> 1) - 1, h - 3, 3, 2); }
      });
    },
    plot: () => mk(16, 16, (x) => {
      x.fillStyle = '#a8703f'; x.fillRect(0, 0, 16, 16); x.fillStyle = SOIL; x.fillRect(1, 1, 14, 14);
      x.fillStyle = '#6e4227'; for (let r = 3; r < 15; r += 4) x.fillRect(2, r, 12, 1);
    }),
    worker: (v, f) => mk(8, 11, (x) => {
      const shirts = ['#ff7eb6', '#7fe9ff', '#ffd23f', '#b48cff', '#ff9a4a', '#8be36b', '#ff6b6b', '#6bb7ff'];
      x.fillStyle = '#e8c35a'; x.fillRect(0, 0, 8, 2);
      x.fillStyle = '#ffd6b0'; x.fillRect(2, 2, 4, 3);
      x.fillStyle = shirts[v % 8]; x.fillRect(1, 5, 6, 3);
      if (f === 2) { x.fillRect(0, 3, 1, 3); x.fillRect(7, 3, 1, 3); }
      x.fillStyle = '#4a6fd1'; x.fillRect(2, 6, 4, 3);
      x.fillStyle = PLUM; x.fillRect(f === 1 ? 1 : 2, 9, 2, 2); x.fillRect(f === 1 ? 5 : 4, 9, 2, 2);
    }),
    bee: (f) => mk(9, 7, (x) => {
      x.fillStyle = '#fff'; x.fillRect(f ? 2 : 3, 0, 3, 2);
      x.fillStyle = GOLD; x.fillRect(1, 2, 7, 4); x.fillStyle = PLUM; x.fillRect(3, 2, 1, 4); x.fillRect(5, 2, 1, 4); x.fillRect(7, 3, 1, 1);
    }),
    barn: () => mk(30, 26, (x) => {
      x.fillStyle = PLUM; x.fillRect(0, 8, 30, 18); x.fillStyle = '#d9473f'; x.fillRect(1, 9, 28, 16);
      x.fillStyle = PLUM; for (let i = 0; i < 9; i++) x.fillRect(i * 1.7, 8 - i, 30 - i * 3.4, 1);
      x.fillStyle = CREAM; x.fillRect(10, 14, 10, 11); x.fillStyle = '#9b2d2a'; x.fillRect(11, 15, 8, 10);
    }),
    silo: () => mk(10, 28, (x) => { x.fillStyle = '#c7c9d9'; x.fillRect(1, 4, 8, 24); x.fillStyle = '#8f6ad1'; x.fillRect(0, 0, 10, 5); }),
    tree: () => mk(14, 18, (x) => { x.fillStyle = '#7a4a2a'; x.fillRect(6, 11, 3, 7); x.fillStyle = DGRASS; x.fillRect(1, 1, 12, 11); x.fillStyle = '#3c8a3a'; x.fillRect(2, 8, 10, 3); }),
    bush: () => mk(8, 6, (x) => { x.fillStyle = '#3c8a3a'; x.fillRect(0, 1, 8, 5); x.fillStyle = DGRASS; x.fillRect(1, 0, 6, 3); }),
    fence: (k) => k === 'h' ? mk(16, 5, (x) => { x.fillStyle = CREAM; x.fillRect(0, 1, 16, 1); x.fillRect(0, 3, 16, 1); x.fillRect(0, 0, 2, 5); x.fillRect(8, 0, 2, 5); })
      : k === 'v' ? mk(3, 16, (x) => { x.fillStyle = CREAM; x.fillRect(1, 0, 1, 16); })
        : mk(3, 6, (x) => { x.fillStyle = CREAM; x.fillRect(0, 0, 3, 6); }),
    sign: () => mk(10, 10, (x) => { x.fillStyle = '#7a4a2a'; x.fillRect(4, 5, 2, 5); x.fillStyle = CREAM; x.fillRect(0, 0, 10, 6); x.fillStyle = '#d9473f'; x.fillRect(2, 2, 6, 2); }),
    background: (w, h, seed) => mk(w, h, (x) => {
      x.fillStyle = GRASS; x.fillRect(0, 0, w, h);
      const r = seeded(seed || 7);
      x.fillStyle = DGRASS; for (let i = 0; i < w * h / 40; i++) x.fillRect((r() * w) | 0, (r() * h) | 0, 1, 1);
      x.fillStyle = '#a6ec8f'; for (let i = 0; i < w * h / 90; i++) x.fillRect((r() * w) | 0, (r() * h) | 0, 1, 1);
    }),
  };
  const fbCache = {};
  function spr(name, a, b, c) {
    const S = SR.sprites;
    if (S && typeof S[name] === 'function') {
      try { const r = S[name](a, b, c); if (r && r.width) return r; } catch (e) { console.warn('[SR.game] sprite', name, e); }
    }
    const key = name + '|' + a + '|' + b + '|' + c;
    if (!fbCache[key]) {
      fbCache[key] = name === 'cropGold' ? FB.crop(a, true) : FB[name] ? FB[name](a, b, c) : mk(4, 4, (x) => { x.fillStyle = PINK; x.fillRect(0, 0, 4, 4); });
    }
    return fbCache[key];
  }
  function cropColor(id) {
    const S = SR.sprites;
    if (S && typeof S.cropColor === 'function') { try { const c = S.cropColor(id); if (c) return c; } catch (e) { } }
    return FB_COL[id] || GOLD;
  }
  function flip(c) { return mk(c.width, c.height, (x, w) => { x.translate(w, 0); x.scale(-1, 1); x.drawImage(c, 0, 0); }); }
  // game-side caches so hot paths never build strings or call into sprites.js per frame
  const SC = { crop: {}, gold: {}, sprout: [{}, {}, {}], worker: [], bee: [], col: {} };
  function sCrop(id) { return SC.crop[id] || (SC.crop[id] = spr('crop', id)); }
  function sGold(id) { return SC.gold[id] || (SC.gold[id] = spr('cropGold', id)); }
  function sSprout(st, id) { const m = SC.sprout[st]; return m[id] || (m[id] = spr('sprout', st, id)); }
  function sWorker(v, f, left) {
    const k = (v * 3 + f) * 2 + (left ? 1 : 0);
    let c = SC.worker[k];
    if (!c) { c = left ? flip(sWorker(v, f, false)) : spr('worker', v, f); SC.worker[k] = c; }
    return c;
  }
  function sBee(f, left) {
    const k = f * 2 + (left ? 1 : 0);
    let c = SC.bee[k];
    if (!c) { c = left ? flip(sBee(f, false)) : spr('bee', f); SC.bee[k] = c; }
    return c;
  }
  function cColor(id) { return SC.col[id] || (SC.col[id] = cropColor(id)); }

  // ---------------------------------------------------------------- state: new / load / merge / save
  function blankPlots() { const a = []; for (let i = 0; i < NPLOTS; i++) a.push({ crop: null, p: 0, gold: false }); return a; }
  function newState() {
    const crops = {}, upg = {}, perks = {};
    D.CROPS.forEach((c, i) => { crops[c.id] = { unlocked: i === 0, harvests: 0 }; });
    for (const u of D.UPGRADES) upg[u.id] = 0;
    for (const p of D.PERKS) perks[p.id] = 0;
    return {
      v: D.SAVE_VERSION, coins: 0, runCoins: 0, totalCoins: 0, stars: 0, starsEarned: 0,
      upg, perks, crops, selected: D.CROPS[0].id, plots: blankPlots(), buffs: [],
      settings: { sound: true, haptics: true, calm: false },
      stats: { harvests: 0, golds: 0, taps: 0, played: 0, runPlayed: 0, prestiges: 0, bestCombo: 0, bees: 0 },
      autoRate: 0, lastSave: 0,
    };
  }
  function mergeInto(def, src) {
    for (const k in def) {
      if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
      const dv = def[k], sv = src[k];
      if (Array.isArray(dv)) continue; // arrays handled in sanitize
      if (dv && typeof dv === 'object') { if (sv && typeof sv === 'object' && !Array.isArray(sv)) mergeInto(dv, sv); }
      else if (typeof dv === 'number') { if (typeof sv === 'number' && isFinite(sv)) def[k] = sv; }
      else if (typeof dv === typeof sv) def[k] = sv;
    }
  }
  function sanitize(s, src) {
    if (Array.isArray(src.plots)) {
      for (let i = 0; i < NPLOTS; i++) {
        const q = src.plots[i], pl = s.plots[i];
        if (!q || typeof q !== 'object') continue;
        pl.crop = (typeof q.crop === 'string' && D.CROP[q.crop]) ? q.crop : null;
        pl.p = pl.crop ? clamp(+q.p || 0, 0, 1) : 0;
        pl.gold = !!(pl.crop && pl.p >= 1 && q.gold);
      }
    }
    if (Array.isArray(src.buffs)) {
      s.buffs = src.buffs.filter((b) => b && BUFF[b.id] && BUFF[b.id].dur > 0 && typeof b.until === 'number' && isFinite(b.until))
        .map((b) => ({ id: b.id, until: b.until }));
    }
    for (const u of D.UPGRADES) s.upg[u.id] = clamp(Math.floor(s.upg[u.id]) || 0, 0, u.max);
    for (const p of D.PERKS) s.perks[p.id] = clamp(Math.floor(s.perks[p.id]) || 0, 0, p.max);
    D.CROPS.forEach((c, i) => {
      const o = s.crops[c.id];
      o.unlocked = i === 0 ? true : !!o.unlocked;
      o.harvests = Math.max(0, Math.floor(o.harvests) || 0);
    });
    if (!D.CROP[s.selected] || !s.crops[s.selected].unlocked) s.selected = D.CROPS[0].id;
    for (const k of ['coins', 'runCoins', 'totalCoins', 'stars', 'starsEarned', 'autoRate', 'lastSave']) s[k] = Math.max(0, s[k] || 0);
    s.v = D.SAVE_VERSION;
  }
  function loadState() {
    const s = newState();
    let raw = null;
    try { raw = localStorage.getItem(D.SAVE_KEY); } catch (e) { }
    if (!raw) return { s, fresh: true };
    let o = null;
    try { o = JSON.parse(raw); } catch (e) { o = null; }
    if (!o || typeof o !== 'object') {
      try { localStorage.setItem(D.SAVE_KEY + '.bad', raw); } catch (e) { }
      return { s, fresh: true };
    }
    mergeInto(s, o);
    sanitize(s, o);
    return { s, fresh: false };
  }
  function save() {
    if (!state || wiping) return;
    state.lastSave = Date.now();
    try { localStorage.setItem(D.SAVE_KEY, JSON.stringify(state)); } catch (e) { }
    emit('save', {});
  }
  // a few half-grown carrots so a brand new farm has something to tap within a second
  function seedStarter() {
    const d = derived();
    for (let r = 0; r < Math.min(2, d.rows); r++) for (let c = 0; c < Math.min(2, d.cols); c++) {
      const pl = state.plots[r * MC + c];
      pl.crop = state.selected; pl.p = rand(0.45, 0.9); pl.gold = false;
    }
  }

  // ---------------------------------------------------------------- derived values + field layout
  function derived() { return dcache || (dcache = D.derive(state.upg, state.perks)); }
  function masteryOf(id) { return D.masteryLevel(state.crops[id].harvests); }
  function buffMul(id) {
    const b = state.buffs, now = Date.now();
    for (let i = 0; i < b.length; i++) if (b[i].id === id && b[i].until > now) return D.BEE.mult[id] || 1;
    return 1;
  }
  function cropValue(id) {
    const c = D.CROP[id];
    if (!c) return 0;
    return c.value * derived().valueMult * D.masteryMult(masteryLv[id]) * buffMul('gold');
  }
  const masteryLv = {};
  function refreshMastery() { for (const c of D.CROPS) masteryLv[c.id] = masteryOf(c.id); }

  function computeLayout() {
    const barn = spr('barn'), silo = spr('silo'), sign = spr('sign');
    L.barnW = barn.width; L.barnH = barn.height; L.siloW = silo.width; L.siloH = silo.height;
    L.signW = sign.width; L.signH = sign.height;
    L.doorX = FX + TILE; L.doorY = FY - 10;
    L.barnX = L.doorX - (L.barnW >> 1); L.barnY = FY - 12 - L.barnH;
    L.siloX = L.barnX + L.barnW + 1; L.siloY = FY - 12 - L.siloH;
  }
  function setField(cols, rows) {
    L.cols = cols; L.rows = rows;
    ownedN = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) owned[ownedN++] = r * MC + c;
    // sign sits in the next strip of land for sale
    const d = derived(), next = D.FIELD_STEPS[d.fieldStep + 1];
    if (next) {
      let sx, sy, x0, y0, x1, y1;
      if (next[0] > cols) { x0 = FX + cols * TILE; x1 = x0 + TILE; y0 = FY; y1 = FY + next[1] * TILE; }
      else { x0 = FX; x1 = FX + next[0] * TILE; y0 = FY + rows * TILE; y1 = y0 + TILE; }
      sx = ((x0 + x1) >> 1) - (L.signW >> 1); sy = ((y0 + y1) >> 1) - (L.signH >> 1) + 2;
      L.signX = sx; L.signY = sy; L.stripX0 = x0; L.stripY0 = y0; L.stripX1 = x1; L.stripY1 = y1;
    } else { L.signX = -1; L.signY = -1; }
    // target view box: barn + silo + owned field (with fence) + for-sale sign, plus a margin
    let x0 = Math.min(FX - 10, L.barnX - 6), y0 = Math.min(L.barnY, L.siloY) - 6;
    let x1 = Math.max(FX + cols * TILE + 10, L.siloX + L.siloW + 6), y1 = FY + rows * TILE + 10;
    if (L.signX >= 0) { x1 = Math.max(x1, L.signX + L.signW + 6); y1 = Math.max(y1, L.signY + L.signH + 6); }
    tview.bx = x0; tview.by = y0; tview.bw = x1 - x0; tview.bh = y1 - y0;
    buildStatic();
  }

  // ---------------------------------------------------------------- static layer (grass, deco, barn, plots, fence, sign)
  function hRail(g, fh, xa, xb, y) {
    for (let x = xa; x < xb; x += fh.width) { const w = Math.min(fh.width, xb - x); g.drawImage(fh, 0, 0, w, fh.height, x, y, w, fh.height); }
  }
  function vRail(g, fv, x, ya, yb) {
    for (let y = ya; y < yb; y += fv.height) { const h = Math.min(fv.height, yb - y); g.drawImage(fv, 0, 0, fv.width, h, x, y, fv.width, h); }
  }
  function buildStatic() {
    if (!sctx) return;
    const g = sctx;
    g.fillStyle = GRASS; g.fillRect(0, 0, WW, WH);
    g.drawImage(spr('background', WW, WH, 7), 0, 0);
    const tree = spr('tree'), bush = spr('bush');
    const trees = [[-34, -46], [-44, 70], [60, -52], [100, -48], [146, 40], [150, -40], [-40, 150], [140, 150]];
    const bushes = [[-22, 18], [-26, 118], [136, 100], [30, 142], [90, 148], [-16, -24], [124, -28], [-60, 30], [170, 10]];
    for (const [x, y] of bushes) g.drawImage(bush, FX + x, FY + y);
    for (const [x, y] of trees) g.drawImage(tree, FX + x, FY + y);
    // dirt path from the barn door to the gate
    g.fillStyle = '#c99b66'; g.fillRect(L.doorX - 4, L.barnY + L.barnH - 1, 8, FY - (L.barnY + L.barnH) + 1);
    g.fillStyle = '#b5864f'; g.fillRect(L.doorX - 4, FY - 4, 8, 1);
    g.drawImage(spr('silo'), L.siloX, L.siloY);
    g.drawImage(spr('barn'), L.barnX, L.barnY);
    // owned plots
    const plot = spr('plot');
    for (let k = 0; k < ownedN; k++) { const i = owned[k]; g.drawImage(plot, plotX[i], plotY[i], TILE, TILE); }
    // fence around the owned field with a gate under the barn door
    const fh = spr('fence', 'h'), fv = spr('fence', 'v'), fp = spr('fence', 'post');
    const x0 = FX, y0 = FY, x1 = FX + L.cols * TILE, y1 = FY + L.rows * TILE;
    const gl = L.doorX - 5, gr = L.doorX + 5;
    hRail(g, fh, x0, gl, y0 - fh.height); hRail(g, fh, gr, x1, y0 - fh.height);
    hRail(g, fh, x0, x1, y1);
    vRail(g, fv, x0 - fv.width, y0 - fh.height, y1 + fh.height);
    vRail(g, fv, x1, y0 - fh.height, y1 + fh.height);
    const post = (x, y) => g.drawImage(fp, Math.round(x - fp.width / 2), y);
    const pt = y0 - fp.height, pb = y1 + fh.height - fp.height;
    post(x0 - fv.width / 2, pt); post(x1 + fv.width / 2, pt); post(x0 - fv.width / 2, pb); post(x1 + fv.width / 2, pb);
    post(gl, pt); post(gr, pt);
    for (let x = x0 + 2 * TILE; x < x1 - TILE; x += 2 * TILE) { if (x < gl - 3 || x > gr + 3) post(x, pt); post(x, pb); }
    // land for sale: dashed outline of the next strip + a sign
    if (L.signX >= 0) {
      g.fillStyle = 'rgba(255,246,224,0.55)';
      const a = L.stripX0 + 1, b = L.stripY0 + 1, c = L.stripX1 - 2, d = L.stripY1 - 2;
      for (let x = a; x <= c; x += 4) { g.fillRect(x, d, 2, 1); if (L.stripY0 > FY) { /* row strip */ } }
      for (let y = b; y <= d; y += 4) { g.fillRect(c, y, 1, 2); }
      if (L.stripY0 > FY) for (let y = b; y <= d; y += 4) g.fillRect(a, y, 1, 2);
      else for (let x = a; x <= c; x += 4) g.fillRect(x, b, 2, 1);
      g.drawImage(spr('sign'), L.signX, L.signY);
    }
  }

  // ---------------------------------------------------------------- particles (struct of arrays, capped)
  const PMAX = 300;
  const pX = new Float32Array(PMAX), pY = new Float32Array(PMAX), pVX = new Float32Array(PMAX), pVY = new Float32Array(PMAX),
    pL = new Float32Array(PMAX), pM = new Float32Array(PMAX), pG = new Float32Array(PMAX);
  const pS = new Uint8Array(PMAX), pC = new Uint8Array(PMAX), pK = new Uint8Array(PMAX);
  let pN = 0;
  const COLS = [CREAM, GOLD, GOLD_SH, PINK, TEAL, GRASS, DGRASS, SOIL, '#c58b5e', '#ffffff', PLUM, '#5a3a22'];
  const colIdx = {};
  COLS.forEach((c, i) => { colIdx[c] = i; });
  function ci(str) {
    let i = colIdx[str];
    if (i === undefined) { if (COLS.length > 250) return 0; i = COLS.length; COLS.push(str); colIdx[str] = i; }
    return i;
  }
  function addP(x, y, vx, vy, life, col, size, grav, kind) {
    if (pN >= PMAX || silent) return;
    const i = pN++;
    pX[i] = x; pY[i] = y; pVX[i] = vx; pVY[i] = vy; pL[i] = life; pM[i] = life; pG[i] = grav;
    pC[i] = col; pS[i] = size; pK[i] = kind;
  }
  function nfx(n) { return Math.max(1, Math.round(n * fxMul())); }
  function burst(x, y, n, col, spd, up, grav, life, size, kind) {
    n = nfx(n);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, s = spd * (0.4 + Math.random() * 0.8);
      addP(x + rand(-2, 2), y + rand(-2, 2), Math.cos(a) * s, Math.sin(a) * s * 0.7 - up * (0.6 + Math.random() * 0.6),
        life * (0.7 + Math.random() * 0.6), col, size, grav, kind || 0);
    }
  }
  const C_CREAM = 0, C_GOLD = 1, C_GOLDSH = 2, C_PINK = 3, C_TEAL = 4, C_GRASS = 5, C_DGRASS = 6, C_SOIL = 7, C_DIRT = 8, C_WHITE = 9, C_DARKDIRT = 11;
  function dirtPuff(x, y, n) { burst(x, y, n, C_DIRT, 18, 22, 90, 0.45, 1); burst(x, y, Math.ceil(n / 2), C_DARKDIRT, 14, 18, 90, 0.4, 1); }
  function sparkles(x, y, n, col) { burst(x, y, n, col === undefined ? C_WHITE : col, 22, 6, 0, 0.6, 1, 1); }
  function coins(x, y, n) { burst(x, y, n, C_GOLD, 30, 40, 120, 0.7, 2); burst(x, y, Math.ceil(n / 3), C_GOLDSH, 26, 34, 120, 0.6, 1); }
  function updParticles(dt) {
    for (let i = 0; i < pN; i++) {
      pL[i] -= dt;
      if (pL[i] <= 0) {
        const j = --pN;
        pX[i] = pX[j]; pY[i] = pY[j]; pVX[i] = pVX[j]; pVY[i] = pVY[j]; pL[i] = pL[j]; pM[i] = pM[j]; pG[i] = pG[j];
        pC[i] = pC[j]; pS[i] = pS[j]; pK[i] = pK[j]; i--; continue;
      }
      pVY[i] += pG[i] * dt;
      if (pK[i] === 1) { pVX[i] *= 0.92; pVY[i] *= 0.92; }
      pX[i] += pVX[i] * dt; pY[i] += pVY[i] * dt;
    }
  }
  function drawParticles(g) {
    let lastC = -1;
    for (let i = 0; i < pN; i++) {
      const f = pL[i] / pM[i];
      g.globalAlpha = f < 0.35 ? f / 0.35 : 1;
      if (pC[i] !== lastC) { lastC = pC[i]; g.fillStyle = COLS[lastC]; }
      const x = Math.round(pX[i]), y = Math.round(pY[i]), s = pS[i];
      if (pK[i] === 1 && f > 0.4) { g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3); } // twinkle cross
      else g.fillRect(x, y, s, s);
    }
    g.globalAlpha = 1;
  }

  // flying harvested crops (sprite arcs up and fades)
  const FLYMAX = 40;
  const flies = [];
  for (let i = 0; i < FLYMAX; i++) flies.push({ on: false, c: null, x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 0 });
  function addFly(c, x, y) {
    if (silent) return;
    for (const f of flies) if (!f.on) { f.on = true; f.c = c; f.x = x; f.y = y; f.vx = rand(-14, 14); f.vy = -rand(50, 70); f.t = 0; f.life = 0.5; return; }
  }

  // floating texts (drawn crisp on the main canvas)
  const TXMAX = 60;
  const texts = [];
  for (let i = 0; i < TXMAX; i++) texts.push({ on: false, x: 0, y: 0, s: '', col: CREAM, size: 14, t: 0, life: 1, rise: 30, screen: false, dx: 0 });
  let txOn = 0;
  function addText(x, y, s, col, size, life, screen) {
    if (silent) return;
    for (const t of texts) if (!t.on) {
      t.on = true; t.x = x; t.y = y; t.s = s; t.col = col; t.size = size; t.t = 0; t.life = life || 0.9;
      t.rise = screen ? 26 : 34; t.screen = !!screen; t.dx = rand(-6, 6); txOn++; return;
    }
  }

  // ---------------------------------------------------------------- perSec + autoRate bookkeeping
  const PS_N = 20;
  const psB = new Float64Array(PS_N);
  let psI = 0, psCur = 0, psT = 0, psFilled = 0;
  function psTick(dt) {
    psT += dt;
    while (psT >= 1) { psT -= 1; psB[psI] = psCur; psCur = 0; psI = (psI + 1) % PS_N; if (psFilled < PS_N) psFilled++; }
  }
  function perSec() {
    let sum = psCur;
    for (let i = 0; i < PS_N; i++) sum += psB[i];
    const t = psFilled + psT;
    return t > 0.5 ? sum / t : 0;
  }
  // farmhand-only income, 24 x 5 s buckets (2 min window); unknown part of the window uses the saved rate
  const AR_N = 24, AR_W = 5;
  const arB = new Float64Array(AR_N);
  let arI = 0, arCur = 0, arT = 0, arFilled = 0, arBase = 0;
  function arReset(base) { arB.fill(0); arI = 0; arCur = 0; arT = 0; arFilled = 0; arBase = base; }
  function arTick(dt) {
    arT += dt;
    while (arT >= AR_W) { arT -= AR_W; arB[arI] = arCur; arCur = 0; arI = (arI + 1) % AR_N; if (arFilled < AR_N) arFilled++; }
    let sum = 0;
    for (let i = 0; i < AR_N; i++) sum += arB[i];
    const known = arFilled * AR_W, win = AR_N * AR_W;
    state.autoRate = (sum + arBase * (win - known)) / win;
  }
  function addCoins(n, counts, auto) {
    state.coins += n; state.runCoins += n; state.totalCoins += n;
    if (counts) psCur += n;
    if (auto) arCur += n / buffMul('gold');
  }

  // ---------------------------------------------------------------- plot actions
  function cx(i) { return plotX[i] + 8; }
  function cy(i) { return plotY[i] + 8; }
  function ripen(i) {
    const pl = state.plots[i];
    pl.p = 1;
    pl.gold = Math.random() < derived().goldChance;
    plotPop[i] = 1;
    if (pl.gold) sparkles(cx(i), cy(i), 6, C_GOLD);
  }
  function plantPlot(i, auto) {
    const pl = state.plots[i];
    pl.crop = state.selected; pl.p = 0; pl.gold = false;
    plotPop[i] = 1;
    dirtPuff(cx(i), plotY[i] + 12, auto ? 3 : 6);
    if (!auto) { burst(cx(i), plotY[i] + 10, 3, C_GRASS, 14, 18, 60, 0.4, 1); sfx('plant'); }
  }
  function boostPlot(i) {
    const pl = state.plots[i], d = derived();
    pl.p = Math.min(1, pl.p + d.tapPower);
    plotPop[i] = 0.7; plotFlash[i] = 0.18;
    burst(cx(i), plotY[i] + 6, 5, C_TEAL, 20, 26, 110, 0.5, 1);
    sfx('boost');
    if (pl.p >= 1) ripen(i);
  }
  function harvestPlot(i, auto, stroke) {
    const pl = state.plots[i], id = pl.crop, d = derived();
    const gold = pl.gold;
    let combo = 0, mult = 1;
    if (!auto && stroke) {
      combo = ++stroke.combo;
      mult = Math.min(D.COMBO.max, 1 + D.COMBO.per * (combo - 1));
    }
    const bumper = Math.random() < d.bumperChance;
    const coinsGot = cropValue(id) * (gold ? D.GOLD.mult : 1) * mult * (bumper ? 2 : 1);
    pl.crop = null; pl.p = 0; pl.gold = false;
    plotPop[i] = 1;
    addCoins(coinsGot, true, auto);
    const rec = state.crops[id];
    rec.harvests++;
    state.stats.harvests++;
    if (gold) state.stats.golds++;
    const lv = D.masteryLevel(rec.harvests);
    // ---- feedback
    const x = cx(i), y = plotY[i] + 6;
    if (!silent) {
      addFly(gold ? sGold(id) : sCrop(id), x, plotY[i] + 4);
      const n = auto ? 2 : 5 + Math.min(10, Math.floor(Math.log10(coinsGot + 1) * 1.5));
      coins(x, y, gold ? n * 2 : n);
      burst(x, y, auto ? 1 : 3, ci(cColor(id)), 22, 30, 100, 0.5, 1);
      if (gold) sparkles(x, y, auto ? 5 : 14, C_GOLD);
      if (auto) {
        if (txOn < 40) addText(x, y - 4, '+' + D.fmt(coinsGot), gold ? GOLD : CREAM, gold ? 13 : 10, 0.8);
      } else {
        let size = 14 * (gold ? 1.55 : 1) * (bumper ? 1.2 : 1) * (1 + Math.min(combo, 60) * 0.012);
        addText(x, y - 4, '+' + D.fmt(coinsGot), gold ? GOLD : combo >= 10 ? PINK : CREAM, size, gold ? 1.2 : 0.95);
        if (combo >= 2) addText(x + 7, y + 4, 'x' + combo, PINK, 10 + Math.min(combo, 50) * 0.12, 0.6);
      }
      if (bumper && !auto) addText(x, y - 14, 'BUMPER x2!', TEAL, 13, 0.9);
    }
    sfx('harvest', { combo: combo, auto: !!auto });
    if (gold) {
      if (!auto) { sfx('gold'); buzz(18); addShake(coinsGot > perSec() * 10 ? 4 : 2.5); }
      emit('gold', { crop: id, coins: coinsGot, auto: !!auto });
    }
    if (!auto && combo > state.stats.bestCombo) state.stats.bestCombo = combo;
    if (!auto && COMBO_MILESTONES.indexOf(combo) >= 0) {
      emit('combo', { n: combo });
      buzz([15, 40, 25]);
      addShake(combo >= 25 ? 6 : combo >= 10 ? 4 : 2.5);
      if (stroke) addText(stroke.cxCss, stroke.cyCss - 40, 'COMBO x' + combo + '!', PINK, 20 + Math.min(combo, 100) * 0.12, 1.2, true);
      sparkles(x, y, 16, C_PINK);
    }
    const p = clientOf(x, y);
    emit('harvest', { crop: id, coins: coinsGot, gold, combo, auto: !!auto, bumper, plot: i, x: p.x, y: p.y });
    if (lv > masteryLv[id]) {
      masteryLv[id] = lv;
      emit('mastery', { crop: id, level: lv });
      sfx('levelup');
      buzz(25);
      addText(x, y - 22, cropName(id) + ' Lv ' + lv + '!', GOLD, 13, 1.5);
      sparkles(x, y, 18, C_GOLD);
    }
    return coinsGot;
  }
  function cropName(id) { return (D.CROP[id] && D.CROP[id].name) || id; }

  // ---------------------------------------------------------------- farmhands
  const W_IDLE = 0, W_WALK = 1, W_WORK = 2, W_WANDER = 3, W_PAUSE = 4;
  const J_HARVEST = 1, J_PLANT = 2;
  const workers = [];
  const reserved = new Int16Array(NPLOTS); // worker id + 1
  const wsorted = [];
  function makeWorker(id) {
    return { id, x: L.doorX + rand(-4, 4), y: L.doorY + rand(0, 2), tx: 0, ty: 0, st: W_PAUSE, target: -1, job: 0,
      t: rand(0.1, 0.6), think: rand(0, 0.3), face: Math.random() < 0.5 ? -1 : 1, anim: 0, hop: 0, variant: id % 8, moving: false };
  }
  function release(w) { if (w.target >= 0 && reserved[w.target] === w.id + 1) reserved[w.target] = 0; w.target = -1; }
  function syncWorkers(n, fx) {
    while (workers.length < n) {
      const w = makeWorker(workers.length);
      workers.push(w); wsorted.push(w);
      if (fx) { sparkles(w.x, w.y - 5, 10, C_CREAM); w.hop = 1; }
    }
    while (workers.length > n) { const w = workers.pop(); release(w); wsorted.splice(wsorted.indexOf(w), 1); }
  }
  function findTarget(w) {
    let best = -1, bd = 1e9, be = -1, bde = 1e9;
    const pl = state.plots;
    for (let k = 0; k < ownedN; k++) {
      const i = owned[k];
      if (reserved[i]) continue;
      const q = pl[i];
      const dx = plotX[i] + 8 - w.x, dy = plotY[i] + 13 - w.y, dd = dx * dx + dy * dy;
      if (q.crop) { if (q.p >= 1 && dd < bd) { bd = dd; best = i; } }
      else if (dd < bde) { bde = dd; be = i; }
    }
    return best >= 0 ? best : be;
  }
  function moveW(w, spd, dt) {
    const dx = w.tx - w.x, dy = w.ty - w.y, dist = Math.sqrt(dx * dx + dy * dy), st = spd * dt;
    if (Math.abs(dx) > 0.3) w.face = dx > 0 ? 1 : -1;
    if (st >= dist) { w.x = w.tx; w.y = w.ty; w.anim += dist; return true; }
    w.x += dx / dist * st; w.y += dy / dist * st; w.anim += st; w.moving = true;
    return false;
  }
  function beginWork(w, mul) {
    const pl = state.plots[w.target];
    if (pl.crop && pl.p >= 1) w.job = J_HARVEST;
    else if (!pl.crop) w.job = J_PLANT;
    else { release(w); w.st = W_IDLE; w.think = 0; return; }
    w.st = W_WORK; w.t = D.WORKER.action / mul;
  }
  function finishWork(w, mul) {
    const i = w.target, pl = state.plots[i];
    w.hop = 1;
    if (w.job === J_HARVEST) {
      if (pl.crop && pl.p >= 1) harvestPlot(i, true, null);
      if (!pl.crop) { w.job = J_PLANT; w.t = D.WORKER.action / mul; return; }
    } else if (!pl.crop) plantPlot(i, true);
    release(w); w.st = W_IDLE; w.think = 0.05;
  }
  function pickWander(w) {
    w.tx = clamp(L.doorX + rand(-26, 30), 4, WW - 4);
    w.ty = FY - 11 + rand(0, 4);
    if (Math.random() < 0.3) { w.tx = FX - rand(8, 22); w.ty = FY + rand(0, L.rows * TILE); } // stroll along the fence
    w.st = W_WANDER;
  }
  function updWorker(w, dt, mul) {
    w.moving = false;
    if (w.hop > 0) w.hop = Math.max(0, w.hop - dt * 4);
    const spd = D.WORKER.walk * mul;
    switch (w.st) {
      case W_WALK: {
        const pl = state.plots[w.target];
        if (pl.crop && pl.p < 1) { release(w); w.st = W_IDLE; w.think = 0; break; }
        if (moveW(w, spd, dt)) beginWork(w, mul);
        break;
      }
      case W_WORK:
        w.t -= dt;
        if (w.t <= 0) finishWork(w, mul);
        break;
      case W_WANDER:
        if (moveW(w, spd * 0.45, dt)) { w.st = W_PAUSE; w.t = rand(0.8, 3.2); }
      // falls through: wandering farmhands keep looking for work
      default:
        w.think -= dt;
        if (w.think <= 0) {
          w.think = rand(0.2, 0.4);
          const i = findTarget(w);
          if (i >= 0) {
            w.target = i; reserved[i] = w.id + 1;
            w.tx = plotX[i] + 8; w.ty = plotY[i] + 13; w.st = W_WALK;
            break;
          }
        }
        if (w.st === W_IDLE) pickWander(w);
        else if (w.st === W_PAUSE && (w.t -= dt) <= 0) pickWander(w);
    }
  }

  // ---------------------------------------------------------------- bee + buffs
  const bee = { on: false, t: 0, life: 0, x: 0, y: 0, x0: 0, x1: 0, yb: 0, dir: 1, ph: 0, next: 0, trail: 0 };
  function scheduleBee() { bee.next = rand(D.BEE.minGap, D.BEE.maxGap) / derived().beeRate; }
  function spawnBee() {
    bee.on = true; bee.t = 0; bee.life = D.BEE.life; bee.ph = rand(0, 6);
    bee.dir = Math.random() < 0.5 ? 1 : -1;
    const vx = tview.x, vw = tview.w;
    bee.x0 = bee.dir > 0 ? vx - 8 : vx + vw + 8; bee.x1 = bee.dir > 0 ? vx + vw + 8 : vx - 8;
    bee.yb = FY + rand(0.15, 0.85) * L.rows * TILE;
    bee.x = bee.x0; bee.y = bee.yb;
    emit('bee', {}); sfx('bee');
  }
  function updBee(dt) {
    if (!bee.on) {
      bee.next -= dt;
      if (bee.next <= 0 && !silent && !document.hidden) spawnBee();
      return;
    }
    bee.t += dt;
    const u = bee.t / bee.life;
    bee.x = bee.x0 + (bee.x1 - bee.x0) * u + Math.sin(bee.t * 2.1 + bee.ph) * 7;
    bee.y = bee.yb + Math.sin(bee.t * 3.3 + bee.ph) * 9 + Math.sin(bee.t * 1.2) * 6;
    if (bee.t >= bee.life) { bee.on = false; scheduleBee(); }
  }
  function pickBuff() {
    let tot = 0;
    for (const b of D.BEE.buffs) tot += b.weight;
    let r = Math.random() * tot;
    for (const b of D.BEE.buffs) { r -= b.weight; if (r <= 0) return b; }
    return D.BEE.buffs[0];
  }
  function catchBee() {
    const b = pickBuff(), d = derived();
    bee.on = false; scheduleBee();
    state.stats.bees++;
    let coinsGot = 0, dur = 0;
    if (b.dur > 0) {
      dur = b.dur * d.beeDur;
      const now = Date.now();
      const ex = state.buffs.find((q) => q.id === b.id);
      if (ex) ex.until = Math.max(ex.until, now) + dur * 1000;
      else state.buffs.push({ id: b.id, until: now + dur * 1000 });
    } else {
      coinsGot = Math.max(50, perSec() * (b.seconds || 0));
      addCoins(coinsGot, false, false);
      coins(bee.x, bee.y, 30);
    }
    sparkles(bee.x, bee.y, 30, C_GOLD); sparkles(bee.x, bee.y, 14, C_WHITE);
    addText(bee.x, bee.y - 8, b.name + '!', GOLD, 17, 1.6);
    if (coinsGot) addText(bee.x, bee.y + 4, '+' + D.fmt(coinsGot), GOLD, 15, 1.4);
    sfx('beeCatch'); buzz([20, 30, 40]); addShake(3);
    emit('buff', { id: b.id, name: b.name, desc: b.desc, dur, coins: coinsGot });
  }
  function buffs() {
    const now = Date.now(), out = [];
    for (const b of state.buffs) if (b.until > now) out.push({ id: b.id, name: BUFF[b.id].name, left: (b.until - now) / 1000 });
    return out;
  }
  function expireBuffs() {
    const now = Date.now();
    for (let k = state.buffs.length - 1; k >= 0; k--) {
      const b = state.buffs[k];
      if (b.until <= now) { state.buffs.splice(k, 1); emit('buffEnd', { id: b.id }); sfx('buff_end'); }
    }
  }

  // ---------------------------------------------------------------- simulation step
  function step(dt) {
    const d = derived();
    expireBuffs();
    const g = dt * d.growMult * buffMul('grow');
    const pl = state.plots;
    for (let k = 0; k < ownedN; k++) {
      const i = owned[k], q = pl[i];
      if (q.crop && q.p < 1) { q.p += g / D.CROP[q.crop].grow; if (q.p >= 1) ripen(i); }
    }
    const mul = d.speed * buffMul('rush');
    for (let k = 0; k < workers.length; k++) updWorker(workers[k], dt, mul);
    updBee(dt);
    psTick(dt);
    arTick(dt);
  }
  function simulate(dt) {
    const n = Math.max(1, Math.ceil(dt / 0.1));
    const sd = dt / n;
    for (let k = 0; k < n; k++) step(sd);
  }
  // offline-style catch-up: rewards farmhand income (autoRate) and ripens everything
  function applyOffline(seconds) {
    const d = derived();
    const capped = Math.min(seconds, d.offlineHours * 3600);
    const got = state.autoRate * capped * D.OFFLINE.rate;
    if (got > 0) addCoins(got, false, false);
    for (let k = 0; k < ownedN; k++) { const i = owned[k], q = state.plots[i]; if (q.crop && q.p < 1) ripen(i); }
    if (got > 0) pendingOffline = { coins: got, seconds: capped, away: seconds };
    return got;
  }
  function catchUp(gap) {
    if (gap > 60) { applyOffline(gap); expireBuffs(); return; }
    silent = true;
    try { simulate(gap); } finally { silent = false; }
  }

  // ---------------------------------------------------------------- field changes (expand, perks, prestige)
  function onDerivedChange(fx) {
    dcache = null;
    const d = derived();
    const grew = d.cols * d.rows > L.cols * L.rows;
    if (d.cols !== L.cols || d.rows !== L.rows) {
      const oc = L.cols, or = L.rows;
      setField(d.cols, d.rows);
      if (fx && grew) {
        for (let k = 0; k < ownedN; k++) {
          const i = owned[k], c = i % MC, r = (i / MC) | 0;
          if (c >= oc || r >= or) { dirtPuff(cx(i), cy(i), 4); sparkles(cx(i), cy(i), 3, C_CREAM); plotPop[i] = 1; }
        }
        emit('expand', { cols: d.cols, rows: d.rows });
        sfx('expand'); buzz(40); addShake(2);
      }
    }
    syncWorkers(d.hands, fx);
  }

  // ---------------------------------------------------------------- public actions
  function upgradeLevel(id) { return state.upg[id] || 0; }
  function upgradeCost(id, count) {
    const def = D.UPGRADE[id];
    if (!def) return Infinity;
    return D.upgradeCost(def, upgradeLevel(id), count || 1);
  }
  function maxAffordable(id) {
    const def = D.UPGRADE[id];
    if (!def) return { count: 0, cost: 0 };
    return D.maxAffordable(def, upgradeLevel(id), state.coins);
  }
  function buyUpgrade(id, count) {
    const def = D.UPGRADE[id];
    if (!def) return 0;
    const lv = upgradeLevel(id);
    let n, cost;
    if (count === 'max') { const m = maxAffordable(id); n = m.count; cost = m.cost; }
    else {
      n = Math.min(Math.max(1, Math.floor(count) || 1), def.max - lv);
      cost = n > 0 ? D.upgradeCost(def, lv, n) : Infinity;
    }
    if (n <= 0 || !isFinite(cost) || cost > state.coins) return 0;
    state.coins -= cost;
    state.upg[id] = lv + n;
    emit('buy', { id, level: lv + n, count: n, cost });
    onDerivedChange(true);
    return n;
  }
  function canUnlock(id) {
    const def = D.CROP[id];
    if (!def || state.crops[id].unlocked) return false;
    const idx = CROP_INDEX[id];
    return idx === 0 || state.crops[D.CROPS[idx - 1].id].unlocked;
  }
  function nextLockedCrop() {
    for (const c of D.CROPS) if (!state.crops[c.id].unlocked) return c.id;
    return null;
  }
  function unlockCrop(id) {
    if (!canUnlock(id)) return false;
    const def = D.CROP[id];
    if (state.coins < def.cost) return false;
    state.coins -= def.cost;
    state.crops[id].unlocked = true;
    state.selected = id;
    emit('unlock', { crop: id });
    sfx('unlock'); buzz([20, 40, 30]); addShake(2);
    save();
    return true;
  }
  function selectCrop(id) {
    if (!D.CROP[id] || !state.crops[id].unlocked) return false;
    state.selected = id;
    emit('select', { crop: id });
    return true;
  }
  function perkCost(id) {
    const def = D.PERK[id];
    return def ? D.upgradeCost(def, state.perks[id] || 0, 1) : Infinity;
  }
  function buyPerk(id) {
    const def = D.PERK[id];
    if (!def) return false;
    const cost = perkCost(id);
    if (!isFinite(cost) || state.stars < cost) return false;
    state.stars -= cost;
    state.perks[id] = (state.perks[id] || 0) + 1;
    emit('perk', { id, level: state.perks[id] });
    onDerivedChange(true);
    save();
    return true;
  }
  function prestigeGain() { return D.starsFor(state.runCoins); }
  function prestige() {
    const gain = prestigeGain();
    if (gain <= 0) return 0;
    const keep = derived().keepSeeds;
    state.stars += gain; state.starsEarned += gain;
    state.stats.prestiges++;
    const runSeconds = state.stats.runPlayed || 0;
    state.stats.runPlayed = 0;
    state.coins = 0; state.runCoins = 0;
    for (const u of D.UPGRADES) state.upg[u.id] = 0;
    D.CROPS.forEach((c, i) => { if (!keep) state.crops[c.id].unlocked = i === 0; });
    if (!state.crops[state.selected].unlocked) state.selected = D.CROPS[0].id;
    state.plots = blankPlots();
    state.autoRate = 0; arReset(0);
    psB.fill(0); psI = 0; psCur = 0; psT = 0; psFilled = 0; // last farm's income must not show as +X/s
    reserved.fill(0);
    for (const w of workers) { w.target = -1; w.st = W_PAUSE; w.t = rand(0.2, 1); w.x = L.doorX + rand(-4, 4); w.y = L.doorY; }
    onDerivedChange(false);
    seedStarter();
    emit('prestige', { stars: gain, runSeconds });
    sfx('prestige'); buzz([30, 50, 30, 50, 80]);
    sparkles(L.doorX, FY + 10, 40, C_GOLD);
    save();
    return gain;
  }
  function setSetting(key, value) {
    if (!state || !(key in state.settings)) return;
    state.settings[key] = !!value;
    if (key === 'sound' && SR.audio && typeof SR.audio.setEnabled === 'function') { try { SR.audio.setEnabled(!!value); } catch (e) { } }
    emit('setting', { key, value: !!value });
    save();
  }
  function resetAll() {
    wiping = true;
    try { localStorage.removeItem(D.SAVE_KEY); } catch (e) { }
    location.reload();
  }
  function masteryInfo(id) {
    const h = state.crops[id].harvests, lv = D.masteryLevel(h);
    const prev = D.masteryNeed(lv), next = D.masteryNeed(lv + 1);
    return { level: lv, harvests: h, prev, next, frac: (h - prev) / Math.max(1, next - prev), mult: D.masteryMult(lv) };
  }

  // ---------------------------------------------------------------- coordinates
  const tmpW = { x: 0, y: 0 }, tmpC = { x: 0, y: 0 };
  function refreshRect() {
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    rect.left = r.left; rect.top = r.top; rect.width = Math.max(1, r.width); rect.height = Math.max(1, r.height);
  }
  function worldOf(clientX, clientY) {
    tmpW.x = view.x + (clientX - rect.left) / rect.width * view.w;
    tmpW.y = view.y + (clientY - rect.top) / rect.height * view.h;
    return tmpW;
  }
  function clientOf(wx, wy) {
    tmpC.x = rect.left + (wx - view.x) / view.w * rect.width;
    tmpC.y = rect.top + (wy - view.y) / view.h * rect.height;
    return tmpC;
  }
  function plotAt(wx, wy) {
    const c = Math.floor((wx - FX) / TILE), r = Math.floor((wy - FY) / TILE);
    if (c < 0 || r < 0 || c >= L.cols || r >= L.rows) return -1;
    return r * MC + c;
  }

  // ---------------------------------------------------------------- input
  function touchAt(st, wx, wy) {
    const i = plotAt(wx, wy);
    if (i < 0 || st.touched[i]) return;
    st.touched[i] = 1;
    state.stats.taps++;
    const pl = state.plots[i];
    if (!pl.crop) plantPlot(i, false);
    else if (pl.p < 1) boostPlot(i);
    else harvestPlot(i, false, st);
  }
  function tryBee(clientX, clientY) {
    if (!bee.on) return false;
    const p = clientOf(bee.x, bee.y - 3);
    const dx = p.x - clientX, dy = p.y - clientY, R = 28;
    if (dx * dx + dy * dy > R * R) return false;
    catchBee();
    return true;
  }
  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    audioUnlock();
    refreshRect();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
    const st = { touched: new Uint8Array(NPLOTS), combo: 0, lx: 0, ly: 0, cxCss: 0, cyCss: 0 };
    strokes.set(e.pointerId, st);
    st.cxCss = e.clientX - rect.left; st.cyCss = e.clientY - rect.top;
    const w = worldOf(e.clientX, e.clientY);
    st.lx = w.x; st.ly = w.y;
    if (tryBee(e.clientX, e.clientY)) return;
    if (L.signX >= 0 && w.x >= L.stripX0 && w.x < L.stripX1 && w.y >= L.stripY0 && w.y < L.stripY1) emit('sign', {});
    touchAt(st, w.x, w.y);
  }
  function onMove(e) {
    const st = strokes.get(e.pointerId);
    if (!st) return;
    e.preventDefault();
    st.cxCss = e.clientX - rect.left; st.cyCss = e.clientY - rect.top;
    tryBee(e.clientX, e.clientY);
    const w = worldOf(e.clientX, e.clientY);
    const dx = w.x - st.lx, dy = w.y - st.ly, dist = Math.sqrt(dx * dx + dy * dy);
    const n = Math.max(1, Math.ceil(dist / 3));
    const x0 = st.lx, y0 = st.ly, x1 = w.x, y1 = w.y;
    for (let k = 1; k <= n; k++) touchAt(st, x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n);
    st.lx = x1; st.ly = y1;
  }
  function onUp(e) { strokes.delete(e.pointerId); }

  // ---------------------------------------------------------------- canvas sizing + view
  function resize() {
    if (!canvas) return;
    const parent = canvas.parentElement || document.body;
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = Math.max(1, Math.round(parent.clientWidth * dpr)), h = Math.max(1, Math.round(parent.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    refreshRect();
  }
  function fitView() {
    const A = canvas.width / Math.max(1, canvas.height);
    let w = tview.bw, h = tview.bh;
    if (w / h < A) w = h * A; else h = w / A;
    let x = tview.bx + tview.bw / 2 - w / 2, y = tview.by + tview.bh / 2 - h / 2;
    x = w <= WW ? clamp(x, 0, WW - w) : (WW - w) / 2;
    y = h <= WH ? clamp(y, 0, WH - h) : (WH - h) / 2;
    tview.x = x; tview.y = y; tview.w = w; tview.h = h;
  }
  function updView(rdt) {
    fitView();
    if (!view.init) { view.x = tview.x; view.y = tview.y; view.w = tview.w; view.h = tview.h; view.init = true; return; }
    const k = 1 - Math.exp(-rdt * 3.2);
    view.x += (tview.x - view.x) * k; view.y += (tview.y - view.y) * k;
    view.w += (tview.w - view.w) * k;
    view.h = view.w * canvas.height / Math.max(1, canvas.width); // keep pixels square while zooming
  }

  // ---------------------------------------------------------------- rendering
  function renderWorld(rdt) {
    const g = wctx, pl = state.plots, t = clock, still = calm();
    g.drawImage(stat, 0, 0);
    // crops
    for (let k = 0; k < ownedN; k++) {
      const i = owned[k], q = pl[i];
      if (plotPop[i] > 0) plotPop[i] = Math.max(0, plotPop[i] - rdt * 5);
      if (plotFlash[i] > 0) plotFlash[i] -= rdt;
      if (!q.crop) continue;
      const x0 = plotX[i], y0 = plotY[i];
      const pop = plotPop[i] > 0 ? Math.round(Math.sin(plotPop[i] * Math.PI) * 2) : 0;
      if (q.p >= 1) {
        const s = q.gold ? sGold(q.crop) : sCrop(q.crop);
        const b = still ? 0 : Math.round(Math.abs(Math.sin(t * 4.5 + i * 0.9)) * 1.6);
        g.drawImage(s, x0 + ((TILE - s.width) >> 1), y0 + TILE - 3 - s.height - b - pop);
        if (q.gold && Math.random() < rdt * 3 * fxMul()) addP(x0 + rand(3, 13), y0 + rand(1, 11), 0, -6, 0.6, Math.random() < 0.5 ? C_WHITE : C_GOLD, 1, 0, 1);
      } else {
        const sg = q.p < 0.34 ? 0 : q.p < 0.67 ? 1 : 2;
        const s = sSprout(sg, q.crop);
        g.drawImage(s, x0 + ((TILE - s.width) >> 1), y0 + TILE - 4 - s.height - pop);
        g.fillStyle = 'rgba(43,29,46,0.6)'; g.fillRect(x0 + 2, y0 + TILE - 3, TILE - 4, 2);
        g.fillStyle = plotFlash[i] > 0 ? '#ffffff' : q.p > 0.85 ? '#d6ff7a' : '#8ff06a';
        g.fillRect(x0 + 2, y0 + TILE - 3, Math.max(1, Math.round((TILE - 4) * q.p)), 2);
      }
    }
    // farmhands, back to front
    for (let a = 1; a < wsorted.length; a++) { const w = wsorted[a]; let b = a - 1; while (b >= 0 && wsorted[b].y > w.y) { wsorted[b + 1] = wsorted[b]; b--; } wsorted[b + 1] = w; }
    g.fillStyle = 'rgba(43,29,46,0.28)';
    for (let k = 0; k < wsorted.length; k++) { const w = wsorted[k]; g.fillRect(Math.round(w.x) - 3, Math.round(w.y) - 1, 6, 2); }
    for (let k = 0; k < wsorted.length; k++) {
      const w = wsorted[k];
      const f = w.st === W_WORK ? (((w.t * 8) | 0) & 1 ? 2 : 0) : w.moving ? ((w.anim / 3) | 0) & 1 : 0;
      const s = sWorker(w.variant, w.st === W_WORK ? 2 : f, w.face < 0);
      const hop = w.hop > 0 ? Math.round(Math.sin((1 - w.hop) * Math.PI) * 3) : 0;
      g.drawImage(s, Math.round(w.x - s.width / 2), Math.round(w.y - s.height) - hop);
    }
    // flying crops
    for (const f of flies) {
      if (!f.on) continue;
      f.t += rdt; if (f.t >= f.life) { f.on = false; continue; }
      f.vy += 160 * rdt; f.x += f.vx * rdt; f.y += f.vy * rdt;
      g.globalAlpha = Math.min(1, (f.life - f.t) / f.life * 2);
      g.drawImage(f.c, Math.round(f.x - f.c.width / 2), Math.round(f.y - f.c.height / 2));
    }
    g.globalAlpha = 1;
    // bee
    if (bee.on) {
      const s = sBee(((t * 14) | 0) & 1, bee.dir < 0);
      g.fillStyle = 'rgba(43,29,46,0.18)'; g.fillRect(Math.round(bee.x) - 3, Math.round(bee.y) + 9, 6, 1);
      g.drawImage(s, Math.round(bee.x - s.width / 2), Math.round(bee.y - s.height / 2));
      bee.trail -= rdt;
      if (bee.trail <= 0) { bee.trail = still ? 0.3 : 0.08; addP(bee.x - bee.dir * 4, bee.y, -bee.dir * 4, 2, 0.6, Math.random() < 0.5 ? C_GOLD : C_WHITE, 1, 0, 1); }
    }
    updParticles(rdt);
    drawParticles(g);
  }
  const fontCache = {};
  function fontPx(px) { return fontCache[px] || (fontCache[px] = '700 ' + px + 'px ' + FONT); }
  function renderMain(rdt) {
    const cw = canvas.width, ch = canvas.height;
    const c = ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    let sx = 0, sy = 0;
    if (shake > 0.05 && !calm()) { sx = (Math.random() * 2 - 1) * shake * dpr; sy = (Math.random() * 2 - 1) * shake * dpr; }
    shake = Math.max(0, shake - rdt * shake * 9 - rdt);
    const s = cw / view.w;
    // clamp the source rect to the world and place it accordingly
    const x0 = Math.max(0, view.x), y0 = Math.max(0, view.y);
    const x1 = Math.min(WW, view.x + view.w), y1 = Math.min(WH, view.y + view.h);
    if (x0 > view.x || y0 > view.y || x1 < view.x + view.w || y1 < view.y + view.h || sx || sy) { c.fillStyle = DGRASS; c.fillRect(0, 0, cw, ch); }
    c.drawImage(world, x0, y0, x1 - x0, y1 - y0, (x0 - view.x) * s + sx, (y0 - view.y) * s + sy, (x1 - x0) * s, (y1 - y0) * s);
    // floating text
    if (txOn > 0) {
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.strokeStyle = PLUM;
      for (const t of texts) {
        if (!t.on) continue;
        t.t += rdt;
        if (t.t >= t.life) { t.on = false; txOn--; continue; }
        const u = t.t / t.life;
        const pop = u < 0.12 ? 0.5 + (u / 0.12) * 0.75 : u < 0.22 ? 1.25 - ((u - 0.12) / 0.1) * 0.25 : 1;
        const px = Math.max(6, Math.round(t.size * dpr * (calm() ? 1 : pop)));
        const ease = 1 - (1 - u) * (1 - u);
        let X, Y;
        if (t.screen) { X = t.x * dpr; Y = (t.y - ease * t.rise) * dpr; }
        else { X = (t.x - view.x) * s + t.dx * ease * dpr; Y = (t.y - view.y) * s - ease * t.rise * dpr; }
        c.globalAlpha = u > 0.65 ? (1 - u) / 0.35 : 1;
        c.font = fontPx(px);
        c.lineWidth = Math.max(2, px * 0.24);
        c.strokeText(t.s, X + sx, Y + sy);
        c.fillStyle = t.col;
        c.fillText(t.s, X + sx, Y + sy);
      }
      c.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------- main loop
  let fpsAcc = 0, fpsN = 0, fps = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (lastTs < 0) { lastTs = ts; return; }
    let real = (ts - lastTs) / 1000;
    lastTs = ts;
    if (!(real >= 0)) real = 0;
    if (real > 0.25) { catchUp(real * timeScale); real = 0.016; }
    else { state.stats.played += real; state.stats.runPlayed += real; simulate(real * timeScale); }
    if (pendingOffline) {
      const o = pendingOffline; pendingOffline = null;
      api.lastOffline = o;
      emit('offline', o); sfx('offline');
    }
    if (document.hidden) return;
    clock += real;
    fpsAcc += real; fpsN++;
    if (fpsAcc >= 1) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
    updView(real);
    renderWorld(real);
    renderMain(real);
  }

  // ---------------------------------------------------------------- analytics
  // GA4 events via GTM (deploy/gtm-sprout-rush-events.json). Built from the game's own events so
  // nothing else has to know about it. Frequent things (buys, mastery) only report milestones.
  const UPG_MILESTONES = [1, 5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 150, 200, 250, 300];
  function setupAnalytics(fresh) {
    const runMin = () => Math.round((state.stats.runPlayed || 0) / 60);
    const unlockedN = () => D.CROPS.filter((c) => state.crops[c.id].unlocked).length;
    on('unlock', (p) => track({ event: 'crop_unlock', crop: p.crop, crop_tier: D.CROPS.findIndex((c) => c.id === p.crop) + 1, run_minutes: runMin() }));
    on('expand', () => { const d = derived(); track({ event: 'field_expand', field_step: d.fieldStep, field_plots: d.plots, run_minutes: runMin() }); });
    on('buy', (p) => {
      const prev = p.level - (p.count || 1);
      if (p.id !== 'expand' && UPG_MILESTONES.some((m) => m > prev && m <= p.level)) track({ event: 'upgrade_buy', upgrade_id: p.id, upgrade_level: p.level, run_minutes: runMin() });
    });
    on('perk', (p) => track({ event: 'perk_buy', perk_id: p.id, perk_level: p.level }));
    on('mastery', (p) => { if (p.level === 1 || p.level % 5 === 0) track({ event: 'mastery_up', crop: p.crop, mastery_level: p.level }); });
    on('combo', (p) => { if (p.n >= 25) track({ event: 'combo_milestone', combo: p.n }); });
    on('buff', (p) => track({ event: 'bee_catch', buff_id: p.id }));
    on('offline', (p) => track({ event: 'offline_return', away_minutes: Math.round((p.away || p.seconds || 0) / 60) }));
    on('setting', (p) => track({ event: 'setting_change', setting: p.key, setting_value: String(p.value) }));
    on('prestige', (p) => track({ event: 'farm_sold', stars: p.stars, stars_total: state.starsEarned, farms_sold: state.stats.prestiges, run_minutes: Math.round((p.runSeconds || 0) / 60) }));
    const d = derived();
    track({ event: 'game_start', new_player: !!fresh, farms_sold: state.stats.prestiges, stars_total: state.starsEarned,
      crops_unlocked: unlockedN(), field_plots: d.plots, farmhands: d.hands });
  }

  // ---------------------------------------------------------------- init
  function init(cv) {
    if (started) return api;
    started = true;
    canvas = cv || document.getElementById('farm');
    ctx = canvas.getContext('2d', { alpha: false });
    canvas.style.touchAction = 'none';
    canvas.style.display = 'block';
    canvas.style.width = '100%'; canvas.style.height = '100%';
    canvas.style.userSelect = 'none'; canvas.style.webkitUserSelect = 'none';
    canvas.style.webkitTapHighlightColor = 'transparent';
    world = document.createElement('canvas'); world.width = WW; world.height = WH;
    wctx = world.getContext('2d');
    stat = document.createElement('canvas'); stat.width = WW; stat.height = WH;
    sctx = stat.getContext('2d');
    wctx.imageSmoothingEnabled = false; sctx.imageSmoothingEnabled = false;

    const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    if (mq) { reducedMotion = mq.matches; const f = (e) => { reducedMotion = e.matches; }; if (mq.addEventListener) mq.addEventListener('change', f); else if (mq.addListener) mq.addListener(f); }

    const loaded = loadState();
    state = loaded.s;
    refreshMastery();
    computeLayout();
    const d = derived();
    setField(d.cols, d.rows);
    syncWorkers(d.hands, false);
    if (loaded.fresh) { seedStarter(); state.lastSave = Date.now(); }
    arReset(state.autoRate);
    scheduleBee();
    setupAnalytics(loaded.fresh);
    if (SR.audio && typeof SR.audio.setEnabled === 'function') { try { SR.audio.setEnabled(state.settings.sound); } catch (e) { } }
    if (!loaded.fresh && state.lastSave > 0) {
      const away = (Date.now() - state.lastSave) / 1000;
      if (away > 60) applyOffline(away);
    }

    resize();
    if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas.parentElement || document.body);
    window.addEventListener('resize', resize);
    window.addEventListener('scroll', refreshRect, { passive: true });
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('lostpointercapture', onUp);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    window.addEventListener('pagehide', save);
    setInterval(() => { if (!document.hidden) save(); }, 5000);
    if (document.fonts && document.fonts.load) { try { document.fonts.load('700 16px "Pixelify Sans"').catch(() => { }); } catch (e) { } }
    save();
    requestAnimationFrame(frame);
    return api;
  }

  // ---------------------------------------------------------------- API
  const api = {
    init,
    get state() { return state; },
    derived, perSec, cropValue, cropColor: cColor,
    upgradeLevel, upgradeCost, maxAffordable, buyUpgrade,
    canUnlock, nextLockedCrop, unlockCrop, selectCrop, masteryInfo,
    perkCost, buyPerk, prestigeGain, prestige,
    buffs, setSetting, save, resetAll, on,
    clientOfWorld: (wx, wy) => { const p = clientOf(wx, wy); return { x: p.x, y: p.y }; },
    plotClient: (i) => { const p = clientOf(cx(i), cy(i)); return { x: p.x, y: p.y }; },
    lastOffline: null,
  };
  SR.game = api;

  window.__sr = {
    get state() { return state; },
    give(n) { addCoins(+n || 0, false, false); return state.coins; },
    speed(x) { timeScale = Math.max(0, +x || 1); return timeScale; },
    ripe() {
      for (let k = 0; k < ownedN; k++) { const i = owned[k], q = state.plots[i]; if (!q.crop) { q.crop = state.selected; q.p = 0; } if (q.p < 1) ripen(i); }
    },
    bee() { if (!bee.on) spawnBee(); return true; },
    beePos() { if (!bee.on) return null; const p = clientOf(bee.x, bee.y - 3); return { x: p.x, y: p.y, wx: bee.x, wy: bee.y }; },
    offline(sec) { const g = applyOffline(+sec || 3600); return g; },
    workers, view, tview,
    fps: () => fps,
    particles: () => pN,
    layout: L,
  };
})();
