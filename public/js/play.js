import { $, el, api, toast, SHAPES, clock, revealImage, renderWordcloud, keepAwake } from './common.js';
import { t, tn, setLang, lang, optionText } from './i18n.js';
import { ANIMALS, COLORS, EYES, ACCS, avatarEl, avatarSvg, randomAvatar, normalizeAvatar } from './avatar.js';
import './install.js';

const pin = new URLSearchParams(location.search).get('pin')?.trim();
const screen = $('#screen');
const tokenKey = `kvz:${pin}`;
const socket = io({ transports: ['websocket', 'polling'] });

let joined = false;
let lastKey = '';
let ticker = null;
let state = null;
let openUpdate = null; // překreslení nástěnky otevřené otázky

// Avatar a přezdívku si pamatujeme pro příští hry.
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let myAvatar = normalizeAvatar(store.get('kvz:avatar') || randomAvatar());

const show = (...nodes) => { stopTicker(); screen.replaceChildren(...nodes.flat().filter(Boolean)); };
const msg = (icon, text, sub) => el('div', { class: 'big-msg' }, el('span', { class: 'icon' }, icon), text, sub ? el('div', { style: { fontSize: '.6em', fontWeight: 600, marginTop: '.5em' } }, sub) : null);
function stopTicker() { if (ticker) cancelAnimationFrame(ticker); ticker = null; }
const errText = (res, fallback) => (res?.code ? t(`err.${res.code}`) : res?.error) || fallback;

if (!pin) location.href = '/';
keepAwake();

function join(nick) {
  const token = localStorage.getItem(tokenKey);
  socket.emit('player:join', { pin, nick, token, avatar: myAvatar }, (res) => {
    if (res?.lang) setLang(res.lang);
    if (res?.ok) {
      joined = true;
      localStorage.setItem(tokenKey, res.token);
      return;
    }
    if (res?.loginRequired) return showLogin();
    if (res?.code === 'nick_required') return showJoinForm();
    if (nick !== undefined) toast(errText(res, t('join.failed')), true);
    else show(msg('😕', errText(res, t('join.failed'))), el('a', { class: 'btn secondary', href: '/' }, t('back')));
  });
}

/** Výběr avatara: náhled + řady voleb. onChange dostane nový avatar. */
function avatarBuilder(initial, onChange) {
  let av = { ...initial };
  const preview = el('div', { class: 'av-preview' });
  const rows = el('div');
  const label = (o) => o[lang()] || o.cs;
  const draw = () => {
    preview.innerHTML = avatarSvg(av, { anim: true });
    const row = (title, items) => el('div', {}, el('div', { class: 'av-label' }, title), el('div', { class: 'av-opts' }, items));
    rows.replaceChildren(
      row(t('av.animal'), Object.entries(ANIMALS).map(([k, o]) => el('button', {
        type: 'button', class: `av-opt${av.animal === k ? ' on' : ''}`, title: label(o), 'aria-label': label(o),
        onclick: () => set({ animal: k }),
      }, avatarEl({ ...av, animal: k, acc: 'nic' }, 40)))),
      row(t('av.color'), COLORS.map(([c], i) => el('button', {
        type: 'button', class: `av-sw${av.color === i ? ' on' : ''}`, style: { background: c }, 'aria-label': `${t('av.color')} ${i + 1}`,
        onclick: () => set({ color: i }),
      }))),
      row(t('av.eyes'), Object.entries(EYES).map(([k, o]) => el('button', { type: 'button', class: `av-chip${av.eyes === k ? ' on' : ''}`, onclick: () => set({ eyes: k }) }, label(o)))),
      row(t('av.acc'), Object.entries(ACCS).map(([k, o]) => el('button', { type: 'button', class: `av-chip${av.acc === k ? ' on' : ''}`, onclick: () => set({ acc: k }) }, label(o)))));
  };
  const set = (patch) => { av = { ...av, ...patch }; draw(); onChange(av); };
  draw();
  return el('div', { class: 'av-builder' },
    el('div', { class: 'av-top' }, preview,
      el('button', { type: 'button', class: 'btn small secondary', onclick: () => set(randomAvatar()) }, `🎲 ${t('av.random')}`)),
    rows);
}

