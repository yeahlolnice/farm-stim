// Sprout Rush pixel art. Every sprite is authored as an array of equal-width strings plus a
// palette map ('.' = transparent) and rendered once, lazily, into a cached canvas at native size.
// Most designs are drawn without their outline: outline:true wraps the silhouette in a 1 px
// plum outline (4-neighbour, so corners come out soft and round). Exposes SR.sprites.
window.SR = window.SR || {};
(function () {
  'use strict';

  // ---------------------------------------------------------------- palette
  const PALETTE = {
    outline: '#2b1d2e', white: '#ffffff', cream: '#fff6e0', grey: '#c9c1cf', greyDark: '#8e8499',
    leaf: '#6fd35a', leafDark: '#2f9a4a', leafLight: '#b8f27a',
    orange: '#ffa040', orangeDark: '#e0622a', orangeLight: '#ffd08a',
    red: '#ff5d5d', redDark: '#c23a4e', redLight: '#ffa8a0',
    radish: '#ff62a8', radishDark: '#c93a7c', pinkLight: '#ffc3dc', pink: '#ff7eb6',
    gold: '#ffd23f', goldDark: '#c9961a', paleYellow: '#fff3a0',
    soil: '#8a5634', soilDark: '#5e3a24', soilLight: '#b07a4a', soilRidge: '#a36b3f', soilEdge: '#4a2c1c',
    roof: '#8a3050',
    potato: '#e2b56f', potatoDark: '#b5834c', potatoLight: '#f7dca0',
    cyan: '#7fe9ff', cyanDark: '#34b4dc', cyanLight: '#d4fbff',
    blue: '#5b8cff', blueDark: '#3c5fc8', blueLight: '#a8c8ff',
    skin: '#ffd7b0', skinShade: '#eaa47e', cheek: '#ff8fa8',
    purple: '#a879ea', purpleDark: '#6f4bb5',
    straw: '#ffdf73', strawDark: '#d4a83c',
    pumpkin: '#ff8a24', pumpkinDark: '#cf5418', pumpkinLight: '#ffbd5c',
    berry: '#ff4a6a', berryDark: '#c2264a', berryLight: '#ff98a6',
    melonStripe: '#1f7a3a',
    starfruit: '#e9f25c', starfruitDark: '#a9bd2c',
    wood: '#d39a5c', woodLight: '#f0c888', woodDark: '#8a5a34', woodDarker: '#5a3a22',
    grass: '#7fd36b', grassDark: '#4fa84a', grassLight: '#a6e88f',
  };
  const P = PALETTE;

  // Shared character map; individual sprites may override characters.
  const CH = {
    o: P.outline, w: P.white, c: P.cream, x: P.grey, X: P.greyDark,
    g: P.leaf, G: P.leafDark, h: P.leafLight,
    O: P.orange, D: P.orangeDark, L: P.orangeLight,
    r: P.red, R: P.redDark, p: P.redLight,
    m: P.radish, M: P.radishDark, q: P.pinkLight, P: P.pink,
    y: P.gold, Y: P.goldDark, l: P.paleYellow,
    b: P.soil, B: P.soilDark, n: P.soilLight, I: P.soilRidge, Z: P.soilEdge,
    Q: P.roof,
    t: P.potato, T: P.potatoDark, E: P.potatoLight,
    a: P.cyan, A: P.cyanDark, i: P.cyanLight,
    u: P.blue, U: P.blueDark, j: P.blueLight,
    s: P.skin, S: P.skinShade, e: P.cheek,
    v: P.purple, V: P.purpleDark,
    f: P.straw, F: P.strawDark, k: P.red, H: P.woodDark,
    '1': P.pumpkin, '2': P.pumpkinDark, '3': P.pumpkinLight,
    '4': P.berry, '5': P.berryDark, '6': P.berryLight,
    '7': P.melonStripe, '8': P.starfruit, '9': P.starfruitDark,
    W: P.woodLight, J: P.wood, z: P.woodDark, d: P.woodDarker,
  };

  // ---------------------------------------------------------------- designs
  // CROPS: ripe produce (outline added automatically).
  const CROP_ART = {
    carrot: [
      'h..g..G',
      '.h.g.G.',
      '..hgG..',
      'LLOOOOD',
      'LOoOoDD',
      '.eOOOe.',
      '.LOOOD.',
      '..OOD..',
      '...D...',
    ],
    radish: [
      '..hgG..',
      '.hhgGG.',
      '..gGg..',
      '.qmmmM.',
      'qqomoMM',
      'qemmmeM',
      '.mmmMM.',
      '..wwx..',
      '...w...',
    ],
    potato: [
      '..EEtt..',
      '.EttttT.',
      'EttttttT',
      'tttotoTT',
      'tTettteT',
      '.tttTTT.',
      '..TTTT..',
    ],
    corn: [
      '..lyy..',
      '.lylyY.',
      '.ylyYY.',
      '.loyoY.',
      'helyYeG',
      'hgyyYGG',
      'hggyGGG',
      '.hgGGG.',
      '..gGG..',
    ],
    tomato: [
      '...hG...',
      '.rgGgGR.',
      'rwprrrRR',
      'rproroRR',
      'rrerrreR',
      '.rrrRRR.',
      '..RRRR..',
    ],
    pumpkin: [
      '....zGh..',
      '.1213121.',
      '312131212',
      '312o3o212',
      '31e131e12',
      '.2211122.',
    ],
    strawberry: [
      '..hGg..',
      '.gGgGg.',
      '6444l45',
      '64o4o45',
      '4e4l4e5',
      '.4l455.',
      '..455..',
      '...5...',
    ],
    watermelon: [
      '....G....',
      '.hg7gg7g.',
      'hgg7gg7g7',
      'gg7ogogg7',
      'ggegg7e77',
      '.g7gg7g7.',
      '..77777..',
    ],
    sunflower: [
      '..ly.yY..',
      '.lyyyyyY.',
      'lyyzBzyyY',
      'yyyozoyYY',
      '.yezBzeY.',
      '..yyYYY..',
      '..hgG....',
      '...gGhg..',
      '....G....',
    ],
    starfruit: [
      '....8....',
      '...l89...',
      'll8888899',
      '.l8o8o89.',
      '..e888e..',
      '.l889899.',
      '.89...99.',
    ],
    crystal: [
      '....Gh...',
      '.ia.G.ia.',
      'iwaAoiwaA',
      'aaAAoaaAA',
      '.AAo.oAA.',
      '..o.i.o..',
      '...iwa...',
      '...aaA...',
      '....A....',
    ],
    goldapple: [
      '...zgh..',
      '.llzyyY.',
      'lwyyyyyY',
      'lyyoyoYY',
      'yyeyyYeY',
      '.yyyYYY.',
      '..YYYY..',
    ],
  };
  const CROP_IDS = Object.keys(CROP_ART);

  // main / dark / light colour per crop (bud colours, particles, text)
  const CROP_COL = {
    carrot: [P.orange, P.orangeDark, P.orangeLight],
    radish: [P.radish, P.radishDark, P.pinkLight],
    potato: [P.potato, P.potatoDark, P.potatoLight],
    corn: [P.gold, P.goldDark, P.paleYellow],
    tomato: [P.red, P.redDark, P.redLight],
    pumpkin: [P.pumpkin, P.pumpkinDark, P.pumpkinLight],
    strawberry: [P.berry, P.berryDark, P.berryLight],
    watermelon: ['#4fc35a', P.melonStripe, P.leafLight],
    sunflower: ['#ffc21a', P.goldDark, P.paleYellow],
    starfruit: [P.starfruit, P.starfruitDark, '#f8ffb0'],
    crystal: [P.cyan, P.cyanDark, P.cyanLight],
    goldapple: ['#ffcc33', '#d99a1a', '#fff2a0'],
  };

  const SPROUT_ART = [
    ['g.h', '.G.'],
    ['hg.gh', '.gGg.', '..G..', '..G..'],
    ['..NCC..', '..CCK..', 'gh.G.hg', '.ggGgg.', '...G...'],
  ];

  // Plot: 16x16 tilled soil, authored at full size (no auto outline).
  const PLOT_ART = [
    '.nnnnnnnnnnnnnn.',
    'nnbbbbbbbbbbbbnn',
    'nbIIIIIIbIIIIIbZ',
    'nbBBBBBBbBBBBBbZ',
    'nbbbbbbbbbbbbbbZ',
    'nbbbbbnbbbbbbbbZ',
    'nbIIIbIIIIIIIIbZ',
    'nbBBBbBBBBBBBBbZ',
    'nbbbbbbbbbbbbbbZ',
    'nbbbbbbbbbbnbbbZ',
    'nbIIIIIIIIbIIIbZ',
    'nbBBBBBBBBbBBBbZ',
    'nbbbbbbbbbbbbbbZ',
    'nbbnbbbbbbbbbbbZ',
    'nZbbbbbbbbbbbbZZ',
    '.ZZZZZZZZZZZZZZ.',
  ];

  // Farmhand frames (interior 6x9, outline added -> 8x11). Faces right.
  const WORKER_ART = [
    [
      '.flfF.',
      '.kkkk.',
      'ffffff',
      '.Hsos.',
      '.Hses.',
      'TTUUTT',
      'sUUUUs',
      '.UUUU.',
      '.B..B.',
    ],
    [
      '.flfF.',
      '.kkkk.',
      'ffffff',
      '.Hsos.',
      '.Hses.',
      'TTUUTT',
      'sUUUUs',
      '.UUUU.',
      '..BB..',
    ],
    [
      '......',
      '.flfF.',
      '.kkkk.',
      'ffffff',
      '.Hsos.',
      '.Hses.',
      'TTUUTT',
      '.UUUss',
      'BB..BB',
    ],
  ];
  // [shirt, hat band, hair, skin]
  const WORKER_VAR = [
    ['#ff6b6b', '#ff7eb6', '#7a4a2a', '#ffd7b0'],
    ['#4fd1c5', '#ff6b6b', '#3b2a3f', '#f2b48a'],
    ['#ffd23f', '#5b8cff', '#c8642a', '#c98a5e'],
    ['#ff7eb6', '#7fd36b', '#7a4a2a', '#ffd7b0'],
    ['#a879ea', '#ff9a3c', '#3b2a3f', '#8a5a3c'],
    ['#7fd36b', '#a879ea', '#e8b84a', '#f2b48a'],
    ['#ff9a3c', '#4fd1c5', '#4a2e22', '#ffd7b0'],
    ['#7fbfff', '#ff5d5d', '#c8642a', '#c98a5e'],
  ];

  const BEE_ART = [
    [
      '..ww.ww.',
      '..wiwwi.',
      '.ydydyy.',
      'dydydoyy',
      '.ydydey.',
    ],
    [
      '........',
      '.wwi.iw.',
      '.ydydyy.',
      'dydydoyy',
      '.ydydey.',
    ],
  ];

  // Barn (interior 28x24 -> 30x26).
  const BARN_ART = [
    '............QQQQ............',
    '..........QQQQQQQQ..........',
    '........QQQQwwwwQQQQ........',
    '......QQQQwwrrrrwwQQQQ......',
    '....QQQQwwrrrrrrrrwwQQQQ....',
    '..QQQQwwrrrwwwwwwrrrwwQQQQ..',
    'QQQQwwrrrrrwoooowrrrrrwwQQQQ',
    'QQwwrrrrrrrwyyyywrrrrrrrwwQQ',
    'wwrrrrrrrrrwwwwwwrrrrrrrrrww',
    'wrrRrrRrrRrrRrrRrrRrrRrrRrRw',
    'wrrRrrRrrRrrRrrRrrRrrRrrRrRw',
    'wrrRrrRrwwwwwwwwwwwwrRrrRrRw',
    'wrrRrrRrwwwRRRRRRwwwrRrrRrRw',
    'wrrRrrRrwRwwRRRRwwRwrRrrRrRw',
    'wrrRrrRrwRRwwRRwwRRwrRrrRrRw',
    'wrrRrrRrwRRRwwwwRRRwrRrrRrRw',
    'wrrRrrRrwRRRRwwRRRRwrRrrRrRw',
    'wrrRrrRrwRRRRwwRRRRwrRrrRrRw',
    'wrrRrrRrwRRRwwwwRRRwrRrrRrRw',
    'wrrRrrRrwRRwwRRwwRRwrRrrRrRw',
    'wrrRrrRrwRwwRRRRwwRwrRrrRrRw',
    'wrrRrrRrwwwRRRRRRwwwrRrrRrRw',
    'wrrRrrRrwwwwwwwwwwwwrRrrRrRw',
    'XXXXXXXXXXXXXXXXXXXXXXXXXXXX',
  ];

  const SILO_ART = [
    '..xxxx..',
    '.xwxxxX.',
    'xwxxxxXX',
    'xxxxxXXX',
    'XXXXXXXX',
    'wcccccxX',
    'prrrrrRR',
    'wcccccxX',
    'wccoocxX',
    'wccoocxX',
    'wcccccxX',
    'wcccccxX',
    'wcccccxX',
    'wcccccxX',
    'prrrrrRR',
    'wcccccxX',
    'wcccccxX',
    'wcccccxX',
    'wcccccxX',
    'wcccccxX',
    'wcccccxX',
    'wcccccxX',
    'prrrrrRR',
    'wcccccxX',
    'wcccccxX',
    'xxxxxxXX',
  ];

  const TREE_ART = [
    '....hhgg....',
    '..hhhhgggg..',
    '.hhhgggggGg.',
    '.hhggrgggGG.',
    'hhgggggggGGG',
    'hgggggggrGGG',
    'ggrgggggGGGG',
    'gggggggGGGGG',
    '.ggggGGGGGG.',
    '..gGGGGGGG..',
    '....GzdG....',
    '.....zd.....',
    '.....zd.....',
    '.....zd.....',
    '....zzdd....',
  ];

  const BUSH_ART = [
    '..hgg..',
    '.hgggG.',
    'hggrgGG',
    'gggGGGG',
  ];

  const FENCE_ART = {
    h: [
      'oooooooooooooooo',
      'WWWWWWWWWWWWWWWW',
      'JJJzJJJJJJJJzJJJ',
      'zzzzzzzzzzzzzzzz',
      'oooooooooooooooo',
    ],
    v: [
      'oWo', 'oJo', 'oJo', 'ozo', 'oJo', 'oJo', 'oJo', 'oJo',
      'oWo', 'oJo', 'oJo', 'oJo', 'ozo', 'oJo', 'oJo', 'oJo',
    ],
    post: ['ooo', 'oWo', 'oJo', 'oJo', 'ozo', 'ooo'],
  };

  const SIGN_ART = [
    '.ccrcc.',
    'ccrrrcx',
    'ccrcccx',
    'ccrrrcx',
    'ccccrcx',
    'ccrrrcx',
    '.xxrxx.',
    '...J...',
    '...J...',
  ];

  // Icons (interior ~7x7 -> ~9x9).
  const ICON_ART = {
    hand: [
      '..fff..',
      '.fkkkf.',
      'fffffff',
      '.sosos.',
      '.essse.',
      '..sss..',
    ],
    bolt: [
      '....ly.',
      '...lY..',
      '..ly...',
      '.lyyyy.',
      '...yY..',
      '..yY...',
      '.yY....',
    ],
    fert: [
      '..EtT..',
      '..zzz..',
      '.EEttT.',
      'EEthGtT',
      'EtgGttT',
      'EttGtTT',
      '.tTTTT.',
    ],
    coins: [
      'lyY....',
      'YYY....',
      'lyY.lyY',
      'YYY.YYY',
      'lyY.lyY',
      'YYY.YYY',
    ],
    drop: [
      '...a...',
      '...a...',
      '..iaa..',
      '.iaaaA.',
      '.waaaA.',
      '.aaaAA.',
      '..AAA..',
    ],
    clover: [
      '.hg.hg.',
      'hgg.ggG',
      '.gG.GG.',
      '.......',
      '.hg.hg.',
      'hgg.ggG',
      '.gG.GG.',
    ],
    basket: [
      '..zzz..',
      '.z...z.',
      '.rOgOr.',
      'WWWWWWW',
      'JWJWJWJ',
      'zJzJzJz',
      '.zzzzz.',
    ],
    star: [
      '...l...',
      '..lyy..',
      'llyyyyY',
      '.lyyyY.',
      '..yyY..',
      '.yyYYY.',
      '.yY.YY.',
    ],
    soil: [
      '....l..',
      '...lyl.',
      '....l..',
      '..nnn..',
      '.nbbbb.',
      'nbbBbBb',
      'bbBbBBB',
    ],
    head: [
      'P...P..',
      'PP..PP.',
      'PPP.PPP',
      'PP..PP.',
      'P...P..',
    ],
    vault: [
      '.WWWWW.',
      'WJJyJJz',
      '.......',
      'WJyyyJz',
      'WJyoyJz',
      'zzzzzzz',
    ],
    moon: [
      '..lyy..',
      '.lyy...',
      'lyy....',
      'lyy....',
      'lyyy..Y',
      '.yyyyY.',
      '..yYY..',
    ],
    coin: [
      '..lly..',
      '.lyyyY.',
      'lyyYyyY',
      'lyyYyYY',
      'lyyYyYY',
      '.yyyYY.',
      '..YYY..',
    ],
    sound: [
      '...X...',
      '..xX.a.',
      'xxxX..a',
      'xxxX..a',
      'xxxX..a',
      '..xX.a.',
      '...X...',
    ],
    mute: [
      '...X...',
      '..xX...',
      'xxxXr.r',
      'xxxX.r.',
      'xxxXr.r',
      '..xX...',
      '...X...',
    ],
    sprout: [
      'hg...Gg',
      'hgg.GGg',
      '.ggGGg.',
      '...G...',
      '...G...',
      '.nnbbb.',
      'nbbbbBB',
    ],
    lock: [
      '..xxx..',
      '.x...x.',
      '.x...X.',
      'yyyyyyY',
      'yyyoyYY',
      'yyyoyYY',
      'YYYYYYY',
    ],
  };

  // Icons drawn at full size with their outline included (no auto outline).
  const ICON_RAW = {
    expand: [
      'oooo.oooo',
      'oaao.oaao',
      'oao...oao',
      'oo.ooo.oo',
      '...ogo...',
      'oo.ooo.oo',
      'oao...oao',
      'oaao.oaao',
      'oooo.oooo',
    ],
    gear: [
      '...ooo...',
      '.oooxooo.',
      '.oxxxxXo.',
      'ooxXooXoo',
      'oxxo.oXXo',
      'ooxXooXoo',
      '.oxXXXXo.',
      '.oooXooo.',
      '...ooo...',
    ],
  };

  // ---------------------------------------------------------------- validation
  // Every row of a design must have the same width; unknown characters are reported too.
  function checkDesign(name, rows, map) {
    const problems = [];
    if (!Array.isArray(rows) || !rows.length) { problems.push(name + ': empty design'); return problems; }
    const w = rows[0].length;
    rows.forEach((r, i) => {
      if (r.length !== w) problems.push(name + ': row ' + i + ' is ' + r.length + ' wide, expected ' + w);
      for (const ch of r) if (ch !== '.' && !(ch in map) && !(ch in CH)) problems.push(name + ': unknown char "' + ch + '" in row ' + i);
    });
    return problems;
  }
  function allDesigns() {
    const list = [];
    const CROP_EXTRA = { C: 1, K: 1, N: 1 };
    for (const id of CROP_IDS) list.push(['crop.' + id, CROP_ART[id], {}]);
    SPROUT_ART.forEach((d, i) => list.push(['sprout.' + i, d, CROP_EXTRA]));
    list.push(['plot', PLOT_ART, {}]);
    WORKER_ART.forEach((d, i) => list.push(['worker.' + i, d, {}]));
    BEE_ART.forEach((d, i) => list.push(['bee.' + i, d, {}]));
    list.push(['barn', BARN_ART, {}], ['silo', SILO_ART, {}], ['tree', TREE_ART, {}], ['bush', BUSH_ART, {}], ['sign', SIGN_ART, {}]);
    for (const k in FENCE_ART) list.push(['fence.' + k, FENCE_ART[k], {}]);
    for (const k in ICON_ART) list.push(['icon.' + k, ICON_ART[k], {}]);
    for (const k in ICON_RAW) list.push(['icon.' + k, ICON_RAW[k], {}]);
    // Same-size animation frames
    const sameSize = (name, frames) => {
      const w = frames[0][0].length, h = frames[0].length;
      frames.forEach((f, i) => { if (f.length !== h || f[0].length !== w) list.push([name + ' frame ' + i + ' size differs', null, {}]); });
    };
    sameSize('worker', WORKER_ART); sameSize('bee', BEE_ART);
    return list;
  }
  function validate() {
    let problems = [];
    for (const [name, rows, map] of allDesigns()) problems = problems.concat(checkDesign(name, rows, map));
    return problems;
  }
  {
    const problems = validate();
    if (problems.length && typeof console !== 'undefined') console.warn('[sprites] design problems:\n' + problems.join('\n'));
  }

  // ---------------------------------------------------------------- rendering
  const hasDOM = typeof document !== 'undefined';
  function newCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0);
    return c;
  }
  function hexToRgb(hex) {
    let s = String(hex).replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    const n = parseInt(s, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const OUTLINE_RGB = hexToRgb(P.outline);

  // rows + overrides -> { w, h, px: Array of [r,g,b] | null }
  function toPixels(rows, over, outline) {
    const map = Object.assign({}, CH, over || {});
    const w0 = Math.max.apply(null, rows.map((r) => r.length)), h0 = rows.length;
    const pad = outline ? 1 : 0;
    const w = w0 + pad * 2, h = h0 + pad * 2;
    const px = new Array(w * h).fill(null);
    for (let y = 0; y < h0; y++) {
      const r = rows[y];
      for (let x = 0; x < w0; x++) {
        const ch = r[x];
        if (!ch || ch === '.') continue;
        const col = map[ch];
        if (!col) continue;
        px[(y + pad) * w + x + pad] = hexToRgb(col);
      }
    }
    if (outline) {
      const src = px.slice();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (src[y * w + x]) continue;
        if ((x > 0 && src[y * w + x - 1]) || (x < w - 1 && src[y * w + x + 1]) ||
            (y > 0 && src[(y - 1) * w + x]) || (y < h - 1 && src[(y + 1) * w + x])) px[y * w + x] = OUTLINE_RGB;
      }
    }
    return { w, h, px };
  }
  function pixelsToCanvas(img) {
    const c = newCanvas(img.w, img.h);
    const ctx = c.getContext('2d');
    const id = ctx.createImageData(img.w, img.h);
    for (let i = 0; i < img.px.length; i++) {
      const p = img.px[i];
      if (!p) continue;
      id.data[i * 4] = p[0]; id.data[i * 4 + 1] = p[1]; id.data[i * 4 + 2] = p[2]; id.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
    return c;
  }
  function render(rows, over, outline) { return pixelsToCanvas(toPixels(rows, over, outline)); }

  const cache = new Map();
  function cached(key, fn) {
    let c = cache.get(key);
    if (!c) { c = fn(); cache.set(key, c); }
    return c;
  }
  function blank(w, h) { return hasDOM ? newCanvas(w, h) : null; }

  // ---------------------------------------------------------------- gold recolour
  const CHEEK_RGB = hexToRgb(P.cheek), GOLD_CHEEK = hexToRgb('#ff9f6a');
  const GOLD_RAMP = ['#9a5a14', '#d9901c', '#f7b928', '#ffd84a', '#fff08a', '#ffffff'].map(hexToRgb);
  function goldify(img) {
    const { w, h, px } = img;
    const isOut = (p) => !p || (p[0] === OUTLINE_RGB[0] && p[1] === OUTLINE_RGB[1] && p[2] === OUTLINE_RGB[2]);
    const lum = (p) => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
    // Rank the distinct luminances so every sprite spreads over the whole ramp (good contrast),
    // blended with absolute luminance so near-equal colours stay together.
    const lums = [];
    for (const p of px) if (!isOut(p)) lums.push(Math.round(lum(p)));
    const uniq = Array.from(new Set(lums)).sort((a, b) => a - b);
    const lo = uniq[0], hi = uniq[uniq.length - 1], span = Math.max(1, hi - lo);
    const out = px.slice();
    const lvl = new Array(px.length).fill(-1);
    for (let i = 0; i < px.length; i++) {
      const p = px[i];
      if (isOut(p)) continue;
      const L = Math.round(lum(p));
      if (L >= 250) { lvl[i] = 5; out[i] = GOLD_RAMP[5]; continue; } // white stays a glint
      if (p[0] === CHEEK_RGB[0] && p[1] === CHEEK_RGB[1] && p[2] === CHEEK_RGB[2]) { lvl[i] = 2; out[i] = GOLD_CHEEK; continue; }
      const rank = uniq.length > 1 ? uniq.indexOf(L) / (uniq.length - 1) : 0.6;
      const t = 0.6 * rank + 0.4 * (L - lo) / span;
      const k = Math.max(1, Math.min(4, Math.round(1 + t * 3.2)));
      lvl[i] = k; out[i] = GOLD_RAMP[k];
    }
    // white glints: bright pixels on the top-left edge of the silhouette
    let glints = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (lvl[i] < 3) continue;
      const up = y > 0 ? lvl[i - w] : -1, left = x > 0 ? lvl[i - 1] : -1;
      if (up < 0 && left < 0 && glints < 3) { out[i] = GOLD_RAMP[5]; glints++; }
    }
    if (!glints) { // fall back: brightest pixel
      let best = -1, bi = -1;
      for (let i = 0; i < px.length; i++) if (lvl[i] > best) { best = lvl[i]; bi = i; }
      if (bi >= 0) out[bi] = GOLD_RAMP[5];
    }
    return { w, h, px: out };
  }

  // ---------------------------------------------------------------- background
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function drawBackground(w, h, seed) {
    const c = newCanvas(w, h);
    const ctx = c.getContext('2d');
    const id = ctx.createImageData(w, h);
    const d = id.data;
    const rnd = mulberry32((seed | 0) ^ 0x5eed1234);
    const base = hexToRgb(P.grass), dark = hexToRgb('#74c862'), light = hexToRgb('#8cdc76');
    const blade = hexToRgb(P.grassDark), tip = hexToRgb(P.grassLight);
    // value noise on a coarse grid for soft mowing patches
    const G = 14, gw = Math.ceil(w / G) + 2, gh = Math.ceil(h / G) + 2;
    const grid = new Float32Array(gw * gh);
    for (let i = 0; i < grid.length; i++) grid[i] = rnd();
    const sm = (t) => t * t * (3 - 2 * t);
    const set = (x, y, col) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = (y * w + x) * 4;
      d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const gx = x / G, gy = y / G, ix = gx | 0, iy = gy | 0, fx = sm(gx - ix), fy = sm(gy - iy);
      const a = grid[iy * gw + ix], b = grid[iy * gw + ix + 1], cc = grid[(iy + 1) * gw + ix], dd = grid[(iy + 1) * gw + ix + 1];
      const n = (a + (b - a) * fx) * (1 - fy) + (cc + (dd - cc) * fx) * fy;
      // ordered dither at band edges keeps it pixel-y
      const dith = (((x & 1) ^ (y & 1)) ? 0.03 : -0.03);
      set(x, y, n + dith > 0.64 ? light : n + dith < 0.34 ? dark : base);
    }
    // grass blades and light speckles
    const nBlades = Math.round(w * h / 60);
    for (let i = 0; i < nBlades; i++) {
      const x = (rnd() * w) | 0, y = (rnd() * h) | 0;
      const r = rnd();
      if (r < 0.55) { set(x, y, blade); set(x, y + 1, blade); }
      else if (r < 0.8) { set(x, y, blade); set(x + 1, y - 1, blade); set(x - 1, y - 1, blade); set(x, y + 1, blade); }
      else set(x, y, tip);
    }
    // tiny flowers
    const petals = ['#ffffff', '#ffb3d1', '#fff08a', '#d6b8ff', '#bfe9ff'].map(hexToRgb);
    const centre = hexToRgb(P.gold), centre2 = hexToRgb('#ff9a3c');
    const nFlowers = Math.max(1, Math.round(w * h / 700));
    for (let i = 0; i < nFlowers; i++) {
      const x = 1 + ((rnd() * (w - 2)) | 0), y = 1 + ((rnd() * (h - 2)) | 0);
      const pc = petals[(rnd() * petals.length) | 0];
      if (rnd() < 0.35) { set(x, y, pc); set(x, y + 1, blade); continue; } // single bud on a stalk
      set(x, y + 2, blade);
      set(x - 1, y, pc); set(x + 1, y, pc); set(x, y - 1, pc); set(x, y + 1, pc);
      set(x, y, pc === petals[2] ? centre2 : centre);
    }
    ctx.putImageData(id, 0, 0);
    return c;
  }

  // ---------------------------------------------------------------- public API
  function cropId(id) { return CROP_ART[id] ? id : 'carrot'; }

  const S = {
    PALETTE,
    CROP_IDS: CROP_IDS.slice(),
    ICON_NAMES: ['hand', 'bolt', 'expand', 'fert', 'coins', 'drop', 'clover', 'basket', 'star', 'soil', 'head', 'vault', 'moon', 'bee', 'coin', 'gear', 'sound', 'mute', 'sprout', 'lock'],
    validate,

    crop(id) {
      id = cropId(id);
      return cached('crop:' + id, () => render(CROP_ART[id], null, true));
    },
    cropGold(id) {
      id = cropId(id);
      return cached('gold:' + id, () => pixelsToCanvas(goldify(toPixels(CROP_ART[id], null, true))));
    },
    sprout(stage, id) {
      stage = Math.max(0, Math.min(2, stage | 0));
      id = cropId(id);
      const key = 'sprout:' + stage + ':' + (stage === 2 ? id : '');
      return cached(key, () => {
        const col = CROP_COL[id];
        return render(SPROUT_ART[stage], { C: col[0], K: col[1], N: col[2] }, true);
      });
    },
    cropColor(id) { return (CROP_COL[id] || CROP_COL.carrot)[0]; },

    plot() { return cached('plot', () => render(PLOT_ART, { B: '#6f452a' }, false)); },
    plotEmpty() { return S.plot(); },

    worker(variant, frame) {
      const v = ((variant | 0) % 8 + 8) % 8, f = Math.max(0, Math.min(2, frame | 0));
      return cached('worker:' + v + ':' + f, () => {
        const [shirt, band, hair, skin] = WORKER_VAR[v];
        const sr = hexToRgb(skin);
        const shade = '#' + sr.map((n) => Math.round(n * 0.85).toString(16).padStart(2, '0')).join('');
        return render(WORKER_ART[f], { T: shirt, k: band, H: hair, s: skin, S: shade, U: '#4a78e0', B: P.soilDark }, true);
      });
    },
    bee(frame) {
      const f = (frame | 0) & 1;
      return cached('bee:' + f, () => render(BEE_ART[f], null, true));
    },
    barn() { return cached('barn', () => render(BARN_ART, null, true)); },
    silo() { return cached('silo', () => render(SILO_ART, null, true)); },
    tree() { return cached('tree', () => render(TREE_ART, null, true)); },
    bush() { return cached('bush', () => render(BUSH_ART, null, true)); },
    fence(kind) {
      const k = FENCE_ART[kind] ? kind : 'h';
      return cached('fence:' + k, () => render(FENCE_ART[k], null, false));
    },
    sign() { return cached('sign', () => render(SIGN_ART, null, true)); },

    background(w, h, seed) {
      w = Math.max(1, w | 0); h = Math.max(1, h | 0); seed = seed | 0;
      return cached('bg:' + w + 'x' + h + ':' + seed, () => drawBackground(w, h, seed));
    },

    icon(name) {
      if (CROP_ART[name]) return S.crop(name);
      if (name === 'bee') return S.bee(0);
      if (ICON_RAW[name]) return cached('icon:' + name, () => render(ICON_RAW[name], null, false));
      const art = ICON_ART[name];
      if (!art) return cached('icon:?', () => blank(9, 9));
      return cached('icon:' + name, () => render(art, null, true));
    },

    toDataURL(canvas, scale) {
      if (!canvas) return '';
      const s = Math.max(1, Math.round(scale || 1));
      const c = newCanvas(canvas.width * s, canvas.height * s);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(canvas, 0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    },
  };

  window.SR.sprites = S;
})();
