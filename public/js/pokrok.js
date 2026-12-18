// Můj pokrok: výsledky her žáka přihlášeného školním účtem, graf úspěšnosti a evidence chyb s procvičováním.
import { mathAnswerUI } from './mathui.js';
import { isMath } from './mathq.js';
import { moreAnswerUI } from './moreui.js';
import { isMore } from './moreq.js';
// S parametrem ?zak=ID stejný přehled vidí učitel (jen ke čtení, jen hry, které vedl; správce vše).
import { $, el, api, toast, fmtDate, plural, darkToggle, renderMedia } from './common.js';

const main = $('#main');
const studentId = new URLSearchParams(location.search).get('zak');
const MODE = { quiz: '🏆 Kvíz', present: '📽 Prezentace', snow: '❄️ Koulovaná', homework: '🏠 Úkol' };
const pct = (v) => (v == null ? '—' : `${Math.round(v * 100)} %`);
let data = null;
let view = { tab: 'open', quiz: '' };

$('#darkSlot').replaceChildren(darkToggle());

async function load() {
  try {
    data = await api(studentId ? `/students/${studentId}/progress` : '/progress');
  } catch (e) {
    if (/Nepřihlášen/.test(e.message)) return loginScreen();
    main.replaceChildren(el('div', { class: 'card center' }, el('h3', {}, e.message), el('a', { class: 'btn secondary', href: '/' }, 'Zpět')));
    return;
  }
  $('#who').textContent = data.user.name || '';
  $('#btnLogout').classList.toggle('hidden', !data.own);
  if (!data.own || data.user.role !== 'student') $('#logo').href = '/teacher.html';
  draw();
}

function loginScreen() {
  main.replaceChildren(el('div', { class: 'card center progress-login' },
    el('div', { style: { fontSize: '3em' } }, '📈'),
    el('h2', {}, 'Můj pokrok'),
    el('p', {}, 'Přihlas se školním účtem Microsoft. Pak se ti výsledky her ukládají, uvidíš, jak se zlepšuješ, a chyby si můžeš procvičit.'),
    el('a', { class: 'btn big', href: `/auth/login?return=${encodeURIComponent('/pokrok')}` }, '🔒 Přihlásit se školním účtem'),
    el('p', { class: 'muted', style: { marginTop: '1em', fontSize: '.9em' } }, 'Tip: když se před hrou přihlásíš, ukládá se ti i hra, kde to učitel nevyžaduje.')));
}

function draw() {
  const T = data.totals;
  const tile = (v, l) => el('div', { class: 'stat-tile' }, el('div', { class: 'v' }, v), el('div', { class: 'l' }, l));
  main.replaceChildren(...[
    el('h1', { style: { margin: '0 0 .4em' } }, data.own ? '📈 Můj pokrok' : `📈 Pokrok: ${data.user.name}`),
    data.own ? null : el('p', { class: 'muted' }, `${data.user.email || ''} · jen hry, které jste vedl(a)`, ' · ', el('a', { href: '/teacher.html' }, '← zpět')),
    el('div', { class: 'stat-tiles' },
      tile(T.games, plural(T.games, 'hra', 'hry', 'her').replace(/^\d+ /, '')),
      tile(T.points.toLocaleString('cs-CZ'), 'bodů celkem'),
      tile(pct(T.correctRate), `správně (${T.correct} z ${T.answered})`),
      tile(T.wins, '🥇 vítězství'),
      tile(T.open, '📚 chyb k procvičení'),
      tile(T.fixed, '✅ zvládnutých chyb')),
    data.games.length ? null : el('div', { class: 'card center', style: { marginTop: '1em' } },
      el('h3', {}, 'Zatím tu nic není'),
      el('p', { class: 'muted' }, data.own ? 'Zahraj si kvíz přihlášený(á) školním účtem – výsledek a případné chyby se objeví tady.' : 'Žák zatím nehrál žádnou hru.'),
      data.own ? el('a', { class: 'btn', href: '/' }, 'Zadat PIN hry') : null),
    data.games.length ? el('div', { class: 'card', style: { marginTop: '1em' } }, el('h3', {}, 'Úspěšnost v posledních hrách'), trendChart(data.games)) : null,
    mistakesSection(),
    data.games.length ? gamesTable() : null].filter(Boolean));
}

