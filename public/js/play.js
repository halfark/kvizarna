import { $, el, api, toast, SHAPES, shapeIcon, clock, revealImage, renderWordcloud, keepAwake, nextCountdown, preloadImage, applyTheme, TEAMS, teamName, creditLine, noPinchZoom, setZoomHandler } from './common.js';
noPinchZoom();
import { t, tn, setLang, lang, optionText } from './i18n.js';
import { ANIMALS, COLORS, EYES, ACCS, NECKS, avatarEl, avatarSvg, randomAvatar, normalizeAvatar } from './avatar.js';
import { collide, aimPitch, SPEED, getArena, POWERS, DASH_SPEED, SLOW_FACTOR } from './snow-map.js';
import { enterMini, exitMini } from './minigame-ui.js';
import { mathAnswerUI } from './mathui.js';
import { isMath } from './mathq.js';
import { moreAnswerUI } from './moreui.js';
import { isMore } from './moreq.js';
import { reviewCard, spelling } from './review.js';
import { dragItem } from './drag.js';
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

const show = (...nodes) => { stopTicker(); screen.replaceChildren(...nodes.flat().filter(Boolean)); announce(); };

// Čitelnost: tlačítko Aa přepíná větší písmo (125 %, 150 %). Ve větším písmu se text otázky a odpovědí ukazuje i na zařízení
// (nejen na projektoru) – pomůže slabozrakým a čtečkám obrazovky. Nová obrazovka se čtečce oznámí (oblast aria-live).
const A11Y_SIZES = [100, 125, 150];
let a11y = Math.min(2, Number(localStorage.getItem('kvz:a11y')) || 0);
function applyA11y() {
  document.documentElement.style.fontSize = `${A11Y_SIZES[a11y]}%`;
  document.body.classList.toggle('a11y', a11y > 0);
  const b = $('#btnA11y');
  b.textContent = ['Aa', 'Aa+', 'Aa++'][a11y];
  b.setAttribute('aria-pressed', String(a11y > 0));
  b.title = t('a11y.toggle', { n: A11Y_SIZES[a11y] });
  b.setAttribute('aria-label', b.title);
}
$('#btnA11y').onclick = () => {
  a11y = (a11y + 1) % A11Y_SIZES.length;
  localStorage.setItem('kvz:a11y', a11y);
  applyA11y();
  if (state) { lastKey = ''; render(withA11y(state)); }
};
const withA11y = (s) => (a11y && s ? { ...s, showOnDevices: true } : s);
let lastSaid = '';
function announce() {
  const head = screen.querySelector('.qtext, .big-msg, h1, h2');
  const opts = [...screen.querySelectorAll('button.answer')].map((b) => b.textContent.trim()).filter(Boolean);
  const say = [head?.textContent.trim(), opts.length ? opts.join(', ') : ''].filter(Boolean).join('. ').slice(0, 400);
  if (!say || say === lastSaid) return;
  lastSaid = say;
  $('#sr').textContent = say;
}
const msg = (icon, text, sub) => el('div', { class: 'big-msg' }, el('span', { class: 'icon' }, icon), text, sub ? el('div', { style: { fontSize: '.6em', fontWeight: 600, marginTop: '.5em' } }, sub) : null);
function stopTicker() { if (ticker) cancelAnimationFrame(ticker); ticker = null; }
const errText = (res, fallback) => (res?.code ? t(`err.${res.code}`) : res?.error) || fallback;

if (!pin) location.href = '/';
keepAwake();
applyA11y();

/** Klíč žáka ke hře vzniká v telefonu ještě před prvním připojením. Když se při špatné wifi ztratí odpověď serveru,
 *  další pokus pošle stejný klíč a server žáka pozná – nevznikne dvojník. */
function playerToken() {
  let token = null;
  try { token = localStorage.getItem(tokenKey); } catch {}
  if (!token || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
    const b = crypto.getRandomValues(new Uint8Array(18));
    token = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    try { localStorage.setItem(tokenKey, token); } catch {}
  }
  return token;
}

