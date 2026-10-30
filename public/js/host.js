import { $, el, toast, SHAPES, clock, renderMedia, revealImage, renderWordcloud, keepAwake } from './common.js';
import * as audio from './audio.js';
import { t, setLang, lang, optionText } from './i18n.js';
import { avatarEl } from './avatar.js';

const params = new URLSearchParams(location.search);
const socket = io({ transports: ['websocket', 'polling'] });
const main = $('#main');
const controls = $('#controls');

let pin = params.get('pin');
let s = null;
let lastStructure = '';
const setMain = (...nodes) => main.replaceChildren(...nodes.flat().filter(Boolean));
keepAwake();
const mediaCache = new Map(); // index -> uzel s médiem (aby se video při překreslení nerestartovalo)

socket.on('connect', () => {
  if (pin) {
    socket.emit('host:attach', { pin }, (r) => r?.error && fatal(r.error));
  } else {
    socket.emit('host:create', {
      quizId: params.get('quiz'),
      mode: params.get('mode') || 'quiz',
      requireLogin: params.get('login') === '1',
      showOnDevices: params.get('devices') !== '0',
      shuffleAnswers: params.get('shuffle') === '1',
    }, (r) => {
      if (r?.error) return fatal(r.error);
      pin = r.pin;
      history.replaceState(null, '', `/host.html?pin=${pin}`);
    });
  }
});
socket.on('disconnect', () => toast(t('h.disconnected'), true));

function fatal(text) {
  setMain(el('div', { class: 'big-msg' }, text, el('div', {}, el('a', { class: 'btn secondary', href: '/teacher.html', style: { marginTop: '1em' } }, 'Zpět na přehled'))));
  controls.replaceChildren();
}

socket.on('host:state', (state) => {
  clock.sync(state.serverNow);
  if (state.lang && state.lang !== lang()) { setLang(state.lang); lastStructure = ''; $('#tSound').textContent = t('h.soundHint'); }
  s = state;
  render();
});

const emit = (ev, arg, ack) => (ack ? socket.emit(ev, arg, ack) : socket.emit(ev, arg));
const btn = (label, onclick, cls = '') => el('button', { class: `btn ${cls}`, onclick }, label);

function media(q, index) {
  if (!q.media) return null;
  const key = `${index}:${q.media.url}`;
  if (!mediaCache.has(key)) {
    if (q.type === 'reveal') mediaCache.set(key, revealImage(q.media.url, q.reveal.cols, q.reveal.rows, q.id));
    else if (q.type === 'pin') mediaCache.set(key, { node: el('div', { class: 'pin-wrap' }, el('img', { src: q.media.url, alt: '' })) });
    else mediaCache.set(key, { node: renderMedia(q.media, { autoplay: true }) });
  }
  return mediaCache.get(key);
}

function render() {
  const q = s.question;
  $('#tTitle').textContent = s.title;
  $('#tProgress').textContent = s.index >= 0 && s.phase !== 'end' ? `${s.index + 1} / ${s.total}` : s.mode === 'present' ? t('h.present') : t('h.quiz');
  $('#tPlayers').textContent = `👥 ${s.players.length}`;
  // Během hry se lze stále připojit – adresa, PIN a malý QR kód jsou v záhlaví.
  const tPin = $('#tPin');
  $('#tPinText').textContent = t('h.joinShort', { host: new URL(s.joinUrl).host, pin: formatPin(s.pin) });
  if ($('#tPinQr').getAttribute('src') !== s.qr) $('#tPinQr').src = s.qr;
  tPin.title = t('h.zoomQr');
  tPin.classList.toggle('hidden', s.phase === 'lobby' || s.phase === 'end' || s.locked);
  document.title = `${s.title} – ${s.pin}`;

  renderControls(q);
  const structure = `${s.phase}|${s.index}`;
  const fresh = structure !== lastStructure;
  lastStructure = structure;
  soundForState(fresh);

  switch (s.phase) {
    case 'lobby': return fresh || lobbyChanged() ? setMain(lobby()) : undefined;
    case 'preview':
    case 'question': return renderQuestion(q, fresh);
    case 'results': return setMain(...results(q));
    case 'leaderboard': return fresh ? setMain(leaderboard()) : undefined;
    case 'end': return fresh ? setMain(endScreen()) : undefined;
  }
}

