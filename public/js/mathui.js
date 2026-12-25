// Matematické otázky v prohlížeči: ovládání pro žáka (telefon, domácí úkol, pokrok) a obrázky pro projektor a tisk.
import { el } from './common.js';
import { parseExpr, fmtNum, fmtFrac, polyArea, expectedPoints } from './mathq.js';

const TX = {
  cs: { send: 'Odeslat', ph: 'Napiš číslo', exprPh: 'Napiš výraz', undo: '↶ Zpět', clear: 'Smazat', bad: 'Tohle nejde přečíst – zkontroluj zápis.',
    line: 'Ťukni nebo táhni na ose.', grid: { points: 'Ťukáním vyznač body v síti.', mirror: 'Vyznač vrcholy obrazu podle osy souměrnosti.', polygon: 'Ťukáním po sobě vyznač vrcholy obrazce.' },
    angle: 'Táhni modré rameno od nuly.', frac: 'Ťukáním vybarvi části.', needPts: 'Vyznač aspoň jeden bod.', needPoly: 'Obrazec potřebuje aspoň 3 vrcholy.', preview: 'Náhled' },
  en: { send: 'Send', ph: 'Type a number', exprPh: 'Type an expression', undo: '↶ Undo', clear: 'Clear', bad: 'This can’t be read – check what you wrote.',
    line: 'Tap or drag on the line.', grid: { points: 'Tap to mark points on the grid.', mirror: 'Mark the vertices of the mirror image.', polygon: 'Tap the vertices of the shape one after another.' },
    angle: 'Drag the blue arm from zero.', frac: 'Tap to colour the parts.', needPts: 'Mark at least one point.', needPoly: 'A shape needs at least 3 vertices.', preview: 'Preview' },
};
const tx = () => TX[document.documentElement.lang === 'en' ? 'en' : 'cs'];

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...kids) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) n.setAttribute(k, v);
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}
const OK = '#2f9e44', BAD = '#e03131', INK = '#1d2b4f', ACC = '#4263eb';

/* ---------- Hezký zápis výrazu (zlomky pod sebou, mocniny, odmocniny) ---------- */
export function prettyExpr(src) {
  const sides = String(src).split('=');
  const out = el('span', { class: 'mx' });
  sides.forEach((s, i) => {
    if (i) out.append(el('span', { class: 'mx-op' }, '='));
    try { out.append(node(parseExpr(s))); } catch { out.append(el('span', {}, s)); }
  });
  return out;
}
const strip = (n) => (n.t === 'paren' ? n.a : n);
function node(n) {
  switch (n.t) {
    case 'num': return el('span', {}, fmtNum(n.v));
    case 'var': return el('i', {}, n.n);
    case 'const': return el('span', {}, 'π');
    case 'paren': return el('span', {}, '(', node(n.a), ')');
    case 'neg': return el('span', {}, '−', node(n.a));
    case 'fn': return el('span', { class: 'mx-sqrt' }, '√', el('span', { class: 'mx-rad' }, node(strip(n.a))));
    case 'bin':
      if (n.op === '/') return el('span', { class: 'mx-frac' }, el('span', {}, node(strip(n.a))), el('span', {}, node(strip(n.b))));
      if (n.op === '^') return el('span', {}, node(n.a), el('sup', {}, node(strip(n.b))));
      if (n.op === '*' && n.implicit) return el('span', {}, node(n.a), node(n.b));
      return el('span', {}, node(n.a), el('span', { class: 'mx-op' }, { '*': '·', '+': '+', '-': '−' }[n.op]), node(n.b));
  }
  return el('span');
}