let joining = false; // čekáme na odpověď – opakované ťuknutí na „Připojit“ se neposílá znovu
function join(nick) {
  if (joining) return;
  joining = true;
  socket.emit('player:join', { pin, nick, token: playerToken(), avatar: myAvatar }, (res) => {
    joining = false;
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

/** Výběr avatara: velký náhled a záložky (zvíře, barva, oči, hlava, krk) s náhledy každé volby. onChange dostane nový avatar. */
let avatarTab = 'animal';
function avatarBuilder(initial, onChange) {
  let av = { ...initial };
  const preview = el('div', { class: 'av-preview' });
  const tabs = el('div', { class: 'av-tabs', role: 'tablist' });
  const opts = el('div', { class: 'av-grid' });
  const label = (o) => o[lang()] || o.cs;
  const TABS = [
    ['animal', '🐾', t('av.animal')], ['color', '🎨', t('av.color')], ['eyes', '👀', t('av.eyes')],
    ['acc', '🎩', t('av.acc')], ['neck', '🧣', t('av.neck')],
  ];
  // Každá volba = malý avatar přesně s tou změnou, aby bylo hned vidět, jak bude vypadat.
  const option = (patch, title) => el('button', {
    type: 'button', class: `av-opt${Object.entries(patch).every(([k, v]) => av[k] === v) ? ' on' : ''}`, title, 'aria-label': title,
    onclick: () => set(patch),
  }, avatarEl({ ...av, ...patch }, 52), el('span', {}, title));
  const draw = () => {
    preview.innerHTML = avatarSvg(av, { anim: true });
    tabs.replaceChildren(...TABS.map(([id, ico, name]) => el('button', {
      type: 'button', role: 'tab', class: avatarTab === id ? 'on' : '', 'aria-selected': String(avatarTab === id),
      onclick: () => { avatarTab = id; draw(); },
    }, el('b', {}, ico), name)));
    const items = {
      animal: () => Object.entries(ANIMALS).map(([k, o]) => option({ animal: k }, label(o))),
      color: () => COLORS.map(([c], i) => el('button', {
        type: 'button', class: `av-opt${av.color === i ? ' on' : ''}`, 'aria-label': `${t('av.color')} ${i + 1}`, onclick: () => set({ color: i }),
      }, avatarEl({ ...av, color: i }, 52), el('span', { class: 'av-dot', style: { background: c } }))),
      eyes: () => Object.entries(EYES).map(([k, o]) => option({ eyes: k }, label(o))),
      acc: () => Object.entries(ACCS).map(([k, o]) => option({ acc: k }, label(o))),
      neck: () => Object.entries(NECKS).map(([k, o]) => option({ neck: k }, label(o))),
    };
    opts.replaceChildren(...items[avatarTab]());
  };
  const set = (patch) => {
    av = { ...av, ...patch };
    draw();
    preview.classList.remove('bump');
    void preview.offsetWidth;
    preview.classList.add('bump');
    onChange(av);
  };
  draw();
  return el('div', { class: 'av-builder' },
    el('div', { class: 'av-top' }, preview,
      el('button', { type: 'button', class: 'btn small secondary', onclick: () => set(randomAvatar()) }, `🎲 ${t('av.random')}`)),
    tabs, opts);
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

socket.on('connect', () => { checkSent = true; join(joined ? '' : undefined); });
socket.on('player:kicked', () => { try { localStorage.removeItem(tokenKey); } catch {} joined = false; show(msg('🚪', t('kicked'))); });
socket.on('disconnect', () => { joining = false; toast(t('disconnected'), true); });

socket.on('game:state', (s) => {
  clock.sync(s.serverNow);
  if (s.lang && s.lang !== lang()) { setLang(s.lang); lastKey = ''; }
  state = s;
  if (checkSent) { checkSent = false; resend(s); }
  applyTheme(s.theme, s.look);
  preloadImage(s.nextImage);
  if (s.avatar) myAvatar = s.avatar;
  if (editing && (s.phase !== 'question' || !sameQuestion(s) || !s.canChange)) editing = false;
  $('#hNick').replaceChildren(avatarEl(s.avatar, 28), el('span', {}, s.nick), s.team != null ? el('span', { class: 'team-tag', style: `--tc:${TEAMS[s.team].color}` }, TEAMS[s.team].emoji) : '');
  $('#hScore').textContent = s.mode === 'cafe' ? `${s.score} 🪙` : s.scored ? t('pts', { n: s.score }) : '';
  qaButton(s);
  // Koulovaná: 3D scéna zůstává, mění se jen údaje v HUD.
  if (s.mode === 'snow' && s.phase === 'play' && !s.needsNick) { lastKey = 'play'; return enterSnow(s); }
  exitSnow();
  // Rybaření / kavárna: obrazovka hry zůstává, rozepsaná odpověď se nepřekresluje.
  if (s.mini?.kind && s.phase === 'play' && !s.needsNick) {
    lastKey = 'play';
    return enterMini(s, { screen, socket, answerUI, stopTicker, sfx });
  }
  exitMini();
  if (s.phase === 'lobby') updateLobbyAvatar(s);
  const isOpen = !s.needsNick && s.question?.type === 'open' && (s.phase === 'question' || s.phase === 'results');
  const lobbyKey = s.phase === 'lobby' ? JSON.stringify([s.team, s.teamCounts, (s.others || []).map((x) => [x.id, x.nick, x.team])]) : '';
  const key = isOpen ? `${s.phase}|${s.index}|open`
    : `${s.phase}|${s.index}|${s.answered}|${s.phase === 'question' && editing}|${s.answered ? s.mode : ''}|${s.needsNick}|${lobbyKey}|${s.phase === 'results' ? JSON.stringify(s.stats || '') : ''}|${s.nextAt || ''}|${s.phase === 'end' ? JSON.stringify([s.feedback, s.teamRanking, s.reflect]) : ''}`;
  if (key === lastKey) {
    // Učitel mohl časovač zapnout / vypnout nebo přepnout kvíz ⇄ prezentaci: vyměníme jen pruh času, rozepsaná odpověď zůstane.
    const bar = document.querySelector('.time-bar');
    if (bar && bar.dataset.ends !== String(s.endsAt || '')) bar.replaceWith(timerBar(s));
    if (isOpen) openUpdate?.(s);
    return;
  }
  openUpdate = null;
  lastKey = key;
  render(withA11y(s));
});

// Rozdělaná / odeslaná odpověď: uzly si necháváme, aby „Změnit odpověď“ vrátilo přesně to, co měl žák vyplněné.
let mine = null;      // { index, id, nodes, answer }
let editing = false;  // žák mění už odeslanou odpověď
const unlockAnswer = () => { for (const n of mine?.nodes || []) for (const x of [n, ...n.querySelectorAll('.mq-locked, .mo-locked')]) { x.classList.remove('mq-locked', 'mo-locked'); x.inert = false; } };
const sameQuestion = (s) => mine && mine.index === s.index && mine.id === s.question?.id;

// Odpověď, kterou server ještě nepotvrdil. Když mezitím vypadne spojení (nebo se restartuje server), pošle se po návratu znovu.
let unconfirmed = null;   // { sent, change }
let checkSent = false;
function resend(s) {
  const u = unconfirmed;
  unconfirmed = null;
  if (!u) return;
  if (s.phase === 'question' && sameQuestion(s) && mine === u.sent && (u.change ? s.canChange : !s.answered)) sendAnswer(u.sent.answer, u.change);
}

function sendAnswer(answer, change = editing) {
  const sent = mine;
  if (sent) { sent.answer = answer; unconfirmed = { sent, change }; }
  editing = false;
  if (sent && !socket.connected) return toast(t('sendLater'));
  socket.emit('player:answer', answer, (res) => {
    if (unconfirmed?.sent === sent) unconfirmed = null;
    if (res?.ok) return;
    toast(t('sendFailed'), true);
    if (mine === sent) unlockAnswer();   // ať to žák může zkusit znovu
  });
  if (navigator.vibrate) navigator.vibrate(30);
}

function timerBar(s) {
  if (!s.endsAt) return el('div', { class: 'time-bar', 'data-ends': '' });
  const fill = el('i');
  const num = el('b', { class: 'tb-num' });
  const bar = el('div', { class: 'time-bar', 'data-ends': String(s.endsAt), 'aria-hidden': 'true' }, el('div', { class: 'tb-track' }, fill), num);
  const total = s.endsAt - s.startedAt;
  const tick = () => {
    const left = Math.max(0, s.endsAt - clock.now());
    fill.style.width = `${(left / total) * 100}%`;
    const sec = Math.ceil(left / 1000);
    if (num.textContent !== `${sec} s`) { num.textContent = `${sec} s`; bar.classList.toggle('hurry', sec <= 5); }
    if (left > 0 && (bar.isConnected || !shown)) requestAnimationFrame(tick);
    shown ||= bar.isConnected;
  };
  let shown = false;
  requestAnimationFrame(tick);
  return bar;
}

function questionHeader(s, q) {
  return el('div', {}, el('div', { class: 'center', style: { fontWeight: 600 } }, t('qOf', { i: s.index + 1, n: s.total })),
    s.showOnDevices || q.type === 'pin' ? el('div', { class: 'qtext' }, q.text) : null);
}

function deviceImage(s, q) {
  if (!s.showOnDevices || q.media?.kind !== 'image' || q.type === 'pin' || q.type === 'reveal') return null;
  return el('div', { class: 'media', style: { maxHeight: '28vh' } }, el('img', { src: q.media.url, alt: '', style: { maxHeight: q.media.credit ? '25vh' : '28vh' } }),
    q.media.credit ? creditLine(q.media.credit) : null);
}

// Snímek (třeba z PowerPointu) i na telefonu – hodí se žákům v zadních lavicích.
function deviceSlide(s, q) {
  if (!s.showOnDevices || q.media?.kind !== 'image') return null;
  return el('div', { class: 'device-slide' }, q.full || !q.text ? null : el('div', { class: 'qtext' }, q.text),
    el('img', { src: q.media.url, alt: q.text || '' }), !q.full && q.body ? el('div', { class: 'card slide-text' }, q.body) : null);
}

/** Odesláno: co žák poslal a – dokud otázka běží – možnost to změnit. */
function sentView(s, q) {
  const ans = s.myAnswer ?? (sameQuestion(s) ? mine.answer : null);
  const change = s.canChange ? el('button', { class: 'btn secondary', onclick: () => {
    editing = true;
    lastKey = '';
    render(withA11y(state));
  } }, `✏️ ${t('change')}`) : null;
  return [s.endsAt ? timerBar(s) : null,
    el('div', { class: 'sent-head' }, el('b', {}, `✅ ${t('sent')}`), s.mode === 'quiz' ? el('span', {}, t('waitOthers')) : null),
    q.type === 'wordcloud' || ans == null ? null : reviewCard(q, ans, null, { texts: s.showOnDevices }),
    change, change && s.endsAt && q.points !== 'none' ? el('small', { class: 'center' }, t('change.note')) : null];
}

/** Ovládání odpovědi; při změně odpovědi vrátí tytéž prvky i s tím, co v nich žák měl. */
function answerNodes(s, q) {
  if (editing && sameQuestion(s) && mine.nodes.length && q.type !== 'reveal') { unlockAnswer(); return mine.nodes; }
  mine = { index: s.index, id: q.id, answer: mine && sameQuestion(s) ? mine.answer : null, nodes: answerUI(s, q).flat().filter(Boolean) };
  return mine.nodes;
}

function render(s) {
  const q = s.question;
  screen.classList.toggle('answering', s.phase === 'question' && !s.needsNick && (!s.answered || editing) && !['slide', 'open', 'wordcloud'].includes(q?.type));
  if (s.needsNick && s.phase !== 'end') return show(newNickForm(s));
  switch (s.phase) {
    case 'lobby':
      return show(lobbyView(s));
    case 'preview':
      return show(questionHeader(s, q), deviceImage(s, q), msg('👀', t('getReady'), t('watchScreen')));
    case 'question':
      if (q.type === 'slide') return show(deviceSlide(s, q) || msg('📺', t('watchScreen')));
      if (q.type === 'open') return show(timerBar(s), questionHeader(s, q), deviceImage(s, q), openUI(s, q, true));
      if (s.answered && !editing) {
        const words = s.question?.type === 'wordcloud' && s.myWords?.length
          ? el('div', { class: 'cloud-mine', style: { marginTop: '1em' } }, s.myWords.map((w) => el('span', { class: 'cloud-chip' }, w))) : null;
        return show(...sentView(s, q), words);
      }
      return show(timerBar(s), questionHeader(s, q), ...answerNodes(s, q));
    case 'results':
    case 'leaderboard':
      // Kvíz: kdy přijde další otázka (učitel může odpočet zastavit – pak se neukazuje).
      return show(...[resultView(s)].flat(), s.mode === 'quiz' ? nextCountdown(s, t) : null);
    case 'end':
      return show(endView(s));
  }
}

function optionButtons(q, onPick, { multi = false } = {}) {
  const chosen = new Set();
  const grid = el('div', { class: 'answer-grid' });
  const withText = state.showOnDevices || q.type === 'truefalse' || state.mode === 'snow';
  const buttons = q.options.map((o, i) => {
    const b = el('button', { class: `answer opt-${i}${withText ? ' with-text' : ''}`, onclick: () => {
      if (!multi) {
        buttons.forEach((x, k) => x.classList.toggle('selected', k === i));
        return onPick(i);
      }
      chosen.has(i) ? chosen.delete(i) : chosen.add(i);
      b.classList.toggle('selected', chosen.has(i));
      b.setAttribute('aria-pressed', chosen.has(i));
      sync();
    } }, shapeIcon(i), withText ? optionText(q, i) : null);
    return b;
  });
  grid.append(...buttons);
  if (q.options.length === 2 || q.options.length === 3) grid.style.gridTemplateColumns = '1fr';
  if (!multi) return [grid];
  const hint = el('div', { class: 'center play-hint', 'aria-live': 'polite' });
  const btn = el('button', { class: 'btn big send-btn', onclick: () => chosen.size && onPick([...chosen]) }, t('send'));
  function sync() {
    hint.textContent = chosen.size ? `${t('multi.pick')} ${t('multi.n', { n: chosen.size })}` : t('multi.pick');
    btn.disabled = !chosen.size;
  }
  sync();
  return [hint, grid, btn];
}

function textInput(placeholder, onSend, count = 1) {
  const inputs = [...Array(count)].map((_, i) => el('input', { maxlength: count > 1 ? 30 : 100, placeholder: count > 1 ? `${placeholder} ${i + 1}` : placeholder, autocomplete: 'off', style: { marginBottom: '.5em' } }));
  const btn = el('button', { class: 'btn big', style: { width: '100%' }, disabled: true }, t('send'));
  const form = el('form', { class: 'card text-form', oninput: () => { btn.disabled = !inputs.some((x) => x.value.trim()); }, onsubmit: (e) => {
    e.preventDefault();
    const vals = inputs.map((x) => x.value.trim()).filter(Boolean);
    if (!vals.length) return;
    onSend(vals);
  } }, inputs, btn);
  setTimeout(() => inputs[0].focus(), 50);
  return form;
}

function answerUI(s, q, send = sendAnswer) {
  if (isMath(q.type)) return [deviceImage(s, q), ...mathAnswerUI(q, send)];
  if (isMore(q.type)) return [q.type === 'label' || q.type === 'draw' ? null : deviceImage(s, q), ...moreAnswerUI(q, send, { toast: (m) => toast(m, true) })];
  switch (q.type) {
    case 'choice':
      return [deviceImage(s, q), ...optionButtons(q, send, { multi: q.multi })];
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
      return [deviceImage(s, q), wordcloudUI(s, q)];
    case 'order':
      return orderUI(q, send);
    case 'match':
      return matchUI(q, send);
    case 'pin':
      return pinUI(q, send);
  }
  return [];
}

/** Myšlenková mapa: slova se posílají postupně po jednom; pod polem jsou už poslaná slova a kolik jich ještě jde poslat. */
function wordcloudUI(s, q) {
  const max = q.maxWords || 1;
  const mine = [...(s.myWords || [])];
  const input = el('input', { maxlength: 30, placeholder: t('wordPh'), autocomplete: 'off', enterkeyhint: 'send', class: 'cloud-input' });
  const btn = el('button', { class: 'btn big' }, t('send'));
  const info = el('div', { class: 'cloud-info' });
  const chips = el('div', { class: 'cloud-mine' });
  const draw = () => {
    info.textContent = max > 1 ? tn('cloud.left', max - mine.length) : t('cloud.one');
    chips.replaceChildren(...(mine.length ? [el('span', { class: 'muted-light' }, t('cloud.mine')), ...mine.map((w) => el('span', { class: 'cloud-chip' }, w))] : []));
  };
  draw();
  const form = el('form', { class: 'card cloud-form', onsubmit: (e) => {
    e.preventDefault();
    const w = input.value.trim();
    if (!w || btn.disabled) return;
    btn.disabled = true;
    socket.emit('player:answer', [w], (res) => {
      btn.disabled = false;
      if (res?.error === 'dup') { toast(t('cloud.dup'), true); input.select(); return; }
      if (!res?.ok) return toast(t('sendFailed'), true);
      navigator.vibrate?.(30);
      mine.push(w);
      input.value = '';
      draw();
      chips.lastChild?.classList.add('new');
      input.focus();
    });
  } }, el('div', { class: 'cloud-row' }, input, btn), info);
  setTimeout(() => input.focus(), 50);
  return el('div', { class: 'cloud-answer' }, form, chips);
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

/** Řazení: položku jde přetáhnout prstem, nebo posunout šipkami. */
function orderUI(q, send) {
  const list = el('div', { class: 'order-list' });
  // Zamíchané pořadí nikdy není správné – odeslat jde, až žák něco přesune.
  const btn = el('button', { class: 'btn big send-btn', disabled: true, onclick: () => send([...list.children].map((n) => Number(n.dataset.i))) }, t('order.confirm'));
  const number = () => [...list.children].forEach((n, pos, all) => {
    n.querySelector('.n').textContent = pos + 1;
    const [up, down] = n.querySelectorAll('.mv button');
    up.disabled = pos === 0;
    down.disabled = pos === all.length - 1;
  });
  // Přesouvají se sousedé kolem položky, ne ona sama – tažený prvek nesmí na iPadu opustit stránku.
  const moved = () => { btn.disabled = false; number(); navigator.vibrate?.(10); };
  const up = (n) => { if (n.previousElementSibling) { n.after(n.previousElementSibling); moved(); } };
  const down = (n) => { if (n.nextElementSibling) { n.before(n.nextElementSibling); moved(); } };
  list.append(...q.items.map((it) => {
    const row = el('div', { class: 'order-item', 'data-i': it.i }, el('span', { class: 'n' }), el('span', { class: 'order-text' }, it.text),
      el('span', { class: 'mv' }, el('button', { type: 'button', 'aria-label': `▲ ${it.text}`, onclick: () => up(row) }, '▲'),
        el('button', { type: 'button', 'aria-label': `▼ ${it.text}`, onclick: () => down(row) }, '▼')));
    let grab = 0;
    dragItem(row, {
      skip: '.mv',
      start: (x, y) => { grab = y - row.getBoundingClientRect().top; },
      move: (x, y) => {
        const place = () => { row.style.transform = ''; row.style.transform = `translateY(${y - grab - row.getBoundingClientRect().top}px)`; };
        const mid = (n) => { const r = n.getBoundingClientRect(); return r.top + r.height / 2; };
        const my = y - grab + row.offsetHeight / 2;
        while (row.previousElementSibling && my < mid(row.previousElementSibling)) up(row);
        while (row.nextElementSibling && my > mid(row.nextElementSibling)) down(row);
        place();
      },
      end: () => { row.style.transform = ''; },
    });
    return row;
  }));
  number();
  return [el('div', { class: 'center play-hint' }, t('order.hint')), list, btn];
}

/**
 * Spojování: položku vlevo spojím s dvojicí vpravo klepnutím (vlevo, pak vpravo) nebo přetažením jedné na druhou.
 * Spojené dvojice propojí barevný řetěz s číslem; klepnutím na řetěz (nebo na ✕) se spojení zruší.
 * Odesílá se index pravé položky (původní) pro každou levou.
 */
const SVG_NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => { const n = document.createElementNS(SVG_NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
const chainPath = (a, b) => { const dx = Math.max(30, (b.x - a.x) / 2); return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`; };

function matchUI(q, send) {
  const link = q.left.map(() => null);     // link[levá] = pozice v q.right
  let sel = 0;
  const wrap = el('div', { class: 'match-wrap' });
  const grid = el('div', { class: 'match-grid' });
  const svg = svgEl('svg', { class: 'match-chains', 'aria-hidden': 'true' });
  const cuts = el('div', { class: 'match-cuts' });
  wrap.append(grid, svg, cuts);
  // Odpověď: pro každou dvojici (podle původního indexu levé strany) původní index přiřazené pravé strany.
  const answer = () => { const a = q.left.map(() => -1); link.forEach((j, k) => { a[q.left[k].i] = q.right[j].i; }); return a; };
  const btn = el('button', { class: 'btn big send-btn', disabled: true, onclick: () => send(answer()) }, t('match.confirm'));
  const face = (it) => [it.img ? el('img', { src: it.img, alt: '', draggable: 'false', onload: () => chains() }) : null, it.text ? el('span', {}, it.text) : null];
  // Popisek pro čtečky obrazovky: text položky, u samotného obrázku „obrázek N“, a číslo dvojice, je-li spojená.
  const label = (it, n, pair) => `${it.text || t('match.img', { n: n + 1 })}${pair >= 0 ? ` – ${t('match.pair', { n: pair + 1 })}` : ''}`;
  const leftOf = (j) => link.indexOf(j);
  const connect = (i, j) => {
    const prev = leftOf(j);
    if (prev >= 0) link[prev] = null;
    link[i] = j;
    const next = link.findIndex((x, k) => x == null && k !== i);
    sel = next >= 0 ? next : null;
    navigator.vibrate?.(15);
    draw();
  };
  const unlink = (i) => { link[i] = null; sel = i; draw(); };

  // Řetězy mezi spojenými položkami (SVG přes mřížku) + tlačítko ✕ uprostřed každého.
  const items = () => ({ L: [...grid.querySelectorAll('.match-item[data-side=L]')], R: [...grid.querySelectorAll('.match-item[data-side=R]')] });
  const anchor = (node, side) => {
    const w = wrap.getBoundingClientRect(), r = node.getBoundingClientRect();
    return { x: (side === 'L' ? r.right : r.left) - w.left, y: r.top + r.height / 2 - w.top };
  };
  function chains() {
    const { L, R } = items();
    const w = wrap.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${w.width} ${w.height}`);
    svg.replaceChildren();
    cuts.replaceChildren();
    link.forEach((j, i) => {
      if (j == null || !L[i] || !R[j]) return;
      const a = anchor(L[i], 'L'), b = anchor(R[j], 'R'), d = chainPath(a, b);
      const g = svgEl('g', { class: `chain m-${i}` });
      const hit = svgEl('path', { d, class: 'chain-hit' });
      hit.addEventListener('click', () => unlink(i));
      g.append(svgEl('path', { d, class: 'chain-links' }), svgEl('path', { d, class: 'chain-holes' }), hit,
        svgEl('circle', { cx: a.x, cy: a.y, r: 6, class: 'chain-end' }), svgEl('circle', { cx: b.x, cy: b.y, r: 6, class: 'chain-end' }));
      svg.append(g);
      // ✕ na řetězu – u každé dvojice jinde po délce, aby se u křížících se řetězů nepřekrývaly.
      const at = hit.getPointAtLength(hit.getTotalLength() * [0.5, 0.3, 0.7, 0.4, 0.6, 0.22][i % 6]);
      cuts.append(el('button', { type: 'button', class: `match-cut m-${i}`, style: `left:${at.x}px;top:${at.y}px`,
        'aria-label': t('match.unlink', { n: i + 1 }), onclick: () => unlink(i) }, '✕'));
    });
  }

  // Přetahování: z levé položky na pravou (nebo naopak); během tahu vede k prstu „natahovaný“ řetěz.
  let drag = null, justDragged = false;
  const itemAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('.match-item');
  function onDown(e) {
    const node = e.currentTarget;
    drag = { node, side: node.dataset.side, idx: Number(node.dataset.idx), x: e.clientX, y: e.clientY, moved: false, line: null, over: null };
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }
  function onMove(e) {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    e.preventDefault();
    if (!drag.moved) {
      drag.moved = true;
      drag.node.classList.add('dragging');
      const color = drag.side === 'L' ? `m-${drag.idx}` : link.includes(drag.idx) ? `m-${leftOf(drag.idx)}` : 'm-new';
      drag.line = svgEl('g', { class: `chain chain-live ${color}` });
      drag.line.append(svgEl('path', { class: 'chain-links' }), svgEl('path', { class: 'chain-holes' }));
      svg.append(drag.line);
    }
    const w = wrap.getBoundingClientRect();
    const a = anchor(drag.node, drag.side), p = { x: e.clientX - w.left, y: e.clientY - w.top };
    const d = drag.side === 'L' ? chainPath(a, p) : chainPath(p, a);
    for (const path of drag.line.children) path.setAttribute('d', d);
    const over = itemAt(e.clientX, e.clientY);
    const target = over && over.dataset.side !== drag.side ? over : null;
    if (target !== drag.over) { drag.over?.classList.remove('drop'); target?.classList.add('drop'); drag.over = target; }
  }
  function onUp() {
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    if (!drag) return;
    const d = drag;
    drag = null;
    d.node.classList.remove('dragging');
    d.over?.classList.remove('drop');
    d.line?.remove();
    if (!d.moved) return;
    justDragged = true;
    setTimeout(() => { justDragged = false; });
    if (d.over) {
      const o = Number(d.over.dataset.idx);
      d.side === 'L' ? connect(d.idx, o) : connect(o, d.idx);
    }
  }
  wrap.addEventListener('pointermove', onMove);

  const item = (side, idx, it, pair, extra, onTap) => {
    const n = el('button', {
      type: 'button', class: `match-item${pair >= 0 ? ` linked m-${pair}` : ''}${extra}`, 'data-side': side, 'data-idx': idx,
      'aria-label': label(it, idx, pair), onclick: () => { if (!justDragged) onTap(); },
    }, pair >= 0 ? el('b', { class: 'match-n' }, pair + 1) : null, ...face(it));
    n.addEventListener('pointerdown', onDown);
    return n;
  };
  function draw() {
    grid.replaceChildren(
      el('div', { class: 'match-col' }, q.left.map((it, i) => item('L', i, it, link[i] != null ? i : -1, sel === i ? ' sel' : '',
        () => { if (link[i] != null) link[i] = null; sel = i; draw(); }))),
      el('div', { class: 'match-col' }, q.right.map((it, j) => {
        const i = leftOf(j);
        return item('R', j, it, i, '', () => {
          if (sel != null) connect(sel, j);
          else if (i >= 0) unlink(i);
        });
      })));
    const left = link.filter((x) => x == null).length;
    btn.disabled = left > 0;
    btn.textContent = left ? t('match.left', { n: left }) : t('match.confirm');
    grid.classList.toggle('first', left === link.length);   // než spojí první dvojici, pravá strana napovídá
    requestAnimationFrame(chains);
  }
  new ResizeObserver(() => chains()).observe(wrap);
  draw();
  return [el('div', { class: 'center play-hint' }, t('match.tap')), wrap, btn];
}

/** Špendlík: místo jde doladit tažením; nad prstem je lupa, protože prst cíl zakrývá. */
function pinUI(q, send) {
  let pos = null;
  const img = el('img', { src: q.media?.url, alt: '', draggable: 'false' });
  const dot = el('div', { class: 'pin-dot mine hidden' });
  const zoomImg = el('img', { src: q.media?.url, alt: '' });
  const loupe = el('div', { class: 'pin-loupe hidden', 'aria-hidden': 'true' }, zoomImg, el('i'));
  const btn = el('button', { class: 'btn big send-btn', disabled: true, onclick: () => pos && send(pos) }, t('pin.confirm'));
  const wrap = el('div', { class: 'pin-wrap pin-big-pic' }, img, dot, loupe);
  // Obrázek co největší, ale tak, aby se vešel i s tlačítkem.
  img.addEventListener('load', () => wrap.style.setProperty('--ar', img.naturalWidth / img.naturalHeight || 1));
  const ZOOM = 2.2, SIZE = 124;
  const set = (e) => {
    const r = img.getBoundingClientRect();
    const x = Math.min(r.width, Math.max(0, e.clientX - r.left)), y = Math.min(r.height, Math.max(0, e.clientY - r.top));
    pos = { x: (x / r.width) * 100, y: (y / r.height) * 100 };
    Object.assign(dot.style, { left: `${pos.x}%`, top: `${pos.y}%` });
    dot.classList.remove('hidden');
    btn.disabled = false;
    // U horního okraje displeje se lupa překlopí pod prst.
    const above = e.clientY > SIZE + 50;
    Object.assign(loupe.style, { left: `${x}px`, top: `${y + (above ? -SIZE / 2 - 42 : SIZE / 2 + 42)}px` });
    Object.assign(zoomImg.style, { width: `${r.width * ZOOM}px`, height: `${r.height * ZOOM}px`, left: `${SIZE / 2 - x * ZOOM}px`, top: `${SIZE / 2 - y * ZOOM}px` });
  };
  const show = (on) => { loupe.classList.toggle('hidden', !on); dot.classList.toggle('ghost', on); };
  let down = false;
  wrap.addEventListener('pointerdown', (e) => { e.preventDefault(); down = true; try { wrap.setPointerCapture(e.pointerId); } catch {} set(e); show(true); });
  wrap.addEventListener('pointermove', (e) => { if (down) set(e); });
  for (const ev of ['pointerup', 'pointercancel']) wrap.addEventListener(ev, () => { down = false; show(false); });
  return [el('div', { class: 'center play-hint' }, t('pin.tap')), el('div', { class: 'center' }, wrap), btn];
}

function teamLine(s) {
  const mine = s.teamRanking?.find((x) => x.id === s.team);
  return mine ? el('div', { style: { marginTop: '.4em', fontSize: '.65em' } }, t('res.team', { team: teamName(s.team, lang()), rank: mine.rank, n: s.teamRanking.length })) : null;
}

/** Uznaná odpověď s překlepem nebo bez háčků: ukázat, jak se to píše správně. */
function spellNote(q, r, s) {
  const sp = typeof r.answer === 'string' && s.solution?.accepted ? spelling(r.answer, s.solution.accepted) : null;
  return sp && !sp.exact && !/\d/.test(sp.best) ? el('div', { class: 'spell-note' }, t('res.spell', { t: sp.best })) : null;
}

function resultView(s) {
  const q = s.question;
  const r = s.result || {};
  const rank = s.rank ? el('div', { style: { marginTop: '1em', fontSize: '.7em' } }, t('res.rank', { rank: s.rank, n: s.playerCount }), teamLine(s)) : null;
  const pts = (n) => (n ? el('div', {}, `+${t('pts', { n })}`) : null);
  if (q.type === 'wordcloud') {
    return el('div', {}, el('div', { class: 'qtext', style: { marginBottom: '.5em' } }, q.text),
      s.stats?.cloudHidden ? msg('🙈', t('res.thanks'), t('res.cloudHidden')) : renderWordcloud(s.stats?.words));
  }
  if (q.type === 'open') return el('div', {}, el('div', { class: 'qtext', style: { marginBottom: '.5em' } }, q.text), openUI(s, q, false));
  if (r.correct == null && !r.missed) return el('div', { class: 'result-neutral big-msg' }, el('span', { class: 'icon' }, '🙌'), t('res.thanks'), rank);
  // Kdo neodpověděl nebo měl chybu, uvidí pod výsledkem svou odpověď a správné řešení.
  const review = r.correct ? null : reviewCard(q, r.missed ? null : r.answer, s.solution);
  if (r.missed) return [el('div', { class: 'result-neutral big-msg compact' }, el('span', { class: 'icon' }, '⌛'), t('res.missed'), rank), review];
  if (r.correct) return el('div', { class: 'result-ok big-msg' }, el('span', { class: 'icon' }, '🎉'), t('res.correct'), pts(r.points), spellNote(q, r, s), rank);
  if (r.points > 0) return [el('div', { class: 'result-neutral big-msg compact' }, el('span', { class: 'icon' }, '👍'), t('res.partial'), pts(r.points), rank), review];
  return [el('div', { class: 'result-bad big-msg compact' }, el('span', { class: 'icon' }, '😬'), t('res.wrong'), rank), review];
}

/** Společný tablet: zapomene přezdívku, avatara i klíč ke hře (a odhlásí školní účet), další žák začíná od zadání PINu. */
function newPupilDialog(s) {
  const dlg = el('dialog', { class: 'av-dlg' },
    el('h2', {}, t('new.title')),
    el('p', {}, t(s.scored ? 'new.info' : 'new.infoPlain', { nick: s.nick }), s.account ? ` ${t('new.logout')}` : ''),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em' } },
      el('button', { class: 'btn secondary', type: 'button', onclick: () => dlg.close() }, t('new.cancel')),
      el('button', { class: 'btn', type: 'button', onclick: (e) => {
        e.currentTarget.disabled = true;
        const go = () => {
          try {
            for (const k of Object.keys(localStorage)) if (/^kvz:(\d{6}|nick|avatar|a11y|qzoom)$/.test(k)) localStorage.removeItem(k);
          } catch {}
          location.replace(s.account ? '/auth/logout' : '/');
        };
        // Server žáka vyřadí z případné další hry pod stejným PINem. Bez spojení se nečeká.
        socket.timeout(1000).emit('player:leave', null, go);
      } }, t('new.go'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

function endView(s) {
  const me = el('div', { class: 'av-big' }, avatarEl(s.avatar, '100%', { anim: true }));
  // Učitel může pokračovat další aktivitou pod stejným PINem – žák pak rovnou naskočí do čekárny.
  const stay = el('div', { class: 'muted center', style: { fontSize: '.9em', marginTop: '.4em' } }, t('end.stay'));
  // Přihlášený školním účtem: výsledek a chyby se uložily do „Můj pokrok“.
  const progress = s.account ? el('a', { class: 'btn secondary', href: '/pokrok', target: '_blank', style: { marginTop: '.6em' } }, t('end.progress')) : null;
  // Pod 90 % se žák nejdřív zamyslí nad sebou (sebehodnocení pro učitele), teprve pak hodnotí kvíz.
  const fbCard = s.feedback ? (s.feedback.sent ? el('div', { class: 'card fb-card' }, el('b', {}, t('fb.thanks'))) : feedbackForm()) : null;
  const fb = [progress, s.reflect && !s.reflect.done ? reflectionForm(s.reflect) : fbCard, stay,
    el('button', { class: 'btn secondary new-pupil', type: 'button', onclick: () => newPupilDialog(s) }, t('new.btn'))];
  if (!s.scored) return el('div', { class: 'lobby-me' }, me, msg('👋', t('end'), t('end.thanks')), fb);
  const mineTeam = s.teamRanking?.find((x) => x.id === s.team);
  const teamBox = mineTeam ? el('div', { class: 'card center', style: { width: '100%', borderTop: `8px solid ${TEAMS[s.team].color}` } },
    el('div', { style: { fontSize: '2em' } }, ['🥇', '🥈', '🥉'][mineTeam.rank - 1] || '🏁'),
    el('b', {}, t('end.team', { team: teamName(s.team, lang()), rank: mineTeam.rank }))) : null;
  const snowBox = s.snow ? el('div', { class: 'card center', style: { width: '100%' } },
    el('b', {}, t('snow.stats', { h: s.snow.hits, f: s.snow.freezes, c: s.snow.correct }))) : null;
  if (s.mode === 'snow') return el('div', { class: 'lobby-me' }, me, teamBox, msg('❄️', t('end.game'), t('end.total', { n: s.score })), snowBox, fb);
  const medal = ['🥇', '🥈', '🥉'][s.rank - 1] || '🏁';
  return el('div', { class: 'lobby-me' }, me,
    msg(medal, s.rank ? t('end.place', { n: s.rank, rank: s.rank }) : t('end.game'), t('end.total', { n: s.score })), teamBox, fb);
}

/** Sebehodnocení: co zlepšit, čemu nerozumím, otázka učiteli. Učitel ho uvidí i se jménem (aby mohl pomoct). */
function reflectionForm(r) {
  const area = (ph) => el('textarea', { maxlength: 500, rows: 2, placeholder: ph });
  const fields = { improve: area(t('rf.ph1')), unclear: area(t('rf.ph2')), question: area(t('rf.ph3')) };
  const send = (data, btn) => {
    btn.disabled = true;
    socket.emit('player:reflect', data, (res) => {
      if (res?.ok) { if (Object.values(data).some(Boolean)) toast(t('rf.thanks')); return; }
      btn.disabled = false;
      toast(res?.error || t('sendFailed'), true);
    });
  };
  const sendBtn = el('button', { class: 'btn big', style: { width: '100%', marginTop: '.6em' }, disabled: true,
    onclick: () => send(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.value.trim()])), sendBtn) }, t('rf.send'));
  for (const f of Object.values(fields)) f.oninput = () => { sendBtn.disabled = !Object.values(fields).some((x) => x.value.trim()); };
  const skipBtn = el('button', { class: 'btn ghost small', style: { width: '100%', marginTop: '.4em' }, onclick: () => send({}, skipBtn) }, t('rf.skip'));
  return el('div', { class: 'card fb-card rf-card' },
    el('h3', {}, t('rf.title')),
    el('div', { class: 'rf-pct' }, t('rf.pct', { n: r.pct })),
    el('label', {}, t('rf.improve')), fields.improve,
    el('label', {}, t('rf.unclear')), fields.unclear,
    el('label', {}, t('rf.question')), fields.question,
    el('div', { class: 'muted', style: { fontSize: '.82em', marginTop: '.5em' } }, t('rf.note')),
    sendBtn, skipBtn);
}

// Zpětná vazba učiteli: smajlík 1–5 a nepovinný vzkaz.
const FACES = ['😞', '🙁', '😐', '🙂', '😍'];
function feedbackForm() {
  let rating = 0;
  const label = el('div', { class: 'fb-label' }, t('fb.pick'));
  const text = el('textarea', { maxlength: 500, rows: 3, placeholder: t('fb.placeholder') });
  const hint = el('div', { class: 'fb-specific' }, t('fb.specific'));
  let warned = false;
  const sendBtn = el('button', { class: 'btn big', style: { width: '100%', marginTop: '.6em' }, disabled: true, onclick: () => {
    // Vzkaz typu „dobrý“ nebo „nuda“ nepomůže – jednou upozorníme, napodruhé už se odešle.
    const words = text.value.trim().split(/\s+/).filter(Boolean).length;
    if (words && words < 3 && !warned) {
      warned = true;
      hint.textContent = t('fb.tooShort');
      hint.classList.add('warn');
      text.focus();
      return;
    }
    sendBtn.disabled = true;
    socket.emit('player:feedback', { rating, text: text.value }, (r) => {
      if (r?.ok) return;
      sendBtn.disabled = false;
      toast(r?.error || t('sendFailed'), true);
    });
  } }, t('fb.send'));
  const faces = FACES.map((f, i) => el('button', { type: 'button', class: 'fb-face', 'aria-label': t(`fb.${i + 1}`), title: t(`fb.${i + 1}`), onclick: () => {
    rating = i + 1;
    faces.forEach((b, j) => b.classList.toggle('on', j === i));
    label.textContent = t(`fb.${i + 1}`);
    sendBtn.disabled = false;
  } }, f));
  return el('div', { class: 'card fb-card' }, el('h3', {}, t('fb.title')), el('div', { class: 'fb-warn' }, t('fb.warn')),
    el('div', { class: 'muted', style: { fontSize: '.85em' } }, t('fb.private')),
    el('div', { class: 'fb-faces' }, faces), label, hint, text, sendBtn);
}

/* ---------- Lobby: šatna, reakce, koulovačka, výběr týmu ---------- */
const REACTIONS = ['👋', '😂', '🔥', '❤️', '👍', '😮', '🥶', '🎉'];
let lobbyTab = 'fun';
let avatarTimer = null;

function lobbyView(s) {
  // V šatně je avatar velký ve skříni – druhý nahoře by jen odsunul volby dolů.
  const head = el('div', { class: 'lobby-me' },
    lobbyTab === 'wardrobe' ? null : el('div', { class: 'av-big', style: { width: 'min(140px, 36vw, 20dvh)' } }, avatarEl(s.avatar, '100%', { anim: true })),
    el('div', { class: 'big-msg', style: { fontSize: '1.35em' } }, t('lobby.in'),
      el('div', { style: { fontSize: '.6em', fontWeight: 600, marginTop: '.4em' } }, s.mode === 'snow' ? t('lobby.waitSnow') : t('lobby.wait'))));

  let teamBox = null;
  if (s.teams && s.teamPick === 'self') {
    teamBox = el('div', {}, el('div', { class: 'center', style: { fontWeight: 800, marginBottom: '.4em' } }, s.team == null ? t('lobby.pickTeam') : t('lobby.yourTeam')),
      el('div', { class: 'team-pick' }, [...Array(s.teams)].map((_, i) => el('button', {
        class: s.team === i ? 'on' : '', style: `--tc:${TEAMS[i].color}`,
        onclick: () => socket.emit('player:team', i),
      }, teamName(i, lang()), el('small', {}, tn('lobby.members', s.teamCounts?.[i] ?? 0))))));
  } else if (s.teams && s.team != null) {
    teamBox = el('div', { class: 'center' }, el('span', { class: 'team-tag', style: `--tc:${TEAMS[s.team].color};font-size:1.2em;padding:.3em 1em` }, `${t('lobby.yourTeam')} ${teamName(s.team, lang())}`));
  }

  const tab = (id, label) => el('button', { class: lobbyTab === id ? 'on' : '', onclick: () => { lobbyTab = id; lastKey = ''; render(state); } }, label);
  let body;
  if (lobbyTab === 'wardrobe') {
    body = el('div', { class: 'wardrobe' }, avatarBuilder(myAvatar, (av) => {
      myAvatar = av;
      store.set('kvz:avatar', av);
      // Projektor se aktualizuje hned, ale bez zahlcení sítě při rychlém klikání.
      clearTimeout(avatarTimer);
      avatarTimer = setTimeout(() => socket.emit('player:avatar', myAvatar), 250);
    }));
  } else {
    const others = s.others || [];
    body = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '.8em' } },
      el('div', { class: 'react-row' }, REACTIONS.map((e) => el('button', { type: 'button', 'aria-label': e, onclick: () => { socket.emit('player:react', e); navigator.vibrate?.(15); } }, e))),
      el('div', { class: 'center', style: { fontWeight: 700 } }, others.length ? t('lobby.throw') : t('lobby.alone')),
      others.length ? el('div', { class: 'target-grid' }, others.map((o) => el('button', { type: 'button', onclick: () => {
        socket.emit('player:snowball', o.id);
        navigator.vibrate?.(20);
      } }, avatarEl(o.avatar, 48), el('span', {}, o.nick)))) : null);
  }
  return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '1em' } }, head, teamBox,
    el('div', { class: 'lobby-tabs' }, tab('fun', `❄️ ${t('lobby.tabFun')}`), tab('wardrobe', `🎨 ${t('lobby.tabWardrobe')}`)), body);
}