function renderControls(q) {
  const c = [];
  const isSlide = q?.type === 'slide';
  if (s.phase === 'lobby') {
    c.push(btn(s.mode === 'present' ? t('h.startPresent') : t('h.startQuiz'), () => emit('host:next'), 'big'));
    c.push(btn(s.locked ? t('h.unlock') : t('h.lock'), () => emit('host:lock', !s.locked), 'secondary'));
  } else if (s.phase === 'preview') {
    c.push(btn(t('h.openAnswers'), () => emit('host:next'), 'big'));
  } else if (s.phase === 'question' && !isSlide) {
    c.push(btn(t('h.close'), () => emit('host:close'), 'big'));
  } else if (s.phase !== 'end') {
    c.push(btn(s.index >= s.total - 1 && s.phase !== 'leaderboard' && (s.phase === 'results' || isSlide) ? t('h.finish') : t('h.next'), () => emit('host:next'), 'big'));
  }
  if (s.mode === 'present' && s.index > 0 && s.phase !== 'end' && s.phase !== 'lobby') c.unshift(btn(t('h.prev'), () => emit('host:prev'), 'secondary'));
  c.push(el('span', { style: { flex: 1 } }));
  if (s.phase !== 'end') c.push(btn(t('h.end'), () => confirm(t('h.endConfirm')) && emit('host:end'), 'secondary'));
  else c.push(el('a', { class: 'btn secondary', href: '/teacher.html' }, t('h.backToList')));
  controls.replaceChildren(...c);
}

// Lobby překreslujeme jen při změně hráčů – jinak by se animace avatarů pořád restartovaly.
let lobbyKey = '';
function lobbyChanged() {
  const key = JSON.stringify([s.locked, s.players.map((p) => [p.id, p.nick, p.online, p.needsNick, p.avatar])]);
  if (key === lobbyKey) return false;
  lobbyKey = key;
  return true;
}

function lobby() {
  lobbyChanged();
  const seen = lobby.seen || (lobby.seen = new Set());
  const chips = s.players.filter((p) => !p.needsNick).map((p, i) => {
    const tile = el('button', {
      class: `lobby-player${p.online ? '' : ' offline'}${seen.has(p.id) ? '' : ' new'}`, title: 'Kliknutím přejmenovat nebo odebrat',
      onclick: () => openPlayerMenu(p),
    }, avatarEl(p.avatar, 76, { anim: true, delay: (i % 7) * 0.19 }), el('span', { class: 'lobby-nick' }, p.nick));
    seen.add(p.id);
    return tile;
  });
  return el('div', {},
    el('div', { class: 'lobby' },
      el('div', { class: 'qr-box' },
        el('button', { class: 'qr', type: 'button', title: t('h.zoomQr'), onclick: openQr }, el('img', { src: s.qr, alt: 'QR' })),
        el('button', { class: 'btn small secondary qr-zoom', type: 'button', onclick: openQr }, t('h.zoomQr'))),
      el('div', {},
        el('div', { style: { fontSize: '1.5em', fontWeight: 600 } }, t('h.scan')),
        el('div', { style: { fontSize: '2em', fontWeight: 800 } }, new URL(s.joinUrl).host),
        el('div', { style: { fontSize: '1.3em', marginTop: '.5em' } }, t('h.enterPin')),
        el('div', { class: 'pin-big' }, formatPin(s.pin)),
        s.requireLogin ? el('div', { class: 'pill', style: { display: 'inline-block', marginTop: '.6em' } }, t('h.login')) : null)),
    el('div', { style: { marginTop: '1.5em', fontSize: '1.2em', fontWeight: 700 } },
      s.players.length ? t('h.joined', { n: s.players.length }) : t('h.waiting'),
      s.players.some((p) => p.needsNick) ? el('span', { style: { fontWeight: 400, marginLeft: '.6em' } }, t('h.renaming', { n: s.players.filter((p) => p.needsNick).length })) : null),
    el('div', { class: 'lobby-players' }, chips));
}

function timerEl() {
  const t = el('div', { class: 'timer-ring' }, '');
  if (!s.endsAt) { t.textContent = '∞'; return t; }
  const tick = () => {
    if (!t.isConnected && t.dataset.started) return;
    t.dataset.started = 1;
    t.textContent = Math.max(0, Math.ceil((s.endsAt - clock.now()) / 1000));
    requestAnimationFrame(tick);
  };
  tick();
  return t;
}

function answeredEl() {
  const box = el('div', { class: 'answered-count' }, `${s.stats?.answered ?? 0}`, el('small', {}, t('h.answers')));
  return box;
}

