// Domácí úkol: žák projde kvíz sám vlastním tempem. Po každé odpovědi hned vidí, jestli byla správně (a jak je to správně).
import { mathAnswerUI } from './mathui.js';
import { isMath } from './mathq.js';
import { moreAnswerUI } from './moreui.js';
import { isMore } from './moreq.js';
import { $, el, api, toast, darkToggle, renderMedia, creditLine } from './common.js';

const main = $('#main');
const code = (new URLSearchParams(location.search).get('c') || '').replace(/[^\w]/g, '');
const tokenKey = `kvz:hw:${code}`;
const token = localStorage.getItem(tokenKey) || (() => {
  const t = `hw_${crypto.randomUUID().replace(/-/g, '')}`;
  localStorage.setItem(tokenKey, t);
  return t;
})();
$('#darkSlot').replaceChildren(darkToggle());

let L = 'cs';
const TXT = {
  cs: {
    due: 'Odevzdat do', closed: 'Termín úkolu už vypršel.', questions: (n) => `${n} ${n === 1 ? 'otázka' : n < 5 ? 'otázky' : 'otázek'}`,
    nick: 'Tvoje jméno (jak tě zná učitel)', start: 'Začít úkol', cont: 'Pokračovat', login: '🔒 Přihlásit se školním účtem',
    loginNeed: 'Tento úkol se odevzdává se školním účtem, aby ho učitel viděl u tvého jména.', as: 'Odevzdáváš jako',
    of: (i, n) => `Otázka ${i} / ${n}`, send: 'Odeslat', next: 'Další →', finish: 'Odevzdat úkol', ok: '✅ Správně!', part: '🟡 Částečně správně',
    bad: '❌ Špatně.', right: 'Správně je:', pts: (n) => `+${n} b.`, done: 'Úkol je odevzdaný', result: (c, t, p) => `Správně ${c} z ${t} (${p} %)`,
    doneSub: 'Výsledek uvidí tvůj učitel. Můžeš stránku zavřít.', progress: '📈 Můj pokrok', slideNext: 'Pokračovat →',
    pick: 'Vyber všechny správné možnosti.', order: 'Seřaď šipkami do správného pořadí.', match: 'Ke každé položce vyber její dvojici.',
    pin: 'Klepni na správné místo v obrázku.', type: 'Napiš odpověď', choose: '— vyber —', missing: 'Úkol neexistuje. Zkontroluj odkaz od učitele.',
    already: 'Odpověď už byla odeslaná.', score: 'Body',
  },
  en: {
    due: 'Due', closed: 'This homework is closed.', questions: (n) => `${n} question${n === 1 ? '' : 's'}`,
    nick: 'Your name (as your teacher knows you)', start: 'Start', cont: 'Continue', login: '🔒 Sign in with school account',
    loginNeed: 'Sign in with your school account so your teacher sees your result.', as: 'Submitting as',
    of: (i, n) => `Question ${i} of ${n}`, send: 'Submit', next: 'Next →', finish: 'Hand in', ok: '✅ Correct!', part: '🟡 Partly correct',
    bad: '❌ Wrong.', right: 'Correct answer:', pts: (n) => `+${n} pts`, done: 'Homework handed in', result: (c, t, p) => `${c} of ${t} correct (${p} %)`,
    doneSub: 'Your teacher will see the result. You can close this page.', progress: '📈 My progress', slideNext: 'Continue →',
    pick: 'Select all correct options.', order: 'Use the arrows to put the items in order.', match: 'Choose the matching item for each one.',
    pin: 'Tap the correct place in the picture.', type: 'Type your answer', choose: '— choose —', missing: 'This homework does not exist. Check the link.',
    already: 'Already answered.', score: 'Points',
  },
};
const T = (k, ...a) => { const v = TXT[L][k]; return typeof v === 'function' ? v(...a) : v; };
const say = (text) => { $('#sr').textContent = text; };
const fmtDue = (ms) => new Date(ms).toLocaleString(L === 'en' ? 'en-GB' : 'cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
const SCORED = new Set(['choice', 'truefalse', 'order', 'match', 'pin', 'reveal', 'text']);

let info, run;

async function load() {
  try { info = await api(`/hw/${code}?t=${token}`); } catch (e) {
    main.replaceChildren(el('div', { class: 'card center' }, el('div', { style: { fontSize: '3em' } }, '🤷'), el('h2', {}, TXT.cs.missing)));
    return;
  }
  L = info.lang === 'en' ? 'en' : 'cs';
  document.documentElement.lang = L;
  document.title = `${info.title} – ${document.title.split('–').pop().trim()}`;
  if (info.attempt?.finished) return doneScreen(info.attempt);
  intro();
}

function intro() {
  const head = [el('div', { style: { fontSize: '2.6em' } }, '🏠'), el('h1', { class: 'hw-title' }, info.title),
    el('p', { class: 'muted' }, `${T('questions', info.count)} · ${T('due')} ${fmtDue(info.due)}`)];
  if (!info.open && !info.attempt) return main.replaceChildren(el('div', { class: 'card center' }, ...head, el('h3', {}, T('closed'))));
  if (info.requireLogin && !info.user) {
    return main.replaceChildren(el('div', { class: 'card center' }, ...head, el('p', {}, T('loginNeed')),
      el('a', { class: 'btn big', href: `/auth/login?return=${encodeURIComponent(location.pathname + location.search)}` }, T('login'))));
  }
  const nick = el('input', { maxlength: 30, placeholder: T('nick'), autocomplete: 'name', value: info.attempt?.nick || '' });
  const go = el('button', { class: 'btn big', onclick: () => start(nick.value) }, info.attempt ? T('cont') : T('start'));
  nick.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
  main.replaceChildren(el('div', { class: 'card center hw-intro' }, ...head,
    info.user ? el('p', {}, `${T('as')} `, el('b', {}, info.user.name)) : info.attempt ? null : nick, go));
  if (!info.user && !info.attempt) nick.focus();
}

async function start(nick) {
  try {
    run = await api(`/hw/${code}/start`, { body: { token, nick: nick.trim() } });
  } catch (e) { return toast(e.message, true); }
  run.index = run.questions.findIndex((q) => SCORED.has(q.type) ? !run.done[q.id] : false);
  // Pokračování: první nezodpovězená bodovaná otázka (snímky před ní se přeskočí); vše hotové → odevzdat.
  if (run.index < 0) run.index = Object.keys(run.done).length ? run.questions.length : 0;
  else while (run.index > 0 && run.questions[run.index - 1].type === 'slide' && !Object.keys(run.done).length) run.index--;
  showQuestion();
}

function showQuestion() {
  const n = run.questions.length;
  if (run.index >= n) return finishScreen();
  const q = run.questions[run.index];
  const fb = el('div', { class: 'practice-fb' });
  const top = el('div', { class: 'hw-top' }, el('span', { class: 'muted' }, T('of', run.index + 1, n)), el('span', { class: 'muted' }, `${T('score')}: ${run.score}`));
  const bar = el('div', { class: 'hw-bar' }, el('span', { style: { width: `${(run.index / n) * 100}%` } }));
  const media = q.media && q.type !== 'pin' && q.type !== 'label' ? el('div', { class: 'media practice-media' }, renderMedia(q.media, { controls: true }), q.credit ? creditLine(q.credit) : null) : null;
  const next = () => { run.index++; showQuestion(); };
  if (q.type === 'slide') {
    main.replaceChildren(el('div', { class: 'card hw-card' }, top, bar, q.text ? el('h2', { class: 'practice-q' }, q.text) : null, media,
      q.body ? el('div', { class: 'slide-text' }, q.body) : null, el('button', { class: 'btn big', onclick: next }, T('slideNext'))));
    say(q.text || '');
    return;
  }
  const after = (r) => {
    run.score = r.score;
    run.done[q.id] = { correct: r.correct, points: r.points };
    const cls = r.correct ? 'ok' : r.fraction > 0 ? 'part' : 'bad';
    fb.replaceChildren(el('div', { class: `practice-res ${cls}` }, r.correct ? T('ok') : r.fraction > 0 ? T('part') : T('bad'),
      r.points ? el('span', { class: 'hw-pts' }, ` ${T('pts', r.points)}`) : null,
      r.solution ? el('div', {}, `${T('right')} `, el('b', {}, r.solution)) : null),
    el('button', { class: 'btn big', style: { marginTop: '.6em' }, onclick: next }, run.index + 1 >= n ? T('finish') : T('next')));
    if (r.pin) $('.hw-pin')?.append(el('div', { class: 'practice-pin-mark', style: { left: `${r.pin.x}%`, top: `${r.pin.y}%`, width: `${r.pin.r * 2}%` } }));
    say(`${r.correct ? T('ok') : T('bad')} ${r.solution || ''}`);
    fb.querySelector('button').focus();
  };
  const send = async (answer) => {
    try { after(await api(`/hw/${code}/answer`, { body: { token, qid: q.id, answer } })); } catch (e) { toast(e.message, true); }
  };
  main.replaceChildren(el('div', { class: 'card hw-card' }, top, bar, el('h2', { class: 'practice-q' }, q.text), media, answerUi(q, send), fb));
  say(`${T('of', run.index + 1, n)}. ${q.text}`);
}

/** Ovládání odpovědi podle typu otázky; po odeslání se zamkne. */
function answerUi(q, send) {
  const wrap = el('div', { class: 'practice-answer' });
  if (isMath(q.type)) { wrap.append(...mathAnswerUI(q, send)); return wrap; }
  if (isMore(q.type)) { wrap.append(...moreAnswerUI(q, send, { toast: (m) => toast(m, true) })); return wrap; }
  const lock = () => wrap.querySelectorAll('button, input, select').forEach((x) => { x.disabled = true; });
  const submit = (a) => { lock(); send(a); };
  const options = q.options || [];
  if ((q.type === 'choice' && !q.multi) || q.type === 'truefalse' || (q.type === 'reveal' && options.length)) {
    wrap.append(...options.map((o, i) => el('button', { class: 'btn secondary practice-opt', onclick: (e) => { e.target.classList.add('picked'); submit(i); } }, o.text)));
  } else if (q.type === 'choice') {
    const checks = options.map((o, i) => el('label', { class: 'practice-check' }, el('input', { type: 'checkbox', value: i }), ` ${o.text}`));
    wrap.append(el('p', { class: 'muted' }, T('pick')), ...checks,
      el('button', { class: 'btn', onclick: () => submit(checks.map((c) => c.querySelector('input')).filter((x) => x.checked).map((x) => Number(x.value))) }, T('send')));
  } else if (q.type === 'order') {
    const items = [...q.items];
    const list = el('div', { class: 'practice-order' });
    const draw = () => list.replaceChildren(...items.map((it, i) => el('div', { class: 'practice-order-row' },
      el('span', {}, `${i + 1}. ${it.text}`),
      el('span', {}, el('button', { class: 'btn small secondary', 'aria-label': '↑', disabled: i === 0, onclick: () => { [items[i - 1], items[i]] = [items[i], items[i - 1]]; draw(); } }, '↑'),
        el('button', { class: 'btn small secondary', 'aria-label': '↓', style: { marginLeft: '.3em' }, disabled: i === items.length - 1, onclick: () => { [items[i + 1], items[i]] = [items[i], items[i + 1]]; draw(); } }, '↓')))));
    draw();
    wrap.append(el('p', { class: 'muted' }, T('order')), list, el('button', { class: 'btn', onclick: () => submit(items.map((x) => x.i)) }, T('send')));
  } else if (q.type === 'match') {
    const side = (s) => [s.img ? el('img', { src: s.img, alt: s.text || '', class: 'hw-match-img' }) : null, s.text || ''];
    const selects = q.left.map((l) => el('select', { 'data-i': l.i, 'aria-label': l.text || '' },
      el('option', { value: '' }, T('choose')), q.right.map((r) => el('option', { value: r.i }, r.text || `🖼️ ${q.right.indexOf(r) + 1}`))));
    const hasImgRight = q.right.some((r) => r.img);
    wrap.append(el('p', { class: 'muted' }, T('match')),
      hasImgRight ? el('div', { class: 'hw-match-right' }, q.right.map((r, k) => el('div', {}, el('b', {}, `🖼️ ${k + 1}`), ...side(r)))) : null,
      el('div', { class: 'hw-match' }, q.left.map((l, k) => el('div', { class: 'hw-match-row' }, el('span', {}, ...side(l)), selects[k]))),
      el('button', { class: 'btn', onclick: () => {
        const ans = [];
        selects.forEach((s) => { ans[Number(s.dataset.i)] = s.value === '' ? -1 : Number(s.value); });
        submit(ans);
      } }, T('send')));
  } else if (q.type === 'pin') {
    const mark = el('div', { class: 'hw-pin-dot hidden' });
    const box = el('div', { class: 'practice-pin hw-pin' }, el('img', { src: q.media.url, alt: '' }), mark);
    let pos = null;
    const sendBtn = el('button', { class: 'btn', disabled: true, onclick: () => pos && submit(pos) }, T('send'));
    box.addEventListener('click', (e) => {
      if (sendBtn.disabled && pos) return;
      const r = box.getBoundingClientRect();
      pos = { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
      Object.assign(mark.style, { left: `${pos.x}%`, top: `${pos.y}%` });
      mark.classList.remove('hidden');
      sendBtn.disabled = false;
    });
    wrap.append(el('p', { class: 'muted' }, T('pin')), box, sendBtn);
  } else {
    const input = el('input', { maxlength: 100, placeholder: T('type'), autocomplete: 'off' });
    const go = () => input.value.trim() && submit(input.value.trim());
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    wrap.append(input, el('button', { class: 'btn', onclick: go }, T('send')));
    setTimeout(() => input.focus(), 50);
  }
  return wrap;
}

async function finishScreen() {
  try {
    const r = await api(`/hw/${code}/finish`, { body: { token } });
    doneScreen(r);
  } catch (e) { toast(e.message, true); }
}

function doneScreen(r) {
  main.replaceChildren(el('div', { class: 'card center' },
    el('div', { style: { fontSize: '3em' } }, r.pct >= 90 ? '🏆' : r.pct >= 60 ? '👍' : '💪'),
    el('h2', {}, T('done')), el('h3', {}, T('result', r.correct, r.total, r.pct)),
    el('p', { class: 'muted' }, `${T('score')}: ${r.score}`), el('p', {}, T('doneSub')),
    info?.user ? el('a', { class: 'btn secondary', href: '/pokrok' }, T('progress')) : null));
  say(`${T('done')}. ${T('result', r.correct, r.total, r.pct)}`);
}

load();