/** V lobby se při změně avatara překreslí jen náhled (šatna zůstane otevřená). */
function updateLobbyAvatar(s) {
  const box = screen.querySelector('.lobby-me .av-big');
  if (box && box.dataset.av !== JSON.stringify(s.avatar)) {
    box.dataset.av = JSON.stringify(s.avatar);
    box.replaceChildren(avatarEl(s.avatar, '100%', { anim: true }));
  }
}

socket.on('player:splat', ({ from } = {}) => {
  navigator.vibrate?.([40, 30, 60]);
  const fx = el('div', { class: 'splat-screen', style: `--x:${20 + Math.random() * 60}%;--y:${25 + Math.random() * 40}%` }, `❄️ ${t('lobby.hitBy', { nick: from })}`);
  document.body.append(fx);
  setTimeout(() => fx.remove(), 1500);
});

/* ---------- Dotazy žáků (Q&A) ---------- */
let qaDraw = null;
function qaButton(s) {
  let b = $('#qaFab');
  if (!s.qa || s.mode === 'snow' || s.phase === 'end' || s.needsNick) { b?.remove(); return; }
  if (!b) { b = el('button', { id: 'qaFab', class: 'qa-fab', type: 'button', onclick: openQa }); document.body.append(b); }
  b.textContent = `❓ ${t('qa.button')}`;
  qaDraw?.(s);
}

