// Odpověď žáka v čitelné podobě: při čekání „Tvoje odpověď“, po otázce porovnání se správným řešením.
import { el, shapeIcon } from './common.js';
import { t, optionText } from './i18n.js';
import { numberLine, angleView, fractionView, gridView, prettyExpr } from './mathui.js';
import { fmtNum } from './mathq.js';
import { gapOk, gapNorm } from './moreq.js';

/** Nejbližší uznaná odpověď a počet překlepů (bez ohledu na háčky a velikost písmen). */
export function spelling(ans, accepted) {
  const low = (s) => String(s).toLocaleLowerCase('cs').replace(/\s+/g, ' ').trim();
  const norm = (s) => low(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const dist = (a, b) => {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) row = row.reduce((r, _, j) => { r.push(j ? Math.min(row[j] + 1, r[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) : i); return r; }, []);
    return row[b.length];
  };
  if (!accepted?.length) return null;
  const list = accepted.map((x) => ({ best: x, dist: dist(norm(ans), norm(x)), fine: dist(low(ans), low(x)) })).sort((a, b) => a.fine - b.fine);
  return { ...list[0], exact: list[0].fine === 0 };
}

const has = (a) => a != null;
const side = (x) => (x ? [x.img ? el('img', { src: x.img, alt: x.text || '' }) : null, x.text ? el('span', {}, x.text) : null].filter(Boolean) : []);

/** Dvojice „Tvoje odpověď“ / „Správně“ pod sebou. */
function pair(mine, right, ok) {
  const line = (cls, label, node) => el('div', { class: `rv-line ${cls}` }, el('small', {}, label), el('div', { class: 'rv-val' }, node));
  return [mine != null ? line(right == null || ok == null ? 'mine' : ok ? 'ok' : 'bad', t('rv.mine'), mine) : null,
    right != null ? line('ok', t('rv.right'), right) : null];
}

/** Řádky po položkách: { n, main, mine, ok }. ok = null → bez značky (žák nestihl odpovědět nebo se ještě čeká). */
const rows = (list) => el('div', { class: 'rv-rows' }, list.map((r) => el('div', { class: `rv-row${r.ok == null ? '' : r.ok ? ' ok' : ' bad'}` },
  r.ok == null ? (r.n ? el('b', { class: 'rv-n' }, r.n) : null) : el('b', { class: 'rv-ico', 'aria-label': r.ok ? t('rv.ok') : t('rv.bad') }, r.ok ? '✓' : '✗'),
  el('div', {}, el('div', { class: 'rv-main' }, r.ok != null && r.n ? `${r.n} ` : null, r.main), r.ok === false ? el('small', {}, t('rv.you'), ' ', r.mine || '–') : null))));

/**
 * q = veřejná otázka na telefonu, ans = odpověď žáka (nebo null), sol = řešení ze serveru (null, dokud otázka běží).
 * Vrací kartu, nebo null, když není co ukázat.
 */
export function reviewCard(q, ans, sol, { texts = true } = {}) {
  const body = content(q, ans, sol, texts);
  const list = [body].flat().filter(Boolean);
  if (!list.length) return null;
  return el('div', { class: 'card review' }, !sol && !list.some((n) => n.classList?.contains('rv-line')) ? el('small', { class: 'rv-title' }, t('rv.mine')) : null, list);
}

function content(q, ans, sol, texts) {
  const mineOk = has(ans);
  switch (q.type) {
    case 'choice': case 'truefalse': case 'poll': case 'reveal': {
      if (!q.options?.length) break;
      const chip = (i) => el('span', { class: `rv-chip opt-${i}` }, shapeIcon(i), texts || sol || q.type === 'truefalse' ? el('span', {}, optionText(q, i)) : null);
      const mine = mineOk ? [].concat(ans).map(Number).sort((a, b) => a - b) : null;
      const right = sol?.correct ? q.options.map((_, i) => i).filter((i) => sol.correct[i]) : null;
      return pair(mine && el('span', { class: 'rv-chips' }, mine.map(chip)), right && el('span', { class: 'rv-chips' }, right.map(chip)), right && mine ? right.join() === mine.join() : null);
    }
    case 'order': {
      const text = (i) => q.items.find((x) => x.i === i)?.text || '–';
      if (!sol) return rows(ans.map((i, k) => ({ n: `${k + 1}.`, main: text(i) })));
      return rows(sol.items.map((x, k) => ({ n: `${k + 1}.`, main: x, mine: mineOk ? text(ans[k]) : null, ok: mineOk ? ans[k] === k : null })));
    }
    case 'match': {
      const right = (i) => el('span', { class: 'rv-side' }, side(q.right.find((x) => x.i === i)));
      return rows(q.left.map((l) => ({ main: el('span', { class: 'rv-pair' }, el('span', { class: 'rv-side' }, side(l)), ' – ', right(sol ? l.i : ans[l.i])),
        mine: mineOk && ans[l.i] >= 0 ? right(ans[l.i]) : null, ok: sol && mineOk ? ans[l.i] === l.i : null })));
    }
    case 'sort': {
      const group = (g) => q.sort.groups[g] || (g >= 0 ? `${g + 1}` : '–');
      // Při čekání stačí přehled po skupinách – vejde se na telefon i u mnoha položek.
      if (!sol) return rows(q.sort.groups.map((_, g) => ({ main: `${group(g)}: ${q.sort.items.filter((it) => ans[it.i] === g).map((it) => it.text).join(', ') || '–'}` })));
      return rows(q.sort.items.map((it) => ({ main: `${it.text} → ${group(sol.place[it.i])}`,
        mine: mineOk ? group(ans[it.i]) : null, ok: mineOk ? ans[it.i] === sol.place[it.i] : null })));
    }
    case 'label': {
      const text = (i) => q.label.labels.find((x) => x.i === i)?.text || '–';
      const pic = el('div', { class: 'mo-label-pic' }, el('img', { src: q.media?.url || '', alt: '' }),
        q.label.marks.map((m, k) => el('span', { class: 'mo-mark', style: { left: `${m.x}%`, top: `${m.y}%` } }, String(k + 1))));
      return [pic, rows(q.label.marks.map((_, k) => ({ n: `${k + 1}.`, main: sol ? sol.labels[k] : text(ans[k]),
        mine: mineOk ? text(ans[k]) : null, ok: sol && mineOk ? gapNorm(text(ans[k])) === gapNorm(sol.labels[k]) : null })))];
    }
    case 'cloze':
      return el('div', { class: 'rv-cloze' }, q.cloze.map((p) => {
        if (typeof p === 'string') return p;
        const mine = ans?.[p.g] || '';
        if (!sol) return el('b', { class: 'rv-gap' }, mine || '…');
        if (mine && gapOk({ answers: sol.gaps[p.g] }, mine)) return el('b', { class: 'rv-gap ok' }, mine);
        return [mine ? el('s', { class: 'rv-gap bad' }, mine) : null, ' ', el('b', { class: 'rv-gap ok' }, sol.gaps[p.g][0])];
      }));
    case 'pin': {
      const box = el('div', { class: 'pin-wrap' }, el('img', { src: q.media?.url, alt: '' }));
      if (sol?.pin) {
        const { x, y, r, aspect = 1 } = sol.pin;
        box.append(el('div', { class: 'pin-zone', style: { left: `${x - r}%`, top: `${y - r * aspect}%`, width: `${2 * r}%`, height: `${2 * r * aspect}%` } }));
      }
      if (mineOk) box.append(el('div', { class: 'pin-dot mine', style: { left: `${ans.x}%`, top: `${ans.y}%` } }));
      return [el('div', { class: 'center' }, box), sol ? el('small', { class: 'center' }, t(mineOk ? 'rv.pin' : 'rv.pinOnly')) : null];
    }
    case 'numline': {
      const v = has(sol?.value) ? sol.value : null;
      const ok = mineOk && v != null ? false : null;   // porovnání se ukazuje jen u chyby
      return [numberLine(q.line, { answers: mineOk ? [{ v: ans, correct: ok !== false }] : [], solution: v, solutionText: sol?.math }).node,
        ...pair(mineOk ? fmtNum(Number(ans)) : null, sol ? sol.math : null, ok)];
    }
    case 'angle':
      return [sol ? angleView({ answers: mineOk ? [{ v: ans, correct: false }] : [], solution: sol.value }).node : null, ...pair(mineOk ? `${ans}°` : null, sol ? sol.math : null, sol ? false : null)];
    case 'fraction':
      return pair(mineOk ? el('div', { class: 'rv-frac' }, fractionView(q.frac, { filled: ans }).node, el('b', {}, `${ans.length}/${q.frac.parts}`)) : null, sol ? sol.math : null, sol ? false : null);
    case 'grid':
      return [gridView(q.grid, { points: ans || [], solution: sol?.points || null }).node, sol ? el('small', { class: 'center' }, t('rv.right'), ': ', sol.math) : null];
    case 'expr':
      return pair(mineOk ? prettyExpr(ans) : null, sol ? prettyExpr(sol.math) : null, sol ? false : null);
    case 'number':
      return pair(mineOk ? `${ans}${q.unit && !String(ans).includes(q.unit) ? ` ${q.unit}` : ''}` : null, sol ? sol.math : null, sol ? false : null);
    case 'draw':
      return ans ? el('img', { class: 'rv-draw', src: ans, alt: '' }) : null;
    case 'wordcloud': case 'open': case 'slide':
      return null;
  }
  // Psaná odpověď, škála a ostatní: prostý text.
  if (mineOk && sol?.accepted?.length) {
    const sp = spelling(ans, sol.accepted);
    if (sp.dist <= 2 && sp.best.length > 3 && !/\d/.test(sp.best)) return [...pair(String(ans), sp.best, false), el('small', { class: 'center' }, t('rv.almost'))];
  }
  return pair(mineOk ? String(ans) : null, sol ? sol.accepted?.[0] || sol.math || null : null, sol ? false : null);
}
