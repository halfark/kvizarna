// Další typy otázek – společná logika pro server i prohlížeč (bez DOM):
//   cloze – doplňování do textu: [správně] = napsat, [správně|chyba|chyba] = vybrat z nabídky (např. i/y)
//   sort  – třídění položek do 2–4 skupin
//   label – popisky na obrázek: k očíslovaným značkám žák přiřadí názvy
//   scale – škála bez bodů: hvězdičky 1–5, čísla (např. 1–10) nebo posuvník 0–100
//   draw  – kreslení: žák nakreslí odpověď, projektor ukáže galerii (bez bodů)

export const MORE_TYPES = ['cloze', 'sort', 'label', 'scale', 'draw'];
export const MORE_SCORED = ['cloze', 'sort', 'label'];
export const isMore = (type) => MORE_TYPES.includes(type);

const str = (v, max = 100) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
const clamp = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

/** Stálé promíchání podle textu (žáci i projektor mají stejné pořadí). */
export function seededShuffle(arr, seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (a.length > 1 && a.every((x, i) => x === arr[i])) a.push(a.shift());
  return a;
}

/** Porovnání doplněného slova: bez ohledu na velikost písmen a mezery, ale s diakritikou (ý ≠ í). */
export const gapNorm = (s) => str(s, 100).toLocaleLowerCase('cs').replace(/\s+/g, ' ').trim();

/* ---------- Doplňování do textu ---------- */
/** Rozdělí text s mezerami v hranatých závorkách na části a mezery. */
export function parseCloze(text) {
  const parts = [], gaps = [];
  let last = 0;
  for (const m of String(text).matchAll(/\[([^\]\n]{1,120})\]/g)) {
    if (gaps.length >= 20) break;
    if (m.index > last) parts.push(text.slice(last, m.index));
    const inner = m[1];
    const gap = inner.includes('|')
      ? { options: [...new Set(inner.split('|').map((x) => x.trim()).filter(Boolean))].slice(0, 6) }
      : { answers: inner.split('/').map((x) => x.trim()).filter(Boolean).slice(0, 8) };
    if (gap.options) gap.answers = gap.options.slice(0, 1);
    if (!gap.answers.length) { parts.push(m[0]); last = m.index + m[0].length; continue; }
    parts.push({ g: gaps.length });
    gaps.push(gap);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return { parts, gaps };
}

/* ---------- Normalizace ---------- */
export function normalizeMore(q, out) {
  switch (out.type) {
    case 'cloze': {
      const text = str(q.cloze?.text ?? q.cloze, 2000);
      out.cloze = { text, ...parseCloze(text) };
      break;
    }
    case 'sort': {
      const groups = (Array.isArray(q.sort?.groups) ? q.sort.groups : []).slice(0, 4).map((g) => ({
        name: str(g?.name, 60).trim(),
        items: (Array.isArray(g?.items) ? g.items : []).map((x) => str(x, 60).trim()).filter(Boolean).slice(0, 10),
      }));
      while (groups.length < 2) groups.push({ name: '', items: [] });
      out.sort = { groups };
      break;
    }
    case 'label': {
      const marks = (Array.isArray(q.label?.marks) ? q.label.marks : []).slice(0, 12)
        .map((m) => ({ x: clamp(m?.x, 0, 100, 50), y: clamp(m?.y, 0, 100, 50), text: str(m?.text, 60).trim() }));
      const extra = (Array.isArray(q.label?.extra) ? q.label.extra : []).map((x) => str(x, 60).trim()).filter(Boolean).slice(0, 6);
      out.label = { marks, extra };
      break;
    }
    case 'scale': {
      const s = q.scale || {};
      const kind = ['stars', 'number', 'slider'].includes(s.kind) ? s.kind : 'stars';
      const o = { kind, left: str(s.left, 40).trim(), right: str(s.right, 40).trim() };
      if (kind === 'number') { o.min = Math.round(clamp(s.min, 0, 10, 1)); o.max = Math.round(clamp(s.max, o.min + 1, o.min + 10, 10)); }
      if (kind === 'stars') { o.min = 1; o.max = 5; }
      if (kind === 'slider') { o.min = 0; o.max = 100; }
      out.scale = o;
      out.points = 'none';
      break;
    }
    case 'draw':
      out.draw = { grid: Boolean(q.draw?.grid) };
      out.points = 'none';
      break;
  }
  return out;
}

/** Co smí vidět žák. */
export function publicMore(q, p) {
  switch (q.type) {
    case 'cloze':
      p.cloze = q.cloze.parts.map((x) => (typeof x === 'string' ? x
        : { g: x.g, options: q.cloze.gaps[x.g].options ? seededShuffle(q.cloze.gaps[x.g].options, `${q.id}:${x.g}`) : null }));
      break;
    case 'sort':
      p.sort = { groups: q.sort.groups.map((g) => g.name), items: seededShuffle(sortItems(q).map(({ i, text }) => ({ i, text })), q.id) };
      break;
    case 'label':
      p.label = { marks: q.label.marks.map(({ x, y }) => ({ x, y })), labels: seededShuffle(labelTexts(q).map((text, i) => ({ i, text })), q.id) };
      break;
    case 'scale': p.scale = q.scale; break;
    case 'draw': p.draw = q.draw; break;
  }
  return p;
}
/** Všechny položky třídění s indexem a správnou skupinou. */
export const sortItems = (q) => q.sort.groups.flatMap((g, gi) => g.items.map((text) => ({ text, group: gi }))).map((x, i) => ({ ...x, i }));
const labelTexts = (q) => [...q.label.marks.map((m) => m.text), ...q.label.extra];

