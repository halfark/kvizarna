// Další typy otázek v prohlížeči: doplňování do textu, třídění, popisky na obrázek, škála, kreslení.
// Ovládání pro žáka (telefon, úkol, pokrok) a zobrazení na projektoru a v tisku.
import { el } from './common.js';
import { sortItems, seededShuffle } from './moreq.js';
import { dragItem } from './drag.js';

const TX = {
  cs: { send: 'Odeslat', choose: 'vyber', fill: 'Doplň chybějící slova.', fillPick: 'Ťukni na mezeru a vyber, co do ní patří.', gap: 'Mezera', sortHint: 'Přetáhni položky do skupin, nebo ťukni na položku a pak na skupinu.', sortPick: '👉 Teď ťukni na skupinu.', sortLeft: 'Zbývá zařadit: {n}',
    sortDone: 'Vše zařazeno – můžeš odeslat.', labelHint: 'Vyber značku na obrázku a pak správný název.', labelMissing: 'Přiřaď název ke každé značce.',
    starsHint: 'Ohodnoť hvězdičkami.', numHint: 'Vyber číslo.', sliderHint: 'Posuň jezdcem.', drawHint: 'Nakresli odpověď.', undo: '↶ Zpět', clear: 'Smazat vše',
    eraser: 'Guma', size: 'Tloušťka', tooBig: 'Kresba je moc velká – zkus ji zjednodušit.', empty: 'Nejdřív něco nakresli.', unplaced: 'Nezařazené', fillSome: 'Doplň aspoň jedno slovo.' },
  en: { send: 'Send', choose: 'choose', fill: 'Fill in the missing words.', fillPick: 'Tap a gap and pick what belongs there.', gap: 'Gap', sortHint: 'Drag the items into the groups, or tap an item and then a group.', sortPick: '👉 Now tap a group.', sortLeft: 'Still to sort: {n}',
    sortDone: 'All sorted – you can send.', labelHint: 'Pick a marker on the picture, then the right name.', labelMissing: 'Give every marker a name.',
    starsHint: 'Rate with stars.', numHint: 'Pick a number.', sliderHint: 'Move the slider.', drawHint: 'Draw your answer.', undo: '↶ Undo', clear: 'Clear all',
    eraser: 'Eraser', size: 'Line width', tooBig: 'The drawing is too big – try to simplify it.', empty: 'Draw something first.', unplaced: 'Not sorted', fillSome: 'Fill in at least one word.' },
};
const tx = () => TX[document.documentElement.lang === 'en' ? 'en' : 'cs'];
const fmt = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);