/** Sloupcový graf úspěšnosti (podíl správných odpovědí) v posledních 20 hrách, nejstarší vlevo. */
function trendChart(games) {
  const list = games.filter((g) => g.correct + g.wrong > 0).slice(0, 20).reverse();
  if (!list.length) return el('p', { class: 'muted' }, 'V hrách zatím nebyly hodnocené otázky.');
  return el('div', {},
    el('div', { class: 'trend' }, list.map((g) => {
      const r = g.correct / (g.correct + g.wrong);
      return el('div', { class: 'trend-col', title: `${fmtDate(g.at)} · ${g.title}\n${g.correct} správně z ${g.correct + g.wrong} (${pct(r)})` },
        el('div', { class: 'trend-v' }, pct(r)),
        el('div', { class: 'trend-bar', style: { height: `${Math.max(3, r * 100)}%` } }));
    })),
    el('div', { class: 'trend-axis muted' }, el('span', {}, fmtDate(list[0].at)), el('span', {}, list.length > 1 ? fmtDate(list.at(-1).at) : '')));
}

function gamesTable() {
  return el('div', { class: 'card table-wrap', style: { marginTop: '1em' } }, el('h3', {}, '🏆 Odehrané hry'),
    el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, ['Datum', 'Kvíz', 'Režim', 'Body', 'Pořadí', 'Správně', 'Chybně', 'Bez odpovědi'].map((h) => el('th', {}, h)))),
      el('tbody', {}, data.games.map((g) => el('tr', {},
        el('td', {}, fmtDate(g.at)), el('td', {}, g.title), el('td', {}, MODE[g.mode] || g.mode),
        el('td', {}, g.score.toLocaleString('cs-CZ')),
        el('td', {}, g.rank ? `${['🥇 ', '🥈 ', '🥉 '][g.rank - 1] || ''}${g.rank}. z ${g.players}` : '—'),
        el('td', {}, g.correct), el('td', {}, g.wrong), el('td', {}, g.mode === 'snow' ? '—' : g.missed))))));
}

/* ---------- Evidence chyb ---------- */
function mistakesSection() {
  const all = data.mistakes;
  if (!all.length) return data.games.length ? el('div', { class: 'card', style: { marginTop: '1em' } }, el('h3', {}, '📚 Moje chyby'),
    el('p', { class: 'muted' }, 'Žádné chyby – výborně! 🎉')) : null;
  const quizzes = [...new Set(all.map((m) => m.quizTitle))].sort((a, b) => a.localeCompare(b, 'cs'));
  const shown = all.filter((m) => (view.tab === 'open' ? !m.fixedAt : m.fixedAt) && (!view.quiz || m.quizTitle === view.quiz));
  const open = all.filter((m) => !m.fixedAt && (!view.quiz || m.quizTitle === view.quiz));
  const tabs = el('div', { class: 'tabs' },
    el('button', { class: view.tab === 'open' ? 'active' : '', onclick: () => { view.tab = 'open'; draw(); } }, `K procvičení (${all.filter((m) => !m.fixedAt).length})`),
    el('button', { class: view.tab === 'fixed' ? 'active' : '', onclick: () => { view.tab = 'fixed'; draw(); } }, `Zvládnuté (${all.filter((m) => m.fixedAt).length})`));
  const quizSel = quizzes.length > 1 ? el('select', { style: { width: 'auto' }, onchange: (e) => { view.quiz = e.target.value; draw(); } },
    el('option', { value: '' }, 'Všechny kvízy'), quizzes.map((q) => el('option', { value: q, selected: view.quiz === q }, q))) : null;
  return el('div', { class: 'card', style: { marginTop: '1em' } },
    el('div', { class: 'row', style: { justifyContent: 'space-between', alignItems: 'center' } },
      el('h3', { style: { margin: 0 } }, data.own ? '📚 Moje chyby – uč se z nich' : '📚 Chyby žáka'),
      el('div', { class: 'row', style: { gap: '.5em' } }, quizSel,
        data.own && open.length ? el('button', { class: 'btn', onclick: () => practice(open) }, `▶ Procvičit (${open.length})`) : null)),
    el('p', { class: 'muted', style: { fontSize: '.9em' } }, 'Otázka se přesune mezi zvládnuté, když na ni odpovíš správně při procvičování nebo v další hře.'),
    tabs,
    el('div', { class: 'mistakes' }, shown.length ? shown.map(mistakeCard) : el('p', { class: 'muted' }, view.tab === 'open' ? 'Nic k procvičení. 🎉' : 'Zatím nic.')));
}

