import './emoji.js';   // hravé ikonky Fluent 3D místo systémových emoji
// Sdílené pomocné funkce pro všechny stránky.
import { quizLook, PATTERNS } from './pastel.js';

export const $ = (sel, root = document) => root.querySelector(sel);

/** el('div', { class: 'x', onclick }, 'text', child) – bezpečné vytváření DOM (text se nikdy neinterpretuje jako HTML). */
export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else if (k === 'value') n.value = v;
    else if (k in n && k !== 'list' && typeof v !== 'string') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return n;
}

export async function api(path, opts = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: opts.body && !(opts.body instanceof FormData) ? { 'content-type': 'application/json' } : {},
      body: opts.body instanceof FormData ? opts.body : opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch (e) {
    // Žádná odpověď ze serveru (výpadek, proxy, certifikát) – původní hlášku prohlížeče necháme v závorce pro diagnostiku.
    throw new Error(`Nepodařilo se spojit se serverem (/api${path}: ${e.message}). Zkuste stránku obnovit.`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Chyba ${res.status}`);
  return data;
}

/*
 Animace: Windows s vypnutými „Animačními efekty“ (častý stav školních počítačů) hlásí prohlížeči „omezit pohyb“.
 Výchozí je proto animovat vždy; učitel může v nastavení projektoru zvolit „podle systému“ nebo animace vypnout.
*/
const MOTION_KEY = 'kvz:motion';
export function motionSetting() {
  try { return localStorage.getItem(MOTION_KEY) || 'on'; } catch { return 'on'; }
}
export function setMotion(value) {
  try { localStorage.setItem(MOTION_KEY, value); } catch {}
  applyMotion();
}
function applyMotion() {
  const v = motionSetting();
  const reduce = v === 'off' || (v === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  document.documentElement.classList.toggle('reduce-motion', reduce);
}
applyMotion();

/* ---------- Tmavý režim (stránky učitele) ---------- */
const DARK_KEY = 'kvz:dark';
/** 'auto' = podle systému, 'on' / 'off' = ručně. */
export function darkSetting() {
  try { return localStorage.getItem(DARK_KEY) || 'auto'; } catch { return 'auto'; }
}
export function setDark(value) {
  try { localStorage.setItem(DARK_KEY, value); } catch {}
  applyDark();
}
function applyDark() {
  const v = darkSetting();
  const on = v === 'on' || (v === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  // Projektor a telefony žáků mají vlastní barevné motivy – tmavý režim je jen pro stránky učitele.
  const stage = document.body?.classList.contains('host') || document.body?.classList.contains('player');
  document.documentElement.dataset.dark = on && !stage ? '1' : '0';
}
applyDark();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyDark);

/** Tlačítko do záhlaví: přepíná podle systému → tmavý → světlý. */
export function darkToggle() {
  const labels = { auto: '🌓', on: '🌙', off: '☀️' };
  const titles = { auto: 'Vzhled: podle systému', on: 'Vzhled: tmavý', off: 'Vzhled: světlý' };
  const b = el('button', { class: 'btn ghost small', type: 'button' });
  const draw = () => { b.textContent = labels[darkSetting()]; b.title = `${titles[darkSetting()]} (kliknutím změníte)`; };
  b.onclick = () => { setDark({ auto: 'on', on: 'off', off: 'auto' }[darkSetting()]); draw(); };
  draw();
  return b;
}

/* ---------- Motivy hry (projektor i telefony) ---------- */
export const THEMES = {
  pastel: { label: 'Pastelový (barvy kvízu)', ico: '🎨' },
  klasik: { label: 'Klasický (fialový)', ico: '💜' },
  vanoce: { label: 'Vánoce (namrzlá tlačítka, sníh)', ico: '🎄' },
  zima: { label: 'Zima (sníh)', ico: '❄️' },
  les: { label: 'Les', ico: '🌲' },
  vesmir: { label: 'Vesmír', ico: '🚀' },
  more: { label: 'Moře', ico: '🌊' },
  podzim: { label: 'Podzim', ico: '🍂' },
};
/**
 * Nastaví motiv stránky a přidá dekoraci pozadí (sníh, hvězdy, bubliny, listí).
 * Pastelový motiv bere odstín a vzor z vlastního vzhledu kvízu (look = { hue, pattern }).
 */
export function applyTheme(name, look = null) {
  const theme = THEMES[name] ? name : 'klasik';
  const l = theme === 'pastel' ? quizLook({ look }) : null;
  const key = l ? `${theme}:${l.hue}:${l.pattern}` : theme;
  if (document.body.dataset.themeKey === key) return;
  document.body.dataset.theme = theme;
  document.body.dataset.themeKey = key;
  if (l) document.body.style.setProperty('--ph', l.hue);
  else document.body.style.removeProperty('--ph');
  document.querySelector('.theme-deco')?.remove();
  const glyphs = l ? PATTERNS[l.pattern].glyphs : theme === 'vanoce' ? ['❄', '❅', '•', '❆', '•'] : [{ zima: '❄', vesmir: '✦', more: '○', podzim: '🍂', les: '🍃' }[theme]].filter(Boolean);
  if (!glyphs.length) return;
  const deco = el('div', { class: 'theme-deco', 'aria-hidden': 'true' }, [...Array(theme === 'vesmir' ? 40 : theme === 'vanoce' ? 60 : l ? 26 : 22)].map((_, i) => el('i', { style: {
    left: `${Math.random() * 100}%`, top: theme === 'vesmir' ? `${Math.random() * 100}%` : null,
    fontSize: `${(l ? 0.9 : 0.6) + Math.random() * (l ? 1.8 : 1.1)}em`, animationDuration: `${(l ? 18 : 8) + Math.random() * 12}s`, animationDelay: `${-Math.random() * 25}s`,
    opacity: (l ? 0.35 + Math.random() * 0.4 : 0.25 + Math.random() * 0.5).toFixed(2),
    // Pastelové vzory hrají několika sousedními odstíny palety kvízu.
    color: l ? `oklch(${78 + Math.random() * 10}% 0.1 ${l.hue + [-50, 0, 50, 140][i % 4]})` : null,
  } }, glyphs[i % glyphs.length])));
  document.body.prepend(deco);
}

/* ---------- Týmy (stejná čísla jako na serveru) ---------- */
export const TEAMS = [
  { cs: 'Sněhuláci', en: 'Snowmen', emoji: '⛄', color: '#1971c2' },
  { cs: 'Lišky', en: 'Foxes', emoji: '🦊', color: '#d63c41' },
  { cs: 'Sovy', en: 'Owls', emoji: '🦉', color: '#a86500' },
  { cs: 'Žáby', en: 'Frogs', emoji: '🐸', color: '#267a37' },
];
export const teamName = (i, lang = 'cs') => (TEAMS[i] ? `${TEAMS[i].emoji} ${TEAMS[i][lang] || TEAMS[i].cs}` : '');

// Obrázek další otázky/snímku stáhneme a dekódujeme dopředu, aby se po přepnutí ukázal hned.
const preloaded = new Set();
export function preloadImage(url) {
  if (!url || preloaded.has(url)) return;
  preloaded.add(url);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  img.decode?.().catch(() => {});
}

/** Velké fotky zmenšíme už v prohlížeči (max. 2560 px) – rychlejší nahrání i načítání na projektoru a telefonech. */
export async function shrinkImage(file, max = 2560) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 500 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const as = (type) => new Promise((r) => c.toBlob(r, type, 0.85));
    let blob = await as('image/webp');
    // Bez WebP (Safari) PNG necháme – JPEG by ztratil průhlednost.
    if (blob?.type !== 'image/webp') blob = file.type === 'image/png' ? null : await as('image/jpeg');
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, blob.type === 'image/webp' ? '.webp' : '.jpg'), { type: blob.type });
  } catch {
    return file;
  }
}

/** Česky správně: 1 otázka, 2 otázky, 5 otázek. */
export const plural = (n, one, few, many) => `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;

/** Smajlík k průměrnému hodnocení 1–5. */
export const FEEDBACK_FACES = ['😞', '🙁', '😐', '🙂', '😍'];
export const ratingText = (avg, count) => `${FEEDBACK_FACES[Math.min(4, Math.max(0, Math.round(avg) - 1))]} ${avg.toFixed(1).replace('.', ',')} (${count})`;

let toastTimer;
export function toast(msg, isError = false) {
  document.querySelector('.toast')?.remove();
  const t = el('div', { class: `toast${isError ? ' error' : ''}` }, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 3500);
}

export const SHAPES = ['●', '▲', '■', '◆', '★', '⬢'];
// Tvary odpovědí jako SVG – znaky ● ◆ jsou v různých fontech různě malé, takhle jsou všechny stejně velké a dobře viditelné.
const SHAPE_PATHS = [
  'M12 1.5a10.5 10.5 0 1 0 0 21a10.5 10.5 0 1 0 0-21z',
  'M12 2 23 21.5H1z',
  'M2.5 2.5h19v19h-19z',
  'M12 .8 23.2 12 12 23.2.8 12z',
  'M12 1l3.3 6.9 7.6 1-5.6 5.3 1.4 7.5L12 18l-6.7 3.7 1.4-7.5L1.1 8.9l7.6-1z',
  'M6.8 2h10.4l5.6 10-5.6 10H6.8L1.2 12z',
];
export function shapeIcon(i) {
  const s = el('span', { class: 'shape', 'aria-hidden': 'true' });
  s.innerHTML = `<svg viewBox="0 0 24 24"><path fill="currentColor" d="${SHAPE_PATHS[i % SHAPE_PATHS.length]}"/></svg>`;
  return s;
}

export const TYPE_INFO = {
  choice: { label: 'Výběr odpovědi', ico: '🔘', desc: 'Jedna nebo více správných možností' },
  truefalse: { label: 'Pravda / nepravda', ico: '⚖️', desc: 'Rozhodni o tvrzení' },
  order: { label: 'Seřazení', ico: '🔢', desc: 'Seřaď položky do správného pořadí' },
  match: { label: 'Spojování', ico: '🔗', desc: 'Spoj dvojice – texty i obrázky' },
  pin: { label: 'Špendlík na obrázku', ico: '📍', desc: 'Označ správné místo na obrázku' },
  reveal: { label: 'Odhalování obrázku', ico: '🧩', desc: 'Obrázek se postupně odkrývá – kdo pozná dřív' },
  text: { label: 'Napiš odpověď', ico: '⌨️', desc: 'Krátká textová odpověď' },
  wordcloud: { label: 'Myšlenková mapa', ico: '☁️', desc: 'Word cloud z odpovědí třídy' },
  open: { label: 'Otevřená otázka', ico: '💬', desc: 'Delší odpovědi na nástěnce, hlasování 👍, schvalování' },
  poll: { label: 'Anketa', ico: '📊', desc: 'Hlasování bez správné odpovědi' },
  slide: { label: 'Snímek', ico: '🖼️', desc: 'Prezentace – text, obrázek, video' },
  number: { label: 'Číselná odpověď', ico: '🔟', desc: 'Matematika: číslo s tolerancí a jednotkou (12,5 cm; 3/4)', math: true },
  expr: { label: 'Výraz / rovnice', ico: '🧮', desc: 'Matematika: uzná každý rovnocenný zápis, klávesy x, ^, √, zlomek', math: true },
  numline: { label: 'Číselná osa', ico: '📏', desc: 'Matematika: umísti číslo nebo zlomek na osu', math: true },
  fraction: { label: 'Zlomek v obrázku', ico: '🍕', desc: 'Matematika: vybarvi danou část kruhu, obdélníku nebo pruhu', math: true },
  angle: { label: 'Úhel', ico: '📐', desc: 'Geometrie: nastav úhel s úhloměrem nebo odhadem', math: true },
  grid: { label: 'Čtverečková síť', ico: '🟦', desc: 'Geometrie: obrazec s daným obsahem/obvodem, body, osová souměrnost', math: true },
  cloze: { label: 'Doplňování do textu', ico: '✍️', desc: 'Doplň slova nebo vyber z nabídky (i/y, koncovky, slovíčka)' },
  sort: { label: 'Třídění do skupin', ico: '🗂️', desc: 'Roztřiď položky do 2–4 skupin' },
  label: { label: 'Popisky na obrázek', ico: '🏷️', desc: 'Přiřaď názvy k očíslovaným místům obrázku' },
  scale: { label: 'Škála', ico: '⭐', desc: 'Hvězdičky, čísla nebo posuvník – hodnocení bez bodů' },
  draw: { label: 'Kreslení', ico: '🎨', desc: 'Žáci kreslí na svém zařízení, projektor ukáže galerii' },
};

/** Telefony žáků: zakáže přibližování (roztažení dvěma prsty i dvojí ťuknutí) – při hře se stránka nemá nechtěně zvětšovat.
 *  iOS Safari ignoruje user-scalable=no ve viewportu, proto navíc blokujeme gesta a vícedotyková posunutí.
 *  Na počítači blokujeme Ctrl + kolečko / touchpad a klávesové zkratky přiblížení. */
let zoomHandler = null;
/** Kdo místo prohlížeče dostane gesta přiblížení (např. otevřená otázka v koulované): fn(factor), factor > 1 = zvětšit. */
export function setZoomHandler(fn) { zoomHandler = fn; }

export function noPinchZoom() {
  document.documentElement.classList.add('no-zoom');
  const opts = { passive: false, capture: true };
  const zoom = (factor) => zoomHandler?.(factor);
  // Safari (iPhone, iPad, Mac touchpad): gesta s měřítkem.
  let gScale = 1;
  window.addEventListener('gesturestart', (e) => { e.preventDefault(); gScale = 1; }, opts);
  window.addEventListener('gesturechange', (e) => { e.preventDefault(); if (e.scale) { zoom(e.scale / gScale); gScale = e.scale; } }, opts);
  window.addEventListener('gestureend', (e) => e.preventDefault(), opts);
  // Dotykové displeje: roztažení dvěma prsty.
  let pinch = 0;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  window.addEventListener('touchstart', (e) => { if (e.touches.length > 1) pinch = dist(e.touches); }, opts);
  window.addEventListener('touchmove', (e) => {
    if (e.touches.length < 2) return;
    e.preventDefault();
    const d = dist(e.touches);
    if (pinch) zoom(d / pinch);
    pinch = d;
  }, opts);
  // Dvojí ťuknutí: iOS Safari přibližuje i přes touch-action (třeba při rychlém klepání na reakce nebo házení koulí v čekárně).
  // Druhé rychlé ťuknutí zrušíme a klepnutí na tlačítko pošleme sami – žádné klepnutí se tím neztratí.
  let lastTap = 0;
  window.addEventListener('touchend', (e) => {
    const now = e.timeStamp;
    const quick = now - lastTap < 350 && e.changedTouches.length === 1 && !e.touches.length;
    lastTap = now;
    if (!quick || e.target.closest?.('input, textarea, select, [contenteditable], .snow-stage, .match-wrap, video, iframe')) return;
    e.preventDefault();
    const hit = e.target.closest?.('button, a, label, summary, [role=button], .answer, .pin-wrap');
    if (!hit || hit.disabled) return;
    const { clientX, clientY } = e.changedTouches[0];
    e.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX, clientY, view: window }));
  }, opts);
  // Počítač: Ctrl + kolečko (i roztažení dvěma prsty na touchpadu) a Ctrl/Cmd + plus, minus.
  // Ctrl + 0 necháváme – vrací přiblížení na 100 %, kdyby si ho žák zvětšil přes nabídku prohlížeče.
  window.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 300));
  }, opts);
  window.addEventListener('keydown', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    const plus = ['+', '='].includes(e.key) || ['NumpadAdd', 'Equal'].includes(e.code);
    const minus = ['-', '_'].includes(e.key) || ['NumpadSubtract', 'Minus'].includes(e.code);
    if (!plus && !minus) return;
    e.preventDefault();
    zoom(plus ? 1.15 : 1 / 1.15);
  }, opts);
}