function optionTiles(q, { counts = null, solution = false } = {}) {
  return el('div', { class: 'answer-grid', style: { gridTemplateColumns: q.options.length > 4 ? '1fr 1fr 1fr' : '1fr 1fr' } },
    q.options.map((o, i) => el('div', { class: `answer opt-${i}${solution && !o.correct ? ' dim' : ''}` },
      el('span', { class: 'shape' }, SHAPES[i]), optionText(q, i),
      solution && o.correct ? el('span', { class: 'count' }, '✔') : null,
      counts ? el('span', { class: 'count' }, counts[i]) : null)));
}

function renderQuestion(q, fresh) {
  const m = media(q, s.index);
  if (q.type === 'reveal' && m?.update) {
    // Odkrývání podle času; v režimu prezentace (bez limitu) za 30 s.
    const loop = () => {
      if (s.phase !== 'question' || s.question?.id !== q.id) return;
      const p = s.endsAt ? (clock.now() - s.startedAt) / (s.endsAt - s.startedAt) : (clock.now() - s.startedAt) / 30000;
      m.update(Math.min(0.999, p));
      requestAnimationFrame(loop);
    };
    if (s.phase === 'question' && fresh) loop();
  }

  // Živé části (počty odpovědí, word cloud, anketa) překreslujeme vždy; zbytek jen při změně otázky.
  if (!fresh && main.firstChild) {
    $('.answered-count', main)?.replaceWith(answeredEl());
    if (q.type === 'wordcloud') $('.cloud-wrap', main)?.replaceWith(cloudEl());
    if (q.type === 'poll' && s.mode === 'present') $('.answer-grid', main)?.replaceWith(optionTiles(q, { counts: s.stats?.counts }));
    if (q.type === 'open') $('.open-wrap', main)?.replaceWith(openBoardEl(q));
    return;
  }

  if (q.type === 'slide') {
    return setMain(
      q.text ? el('div', { class: 'host-q' }, q.text) : null,
      m ? el('div', { class: `host-media${q.body ? '' : ' tall'}` }, m.node) : null,
      q.body ? el('div', { class: 'slide-body' }, q.body) : null);
  }

  const parts = [el('div', { class: 'host-q' }, q.text)];
  const side = s.phase === 'question' ? [timerEl()] : [];
  const tall = !q.options?.length && !['wordcloud', 'open'].includes(q.type);
  const center = el('div', { class: `host-media${tall ? ' tall' : ''}` }, m?.node);
  if (!(q.type === 'open' && !m && !s.endsAt)) {
    parts.push(el('div', { class: 'side-by-side' }, side.length ? side[0] : el('span'), center, s.phase === 'question' ? answeredEl() : el('span')));
  }

  if (['choice', 'truefalse', 'poll'].includes(q.type) || (q.type === 'reveal' && q.options?.length)) {
    parts.push(optionTiles(q, { counts: q.type === 'poll' && s.mode === 'present' ? s.stats?.counts : null }));
    if (q.multi) parts.push(el('div', { class: 'center' }, t('h.multi')));
  } else if (q.type === 'wordcloud') {
    if (!m) center.remove();
    parts.push(cloudEl());
  } else if (q.type === 'open') {
    if (!m) center.remove();
    parts.push(openBoardEl(q));
  } else if (q.type === 'order') {
    parts.push(el('div', { class: 'big-msg' }, t('h.doOrder')));
  } else if (q.type === 'pin') {
    parts.push(el('div', { class: 'big-msg', style: { fontSize: '1.2em' } }, t('h.doPin')));
  } else {
    parts.push(el('div', { class: 'big-msg', style: { fontSize: '1.2em' } }, t('h.doType')));
  }
  setMain(...parts);
}

/* ---------- Word cloud: skrytí celého mraku nebo jednotlivých slov ---------- */
let showHiddenWords = false;
const seenWords = new Set(); // animujeme jen nově přibylá slova

