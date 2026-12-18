// Matematické typy otázek – společná logika pro server i prohlížeč (bez DOM):
//   number   – číselná odpověď s tolerancí a jednotkou („12,5 cm“, přijme i 25/2)
//   numline  – umísti číslo na číselnou osu
//   expr     – matematický výraz; uzná rovnocenné zápisy (2(x+1) = 2x+2), volitelně jen přesný tvar
//   grid     – geometrie na čtverečkové síti: vyznač body / osová souměrnost / nakresli obrazec s daným obsahem a obvodem
//   angle    – nastav úhel (s úhloměrem, nebo odhadem)
//   fraction – vybarvi zlomek obrázku (kruh, obdélník, pruh)

export const MATH_TYPES = ['number', 'numline', 'expr', 'grid', 'angle', 'fraction'];
export const isMath = (type) => MATH_TYPES.includes(type);

const str = (v, max = 100) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
const clamp = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
const EPS = 1e-9;

/** Číslo česky: desetinná čárka, max. 6 desetinných míst, mínus jako „−“. */
export function fmtNum(v) {
  if (!Number.isFinite(v)) return '?';
  const r = Math.round(v * 1e6) / 1e6;
  return String(r).replace('.', ',').replace('-', '−');
}
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
/** Zlomek v základním tvaru jako text („3/4“, „−5/2“, celé číslo bez jmenovatele). */
export function fmtFrac(n, d) {
  if (!d) return '?';
  const g = gcd(n, d) || 1;
  let a = n / g, b = d / g;
  if (b < 0) { a = -a; b = -b; }
  return b === 1 ? fmtNum(a) : `${a < 0 ? '−' : ''}${Math.abs(a)}/${b}`;
}

/* ---------- Výrazy: tokenizace, rozbor, výpočet ---------- */
const SUP = { '²': '2', '³': '3' };
function tokenize(src) {
  const s = String(src).replace(/[−–]/g, '-').replace(/[·×]/g, '*').replace(/[÷:]/g, '/').replace(/ /g, ' ');
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ') { i++; continue; }
    // Číslo: desetinná čárka i tečka, mezery mezi tisíci („1 200“)
    const m = /^\d{1,3}(?: \d{3})+(?![\d,.])|^\d+(?:[.,]\d+)?/.exec(s.slice(i));
    if (m) { out.push({ t: 'num', v: Number(m[0].replace(/ /g, '').replace(',', '.')), s: m[0].replace(/ /g, '') }); i += m[0].length; continue; }
    if (/^sqrt/i.test(s.slice(i))) { out.push({ t: 'fn', n: 'sqrt' }); i += 4; continue; }
    if (c === '√') { out.push({ t: 'fn', n: 'sqrt' }); i++; continue; }
    if (/^pi/i.test(s.slice(i)) || c === 'π') { out.push({ t: 'const', n: 'π' }); i += c === 'π' ? 1 : 2; continue; }
    if (/\p{L}/u.test(c)) { out.push({ t: 'var', n: c.toLowerCase() }); i++; continue; }
    if (SUP[c]) { out.push({ t: 'op', v: '^' }, { t: 'num', v: Number(SUP[c]), s: SUP[c] }); i++; continue; }
    if ('+-*/^()[]='.includes(c)) { out.push({ t: 'op', v: c === '[' ? '(' : c === ']' ? ')' : c }); i++; continue; }
    throw new Error(`Neznámý znak „${c}“`);
  }
  return out;
}