/** Ovládání odpovědi. send(answer); vrací pole uzlů. opts.toast(text) – hláška. */
export function moreAnswerUI(q, send, opts = {}) {
  const T = tx();
  const say = opts.toast || ((m) => alert(m));
  const wrap = el('div', { class: 'mo' });
  const lockAnd = (ans) => { wrap.inert = true; wrap.classList.add('mo-locked'); send(ans); };
  const sendBtn = (fn, disabled = false) => el('button', { class: 'btn big mo-send', type: 'button', disabled, onclick: fn }, T.send);

  switch (q.type) {
    case 'cloze': {
      // Mezera s nabídkou je tlačítko: ťuknutím se vybere a dole jsou velké možnosti. Po výběru se skočí na další prázdnou.
      const fields = [], opts = [], values = q.cloze.filter((p) => typeof p !== 'string').map(() => '');
      let active = null;
      const read = () => values.map((v) => v.trim());
      const text = el('div', { class: 'mo-cloze' }, q.cloze.map((part) => {
        if (typeof part === 'string') return part;
        const g = part.g;
        opts[g] = part.options;
        return (fields[g] = part.options
          ? el('button', { type: 'button', class: 'mo-gap pick', onclick: () => { active = g; draw(); } })
          : el('input', { class: 'mo-gap', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: 40, size: 6, onfocus: () => { active = null; draw(); },
            oninput: (e) => { values[g] = e.target.value; e.target.size = Math.max(4, Math.min(18, e.target.value.length + 1)); draw(); } }));
      }));
      const nextGap = (from) => { const n = opts.length; for (let k = 1; k <= n; k++) { const g = (from + k) % n; if (opts[g] && !values[g]) return g; } return from; };
      const choices = el('div', { class: 'mo-choices' });
      const btn = sendBtn(() => (read().some(Boolean) ? lockAnd(read()) : say(T.fillSome)), true);
      const draw = () => {
        fields.forEach((f, g) => {
          if (!opts[g]) return;
          f.textContent = values[g] || '…';
          f.classList.toggle('active', g === active);
          f.classList.toggle('filled', Boolean(values[g]));
          f.setAttribute('aria-label', `${T.gap} ${g + 1}: ${values[g] || T.choose}`);
        });
        choices.replaceChildren(...(active == null ? [] : opts[active].map((o) => el('button', { type: 'button', class: `mo-choice${values[active] === o ? ' on' : ''}`,
          onclick: () => { values[active] = o; active = nextGap(active); navigator.vibrate?.(15); draw(); } }, o))));
        btn.disabled = !read().some(Boolean);
      };
      if (opts.some(Boolean)) active = nextGap(opts.length - 1);
      if (opts.some((o) => !o)) wrap.classList.add('typing');
      draw();
      wrap.append(el('div', { class: 'mo-hint' }, opts.some(Boolean) ? T.fillPick : T.fill), text, ...(opts.some(Boolean) ? [choices] : []), btn);
      return [wrap];
    }
    case 'sort': {
      const place = new Map(q.sort.items.map((it) => [it.i, -1]));
      let picked = null;
      const pool = el('div', { class: 'mo-pool' });
      const status = el('div', { class: 'mo-hint' });
      const boxes = q.sort.groups.map((name, gi) => el('div', { class: `mo-group g${gi}`, role: 'button', tabindex: 0,
        onclick: (e) => { if (e.target.closest('.mo-item')) return; if (picked != null) { place.set(picked, gi); picked = null; draw(); navigator.vibrate?.(15); } } },
      el('div', { class: 'mo-group-name' }, name || `${gi + 1}`), el('div', { class: 'mo-group-items' })));
      const chip = (it) => {
        const b = el('button', { type: 'button', class: `mo-item${picked === it.i ? ' picked' : ''}`,
          onclick: () => { picked = picked === it.i ? null : it.i; draw(); } }, it.text);
        let sx = 0, sy = 0;
        const at = (x, y) => boxes.findIndex((box) => { const r = box.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
        dragItem(b, {
          start: (x, y) => { sx = x; sy = y; picked = null; },
          move: (x, y) => { b.style.transform = `translate(${x - sx}px, ${y - sy}px)`; const o = at(x, y); boxes.forEach((box, gi) => box.classList.toggle('drop', gi === o)); },
          end: (x, y, cancel) => {
            const o = at(x, y);
            boxes.forEach((box) => box.classList.remove('drop'));
            // Mimo skupiny = zpátky mezi nezařazené.
            if (!cancel) { place.set(it.i, o); navigator.vibrate?.(15); }
            draw();
          },
        });
        return b;
      };
      const draw = () => {
        pool.replaceChildren(...q.sort.items.filter((it) => place.get(it.i) === -1).map(chip));
        boxes.forEach((b, gi) => { b.classList.toggle('target', picked != null); b.lastChild.replaceChildren(...q.sort.items.filter((it) => place.get(it.i) === gi).map(chip)); });
        const left = [...place.values()].filter((v) => v === -1).length;
        pool.classList.toggle('hidden', !left);
        status.textContent = picked != null ? T.sortPick : left ? fmt(T.sortLeft, { n: left }) : T.sortDone;
        btn.disabled = left > 0;
      };
      const btn = sendBtn(() => lockAnd(Array.from({ length: q.sort.items.length }, (_, i) => place.get(i))));
      wrap.append(el('div', { class: 'mo-hint' }, T.sortHint), pool, el('div', { class: `mo-groups n${boxes.length}` }, boxes), status, btn);
      draw();
      return [wrap];
    }
    case 'label': {
      const n = q.label.marks.length;
      const chosen = Array(n).fill(-1);
      let active = 0;
      const img = el('img', { src: q.media?.url || '', alt: '' });
      const pic = el('div', { class: 'mo-label-pic' }, img);
      // I malý obrázek se zvětší, aby se k němu vešly popisky.
      img.addEventListener('load', () => pic.style.setProperty('--ar', img.naturalWidth / img.naturalHeight || 1));
      const marks = q.label.marks.map((m, i) => {
        const b = el('button', { type: 'button', class: 'mo-mark', style: { left: `${m.x}%`, top: `${m.y}%` }, onclick: () => { active = i; draw(); } }, String(i + 1));
        pic.append(b);
        return b;
      });
      const pool = el('div', { class: 'mo-pool' });
      const list = el('div', { class: 'mo-label-list' });
      const btn = sendBtn(() => {
        if (chosen.some((v) => v < 0)) return say(T.labelMissing);
        lockAnd(chosen);
      }, true);
      const draw = () => {
        btn.disabled = chosen.some((v) => v < 0);
        marks.forEach((b, i) => { b.classList.toggle('active', i === active); b.classList.toggle('done', chosen[i] >= 0); });
        // Vybraný název je rovnou u značky na obrázku (u okrajů se zarovná dovnitř).
        marks.forEach((b, i) => {
          b.querySelector('.mo-mark-tag')?.remove();
          const x = q.label.marks[i].x;
          if (chosen[i] >= 0) b.append(el('span', { class: `mo-mark-tag under${x < 25 ? ' l' : x > 75 ? ' r' : ''}${q.label.marks[i].y > 70 ? ' up' : ''}` }, q.label.labels.find((l) => l.i === chosen[i]).text));
        });
        const used = new Set(chosen.filter((v) => v >= 0));
        pool.replaceChildren(...q.label.labels.filter((l) => !used.has(l.i)).map((l) => el('button', { type: 'button', class: 'mo-item', onclick: () => {
          chosen[active] = l.i;
          const next = chosen.findIndex((v, k) => v < 0 && k !== active);
          if (next >= 0) active = next;
          navigator.vibrate?.(15);
          draw();
        } }, l.text)));
        list.replaceChildren(...q.label.marks.map((_, i) => el('div', { class: `mo-label-row${i === active ? ' active' : ''}`, onclick: () => { active = i; draw(); } },
          el('b', {}, `${i + 1}.`), el('span', {}, chosen[i] >= 0 ? q.label.labels.find((l) => l.i === chosen[i]).text : '…'),
          chosen[i] >= 0 ? el('button', { type: 'button', class: 'mo-x', 'aria-label': '✕', onclick: (e) => { e.stopPropagation(); chosen[i] = -1; active = i; draw(); } }, '✕') : null)));
      };
      draw();
      wrap.append(el('div', { class: 'mo-hint' }, T.labelHint), pic, pool, list, btn);
      return [wrap];
    }
    case 'scale': {
      const s = q.scale;
      const ends = (s.left || s.right) ? el('div', { class: 'mo-ends' }, el('span', {}, s.left), el('span', {}, s.right)) : null;
      if (s.kind === 'slider') {
        const out = el('div', { class: 'mo-slider-val' }, '50');
        const range = el('input', { type: 'range', min: 0, max: 100, value: 50, class: 'mo-range', oninput: (e) => { out.textContent = e.target.value; } });
        const btn = sendBtn(() => lockAnd(Number(range.value)), true);
        // Stačí se jezdce dotknout – i prostřední hodnota je platná odpověď.
        for (const ev of ['pointerdown', 'input', 'keydown']) range.addEventListener(ev, () => { btn.disabled = false; });
        wrap.append(el('div', { class: 'mo-hint' }, T.sliderHint), out, range, ends, btn);
        return [wrap];
      }
      const vals = Array.from({ length: s.max - s.min + 1 }, (_, i) => s.min + i);
      if (s.kind === 'stars') {
        const stars = vals.map((v) => el('button', { type: 'button', class: 'mo-star', 'aria-label': `${v}`, onclick: () => {
          stars.forEach((b, i) => b.classList.toggle('on', i < v));
          setTimeout(() => lockAnd(v), 250);
        } }, '★'));
        wrap.append(el('div', { class: 'mo-hint' }, T.starsHint), el('div', { class: 'mo-stars' }, stars), ends);
        return [wrap];
      }
      wrap.append(el('div', { class: 'mo-hint' }, T.numHint),
        el('div', { class: 'mo-numrow', style: `--n:${vals.length}` }, vals.map((v, i) => el('button', { type: 'button', class: 'mo-num', style: `--h:${Math.round((i / (vals.length - 1 || 1)) * 130)}`, onclick: (e) => { e.target.classList.add('on'); lockAnd(v); } }, String(v)))), ends);
      return [wrap];
    }
    case 'draw':
      return [drawUI(q, (data) => lockAnd(data), say)];
  }
  return [];
}

/* ---------- Kreslení ---------- */
const PENS = ['#1d2b4f', '#e03131', '#2f9e44', '#1c7ed6', '#f08c00', '#ae3ec9'];
function drawUI(q, done, say) {
  const T = tx();
  const W = 800, H = 600;
  const canvas = el('canvas', { width: W, height: H, class: 'mo-canvas' });
  const ctx = canvas.getContext('2d');
  const strokes = [];
  let color = PENS[0], size = 6, eraser = false, cur = null;
  let bg = null;
  // Tahy mají vlastní vrstvu: guma maže jen kresbu, ne mřížku nebo obrázek pod ní.
  const layer = document.createElement('canvas');
  layer.width = W; layer.height = H;
  const lx = layer.getContext('2d');
  const paintBg = () => {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    if (q.draw?.grid) {
      ctx.strokeStyle = '#d5dcf0'; ctx.lineWidth = 1;
      for (let x = 0; x <= W; x += 40) { ctx.beginPath(); ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, H); ctx.stroke(); }
      for (let y = 0; y <= H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y + .5); ctx.lineTo(W, y + .5); ctx.stroke(); }
    }
    if (bg) { const r = Math.min(W / bg.width, H / bg.height); ctx.drawImage(bg, (W - bg.width * r) / 2, (H - bg.height * r) / 2, bg.width * r, bg.height * r); }
  };
  const stroke = (s) => {
    lx.globalCompositeOperation = s.eraser ? 'destination-out' : 'source-over';
    lx.strokeStyle = s.color; lx.lineWidth = s.size; lx.lineCap = 'round'; lx.lineJoin = 'round';
    lx.beginPath();
    s.pts.forEach(([x, y], i) => (i ? lx.lineTo(x, y) : lx.moveTo(x, y)));
    if (s.pts.length === 1) lx.lineTo(s.pts[0][0] + .1, s.pts[0][1]);
    lx.stroke();
  };
  const compose = () => { paintBg(); ctx.drawImage(layer, 0, 0); };
  // Odeslat jde, až je na plátně aspoň jeden tah pera.
  // „Smazat vše“ je taky krok, takže ho jde vzít zpět.
  const live = () => strokes.slice(strokes.map((s) => Boolean(s.clear)).lastIndexOf(true) + 1);
  const syncSend = () => { if (send) send.disabled = !live().some((s) => !s.eraser); };
  let send = null;
  const redraw = () => { lx.clearRect(0, 0, W, H); live().forEach(stroke); compose(); syncSend(); };
  // Obrázek k otázce jako podklad (jen z vlastního serveru – cizí obrázek by kresbu nedovolil uložit).
  if (q.media?.kind === 'image' && q.media.url?.startsWith('/')) {
    const im = new Image();
    im.onload = () => { bg = im; redraw(); };
    im.src = q.media.url;
  }
  redraw();
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    cur = { color, size: eraser ? size * 4 : size, eraser, pts: [pos(e)] };
    strokes.push(cur);
    stroke(cur);
    compose();
    syncSend();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!cur) return;
    const p = pos(e), last = cur.pts.at(-1);
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.5) return;
    cur.pts.push(p);
    stroke({ ...cur, pts: [last, p] });
    compose();
  });
  const end = () => { cur = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  const pens = PENS.map((c) => el('button', { type: 'button', class: `mo-pen${c === color ? ' on' : ''}`, style: { background: c }, 'aria-label': c,
    onclick: () => { color = c; eraser = false; syncTools(); } }));
  const sizes = [3, 6, 14].map((s) => el('button', { type: 'button', class: `mo-size${s === size ? ' on' : ''}`, 'aria-label': `${T.size} ${s}`,
    onclick: () => { size = s; syncTools(); } }, el('i', { style: { width: `${s + 2}px`, height: `${s + 2}px` } })));
  const eraserBtn = el('button', { type: 'button', class: 'mo-tool', title: T.eraser, 'aria-label': T.eraser, onclick: () => { eraser = !eraser; syncTools(); } }, '🧽');
  const syncTools = () => {
    pens.forEach((b, i) => b.classList.toggle('on', !eraser && PENS[i] === color));
    sizes.forEach((b, i) => b.classList.toggle('on', [3, 6, 14][i] === size));
    eraserBtn.classList.toggle('on', eraser);
  };
  const tools = el('div', { class: 'mo-tools' }, pens);
  const step = (icon, name, fn) => el('button', { type: 'button', class: 'mo-tool', title: name, 'aria-label': name, onclick: fn }, icon);
  const row2 = el('div', { class: 'mo-tools' }, sizes, el('span', { class: 'mo-sep' }), eraserBtn,
    step('↶', T.undo, () => { strokes.pop(); redraw(); }), step('🗑️', T.clear, () => { if (live().length) { strokes.push({ clear: true }); redraw(); } }));
  send = el('button', { class: 'btn big mo-send', type: 'button', disabled: true, onclick: () => {
    if (!live().some((s) => !s.eraser)) return say(T.empty);
    let data = canvas.toDataURL('image/webp', 0.72);
    if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', 0.75);
    if (data.length > 440000) data = canvas.toDataURL('image/jpeg', 0.5);
    if (data.length > 440000) return say(T.tooBig);
    done(data);
  } }, T.send);
  return el('div', { class: 'mo-draw' }, el('div', { class: 'mo-hint' }, T.drawHint), canvas, tools, row2, send);
}