async function showJoinForm() {
  let me = null;
  try { me = (await api('/me')).user; } catch {}
  const input = el('input', { maxlength: 24, placeholder: t('join.nick'), value: me?.name || store.get('kvz:nick') || '', autocomplete: 'off', required: true, class: 'nick-input' });
  const form = el('form', { class: 'card join-card', onsubmit: (e) => {
    e.preventDefault();
    store.set('kvz:nick', input.value.trim());
    store.set('kvz:avatar', myAvatar);
    join(input.value);
  } },
  el('div', { class: 'center muted', style: { marginBottom: '.5em' } }, t('join.title', { pin })),
  input,
  avatarBuilder(myAvatar, (av) => { myAvatar = av; }),
  el('button', { class: 'btn big', style: { width: '100%', marginTop: '.8em' } }, t('join.go')));
  show(el('div', { class: 'join-box', style: { marginTop: 0 } }, form));
}

function showLogin() {
  const ret = encodeURIComponent(location.pathname + location.search);
  show(msg('🔒', t('join.loginNeeded')), el('a', { class: 'btn big', href: `/auth/login?return=${ret}` }, t('join.loginBtn')));
}

function openAvatarDialog() {
  let next = myAvatar;
  const dlg = el('dialog', { class: 'av-dlg' },
    el('h2', {}, t('av.title')),
    avatarBuilder(myAvatar, (av) => { next = av; }),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em' } },
      el('button', { class: 'btn', onclick: () => dlg.close('ok') }, t('av.done'))));
  dlg.addEventListener('close', () => {
    if (dlg.returnValue === 'ok') {
      myAvatar = next;
      store.set('kvz:avatar', myAvatar);
      socket.emit('player:avatar', myAvatar);
    }
    dlg.remove();
  });
  document.body.append(dlg);
  dlg.showModal();
}

socket.on('connect', () => join(joined ? '' : undefined));
socket.on('player:kicked', () => { localStorage.removeItem(tokenKey); joined = false; show(msg('🚪', t('kicked'))); });
socket.on('disconnect', () => toast(t('disconnected'), true));

socket.on('game:state', (s) => {
  clock.sync(s.serverNow);
  if (s.lang && s.lang !== lang()) { setLang(s.lang); lastKey = ''; }
  state = s;
  if (s.avatar) myAvatar = s.avatar;
  $('#hNick').replaceChildren(avatarEl(s.avatar, 28), el('span', {}, s.nick));
  $('#hScore').textContent = s.mode === 'quiz' ? t('pts', { n: s.score }) : '';
  const isOpen = !s.needsNick && s.question?.type === 'open' && (s.phase === 'question' || s.phase === 'results');
  const key = isOpen ? `${s.phase}|${s.index}|open`
    : `${s.phase}|${s.index}|${s.answered}|${s.needsNick}|${s.phase === 'lobby' ? JSON.stringify(s.avatar) : ''}|${s.phase === 'results' ? JSON.stringify(s.stats || '') : ''}`;
  if (key === lastKey) { if (isOpen) openUpdate?.(s); return; }
  openUpdate = null;
  lastKey = key;
  render(s);
});

function send(answer) {
  socket.emit('player:answer', answer, (res) => { if (!res?.ok) toast(t('sendFailed'), true); });
  if (navigator.vibrate) navigator.vibrate(30);
}