function mistakeCard(m) {
  return el('div', { class: `mistake${m.fixedAt ? ' fixed' : ''}` },
    el('div', { class: 'mistake-head muted' }, m.quizTitle, ' · ', fmtDate(m.lastAt), m.times > 1 ? el('span', { class: 'mistake-times' }, `chyba ${m.times}×`) : null),
    el('div', { class: 'mistake-q' }, m.question.text || '(otázka s obrázkem)'),
    m.question.media?.kind === 'image' ? el('img', { class: 'mistake-img', src: m.question.media.url, alt: '', loading: 'lazy' }) : null,
    m.answer ? el('div', { class: 'mistake-a bad' }, '✗ ', data.own ? 'Tvoje odpověď: ' : 'Odpověď: ', el('b', {}, m.answer)) : null,
    el('div', { class: 'mistake-a ok' }, '✓ Správně: ', el('b', {}, m.solution)),
    data.own ? el('div', { class: 'row', style: { gap: '.4em', marginTop: '.4em' } },
      !m.fixedAt ? el('button', { class: 'btn small', onclick: () => practice([m]) }, '▶ Procvičit') : null,
      el('button', { class: 'btn small ghost', onclick: () => setKnown(m, !m.fixedAt) }, m.fixedAt ? '↺ Vrátit k procvičení' : '✓ Už to umím')) : null);
}

async function setKnown(m, known) {
  try {
    const r = await api(`/progress/mistakes/${m.id}/known`, { body: { known } });
    m.fixedAt = r.fixedAt;
    recount();
    draw();
  } catch (e) { toast(e.message, true); }
}

function recount() {
  data.totals.open = data.mistakes.filter((m) => !m.fixedAt).length;
  data.totals.fixed = data.mistakes.filter((m) => m.fixedAt).length;
}

/* ---------- Procvičování: otázky jedna po druhé, správná odpověď = zvládnuto ---------- */
function practice(list) {
  const queue = [...list];
  let done = 0, good = 0;
  const box = el('div', { class: 'practice' });
  const dlg = el('dialog', { class: 'practice-dlg' }, box);
  dlg.addEventListener('close', () => { dlg.remove(); recount(); draw(); });
  document.body.append(dlg);
  dlg.showModal();

  const next = () => {
    const m = queue.shift();
    if (!m) {
      return box.replaceChildren(el('div', { class: 'center' }, el('div', { style: { fontSize: '3em' } }, good === done ? '🏆' : '💪'),
        el('h2', {}, `Hotovo: ${good} z ${done} správně`),
        el('p', { class: 'muted' }, good === done ? 'Skvělé, všechno umíš!' : 'Co nevyšlo, zůstává k procvičení – zkus to zase později.'),
        el('button', { class: 'btn big', onclick: () => dlg.close() }, 'Zavřít')));
    }
    done++;
    const q = m.question;
    const feedback = el('div', { class: 'practice-fb' });
    const head = el('div', { class: 'row', style: { justifyContent: 'space-between' } },
      el('span', { class: 'muted' }, `${done} / ${done + queue.length} · ${m.quizTitle}`),
      el('button', { class: 'btn small ghost', onclick: () => dlg.close() }, '✕'));
    const media = q.media && q.type !== 'label' ? el('div', { class: 'media practice-media' }, q.type === 'pin' ? pinImage(q) : renderMedia(q.media, { controls: true })) : null;
    const after = (ok, solution) => {
      if (ok) { good++; m.fixedAt = Date.now(); }
      feedback.replaceChildren(el('div', { class: `practice-res ${ok ? 'ok' : 'bad'}` }, ok ? '✅ Správně! Otázka je mezi zvládnutými.' : '❌ Ještě ne.',
        ok ? null : el('div', {}, 'Správně je: ', el('b', {}, solution))),
        el('button', { class: 'btn big', style: { marginTop: '.6em' }, onclick: next }, queue.length ? 'Další otázka →' : 'Dokončit'));
    };
    const send = async (answer) => {
      try {
        const r = await api(`/progress/mistakes/${m.id}/try`, { body: { answer } });
        after(r.correct, r.solution);
      } catch (e) { toast(e.message, true); }
    };
    box.replaceChildren(...[head, el('h2', { class: 'practice-q' }, q.text), media, m.practice ? answerUi(q, send) : selfCheck(m, after), feedback].filter(Boolean));
  };
  next();
}