/* ---------- Projektor ---------- */
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : '–');

/** Zobrazení během otázky (q = celá otázka na projektoru). */
export function moreQuestionVisual(q) {
  switch (q.type) {
    case 'cloze':
      return el('div', { class: 'mo-host-cloze' }, q.cloze.parts.map((x) => (typeof x === 'string' ? x
        : el('span', { class: 'mo-blank' }, q.cloze.gaps[x.g].options ? q.cloze.gaps[x.g].options.slice().sort((a, b) => a.localeCompare(b, 'cs')).join(' / ') : ' '))));
    case 'sort': {
      const items = sortItems(q);
      return el('div', { class: 'mo-host-sort' },
        el('div', { class: 'mo-pool host' }, shuffleBy(items, q.id).map((it) => el('span', { class: 'mo-item' }, it.text))),
        el('div', { class: `mo-groups n${q.sort.groups.length}` }, q.sort.groups.map((g, gi) => el('div', { class: `mo-group g${gi}` }, el('div', { class: 'mo-group-name' }, g.name || `${gi + 1}`)))));
    }
    case 'label':
      return labelPic(q, null);
    case 'scale':
      return scalePreview(q.scale);
  }
  return null;
}
const shuffleBy = (arr, seed) => seededShuffle(arr, seed);

