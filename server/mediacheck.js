// Kontrola médií v kvízech (správce): videa z YouTube, která už nejdou přehrát, a obrázky/soubory, které se nenačtou.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import { config } from './config.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const uploadDir = path.join(config.dataDir, 'uploads');
const cache = new Map(); // url -> { ok, reason, at }
const TTL = 6 * 3600_000;

const ytId = (url) => (String(url).match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/) || [])[1];
// Adresy uvnitř sítě server nezkouší (aby kontrola nešla zneužít k průzkumu vnitřní sítě).
const privateHost = (h) => /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|0\.)/i.test(h) || !h.includes('.');

/** Všechna média ve všech kvízech: { quizId, title, owner, q (číslo otázky od 1), url, kind }. */
export function collectMedia() {
  const rows = db.prepare('SELECT q.id, q.title, q.questions, u.name owner FROM quizzes q LEFT JOIN users u ON u.id = q.owner_id').all();
  const out = [];
  for (const r of rows) {
    let qs = [];
    try { qs = JSON.parse(r.questions); } catch { continue; }
    qs.forEach((q, i) => {
      const add = (url, kind) => url && out.push({ quizId: r.id, title: r.title, owner: r.owner || '?', q: i + 1, url, kind });
      if (q.media?.url) add(q.media.url, q.media.kind || 'image');
      for (const p of q.pairs || []) { add(p.left?.img, 'image'); add(p.right?.img, 'image'); }
    });
  }
  return out;
}

async function fetchStatus(url, method) {
  const r = await fetch(url, { method, redirect: 'follow', signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'Kvizy-kontrola-medii/1.0' } });
  r.body?.cancel().catch(() => {});
  return r.status;
}

async function checkOne(url, kind) {
  if (url.startsWith('/')) {
    const clean = decodeURIComponent(url.split('?')[0]);
    const file = clean.startsWith('/uploads/') ? path.join(uploadDir, clean.slice(9)) : path.join(publicDir, clean);
    return fs.existsSync(file) ? { ok: true } : { ok: false, reason: 'Soubor na serveru chybí' };
  }
  const id = kind === 'youtube' || ytId(url) ? ytId(url) : null;
  if (kind === 'youtube' && !id) return { ok: false, reason: 'Neplatný odkaz na YouTube' };
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit;
  let res;
  try {
    if (id) {
      const s = await fetchStatus(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, 'GET');
      res = s === 200 ? { ok: true }
        : s === 401 || s === 403 ? { ok: false, reason: 'Autor zakázal vložení videa do jiných stránek' }
          : s === 404 || s === 400 ? { ok: false, reason: 'Video bylo smazáno nebo je soukromé' }
            : { ok: true, unsure: true };
    } else {
      const u = new URL(url);
      if (privateHost(u.hostname)) return { ok: true, unsure: true };
      let s = await fetchStatus(url, 'HEAD');
      if (s === 405 || s === 403 || s === 501) s = await fetchStatus(url, 'GET');
      res = s < 400 ? { ok: true } : s === 404 || s === 410 ? { ok: false, reason: `Soubor na webu už není (chyba ${s})` } : { ok: false, reason: `Web vrací chybu ${s}` };
    }
  } catch (e) {
    res = { ok: false, reason: e.name === 'TimeoutError' ? 'Web neodpovídá' : 'Nepodařilo se načíst' };
  }
  cache.set(url, { ...res, at: Date.now() });
  return res;
}

/** Zkontroluje všechna média (6 najednou). Vrátí počty a seznam nefunkčních. */
export async function checkMedia() {
  const all = collectMedia();
  const unique = [...new Map(all.map((m) => [m.url, m])).values()];
  const results = new Map();
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < unique.length) {
      const m = unique[next++];
      results.set(m.url, await checkOne(m.url, m.kind));
    }
  }));
  const broken = all.filter((m) => !results.get(m.url)?.ok).map((m) => ({ ...m, reason: results.get(m.url).reason }));
  return { checked: unique.length, uses: all.length, youtube: unique.filter((m) => m.kind === 'youtube').length, broken };
}