function cloudEl() {
  const st = s.stats || {};
  const words = st.words || [];
  const visible = words.filter((w) => !w.hidden);
  const hiddenWords = words.filter((w) => w.hidden);
  const setWord = (w, hidden) => emit('host:cloudWord', { key: w.key, hidden });
  const toolbar = el('div', { class: 'open-toolbar' },
    el('button', { class: `chip${st.cloudHidden ? '' : ' active'}`, onclick: () => emit('host:cloudMode', false) }, t('h.show')),
    el('button', { class: `chip${st.cloudHidden ? ' active' : ''}`, onclick: () => emit('host:cloudMode', true) }, t('h.hideAll')),
    el('span', { style: { flex: 1 } }),
    hiddenWords.length ? el('button', { class: 'chip', onclick: () => { showHiddenWords = !showHiddenWords; render(); } }, t('h.hiddenWords', { n: hiddenWords.length })) : null,
    !st.cloudHidden && visible.length ? el('span', { style: { fontSize: '.85em' } }, t('h.clickHide')) : null);

  const parts = [toolbar];
  if (st.cloudHidden) {
    parts.push(el('div', { class: 'big-msg', style: { fontSize: '1.4em', padding: '1em 0' } },
      el('span', { class: 'icon' }, '🙈'), t('h.cloudHidden', { n: st.answered ?? 0 }),
      el('div', {}, el('button', { class: 'btn', style: { marginTop: '.6em' }, onclick: () => emit('host:cloudMode', false) }, t('h.revealCloud')))));
  } else {
    parts.push(renderWordcloud(visible, { onClick: (w) => setWord(w, true), seen: seenWords }));
  }
  if (showHiddenWords && hiddenWords.length) {
    parts.push(el('div', { class: 'pending' }, el('b', {}, t('h.hiddenWords', { n: hiddenWords.length })),
      hiddenWords.map((w) => el('div', { class: 'pending-row' }, el('span', {}, `${w.text} ×${w.count}`),
        el('button', { class: 'btn small secondary', onclick: () => setWord(w, false) }, t('h.restore'))))));
  }
  return el('div', { class: 'cloud-wrap open-wrap' }, parts);
}

