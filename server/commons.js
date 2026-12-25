// Obrázky z Wikimedia Commons: vyhledávání pro editor a stažení vybraného obrázku na náš server (bez API klíče).
// Každý obrázek má vlastní licenci (CC BY, CC BY-SA, volné dílo…) – autora a licenci si ukládáme a zobrazujeme u obrázku.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const API = 'https://commons.wikimedia.org/w/api.php';
// Wikimedia žádá, aby se aplikace představila v User-Agent (bez osobních údajů).
const UA = 'Kvizarna/1.6 (https://github.com/halfark/kvizarna; school quiz app)';
const TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp' };
const PAGE = 24;
// Animované GIFy stahujeme v původní velikosti (zmenšenina z Wikimedie bývá u velkých GIFů nehybná) – proto limit.
export const GIF_MAX = 8 * 1024 * 1024;

/** Text z HTML (autor bývá odkaz na uživatele) – bez značek a entit, zkrácený. */
const plain = (html, max = 120) => String(html || '').replace(/<[^>]*>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, max);

// Přetížené hledání hlásí Wikimedia s kódem 200 a polem error. Zkusíme to znovu, pak to řekneme učiteli
// (dřív to vypadalo jako „nic nenalezeno“ a prázdný výsledek se na den zapamatoval).
async function call(params) {
  const url = `${API}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params })}`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error(`Wikimedia Commons neodpovídá (${res.status})`);
    const j = await res.json();
    if (!j.error) return j;
    const busy = /too-busy|ratelimited|maxlag|readonly/.test(j.error.code || '');
    if (!busy || attempt >= 2) throw new Error(busy ? 'Hledání na Wikimedia Commons je teď přetížené, zkuste to za chvíli' : 'Wikimedia Commons vrátila chybu, zkuste to prosím znovu');
    await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
  }
}

/** Autor z pole Artist. Někdo tam má místo jména poznámku („I would appreciate being notified…“) – pak vezmeme uživatelské jméno z odkazu. */
export function author(html) {
  const text = plain(html);
  const user = String(html || '').match(/(?:User:|EmailUser\/)([^"'/#?&]+)/);
  const name = user ? decodeURIComponent(user[1]).replace(/_/g, ' ').trim() : '';
  if (name && (text.length > 60 || /appreciate|notif|my work|personal gallery/i.test(text))) return name;
  return text || name || 'neznámý autor';
}

/** Údaje o obrázku: náhled, zdroj a údaje pro uvedení autora. */
function describe(p, width) {
  const i = p.imageinfo?.[0];
  if (!i || !TYPES[i.mime] && i.mime !== 'image/svg+xml') return null;
  const m = i.extmetadata || {};
  return {
    title: p.title,
    thumb: i.thumburl,
    width: i.width, height: i.height, size: i.size, gif: i.mime === 'image/gif',
    name: plain(m.ObjectName?.value || p.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, ''), 100),
    credit: {
      author: author(m.Artist?.value),
      license: plain(m.LicenseShortName?.value, 40) || 'viz zdroj',
      source: 'Wikimedia Commons',
      link: i.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`,
    },
    _download: width ? (i.mime === 'image/gif' ? i.url : i.thumburl) : null,
  };
}

// Výsledky hledání si 24 h pamatujeme – stejný dotaz od více učitelů nejde znovu na Wikimedii.
const cache = new Map();

/** Vyhledá fotografie a kresby, nebo jen GIFy (gif = true). offset = stránkování (po 24). */
export async function searchCommons(q, offset = 0, gif = false) {
  const query = String(q || '').trim().slice(0, 100);
  if (!query) return { items: [], next: null };
  const key = `${query.toLowerCase()}|${offset}|${gif ? 'gif' : ''}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 24 * 3600_000) return hit.data;
  const j = await call({
    generator: 'search', gsrsearch: gif ? `${query} filemime:image/gif` : `${query} filetype:bitmap|drawing`, gsrnamespace: '6', gsrlimit: String(PAGE), gsroffset: String(offset),
    prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '320', iiextmetadatafilter: 'Artist|LicenseShortName|ObjectName',
  });
  const items = (j.query?.pages || []).sort((a, b) => a.index - b.index).map((p) => describe(p)).filter(Boolean)
    .map(({ _download, ...x }) => x);
  const data = { items, next: j.continue?.gsroffset ?? null };
  if (cache.size > 300) cache.clear();
  cache.set(key, { at: Date.now(), data });
  return data;
}

/**
 * Stáhne vybraný obrázek (zmenšený na šířku nejvýš 1280 px, kresby jako PNG, GIF v původní podobě) do složky s nahranými soubory.
 * Adresu pro stažení bereme z Wikimedie podle názvu souboru, ne od prohlížeče – server tak nestahuje nic jiného.
 */
export async function importCommons(title, uploadDir, maxBytes) {
  const name = String(title || '');
  if (!/^File:[^|#<>[\]{}]{1,240}$/.test(name)) throw new Error('Neplatný název souboru');
  const j = await call({ titles: name, prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '1280',
    iiextmetadatafilter: 'Artist|LicenseShortName|ObjectName' });
  const page = j.query?.pages?.[0];
  if (!page || page.missing) throw new Error('Obrázek na Wikimedia Commons nebyl nalezen');
  const info = describe(page, 1280);
  if (!info?._download) throw new Error('Tento soubor není obrázek');
  if (info.gif && info.size > Math.min(maxBytes, GIF_MAX)) {
    throw new Error(`GIF je příliš velký (${(info.size / 1048576).toFixed(1)} MB, nejvýš ${GIF_MAX / 1048576} MB) – vyberte menší`);
  }
  const src = new URL(info._download);
  if (src.protocol !== 'https:' || !/(^|\.)wikimedia\.org$/.test(src.hostname)) throw new Error('Neočekávaný zdroj obrázku');
  const res = await fetch(src, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  const type = (res.headers.get('content-type') || '').split(';')[0].trim();
  if (!res.ok || !TYPES[type]) throw new Error('Obrázek se nepodařilo stáhnout');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error('Obrázek je příliš velký');
  const file = crypto.randomUUID() + TYPES[type];
  fs.writeFileSync(path.join(uploadDir, file), buf);
  return { url: `/uploads/${file}`, credit: info.credit, name: info.name };
}