/* ---------- Odpovědi ---------- */
export function sanitizeMore(q, ans) {
  switch (q.type) {
    case 'cloze': {
      if (!Array.isArray(ans)) return null;
      const a = q.cloze.gaps.map((_, i) => str(ans[i], 60).trim());
      return a.some(Boolean) ? a : null;
    }
    case 'sort': {
      if (!Array.isArray(ans)) return null;
      const n = sortItems(q).length, g = q.sort.groups.length;
      return Array.from({ length: n }, (_, i) => { const v = Number(ans[i]); return Number.isInteger(v) && v >= 0 && v < g ? v : -1; });
    }
    case 'label': {
      if (!Array.isArray(ans)) return null;
      const n = labelTexts(q).length;
      return q.label.marks.map((_, i) => { const v = Number(ans[i]); return Number.isInteger(v) && v >= 0 && v < n ? v : -1; });
    }
    case 'scale': {
      const v = Number(ans);
      if (!Number.isFinite(v)) return null;
      return Math.round(Math.min(q.scale.max, Math.max(q.scale.min, v)));
    }
    case 'draw':
      return typeof ans === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(ans) && ans.length <= 450000 ? ans : null;
  }
  return null;
}

export function evaluateMore(q, ans) {
  const frac = (hits, n) => ({ correct: n > 0 && hits === n, fraction: n ? hits / n : 0 });
  switch (q.type) {
    case 'cloze': {
      const a = Array.isArray(ans) ? ans : [];
      return frac(q.cloze.gaps.filter((g, i) => gapOk(g, a[i])).length, q.cloze.gaps.length);
    }
    case 'sort': {
      const a = Array.isArray(ans) ? ans : [];
      const items = sortItems(q);
      return frac(items.filter((it) => a[it.i] === it.group).length, items.length);
    }
    case 'label': {
      const a = Array.isArray(ans) ? ans : [];
      // Stejný text u dvou značek (např. dvakrát „žebro“) se počítá u obou.
      const texts = labelTexts(q);
      return frac(q.label.marks.filter((m, i) => a[i] >= 0 && gapNorm(texts[a[i]]) === gapNorm(m.text)).length, q.label.marks.length);
    }
    case 'scale': case 'draw':
      return null;
  }
  return null;
}
export const gapOk = (g, v) => g.answers.some((x) => gapNorm(x) === gapNorm(v));

/* ---------- Texty pro výsledky, CSV, úkoly a pokrok ---------- */
export function moreAnswerText(q, ans) {
  if (ans == null) return '';
  switch (q.type) {
    case 'cloze': return Array.isArray(ans) ? ans.map((x) => x || '…').join(' | ') : '';
    case 'sort': {
      if (!q.sort) return '';
      const items = sortItems(q);
      return q.sort.groups.map((g, gi) => `${g.name || `Skupina ${gi + 1}`}: ${items.filter((it) => ans[it.i] === gi).map((it) => it.text).join(', ') || '–'}`).join('; ');
    }
    case 'label': {
      if (!q.label) return '';
      const texts = labelTexts(q);
      return q.label.marks.map((_, i) => `${i + 1}. ${ans[i] >= 0 ? texts[ans[i]] : '?'}`).join(', ');
    }
    case 'scale': return String(ans);
    case 'draw': return '[kresba]';
  }
  return '';
}

export function moreSolutionText(q) {
  switch (q.type) {
    case 'cloze': return q.cloze.parts.map((x) => (typeof x === 'string' ? x : q.cloze.gaps[x.g].answers[0])).join('').replace(/\s+/g, ' ').trim();
    case 'sort': return q.sort.groups.map((g, gi) => `${g.name || `Skupina ${gi + 1}`}: ${g.items.join(', ')}`).join('; ');
    case 'label': return q.label.marks.map((m, i) => `${i + 1}. ${m.text}`).join(', ');
  }
  return '';
}

/** Souhrn odpovědí třídy pro projektor. */
export function moreStats(q, answers, players = []) {
  const base = { answered: answers.length };
  switch (q.type) {
    case 'cloze':
      return { ...base, fullyCorrect: answers.filter((a) => a.correct).length,
        gapCorrect: q.cloze.gaps.map((g, i) => answers.filter((a) => gapOk(g, a.answer?.[i])).length) };
    case 'sort':
      return { ...base, fullyCorrect: answers.filter((a) => a.correct).length,
        itemCorrect: sortItems(q).map((it) => answers.filter((a) => a.answer?.[it.i] === it.group).length) };
    case 'label': {
      const texts = labelTexts(q);
      return { ...base, fullyCorrect: answers.filter((a) => a.correct).length,
        markCorrect: q.label.marks.map((m, i) => answers.filter((a) => a.answer?.[i] >= 0 && gapNorm(texts[a.answer[i]]) === gapNorm(m.text)).length) };
    }
    case 'scale': {
      const vals = answers.map((a) => Number(a.answer)).filter(Number.isFinite);
      const avg = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
      const { min, max, kind } = q.scale;
      const buckets = kind === 'slider' ? 10 : max - min + 1;
      const counts = Array.from({ length: buckets }, () => 0);
      for (const v of vals) counts[kind === 'slider' ? Math.min(9, Math.floor(v / 10)) : v - min]++;
      return { ...base, avg, counts };
    }
    case 'draw':
      // Samotné obrázky jsou velké – projektor si je stáhne zvlášť (host:drawings) podle id.
      return { ...base, drawings: players.filter((p) => p.answers[q.id]).map((p) => ({ id: p.id, nick: p.nick, at: p.answers[q.id].at })) };
  }
  return base;
}