function timerBar(s) {
  if (!s.endsAt) return null;
  const fill = el('div', { style: { height: '100%', background: '#fff', borderRadius: '99px', width: '100%' } });
  const bar = el('div', { style: { height: '8px', background: 'rgba(255,255,255,.25)', borderRadius: '99px' } }, fill);
  const total = s.endsAt - s.startedAt;
  const tick = () => {
    const left = Math.max(0, s.endsAt - clock.now());
    fill.style.width = `${(left / total) * 100}%`;
    if (left > 0) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return bar;
}

function questionHeader(s, q) {
  return el('div', {}, el('div', { class: 'center', style: { fontWeight: 600 } }, t('qOf', { i: s.index + 1, n: s.total })),
    s.showOnDevices || q.type === 'pin' ? el('div', { class: 'qtext' }, q.text) : null);
}

function deviceImage(s, q) {
  if (!s.showOnDevices || q.media?.kind !== 'image' || q.type === 'pin' || q.type === 'reveal') return null;
  return el('div', { class: 'media', style: { maxHeight: '28vh' } }, el('img', { src: q.media.url, alt: '', style: { maxHeight: '28vh' } }));
}

function render(s) {
  const q = s.question;
  if (s.needsNick && s.phase !== 'end') return show(newNickForm(s));
  switch (s.phase) {
    case 'lobby':
      return show(el('div', { class: 'lobby-me' },
        el('div', { class: 'av-big' }, avatarEl(s.avatar, '100%', { anim: true })),
        el('div', { class: 'big-msg' }, t('lobby.in'), el('div', { style: { fontSize: '.6em', fontWeight: 600, marginTop: '.5em' } }, t('lobby.wait'))),
        el('button', { class: 'btn secondary', onclick: openAvatarDialog }, `🎨 ${t('lobby.changeAvatar')}`)));
    case 'preview':
      return show(questionHeader(s, q), deviceImage(s, q), msg('👀', t('getReady'), t('watchScreen')));
    case 'question':
      if (q.type === 'slide') return show(msg('📺', t('watchScreen')));
      if (q.type === 'open') return show(timerBar(s), questionHeader(s, q), deviceImage(s, q), openUI(s, q, true));
      if (s.answered) return show(msg('⏳', t('sent'), s.mode === 'quiz' ? t('waitOthers') : null));
      return show(timerBar(s), questionHeader(s, q), ...answerUI(s, q));
    case 'results':
    case 'leaderboard':
      return show(resultView(s));
    case 'end':
      return show(endView(s));
  }
}

function optionButtons(q, onPick, { multi = false } = {}) {
  const chosen = new Set();
  const grid = el('div', { class: 'answer-grid' });
  const withText = state.showOnDevices || q.type === 'truefalse';
  const buttons = q.options.map((o, i) => {
    const b = el('button', { class: `answer opt-${i}${withText ? ' with-text' : ''}`, onclick: () => {
      if (!multi) return onPick(i);
      chosen.has(i) ? chosen.delete(i) : chosen.add(i);
      b.classList.toggle('selected', chosen.has(i));
    } }, el('span', { class: 'shape' }, SHAPES[i]), withText ? optionText(q, i) : null);
    return b;
  });
  grid.append(...buttons);
  if (q.options.length === 2 || q.options.length === 3) grid.style.gridTemplateColumns = '1fr';
  const out = [grid];
  if (multi) out.push(el('button', { class: 'btn big', onclick: () => (chosen.size ? onPick([...chosen]) : toast(t('pickOne'))) }, t('send')));
  return out;
}

function textInput(placeholder, onSend, count = 1) {
  const inputs = [...Array(count)].map((_, i) => el('input', { maxlength: count > 1 ? 30 : 100, placeholder: count > 1 ? `${placeholder} ${i + 1}` : placeholder, autocomplete: 'off', style: { marginBottom: '.5em' } }));
  const form = el('form', { class: 'card', onsubmit: (e) => {
    e.preventDefault();
    const vals = inputs.map((x) => x.value.trim()).filter(Boolean);
    if (!vals.length) return;
    onSend(vals);
  } }, inputs, el('button', { class: 'btn big', style: { width: '100%' } }, t('send')));
  setTimeout(() => inputs[0].focus(), 50);
  return form;
}

function answerUI(s, q) {
  switch (q.type) {
    case 'choice':
      return [deviceImage(s, q), ...optionButtons(q, send, { multi: q.multi }),
        q.multi ? el('div', { class: 'center' }, t('multi')) : null];
    case 'truefalse':
    case 'poll':
      return [deviceImage(s, q), ...optionButtons(q, send)];
    case 'reveal': {
      const out = [];
      if (s.showOnDevices && q.media?.url) {
        const r = revealImage(q.media.url, q.reveal.cols, q.reveal.rows, q.id);
        r.node.style.maxHeight = '35vh';
        r.node.querySelector('img').style.maxHeight = '35vh';
        const loop = () => {
          const p = s.endsAt ? (clock.now() - s.startedAt) / (s.endsAt - s.startedAt) : Math.min(1, (clock.now() - s.startedAt) / 30000);
          r.update(Math.min(0.999, p));
          ticker = requestAnimationFrame(loop);
        };
        setTimeout(loop);
        out.push(el('div', { class: 'center' }, r.node));
      }
      out.push(...(q.freeText ? [textInput(t('revealPh'), (v) => send(v[0]))] : optionButtons(q, send)));
      return out;
    }
    case 'text':
      return [deviceImage(s, q), textInput(t('answerPh'), (v) => send(v[0]))];
    case 'wordcloud':
      return [deviceImage(s, q), textInput(t('wordPh'), (v) => send(v), q.maxWords || 1)];
    case 'order':
      return orderUI(q);
    case 'pin':
      return pinUI(q);
  }
  return [];
}

/** Otevřená otázka: psaní odpovědí a hlasování 👍 pro odpovědi ostatních. live = lze psát a hlasovat. */
function openUI(s, q, live) {
  const colorOf = (id) => [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 6;
  const seen = new Set();
  const STATUS = { pending: t('open.pending'), hidden: t('open.hiddenBy') };
  const input = el('textarea', { maxlength: 500, rows: 3, placeholder: t('open.ph') });
  const counter = el('div', { class: 'muted', style: { fontSize: '.85em' } });
  const sendBtn = el('button', { class: 'btn big', style: { width: '100%', marginTop: '.5em' } }, t('send'));
  const form = el('form', { class: 'card', onsubmit: (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    socket.emit('player:answer', text, (res) => {
      if (!res?.ok) return toast(t('open.sendFailed'), true);
      input.value = '';
    });
  } }, input, counter, sendBtn);
  const info = el('div', { class: 'center', style: { fontSize: '.9em' } });
  const list = el('div', { class: 'open-board' });

  const draw = (st) => {
    const b = st.board || { posts: [], left: 0, mode: 'visible' };
    const canWrite = live && b.left > 0;
    form.classList.toggle('hidden', !canWrite);
    counter.textContent = tn('open.left', b.left);
    info.textContent = b.mode === 'hidden' ? t('open.hidden') : live && q.allowVotes ? t('open.vote') : '';
    const posts = [...b.posts].sort((x, y) => y.votes - x.votes);
    list.replaceChildren(...(posts.length ? posts.map((x) => el('div', { class: `post opt-${colorOf(x.id)}${seen.has(x.id) ? '' : ' new'}` },
      el('div', { class: 'post-text' }, x.text),
      el('div', { class: 'post-foot' },
        el('span', { class: 'post-nick' }, x.mine ? t('open.you') : x.nick || '', x.status && STATUS[x.status] ? el('span', { class: 'post-status', style: { marginLeft: '.4em' } }, STATUS[x.status]) : null),
        q.allowVotes && x.status !== 'pending' && x.status !== 'hidden'
          ? el('button', { class: `vote${x.voted ? ' voted' : ''}`, disabled: !live || x.mine, onclick: () => socket.emit('player:vote', x.id) }, `👍 ${x.votes}`)
          : null)))
      : [el('div', { class: 'muted-light' }, live ? t('open.first') : t('open.none'))]));
    for (const x of posts) seen.add(x.id);
  };
  draw(s);
  if (live) {
    openUpdate = draw;
    setTimeout(() => input.focus(), 50);
  }
  return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '.8em' } }, form, info, list);
}