/* ---------- Pole s klávesami navíc (minus, zlomek, x, mocnina…) ---------- */
function keyInput({ placeholder, keys, unit, inputmode, preview }) {
  const input = el('input', { maxlength: 100, placeholder, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', inputmode, class: 'mq-input' });
  const insert = (k) => {
    const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? a;
    const ins = k === '()' ? '()' : k === '√' ? '√(' : k;
    input.value = input.value.slice(0, a) + ins + input.value.slice(b);
    const pos = a + (k === '()' ? 1 : ins.length);
    input.setSelectionRange(pos, pos);
    input.dispatchEvent(new Event('input'));
  };
  const prev = preview ? el('div', { class: 'mq-preview', 'aria-live': 'polite' }) : null;
  if (prev) input.addEventListener('input', () => prev.replaceChildren(input.value.trim() ? prettyExpr(input.value) : el('span', { class: 'muted' }, tx().preview)));
  input.dispatchEvent(new Event('input'));
  const row = el('div', { class: 'mq-keys' }, keys.map((k) => el('button', { type: 'button', class: 'mq-key', onpointerdown: (e) => e.preventDefault(), onclick: () => { insert(k); input.focus(); } }, k === '()' ? '( )' : k)));
  return { input, node: el('div', {}, el('div', { class: 'mq-field' }, input, unit ? el('span', { class: 'mq-unit' }, unit) : null), row, prev) };
}

/** Ovládání odpovědi pro matematickou otázku. send(answer) odešle; vrací pole uzlů. */
export function mathAnswerUI(q, send) {
  const T = tx();
  // Odeslat jde, až je co – enable(true) po prvním zásahu.
  const btn = el('button', { class: 'btn big mq-send', type: 'button', disabled: true }, T.send);
  const sendBtn = (onclick) => { btn.onclick = onclick; return btn; };
  const enable = (on) => { btn.disabled = !on; };
  const msg = el('div', { class: 'mq-msg', role: 'alert' });
  const lockAnd = (wrap, ans) => { wrap.inert = true; wrap.classList.add('mq-locked'); send(ans); };
  const wrap = el('div', { class: 'mq' });

  switch (q.type) {
    case 'number': case 'expr': {
      const isNum = q.type === 'number';
      const k = keyInput({ placeholder: isNum ? T.ph : T.exprPh, unit: isNum ? q.unit : '', inputmode: isNum ? 'decimal' : 'text', preview: !isNum,
        keys: isNum ? ['−', ',', '/'] : ['x', '+', '−', '·', '/', '^', '()', '√', '=', ','] });
      const go = () => {
        const v = k.input.value.trim();
        if (!v) return;
        try { if (!isNum) v.split('=').forEach(parseExpr); } catch { msg.textContent = T.bad; return; }
        lockAnd(wrap, v);
      };
      k.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      k.input.addEventListener('input', () => { msg.textContent = ''; enable(k.input.value.trim()); });
      wrap.classList.add('typing');
      setTimeout(() => k.input.focus(), 50);
      wrap.append(k.node, msg, sendBtn(go));
      return [wrap];
    }
    case 'numline': {
      const nl = numberLine(q.line, { interactive: true, onchange: () => enable(true) });
      const fine = nl.fine ? el('div', { class: 'mq-keys' }, [['◀', -1], ['▶', 1]].map(([s, d]) => el('button', { type: 'button', class: 'mq-key', 'aria-label': s, onclick: () => nl.step(d) }, s))) : null;
      wrap.append(el('div', { class: 'mq-hint' }, T.line), ...[nl.node, fine].filter(Boolean), sendBtn(() => nl.value != null && lockAnd(wrap, nl.value)));
      return [wrap];
    }
    case 'angle': {
      const a = angleView({ protractor: q.angle?.protractor, interactive: true, onchange: () => enable(true) });
      wrap.append(el('div', { class: 'mq-hint' }, T.angle), a.node, sendBtn(() => lockAnd(wrap, a.value)));
      return [wrap];
    }
    case 'fraction': {
      const f = fractionView(q.frac, { interactive: true, onchange: (n) => enable(n > 0) });
      wrap.append(el('div', { class: 'mq-hint' }, T.frac), f.node, sendBtn(() => lockAnd(wrap, [...f.value])));
      return [wrap];
    }
    case 'grid': {
      const g = gridView(q.grid, { interactive: true });
      const go = () => {
        const pts = g.value;
        if (q.grid.mode === 'polygon' && pts.length < 3) { msg.textContent = T.needPoly; return; }
        if (!pts.length) { msg.textContent = T.needPts; return; }
        lockAnd(wrap, pts);
      };
      g.onchange = () => { msg.textContent = ''; enable(g.value.length >= (q.grid.mode === 'polygon' ? 3 : 1)); };
      wrap.append(el('div', { class: 'mq-hint' }, T.grid[q.grid.mode]), g.node,
        el('div', { class: 'row mq-tools' }, el('button', { type: 'button', class: 'btn small secondary', onclick: g.undo }, T.undo), el('button', { type: 'button', class: 'btn small secondary', onclick: g.clear }, T.clear)),
        msg, sendBtn(go));
      return [wrap];
    }
  }
  return [];
}

/* ---------- Číselná osa ---------- */
/** opts: interactive, answers [{v, correct}], solution (číslo). Vrací { node, value }. */
export function numberLine(line, opts = {}) {
  // Pro prst je osa užší a vyšší, takže jsou na telefonu čísla i značka větší.
  const W = opts.interactive ? 400 : 640, P = opts.interactive ? 28 : 34, Y = opts.interactive ? 92 : 62, H = opts.interactive ? 146 : 104;
  const { min, max, den } = line;
  const span = max - min;
  const X = (v) => P + ((v - min) / span) * (W - 2 * P);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'mq-svg mq-line', role: 'img' });
  root.append(svg('line', { x1: P - 14, y1: Y, x2: W - P + 14, y2: Y, stroke: INK, 'stroke-width': 3, 'stroke-linecap': 'round' }),
    svg('path', { d: `M${W - P + 16} ${Y} l-10 -6 v12 z`, fill: INK }));
  const steps = Math.round(span * den);
  const minorEvery = steps > 80 ? Math.ceil(steps / 80) : 1;
  for (let i = 0; i <= steps; i += minorEvery) {
    const v = min + i / den;
    const whole = Math.abs(v - Math.round(v)) < 1e-9;
    root.append(svg('line', { x1: X(v), y1: Y - (whole ? 11 : 6), x2: X(v), y2: Y + (whole ? 11 : 6), stroke: INK, 'stroke-width': whole ? 2.5 : 1.5 }));
  }
  const labelEvery = Math.max(1, Math.ceil(span / (opts.interactive ? 8 : 12)));
  for (let v = Math.ceil(min); v <= max + 1e-9; v++) {
    if ((v - Math.ceil(min)) % labelEvery && v !== 0) continue;
    root.append(svg('text', { x: X(v), y: Y + 32, 'text-anchor': 'middle', 'font-size': 18, 'font-weight': 700, fill: INK }, fmtNum(v)));
  }
  for (const a of opts.answers || []) {
    if (!Number.isFinite(a.v)) continue;
    root.append(svg('circle', { cx: X(a.v), cy: Y - 22, r: 7, fill: a.correct ? OK : BAD, 'fill-opacity': 0.55, stroke: '#fff', 'stroke-width': 1.5 }));
  }
  if (opts.solution != null) {
    root.append(svg('path', { d: `M${X(opts.solution)} ${Y - 4} l-9 -16 h18 z`, fill: OK, stroke: '#fff', 'stroke-width': 2 }),
      svg('text', { x: X(opts.solution), y: 16, 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 800, fill: OK }, opts.solutionText || fmtNum(opts.solution)));
  }
  const res = { node: root, value: null };
  if (opts.interactive) {
    root.classList.add('mq-touch');
    const mark = svg('g', { class: 'mq-mark', visibility: 'hidden' },
      svg('line', { x1: 0, y1: Y - 40, x2: 0, y2: Y, stroke: ACC, 'stroke-width': 4 }),
      svg('circle', { cx: 0, cy: Y - 52, r: 20, fill: ACC, stroke: '#fff', 'stroke-width': 3 }));
    root.append(mark);
    const set = (e) => {
      const r = root.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * W;
      put(min + ((x - P) / (W - 2 * P)) * span);
    };
    // Posun o jeden dílek – u jemné osy se prstem netrefíš přesně.
    res.fine = steps > 24;
    res.step = (d) => put((res.value ?? min + span / 2) + d / den);
    const put = (v) => {
      v = Math.round(Math.min(max, Math.max(min, v)) * den) / den;
      res.value = v;
      mark.setAttribute('transform', `translate(${X(v)} 0)`);
      mark.setAttribute('visibility', 'visible');
      opts.onchange?.();
    };
    dragger(root, set);
  }
  return res;
}

