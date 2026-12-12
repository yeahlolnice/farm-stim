// Sprout Rush UI: HUD, tabs, shop cards, toasts, buff chips and modals around <canvas id="farm">.
// Reads SR.game.state (never writes it), buys through SR.game.*, listens to SR.game.on(...) events.
// Coin counter animates every frame; card texts refresh ~5x/s by updating existing nodes only.
window.SR = window.SR || {};
(function () {
  'use strict';
  const SR = window.SR;
  const D = window.SR_DATA;
  const $ = (id) => document.getElementById(id);

  let G = null;          // SR.game, resolved at boot
  let built = false;     // events that arrive before the UI is built are queued
  const queued = [];

  // ---------------------------------------------------------------- helpers
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(cls, text) { const b = el('button', cls, text); b.type = 'button'; return b; }
  function setText(e, s) { s = String(s); if (e._t !== s) { e._t = s; e.textContent = s; } }
  function setCls(e, c, on) { on = !!on; if (e.classList.contains(c) !== on) e.classList.toggle(c, on); }
  function setAttr(e, k, v) { v = String(v); if (e.getAttribute(k) !== v) e.setAttribute(k, v); }
  function setHidden(e, h) { h = !!h; if (e.hidden !== h) e.hidden = h; }
  function setWidth(e, f) {
    const w = (Math.max(0, Math.min(1, f)) * 100).toFixed(1) + '%';
    if (e._w !== w) { e._w = w; e.style.width = w; }
  }
  const fmt = (n, frac) => D.fmt(n, frac);
  const mult = (v) => '×' + (v < 10 ? v.toFixed(2) : v < 1000 ? v.toFixed(1) : D.fmt(v));
  const pct = (v) => parseFloat((v * 100).toFixed(1)) + '%';
  const secs = (s) => (s < 10 ? (Math.round(s * 10) / 10) + 's' : D.fmtTime(s));
  const st = () => G.state;

  const mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function calm() {
    return mqReduce.matches || !!(G && G.state && G.state.settings && G.state.settings.calm);
  }
  function play(name, opts) {
    try { if (SR.audio && SR.audio.play) SR.audio.play(name, opts); } catch (e) { /* audio is optional */ }
  }
  function buzz(ms) {
    try {
      const ua = navigator.userActivation;
      if (ua && !ua.hasBeenActive) return;
      if (st().settings.haptics && navigator.vibrate) navigator.vibrate(ms);
    } catch (e) { /* optional */ }
  }
  function anim(e, frames, opts) {
    if (!e || !e.animate || calm()) return null;
    try { return e.animate(frames, opts); } catch (err) { return null; }
  }
  function call(fn, fallback) {
    try { return fn(); } catch (e) { console.error('[SR.ui]', e); return fallback; }
  }

  // ---------------------------------------------------------------- icons
  const iconCache = {};
  const PH = {
    coin: '#ffd23f', coins: '#ffd23f', star: '#ffd23f', hand: '#f4b183', bolt: '#ffe14d', expand: '#c98a4a',
    fert: '#7fd36b', drop: '#7fe9ff', clover: '#4fa84a', basket: '#c98a4a', soil: '#8a5634', head: '#ff7eb6',
    vault: '#9a8cff', moon: '#b9a8ff', bee: '#ffd23f', gear: '#cbbba6', sound: '#7fe9ff', mute: '#cbbba6',
    sprout: '#7fd36b', lock: '#a89a8a',
    carrot: '#ff8a3d', radish: '#ff5d8f', potato: '#c99a5b', corn: '#ffd23f', tomato: '#ff4b3e', pumpkin: '#ff9a1f',
    strawberry: '#ff3d6e', watermelon: '#4fbf5a', sunflower: '#ffcc33', starfruit: '#ffe066', crystal: '#9ad8ff',
    goldapple: '#ffc93c',
  };
  function iconURL(name, scale) {
    const k = name + '@' + scale;
    if (k in iconCache) return iconCache[k];
    let url = null;
    try {
      const S = SR.sprites;
      if (S && S.icon && S.toDataURL) { const c = S.icon(name); if (c) url = S.toDataURL(c, scale); }
    } catch (e) { url = null; }
    iconCache[k] = url;
    return url;
  }
  // <img> of a pixel icon at an integer scale (natural size), or a coloured placeholder if sprites are missing.
  function icon(name, scale, cls) {
    const url = iconURL(name, scale);
    if (url) {
      const img = el('img', 'px' + (cls ? ' ' + cls : ''));
      img.src = url; img.alt = ''; img.draggable = false;
      return img;
    }
    const s = el('span', 'px ph' + (cls ? ' ' + cls : ''));
    s.style.width = s.style.height = (8 * scale) + 'px';
    s.style.background = PH[name] || '#ff7eb6';
    return s;
  }
  function putIcon(holder, name, scale) {
    if (holder._icon === name) return;
    holder._icon = name;
    holder.textContent = '';
    holder.appendChild(icon(name, scale));
  }

  // ---------------------------------------------------------------- refs
  let R = {};
  let tab = 'farm';
  const scrollMem = {};
  let amt = '1';
  try { amt = localStorage.getItem('sproutrush.ui.amt') || '1'; } catch (e) { /* private mode */ }
  if (!['1', '10', 'max'].includes(amt)) amt = '1';

  // ---------------------------------------------------------------- effect previews
  const FX = {
    hand:   { label: 'Farmhands',   get: (d) => d.hands,          f: String },
    speed:  { label: 'Speed',       get: (d) => d.speed,          f: mult },
    expand: { label: 'Field',       get: (d) => d.cols + '×' + d.rows, f: String },
    fert:   { label: 'Growth',      get: (d) => d.growMult,       f: mult },
    market: { label: 'Prices',      get: (d) => d.valueMult,      f: mult },
    thumb:  { label: 'Tap boost',   get: (d) => d.tapPower,       f: pct },
    lucky:  { label: 'Gold chance', get: (d) => d.goldChance,     f: pct },
    bumper: { label: 'Double chance', get: (d) => d.bumperChance, f: pct },
  };
  // Perk previews show the perk's own effect (derived with no coin upgrades).
  const PFX = {
    power: { label: 'Coins',      get: (d) => d.valueMult,  f: mult },
    soil:  { label: 'Growth',     get: (d) => d.growMult,   f: mult },
    head:  { label: 'Head start', get: (d) => d.fieldStep,  f: (v) => '+' + v },
    vault: { label: 'Keep seeds', get: (d) => d.keepSeeds,  f: (v) => (v ? 'Yes' : 'No') },
    nap:   { label: 'Away time',  get: (d) => d.offlineHours, f: (v) => v + 'h' },
    charm: { label: 'Gold chance', get: (d) => d.goldChance - D.GOLD.base, f: (v) => '+' + pct(v) },
    bees:  { label: 'Bees',       get: (d) => d.beeRate,    f: mult },
  };

  // ---------------------------------------------------------------- card building blocks
  function makeCard(iconName, extraCls) {
    const root = el('div', 'card' + (extraCls ? ' ' + extraCls : ''));
    const ico = el('div', 'ico');
    ico.appendChild(icon(iconName, 4));
    const main = el('div', 'main');
    const row = el('div', 'name-row');
    const name = el('span', 'name');
    const lv = el('span', 'lv');
    row.append(name, lv);
    const desc = el('div', 'desc');
    main.append(row, desc);
    root.append(ico, main);
    return { root, ico, main, name, lv, desc };
  }
  function makeFx(parent) {
    const fx = el('div', 'fx');
    const l = el('span', 'fx-l');
    const a = el('span', 'fx-a');
    const arr = el('span', 'fx-arrow', '→');
    const b = el('span', 'fx-b');
    fx.append(l, a, arr, b);
    parent.appendChild(fx);
    return { fx, l, a, arr, b };
  }
  function setFx(fx, label, now, next) {
    setText(fx.l, label);
    setText(fx.a, now);
    const same = next == null || next === now;
    setHidden(fx.arr, same);
    setHidden(fx.b, same);
    if (!same) setText(fx.b, next);
  }
  function makeBuy(currency, onClick) {
    const b = button('btn buy');
    const top = el('span', 'buy-top');
    const ci = el('span', 'buy-ico');
    ci.appendChild(icon(currency, 2));
    const cost = el('span', 'cost');
    top.append(ci, cost);
    const sub = el('span', 'buy-sub');
    b.append(top, sub);
    b.addEventListener('click', onClick);
    return { b, ci, cost, sub };
  }
  // state: 'can' | 'off' | 'maxed'
  function setBuy(bb, state, costText, subText, label) {
    setCls(bb.b, 'can', state === 'can');
    setCls(bb.b, 'off', state === 'off');
    setCls(bb.b, 'maxed', state === 'maxed');
    setAttr(bb.b, 'aria-disabled', state !== 'can');
    setHidden(bb.ci, state === 'maxed');
    setText(bb.cost, costText);
    setText(bb.sub, subText || '');
    setHidden(bb.sub, !subText);
    if (label) setAttr(bb.b, 'aria-label', label);
  }

  // ---------------------------------------------------------------- purchase juice
  let streak = 0, lastBuyT = 0;
  function buyJuice(btnEl, card, label, color) {
    const t = performance.now();
    streak = t - lastBuyT < 700 ? Math.min(streak + 1, 24) : 0;
    lastBuyT = t;
    play('buy', { streak });
    buzz(10);
    anim(card, [{ transform: 'scale(1)' }, { transform: 'scale(1.035)' }, { transform: 'scale(1)' }],
      { duration: 220, easing: 'cubic-bezier(.2,1.6,.4,1)' });
    floaty(btnEl, label, color);
    confetti(btnEl, color);
  }
  function deny(btnEl) {
    play('deny');
    anim(btnEl, [{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' },
      { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 260 });
  }
  function floaty(from, text, color) {
    if (calm() || !from.getBoundingClientRect) return;
    const r = from.getBoundingClientRect();
    const f = el('div', 'floaty', text);
    if (color) f.style.color = color;
    f.style.left = (r.left + r.width / 2) + 'px';
    f.style.top = (r.top + 4) + 'px';
    document.body.appendChild(f);
    const a = anim(f, [
      { transform: 'translate(-50%, 0) scale(.6)', opacity: 0 },
      { transform: 'translate(-50%, -18px) scale(1.15)', opacity: 1, offset: 0.25 },
      { transform: 'translate(-50%, -54px) scale(1)', opacity: 0 },
    ], { duration: 750, easing: 'ease-out' });
    if (a) a.onfinish = () => f.remove(); else f.remove();
  }
  const BITS = ['#ffd23f', '#ff7eb6', '#7fe9ff', '#7fd36b', '#fff6e0'];
  function confetti(from, color) {
    if (calm() || !from.getBoundingClientRect) return;
    const r = from.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (let i = 0; i < 8; i++) {
      const b = el('i', 'bit');
      b.style.background = i === 0 && color ? color : BITS[i % BITS.length];
      b.style.left = cx + 'px'; b.style.top = cy + 'px';
      document.body.appendChild(b);
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
      const dist = 30 + Math.random() * 34;
      const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist;
      const a = anim(b, [
        { transform: 'translate(-50%,-50%)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`, opacity: 1, offset: 0.6 },
        { transform: `translate(calc(-50% + ${dx * 1.15}px), calc(-50% + ${dy + 26}px))`, opacity: 0 },
      ], { duration: 520 + Math.random() * 200, easing: 'cubic-bezier(.2,.8,.4,1)' });
      if (a) a.onfinish = () => b.remove(); else b.remove();
    }
  }

  // ================================================================ HUD
  let shown = 0, lastTarget = 0, lastBump = 0, lastFrame = 0;
  let hold = false, holdVal = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    if (!G || !G.state) return;
    const dt = Math.min(0.1, Math.max(0, (t - lastFrame) / 1000));
    lastFrame = t;
    const real = st().coins;
    const target = hold ? holdVal : real;
    if (target > lastTarget + 1e-9) {
      if (t - lastBump > 110) { bump((target - lastTarget) / Math.max(1, target)); lastBump = t; }
    }
    lastTarget = target;
    const diff = target - shown;
    if (diff !== 0) {
      const k = diff > 0 ? 9 : 14;
      let step = Math.abs(diff) * (1 - Math.exp(-k * dt));
      step = Math.max(step, 25 * dt);           // early game: keep the counter visibly ticking
      if (step >= Math.abs(diff)) shown = target; else shown += Math.sign(diff) * step;
    }
    setText(R.coins, fmt(shown));
  }
  function bump(frac) {
    const s = 1.05 + Math.min(0.13, Math.max(0, frac) * 1.5);
    anim(R.coinbox, [{ transform: 'scale(1)' }, { transform: `scale(${s.toFixed(3)})` }, { transform: 'scale(1)' }],
      { duration: 190, easing: 'ease-out' });
    anim(R.coinIco, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }, { transform: 'rotateY(360deg)' }],
      { duration: 300, easing: 'ease-out' });
  }
  function bigBump() {
    anim(R.coinbox, [{ transform: 'scale(1)' }, { transform: 'scale(1.25) rotate(-2deg)' }, { transform: 'scale(.96)' }, { transform: 'scale(1)' }],
      { duration: 480, easing: 'ease-out' });
  }

  function refreshHud(s) {
    setText(R.persec, '+' + fmt(call(() => G.perSec(), 0) || 0, true) + '/s');
    const showStars = s.stars > 0 || s.starsEarned > 0;
    setHidden(R.starsPill, !showStars);
    if (showStars) setText(R.stars, fmt(s.stars));
    const c = D.CROP[s.selected];
    if (c) {
      putIcon(R.seedIco, c.id, 3);
      setText(R.seedName, c.name);
      setAttr(R.seedChip, 'aria-label', 'Planting ' + c.name + ', open seeds');
    }
    setHidden(R.hint, !(s.stats && s.stats.harvests === 0) || hintGone);
  }
  let hintGone = false;

  // ================================================================ tabs
  function selectTab(name, sound) {
    if (!R.panes[name]) return;
    if (tab) scrollMem[tab] = R.panel.scrollTop;
    tab = name;
    for (const k in R.tabs) {
      const on = k === name;
      setAttr(R.tabs[k], 'aria-selected', on);
      R.tabs[k].tabIndex = on ? 0 : -1;
      setCls(R.tabs[k], 'active', on);
      setHidden(R.panes[k], !on);
    }
    R.panel.scrollTop = scrollMem[name] || 0;
    if (sound) play('tab');
    refresh();
  }
  function refreshBadges(s) {
    const farm = D.UPGRADES.some((u) => (s.upg[u.id] || 0) < u.max && call(() => G.upgradeCost(u.id, 1), Infinity) <= s.coins);
    const nxt = nextLocked(s);
    const seeds = !!nxt && nxt.cost <= s.coins;
    const gain = call(() => G.prestigeGain(), 0) || 0;
    const stars = D.PERKS.some((p) => (s.perks[p.id] || 0) < p.max && call(() => G.perkCost(p.id), Infinity) <= s.stars) ||
      (gain > 0 && !(s.stats && s.stats.prestiges > 0));
    setHidden(R.dots.farm, !farm);
    setHidden(R.dots.seeds, !seeds);
    setHidden(R.dots.stars, !stars);
  }
  function nextLocked(s) {
    for (const c of D.CROPS) if (!(s.crops[c.id] && s.crops[c.id].unlocked)) return c;
    return null;
  }

  // ================================================================ Farm tab
  const farmCards = {};
  let amtBtns = {};
  function buildFarm() {
    const pane = R.panes.farm;
    pane.textContent = '';
    const bar = el('div', 'amtbar');
    bar.appendChild(el('span', 'amtlabel', 'Buy'));
    const seg = el('div', 'seg');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'Buy amount');
    amtBtns = {};
    for (const m of ['1', '10', 'max']) {
      const b = button('seg-btn', m === 'max' ? 'Max' : 'x' + m);
      b.addEventListener('click', () => {
        if (amt === m) return;
        amt = m;
        try { localStorage.setItem('sproutrush.ui.amt', m); } catch (e) { /* ignore */ }
        play('tab');
        refreshAmt();
        refresh();
      });
      amtBtns[m] = b;
      seg.appendChild(b);
    }
    bar.appendChild(seg);
    pane.appendChild(bar);
    for (const u of D.UPGRADES) {
      const c = makeCard(u.icon);
      setText(c.name, u.name);
      setText(c.desc, u.desc);
      c.fx = makeFx(c.root);
      c.buy = makeBuy('coin', () => onBuyUpgrade(u, c));
      c.root.appendChild(c.buy.b);
      farmCards[u.id] = c;
      pane.appendChild(c.root);
    }
    refreshAmt();
  }
  function refreshAmt() {
    for (const m in amtBtns) { setAttr(amtBtns[m], 'aria-pressed', m === amt); setCls(amtBtns[m], 'on', m === amt); }
  }
  function upgPlan(u, s) {
    const lvl = G.upgradeLevel(u.id);
    if (lvl >= u.max) return { lvl, maxed: true, count: 0, cost: Infinity };
    if (amt === 'max') {
      const m = G.maxAffordable(u.id);
      if (m && m.count > 0) return { lvl, count: m.count, cost: m.cost };
      return { lvl, count: 1, cost: G.upgradeCost(u.id, 1) };
    }
    const count = Math.max(1, Math.min(+amt, u.max - lvl));
    return { lvl, count, cost: G.upgradeCost(u.id, count) };
  }
  function onBuyUpgrade(u, c) {
    const s = st();
    const plan = call(() => upgPlan(u, s), null);
    if (!plan || plan.maxed) { play('deny'); return; }
    const n = call(() => G.buyUpgrade(u.id, amt === 'max' ? 'max' : plan.count), 0) || 0;
    if (n > 0) {
      buyJuice(c.buy.b, c.root, '+' + n, null);
      refresh();
    } else deny(c.buy.b);
  }
  function refreshFarm(s) {
    const now = D.derive(s.upg, s.perks);
    for (const u of D.UPGRADES) {
      const c = farmCards[u.id];
      if (!c) continue;
      const p = upgPlan(u, s);
      setText(c.lv, p.maxed ? 'MAX' : 'Lv ' + p.lvl);
      setCls(c.lv, 'max', !!p.maxed);
      const fx = FX[u.id];
      if (p.maxed) setFx(c.fx, fx.label, fx.f(fx.get(now)), null);
      else {
        const nu = Object.assign({}, s.upg); nu[u.id] = p.lvl + p.count;
        setFx(c.fx, fx.label, fx.f(fx.get(now)), fx.f(fx.get(D.derive(nu, s.perks))));
      }
      const can = !p.maxed && p.cost <= s.coins;
      setBuy(c.buy, p.maxed ? 'maxed' : can ? 'can' : 'off', p.maxed ? 'MAX' : fmt(p.cost),
        p.count > 1 ? '+' + p.count + ' lv' : '',
        p.maxed ? u.name + ' maxed' : 'Buy ' + p.count + ' ' + u.name + ' for ' + fmt(p.cost) + ' coins');
      setCls(c.root, 'is-max', !!p.maxed);
    }
  }

  // ================================================================ Seeds tab
  let seedSig = '';
  let seedCards = {};
  function seedSignature(s) { return D.CROPS.map((c) => (s.crops[c.id] && s.crops[c.id].unlocked ? 1 : 0)).join(''); }
  function buildSeeds(s) {
    seedSig = seedSignature(s);
    seedCards = {};
    const pane = R.panes.seeds;
    pane.textContent = '';
    pane.appendChild(el('p', 'pane-tip', 'Pick what to plant. Your farmhands plant it too!'));
    let foundNext = false;
    for (const crop of D.CROPS) {
      const cs = s.crops[crop.id];
      if (cs && cs.unlocked) {
        const c = makeCard(crop.id, 'seed');
        setText(c.name, crop.name);
        c.desc.textContent = '';
        c.val = el('span', 'val');
        c.grow = el('span', 'grow');
        c.desc.append(c.val, el('span', 'sep', '·'), c.grow);
        const mrow = el('div', 'mrow');
        c.mtxt = el('span', 'mtxt');
        c.mnum = el('span', 'mnum');
        mrow.append(c.mtxt, c.mnum);
        const bar = el('div', 'bar');
        c.fill = el('i');
        bar.appendChild(c.fill);
        const mw = el('div', 'fx mwrap');
        mw.append(mrow, bar);
        c.root.appendChild(mw);
        c.btn = button('btn plant');
        c.btn.addEventListener('click', () => {
          if (st().selected === crop.id) return;
          call(() => G.selectCrop(crop.id));
          play('tab');
          anim(c.root, [{ transform: 'scale(1)' }, { transform: 'scale(1.03)' }, { transform: 'scale(1)' }], { duration: 200 });
          refresh();
        });
        c.root.appendChild(c.btn);
        seedCards[crop.id] = c;
        pane.appendChild(c.root);
      } else if (!foundNext) {
        foundNext = true;
        const c = makeCard(crop.id, 'seed next');
        setText(c.name, crop.name);
        setText(c.lv, 'NEW');
        c.lv.classList.add('new');
        c.fx = makeFx(c.root);
        c.buy = makeBuy('coin', () => {
          const ok = call(() => G.unlockCrop(crop.id), false);
          if (ok) {
            buyJuice(c.buy.b, c.root, 'NEW!', null);   // game.js plays the 'unlock' fanfare
            refresh();
          } else deny(c.buy.b);
        });
        c.root.appendChild(c.buy.b);
        seedCards[crop.id] = c;
        c.next = true;
        pane.appendChild(c.root);
      } else {
        const c = makeCard(crop.id, 'seed sil');
        setText(c.name, '???');
        setText(c.desc, 'Unlock the seed before it to find out.');
        const lock = el('div', 'lockbox');
        lock.appendChild(icon('lock', 3));
        c.root.appendChild(lock);
        pane.appendChild(c.root);
      }
    }
    if (!foundNext) pane.appendChild(el('p', 'pane-tip done', 'Every seed unlocked. What a farm!'));
  }
  function growTime(crop, d) { return crop.grow / d.growMult; }
  function refreshSeeds(s) {
    if (seedSignature(s) !== seedSig) buildSeeds(s);
    const d = call(() => G.derived(), null) || D.derive(s.upg, s.perks);
    for (const id in seedCards) {
      const c = seedCards[id];
      const crop = D.CROP[id];
      const value = call(() => G.cropValue(id), crop.value) || 0;
      if (c.next) {
        setText(c.desc, 'Worth ' + fmt(value, true) + ' each, grows in ' + secs(growTime(crop, d)) + '.');
        setFx(c.fx, 'vs ' + (s.selected && D.CROP[s.selected] ? D.CROP[s.selected].name : 'now'),
          fmt(call(() => G.cropValue(s.selected), 0) || 0, true), fmt(value, true));
        const can = crop.cost <= s.coins;
        setBuy(c.buy, can ? 'can' : 'off', fmt(crop.cost), 'Unlock', 'Unlock ' + crop.name + ' for ' + fmt(crop.cost) + ' coins');
        continue;
      }
      const h = (s.crops[id] && s.crops[id].harvests) || 0;
      const lvl = D.masteryLevel(h);
      const lo = D.masteryNeed(lvl), hi = D.masteryNeed(lvl + 1);
      setText(c.lv, 'M' + lvl);
      setAttr(c.lv, 'title', 'Mastery level ' + lvl);
      setText(c.val, fmt(value, true) + ' each');
      setText(c.grow, secs(growTime(crop, d)));
      setText(c.mtxt, 'Mastery ' + mult(D.masteryMult(lvl)));
      setText(c.mnum, fmt(h) + ' / ' + fmt(hi));
      setWidth(c.fill, (h - lo) / Math.max(1, hi - lo));
      const sel = s.selected === id;
      setCls(c.root, 'selected', sel);
      setCls(c.btn, 'on', sel);
      setText(c.btn, sel ? 'Planting' : 'Plant');
      setAttr(c.btn, 'aria-pressed', sel);
      setAttr(c.btn, 'aria-label', (sel ? 'Planting ' : 'Plant ') + crop.name);
    }
  }

  // ================================================================ Stars tab
  const perkCards = {};
  const SH = {};
  function buildStars() {
    const pane = R.panes.stars;
    pane.textContent = '';
    // teaser (before the first sale is possible)
    SH.teaser = el('div', 'card hero teaser');
    const ti = el('div', 'ico big'); ti.appendChild(icon('star', 5));
    const tm = el('div', 'main');
    tm.append(el('div', 'name', 'Sell the farm'));
    SH.teaserTxt = el('div', 'desc');
    const tb = el('div', 'bar gold'); SH.teaserFill = el('i'); tb.appendChild(SH.teaserFill);
    SH.teaserNum = el('div', 'mnum right');
    tm.append(SH.teaserTxt, tb, SH.teaserNum);
    SH.teaser.append(ti, tm);
    // full header
    SH.full = el('div', 'card hero sell');
    const fi = el('div', 'ico big'); fi.appendChild(icon('star', 5));
    const fm = el('div', 'main');
    SH.have = el('div', 'name');
    SH.sub = el('div', 'desc');
    const fb = el('div', 'bar gold'); SH.fullFill = el('i'); fb.appendChild(SH.fullFill);
    SH.fullNum = el('div', 'mnum right');
    fm.append(SH.have, SH.sub, fb, SH.fullNum);
    SH.sell = button('btn sell-btn');
    SH.sellTop = el('span', 'buy-top');
    SH.sellSub = el('span', 'buy-sub', 'Sell farm');
    SH.sell.append(SH.sellTop, SH.sellSub);
    SH.sell.addEventListener('click', () => {
      const g = call(() => G.prestigeGain(), 0) || 0;
      if (g > 0) openPrestige(); else deny(SH.sell);
    });
    SH.full.append(fi, fm, SH.sell);
    pane.append(SH.teaser, SH.full);
    pane.appendChild(el('h3', 'pane-h', 'Star perks · forever'));
    for (const p of D.PERKS) {
      const c = makeCard(p.icon, 'perk');
      setText(c.name, p.name);
      setText(c.desc, p.desc);
      c.fx = makeFx(c.root);
      c.buy = makeBuy('star', () => {
        const ok = call(() => G.buyPerk(p.id), false);
        if (ok) { buyJuice(c.buy.b, c.root, '+1', '#ffd23f'); refresh(); } else deny(c.buy.b);
      });
      c.root.appendChild(c.buy.b);
      perkCards[p.id] = c;
      pane.appendChild(c.root);
    }
  }
  function refreshStars(s) {
    const P = D.PRESTIGE;
    const gain = call(() => G.prestigeGain(), 0) || 0;
    const full = gain > 0 || s.starsEarned > 0 || (s.stats && s.stats.prestiges > 0);
    setHidden(SH.teaser, full);
    setHidden(SH.full, !full);
    if (!full) {
      setText(SH.teaserTxt, 'Earn ' + fmt(P.minCoins) + ' coins in one farm to sell it for stars. Stars buy permanent perks.');
      setWidth(SH.teaserFill, s.runCoins / P.minCoins);
      setText(SH.teaserNum, fmt(s.runCoins) + ' / ' + fmt(P.minCoins));
    } else {
      setText(SH.have, 'You have ' + fmt(s.stars) + ' ★');
      let goal;
      if (gain > 0) {
        goal = Math.max(P.minCoins, P.base * Math.pow(gain + 1, 1 / P.exp));
        setText(SH.sub, 'This farm earned ' + fmt(s.runCoins) + '. Next ★ at ' + fmt(goal) + '.');
      } else {
        goal = P.minCoins;
        setText(SH.sub, 'Earn ' + fmt(P.minCoins) + ' coins this farm to sell it again.');
      }
      const lo = gain > 0 ? Math.max(P.minCoins, P.base * Math.pow(gain, 1 / P.exp)) : 0;
      setWidth(SH.fullFill, (s.runCoins - lo) / Math.max(1, goal - lo));
      setText(SH.fullNum, fmt(s.runCoins) + ' / ' + fmt(goal));
      setText(SH.sellTop, '+' + fmt(gain) + ' ★');
      setCls(SH.sell, 'can', gain > 0);
      setCls(SH.sell, 'off', gain <= 0);
      setAttr(SH.sell, 'aria-disabled', gain <= 0);
      setAttr(SH.sell, 'aria-label', gain > 0 ? 'Sell the farm for ' + gain + ' stars' : 'Not enough coins to sell the farm yet');
    }
    const now = D.derive({}, s.perks);
    for (const p of D.PERKS) {
      const c = perkCards[p.id];
      const lvl = s.perks[p.id] || 0;
      const maxed = lvl >= p.max;
      const cost = maxed ? Infinity : call(() => G.perkCost(p.id), Infinity);
      setText(c.lv, maxed ? 'MAX' : p.max === 1 ? (lvl ? 'Owned' : 'Lv 0') : 'Lv ' + lvl);
      setCls(c.lv, 'max', maxed);
      const fx = PFX[p.id];
      if (maxed) setFx(c.fx, fx.label, fx.f(fx.get(now)), null);
      else {
        const np = Object.assign({}, s.perks); np[p.id] = lvl + 1;
        setFx(c.fx, fx.label, fx.f(fx.get(now)), fx.f(fx.get(D.derive({}, np))));
      }
      const can = !maxed && cost <= s.stars;
      setBuy(c.buy, maxed ? 'maxed' : can ? 'can' : 'off', maxed ? 'MAX' : fmt(cost), '',
        maxed ? p.name + ' maxed' : 'Buy ' + p.name + ' for ' + fmt(cost) + ' stars');
      setCls(c.root, 'is-max', maxed);
    }
  }

  // ================================================================ buff chips
  const chips = {};
  const buffDur = {};
  const BUFF_ICON = { gold: 'coin', grow: 'sprout', rush: 'bolt', windfall: 'coins' };
  function refreshBuffs() {
    const list = call(() => G.buffs(), []) || [];
    const seen = {};
    for (const b of list) {
      if (!(b.left > 0)) continue;
      seen[b.id] = 1;
      let c = chips[b.id];
      if (!c) {
        c = { root: el('div', 'chip buff-' + b.id) };
        c.root.appendChild(icon(BUFF_ICON[b.id] || 'bee', 2));
        c.name = el('span', 'chip-name', b.name || b.id);
        c.t = el('span', 'chip-t');
        const bar = el('span', 'chip-bar');
        c.fill = el('i');
        bar.appendChild(c.fill);
        c.root.append(c.name, c.t, bar);
        R.buffs.appendChild(c.root);
        chips[b.id] = c;
        if (!buffDur[b.id] || buffDur[b.id] < b.left) buffDur[b.id] = b.left;
      }
      setText(c.t, Math.ceil(b.left) + 's');
      setCls(c.root, 'low', b.left < 4);
      setWidth(c.fill, b.left / (buffDur[b.id] || b.left));
    }
    for (const id in chips) {
      if (!seen[id]) { chips[id].root.remove(); delete chips[id]; delete buffDur[id]; }
    }
  }

  // ================================================================ toasts
  function toast(iconName, text, kind) {
    if (!R.toasts) return;
    const t = el('div', 'toast' + (kind ? ' ' + kind : ''));
    t.appendChild(icon(iconName, 3));
    t.appendChild(el('span', 'toast-t', text));
    R.toasts.appendChild(t);
    while (R.toasts.children.length > 3) R.toasts.firstChild.remove();
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 320);
    }, 2600);
  }

  // ================================================================ modals
  let modal = null;
  function openModal(opts) {
    closeModal(true);
    const root = R.modalRoot;
    const back = el('div', 'modal-back');
    const box = el('div', 'modal' + (opts.cls ? ' ' + opts.cls : ''));
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    const h = el('h2', 'modal-title', opts.title);
    h.id = 'modal-title';
    box.setAttribute('aria-labelledby', h.id);
    box.appendChild(h);
    const dismiss = opts.dismiss !== false;
    if (dismiss) {
      const x = button('modal-x', '×');
      x.setAttribute('aria-label', 'Close');
      x.addEventListener('click', () => closeModal());
      box.appendChild(x);
    }
    const body = el('div', 'modal-body');
    box.appendChild(body);
    back.appendChild(box);
    root.appendChild(back);
    const prevFocus = document.activeElement;
    modal = { back, box, opts, dismiss, prevFocus };
    opts.build(body, () => closeModal());
    if (dismiss) back.addEventListener('click', (e) => { if (e.target === back) closeModal(); });
    const first = box.querySelector('.modal-body .btn') || box.querySelector('button');
    if (first) setTimeout(() => { try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 30);
  }
  function closeModal(silent) {
    if (!modal) return;
    const m = modal;
    modal = null;
    m.back.classList.add('out');
    setTimeout(() => m.back.remove(), calm() ? 0 : 160);
    if (m.opts.onClose) call(() => m.opts.onClose(!!silent));
    if (m.prevFocus && m.prevFocus.focus && document.contains(m.prevFocus)) {
      try { m.prevFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  function openSettings() {
    play('tab');
    openModal({
      title: 'Settings', cls: 'settings',
      build(body) {
        const s = st();
        const rows = [
          ['sound', 'Sound', 'Cute bleeps and bloops'],
          ['haptics', 'Vibration', 'A tiny buzz when you buy'],
          ['calm', 'Calm mode', 'No shake, pulsing or bouncing'],
        ];
        for (const [key, label, hint] of rows) {
          const row = el('div', 'set-row');
          const txt = el('div', 'set-txt');
          txt.append(el('div', 'set-l', label), el('div', 'set-h', hint));
          const sw = button('switch');
          sw.setAttribute('role', 'switch');
          sw.setAttribute('aria-label', label);
          sw.appendChild(el('i', 'knob'));
          const sync = () => setAttr(sw, 'aria-checked', !!st().settings[key]);
          sync();
          sw.addEventListener('click', () => {
            const v = !st().settings[key];
            call(() => G.setSetting(key, v));
            if (key === 'sound') { try { if (SR.audio && SR.audio.setEnabled) SR.audio.setEnabled(v); } catch (e) { /* ignore */ } }
            sync();
            applyCalm();
            play('tab');
            buzz(8);
          });
          row.append(txt, sw);
          body.appendChild(row);
        }
        body.appendChild(el('h3', 'modal-h', 'Your farm so far'));
        const dl = el('dl', 'stats');
        const S = s.stats || {};
        const stats = [
          ['Coins earned', fmt(s.totalCoins || 0)],
          ['Harvests', fmt(S.harvests || 0)],
          ['Golden crops', fmt(S.golds || 0)],
          ['Taps', fmt(S.taps || 0)],
          ['Best combo', fmt(S.bestCombo || 0)],
          ['Bees caught', fmt(S.bees || 0)],
          ['Farms sold', fmt(S.prestiges || 0)],
          ['Stars earned', fmt(s.starsEarned || 0)],
          ['Time played', D.fmtTime(S.played || 0)],
        ];
        for (const [k, v] of stats) { dl.append(el('dt', '', k), el('dd', '', v)); }
        body.appendChild(dl);
        const wipe = el('div', 'wipe');
        const wbtn = button('btn danger', 'Wipe save');
        wbtn.addEventListener('click', () => {
          wipe.textContent = '';
          wipe.appendChild(el('p', 'wipe-q', 'Erase everything, stars and mastery too? This cannot be undone.'));
          const row = el('div', 'btn-row');
          const no = button('btn soft', 'Keep it');
          const yes = button('btn danger', 'Wipe it');
          no.addEventListener('click', () => { closeModal(); });
          yes.addEventListener('click', () => { call(() => G.resetAll()); });
          row.append(no, yes);
          wipe.appendChild(row);
          play('deny');
          setTimeout(() => no.focus(), 20);
        });
        wipe.appendChild(wbtn);
        body.appendChild(wipe);
      },
    });
  }

  function openPrestige() {
    const gain = call(() => G.prestigeGain(), 0) || 0;
    if (gain <= 0) return;
    play('tab');
    const keep = !!D.derive(st().upg, st().perks).keepSeeds;
    openModal({
      title: 'Sell the farm?', cls: 'prestige',
      build(body, close) {
        const big = el('div', 'big-gain');
        big.append(icon('star', 5), el('span', '', '+' + fmt(gain)));
        body.appendChild(big);
        body.appendChild(el('p', 'modal-p', 'Start a fresh little farm and get ' + fmt(gain) + ' stars to spend on perks that last forever.'));
        const cols = el('div', 'two-col');
        const reset = el('div', 'col reset');
        reset.appendChild(el('h4', '', 'Starts over'));
        const rl = el('ul');
        const resets = ['Coins', 'Upgrades & field', 'Farmhands'];
        if (!keep) resets.push('Seed unlocks');
        for (const t of resets) rl.appendChild(el('li', '', t));
        reset.appendChild(rl);
        const stay = el('div', 'col stay');
        stay.appendChild(el('h4', '', 'You keep'));
        const sl = el('ul');
        const stays = ['Stars & perks', 'Crop mastery', 'Stats & settings'];
        if (keep) stays.push('Seed unlocks');
        for (const t of stays) sl.appendChild(el('li', '', t));
        stay.appendChild(sl);
        cols.append(reset, stay);
        body.appendChild(cols);
        const row = el('div', 'btn-row');
        const no = button('btn soft', 'Keep farming');
        const yes = button('btn can go', 'Sell for ' + fmt(gain) + ' ★');
        no.addEventListener('click', close);
        yes.addEventListener('click', () => {
          const g = call(() => G.prestigeGain(), 0) || 0;
          if (g <= 0) { close(); return; }
          call(() => G.prestige());                // game.js plays 'prestige' and vibrates
          close();
          lastTarget = st().coins;
          refresh();
        });
        row.append(no, yes);
        body.appendChild(row);
      },
    });
  }

  function onOffline(p) {
    const coins = +p.coins || 0;
    if (coins <= 0) return;
    hold = true;
    holdVal = Math.max(0, st().coins - coins);
    shown = holdVal;
    lastTarget = holdVal;
    openModal({
      title: 'Welcome back!', cls: 'welcome',
      build(body, close) {
        const shower = el('div', 'shower');
        if (!calm()) {
          for (let i = 0; i < 16; i++) {
            const c = icon('coin', 3, 'drop-coin');
            c.style.left = (4 + Math.random() * 88) + '%';
            c.style.animationDelay = (Math.random() * 1.6).toFixed(2) + 's';
            c.style.animationDuration = (1.4 + Math.random() * 1.2).toFixed(2) + 's';
            shower.appendChild(c);
          }
        }
        body.appendChild(shower);
        body.appendChild(el('p', 'modal-p center', 'Your farmhands kept busy for ' + D.fmtTime(+p.seconds || 0) + ' and earned'));
        const big = el('div', 'big-gain coins-gain');
        big.append(icon('coin', 5), el('span', '', '+' + fmt(coins)));
        body.appendChild(big);
        const row = el('div', 'btn-row');
        const ok = button('btn can go', 'Collect!');
        ok.addEventListener('click', close);
        row.appendChild(ok);
        body.appendChild(row);
      },
      onClose() {
        hold = false;
        play('offline');
        buzz(20);
        bigBump();
      },
    });
  }

  // ================================================================ events from the game
  function subscribe() {
    const h = (name, fn) => {
      try { G.on(name, (p) => { if (built) call(() => fn(p || {})); else queued.push([fn, p || {}]); }); }
      catch (e) { console.warn('[SR.ui] cannot subscribe to', name, e); }
    };
    h('harvest', () => { if (!hintGone) { hintGone = true; setHidden(R.hint, true); } });
    h('gold', (p) => {
      if (p.auto) return; // farmhand golds are constant late game; shine only for the player's own
      R.coinbox.classList.remove('shine');
      void R.coinbox.offsetWidth;
      R.coinbox.classList.add('shine');
    });
    h('combo', (p) => {
      const n = p.n || 0;
      toast('sprout', 'Combo ×' + n + '!', n >= 50 ? 'pink big' : n >= 25 ? 'pink' : n >= 10 ? 'gold' : '');
    });
    h('mastery', (p) => {
      const c = D.CROP[p.crop];
      if (c) toast(c.id, c.name + ' mastery ' + p.level + '!', 'teal');
    });
    h('unlock', (p) => {
      const c = D.CROP[p.crop];
      if (c) toast(c.id, 'New seed: ' + c.name + '!', 'gold');
      refresh();
    });
    h('buy', () => refresh());
    h('perk', () => refresh());
    h('bee', () => {
      const S = st().stats || {};
      if ((S.bees || 0) < 3) toast('bee', 'A lucky bee! Tap it!', 'gold');
    });
    h('buff', (p) => {
      if (p.dur) buffDur[p.id] = p.dur;
      if (p.id === 'windfall' || p.coins) toast('coins', (p.name || 'Windfall') + '! +' + fmt(p.coins || 0), 'gold');
      else toast(BUFF_ICON[p.id] || 'bee', (p.name || 'Buff') + '! ' + (p.desc || ''), 'pink');
      refreshBuffs();
    });
    h('buffEnd', () => refreshBuffs());
    h('offline', (p) => onOffline(p));
    h('prestige', (p) => { toast('star', 'Farm sold! +' + fmt(p.stars || 0) + ' ★', 'gold big'); refresh(); });
    h('select', () => refresh());
    h('sign', () => {                              // tapped the "for sale" sign: show the Expand card
      selectTab('farm', true);
      const c = farmCards.expand;
      if (!c) return;
      try { c.root.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ }
      anim(c.root, [{ transform: 'scale(1)' }, { transform: 'scale(1.05)' }, { transform: 'scale(1)' }, { transform: 'scale(1.05)' }, { transform: 'scale(1)' }],
        { duration: 700, delay: 250 });
    });
    h('expand', (p) => { toast('expand', 'Field grew to ' + p.cols + '×' + p.rows + '!', 'teal'); });
  }

  // ================================================================ main refresh (5x/s)
  function refresh() {
    if (!G || !G.state || !built) return;
    const s = st();
    call(() => refreshHud(s));
    call(() => refreshBadges(s));
    if (tab === 'farm') call(() => refreshFarm(s));
    else if (tab === 'seeds') call(() => refreshSeeds(s));
    else call(() => refreshStars(s));
    call(refreshBuffs);
  }

  function applyCalm() {
    document.body.classList.toggle('calm', !!(G && G.state && G.state.settings && G.state.settings.calm));
  }

  function unlockAudio() {
    try { if (SR.audio && SR.audio.unlock) SR.audio.unlock(); } catch (e) { /* ignore */ }
  }

  // ================================================================ boot
  function grabRefs() {
    R = {
      coinbox: $('coinbox'), coinIco: $('coin-ico'), coins: $('coins'), persec: $('persec'),
      starsPill: $('stars-pill'), stars: $('stars'), starsIco: $('stars-ico'),
      seedChip: $('seed-chip'), seedIco: $('seed-ico'), seedName: $('seed-name'),
      gear: $('gear'), gearIco: $('gear-ico'),
      stage: $('stage'), buffs: $('buffs'), toasts: $('toasts'), hint: $('hint'),
      panel: $('panel'), modalRoot: $('modal-root'),
      tabs: { farm: $('tab-farm'), seeds: $('tab-seeds'), stars: $('tab-stars') },
      panes: { farm: $('pane-farm'), seeds: $('pane-seeds'), stars: $('pane-stars') },
      dots: {},
    };
    for (const k in R.tabs) R.dots[k] = R.tabs[k].querySelector('.dot');
  }

  function buildStatic() {
    putIcon(R.coinIco, 'coin', 4);
    putIcon(R.starsIco, 'star', 3);
    putIcon(R.gearIco, 'gear', 3);
    const TAB_ICON = { farm: 'basket', seeds: 'sprout', stars: 'star' };
    for (const k in R.tabs) {
      putIcon(R.tabs[k].querySelector('.tab-ico'), TAB_ICON[k], 3);
      R.tabs[k].addEventListener('click', () => { if (tab !== k) selectTab(k, true); });
    }
    R.tabs.farm.parentNode.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const order = ['farm', 'seeds', 'stars'];
      const i = (order.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : 2)) % 3;
      selectTab(order[i], true);
      R.tabs[order[i]].focus();
      e.preventDefault();
    });
    R.gear.addEventListener('click', openSettings);
    R.seedChip.addEventListener('click', () => { selectTab('seeds', true); });
    R.starsPill.addEventListener('click', () => { selectTab('stars', true); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal && modal.dismiss) { closeModal(); e.preventDefault(); }
    });
    document.addEventListener('pointerdown', unlockAudio, { passive: true });
    document.addEventListener('keydown', unlockAudio);
    if (mqReduce.addEventListener) mqReduce.addEventListener('change', applyCalm);
  }

  function showFatal(msg) {
    const p = R.panes && R.panes.farm;
    if (p) { p.textContent = ''; p.appendChild(el('p', 'pane-tip', msg)); }
  }

  function boot() {
    grabRefs();
    G = SR.game;
    buildStatic();
    if (!G || !D) { showFatal('Oh no, the farm did not load. Try reloading the page.'); return; }
    subscribe();                                   // before init so the offline event is not missed
    try { G.init($('farm')); } catch (e) { console.error('[SR.ui] game init failed', e); }
    if (!G.state) { showFatal('Oh no, the farm did not load. Try reloading the page.'); return; }
    applyCalm();
    buildFarm();
    buildSeeds(st());
    buildStars();
    built = true;
    if (!hold) shown = lastTarget = st().coins;
    selectTab('farm', false);
    while (queued.length) { const [fn, p] = queued.shift(); call(() => fn(p)); }
    refresh();
    setInterval(refresh, 200);
    requestAnimationFrame(frame);
  }

  SR.ui = {
    toast,
    openModal,
    closeModal,
    refresh,
    selectTab: (name) => selectTab(name, false),
    openSettings,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
