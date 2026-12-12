// Sprout Rush game data: crops, upgrades, star perks, tuning constants and the shared formulas.
// Loaded in the browser as a plain script (window.SR_DATA) and in Node by tools/sim.js (module.exports).
// Single source of truth: game.js and tools/sim.js both call D.derive / D.upgradeCost / D.mastery*.
// Ids are stable: saves are keyed by them. Tune numbers freely, never rename ids.
(function (root) {
  'use strict';

  const D = {
    SAVE_KEY: 'sproutrush.save',
    SAVE_VERSION: 1,
    TILE: 16, // world pixels per plot

    // Field grows through these [cols, rows] steps. upg.expand (+ perks.head) is the index.
    FIELD_STEPS: [[2, 2], [3, 2], [3, 3], [4, 3], [4, 4], [5, 4], [5, 5], [6, 5], [6, 6], [7, 6], [7, 7], [8, 7], [8, 8]],
    MAX_COLS: 8,
    MAX_ROWS: 8,

    // value = coins per harvest, grow = seconds from planted to ripe at 1x speed, cost = one-time unlock price.
    CROPS: [
      { id: 'carrot',     name: 'Carrot',        value: 1,     grow: 3,   cost: 0 },
      { id: 'radish',     name: 'Radish',        value: 6,     grow: 6,   cost: 75 },
      { id: 'potato',     name: 'Potato',        value: 30,    grow: 10,  cost: 2800 },
      { id: 'corn',       name: 'Corn',          value: 150,   grow: 15,  cost: 1.5e5 },
      { id: 'tomato',     name: 'Tomato',        value: 800,   grow: 22,  cost: 5e6 },
      { id: 'pumpkin',    name: 'Pumpkin',       value: 4500,  grow: 30,  cost: 3e8 },
      { id: 'strawberry', name: 'Strawberry',    value: 2.5e4, grow: 40,  cost: 3e9 },
      { id: 'watermelon', name: 'Watermelon',    value: 1.5e5, grow: 55,  cost: 8e11 },
      { id: 'sunflower',  name: 'Sunflower',     value: 1e6,   grow: 75,  cost: 3e14 },
      { id: 'starfruit',  name: 'Starfruit',     value: 7e6,   grow: 100, cost: 5e16 },
      { id: 'crystal',    name: 'Crystal Berry', value: 5e7,   grow: 130, cost: 1e19 },
      { id: 'goldapple',  name: 'Golden Apple',  value: 4e8,   grow: 180, cost: 5e21 },
    ],

    // Coin upgrades, reset on prestige. Cost of buying level L -> L+1:
    //   kind 'geo':   base * growth^L
    //   kind 'list':  costs[L]  (max = costs.length)
    // icon names are SR.sprites.icon() names.
    UPGRADES: [
      { id: 'hand',   name: 'Hire Farmhand', icon: 'hand',   kind: 'geo', base: 15,   growth: 2.4,  max: 30,
        desc: 'Another little helper who plants and harvests on their own.' },
      { id: 'speed',  name: 'Hustle',        icon: 'bolt',   kind: 'geo', base: 60,   growth: 2.0,  max: 60,
        desc: 'Farmhands walk and work faster.' },
      { id: 'expand', name: 'Expand Field',  icon: 'expand', kind: 'list',
        costs: [40, 300, 2e3, 15e3, 1.2e5, 1e6, 9e6, 8e7, 8e8, 8e9, 9e10, 1e12],
        desc: 'Buy the next strip of land: more plots to farm.' },
      { id: 'fert',   name: 'Fertilizer',    icon: 'fert',   kind: 'geo', base: 80,   growth: 2.35,  max: 200,
        desc: 'Everything grows faster.' },
      { id: 'market', name: 'Market Stall',  icon: 'coins',  kind: 'geo', base: 150,  growth: 2.3, max: 300,
        desc: 'Better prices for every crop.' },
      { id: 'thumb',  name: 'Green Thumb',   icon: 'drop',   kind: 'geo', base: 40,   growth: 2.0,  max: 15,
        desc: 'Tapping a growing crop pushes it further along.' },
      { id: 'lucky',  name: 'Lucky Harvest', icon: 'clover', kind: 'geo', base: 400,  growth: 2.3,  max: 20,
        desc: 'More crops ripen golden, worth 10x.' },
      { id: 'bumper', name: 'Bumper Crop',   icon: 'basket', kind: 'geo', base: 1500, growth: 2.8,  max: 15,
        desc: 'Chance for a harvest to count twice.' },
    ],

    // Star perks, bought with stars from prestige ("Sell the farm"); permanent. Cost of L -> L+1:
    //   kind 'lin': base + step * L
    PERKS: [
      { id: 'power', name: 'Star Power',    icon: 'star',   kind: 'lin', base: 1, step: 1, max: 500,
        desc: '+25% coins from every harvest.' },
      { id: 'soil',  name: 'Rich Soil',     icon: 'soil',   kind: 'lin', base: 2, step: 2, max: 50,
        desc: '+20% growth speed.' },
      { id: 'head',  name: 'Head Start',    icon: 'head',   kind: 'lin', base: 3, step: 3, max: 5,
        desc: 'Start every farm one field size bigger, with one more farmhand.' },
      { id: 'vault', name: 'Seed Vault',    icon: 'vault',  kind: 'lin', base: 12, step: 0, max: 1,
        desc: 'Keep your unlocked seeds when you sell the farm.' },
      { id: 'nap',   name: 'Long Nap',      icon: 'moon',   kind: 'lin', base: 2, step: 2, max: 5,
        desc: 'Farmhands keep working 2 more hours while you are away.' },
      { id: 'charm', name: 'Lucky Charm',   icon: 'clover', kind: 'lin', base: 3, step: 2, max: 10,
        desc: '+1.5% golden crop chance.' },
      { id: 'bees',  name: 'Bee Whisperer', icon: 'bee',    kind: 'lin', base: 4, step: 3, max: 5,
        desc: 'Lucky bees visit 20% more often and their buffs last 20% longer.' },
    ],

    WORKER: { walk: 26, action: 0.45 }, // world px per second, seconds per action, both at speed 1
    TAP: { base: 0.12, perLevel: 0.04, max: 0.72 }, // fraction of a crop's grow time added per tap
    GOLD: { base: 0.02, perLevel: 0.015, perCharm: 0.015, mult: 10 },
    BUMPER: { perLevel: 0.05 },
    COMBO: { per: 0.05, max: 3 }, // swipe harvest combo: value x min(max, 1 + per*(n-1))
    MASTERY: { first: 10, growth: 2, mult: 1.08 }, // per-crop, permanent; see D.masteryLevel
    PRESTIGE: { minCoins: 8e9, base: 1e8, exp: 0.35 }, // stars = floor((runCoins/base)^exp)
    OFFLINE: { baseHours: 2, perNapHours: 2, rate: 1 }, // offline coins = autoRate * seconds * rate
    BEE: {
      minGap: 45, maxGap: 120, life: 9, // seconds between visits (random), seconds on screen
      buffs: [
        { id: 'gold',     name: 'Golden Hour',  desc: 'x5 coins',              dur: 20, weight: 3 },
        { id: 'grow',     name: 'Growth Spurt', desc: 'crops grow x8 faster',  dur: 15, weight: 3 },
        { id: 'rush',     name: 'Coffee Break', desc: 'farmhands x3 speed',    dur: 20, weight: 3 },
        { id: 'windfall', name: 'Windfall',     desc: '90 seconds of coins now', dur: 0, weight: 2, seconds: 90 },
      ],
      mult: { gold: 5, grow: 8, rush: 3 },
    },
  };

  const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
  D.CROP = byId(D.CROPS);
  D.UPGRADE = byId(D.UPGRADES);
  D.PERK = byId(D.PERKS);

  function costAt(def, level) {
    if (level >= def.max) return Infinity;
    if (def.kind === 'list') return def.costs[level];
    if (def.kind === 'lin') return def.base + def.step * level;
    return Math.ceil(def.base * Math.pow(def.growth, level));
  }
  // Normalise list upgrades so .max is always set.
  for (const u of D.UPGRADES) if (u.kind === 'list') u.max = u.costs.length;

  // Total cost of buying `count` levels starting at `level` (Infinity if past max).
  D.upgradeCost = function (def, level, count) {
    let total = 0;
    for (let i = 0; i < (count || 1); i++) total += costAt(def, level + i);
    return total;
  };
  // How many levels `coins` can buy from `level` (at least 0), and their total cost.
  D.maxAffordable = function (def, level, coins) {
    let n = 0, total = 0;
    while (n < 1000) {
      const c = costAt(def, level + n);
      if (!isFinite(c) || total + c > coins) break;
      total += c; n++;
    }
    return { count: n, cost: total };
  };

  // Everything the simulation needs from upgrade and perk levels.
  // upg / perks: { id: level } (missing ids count as 0).
  D.derive = function (upg, perks) {
    const u = (id) => upg[id] || 0, p = (id) => perks[id] || 0;
    const step = Math.min(D.FIELD_STEPS.length - 1, u('expand') + p('head'));
    const [cols, rows] = D.FIELD_STEPS[step];
    return {
      fieldStep: step, cols, rows, plots: cols * rows,
      hands: u('hand') + p('head'),
      speed: 1 + 0.15 * u('speed'),                       // farmhand walk + work speed multiplier
      growMult: Math.pow(1.12, u('fert')) * (1 + 0.2 * p('soil')),
      valueMult: Math.pow(1.15, u('market')) * (1 + 0.25 * p('power')),
      tapPower: Math.min(D.TAP.max, D.TAP.base + D.TAP.perLevel * u('thumb')),
      goldChance: D.GOLD.base + D.GOLD.perLevel * u('lucky') + D.GOLD.perCharm * p('charm'),
      bumperChance: D.BUMPER.perLevel * u('bumper'),
      offlineHours: D.OFFLINE.baseHours + D.OFFLINE.perNapHours * p('nap'),
      beeRate: 1 + 0.2 * p('bees'),   // divides the gap between bees
      beeDur: 1 + 0.2 * p('bees'),    // multiplies buff duration
      keepSeeds: p('vault') > 0,
    };
  };

  // Mastery: level n needs first * (growth^n - 1) / (growth - 1) total harvests of that crop (10, 30, 70, 150 ...).
  D.masteryNeed = function (level) {
    const m = D.MASTERY;
    return Math.round(m.first * (Math.pow(m.growth, level) - 1) / (m.growth - 1));
  };
  D.masteryLevel = function (harvests) {
    let n = 0;
    while (D.masteryNeed(n + 1) <= harvests) n++;
    return n;
  };
  D.masteryMult = function (level) { return Math.pow(D.MASTERY.mult, level); };

  D.starsFor = function (runCoins) {
    const P = D.PRESTIGE;
    if (runCoins < P.minCoins) return 0;
    return Math.floor(Math.pow(runCoins / P.base, P.exp));
  };

  const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
  // 1234 -> "1.23K"; under 1000 shows whole numbers (or one decimal under 10 when frac is set).
  D.fmt = function (n, frac) {
    if (!isFinite(n)) return '∞';
    if (n < 0) return '-' + D.fmt(-n, frac);
    if (n < 1000) return frac && n < 10 ? (Math.floor(n * 10) / 10).toString() : Math.floor(n).toString();
    const e = Math.floor(Math.log10(n) / 3);
    if (e >= SUFFIX.length) return n.toExponential(2).replace('+', '');
    const v = n / Math.pow(1000, e);
    return (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.floor(v).toString()) + SUFFIX[e];
  };
  D.fmtTime = function (s) {
    s = Math.max(0, Math.round(s));
    if (s < 60) return s + 's';
    if (s < 3600) return Math.floor(s / 60) + 'm ' + (s % 60) + 's';
    return Math.floor(s / 3600) + 'h ' + Math.floor((s % 3600) / 60) + 'm';
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = D;
  else root.SR_DATA = D;
})(typeof window !== 'undefined' ? window : globalThis);