function openQa() {
  const input = el('textarea', { maxlength: 300, rows: 3, placeholder: t('qa.ph') });
  const info = el('div', { class: 'muted', style: { fontSize: '.85em' } });
  const list = el('div', { class: 'qa-list' });
  const sendBtn = el('button', { class: 'btn', style: { width: '100%', marginTop: '.4em' } }, t('qa.send'));
  const form = el('form', { onsubmit: (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    sendBtn.disabled = true;
    socket.emit('player:ask', text, (r) => {
      sendBtn.disabled = false;
      if (r?.ok) { input.value = ''; toast(t('qa.sent')); return; }
      toast(t(`qa.err.${r?.error}`) || t('sendFailed'), true);
    });
  } }, input, info, sendBtn);
  const STATUS = { pending: t('qa.pending'), answered: t('qa.answered') };
  qaDraw = (s) => {
    const qa = s.qa;
    if (!qa) return;
    info.textContent = tn('qa.left', qa.left);
    form.classList.toggle('hidden', qa.left <= 0);
    const items = [...qa.items].sort((a, b) => (a.status === 'answered') - (b.status === 'answered') || b.votes - a.votes);
    list.replaceChildren(...(items.length ? items.map((x) => el('div', { class: `qa-item ${x.status}` },
      el('div', { class: 'qa-text' }, x.text),
      el('div', { class: 'qa-foot' },
        x.mine ? el('span', { class: 'badge' }, t('open.you')) : null,
        STATUS[x.status] ? el('span', { class: 'muted' }, STATUS[x.status]) : null,
        el('span', { style: { flex: 1 } }),
        el('button', { class: `vote${x.voted ? ' voted' : ''}`, disabled: x.mine || x.status !== 'visible', onclick: () => socket.emit('player:qaVote', x.id) }, `👍 ${x.votes}`))))
      : [el('p', { class: 'muted center' }, t('qa.none'))]));
  };
  const dlg = el('dialog', { class: 'qa-dlg' }, el('h2', {}, `❓ ${t('qa.title')}`), el('p', { class: 'muted', style: { marginTop: 0 } }, t('qa.hint')), form,
    el('h3', { style: { marginTop: '1em' } }, t('qa.list')), list,
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em' } }, el('button', { class: 'btn ghost', onclick: () => dlg.close() }, t('av.done'))));
  dlg.addEventListener('close', () => { qaDraw = null; dlg.remove(); });
  document.body.append(dlg);
  qaDraw(state);
  dlg.showModal();
}

/* ---------- Berounská koulovaná ---------- */
let snowUi = null;
const fmtClock = (ms) => { const sec = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };

async function enterSnow(s) {
  if (snowUi) return updateSnowHud(s);
  stopTicker();
  screen.replaceChildren();
  const stage = el('div', { class: 'snow-stage' });
  const hud = el('div', { class: 'snow-hud' });
  stage.append(hud);
  document.body.append(stage);
  document.body.classList.add('snow-on');
  const ui = snowUi = {
    stage, hud, scene: null, pose: null, input: { x: 0, y: 0 }, keys: new Set(), frozen: false, quizOpen: false,
    lastSend: 0, roster: new Map(), scores: [], feed: [], alive: true, arena: getArena(s.snow?.arena),
  };
  ui.top = el('div', { class: 'snow-top' });
  ui.timer = el('span', { class: 'snow-timer' });
  ui.hp = el('div', { class: 'snow-hp' });
  ui.kill = el('div', { class: 'snow-kill' });
  ui.hideTag = el('div', { class: 'snow-hidden hidden' }, t('snow.hidden'));
  ui.msg = el('div', { class: 'snow-msg hidden' });
  ui.knob = el('i');
  ui.stick = el('div', { class: 'snow-stick' }, ui.knob);
  ui.throwBtn = el('button', { class: 'snow-throw', type: 'button' });
  ui.ammoBtn = el('button', { class: 'snow-ammo-btn', type: 'button', onclick: () => openSnowQuiz() });
  ui.frost = el('div', { class: 'snow-frozen hidden' });
  ui.powerBtn = el('button', { class: 'snow-power', type: 'button' });
  ui.dashBtn = el('button', { class: 'snow-dash', type: 'button', title: t('snow.dash') }, '🌀');
  ui.slowTag = el('div', { class: 'snow-slow hidden' }, t('snow.slowed'));
  ui.flagTag = el('div', { class: 'snow-flag-tag hidden' }, t('snow.flagCarry'));
  hud.append(ui.top, ui.hp, ui.hideTag, ui.slowTag, ui.flagTag, ui.kill, ui.msg, ui.frost, ui.stick, ui.ammoBtn, ui.powerBtn, ui.dashBtn, ui.throwBtn);
  setupSnowControls(ui);
  updateSnowHud(s);
  showSnowMsg(s.snow?.ctf ? t('snow.startCtf') : t('snow.start'), s.snow?.ctf ? 5000 : 3500);

  const { SnowScene } = await import('./snow3d.js');
  if (snowUi !== ui) return;
  ui.scene = new SnowScene(stage, { teams: s.teams, arena: ui.arena, ctf: Boolean(s.snow?.ctf) });
  ui.scene.setMe(s.snow.n);
  socket.emit('snow:hello', null, (r) => r?.roster && setSnowRoster(r.roster));
  let last = performance.now();
  const loop = (nowT) => {
    if (!ui.alive) return;
    const dt = Math.min(0.05, (nowT - last) / 1000);
    last = nowT;
    snowStep(ui, dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

function exitSnow() {
  if (!snowUi) return;
  snowUi.alive = false;
  snowUi.scene?.dispose();
  snowUi.stage.remove();
  document.body.classList.remove('snow-on');
  snowUi = null;
}

function setSnowRoster(list) {
  if (!snowUi) return;
  snowUi.roster = new Map(list.map((x) => [x.n, x]));
  snowUi.scene?.setRoster(list);
}

function showSnowMsg(text, ms = 1800) {
  if (!snowUi) return;
  snowUi.msg.textContent = text;
  snowUi.msg.classList.remove('hidden');
  clearTimeout(snowUi.msgTimer);
  snowUi.msgTimer = setTimeout(() => snowUi?.msg.classList.add('hidden'), ms);
}

function updateSnowHud(s) {
  const ui = snowUi;
  const info = s.snow || {};
  ui.info = info;
  ui.team = s.team;
  ui.endsAt = info.endsAt;
  if (s.teams) {
    const scores = ui.scores.length ? ui.scores : Array.from({ length: s.teams }, () => 0);
    ui.top.replaceChildren(...scores.map((v, i) => el('span', { class: `snow-score${i === s.team ? ' mine' : ''}`, style: `--tc:${TEAMS[i].color}` }, `${TEAMS[i].emoji} ${v}`)), ui.timer);
  } else {
    // Všichni proti všem: vlastní body a pořadí místo skóre týmů.
    ui.top.replaceChildren(el('span', { class: 'snow-score mine', style: '--tc:#5b3df5' }, `⭐ ${t('pts', { n: s.score ?? 0 })}`),
      info.rank ? el('span', { class: 'snow-score', style: '--tc:#1d1b2e' }, t('snow.rank', { rank: info.rank, n: info.players })) : '', ui.timer);
  }
  ui.hp.textContent = `${'❤️'.repeat(Math.max(0, info.hp ?? 3))}${'🤍'.repeat(Math.max(0, (info.maxHp ?? 3) - (info.hp ?? 3)))}`;
  const ammo = info.ammo ?? 0;
  ui.throwBtn.classList.toggle('empty', ammo <= 0);
  ui.throwBtn.replaceChildren(el('b', {}, '❄️'), ammo > 0 ? `${ammo}×` : '0');
  ui.ammoBtn.textContent = `📚 ${t('snow.getBalls', { n: info.perAnswer ?? 3 })}`;
  ui.ammoBtn.classList.toggle('pulse', ammo <= 0);
  ui.stick.style.borderColor = TEAMS[s.team]?.color || '';
  // Speciální koule (za sérii správných odpovědí): ikona k hodu, jinak postup série „🔥 2/3“.
  ui.powerBtn.classList.toggle('ready', Boolean(info.power));
  ui.powerBtn.replaceChildren(info.power ? el('b', {}, POWERS[info.power]) : `🔥 ${(info.streak ?? 0) % (info.streakNeed ?? 3)}/${info.streakNeed ?? 3}`);
  ui.powerBtn.title = info.power ? t(`snow.power.${info.power}`) : t('snow.streakHint', { n: info.streakNeed ?? 3 });
}

/* ---------- Zvuky koulovaní (krátké syntetické, bez souborů) ---------- */
let sfxCtx = null;
// Safari (iPad, iPhone) pustí zvuk jen ze zvuku spuštěného dotykem: první klepnutí do hry zvuky odemkne.
for (const ev of ['pointerdown', 'keydown']) {
  window.addEventListener(ev, function unlockSfx() {
    try {
      sfxCtx ||= new (window.AudioContext || window.webkitAudioContext)();
      sfxCtx.resume().then(() => { if (sfxCtx.state === 'running') window.removeEventListener(ev, unlockSfx, true); }).catch(() => {});
    } catch {}
  }, true);
}
function sfx(kind) {
  try {
    sfxCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    const ctx = sfxCtx, t0 = ctx.currentTime;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    if (kind === 'throw' || kind === 'dash') {
      // Šustnutí: krátký šum s klesajícím filtrem
      const len = kind === 'dash' ? 0.22 : 0.16;
      const buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const src = ctx.createBufferSource();
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(kind === 'dash' ? 900 : 2400, t0);
      f.frequency.exponentialRampToValueAtTime(400, t0 + len);
      src.buffer = buf;
      src.connect(f).connect(gain);
      gain.gain.setValueAtTime(0.25, t0);
      src.start(t0);
      return;
    }
    // Tóny: zásah soupeře (ťuk-cink), zásah mě (tupé buch), speciální koule (fanfárka)
    const notes = { hit: [[660, 0], [990, 0.07]], hurt: [[140, 0], [90, 0.06]], power: [[523, 0], [659, 0.08], [784, 0.16]], far: [[784, 0], [1047, 0.08], [1319, 0.16]] }[kind] || [];
    for (const [freq, at] of notes) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = kind === 'hurt' ? 'sine' : 'triangle';
      o.frequency.setValueAtTime(freq, t0 + at);
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(kind === 'hurt' ? 0.5 : 0.22, t0 + at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + at);
      o.stop(t0 + at + 0.2);
    }
  } catch { /* zvuk není nutný */ }
}

function setupSnowControls(ui) {
  // Joystick se objeví tam, kam hráč položí palec v levé polovině obrazovky (a zůstane, dokud ho drží).
  let stickId = null, cx = 0, cy = 0;
  const R = 54;
  const placeStick = (x, y) => {
    const r = ui.stage.getBoundingClientRect();
    cx = x; cy = y;
    Object.assign(ui.stick.style, { left: `${x - r.left - 66}px`, top: `${y - r.top - 66}px`, bottom: 'auto' });
  };
  const stickMove = (e) => {
    let dx = (e.clientX - cx) / R, dy = (e.clientY - cy) / R;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    ui.input = { x: dx, y: dy }; // obrazovka: x doprava, y dolů
    ui.knob.style.transform = `translate(${dx * 38}px, ${dy * 38}px)`;
  };
  const stickEnd = () => {
    stickId = null;
    ui.input = { x: 0, y: 0 };
    ui.knob.style.transform = '';
    Object.assign(ui.stick.style, { left: '', top: '', bottom: '' });
  };

  // Klepnutí do hřiště = hod koulí přesně tam (pravá polovina; na počítači kdekoli kliknutím myši).
  let tap = null;
  ui.stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, .snow-quiz')) return;
    const leftHalf = e.clientX < window.innerWidth * 0.45 && e.pointerType !== 'mouse';
    if ((leftHalf || e.target.closest('.snow-stick')) && stickId == null) {
      stickId = e.pointerId;
      if (!e.target.closest('.snow-stick')) placeStick(e.clientX, e.clientY);
      else { const r = ui.stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
      ui.stage.setPointerCapture(e.pointerId);
      stickMove(e);
      e.preventDefault();
      return;
    }
    tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), aiming: false };
    ui.stage.setPointerCapture(e.pointerId);
  });
  // Tažením po hřišti se míří: ukáže se oblouk dráhy koule a místo dopadu, puštěním prstu se hodí.
  ui.stage.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickId) return stickMove(e);
    if (tap?.id !== e.pointerId || !ui.pose) return;
    if (!tap.aiming && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 14) return;
    tap.aiming = true;
    tap.point = ui.scene?.groundPoint(e.clientX, e.clientY);
    if (tap.point) ui.scene.setAimPreview(ui.pose, tap.point);
  });
  const up = (e) => {
    if (e.pointerId === stickId) return stickEnd();
    if (tap?.id === e.pointerId) {
      ui.scene?.setAimPreview(null);
      if (tap.aiming && tap.point) snowThrow(tap.point);
      else if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 20 && performance.now() - tap.t < 500) {
        const pt = ui.scene?.groundPoint(e.clientX, e.clientY);
        if (pt) snowThrow(pt);
      }
    }
    tap = null;
  };
  ui.stage.addEventListener('pointerup', up);
  ui.stage.addEventListener('pointercancel', (e) => { if (e.pointerId === stickId) stickEnd(); ui.scene?.setAimPreview(null); tap = null; });

  // Speciální koule: hod na soupeře v zaměřovači (nebo dopředu). Úhyb: tlačítko 🌀 nebo Shift.
  ui.powerBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); if (ui.info?.power) snowThrow(null, true); });
  ui.dashBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); snowDash(); });

  // Tlačítko ❄️: hod na soupeře v zaměřovači; podržením se hází opakovaně.
  let hold = null;
  ui.throwBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    snowThrow();
    clearInterval(hold);
    hold = setInterval(() => snowThrow(), 430);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) ui.throwBtn.addEventListener(ev, () => clearInterval(hold));

  // Počítač: WASD / šipky = pohyb, mezerník = hod, E = nabrat koule, kliknutí myší = hod na místo
  ui.onKey = (e) => {
    if (e.target.closest?.('input, textarea')) return;
    const k = e.key.toLowerCase();
    if (e.type === 'keydown') {
      if (k === ' ') { e.preventDefault(); if (!e.repeat) snowThrow(); }
      if (k === 'e' && !ui.quizOpen) openSnowQuiz();
      if (k === 'shift' && !e.repeat) snowDash();
      if (k === 'q' && !e.repeat && ui.info?.power) snowThrow(null, true);
      ui.keys.add(k);
    } else ui.keys.delete(k);
  };
  document.addEventListener('keydown', ui.onKey);
  document.addEventListener('keyup', ui.onKey);
  const check = setInterval(() => {
    if (ui.alive) return;
    document.removeEventListener('keydown', ui.onKey);
    document.removeEventListener('keyup', ui.onKey);
    clearInterval(hold);
    clearInterval(check);
  }, 1000);
}

