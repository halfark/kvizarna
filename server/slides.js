import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { config } from './config.js';

/*
 Import prezentací (PowerPoint, LibreOffice Impress).
 - Věrný vzhled: LibreOffice převede prezentaci do PDF, prohlížeč učitele ho vykreslí po snímcích do obrázků.
 - Z .pptx navíc čteme nadpisy a poznámky řečníka; bez LibreOffice z něj vytáhneme aspoň texty a obrázky.
*/

export const PRESENTATION_EXT = ['.pptx', '.ppsx', '.ppt', '.pps', '.odp'];
const tmpDir = path.join(config.dataDir, 'tmp');
fs.mkdirSync(tmpDir, { recursive: true });
// Po restartu na dříve převedená PDF nikdo nečeká – uklidíme je.
for (const f of fs.readdirSync(tmpDir)) if (f.startsWith('conv-')) fs.rmSync(path.join(tmpDir, f), { recursive: true, force: true });

/** Opravdu jde o prezentaci? .pptx/.ppsx/.odp jsou ZIP, starší .ppt/.pps soubor OLE (jinak by LibreOffice převedl třeba i text). */
export function looksLikePresentation(file, ext) {
  const head = Buffer.alloc(8);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, head, 0, 8, 0); } finally { fs.closeSync(fd); }
  if (ext === '.ppt' || ext === '.pps') return head.equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  return head.readUInt32LE(0) === 0x04034b50;
}

/* ---------- LibreOffice ---------- */
let sofficePath;
export function findSoffice() {
  if (sofficePath !== undefined) return sofficePath;
  // SOFFICE_PATH=off převod vypne (import .pptx pak převezme jen texty a obrázky).
  if (config.soffice === 'off') return (sofficePath = null);
  const exe = process.platform === 'win32' ? 'soffice.exe' : 'soffice';
  const candidates = [
    config.soffice,
    ...(process.env.PATH || '').split(path.delimiter).filter(Boolean).flatMap((d) => [path.join(d, exe), path.join(d, 'libreoffice')]),
    '/usr/lib/libreoffice/program/soffice',
    '/opt/libreoffice/program/soffice',
    '/Applications/LibreOffice.app/Contents/MacOS/soffice',
    'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
    'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
  ];
  sofficePath = candidates.find((p) => p && fs.existsSync(p) && fs.statSync(p).isFile()) || null;
  return sofficePath;
}

// Převody běží po jednom – LibreOffice je náročný na paměť a sdílí profil.
let queue = Promise.resolve();
export function convertToPdf(input) {
  const run = () => new Promise((resolve, reject) => {
    const outDir = fs.mkdtempSync(path.join(tmpDir, 'conv-'));
    const profile = pathToFileURL(path.join(tmpDir, 'lo-profile')).href;
    const child = spawn(findSoffice(), [`-env:UserInstallation=${profile}`, '--headless', '--norestore', '--nolockcheck',
      '--convert-to', 'pdf', '--outdir', outDir, input], { stdio: 'ignore', windowsHide: true });
    const timer = setTimeout(() => child.kill('SIGKILL'), 180_000);
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('exit', () => {
      clearTimeout(timer);
      const pdf = fs.readdirSync(outDir).find((f) => f.endsWith('.pdf'));
      if (!pdf) { fs.rmSync(outDir, { recursive: true, force: true }); return reject(new Error('Převod prezentace se nepovedl.')); }
      resolve({ file: path.join(outDir, pdf), dir: outDir });
    });
  });
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

/* ---------- Dočasná PDF ke stažení (platí hodinu, jen pro učitele, který je nahrál) ---------- */
const pending = new Map();
export function keepPdf(file, dir, userId) {
  const id = crypto.randomUUID();
  pending.set(id, { file, dir, userId, at: Date.now() });
  return id;
}
export function takePdf(id, userId) {
  const x = pending.get(id);
  return x && x.userId === userId ? x.file : null;
}
export function dropPdf(id) {
  const x = pending.get(id);
  if (!x) return;
  pending.delete(id);
  fs.rm(x.dir, { recursive: true, force: true }, () => {});
}
setInterval(() => {
  for (const [id, x] of pending) if (Date.now() - x.at > 3600_000) dropPdf(id);
}, 600_000).unref();

/* ---------- Čtení ZIP (pptx je ZIP s XML) ---------- */
const MAX_ENTRY = 200 * 1024 * 1024;
export function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Soubor není platná prezentace .pptx.');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count && buf.readUInt32LE(p) === 0x02014b50; n++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    entries.set(name, () => {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY });
      throw new Error('Nepodporovaná komprese v .pptx');
    });
  }
  return entries;
}