function labelPic(q, st) {
  const n = st?.answered ?? 0;
  const pic = el('div', { class: 'mo-label-pic host' }, el('img', { src: q.media?.url || '', alt: '' }));
  q.label.marks.forEach((m, i) => pic.append(el('div', { class: `mo-mark${st ? ' done' : ''}`, style: { left: `${m.x}%`, top: `${m.y}%` } }, String(i + 1),
    st ? el('span', { class: 'mo-mark-tag' }, m.text, el('small', {}, ` ${pct(st.markCorrect?.[i] ?? 0, n)}`)) : null)));
  if (st) return pic;
  const labels = [...q.label.marks.map((m) => m.text), ...q.label.extra];
  return el('div', { class: 'mo-label-host' }, pic, el('div', { class: 'mo-pool host' }, shuffleBy(labels, q.id).map((t) => el('span', { class: 'mo-item' }, t))));
}

function scalePreview(s) {
  if (s.kind === 'stars') return el('div', { class: 'mo-stars host' }, '★★★★★');
  if (s.kind === 'number') return el('div', { class: 'mo-scale-host' }, el('div', { class: 'mo-nums host' }, Array.from({ length: s.max - s.min + 1 }, (_, i) => el('span', { class: 'mo-num' }, String(s.min + i)))),
    (s.left || s.right) ? el('div', { class: 'mo-ends' }, el('span', {}, s.left), el('span', {}, s.right)) : null);
  return el('div', { class: 'mo-scale-host' }, el('div', { class: 'mo-ends' }, el('span', {}, s.left || s.min), el('span', {}, s.right || s.max)));
}