/** Ovládání odpovědi podle typu otázky; po odeslání se ovládání zamkne. */
function answerUi(q, send) {
  const wrap = el('div', { class: 'practice-answer' });
  if (isMath(q.type)) { wrap.append(...mathAnswerUI(q, send)); return wrap; }
  if (isMore(q.type)) { wrap.append(...moreAnswerUI(q, send, { toast: (m) => toast(m, true) })); return wrap; }
  const lock = () => wrap.querySelectorAll('button, input').forEach((x) => { x.disabled = true; });
  const submit = (a) => { lock(); send(a); };
  const options = q.options || [];
  if ((q.type === 'choice' && !q.multi) || q.type === 'truefalse' || (q.type === 'reveal' && options.length)) {
    wrap.append(...options.map((o, i) => el('button', { class: 'btn secondary practice-opt', onclick: () => submit(i) }, o.text)));
  } else if (q.type === 'choice' && q.multi) {
    const checks = options.map((o, i) => el('label', { class: 'practice-check' }, el('input', { type: 'checkbox', value: i }), ` ${o.text}`));
    wrap.append(el('p', { class: 'muted' }, 'Vyber všechny správné možnosti.'), ...checks,
      el('button', { class: 'btn', onclick: () => submit(checks.map((c) => c.querySelector('input')).filter((x) => x.checked).map((x) => Number(x.value))) }, 'Odeslat'));
  } else if (q.type === 'order') {
    const items = [...q.items];
    const list = el('div', { class: 'practice-order' });
    const drawList = () => list.replaceChildren(...items.map((it, i) => el('div', { class: 'practice-order-row' },
      el('span', {}, `${i + 1}. ${it.text}`),
      el('span', {}, el('button', { class: 'btn small secondary', disabled: i === 0, onclick: () => { [items[i - 1], items[i]] = [items[i], items[i - 1]]; drawList(); } }, '↑'),
        el('button', { class: 'btn small secondary', style: { marginLeft: '.3em' }, disabled: i === items.length - 1, onclick: () => { [items[i + 1], items[i]] = [items[i], items[i + 1]]; drawList(); } }, '↓')))));
    drawList();
    wrap.append(el('p', { class: 'muted' }, 'Seřaď šipkami do správného pořadí.'), list, el('button', { class: 'btn', onclick: () => submit(items.map((x) => x.i)) }, 'Odeslat'));
  } else {
    const input = el('input', { maxlength: 100, placeholder: 'Napiš odpověď', autocomplete: 'off' });
    const go = () => input.value.trim() && submit(input.value.trim());
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    wrap.append(input, el('button', { class: 'btn', onclick: go }, 'Odeslat'));
    setTimeout(() => input.focus(), 50);
  }
  return wrap;
}

/** Spojování a špendlík: zopakuj si správnou odpověď a sám řekni, jestli ji už umíš. */
function selfCheck(m, after) {
  const sol = el('div', { class: 'practice-res ok hidden' }, 'Správně: ', el('b', {}, m.solution));
  const known = async (yes) => {
    try {
      if (yes) await api(`/progress/mistakes/${m.id}/known`, { body: { known: true } });
      after(yes, m.solution);
    } catch (e) { toast(e.message, true); }
  };
  const buttons = el('div', { class: 'row hidden', style: { gap: '.5em', marginTop: '.6em' } },
    el('button', { class: 'btn', onclick: () => { buttons.remove(); known(true); } }, '✓ Už to umím'),
    el('button', { class: 'btn secondary', onclick: () => { buttons.remove(); known(false); } }, 'Ještě ne'));
  const reveal = el('button', { class: 'btn', onclick: () => {
    reveal.remove(); sol.classList.remove('hidden'); buttons.classList.remove('hidden');
    document.querySelector('.practice-pin-mark')?.classList.remove('hidden');  // u špendlíku i správné místo
  } }, 'Ukázat správnou odpověď');
  return el('div', { class: 'practice-answer' }, el('p', { class: 'muted' }, 'Zkus si odpověď nejdřív vybavit, pak ji zkontroluj.'), reveal, sol, buttons);
}

/** Obrázek se správným místem špendlíku (kroužek). */
function pinImage(q) {
  const box = el('div', { class: 'practice-pin' }, el('img', { src: q.media.url, alt: '' }));
  if (q.pin) box.append(el('div', { class: 'practice-pin-mark hidden', style: { left: `${q.pin.x}%`, top: `${q.pin.y}%`, width: `${q.pin.r * 2}%` } }));
  return box;
}

load();