/** Ťuknutí i tažení prstem / myší. */
function dragger(node, fn) {
  let down = false;
  node.addEventListener('pointerdown', (e) => { down = true; node.setPointerCapture?.(e.pointerId); fn(e); e.preventDefault(); });
  node.addEventListener('pointermove', (e) => { if (down) fn(e); });
  const up = () => { down = false; };
  node.addEventListener('pointerup', up);
  node.addEventListener('pointercancel', up);
}

/* ---------- Úhel ---------- */
const rad = (d) => (d * Math.PI) / 180;
/** opts: protractor, interactive, value (výchozí úhel), answers [{v, correct}], solution. */
export function angleView(opts = {}) {
  const S = 320, C = S / 2, R = 128;
  const root = svg('svg', { viewBox: `0 0 ${S} ${S}`, class: 'mq-svg mq-angle', role: 'img' });
  const pt = (d, r) => [C + r * Math.cos(rad(d)), C - r * Math.sin(rad(d))];
  if (opts.protractor) {
    root.append(svg('circle', { cx: C, cy: C, r: R + 14, fill: '#fff8db', stroke: '#e8c547', 'stroke-width': 2 }));
    for (let d = 0; d < 360; d += 5) {
      const big = d % 10 === 0;
      const [x1, y1] = pt(d, R + 14), [x2, y2] = pt(d, R + 14 - (d % 30 === 0 ? 14 : big ? 9 : 5));
      root.append(svg('line', { x1, y1, x2, y2, stroke: '#8a6d00', 'stroke-width': big ? 1.6 : 1 }));
      if (d % 30 === 0) { const [tx, ty] = pt(d, R - 12); root.append(svg('text', { x: tx, y: ty + 5, 'text-anchor': 'middle', 'font-size': 12, fill: '#8a6d00', 'font-weight': 700 }, d)); }
    }
  }
  const ray = (d, attrs) => { const [x, y] = pt(d, R); return svg('line', { x1: C, y1: C, x2: x, y2: y, 'stroke-linecap': 'round', ...attrs }); };
  root.append(ray(0, { stroke: INK, 'stroke-width': 5 }));
  for (const a of opts.answers || []) root.append(ray(a.v, { stroke: a.correct ? OK : BAD, 'stroke-width': 3, 'stroke-opacity': 0.45 }));
  const arc = svg('path', { fill: 'rgba(66,99,235,.18)', stroke: ACC, 'stroke-width': 2 });
  const arm = ray(opts.value ?? 0, { stroke: ACC, 'stroke-width': 5 });
  const knob = svg('circle', { r: 17, fill: ACC, stroke: '#fff', 'stroke-width': 3 });
  const res = { node: root, value: Math.round(opts.value ?? 0) };
  const draw = (d) => {
    const [x, y] = pt(d, R);
    arm.setAttribute('x2', x); arm.setAttribute('y2', y);
    knob.setAttribute('cx', x); knob.setAttribute('cy', y);
    const [ax, ay] = pt(d, 40);
    arc.setAttribute('d', `M${C} ${C} L${C + 40} ${C} A40 40 0 ${d > 180 ? 1 : 0} 0 ${ax} ${ay} Z`);
  };
  if (opts.solution != null) {
    const [ax, ay] = pt(opts.solution, 46);
    root.append(svg('path', { d: `M${C} ${C} L${C + 46} ${C} A46 46 0 ${opts.solution > 180 ? 1 : 0} 0 ${ax} ${ay} Z`, fill: 'rgba(47,158,68,.2)', stroke: OK, 'stroke-width': 2 }),
      ray(opts.solution, { stroke: OK, 'stroke-width': 6 }));
    const [lx, ly] = pt(opts.solution / 2, 70);
    root.append(svg('text', { x: lx, y: ly + 6, 'text-anchor': 'middle', 'font-size': 20, 'font-weight': 800, fill: OK }, `${opts.solution}°`));
  }
  if (opts.interactive) {
    root.classList.add('mq-touch');
    root.append(arc, arm, knob);
    draw(res.value);
    dragger(root, (e) => {
      const r = root.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * S - C, y = C - ((e.clientY - r.top) / r.height) * S;
      if (Math.hypot(x, y) < 12) return;
      const d = Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
      res.value = d;
      draw(d);
      opts.onchange?.();
    });
  }
  root.append(svg('circle', { cx: C, cy: C, r: 5, fill: INK }));
  return res;
}