/** Výsledky na projektoru. */
export function moreResultVisual(q, st) {
  const n = st.answered ?? 0;
  switch (q.type) {
    case 'cloze':
      return el('div', { class: 'mo-host-cloze' }, q.cloze.parts.map((x) => (typeof x === 'string' ? x
        : el('span', { class: 'mo-blank ok' }, q.cloze.gaps[x.g].answers[0], el('small', {}, pct(st.gapCorrect?.[x.g] ?? 0, n))))));
    case 'sort': {
      const items = sortItems(q);
      return el('div', { class: `mo-groups host n${q.sort.groups.length}` }, q.sort.groups.map((g, gi) => el('div', { class: `mo-group g${gi}` },
        el('div', { class: 'mo-group-name' }, g.name || `${gi + 1}`),
        el('div', { class: 'mo-group-items' }, items.filter((it) => it.group === gi).map((it) => el('span', { class: 'mo-item' }, it.text, el('small', {}, pct(st.itemCorrect?.[it.i] ?? 0, n))))))));
    }
    case 'label':
      return labelPic(q, st);
    case 'scale': return scaleResult(q.scale, st);
  }
  return null;
}

export function scaleResult(s, st) {
  const counts = st.counts || [];
  const max = Math.max(1, ...counts);
  const label = (i) => (s.kind === 'slider' ? `${i * 10}–${i * 10 + 9 + (i === 9 ? 1 : 0)}` : s.kind === 'stars' ? '★'.repeat(i + 1) : String(s.min + i));
  const avg = st.avg == null ? '–' : (Math.round(st.avg * 10) / 10).toLocaleString('cs-CZ');
  return el('div', { class: 'mo-scale-res' },
    el('div', { class: 'mo-avg' }, el('b', {}, s.kind === 'stars' ? `★ ${avg}` : avg), el('small', {}, document.documentElement.lang === 'en' ? 'average' : 'průměr')),
    el('div', { class: `mo-hist${counts.length > 6 ? ' many' : ''}` }, counts.map((c, i) => el('div', { class: 'mo-bar' },
      el('span', { class: 'mo-bar-n' }, String(c)), el('i', { style: { height: `${(c / max) * 100}%` } }), el('span', { class: 'mo-bar-l' }, label(i))))),
    (s.left || s.right) ? el('div', { class: 'mo-ends' }, el('span', {}, s.left), el('span', {}, s.right)) : null);
}

