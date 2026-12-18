// Tisk kvízu jako písemky: verze pro žáky (prázdná místa) a pro učitele (s řešením).
import { el, api, loadTeacher } from './common.js';
import { MATH_TYPES, mathSolutionText, expectedPoints } from './mathq.js';
import { numberLine, angleView, fractionView, gridView, prettyExpr } from './mathui.js';
import { sortItems, seededShuffle } from './moreq.js';

await loadTeacher();
const params = new URLSearchParams(location.search);
const id = Number(params.get('id'));
const state = { key: params.get('key') === '1', images: true };
let quiz;
try { quiz = await api(`/quizzes/${id}`); } catch (e) {
  document.getElementById('sheet').replaceChildren(el('p', {}, e.message));
  throw e;
}
document.title = `${quiz.title} – tisk`;

// Stálé promíchání podle id otázky: verze pro žáky i řešení mají stejné pořadí.
function seeded(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}
function shuffle(arr, seed) {
  const a = [...arr], rnd = seeded(seed);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  // Ať seřazení nezačíná náhodou ve správném pořadí.
  if (a.length > 1 && a.every((x, i) => x === arr[i])) a.push(a.shift());
  return a;
}
const LETTERS = 'ABCDEFGH';
const PRINTABLE = new Set(['choice', 'truefalse', 'order', 'match', 'pin', 'reveal', 'text', 'open', ...MATH_TYPES, 'cloze', 'sort', 'label', 'draw']);
const SCORED = new Set(['choice', 'truefalse', 'order', 'match', 'pin', 'reveal', 'text', ...MATH_TYPES, 'cloze', 'sort', 'label']);

function media(q, pinKey) {
  const m = q.media;
  if (!m || q.type === 'label') return null;   // popisky mají obrázek se značkami přímo v zadání
  if (m.kind !== 'image') return el('div', { class: 'media-note' }, { youtube: '(K otázce patří video – v tisku není.)', video: '(K otázce patří video – v tisku není.)', audio: '(K otázce patří nahrávka – v tisku není.)' }[m.kind] || null);
  if (!state.images && q.type !== 'pin' && q.type !== 'reveal') return null;
  return el('div', { class: 'pq-img' }, el('img', { src: m.url, alt: '' }),
    pinKey && q.pin ? el('span', { class: 'pin-key', style: { left: `${q.pin.x}%`, top: `${q.pin.y}%`, width: `${q.pin.r * 2}%`, aspectRatio: '1' } }) : null);
}
const img = (url) => (url ? el('img', { src: url, alt: '' }) : null);
const side = (s) => [img(s.img), s.text ? ` ${s.text}` : ''];