/* ---------- Zlomek na obrázku ---------- */
function rectDims(parts) {
  let best = 1;
  for (let c = 1; c <= parts; c++) if (parts % c === 0 && c <= Math.ceil(Math.sqrt(parts * 1.6))) best = c;
  return best === 1 ? [parts, 1] : [Math.max(best, parts / best), Math.min(best, parts / best)];
}
/** frac: { shape, parts }; opts: interactive, filled (počet nebo množina indexů). */
export function fractionView(frac, opts = {}) {
  const { shape, parts } = frac;
  const value = new Set(typeof opts.filled === 'number' ? [...Array(opts.filled).keys()] : opts.filled || []);
  const res = { node: null, value };
  const cells = [];
  let root;
  if (shape === 'circle') {
    const S = 260, C = S / 2, R = 118;
    root = svg('svg', { viewBox: `0 0 ${S} ${S}`, class: 'mq-svg mq-frac', role: 'img' });
    for (let i = 0; i < parts; i++) {
      const a0 = rad(90 - (360 * i) / parts), a1 = rad(90 - (360 * (i + 1)) / parts);
      const d = `M${C} ${C} L${C + R * Math.cos(a0)} ${C - R * Math.sin(a0)} A${R} ${R} 0 ${parts === 1 ? 1 : 0} 1 ${C + R * Math.cos(a1)} ${C - R * Math.sin(a1)} Z`;
      cells.push(svg('path', { d }));
    }
  } else {
    const [cols, rows] = shape === 'bar' ? [parts, 1] : rectDims(parts);
    const cw = shape === 'bar' ? Math.min(60, 560 / parts) : 52, ch = shape === 'bar' ? 70 : 52;
    root = svg('svg', { viewBox: `-3 -3 ${cols * cw + 6} ${rows * ch + 6}`, class: 'mq-svg mq-frac', role: 'img' });
    for (let i = 0; i < parts; i++) cells.push(svg('rect', { x: (i % cols) * cw, y: Math.floor(i / cols) * ch, width: cw, height: ch }));
  }
  const paint = () => cells.forEach((c, i) => {
    c.setAttribute('fill', value.has(i) ? (opts.color || ACC) : '#fff');
    c.setAttribute('stroke', INK);
    c.setAttribute('stroke-width', 2.5);
    c.setAttribute('stroke-linejoin', 'round');
  });
  cells.forEach((c, i) => {
    root.append(c);
    if (opts.interactive) c.addEventListener('click', () => { value.has(i) ? value.delete(i) : value.add(i); paint(); navigator.vibrate?.(10); opts.onchange?.(value.size); });
  });
  if (opts.interactive) root.classList.add('mq-tap');
  paint();
  res.node = root;
  return res;
}

