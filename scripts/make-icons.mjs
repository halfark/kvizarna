// Vygeneruje ikony aplikace (PNG pro Android/iOS a SVG pro prohlížeč) bez dalších závislostí.
// Spuštění: node scripts/make-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
fs.mkdirSync(out, { recursive: true });

const BG = [91, 61, 245];
const TILES = [[229, 72, 77], [11, 143, 214], [242, 183, 5], [47, 158, 68]];

/** Kreslení v souřadnicích 0–512; vzorkujeme 4×4 body na pixel (vyhlazení hran). */
function render(size, { rounded }) {
  const px = Buffer.alloc(size * size * 4);
  const s = 512 / size;
  const inRound = (x, y, x0, y0, w, h, r) => {
    if (x < x0 || y < y0 || x > x0 + w || y > y0 + h) return false;
    const cx = Math.min(Math.max(x, x0 + r), x0 + w - r);
    const cy = Math.min(Math.max(y, y0 + r), y0 + h - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  const inPoly = (x, y, pts) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const T = 130, G = 20, O = 256 - T - G / 2;
  const tiles = [[O, O], [O + T + G, O], [O, O + T + G], [O + T + G, O + T + G]];
  const shape = (i, x, y, tx, ty) => {
    const cx = tx + T / 2, cy = ty + T / 2, r = 34;
    if (i === 0) return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
    if (i === 1) return inPoly(x, y, [[cx, cy - r], [cx + r, cy + r * 0.8], [cx - r, cy + r * 0.8]]);
    if (i === 2) return Math.abs(x - cx) <= r * 0.8 && Math.abs(y - cy) <= r * 0.8;
    return inPoly(x, y, [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]]);
  };
  const colorAt = (x, y) => {
    if (rounded && !inRound(x, y, 0, 0, 512, 512, 112)) return null;
    for (let i = 0; i < 4; i++) {
      const [tx, ty] = tiles[i];
      if (inRound(x, y, tx, ty, T, T, 28)) return shape(i, x, y, tx, ty) ? [255, 255, 255] : TILES[i];
    }
    return BG;
  };
  for (let py = 0; py < size; py++) {
    for (let pxl = 0; pxl < size; pxl++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        const c = colorAt((pxl + (sx + 0.5) / 4) * s, (py + (sy + 0.5) / 4) * s);
        if (!c) continue;
        r += c[0]; g += c[1]; b += c[2]; a++;
      }
      const o = (py * size + pxl) * 4;
      if (a) { px[o] = r / a; px[o + 1] = g / a; px[o + 2] = b / a; }
      px[o + 3] = Math.round((a / 16) * 255);
    }
  }
  return png(size, px);
}

function png(size, rgba) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const files = {
  'icon-192.png': render(192, { rounded: true }),
  'icon-512.png': render(512, { rounded: true }),
  'maskable-512.png': render(512, { rounded: false }),   // Android si tvar ořízne sám
  'apple-touch-icon.png': render(180, { rounded: false }), // iOS zaobluje sám
  'favicon-32.png': render(32, { rounded: true }),
};
for (const [name, buf] of Object.entries(files)) fs.writeFileSync(path.join(out, name), buf);

const rgb = (c) => `rgb(${c.join(',')})`;
const T = 130, G = 20, O = 256 - T - G / 2;
const pos = [[O, O], [O + T + G, O], [O, O + T + G], [O + T + G, O + T + G]];
const shapes = [
  (x, y) => `<circle cx="${x + 65}" cy="${y + 65}" r="34" fill="#fff"/>`,
  (x, y) => `<path d="M${x + 65} ${y + 31} L${x + 99} ${y + 92} L${x + 31} ${y + 92}Z" fill="#fff"/>`,
  (x, y) => `<rect x="${x + 38}" y="${y + 38}" width="54" height="54" fill="#fff"/>`,
  (x, y) => `<path d="M${x + 65} ${y + 31} L${x + 99} ${y + 65} L${x + 65} ${y + 99} L${x + 31} ${y + 65}Z" fill="#fff"/>`,
];
fs.writeFileSync(path.join(out, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${rgb(BG)}"/>${
  pos.map(([x, y], i) => `<rect x="${x}" y="${y}" width="${T}" height="${T}" rx="28" fill="${rgb(TILES[i])}"/>${shapes[i](x, y)}`).join('')}</svg>\n`);
console.log('Ikony uloženy do', out);