function body(q) {
  const k = state.key;
  switch (q.type) {
    case 'choice':
    case 'reveal':
      if (q.type === 'reveal' && !q.options?.length) return k ? el('div', { class: 'ans' }, (q.accepted || []).join(' / ')) : el('div', { class: 'line' });
      return el('ul', { class: 'opts' }, q.options.map((o, i) => el('li', { class: k && o.correct ? 'ok' : '' }, `${LETTERS[i]}) ${o.text}`)));
    case 'truefalse':
      return el('ul', { class: 'opts' }, q.options.map((o) => el('li', { class: k && o.correct ? 'ok' : '' }, o.text)));
    case 'order': {
      const mixed = shuffle(q.items, q.id);
      return el('div', {}, mixed.map((it) => el('div', {}, el('span', { class: 'blank' }, k ? String(q.items.indexOf(it) + 1) : ''), it)));
    }
    case 'match': {
      const right = shuffle(q.pairs.map((p, i) => ({ ...p.right, i })), q.id);
      return el('div', { class: 'match' },
        el('div', {}, q.pairs.map((p, i) => el('div', {}, el('b', {}, `${i + 1}. `), ...side(p.left),
          ' ', el('span', { class: 'blank' }, k ? LETTERS[right.findIndex((r) => r.i === i)] : '')))),
        el('div', {}, right.map((r, j) => el('div', {}, el('b', {}, `${LETTERS[j]}) `), ...side(r)))));
    }
    case 'text':
      return k ? el('div', { class: 'ans' }, (q.accepted || []).join(' / ')) : el('div', { class: 'line' });
    case 'open':
      return el('div', {}, Array.from({ length: 3 }, () => el('div', { class: 'line' })));
    case 'number':
      return k ? el('div', { class: 'ans' }, mathSolutionText(q)) : el('div', { class: 'pq-num' }, el('span', { class: 'line' }), q.num.unit ? ` ${q.num.unit}` : '');
    case 'expr':
      return k ? el('div', { class: 'ans' }, prettyExpr(q.expr.answers[0] || '')) : el('div', {}, el('div', { class: 'line' }), el('div', { class: 'line' }));
    case 'numline':
      return el('div', { class: 'pq-math' }, numberLine(q.line, k ? { solution: q.line.value, solutionText: q.line.valueText } : {}).node);
    case 'fraction':
      return el('div', { class: 'pq-math small' }, fractionView(q.frac, k ? { filled: Math.round((q.frac.num / q.frac.den) * q.frac.parts) } : {}).node);
    case 'angle':
      return el('div', { class: 'pq-math small' }, k ? angleView({ protractor: false, solution: q.angle.value }).node : el('div', { class: 'line' }));
    case 'cloze':
      return el('div', { class: 'pq-cloze' }, q.cloze.parts.map((x) => {
        if (typeof x === 'string') return x;
        const g = q.cloze.gaps[x.g];
        if (k) return el('span', { class: 'ans' }, g.answers[0]);
        return g.options ? el('span', { class: 'pq-opts' }, `(${seededShuffle(g.options, `${q.id}:${x.g}`).join(' / ')})`) : el('span', { class: 'blank wide' });
      }));
    case 'sort': {
      const items = sortItems(q);
      return el('div', {}, k ? null : el('div', { class: 'pq-items' }, seededShuffle(items, q.id).map((it) => el('span', {}, it.text))),
        el('table', { class: 'pq-sort' }, el('tr', {}, q.sort.groups.map((g) => el('th', {}, g.name))),
          el('tr', {}, q.sort.groups.map((g, gi) => el('td', {}, k ? items.filter((it) => it.group === gi).map((it) => el('div', { class: 'ans' }, it.text)) : null)))));
    }
    case 'label': {
      const pic = el('div', { class: 'pq-img pq-label' }, el('img', { src: q.media?.url || '', alt: '' }),
        q.label.marks.map((m, i) => el('span', { class: 'pq-mark', style: { left: `${m.x}%`, top: `${m.y}%` } }, String(i + 1))));
      const names = seededShuffle([...q.label.marks.map((m) => m.text), ...q.label.extra], q.id);
      return el('div', {}, pic, k ? el('div', { class: 'ans' }, q.label.marks.map((m, i) => `${i + 1}. ${m.text}`).join(', '))
        : el('div', {}, el('div', { class: 'pq-items' }, names.map((t) => el('span', {}, t))), q.label.marks.map((_, i) => el('div', {}, `${i + 1}. `, el('span', { class: 'blank wide' })))));
    }
    case 'draw':
      return el('div', { class: 'pq-drawbox' });
    case 'grid': {
      const g = q.grid;
      return el('div', { class: 'pq-math' }, gridView(g, { solution: k && g.mode !== 'polygon' ? expectedPoints(g) : null }).node,
        k && g.mode === 'polygon' ? el('div', { class: 'ans' }, mathSolutionText(q)) : null);
    }
    default: return null;
  }
}
const hint = (q) => ({
  choice: q.multi ? 'Zaškrtni všechny správné odpovědi.' : 'Zaškrtni jednu správnou odpověď.',
  truefalse: 'Zaškrtni, zda je tvrzení pravdivé.',
  order: 'Očísluj položky ve správném pořadí (1 = první).',
  match: 'Ke každému číslu napiš písmeno jeho dvojice.',
  pin: 'Označ křížkem správné místo na obrázku.',
  reveal: q.options?.length ? 'Co je na obrázku? Zaškrtni.' : 'Co je na obrázku? Napiš.',
  text: 'Napiš odpověď.',
  open: 'Odpověz celými větami.',
  cloze: 'Doplň chybějící slova (u závorky zakroužkuj správnou možnost).',
  sort: 'Roztřiď položky do správných skupin.',
  label: 'Ke každému číslu napiš správný název.',
  draw: 'Nakresli odpověď do rámečku.',
  number: 'Vypočítej a zapiš výsledek.',
  expr: 'Zapiš výraz nebo rovnici.',
  numline: 'Vyznač číslo na číselné ose.',
  fraction: 'Vybarvi správnou část obrázku.',
  angle: q.angle?.protractor === false ? 'Odhadni a narýsuj úhel.' : 'Narýsuj úhel pomocí úhloměru.',
  grid: { polygon: 'Narýsuj obrazec do sítě.', points: 'Vyznač body v síti.', mirror: 'Narýsuj obraz obrazce v osové souměrnosti.' }[q.grid?.mode],
}[q.type]);

function render() {
  const qs = quiz.questions.filter((q) => PRINTABLE.has(q.type));
  const pts = (q) => (!SCORED.has(q.type) || q.points === 'none' ? 0 : q.points === 'double' ? 2 : 1);
  const total = qs.reduce((s, q) => s + pts(q), 0);
  document.getElementById('sheet').replaceChildren(...[
    el('h1', {}, quiz.title, state.key ? el('span', { class: 'key-tag' }, 'ŘEŠENÍ') : null),
    state.key ? null : el('div', { class: 'fields' }, el('span', {}, 'Jméno:'), el('span', {}, 'Třída:'), el('span', {}, 'Datum:')),
    ...qs.map((q, i) => el('section', { class: 'pq' },
      el('div', { class: 'pq-head' }, el('span', { class: 'pq-n' }, `${i + 1}.`), el('span', { class: 'pq-text' }, q.text || ''),
        pts(q) ? el('span', { class: 'pq-pts' }, `${pts(q)} b.`) : null),
      el('div', { class: 'pq-hint' }, hint(q)),
      el('div', { class: 'pq-body' }, media(q, state.key), body(q)))),
    total ? el('div', { class: 'total' }, state.key ? `Celkem ${total} b.` : `Body: ______ / ${total}`) : null,
    qs.length ? null : el('p', {}, 'V kvízu nejsou otázky, které jde vytisknout (snímky, ankety a myšlenkové mapy se netisknou).')].filter(Boolean));
}

const toggle = (label, prop, title) => el('label', { title }, el('input', { type: 'checkbox', checked: state[prop], onchange: (e) => { state[prop] = e.target.checked; render(); } }), label);
document.getElementById('bar').replaceChildren(
  el('b', {}, '🖨️ Tisk kvízu'),
  toggle('S řešením (pro učitele)', 'key', 'Správné odpovědi zvýrazněné'),
  toggle('Obrázky', 'images', 'Obrázky u otázek (u špendlíku a odhalování zůstanou vždy)'),
  el('button', { class: 'btn', onclick: () => window.print() }, '🖨️ Tisknout / uložit PDF'),
  el('span', { class: 'muted', style: { fontSize: '.85em' } }, 'Snímky, ankety a myšlenkové mapy se netisknou.'));
render();
