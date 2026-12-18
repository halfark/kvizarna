import crypto from 'node:crypto';
import { MATH_TYPES, normalizeMath, publicMath } from '../public/js/mathq.js';
import { MORE_TYPES, MORE_SCORED, normalizeMore, publicMore } from '../public/js/moreq.js';

/*
 Jednotný formát otázky (ukládá se jako JSON v quizzes.questions):
 {
   id, type, text, time (s, 0 = bez limitu), points: 'standard'|'double'|'none', manualStart,
   media: { kind: 'image'|'video'|'audio'|'youtube', url, hidden? } | null,
             hidden – YouTube bez obrazu (jen zvuk), video se odhalí s výsledky
   options:  [{ text, correct }]          – choice, truefalse, poll, reveal
   multi:    bool                         – choice (více správných)
   items:    [text]                       – order (ve správném pořadí)
   pin:      { x, y, r }                  – pin (procenta obrázku)
   accepted: [text]                       – text, reveal (bez možností)
   body:     text                         – slide
   full:     bool                         – slide: obrázek přes celou plochu (snímek z PowerPointu)
   notes:    text                         – poznámky pro učitele (žáci je nevidí)
   source:   text                         – zdroj informací (na projektoru malým písmem)
   reveal:   { cols, rows }               – reveal (mřížka dlaždic)
 }
*/

export const TYPES = ['choice', 'truefalse', 'order', 'match', 'pin', 'reveal', 'wordcloud', 'open', 'poll', 'text', 'slide', ...MATH_TYPES, ...MORE_TYPES];
export const SCORED = new Set(['choice', 'truefalse', 'order', 'match', 'pin', 'reveal', 'text', ...MATH_TYPES, ...MORE_SCORED]);

const str = (v, max = 500) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
const num = (v, min, max, def) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