/** YouTube přehrávač bez Referer hlavičky odmítne hrát (chyba 153) – server má jinak Referrer-Policy: same-origin. */
export const YT_REFERRER = 'strict-origin-when-cross-origin';

/** Převede odkaz na YouTube na embed URL (jinak null). */
export function youtubeEmbed(url) {
  const m = String(url).match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  if (!m) return null;
  const t = String(url).match(/[?&](?:t|start)=(\d+)/);
  const end = String(url).match(/[?&]end=(\d+)/);
  return `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0${t ? `&start=${t[1]}` : ''}${end ? `&end=${end[1]}` : ''}`;
}

export function guessMediaKind(url) {
  if (youtubeEmbed(url)) return 'youtube';
  if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) return 'video';
  if (/\.(mp3|m4a|ogg|wav|weba)(\?|$)/i.test(url)) return 'audio';
  return 'image';
}

export function renderMedia(media, { autoplay = false, controls = true } = {}) {
  if (!media?.url) return null;
  const box = el('div', { class: 'media' });
  if (media.kind === 'youtube') {
    const src = youtubeEmbed(media.url);
    if (src) box.append(el('iframe', { src: src + (autoplay ? '&autoplay=1' : ''), allow: 'autoplay; encrypted-media; fullscreen', allowfullscreen: true, referrerPolicy: YT_REFERRER }));
  } else if (media.kind === 'video') {
    box.append(el('video', { src: media.url, controls, autoplay, playsInline: true }));
  } else if (media.kind === 'audio') {
    box.append(el('audio', { src: media.url, controls, autoplay }));
  } else {
    box.append(el('img', { src: media.url, alt: '' }));
  }
  if (media.credit) box.append(creditLine(media.credit));
  return box;
}