/* ---------- Otevřená otázka: nástěnka v barevných boxech ---------- */
let showHiddenPosts = false;
const seenPosts = new Set(); // animujeme jen nově příchozí odpovědi
const postColor = (id) => [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 6;
const byVotes = (a, b) => b.votes - a.votes || a.at - b.at;

function openBoardEl(q) {
  const st = s.stats || {};
  const posts = st.posts || [];
  const visible = posts.filter((x) => x.status === 'visible').sort(byVotes);
  const pending = posts.filter((x) => x.status === 'pending').sort((a, b) => a.at - b.at);
  const hidden = posts.filter((x) => x.status === 'hidden');
  const moderate = (postId, status) => emit('host:moderate', { postId, status });
  const modeBtn = (mode, label) => el('button', { class: `chip${st.mode === mode ? ' active' : ''}`, onclick: () => emit('host:openMode', mode) }, label);

  const toolbar = el('div', { class: 'open-toolbar' },
    modeBtn('visible', t('h.showNow')), modeBtn('approve', t('h.approve')), modeBtn('hidden', t('h.hideAll')),
    el('span', { style: { flex: 1 } }),
    hidden.length ? el('button', { class: 'chip', onclick: () => { showHiddenPosts = !showHiddenPosts; render(); } }, t('h.hiddenN', { n: hidden.length })) : null,
    el('span', { class: 'pill' }, t('h.nAnswers', { n: posts.length })));

  const voteBtn = (x) => (q.allowVotes
    ? el('button', { class: `vote${x.hostVoted ? ' voted' : ''}`, title: t('h.vote'), onclick: () => emit('host:vote', x.id) }, `👍 ${x.votes}`) : null);
  const box = (x) => el('div', { class: `post opt-${postColor(x.id)}${x === visible[0] && x.votes > 0 ? ' top' : ''}${seenPosts.has(x.id) ? '' : ' new'}` },
    el('div', { class: 'post-text' }, x.text),
    el('div', { class: 'post-foot' },
      q.showNames ? el('span', { class: 'post-nick' }, x.nick) : el('span'),
      el('span', { class: 'post-actions' }, voteBtn(x),
        el('button', { class: 'post-btn', title: t('h.hide'), onclick: () => moderate(x.id, 'hidden') }, '✕'))));

  const parts = [toolbar];
  if (pending.length) {
    parts.push(el('div', { class: 'pending' }, el('b', {}, t('h.pending', { n: pending.length })),
      pending.map((x) => el('div', { class: 'pending-row' }, el('span', {}, q.showNames ? `${x.nick}: ` : '', x.text),
        el('button', { class: 'btn small', onclick: () => moderate(x.id, 'visible') }, t('h.showOne')),
        el('button', { class: 'btn small danger', onclick: () => moderate(x.id, 'hidden') }, '✕')))));
  }
  if (st.mode === 'hidden') {
    parts.push(el('div', { class: 'big-msg', style: { fontSize: '1.4em', padding: '1em 0' } },
      el('span', { class: 'icon' }, '🙈'), t('h.openHidden', { n: visible.length }),
      el('div', {}, el('button', { class: 'btn', style: { marginTop: '.6em' }, onclick: () => emit('host:openMode', 'visible') }, t('h.revealAnswers')))));
  } else {
    parts.push(el('div', { class: 'open-board' }, visible.length ? visible.map(box)
      : el('div', { class: 'muted-light' }, pending.length ? t('h.approveHint') : t('h.noAnswers'))));
  }
  if (showHiddenPosts && hidden.length) {
    parts.push(el('div', { class: 'pending' }, el('b', {}, t('h.hiddenAnswers')),
      hidden.map((x) => el('div', { class: 'pending-row' }, el('span', {}, x.text),
        el('button', { class: 'btn small secondary', onclick: () => moderate(x.id, 'visible') }, t('h.restore'))))));
  }
  for (const x of visible) seenPosts.add(x.id);
  return el('div', { class: 'open-wrap' }, parts);
}

function results(q) {
  const st = s.stats || {};
  const head = el('div', { class: 'host-q' }, q.text);
  const m = media(q, s.index);
  m?.update?.(1);

  if (q.type === 'wordcloud') return [head, cloudEl()];
  if (q.type === 'open') return [head, openBoardEl(q)];

  if (q.options?.length) {
    const max = Math.max(1, ...(st.counts || []));
    const bars = el('div', { class: 'bars' }, q.options.map((o, i) => el('div', { class: `bar opt-${i}${q.type !== 'poll' && !o.correct ? ' wrong' : ''}` },
      el('div', { class: 'num' }, `${st.counts?.[i] ?? 0}`),
      el('div', { class: 'fill', style: { height: `${((st.counts?.[i] ?? 0) / max) * 80}%` } }),
      el('div', { class: 'lbl' }, SHAPES[i], q.type !== 'poll' && o.correct ? ' ✔' : ''))));
    const small = m && q.type === 'reveal' ? el('div', { class: 'host-media', style: { maxHeight: '30vh' } }, m.node) : null;
    return [head, small, bars, optionTiles(q, { solution: q.type !== 'poll' })];
  }

  if (q.type === 'order') {
    return [head, el('div', { class: 'order-list', style: { maxWidth: '700px', margin: '0 auto', width: '100%' } },
      q.items.map((t, i) => el('div', { class: 'order-item', style: { fontSize: '1.3em' } }, el('span', { class: 'n' }, i + 1), t))),
    el('div', { class: 'center', style: { fontSize: '1.3em', fontWeight: 700 } }, t('h.fully', { a: st.fullyCorrect ?? 0, b: st.answered ?? 0 }))];
  }

  if (q.type === 'pin') {
    const wrap = el('div', { class: 'pin-wrap' }, el('img', { src: q.media?.url, alt: '', style: { maxHeight: '56vh' } }));
    const r = q.pin.r;
    wrap.append(el('div', { class: 'pin-zone', style: { left: `${q.pin.x - r}%`, top: `${q.pin.y - r * (q.pin.aspect || 1)}%`, width: `${2 * r}%`, height: `${2 * r * (q.pin.aspect || 1)}%` } }));
    for (const p of st.pins || []) wrap.append(el('div', { class: `pin-dot ${p.correct ? 'ok' : 'bad'}`, style: { left: `${p.x}%`, top: `${p.y}%` } }));
    const ok = (st.pins || []).filter((p) => p.correct).length;
    return [head, el('div', { class: 'center' }, wrap), el('div', { class: 'center', style: { fontSize: '1.3em', fontWeight: 700 } }, t('h.hits', { a: ok, b: st.answered ?? 0 }))];
  }

  // text / reveal bez možností
  const accepted = q.accepted?.length ? el('div', { class: 'host-q', style: { background: 'var(--ok)', color: '#fff' } }, `✔ ${q.accepted.join(' / ')}`) : null;
  const groups = el('div', { class: 'players', style: { justifyContent: 'center' } }, (st.groups || []).map((g) =>
    el('span', { class: 'player-chip', style: { background: g.correct ? '#d3f9d8' : '#fff', cursor: 'default', textDecoration: 'none' } }, `${g.text} ×${g.count}`)));
  const small = m ? el('div', { class: 'host-media', style: { maxHeight: '35vh' } }, m.node) : null;
  return [head, small, accepted, groups];
}

/* ---------- Hudba a zvuky ---------- */
let prevScores = new Map();    // skóre hráčů na začátku otázky – pro animaci pořadí
let lastPlayerCount = null;
let tickKey = '';
let lastTickSec = null;

function soundForState(fresh) {
  const q = s.question;
  const music = s.phase === 'lobby' ? 'lobby'
    : s.mode === 'quiz' && s.phase === 'question' && q && q.type !== 'slide' ? 'game' : null;
  audio.setMusic(music);

  if (s.phase === 'lobby') {
    if (lastPlayerCount != null && s.players.length > lastPlayerCount) audio.sfx.join();
    lastPlayerCount = s.players.length;
  }
  if (!fresh) return;
  if (s.phase === 'question') prevScores = new Map(s.players.map((p) => [p.id, p.score]));
  if (s.phase === 'results' && q?.type !== 'slide') audio.sfx.reveal();
  if (s.phase === 'end' && s.mode === 'quiz') setTimeout(() => audio.sfx.fanfare(), 300);
}

// Tikání posledních 5 sekund a zvuk konce času.
setInterval(() => {
  if (!s || s.phase !== 'question' || !s.endsAt) return;
  const key = `${s.pin}|${s.index}|${s.startedAt}`;
  if (key !== tickKey) { tickKey = key; lastTickSec = null; }
  const left = Math.ceil((s.endsAt - clock.now()) / 1000);
  if (left === lastTickSec) return;
  lastTickSec = left;
  if (left >= 1 && left <= 5) audio.sfx.tick(left === 1);
  if (left === 0) audio.sfx.timeUp();
}, 100);

// Prohlížeč pustí zvuk až po interakci – stačí jakékoli kliknutí nebo klávesa.
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => audio.unlock());
const soundHint = $('#tSound');
soundHint.textContent = t('h.soundHint');
const updateSoundHint = () => soundHint.classList.toggle('hidden', audio.isUnlocked() || !(audio.settings.music || audio.settings.sfx));
audio.onUnlockChange(updateSoundHint);
updateSoundHint();