function media(m) {
  if (!m || typeof m !== 'object' || !m.url) return null;
  const kind = ['image', 'video', 'audio', 'youtube'].includes(m.kind) ? m.kind : 'image';
  const url = str(m.url, 1000);
  // Povolujeme jen vlastní uploady, obrázky dodávané s aplikací (/img/) nebo http(s) – žádné javascript: apod.
  if (!(/^\/(uploads|img)\/[\w./-]+$/.test(url) && !url.includes('..')) && !/^https?:\/\//i.test(url)) return null;
  // Uvedení autora u obrázků z fotobanky (Wikimedia Commons) – licence CC BY / BY-SA ho vyžadují.
  const c = m.credit;
  const credit = c && typeof c === 'object' && c.author ? {
    author: str(c.author, 120), license: str(c.license, 40), source: str(c.source, 40),
    link: /^https:\/\//.test(String(c.link || '')) ? str(c.link, 400) : '',
  } : null;
  const out = credit ? { kind, url, credit } : { kind, url };
  if (kind === 'youtube' && m.hidden) out.hidden = true;
  return out;
}

export function normalizeQuestion(q) {
  const type = TYPES.includes(q?.type) ? q.type : 'choice';
  const out = {
    id: str(q.id, 40) || crypto.randomUUID(),
    type,
    text: str(q.text, 500),
    time: num(q.time, 0, 600, type === 'slide' || type === 'open' ? 0 : 20),
    points: ['standard', 'double', 'none'].includes(q.points) ? q.points : SCORED.has(type) ? 'standard' : 'none',
    manualStart: Boolean(q.manualStart),
    media: media(q.media),
  };
  if (!SCORED.has(type)) out.points = 'none';
  const notes = str(q.notes, 3000).trim();
  if (notes) out.notes = notes;
  const source = str(q.source, 400).replace(/\s+/g, ' ').trim();
  if (source) out.source = source;

  switch (type) {
    case 'choice':
    case 'poll':
    case 'reveal': {
      let opts = Array.isArray(q.options) ? q.options : [];
      opts = opts.slice(0, 6).map((o) => ({ text: str(o?.text, 200), correct: type !== 'poll' && Boolean(o?.correct) }))
        .filter((o) => o.text.trim());
      out.options = opts;
      if (type === 'choice') {
        out.multi = Boolean(q.multi);
        if (!opts.some((o) => o.correct) && opts.length) opts[0].correct = true;
      }
      if (type === 'reveal') {
        out.reveal = { cols: num(q.reveal?.cols, 2, 12, 6), rows: num(q.reveal?.rows, 2, 12, 4) };
        out.accepted = Array.isArray(q.accepted) ? q.accepted.map((a) => str(a, 100)).filter(Boolean).slice(0, 20) : [];
      }
      break;
    }
    case 'truefalse': {
      const correctTrue = Array.isArray(q.options) ? Boolean(q.options[0]?.correct) : q.answer !== false;
      out.options = [{ text: 'Pravda', correct: correctTrue }, { text: 'Nepravda', correct: !correctTrue }];
      break;
    }
    case 'order':
      out.items = (Array.isArray(q.items) ? q.items : []).map((i) => str(i, 150)).filter(Boolean).slice(0, 8);
      break;
    case 'match': {
      // Spojování: dvojice { left, right }, každá strana má text a/nebo obrázek. Prázdné dvojice vypustíme.
      const side = (s) => ({ text: str(s?.text, 80).trim(), img: media(s?.img ? { kind: 'image', url: s.img } : null)?.url || '' });
      out.pairs = (Array.isArray(q.pairs) ? q.pairs : []).slice(0, 6)
        .map((p) => ({ left: side(p?.left), right: side(p?.right) }))
        .filter((p) => (p.left.text || p.left.img) && (p.right.text || p.right.img));
      break;
    }
    case 'pin':
      out.pin = { x: num(q.pin?.x, 0, 100, 50), y: num(q.pin?.y, 0, 100, 50), r: num(q.pin?.r, 1, 50, 8), aspect: num(q.pin?.aspect, 0.1, 10, 1) };
      break;
    case 'text':
      out.accepted = (Array.isArray(q.accepted) ? q.accepted : []).map((a) => str(a, 100)).filter(Boolean).slice(0, 20);
      break;
    case 'open':
      // display: 'visible' = ukazovat hned, 'approve' = učitel schvaluje, 'hidden' = sbírat skrytě
      out.display = ['visible', 'approve', 'hidden'].includes(q.display) ? q.display : 'visible';
      out.maxAnswers = num(q.maxAnswers, 1, 5, 3);
      out.allowVotes = q.allowVotes !== false;
      out.showNames = Boolean(q.showNames);
      break;
    case 'wordcloud':
      out.maxWords = num(q.maxWords, 1, 5, 1);
      // 'hidden' = sbírat skrytě a odkrýt později
      out.display = q.display === 'hidden' ? 'hidden' : 'visible';
      break;
    case 'slide':
      out.body = str(q.body, 3000);
      out.full = Boolean(q.full) && out.media?.kind === 'image';
      break;
    default:
      normalizeMath(q, out);
      normalizeMore(q, out);
  }
  return out;
}

export function normalizeQuestions(arr) {
  return (Array.isArray(arr) ? arr : []).slice(0, 200).map(normalizeQuestion);
}

/** Verze otázky bez správných odpovědí – posílá se studentům. */
export function publicQuestion(q) {
  const p = { id: q.id, type: q.type, text: q.text, time: q.time, media: q.media, points: q.points };
  if (q.options) p.options = q.options.map((o) => ({ text: o.text }));
  if (q.type === 'choice') p.multi = q.multi;
  if (q.type === 'reveal') { p.reveal = q.reveal; p.freeText = !q.options?.length; }
  if (q.type === 'order') p.items = shuffledItems(q);
  if (q.type === 'match') Object.assign(p, shuffledPairs(q));
  if (q.type === 'slide') Object.assign(p, { body: q.body, full: q.full });
  if (q.type === 'wordcloud') p.maxWords = q.maxWords;
  if (q.type === 'open') Object.assign(p, { maxAnswers: q.maxAnswers, allowVotes: q.allowVotes, showNames: q.showNames });
  publicMath(q, p);
  publicMore(q, p);
  return p;
}

/** Zamíchané položky pro řazení – vracíme i původní index, aby šlo odpověď vyhodnotit. */
function shuffledItems(q) {
  const idx = q.items.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  if (idx.length > 1 && idx.every((v, i) => v === i)) idx.push(idx.shift());
  return idx.map((i) => ({ i, text: q.items[i] }));
}

/**
 * Spojování: obě strany zamíchané nezávisle a tak, aby žádná správná dvojice nestála v jednom řádku vedle sebe
 * (i = původní index dvojice, podle něj se odpověď vyhodnotí).
 */
function shuffledPairs(q) {
  const mix = () => {
    const idx = q.pairs.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    return idx;
  };
  const left = mix();
  let right = mix();
  for (let t = 0; t < 100 && q.pairs.length > 1 && right.some((v, k) => v === left[k]); t++) right = mix();
  return { left: left.map((i) => ({ i, ...q.pairs[i].left })), right: right.map((i) => ({ i, ...q.pairs[i].right })) };
}

export const normText = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