/* ---------- Čtverečková síť ---------- */
/** g: veřejná data sítě; opts: interactive, points (odpověď / řešení), solution (body řešení), polygon (obrys řešení). */
export function gridView(g, opts = {}) {
  const S = 40, P = g.axes ? 26 : 14;
  const W = g.cols * S + 2 * P, H = g.rows * S + 2 * P;
  const X = (x) => P + (x + g.ox) * S, Y = (y) => P + (g.rows - (y + g.oy)) * S;
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'mq-svg mq-grid', role: 'img' });
  const lines = svg('g', { stroke: '#c5cde8', 'stroke-width': 1 });
  for (let i = 0; i <= g.cols; i++) lines.append(svg('line', { x1: P + i * S, y1: P, x2: P + i * S, y2: H - P }));
  for (let j = 0; j <= g.rows; j++) lines.append(svg('line', { x1: P, y1: P + j * S, x2: W - P, y2: P + j * S }));
  root.append(svg('rect', { x: P, y: P, width: g.cols * S, height: g.rows * S, fill: '#fff' }), lines);
  if (g.axes) {
    root.append(svg('line', { x1: P, y1: Y(0), x2: W - P, y2: Y(0), stroke: INK, 'stroke-width': 2 }),
      svg('line', { x1: X(0), y1: P, x2: X(0), y2: H - P, stroke: INK, 'stroke-width': 2 }));
    for (let x = -g.ox; x <= g.cols - g.ox; x++) if (x) root.append(svg('text', { x: X(x), y: Math.min(H - 6, Y(0) + 15), 'text-anchor': 'middle', 'font-size': 11, fill: INK }, fmtNum(x)));
    for (let y = -g.oy; y <= g.rows - g.oy; y++) if (y) root.append(svg('text', { x: Math.max(10, X(0) - 7), y: Y(y) + 4, 'text-anchor': 'end', 'font-size': 11, fill: INK }, fmtNum(y)));
    root.append(svg('text', { x: X(0) - 6, y: Y(0) + 15, 'text-anchor': 'end', 'font-size': 11, fill: INK }, '0'));
  }
  const poly = (pts, attrs) => (pts.length >= 3 ? svg('polygon', { points: pts.map(([x, y]) => `${X(x)},${Y(y)}`).join(' '), ...attrs })
    : pts.length === 2 ? svg('line', { x1: X(pts[0][0]), y1: Y(pts[0][1]), x2: X(pts[1][0]), y2: Y(pts[1][1]), ...attrs }) : null);
  if (g.axis) {
    const a = g.axis;
    root.append(a.dir === 'v' ? svg('line', { x1: X(a.at), y1: P - 8, x2: X(a.at), y2: H - P + 8, stroke: BAD, 'stroke-width': 3, 'stroke-dasharray': '10 6' })
      : svg('line', { x1: P - 8, y1: Y(a.at), x2: W - P + 8, y2: Y(a.at), stroke: BAD, 'stroke-width': 3, 'stroke-dasharray': '10 6' }));
  }
  if (g.given?.length) {
    root.append(poly(g.given, { fill: 'rgba(66,99,235,.15)', stroke: ACC, 'stroke-width': 3, 'stroke-linejoin': 'round' }));
    for (const [x, y] of g.given) root.append(svg('circle', { cx: X(x), cy: Y(y), r: 5, fill: ACC }));
  }
  if (opts.solution?.length) {
    root.append(poly(opts.solution, { fill: 'rgba(47,158,68,.15)', stroke: OK, 'stroke-width': 3, 'stroke-dasharray': '7 5' }));
    for (const [x, y] of opts.solution) root.append(svg('circle', { cx: X(x), cy: Y(y), r: 8, fill: 'none', stroke: OK, 'stroke-width': 3 }));
  }
  const layer = svg('g');
  root.append(layer);
  const pts = (opts.points || []).map((p) => [...p]);
  const res = { node: root, get value() { return pts.map((p) => [...p]); }, onchange: null };
  const draw = () => {
    const kids = [];
    if (g.mode === 'polygon' && pts.length) kids.push(poly(pts, { fill: 'rgba(240,140,0,.22)', stroke: '#e8590c', 'stroke-width': 3, 'stroke-linejoin': 'round' }));
    pts.forEach(([x, y], i) => kids.push(svg('circle', { cx: X(x), cy: Y(y), r: 8, fill: '#e8590c', stroke: '#fff', 'stroke-width': 2.5 }),
      g.mode === 'polygon' && i === 0 && pts.length > 1 ? svg('circle', { cx: X(x), cy: Y(y), r: 13, fill: 'none', stroke: '#e8590c', 'stroke-width': 2 }) : null));
    layer.replaceChildren(...kids.filter(Boolean));
  };
  draw();
  if (opts.interactive) {
    root.classList.add('mq-tap');
    root.addEventListener('pointerdown', (e) => {
      const r = root.getBoundingClientRect();
      const sx = ((e.clientX - r.left) / r.width) * W, sy = ((e.clientY - r.top) / r.height) * H;
      const x = Math.round((sx - P) / S) - g.ox, y = g.rows - Math.round((sy - P) / S) - g.oy;
      if (x < -g.ox || x > g.cols - g.ox || y < -g.oy || y > g.rows - g.oy) return;
      const i = pts.findIndex(([a, b]) => a === x && b === y);
      if (i >= 0) pts.splice(i, 1);
      else if (pts.length < 30) pts.push([x, y]);
      navigator.vibrate?.(10);
      draw();
      res.onchange?.();
    });
    res.undo = () => { pts.pop(); draw(); res.onchange?.(); };
    res.clear = () => { pts.length = 0; draw(); res.onchange?.(); };
  }
  return res;
}