function snowStep(ui, dt) {
  if (!ui.pose) return;
  let { x: ix, y: iy } = ui.input;
  const k = ui.keys;
  if (k.has('w') || k.has('arrowup')) iy = -1;
  if (k.has('s') || k.has('arrowdown')) iy = 1;
  if (k.has('a') || k.has('arrowleft')) ix = -1;
  if (k.has('d') || k.has('arrowright')) ix = 1;
  if (ui.frozen || ui.quizOpen) { ix = 0; iy = 0; }
  const len = Math.hypot(ix, iy);
  if (len > 1) { ix /= len; iy /= len; }
  const p = ui.pose;
  const nowT = performance.now();
  // Úhyb: krátký rychlý skok ve směru pohybu (nebo dopředu); ledová koule zpomalí.
  const dashing = ui.dashUntil > nowT && !ui.frozen;
  if (dashing) { ix = ui.dashDir.x; iy = ui.dashDir.y; }
  const slowed = ui.slowUntil > nowT;
  ui.slowTag.classList.toggle('hidden', !slowed);
  const speed = SPEED * (dashing ? DASH_SPEED : slowed ? SLOW_FACTOR : 1);
  // Kamera se neotáčí: nahoru na obrazovce = sever (−z), doprava = +x. Postavička se natočí ve směru chůze.
  if (len > 0.08 || dashing) {
    [p.x, p.z] = collide(ui.arena, p.x + ix * speed * dt, p.z + iy * speed * dt);
    const want = Math.atan2(ix, iy);
    const d = Math.atan2(Math.sin(want - p.r), Math.cos(want - p.r));
    p.r += d * Math.min(1, dt * 14);
  }
  ui.scene.setLocalPose(p.x, p.z, p.r);
  ui.target = (ui.info?.ammo ?? 0) > 0 && !ui.frozen ? ui.scene.findTarget(p.x, p.z, p.r, ui.team) : null;
  ui.scene.setAimTarget(ui.target?.n ?? null);
  const t0 = performance.now();
  // Poloha serveru ~10× za sekundu, ale jen když se hráč hýbe (stojícího stačí potvrdit jednou za sekundu).
  const pose = `${p.x.toFixed(2)},${p.z.toFixed(2)},${p.r.toFixed(2)}`;
  if (t0 - ui.lastSend > (pose === ui.lastPose ? 1000 : 100)) {
    ui.lastSend = t0;
    ui.lastPose = pose;
    socket.volatile.emit('snow:move', { x: +p.x.toFixed(2), z: +p.z.toFixed(2), r: +p.r.toFixed(3) });
  }
  if (ui.endsAt) ui.timer.textContent = `⏱ ${fmtClock(ui.endsAt - clock.now())}`;
  // Nápověda „schovaný“: za překážkou mě soupeři nevidí a nemohou na mě zamířit.
  if (t0 - (ui.lastHideCheck || 0) > 250) {
    ui.lastHideCheck = t0;
    ui.hideTag.classList.toggle('hidden', !(ui.scene.amHidden?.() && !ui.frozen));
  }
}