/** Rozbor výrazu na strom. Implicitní násobení: 2x, 2(x+1), (a+b)(a−b). Vyhodí chybu u nesmyslu. */
export function parseExpr(src) {
  const tk = tokenize(src);
  let p = 0;
  const peek = () => tk[p];
  const isOp = (v) => peek()?.t === 'op' && peek().v === v;
  const startsAtom = () => { const x = peek(); return x && (x.t === 'num' || x.t === 'var' || x.t === 'const' || x.t === 'fn' || (x.t === 'op' && x.v === '(')); };
  function expr() {
    let a = term();
    while (isOp('+') || isOp('-')) { const op = tk[p++].v; a = { t: 'bin', op, a, b: term() }; }
    return a;
  }
  function term() {
    let a = unary();
    for (;;) {
      if (isOp('*') || isOp('/')) { const op = tk[p++].v; a = { t: 'bin', op, a, b: unary() }; }
      else if (startsAtom()) a = { t: 'bin', op: '*', a, b: power(), implicit: true };
      else return a;
    }
  }
  function unary() {
    if (isOp('-')) { p++; return { t: 'neg', a: unary() }; }
    if (isOp('+')) { p++; return unary(); }
    return power();
  }
  function power() {
    const base = atom();
    if (isOp('^')) { p++; return { t: 'bin', op: '^', a: base, b: unary() }; }
    return base;
  }
  function atom() {
    const x = tk[p++];
    if (!x) throw new Error('Výraz nečekaně končí');
    if (x.t === 'num') return { t: 'num', v: x.v, s: x.s };
    if (x.t === 'var') return { t: 'var', n: x.n };
    if (x.t === 'const') return { t: 'const', n: x.n };
    if (x.t === 'fn') {
      if (isOp('(')) { p++; const a = expr(); if (!isOp(')')) throw new Error('Chybí závorka'); p++; return { t: 'fn', n: x.n, a }; }
      return { t: 'fn', n: x.n, a: power() };
    }
    if (x.t === 'op' && x.v === '(') {
      const a = expr();
      if (!isOp(')')) throw new Error('Chybí závorka');
      p++;
      return { t: 'paren', a };
    }
    throw new Error('Neočekávaný znak');
  }
  if (!tk.length) throw new Error('Prázdný výraz');
  const tree = expr();
  if (p < tk.length) throw new Error('Výraz má navíc znaky');
  return tree;
}

export function evalTree(n, env = {}) {
  switch (n.t) {
    case 'num': return n.v;
    case 'var': return env[n.n] ?? NaN;
    case 'const': return Math.PI;
    case 'paren': return evalTree(n.a, env);
    case 'neg': return -evalTree(n.a, env);
    case 'fn': return Math.sqrt(evalTree(n.a, env));
    case 'bin': {
      const a = evalTree(n.a, env), b = evalTree(n.b, env);
      return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : n.op === '/' ? a / b : Math.pow(a, b);
    }
  }
  return NaN;
}

const varsOf = (n, set = new Set()) => {
  if (!n) return set;
  if (n.t === 'var') set.add(n.n);
  for (const k of ['a', 'b']) if (n[k]) varsOf(n[k], set);
  return set;
};