/* ---------- Jednoduché čtení XML z pptx ---------- */
const decode = (s) => s.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()];
});
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], decode(m[2])]));

function rels(zip, file) {
  const relFile = path.posix.join(path.posix.dirname(file), '_rels', `${path.posix.basename(file)}.rels`);
  const xml = zip.get(relFile)?.().toString('utf8') || '';
  const out = new Map();
  for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const a = attrs(m[0]);
    out.set(a.Id, { type: a.Type || '', target: a.TargetMode === 'External' ? null : path.posix.normalize(path.posix.join(path.posix.dirname(file), a.Target)) });
  }
  return out;
}

/** Odstavce textu (řádky) z kusu XML; <a:br/> = nový řádek. */
function paragraphs(xml) {
  return [...xml.matchAll(/<a:p(?:\s[^>]*[^/])?>([\s\S]*?)<\/a:p>/g)].map((m) => decode(
    m[1].replace(/<a:br\b[^>]*\/>/g, '\n').replace(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>|<[^>]+>/g, (_, t) => t ?? ''),
  ).trim()).filter(Boolean);
}

const WEB_IMAGES = { '.png': '.png', '.jpg': '.jpg', '.jpeg': '.jpg', '.gif': '.gif', '.webp': '.webp' };

/**
 * Snímky z .pptx v pořadí prezentace: nadpis, text, poznámky, skrytý?, největší obrázek (cesta v ZIPu).
 */
export function parsePptx(buf) {
  const zip = readZip(buf);
  const presXml = zip.get('ppt/presentation.xml')?.().toString('utf8');
  if (!presXml) throw new Error('Soubor není prezentace PowerPoint.');
  const presRels = rels(zip, 'ppt/presentation.xml');
  const sz = attrs(presXml.match(/<p:sldSz\b[^>]*>/)?.[0] || '');
  const slides = [];
  for (const m of presXml.matchAll(/<p:sldId\b[^>]*>/g)) {
    const file = presRels.get(attrs(m[0])['r:id'])?.target;
    const xml = file && zip.get(file)?.().toString('utf8');
    if (!xml) continue;
    const r = rels(zip, file);
    let title = '';
    const body = [];
    for (const sp of xml.matchAll(/<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/g)) {
      const lines = paragraphs(sp[1]);
      if (!lines.length) continue;
      if (!title && /<p:ph\b[^>]*type="(?:title|ctrTitle)"/.test(sp[1])) title = lines.join(' ');
      else body.push(...lines);
    }
    // Tabulky a další objekty v graphicFrame – aspoň jejich text.
    for (const gf of xml.matchAll(/<p:graphicFrame\b[^>]*>([\s\S]*?)<\/p:graphicFrame>/g)) body.push(...paragraphs(gf[1]));
    let image = null;
    let best = -1;
    for (const pic of xml.matchAll(/<p:pic\b[^>]*>([\s\S]*?)<\/p:pic>/g)) {
      const target = r.get(pic[1].match(/r:embed="([^"]+)"/)?.[1])?.target;
      const ext = target && WEB_IMAGES[path.posix.extname(target).toLowerCase()];
      if (!ext || !zip.has(target)) continue;
      const e = pic[1].match(/<a:ext\s+cx="(\d+)"\s+cy="(\d+)"/);
      const area = e ? Number(e[1]) * Number(e[2]) : 1;
      if (area > best) { best = area; image = { path: target, ext }; }
    }
    const notesFile = [...r.values()].find((x) => x.type.endsWith('/notesSlide'))?.target;
    const notesXml = notesFile && zip.get(notesFile)?.().toString('utf8');
    const notes = notesXml ? [...notesXml.matchAll(/<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/g)]
      .filter((sp) => /<p:ph\b[^>]*type="body"/.test(sp[1])).flatMap((sp) => paragraphs(sp[1])).join('\n') : '';
    slides.push({ title: title.replace(/\s+/g, ' ').slice(0, 300), body: body.join('\n').slice(0, 3000), notes: notes.slice(0, 3000),
      hidden: /<p:sld\b[^>]*\bshow="0"/.test(xml), image });
  }
  return { slides, width: Number(sz.cx) || 0, height: Number(sz.cy) || 0, zip };
}