/** Popisek autora a licence pod obrázkem z fotobanky (např. „Foto: Jan Novák · CC BY-SA 4.0 · Wikimedia Commons“). */
export function creditLine(c) {
  return el('div', { class: 'media-credit', title: c.link || '' },
    `📷 ${c.author}${c.license ? ` · ${c.license}` : ''}${c.source ? ` · ${c.source}` : ''}`);
}

/** Deterministické pořadí dlaždic (stejné na projektoru i na telefonech). */
function tileOrder(n, seed) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  const a = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/**
 * Odhalovaný obrázek. Vrací { node, update(progress 0..1) }.
 * Na začátku je odkryto 10 % dlaždic, na konci časového limitu ~90 %; plné odkrytí v update(1).
 */
export function revealImage(url, cols, rows, seed) {
  const n = cols * rows;
  const order = tileOrder(n, seed);
  const grid = el('div', { class: 'reveal-grid', style: { gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` } });
  const tiles = [...Array(n)].map(() => el('div'));
  grid.append(...tiles);
  const node = el('div', { class: 'reveal-wrap' }, el('img', { src: url, alt: '' }), grid);
  const update = (p) => {
    const open = p >= 1 ? n : Math.floor(n * (0.1 + 0.8 * Math.min(1, Math.max(0, p))));
    order.forEach((t, i) => tiles[t].classList.toggle('gone', i < open));
  };
  update(0);
  return { node, update };
}

/** Rozdíl hodin klient/server, aby odpočet seděl na všech zařízeních. */
export const clock = {
  offset: 0,
  sync(serverNow) { if (serverNow) this.offset = serverNow - Date.now(); },
  now() { return Date.now() + this.offset; },
};

/** Velikost písma pro word cloud podle četnosti. */
/**
 * Myšlenková mapa jako skutečný mrak: nejčastější slova uprostřed a největší, ostatní kolem po spirále.
 * Velikost písma se přizpůsobí ploše (projektor i telefon). box.update(words) překreslí na místě –
 * slova, která už na ploše jsou, se plynule posunou a zvětší, nová „vyskočí“.
 */
const CLOUD_COLORS = ['var(--o0)', 'var(--o1)', 'var(--o2)', 'var(--o3)', 'var(--o4)', 'var(--o5)', 'var(--brand)'];
const hashKey = (k) => [...String(k)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export function renderWordcloud(words, { onClick, seen, empty = 'Zatím žádné odpovědi…' } = {}) {
  const box = el('div', { class: 'wordcloud' });
  const stage = el('div', { class: 'wc-stage' });
  const meas = el('span', { class: 'wc-meas', 'aria-hidden': 'true' });
  const none = el('div', { class: 'wc-empty muted' }, empty);
  box.append(stage, meas, none);
  const spans = new Map();
  let current = words || [];
  let laidW = 0, laidH = 0;

  function layout() {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    laidW = W; laidH = H;
    const list = [...current].sort((a, b) => b.count - a.count).slice(0, 150);
    none.classList.toggle('hidden', list.length > 0);
    const max = list[0]?.count || 1;
    // Největší písmo podle plochy a počtu slov; když se slova nevejdou, zmenšujeme.
    let big = Math.min(H * 0.3, W * 0.14, 170) * (list.length > 40 ? 0.7 : list.length > 15 ? 0.85 : 1);
    let placed;
    for (let attempt = 0; attempt < 9; attempt++) {
      placed = place(list, max, big, W, H);
      if (placed.every((p) => p.ok)) break;
      big *= 0.86;
    }
    const keep = new Set();
    for (const p of placed) {
      const k = p.w.key ?? p.w.text;
      keep.add(k);
      let sp = spans.get(k);
      const fresh = !sp;
      if (fresh) {
        sp = el('span', { class: `wc-word${onClick ? ' clickable' : ''}`, style: { color: CLOUD_COLORS[hashKey(k) % CLOUD_COLORS.length] } }, p.w.text);
        if (onClick) sp.addEventListener('click', () => onClick(sp._w));
        spans.set(k, sp);
        stage.append(sp);
        if (!seen || !seen.has(k)) sp.classList.add('new');
        seen?.add(k);
      }
      sp._w = p.w;
      sp.title = onClick ? `${p.w.count}× – kliknutím skrýt` : `${p.w.count}×`;
      sp.classList.toggle('hidden', !p.ok);
      sp.style.fontSize = `${p.size}px`;
      sp.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
      if (fresh) { sp.getBoundingClientRect(); sp.classList.add('ready'); }
    }
    for (const [k, sp] of spans) if (!keep.has(k)) { sp.remove(); spans.delete(k); }
  }

  function place(list, max, big, W, H) {
    const small = Math.max(13, big * 0.3);
    const rects = [];
    const cx = W / 2, cy = H / 2, ratio = Math.max(1, W / H);
    return list.map((w) => {
      const size = Math.round(small + (big - small) * Math.sqrt(w.count / max));
      meas.style.fontSize = `${size}px`;
      meas.textContent = w.text;
      const bw = meas.offsetWidth + size * 0.35, bh = meas.offsetHeight * 0.92;
      for (let t = 0; t < 900; t++) {
        const a = t * 0.32, r = t * Math.max(1.4, size * 0.035);
        const x = cx + r * Math.cos(a) * ratio * 0.85, y = cy + r * Math.sin(a);
        const R = { l: x - bw / 2, r: x + bw / 2, t: y - bh / 2, b: y + bh / 2 };
        if (R.l < 2 || R.r > W - 2 || R.t < 2 || R.b > H - 2) { if (r > Math.max(W, H)) break; continue; }
        if (rects.some((o) => R.l < o.r && R.r > o.l && R.t < o.b && R.b > o.t)) continue;
        rects.push(R);
        return { w, size, x, y, ok: true };
      }
      return { w, size, x: cx, y: cy, ok: false };
    });
  }

  box.update = (next) => { current = next || []; layout(); };
  new ResizeObserver(() => { if (box.clientWidth !== laidW || box.clientHeight !== laidH) layout(); }).observe(box);
  return box;
}

/** Jen datum bez času (např. „1. 12. 2026“). */
export const fmtDay = (ts) => new Date(ts).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' });
export function fmtDate(ts) {
  return new Date(ts).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export async function loadMe() {
  return api('/me');
}

/** Stránky učitele: bez přihlášení (vypršelá relace, stará kopie stránky v prohlížeči) rovnou na přihlášení – ne prázdná stránka. */
export async function loadTeacher() {
  const me = await api('/me');
  if (!me.user || me.user.role === 'student') {
    location.replace(me.user ? '/' : `/auth/login?return=${encodeURIComponent(location.pathname + location.search)}`);
    await new Promise(() => {});   // stránka se mezitím přesměruje – dál nic nevykreslujeme
  }
  return me;
}

/** Ročník 1–9 = ZŠ, 10–13 = 1.–4. ročník SŠ; s druhým parametrem rozmezí („6.–8. ročník“). */
export function gradeLabel(g, to) {
  if (!g) return 'Ročník neurčen';
  if (!to || to === g) return g <= 9 ? `${g}. ročník` : `${g - 9}. ročník SŠ`;
  if (to <= 9) return `${g}.–${to}. ročník`;
  if (g >= 10) return `${g - 9}.–${to - 9}. ročník SŠ`;
  return `${g}. ročník ZŠ – ${to - 9}. ročník SŠ`;
}

/** Obsahuje kvíz daný ročník? g = 0 znamená „ročník neurčen“. */
export const quizHasGrade = (q, g) => (g === 0 ? !q.grade : Boolean(q.grade) && q.grade <= g && g <= (q.gradeTo || q.grade));

/** Seznam ročníků kvízu (u rozmezí všechny), [0] pro neurčený. */
export const quizGrades = (q) => (q.grade ? Array.from({ length: (q.gradeTo || q.grade) - q.grade + 1 }, (_, i) => q.grade + i) : [0]);

/**
 * Výběr předmětu (s nabídkou + vlastní text) a rozmezí ročníků. meta = { subject, grade, gradeTo } se mění na místě.
 * extraSubjects = předměty, které učitel už použil (doplní nabídku).
 */
/** Klíčová slova z textu (čárky, středníky, nové řádky), bez #, bez duplicit, max. 12 (stejně jako server). */
export function parseTags(text) {
  const seen = new Set();
  return String(text || '').split(/[,;\n]/).map((t) => t.replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 30))
    .filter((t) => { const k = t.toLocaleLowerCase('cs'); if (!t || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 12);
}

/**
 * Klíčová slova kvízu: textové pole (oddělené čárkou) a pod ním klikací návrhy z ostatních kvízů.
 * suggest = seznam [{ tag, n }] nebo slibem (načte se, až dorazí).
 */
export function tagsPicker(meta, onChange, suggest = []) {
  meta.tags = Array.isArray(meta.tags) ? meta.tags : [];
  const input = el('input', { value: meta.tags.join(', '), maxlength: 400, placeholder: 'např. zlomky, opakování, Vánoce',
    oninput: () => { meta.tags = parseTags(input.value); drawHints(); onChange?.(); } });
  const hints = el('div', { class: 'tag-hints' });
  let pool = [];
  const drawHints = () => {
    const have = new Set(meta.tags.map((t) => t.toLocaleLowerCase('cs')));
    const free = pool.filter((x) => !have.has(x.tag.toLocaleLowerCase('cs'))).slice(0, 14);
    hints.replaceChildren(...(free.length ? [el('span', { class: 'muted' }, 'Přidat:'), ...free.map((x) => el('button', { type: 'button', class: 'tag', title: `použito u ${x.n} kvízů`,
      onclick: () => { meta.tags = parseTags([...meta.tags, x.tag].join(',')); input.value = meta.tags.join(', '); drawHints(); onChange?.(); } }, `#${x.tag}`))] : []));
  };
  Promise.resolve(suggest).then((list) => { pool = Array.isArray(list) ? list : []; drawHints(); }).catch(() => {});
  return el('div', { class: 'meta-wide tags-picker' }, el('label', {}, 'Klíčová slova (oddělte čárkou)'), input, hints);
}

export function metaPicker(me, meta, onChange, extraSubjects = []) {
  const listId = `subjects-${Math.random().toString(36).slice(2)}`;
  const all = [...new Set([...me.subjects, ...extraSubjects.filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'cs'));
  const subject = el('input', { value: meta.subject || '', placeholder: 'např. Matematika', list: listId, maxlength: 60,
    oninput: (e) => { meta.subject = e.target.value; onChange?.(); } });
  const opts = (sel, empty) => [el('option', { value: '' }, empty),
    ...[...Array(me.gradeMax)].map((_, i) => el('option', { value: i + 1, selected: sel === i + 1 }, gradeLabel(i + 1)))];
  const to = el('select', { disabled: !meta.grade, onchange: (e) => {
    const v = e.target.value ? Number(e.target.value) : null;
    meta.gradeTo = v && v > meta.grade ? v : meta.grade;
    if (v && v < meta.grade) { meta.gradeTo = meta.grade; meta.grade = v; from.value = v; }
    to.value = meta.gradeTo > meta.grade ? meta.gradeTo : '';
    onChange?.();
  } }, opts(meta.gradeTo && meta.gradeTo !== meta.grade ? meta.gradeTo : null, '— jen jeden —'));
  const from = el('select', { onchange: (e) => {
    meta.grade = e.target.value ? Number(e.target.value) : null;
    if (!meta.grade) meta.gradeTo = null;
    else if (!meta.gradeTo || meta.gradeTo < meta.grade) meta.gradeTo = meta.grade;
    to.disabled = !meta.grade;
    to.value = meta.gradeTo > meta.grade ? meta.gradeTo : '';
    onChange?.();
  } }, opts(meta.grade, '— neurčen —'));
  return el('div', { class: 'row meta-picker', style: { alignItems: 'flex-end' } },
    el('div', { style: { flex: 2, minWidth: '12em' } }, el('label', {}, 'Předmět'), subject, el('datalist', { id: listId }, all.map((s) => el('option', { value: s })))),
    el('div', { style: { flex: 1, minWidth: '9em' } }, el('label', {}, 'Ročník od'), from),
    el('div', { style: { flex: 1, minWidth: '9em' } }, el('label', {}, 'do'), to));
}

/** Odpočet k další otázce v kvízu: prvek s textem, který se sám obnovuje každou čtvrtsekundu. */
export function nextCountdown(s, tr, cls = 'next-count', { onCount = null } = {}) {
  if (!s?.nextAt || !s.nextStep) return null;
  const node = document.createElement('span');
  node.className = cls;
  node.setAttribute('role', 'timer');
  node.dataset.countdown = '1';
  // Poslední 3 s před další otázkou: velké 3 – 2 – 1 přes celou obrazovku.
  let big = null, shown = 0;
  const hideBig = () => { big?.remove(); big = null; shown = 0; };
  const tick = () => {
    if (!node.isConnected && node.dataset.started) {
      // Velké číslo zmizí, jen když už odpočet nikde neběží (po překreslení ho převezme nový odpočet).
      if (!document.querySelector('[data-countdown]')) document.querySelector('.count-321')?.remove();
      return clearInterval(iv);
    }
    node.dataset.started = '1';
    const n = Math.max(0, Math.ceil((s.nextAt - clock.now()) / 1000));
    node.textContent = tr(`next.${s.nextStep}`, { n });
    if (s.nextStep !== 'question' || n < 1 || n > 3) return n < 1 && hideBig();
    if (n === shown) return;
    shown = n;
    // Když se ovládání během odpočtu překreslí (nový odpočet pro stejný čas), číslo se nezopakuje ani znovu nepípne.
    if (!big?.isConnected) big = document.querySelector('.count-321');
    if (!big) {
      big = document.createElement('div');
      big.className = 'count-321';
      big.setAttribute('aria-live', 'assertive');
      document.body.append(big);
    }
    const key = `${s.nextAt}|${n}`;
    if (big.dataset.key === key) return;
    big.dataset.key = key;
    onCount?.(n, (s.nextAt - clock.now()) / 1000);
    const num = document.createElement('b');
    num.textContent = String(n);
    big.replaceChildren(num);
  };
  const iv = setInterval(tick, 100);
  tick();
  return node;
}

/** Obrazovka nezhasne, dokud je stránka otevřená (projektor i telefon během hry). */
export function keepAwake() {
  if (!('wakeLock' in navigator)) return;
  let lock = null;
  const request = async () => {
    if (document.visibilityState !== 'visible' || lock) return;
    try {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } catch {}
  };
  document.addEventListener('visibilitychange', request);
  // Některé prohlížeče vyžadují nejdřív interakci uživatele.
  document.addEventListener('pointerdown', request, { once: true });
  request();
}
