// Draws the pixel mouse cursors and writes them into style.css as data: URLs, between the
// "cursors:start" / "cursors:end" markers. Run after editing the art:  node tools/make-cursors.js
// Optional: node tools/make-cursors.js <dir>  also writes 8x preview PNGs to <dir>.
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const COL = {
  o: [0x2b, 0x1d, 0x2e, 255], // outline
  c: [0xff, 0xf6, 0xe0, 255], // cream
  w: [0xff, 0xff, 0xff, 255], // highlight
  p: [0xec, 0xd0, 0x9a, 255], // paper shade
  g: [0x6f, 0xd3, 0x5a, 255], // glove
  h: [0xb8, 0xf2, 0x7a, 255], // glove light
  G: [0x2f, 0x9a, 0x4a, 255], // glove dark
  m: [0xff, 0x7e, 0xb6, 255], // cuff pink
  M: [0xe0, 0x55, 0x8f, 255], // cuff pink dark
  s: [0x2b, 0x1d, 0x2e, 90],  // soft shadow
};

// 16x16 art, drawn at 2 screen px per art px (32x32 at 1x, 64x64 at 2x).
// hot = the clicking point in art pixels.
const CURSORS = {
  arrow: {
    hot: [0, 0],
    art: [
      'oo..............',
      'owo.............',
      'owco............',
      'occco...........',
      'occcco..........',
      'occccco.........',
      'occcccco........',
      'occccccco.......',
      'occcccccco......',
      'occcccccppo.....',
      'occcccoooooo....',
      'occoccos........',
      'oco.occos.......',
      'oo..ocpos.......',
      '.s...ooos.......',
      '......sss.......',
    ],
  },
  point: {
    hot: [4, 0],
    art: [
      '....oo..........',
      '...ohgo.........',
      '...ohgo.........',
      '...ohgo.........',
      '...ohgooo.......',
      '...ohgohgooo....',
      '...ohgohgohgo...',
      '.ooohgohgohgGo..',
      'ohgoggGggGggGos.',
      'ohhgggggggggGos.',
      '.ohggggggggGGos.',
      '..oggggggggGos..',
      '..ommmmmmmmMos..',
      '..ommmmmmmmMos..',
      '..ooooooooooos..',
      '...sssssssssss..',
    ],
  },
  grab: {
    hot: [8, 6],
    art: [
      '................',
      '................',
      '................',
      '...oo.oo.oo.oo..',
      '..ohgohgohgohgo.',
      '..ohgohgohgohgos',
      '.oohGohGohGohGos',
      'ohhooggggggggGos',
      'ohhhhoggggggGGos',
      '.ooooogggggGGos.',
      '...ommmmmmmmMos.',
      '...ommmmmmmmMos.',
      '...ooooooooooos.',
      '....sssssssssss.',
      '................',
      '................',
    ],
  },
};

const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(art, scale) {
  const w = art[0].length * scale, h = art.length * scale;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = art[Math.floor(y / scale)];
    for (let x = 0; x < w; x++) {
      const ch = row[Math.floor(x / scale)];
      const px = ch === '.' ? [0, 0, 0, 0] : COL[ch];
      if (!px) throw new Error('unknown colour ' + ch);
      raw.set(px, y * (w * 4 + 1) + 1 + x * 4);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const S = 2; // screen px per art px
// Which elements get which cursor. Later groups win over earlier ones (same media block, more specific).
const WHERE = {
  arrow: 'html, body, .btn.off, .btn.maxed, .plant.on',
  point: 'button, a, label, #farm, .btn, .tab, .seg-btn, .seed-chip, .stars-pill, .switch, .modal-x',
  grab: '#farm:active',
};
const rules = [];
for (const [name, c] of Object.entries(CURSORS)) {
  if (c.art.length !== 16 || c.art.some(r => r.length !== 16)) throw new Error(name + ' is not 16x16');
  const u1 = 'url(data:image/png;base64,' + png(c.art, S).toString('base64') + ')';
  const u2 = 'url(data:image/png;base64,' + png(c.art, S * 2).toString('base64') + ')';
  const hx = c.hot[0] * S + 1, hy = c.hot[1] * S + 1;
  // Plain 1x first; browsers that understand image-set in cursor take the crisp 2x on HiDPI screens.
  rules.push(`  ${WHERE[name]} {\n    cursor: ${u1} ${hx} ${hy}, auto;\n    cursor: image-set(${u1} 1x, ${u2} 2x) ${hx} ${hy}, auto;\n  }`);
  if (process.argv[2]) fs.writeFileSync(path.join(process.argv[2], name + '.png'), png(c.art, 8));
}
const block = '@media (hover: hover) and (pointer: fine) {\n' + rules.join('\n') + '\n}\n';

const cssPath = path.join(__dirname, '..', 'style.css');
const css = fs.readFileSync(cssPath, 'utf8');
const re = /(\/\* cursors:start[^*]*\*\/\n)[\s\S]*?(\/\* cursors:end \*\/)/;
if (!re.test(css)) throw new Error('cursor markers not found in style.css');
fs.writeFileSync(cssPath, css.replace(re, (_, a, b) => a + block + b));
console.log('wrote', Object.keys(CURSORS).length, 'cursors into style.css');