/* ---------- Projektor ---------- */
/** Obrázek k otázce během odpovídání (prázdná osa, síť se zadáním…), u čísla/výrazu jednotka. */
export function mathQuestionVisual(q) {
  switch (q.type) {
    case 'numline': return numberLine(q.line).node;
    case 'angle': return angleView({ protractor: q.angle.protractor, value: 0 }).node;
    case 'fraction': return fractionView(q.frac).node;
    case 'grid': return gridView({ ...q.grid, axis: q.grid.axis || null }).node;
  }
  return null;
}

/** Ukázkový obdélník (nebo čtverec) se zadaným obsahem / obvodem, který se vejde do sítě. */
function examplePolygon(g) {
  const fits = (w, h) => w >= 1 && h >= 1 && w <= g.cols - 2 && h <= g.rows - 2;
  let best = null;
  for (let w = 1; w <= g.cols; w++) for (let h = 1; h <= g.rows; h++) {
    if (!fits(w, h)) continue;
    if (g.area && w * h !== g.area) continue;
    if (g.perimeter && 2 * (w + h) !== g.perimeter) continue;
    if (!best || Math.abs(w - h) < Math.abs(best[0] - best[1])) best = [w, h];
  }
  if (!best) return [];
  const [w, h] = best, x0 = Math.floor((g.cols - w) / 2) - g.ox, y0 = Math.floor((g.rows - h) / 2) - g.oy;
  return [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]];
}

/** Výsledky na projektoru: q = celá otázka (s řešením), st = statistika ze serveru. */
export function mathResultVisual(q, st, solutionText) {
  switch (q.type) {
    case 'numline': return numberLine(q.line, { answers: st.values || [], solution: q.line.value, solutionText }).node;
    case 'angle': return angleView({ protractor: q.angle.protractor, answers: st.values || [], solution: q.angle.value }).node;
    case 'fraction': return fractionView(q.frac, { filled: Math.round((q.frac.num / q.frac.den) * q.frac.parts), color: OK }).node;
    case 'grid': {
      const g = q.grid;
      if (g.mode === 'polygon') return gridView(g, { solution: examplePolygon(g) }).node;   // jedno z možných řešení
      return gridView(g, { solution: expectedPoints(g) }).node;
    }
  }
  return null;
}

export { fmtFrac, polyArea };
