// Sdílené pomocné funkce pro všechny stránky.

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
  const res = await fetch(`/api${path}`, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: opts.body && !(opts.body instanceof FormData) ? { 'content-type': 'application/json' } : {},
    body: opts.body instanceof FormData ? opts.body : opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Chyba ${res.status}`);
  return data;
}

let toastTimer;
export function toast(msg, isError = false) {
  document.querySelector('.toast')?.remove();
  const t = el('div', { class: `toast${isError ? ' error' : ''}` }, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 3500);
}

export const SHAPES = ['●', '▲', '■', '◆', '★', '⬢'];

export const TYPE_INFO = {
  choice: { label: 'Výběr odpovědi', ico: '🔘', desc: 'Jedna nebo více správných možností' },
  truefalse: { label: 'Pravda / nepravda', ico: '⚖️', desc: 'Rozhodni o tvrzení' },
  order: { label: 'Seřazení', ico: '🔢', desc: 'Seřaď položky do správného pořadí' },
  pin: { label: 'Špendlík na obrázku', ico: '📍', desc: 'Označ správné místo na obrázku' },
  reveal: { label: 'Odhalování obrázku', ico: '🧩', desc: 'Obrázek se postupně odkrývá – kdo pozná dřív' },
  text: { label: 'Napiš odpověď', ico: '⌨️', desc: 'Krátká textová odpověď' },
  wordcloud: { label: 'Myšlenková mapa', ico: '☁️', desc: 'Word cloud z odpovědí třídy' },
  open: { label: 'Otevřená otázka', ico: '💬', desc: 'Delší odpovědi na nástěnce, hlasování 👍, schvalování' },
  poll: { label: 'Anketa', ico: '📊', desc: 'Hlasování bez správné odpovědi' },
  slide: { label: 'Snímek', ico: '🖼️', desc: 'Prezentace – text, obrázek, video' },
};

/** Převede odkaz na YouTube na embed URL (jinak null). */
export function youtubeEmbed(url) {
  const m = String(url).match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  if (!m) return null;
  const t = String(url).match(/[?&]t=(\d+)/);
  return `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0${t ? `&start=${t[1]}` : ''}`;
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
    if (src) box.append(el('iframe', { src: src + (autoplay ? '&autoplay=1' : ''), allow: 'autoplay; encrypted-media; fullscreen', allowfullscreen: true }));
  } else if (media.kind === 'video') {
    box.append(el('video', { src: media.url, controls, autoplay, playsInline: true }));
  } else if (media.kind === 'audio') {
    box.append(el('audio', { src: media.url, controls, autoplay }));
  } else {
    box.append(el('img', { src: media.url, alt: '' }));
  }
  return box;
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
export function renderWordcloud(words, { onClick, seen } = {}) {
  const box = el('div', { class: 'wordcloud' });
  if (!words?.length) { box.append(el('span', { class: 'muted', style: { fontSize: '1.2em' } }, 'Zatím žádné odpovědi…')); return box; }
  const max = words[0].count;
  const colors = ['var(--o0)', 'var(--o1)', 'var(--o2)', 'var(--o3)', 'var(--o4)', 'var(--o5)', 'var(--brand)'];
  // Promícháme, aby největší slova nebyla jen vlevo nahoře.
  const shown = words.map((w, i) => ({ ...w, i })).sort((a, b) => ((a.i * 7919) % 13) - ((b.i * 7919) % 13));
  for (const w of shown) {
    const size = 1 + 3.2 * Math.sqrt(w.count / max);
    const isNew = !seen?.has(w.key ?? w.text);
    seen?.add(w.key ?? w.text);
    box.append(el('span', { class: `${isNew ? 'new' : ''}${onClick ? ' clickable' : ''}`, style: { fontSize: `${size}em`, color: colors[w.i % colors.length] },
      title: onClick ? `${w.count}× – kliknutím skrýt` : `${w.count}×`, onclick: onClick ? () => onClick(w) : null }, w.text));
  }
  return box;
}

export function fmtDate(ts) {
  return new Date(ts).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export async function loadMe() {
  return api('/me');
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
  return el('div', { class: 'row', style: { alignItems: 'flex-end' } },
    el('div', { style: { flex: 2, minWidth: '12em' } }, el('label', {}, 'Předmět'), subject, el('datalist', { id: listId }, all.map((s) => el('option', { value: s })))),
    el('div', { style: { flex: 1, minWidth: '9em' } }, el('label', {}, 'Ročník od'), from),
    el('div', { style: { flex: 1, minWidth: '9em' } }, el('label', {}, 'do'), to));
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