/** Učitel požádal o jinou přezdívku – do hry se hráč vrátí, až ji změní. */
function newNickForm(s) {
  const input = el('input', { maxlength: 24, placeholder: t('nick.new'), autocomplete: 'off', required: true });
  const err = el('div', { style: { color: 'var(--bad)', fontSize: '.9em', minHeight: '1.2em', marginTop: '.3em', fontWeight: 600 } });
  input.oninput = () => { err.textContent = ''; };
  setTimeout(() => input.focus(), 50);
  return el('div', { class: 'join-box', style: { marginTop: 0 } },
    msg('✏️', t('nick.title'), t('nick.why', { nick: s.nick })),
    el('form', { class: 'card', style: { marginTop: '1em' }, onsubmit: (e) => {
      e.preventDefault();
      if (!input.value.trim()) { err.textContent = t('nick.empty'); return; }
      socket.emit('player:setNick', input.value, (r) => { if (!r?.ok) err.textContent = errText(r, t('err.nick_same')); });
    } }, input, err, el('button', { class: 'btn big', style: { width: '100%', marginTop: '.4em' } }, t('nick.save'))));
}

function orderUI(q) {
  const items = [...q.items];
  const list = el('div', { class: 'order-list' });
  const draw = () => {
    list.replaceChildren(...items.map((it, pos) => el('div', { class: 'order-item' },
      el('span', { class: 'n' }, pos + 1), it.text,
      el('span', { class: 'mv' },
        el('button', { disabled: pos === 0, 'aria-label': '▲', onclick: () => { [items[pos - 1], items[pos]] = [items[pos], items[pos - 1]]; draw(); } }, '▲'),
        el('button', { disabled: pos === items.length - 1, 'aria-label': '▼', onclick: () => { [items[pos + 1], items[pos]] = [items[pos], items[pos + 1]]; draw(); } }, '▼')))));
  };
  draw();
  return [list, el('button', { class: 'btn big', onclick: () => send(items.map((i) => i.i)) }, t('order.confirm'))];
}