/** Číslo z odpovědi žáka: „12,5“, „−3“, „3/4“, „1 200“, „2,5 cm“ (jednotku na konci ignorujeme). */
export function parseNumber(src, unit = '') {
  let s = str(src, 60).trim();
  if (unit) s = s.replace(new RegExp(`\\s*${unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '');
  // Jiná jednotka oddělená mezerou („12 cm²“) – počítá se jen číslo před ní.
  s = s.replace(/\s+[\p{L}°%µ]+[²³]?\.?$/u, '').replace(/°$/, '');
  try {
    const tree = parseExpr(s);
    if (varsOf(tree).size) return NaN;
    return evalTree(tree);
  } catch { return NaN; }
}

/** Jsou dva výrazy rovnocenné? Porovnáme hodnoty v několika náhodných bodech. */
export function sameValue(a, b) {
  const vars = [...new Set([...varsOf(a), ...varsOf(b)])];
  const samples = vars.length ? 8 : 1;
  let finite = 0;
  for (let k = 0; k < samples; k++) {
    const env = Object.fromEntries(vars.map((v, j) => [v, 0.37 + ((k * 7 + j * 3) % 11) * 0.61 - 2.9]));
    const x = evalTree(a, env), y = evalTree(b, env);
    if (!Number.isFinite(x) && !Number.isFinite(y)) continue;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (Math.abs(x - y) > 1e-7 * Math.max(1, Math.abs(x), Math.abs(y))) return false;
    finite++;
  }
  return finite > 0;
}

/** Zápis výrazu pro porovnání „přesně v tomto tvaru“ (mezery, čárka/tečka, druh znaménka nehrají roli). */
export const canonExpr = (s) => str(s, 200).toLowerCase().replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/[·×]/g, '*').replace(/[÷:]/g, '/')
  .replace(/,/g, '.').replace(/√/g, 'sqrt').replace(/π/g, 'pi').replace(/\[/g, '(').replace(/\]/g, ')').replace(/²/g, '^2').replace(/³/g, '^3');

function exprMatches(ans, accepted, strict) {
  const a = str(ans, 200);
  if (!a.trim()) return false;
  if (strict) return accepted.some((x) => canonExpr(x) === canonExpr(a));
  const sides = (s) => s.split('=');
  const as = sides(a);
  return accepted.some((acc) => {
    const bs = sides(acc);
    if (as.length !== bs.length || as.length > 2) return false;
    try {
      const A = as.map(parseExpr), B = bs.map(parseExpr);
      if (A.length === 1) return sameValue(A[0], B[0]);
      return (sameValue(A[0], B[0]) && sameValue(A[1], B[1])) || (sameValue(A[0], B[1]) && sameValue(A[1], B[0]));
    } catch { return false; }
  });
}

/* ---------- Geometrie na síti ---------- */
export const polyArea = (pts) => Math.abs(pts.reduce((s, [x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return s + x * y2 - x2 * y; }, 0)) / 2;
export const polyPerimeter = (pts) => pts.reduce((s, [x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return s + Math.hypot(x2 - x, y2 - y); }, 0);
export const mirrorPoint = ([x, y], axis) => (axis.dir === 'h' ? [x, 2 * axis.at - y] : [2 * axis.at - x, y]);
const key = ([x, y]) => `${x};${y}`;
export const fmtPoint = ([x, y]) => `[${fmtNum(x)}; ${fmtNum(y)}]`;
/** Body, které má žák vyznačit (u osové souměrnosti dopočítané z obrazce a osy). */
export function expectedPoints(g) {
  if (g.mode === 'mirror') return g.given.map((p) => mirrorPoint(p, g.axis));
  return g.points;
}
const gridRange = (g) => ({ x0: -g.ox, x1: g.cols - g.ox, y0: -g.oy, y1: g.rows - g.oy });

/* ---------- Normalizace (uložení z editoru, AI, MCP) ---------- */
const pts = (arr, g, max = 20) => (Array.isArray(arr) ? arr : []).slice(0, max)
  .map((p) => [Math.round(Number(p?.[0])), Math.round(Number(p?.[1]))])
  .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y))
  .map(([x, y]) => { const r = gridRange(g); return [Math.min(r.x1, Math.max(r.x0, x)), Math.min(r.y1, Math.max(r.y0, y))]; });

export function normalizeMath(q, out) {
  switch (out.type) {
    case 'number': {
      const n = q.num || {};
      const value = typeof n.value === 'string' ? parseNumber(n.value) : Number(n.value);
      out.num = { value: Number.isFinite(value) ? value : 0, tol: clamp(n.tol, 0, 1e9, 0), unit: str(n.unit, 20).trim() };
      break;
    }
    case 'numline': {
      const l = q.line || {};
      let min = clamp(l.min, -1e6, 1e6, 0), max = clamp(l.max, -1e6, 1e6, 10);
      if (max <= min) max = min + 1;
      const den = Math.round(clamp(l.den, 1, 20, 1));
      // Osa může mít nejvýš 200 dílků, jinak by na telefonu nešlo trefit.
      const span = Math.max(1, Math.min(200 / den, max - min));
      max = min + span;
      const valueText = str(l.valueText ?? l.value, 30).trim();
      const v = parseNumber(valueText);
      out.line = { min, max, den, value: Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min, valueText, tol: clamp(l.tol, 0, max - min, 0) };
      break;
    }
    case 'expr': {
      const e = q.expr || {};
      out.expr = { answers: (Array.isArray(e.answers) ? e.answers : []).map((a) => str(a, 100).trim()).filter(Boolean).slice(0, 10), strict: Boolean(e.strict) };
      break;
    }
    case 'grid': {
      const g = q.grid || {};
      const o = { cols: Math.round(clamp(g.cols, 4, 20, 10)), rows: Math.round(clamp(g.rows, 4, 16, 8)), axes: Boolean(g.axes),
        mode: ['points', 'mirror', 'polygon'].includes(g.mode) ? g.mode : 'polygon' };
      o.ox = o.axes ? Math.round(clamp(g.ox, 0, o.cols, Math.floor(o.cols / 2))) : 0;
      o.oy = o.axes ? Math.round(clamp(g.oy, 0, o.rows, Math.floor(o.rows / 2))) : 0;
      o.points = o.mode === 'points' ? pts(g.points, o) : [];
      o.given = o.mode === 'polygon' ? [] : pts(g.given, o);
      if (o.mode === 'mirror') {
        const r = gridRange(o);
        const dir = g.axis?.dir === 'h' ? 'h' : 'v';
        const at = clamp(g.axis?.at, dir === 'v' ? r.x0 : r.y0, dir === 'v' ? r.x1 : r.y1, dir === 'v' ? Math.round((r.x0 + r.x1) / 2) : Math.round((r.y0 + r.y1) / 2));
        o.axis = { dir, at: Math.round(at * 2) / 2 };
      }
      if (o.mode === 'polygon') {
        o.area = g.area === '' || g.area == null || !Number.isFinite(Number(g.area)) ? null : clamp(g.area, 0, 1e4, null);
        o.perimeter = g.perimeter === '' || g.perimeter == null || !Number.isFinite(Number(g.perimeter)) ? null : clamp(g.perimeter, 0, 1e4, null);
        if (o.area == null && o.perimeter == null) o.area = 6;
      }
      out.grid = o;
      break;
    }
    case 'angle': {
      const a = q.angle || {};
      out.angle = { value: Math.round(clamp(a.value, 1, 359, 90)), tol: clamp(a.tol, 0, 45, 5), protractor: a.protractor !== false };
      break;
    }
    case 'fraction': {
      const f = q.frac || {};
      const parts = Math.round(clamp(f.parts, 2, 24, 8));
      const den = Math.round(clamp(f.den, 1, 100, 4));
      out.frac = { shape: ['circle', 'rect', 'bar'].includes(f.shape) ? f.shape : 'circle', parts, den, num: Math.round(clamp(f.num, 0, den, 3)) };
      break;
    }
  }
  return out;
}

/** Co z otázky smí vidět žák (bez správné odpovědi). */
export function publicMath(q, p) {
  if (q.type === 'number') p.unit = q.num.unit;
  if (q.type === 'numline') p.line = { min: q.line.min, max: q.line.max, den: q.line.den };
  if (q.type === 'grid') {
    const g = q.grid;
    p.grid = { cols: g.cols, rows: g.rows, axes: g.axes, ox: g.ox, oy: g.oy, mode: g.mode, given: g.given, axis: g.axis || null };
  }
  if (q.type === 'angle') p.angle = { protractor: q.angle.protractor };
  if (q.type === 'fraction') p.frac = { shape: q.frac.shape, parts: q.frac.parts };
  return p;
}

/* ---------- Odpovědi ---------- */
export function sanitizeMath(q, ans) {
  switch (q.type) {
    case 'number': case 'expr':
      return str(ans, 100).trim() || null;
    case 'numline': {
      const v = Number(ans);
      if (!Number.isFinite(v)) return null;
      const { min, max, den } = q.line;
      return Math.round(Math.min(max, Math.max(min, v)) * den) / den;
    }
    case 'grid': {
      if (!Array.isArray(ans)) return null;
      const list = pts(ans, q.grid, 30);
      return list.length ? list : null;
    }
    case 'angle': {
      const v = Number(ans);
      return Number.isFinite(v) ? Math.round(((v % 360) + 360) % 360) : null;
    }
    case 'fraction': {
      if (!Array.isArray(ans)) return null;
      return [...new Set(ans.map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < q.frac.parts).sort((a, b) => a - b);
    }
  }
  return null;
}

export function evaluateMath(q, ans) {
  const res = (ok, fraction = ok ? 1 : 0) => ({ correct: ok, fraction });
  switch (q.type) {
    case 'number': {
      const v = parseNumber(ans, q.num.unit);
      return res(Number.isFinite(v) && Math.abs(v - q.num.value) <= q.num.tol + EPS);
    }
    case 'numline':
      return res(Number.isFinite(Number(ans)) && Math.abs(Number(ans) - q.line.value) <= q.line.tol + 1e-6);
    case 'expr':
      return res(exprMatches(ans, q.expr.answers, q.expr.strict));
    case 'angle': {
      const v = Number(ans);
      if (!Number.isFinite(v)) return res(false);
      const d = Math.abs(((v - q.angle.value) % 360 + 540) % 360 - 180);
      return res(d <= q.angle.tol + EPS);
    }
    case 'fraction': {
      const k = Array.isArray(ans) ? ans.length : 0;
      return res(k * q.frac.den === q.frac.num * q.frac.parts);
    }
    case 'grid': {
      const g = q.grid;
      const list = Array.isArray(ans) ? ans : [];
      if (g.mode === 'polygon') {
        const uniq = list.filter((p, i) => list.findIndex((o) => key(o) === key(p)) === i);
        if (uniq.length < 3) return res(false);
        const A = polyArea(uniq), P = polyPerimeter(uniq);
        const ok = A > EPS && (g.area == null || Math.abs(A - g.area) < 1e-6) && (g.perimeter == null || Math.abs(P - g.perimeter) < 0.01);
        return res(ok);
      }
      const want = new Set(expectedPoints(g).map(key));
      const got = new Set(list.map(key));
      const hits = [...got].filter((k) => want.has(k)).length;
      const extra = got.size - hits;
      const ok = hits === want.size && extra === 0;
      return res(ok, want.size ? Math.max(0, (hits - extra) / want.size) : 0);
    }
  }
  return null;
}

/* ---------- Texty: odpověď žáka a správné řešení (výsledky, pokrok, CSV, úkoly) ---------- */
export function mathAnswerText(q, ans) {
  if (ans == null) return '';
  if (!q[{ number: 'num', numline: 'line', expr: 'expr', grid: 'grid', angle: 'angle', fraction: 'frac' }[q.type]]) return typeof ans === 'object' ? JSON.stringify(ans) : String(ans);
  switch (q.type) {
    case 'number': case 'expr': return String(ans);
    case 'numline': return fmtNum(Number(ans));
    case 'angle': return `${ans}°`;
    case 'fraction': return `${Array.isArray(ans) ? ans.length : 0}/${q.frac.parts}`;
    case 'grid': {
      const list = Array.isArray(ans) ? ans : [];
      if (q.grid.mode === 'polygon') return `obrazec ${list.map(fmtPoint).join(' ')} (obsah ${fmtNum(polyArea(list))}, obvod ${fmtNum(Math.round(polyPerimeter(list) * 100) / 100)})`;
      return list.map(fmtPoint).join(', ');
    }
  }
  return '';
}

export function mathSolutionText(q) {
  switch (q.type) {
    case 'number': return `${fmtNum(q.num.value)}${q.num.unit ? ` ${q.num.unit}` : ''}${q.num.tol ? ` (± ${fmtNum(q.num.tol)})` : ''}`;
    case 'numline': return q.line.valueText || fmtNum(q.line.value);
    case 'expr': return q.expr.answers[0] || '';
    case 'angle': return `${q.angle.value}°${q.angle.tol ? ` (± ${fmtNum(q.angle.tol)}°)` : ''}`;
    case 'fraction': return fmtFrac(q.frac.num, q.frac.den);
    case 'grid': {
      const g = q.grid;
      if (g.mode === 'polygon') return ['obrazec', g.area != null ? `s obsahem ${fmtNum(g.area)}` : '', g.perimeter != null ? `${g.area != null ? 'a ' : ''}s obvodem ${fmtNum(g.perimeter)}` : ''].filter(Boolean).join(' ');
      return expectedPoints(g).map(fmtPoint).join(', ');
    }
  }
  return '';
}

/** Souhrn odpovědí třídy pro projektor. */
export function mathStats(q, answers) {
  const base = { answered: answers.length, fullyCorrect: answers.filter((a) => a.correct).length };
  if (q.type === 'number' || q.type === 'expr' || q.type === 'fraction') {
    const groups = new Map();
    for (const a of answers) {
      const text = q.type === 'fraction' ? mathAnswerText(q, a.answer) : String(a.answer);
      const k = q.type === 'number' ? fmtNum(parseNumber(a.answer, q.num.unit)) + '|' + text.trim().toLowerCase() : canonExpr(text);
      const g = groups.get(k) || { text, count: 0, correct: a.correct };
      g.count++;
      groups.set(k, g);
    }
    return { ...base, groups: [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 30) };
  }
  if (q.type === 'numline' || q.type === 'angle') return { ...base, values: answers.map((a) => ({ v: Number(a.answer), correct: a.correct })) };
  return base;
}