/**
 * Galerie kreseb na projektoru. fetchMissing(ids) → Promise<{id: dataURL}>. Vrací uzel s .update(drawings).
 * Kresby se stahují jen jednou; kliknutím se kresba zvětší (šipky = další), jména jdou skrýt.
 */
export function drawGallery(fetchMissing, { names = false } = {}) {
  const cache = new Map();
  const box = el('div', { class: 'mo-gallery' });
  const grid = el('div', { class: 'mo-gallery-grid' });
  let list = [];
  let showNames = names;
  const nameBtn = el('button', { class: 'chip', onclick: () => { showNames = !showNames; nameBtn.classList.toggle('active', showNames); paint(); } }, '👤');
  nameBtn.title = 'Jména';
  const empty = el('div', { class: 'mo-gallery-empty' }, '🎨');
  box.append(el('div', { class: 'open-toolbar' }, el('span', { style: { flex: 1 } }), nameBtn), grid, empty);
  const tiles = new Map();
  const open = (idx) => {
    const d = list[idx];
    if (!d || !cache.get(d.id)) return;
    const dlg = el('div', { class: 'mo-lightbox', onclick: (e) => { if (e.target === dlg) close(); } },
      el('img', { src: cache.get(d.id), alt: '' }), showNames ? el('div', { class: 'mo-lb-name' }, d.nick) : null,
      el('button', { class: 'mo-lb-x', onclick: () => close() }, '✕'));
    const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') { close(); open((idx + 1) % list.length); } if (e.key === 'ArrowLeft') { close(); open((idx - 1 + list.length) % list.length); } e.stopPropagation(); };
    const close = () => { dlg.remove(); document.removeEventListener('keydown', key, true); };
    document.addEventListener('keydown', key, true);
    document.body.append(dlg);
  };
  const paint = () => {
    empty.classList.toggle('hidden', list.length > 0);
    // Kolik sloupců, aby se všechny kresby vešly bez posouvání (dlaždice 4 : 3).
    const W = grid.clientWidth || 1000, H = grid.clientHeight || 500, n = Math.max(1, list.length);
    let cols = 1;
    while (cols < 10 && Math.ceil(n / cols) * ((W / cols) * 0.75 + 10) > H) cols++;
    grid.style.setProperty('--cols', String(Math.max(2, cols)));
    const order = [...list].sort((a, b) => a.at - b.at);
    list = order;
    grid.replaceChildren(...order.map((d, i) => {
      let t = tiles.get(d.id);
      if (!t) { t = el('button', { class: 'mo-tile new' }, el('img', { alt: '' }), el('span', { class: 'mo-tile-name' })); tiles.set(d.id, t); }
      t.onclick = () => open(i);
      const src = cache.get(d.id);
      if (src && t.firstChild.getAttribute('src') !== src) t.firstChild.src = src;
      t.lastChild.textContent = showNames ? d.nick : '';
      return t;
    }));
  };
  new ResizeObserver(() => paint()).observe(grid);
  box.update = async (drawings) => {
    list = drawings || [];
    paint();
    const missing = list.filter((d) => !cache.has(d.id)).map((d) => d.id);
    if (!missing.length) return;
    missing.forEach((id) => cache.set(id, null));
    try {
      const got = await fetchMissing(missing);
      for (const [id, data] of Object.entries(got || {})) cache.set(id, data);
    } catch { missing.forEach((id) => cache.delete(id)); }
    paint();
  };
  return box;
}