/** Úhyb: krátký skok ve směru joysticku (bez pohybu dopředu ve směru postavy). */
function snowDash() {
  const ui = snowUi;
  if (!ui?.pose || ui.frozen || ui.quizOpen) return;
  if (performance.now() < (ui.dashReady || 0)) return;
  const { x, y } = ui.input;
  const len = Math.hypot(x, y);
  ui.dashDir = len > 0.2 ? { x: x / len, y: y / len } : { x: Math.sin(ui.pose.r), y: Math.cos(ui.pose.r) };
  socket.emit('snow:dash', null, (res) => {
    if (res?.flag) showSnowMsg(t('snow.flagNoDash'));
    if (!res?.ok) return;
    const nowT = performance.now();
    ui.dashUntil = nowT + res.ms;
    ui.dashReady = nowT + res.cooldown;
    ui.dashBtn.classList.add('cooldown');
    ui.dashBtn.style.setProperty('--cd', `${res.cooldown}ms`);
    setTimeout(() => ui.dashBtn.classList.remove('cooldown'), res.cooldown);
    sfx('dash');
    navigator.vibrate?.(20);
  });
}

/** Hod: na zadané místo (klepnutí), jinak na soupeře v zaměřovači, jinak dopředu. */
function snowThrow(point = null, power = false) {
  const ui = snowUi;
  if (!ui?.pose || ui.frozen || ui.quizOpen) return;
  if ((ui.info?.ammo ?? 0) <= 0) { showSnowMsg(t('snow.noAmmo')); return; }
  const now = performance.now();
  if (now - (ui.lastThrow || 0) < 400) return;
  ui.lastThrow = now;
  const p = ui.pose;
  let r = p.r, dist = 9;
  if (point) {
    r = Math.atan2(point.x - p.x, point.z - p.z);
    dist = Math.hypot(point.x - p.x, point.z - p.z);
  } else if (ui.target) {
    r = ui.target.yaw;
    dist = ui.target.dist;
  }
  p.r = r; // postavička se otočí směrem hodu
  socket.emit('snow:throw', { r, p: aimPitch(Math.min(24, dist)), power }, (res) => {
    if (res?.ammo != null && ui.info) { ui.info.ammo = res.ammo; ui.info.power = res.power ?? null; updateSnowHud({ ...state, snow: ui.info }); }
  });
  sfx('throw');
  navigator.vibrate?.(power ? [20, 30, 40] : 15);
}