function pinUI(q) {
  let pos = null;
  const img = el('img', { src: q.media?.url, alt: '' });
  const dot = el('div', { class: 'pin-dot mine hidden' });
  const btn = el('button', { class: 'btn big', disabled: true, onclick: () => pos && send(pos) }, t('pin.confirm'));
  const wrap = el('div', { class: 'pin-wrap', onclick: (e) => {
    const r = img.getBoundingClientRect();
    pos = { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
    Object.assign(dot.style, { left: `${pos.x}%`, top: `${pos.y}%` });
    dot.classList.remove('hidden');
    btn.disabled = false;
  } }, img, dot);
  return [el('div', { class: 'center' }, t('pin.tap')), el('div', { class: 'center' }, wrap), btn];
}

function resultView(s) {
  const q = s.question;
  const r = s.result || {};
  const rank = s.rank ? el('div', { style: { marginTop: '1em', fontSize: '.7em' } }, t('res.rank', { rank: s.rank, n: s.playerCount })) : null;
  const pts = (n) => el('div', {}, `+${t('pts', { n })}`);
  if (q.type === 'wordcloud') {
    return el('div', {}, el('div', { class: 'qtext', style: { marginBottom: '.5em' } }, q.text),
      s.stats?.cloudHidden ? msg('🙈', t('res.thanks'), t('res.cloudHidden')) : renderWordcloud(s.stats?.words));
  }
  if (q.type === 'open') return el('div', {}, el('div', { class: 'qtext', style: { marginBottom: '.5em' } }, q.text), openUI(s, q, false));
  if (r.correct == null && !r.missed) return el('div', { class: 'result-neutral big-msg' }, el('span', { class: 'icon' }, '🙌'), t('res.thanks'), rank);
  if (r.missed) return el('div', { class: 'result-neutral big-msg' }, el('span', { class: 'icon' }, '⌛'), t('res.missed'), rank);
  if (r.correct) return el('div', { class: 'result-ok big-msg' }, el('span', { class: 'icon' }, '🎉'), t('res.correct'), pts(r.points), rank);
  if (r.points > 0) return el('div', { class: 'result-neutral big-msg' }, el('span', { class: 'icon' }, '👍'), t('res.partial'), pts(r.points), rank);
  return el('div', { class: 'result-bad big-msg' }, el('span', { class: 'icon' }, '😬'), t('res.wrong'), correctText(s), rank);
}

function correctText(s) {
  const q = s.question, sol = s.solution;
  let txt = null;
  if (sol?.correct && q.options) txt = q.options.map((_, i) => i).filter((i) => sol.correct[i]).map((i) => optionText(q, i)).join(', ');
  else if (sol?.accepted?.length) txt = sol.accepted[0];
  else if (sol?.items) txt = sol.items.join(' → ');
  return txt ? el('div', { style: { fontSize: '.6em', marginTop: '.6em', fontWeight: 600 } }, t('res.solution', { t: txt })) : null;
}

function endView(s) {
  const me = el('div', { class: 'av-big' }, avatarEl(s.avatar, '100%', { anim: true }));
  if (s.mode !== 'quiz') return el('div', { class: 'lobby-me' }, me, msg('👋', t('end'), t('end.thanks')));
  const medal = ['🥇', '🥈', '🥉'][s.rank - 1] || '🏁';
  return el('div', { class: 'lobby-me' }, me,
    msg(medal, s.rank ? t('end.place', { n: s.rank, rank: s.rank }) : t('end.game'), t('end.total', { n: s.score })));
}