$('#btnAudio').onclick = openAudioSettings;
function openAudioSettings() {
  const st = audio.settings;
  const save = () => { audio.saveSettings(); updateSoundHint(); };
  const check = (key, label) => el('label', { class: 'inline' },
    el('input', { type: 'checkbox', checked: st[key], onchange: (e) => { st[key] = e.target.checked; save(); } }), label);
  const fileName = el('span', { class: 'muted' }, st.customName || 'žádný soubor');
  const file = el('input', { type: 'file', accept: 'audio/*', class: 'hidden', onchange: async () => {
    const f = file.files[0];
    if (!f) return;
    const fd = new FormData();
    fd.append('file', f);
    try {
      toast('Nahrávám hudbu…');
      const r = await fetch('/api/upload', { method: 'POST', body: fd }).then((x) => x.json());
      if (!r.url || r.kind !== 'audio') throw new Error(r.error || 'Nahrajte zvukový soubor (MP3, M4A, OGG, WAV).');
      Object.assign(st, { customUrl: r.url, customName: f.name, theme: 'custom' });
      fileName.textContent = f.name;
      themeSel.value = 'custom';
      save();
    } catch (err) { toast(err.message, true); }
  } });
  const themeSel = el('select', { onchange: (e) => {
    if (e.target.value === 'custom' && !st.customUrl) { file.click(); e.target.value = st.theme; return; }
    st.theme = e.target.value;
    save();
  } }, Object.entries(audio.THEMES).map(([k, t]) => el('option', { value: k, selected: st.theme === k }, t.label)),
  el('option', { value: 'custom', selected: st.theme === 'custom' }, 'Vlastní hudba (soubor)'));

  const dlg = el('dialog', { class: 'audio-dlg' },
    el('h2', {}, '🔊 Hudba a zvuky'),
    el('div', {}, check('music', 'Hudba (lobby a během odpovídání)')),
    el('div', {}, check('sfx', 'Zvukové efekty (odpočet, odhalení, pořadí)')),
    el('label', {}, 'Hlasitost'),
    el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: st.volume, oninput: (e) => { st.volume = Number(e.target.value); save(); } }),
    el('label', {}, 'Styl hudby'), themeSel,
    el('div', { class: 'row', style: { marginTop: '.5em' } },
      el('button', { class: 'btn small secondary', onclick: () => file.click() }, '📁 Nahrát vlastní hudbu'), fileName, file),
    el('div', { class: 'row', style: { marginTop: '.8em' } },
      el('span', { class: 'muted', style: { fontSize: '.85em' } }, 'Zkouška:'),
      el('button', { class: 'btn small ghost', onclick: () => audio.sfx.tick(false) }, 'Tik'),
      el('button', { class: 'btn small ghost', onclick: () => audio.sfx.reveal() }, 'Odhalení'),
      el('button', { class: 'btn small ghost', onclick: () => audio.sfx.swoosh() }, 'Posun v pořadí'),
      el('button', { class: 'btn small ghost', onclick: () => audio.sfx.fanfare() }, 'Fanfára')),
    el('p', { class: 'muted', style: { fontSize: '.85em' } }, 'Klávesa M zapne/vypne hudbu. Nastavení si pamatuje tento prohlížeč.'),
    el('div', { class: 'row', style: { justifyContent: 'flex-end' } }, el('button', { class: 'btn', onclick: () => dlg.close() }, 'Hotovo')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/* ---------- Animované pořadí: načítání skóre a posuny hráčů ---------- */
function leaderboard() {
  const rows = (s.ranking || []).slice(0, 8);
  const prev = (id) => prevScores.get(id) ?? 0;
  const before = [...rows].sort((a, b) => prev(b.id) - prev(a.id));
  const H = 5; // výška řádku v em
  const wrap = el('div', { class: 'lb', style: { height: `${rows.length * H}em` } });
  const nodes = new Map();
  before.forEach((r, i) => {
    const gain = r.score - prev(r.id);
    const scoreEl = el('span', { class: 'lb-score' }, prev(r.id));
    const rankEl = el('span', {}, `${i + 1}.`);
    const row = el('div', { class: 'lrow lb-row', style: { top: `${i * H}em` } },
      rankEl, el('span', { class: 'lb-name' }, avatarEl(r.avatar, 40), r.nick), el('span', { class: 'lb-gain' }, gain > 0 ? `+${gain}` : ''), scoreEl);
    nodes.set(r.id, { row, scoreEl, rankEl, from: i });
    wrap.append(row);
  });

  const reorder = () => {
    let delay = 0;
    rows.forEach((r, i) => {
      const n = nodes.get(r.id);
      n.row.style.top = `${i * H}em`;
      n.rankEl.textContent = `${i + 1}.`;
      if (i < n.from) {
        n.row.classList.add('up');
        if (delay < 3 * 180) setTimeout(() => audio.sfx.swoosh(), delay);
        delay += 180;
      }
    });
  };
  // Časovač místo requestAnimationFrame – animace doběhne, i když okno projektoru není zrovna vidět.
  setTimeout(() => {
    const dur = 1500;
    const t0 = performance.now();
    const timer = setInterval(() => {
      const p = Math.min(1, (performance.now() - t0) / dur);
      const e = 1 - (1 - p) ** 3;
      for (const r of rows) nodes.get(r.id).scoreEl.textContent = Math.round(prev(r.id) + (r.score - prev(r.id)) * e);
      if (p < 1) return audio.sfx.scoreTick(p);
      clearInterval(timer);
      setTimeout(reorder, 350);
    }, 75);
  }, 600);
  return el('div', { class: 'leaderboard' }, el('h1', { class: 'center' }, t('h.standings')), wrap);
}

function endScreen() {
  if (s.mode === 'present') return el('div', { class: 'big-msg' }, el('span', { class: 'icon' }, '👏'), t('h.presentEnd'));
  const r = s.ranking || [];
  // Stupně se odhalují postupně: 3. místo, 2. místo, nakonec vítěz.
  const place = (i, cls, delay) => (r[i]
    ? el('div', { class: `podium-col ${cls}`, style: { animationDelay: `${delay}s` } },
      el('div', { class: 'podium-av' }, avatarEl(r[i].avatar, '100%', { anim: true, delay: i * 0.3 })),
      el('div', { class: 'podium-nick' }, r[i].nick),
      el('div', { class: 'podium-step' }, el('div', { class: 'podium-medal' }, ['🥇', '🥈', '🥉'][i]), el('div', {}, t('pts', { n: r[i].score }))))
    : el('div', { class: `podium-col ${cls}`, style: { visibility: 'hidden' } }));
  const rest = r.slice(3, 6).map((x) => el('div', { class: 'podium-rest-row' }, `${x.rank}.`, avatarEl(x.avatar, 30), x.nick, el('span', { style: { opacity: .7, fontWeight: 600 } }, t('pts', { n: x.score }))));
  return el('div', { class: 'podium-wrap' }, el('h1', { class: 'center', style: { fontSize: '2.5em', margin: 0 } }, t('h.results')),
    el('div', { class: 'podium' }, place(1, 'p2', 1.2), place(0, 'p1', 2.4), place(2, 'p3', 0.2)),
    rest.length ? el('div', { class: 'podium-rest' }, rest) : null);
}

/* ---------- Správa hráčů: přejmenování, nová přezdívka, odebrání ---------- */
$('#tPlayers').style.cursor = 'pointer';
$('#tPlayers').title = 'Seznam hráčů';
$('#tPlayers').onclick = openPlayersList;

function openPlayerMenu(p) {
  const input = el('input', { value: p.nick, maxlength: 24 });
  const err = el('div', { style: { color: 'var(--bad)', fontSize: '.9em', minHeight: '1.2em' } });
  const dlg = el('dialog', { class: 'host-dlg' },
    el('h2', {}, `Hráč ${p.nick}`),
    el('label', {}, 'Přejmenovat'),
    el('div', { class: 'row' }, el('div', { style: { flex: 1 } }, input),
      el('button', { class: 'btn', onclick: () => emit('host:rename', { playerId: p.id, nick: input.value }, (r) => (r?.ok ? dlg.close() : (err.textContent = r?.error || 'Nelze přejmenovat'))) }, 'Uložit')),
    err,
    el('div', { style: { display: 'flex', flexDirection: 'column', gap: '.5em', marginTop: '.8em' } },
      el('button', { class: 'btn secondary', onclick: () => { emit('host:requireNick', p.id); dlg.close(); toast(`${p.nick} si musí zvolit novou přezdívku`); } },
        '✏️ Vyžádat novou přezdívku (do té doby mimo hru)'),
      el('button', { class: 'btn danger', onclick: () => { if (confirm(`Odebrat hráče ${p.nick} ze hry?`)) { emit('host:kick', p.id); dlg.close(); } } }, '🚪 Odebrat ze hry')),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em' } }, el('button', { class: 'btn ghost', onclick: () => dlg.close() }, 'Zavřít')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  input.select();
}

function openPlayersList() {
  if (!s) return;
  const list = [...s.players].sort((a, b) => a.nick.localeCompare(b.nick, 'cs'));
  const dlg = el('dialog', { class: 'host-dlg' },
    el('h2', {}, `Hráči (${list.length})`),
    list.length ? el('div', { class: 'player-list' }, list.map((p) => el('button', { class: 'player-row', onclick: () => { dlg.close(); openPlayerMenu(p); } },
      el('span', {}, p.online ? '🟢' : '⚪'), el('span', { style: { flex: 1, textAlign: 'left' } }, p.nick),
      p.needsNick ? el('span', { class: 'badge' }, 'mění přezdívku') : null,
      s.mode === 'quiz' ? el('span', { class: 'muted' }, `${p.score} b.`) : null)))
      : el('p', { class: 'muted' }, 'Zatím nikdo není připojený.'),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '1em' } }, el('button', { class: 'btn ghost', onclick: () => dlg.close() }, 'Zavřít')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/* ---------- Zvětšený QR kód (lobby i během hry, klávesa Q) ---------- */
const formatPin = (pin) => String(pin).replace(/(\d{3})(\d{3})/, '$1 $2');
$('#tPin').onclick = openQr;

function openQr() {
  if (!s || document.querySelector('.qr-dlg[open]')) return;
  document.querySelectorAll('.qr-dlg').forEach((d) => d.remove());
  const dlg = el('dialog', { class: 'qr-dlg', onclick: (e) => { if (e.target === dlg) dlg.close(); } },
    el('img', { src: s.qr, alt: 'QR' }),
    el('div', { class: 'qr-dlg-info' },
      el('div', { style: { fontSize: '1.4em', fontWeight: 600 } }, t('h.scan')),
      el('div', { style: { fontSize: '2em', fontWeight: 800 } }, new URL(s.joinUrl).host),
      el('div', { style: { fontSize: '1.3em' } }, t('h.enterPin')),
      el('div', { class: 'pin-big' }, formatPin(s.pin)),
      el('button', { class: 'btn big', type: 'button', onclick: () => dlg.close() }, t('h.closeQr'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

$('#btnFull').onclick = toggleFull;
function toggleFull() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}

document.addEventListener('keydown', (e) => {
  if (!s || e.target.closest('input, textarea, select') || document.querySelector('dialog[open]')) return;
  if (e.key === 'f' || e.key === 'F') toggleFull();
  if (e.key === 'q' || e.key === 'Q') openQr();
  if (e.key === 'm' || e.key === 'M') { audio.settings.music = !audio.settings.music; audio.saveSettings(); toast(audio.settings.music ? '🎵 Hudba zapnuta' : '🔇 Hudba vypnuta'); }
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') emit('host:prev');
  if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
    e.preventDefault();
    if (s.phase === 'end') return;
    if (s.phase === 'question' && s.question?.type !== 'slide') emit('host:close');
    else emit('host:next');
  }
});