socket.on('snow:roster', setSnowRoster);
socket.on('snow:w', (w) => {
  const ui = snowUi;
  if (!ui) return;
  ui.scene?.applyWorld(w.p);
  if (w.f) {
    ui.scene?.setFlags(w.f);
    const carrying = w.f.some((f) => f[2] && f[2] === state?.snow?.n);
    if (carrying !== Boolean(ui.carrying)) { ui.carrying = carrying; ui.flagTag.classList.toggle('hidden', !carrying); }
  }
  const me = w.p.find((x) => x[0] === state?.snow?.n);
  if (me) {
    const [, x, z, r, , flags] = me;
    // Poprvé (nebo když server hráče přemístil) převezmeme polohu ze serveru.
    if (!ui.pose || Math.hypot(ui.pose.x - x, ui.pose.z - z) > 3) ui.pose = { x, z, r };
    const frozen = Boolean(flags & 1);
    if (frozen !== ui.frozen) {
      ui.frozen = frozen;
      ui.frost.classList.toggle('hidden', !frozen);
      ui.frost.textContent = frozen ? `🥶 ${t('snow.frozen')}` : '';
    }
  }
  if (JSON.stringify(w.s) !== JSON.stringify(ui.scores)) { ui.scores = w.s; updateSnowHud(state); }
});
socket.on('snow:b', (b) => snowUi?.scene?.spawnBall(b));
socket.on('snow:x', (x) => {
  const ui = snowUi;
  if (!ui) return;
  ui.scene?.endBall(x);
  if (x.hit == null) return;
  const target = ui.roster.get(x.hit);
  const thrower = ui.roster.get(x.by);
  if (x.by === state?.snow?.n) {
    navigator.vibrate?.(25);
    sfx(x.far ? 'far' : 'hit');
    if (x.far) showSnowMsg(t('snow.far'));
  }
  if (target && x.freeze) {
    ui.feed.unshift(`🥶 ${thrower ? `${thrower.nick} → ` : ''}${target.nick}`);
    ui.feed = ui.feed.slice(0, 3);
    ui.kill.replaceChildren(...ui.feed.map((f) => el('div', {}, f)));
  }
});
// Ukořisti vlajku: hlášky do přehledu a zpráva pro toho, koho se to týká.
socket.on('snow:flag', ({ ev, team, n, nick, by } = {}) => {
  const ui = snowUi;
  if (!ui) return;
  const flag = TEAMS[team]?.emoji || '🚩';
  const mine = n != null && n === state?.snow?.n;
  const ours = team === state?.team;
  const line = { take: t('snow.flagTake', { nick, flag }), cap: t('snow.flagCap', { nick, flag }), drop: t('snow.flagDrop', { flag }), ret: t('snow.flagRet', { flag }) }[ev];
  if (line) {
    ui.feed.unshift(line);
    ui.feed = ui.feed.slice(0, 3);
    ui.kill.replaceChildren(...ui.feed.map((f) => el('div', {}, f)));
  }
  if (mine && ev === 'take') { showSnowMsg(t('snow.flagGot'), 2600); sfx('far'); navigator.vibrate?.([30, 40, 30]); }
  else if (mine && ev === 'cap') { showSnowMsg(t('snow.flagScored'), 2600); sfx('far'); navigator.vibrate?.([40, 40, 80]); }
  else if (ours && ev === 'take') showSnowMsg(t('snow.flagStolen'), 2200);
  else if (!mine && by === state?.team && ev === 'cap') showSnowMsg(t('snow.flagTeamScored'), 2200);
});
socket.on('snow:hurt', ({ by, hp, frozen, slow } = {}) => {
  const ui = snowUi;
  if (!ui) return;
  sfx('hurt');
  if (slow) ui.slowUntil = performance.now() + slow;
  navigator.vibrate?.(frozen ? [80, 40, 120] : 60);
  const flash = el('div', { class: 'snow-hit-flash' });
  ui.hud.append(flash);
  setTimeout(() => flash.remove(), 700);
  if (ui.info) { ui.info.hp = hp; updateSnowHud({ ...state, snow: ui.info }); }
  showSnowMsg(frozen ? t('snow.frozenBy', { nick: by }) : t('snow.hitBy', { nick: by }));
  if (frozen) closeSnowQuiz();
});
socket.on('snow:respawn', ({ x, z, r } = {}) => {
  const ui = snowUi;
  if (!ui) return;
  ui.pose = { x, z, r };
  ui.frozen = false;
  ui.frost.classList.add('hidden');
  showSnowMsg(t('snow.respawn'));
});

/** Spodní panel s otázkami: každá správná odpověď = nové koule. Hráč mezitím stojí. */
function openSnowQuiz() {
  const ui = snowUi;
  if (!ui || ui.quizOpen || ui.frozen) return;
  ui.quizOpen = true;
  ui.scene?.setLowPower(true);
  if (!ui.readHint) { ui.readHint = true; showSnowMsg(t('snow.readSafe'), 3500); }
  const sheet = el('div', { class: 'snow-quiz' });
  ui.sheet = sheet;
  ui.hud.append(sheet);
  // Přiblížit jde jen otázku s odpověďmi (gesta i Ctrl + kolečko), hra sama se nezvětšuje.
  applyQuizZoom();
  setZoomHandler((factor) => applyQuizZoom(quizZoom * factor));
  loadSnowQuestion();
}

let quizZoom = 1;
try { quizZoom = Number(localStorage.getItem('kvz:qzoom')) || 1; } catch {}
function applyQuizZoom(z = quizZoom) {
  quizZoom = Math.min(2.4, Math.max(0.8, z));
  try { localStorage.setItem('kvz:qzoom', String(Math.round(quizZoom * 100) / 100)); } catch {}
  if (snowUi?.sheet) snowUi.sheet.style.fontSize = `${quizZoom}em`;
}

function closeSnowQuiz() {
  const ui = snowUi;
  if (!ui?.quizOpen) return;
  ui.quizOpen = false;
  ui.scene?.setLowPower(false);
  socket.emit('snow:read');
  ui.sheet?.remove();
  ui.sheet = null;
  setZoomHandler(null);
}

function loadSnowQuestion() {
  const ui = snowUi;
  if (!ui?.sheet) return;
  const head = el('div', { class: 'snow-quiz-head' }, el('span', {}, `❄️ ${ui.info?.ammo ?? 0}/${ui.info?.maxAmmo ?? 12}`),
    el('span', { class: 'snow-zoom' },
      el('button', { class: 'btn small secondary', type: 'button', title: t('snow.zoomOut'), 'aria-label': t('snow.zoomOut'), onclick: () => applyQuizZoom(quizZoom / 1.2) }, 'A−'),
      el('button', { class: 'btn small secondary', type: 'button', title: t('snow.zoomIn'), 'aria-label': t('snow.zoomIn'), onclick: () => applyQuizZoom(quizZoom * 1.2) }, 'A+')),
    el('button', { class: 'btn small secondary', onclick: closeSnowQuiz }, `⚔️ ${t('snow.back')}`));
  socket.emit('snow:question', null, (r) => {
    if (!snowUi?.sheet) return;
    if (r?.wait) {
      ui.sheet.replaceChildren(head, msg('⏳', t('snow.wait')));
      setTimeout(loadSnowQuestion, r.wait + 50);
      return;
    }
    if (r?.nearFlag) { ui.sheet.replaceChildren(head, msg('🚩', t('snow.nearFlag', { m: r.r }))); return; }
    if (!r?.question) { ui.sheet.replaceChildren(head, msg('😕', r?.error || t('sendFailed'))); return; }
    const q = r.question;
    const fake = { showOnDevices: true, startedAt: clock.now(), endsAt: clock.now() + 15000 };
    const onSend = (answer) => {
      socket.emit('snow:answer', { id: q.id, answer }, (res) => {
        if (!snowUi?.sheet) return;
        if (res?.error) { toast(res.error, true); return loadSnowQuestion(); }
        if (ui.info) { Object.assign(ui.info, { ammo: res.ammo, power: res.power ?? null, streak: res.streak ?? 0 }); updateSnowHud({ ...state, snow: ui.info }); }
        navigator.vibrate?.(res.correct ? 30 : [60, 40, 60]);
        if (res.gained) { sfx('power'); showSnowMsg(t('snow.gotPower', { ico: POWERS[res.gained], name: t(`snow.power.${res.gained}`) }), 3000); }
        ui.sheet.replaceChildren(head, el('div', { class: `snow-feedback ${res.correct ? 'ok' : 'bad'}` },
          res.correct ? `🎉 ${t('snow.correct', { n: ui.info?.perAnswer ?? 3 })}` : `😬 ${t('res.wrong')}`,
          !res.correct && res.solution ? el('small', {}, t('res.solution', { t: res.solution })) : null));
        setTimeout(loadSnowQuestion, res.correct ? 900 : res.wait + 50);
      });
    };
    stopTicker();
    ui.sheet.replaceChildren(head, el('div', { class: 'qtext' }, q.text), ...answerUI(fake, q, onSend).filter(Boolean));
  });
}
