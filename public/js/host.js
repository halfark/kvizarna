import { $, el, toast, SHAPES, clock, renderMedia, revealImage, renderWordcloud } from './common.js';

const params = new URLSearchParams(location.search);
const socket = io({ transports: ['websocket', 'polling'] });
const main = $('#main');
const controls = $('#controls');

let pin = params.get('pin');
let s = null;
let lastStructure = '';
const setMain = (...nodes) => main.replaceChildren(...nodes.flat().filter(Boolean));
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
    }, (r) => {
      if (r?.error) return fatal(r.error);
      pin = r.pin;
      history.replaceState(null, '', `/host.html?pin=${pin}`);
    });
  }
});
socket.on('disconnect', () => toast('Spojení se serverem přerušeno…', true));

function fatal(text) {
  setMain(el('div', { class: 'big-msg' }, text, el('div', {}, el('a', { class: 'btn secondary', href: '/teacher.html', style: { marginTop: '1em' } }, 'Zpět na přehled'))));
  controls.replaceChildren();
}

socket.on('host:state', (state) => {
  clock.sync(state.serverNow);
  s = state;
  render();
});

const emit = (ev, arg) => socket.emit(ev, arg);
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
  $('#tProgress').textContent = s.index >= 0 && s.phase !== 'end' ? `${s.index + 1} / ${s.total}` : s.mode === 'present' ? 'Prezentace' : 'Kvíz';
  $('#tPlayers').textContent = `👥 ${s.players.length}`;
  const tPin = $('#tPin');
  tPin.textContent = `PIN ${s.pin}`;
  tPin.classList.toggle('hidden', s.phase === 'lobby');
  document.title = `${s.title} – ${s.pin}`;

  renderControls(q);
  const structure = `${s.phase}|${s.index}`;
  const fresh = structure !== lastStructure;
  lastStructure = structure;

  switch (s.phase) {
    case 'lobby': return setMain(lobby());
    case 'preview':
    case 'question': return renderQuestion(q, fresh);
    case 'results': return setMain(...results(q));
    case 'leaderboard': return setMain(leaderboard());
    case 'end': return setMain(endScreen());
  }
}

function renderControls(q) {
  const c = [];
  const isSlide = q?.type === 'slide';
  if (s.phase === 'lobby') {
    c.push(btn(s.mode === 'present' ? '▶ Začít prezentaci' : '▶ Spustit kvíz', () => emit('host:next'), 'big'));
    c.push(btn(s.locked ? '🔒 Odemknout připojování' : '🔓 Zamknout připojování', () => emit('host:lock', !s.locked), 'secondary'));
  } else if (s.phase === 'preview') {
    c.push(btn('▶ Spustit odpovídání', () => emit('host:next'), 'big'));
  } else if (s.phase === 'question' && !isSlide) {
    c.push(btn('⏹ Ukončit odpovídání', () => emit('host:close'), 'big'));
  } else if (s.phase !== 'end') {
    c.push(btn(s.index >= s.total - 1 && s.phase !== 'leaderboard' && (s.phase === 'results' || isSlide) ? '🏁 Dokončit' : 'Další ▶', () => emit('host:next'), 'big'));
  }
  if (s.mode === 'present' && s.index > 0 && s.phase !== 'end' && s.phase !== 'lobby') c.unshift(btn('◀ Zpět', () => emit('host:prev'), 'secondary'));
  c.push(el('span', { style: { flex: 1 } }));
  if (s.phase !== 'lobby' && s.phase !== 'end') c.push(el('span', { class: 'pill' }, `Připojte se: ${new URL(s.joinUrl).host} • PIN ${s.pin}`));
  if (s.phase !== 'end') c.push(btn('Ukončit', () => confirm('Opravdu ukončit hru?') && emit('host:end'), 'secondary'));
  else c.push(el('a', { class: 'btn secondary', href: '/teacher.html' }, 'Zpět na přehled'));
  controls.replaceChildren(...c);
}

function lobby() {
  const chips = s.players.map((p) => el('span', {
    class: `player-chip${p.online ? '' : ' offline'}`, title: 'Kliknutím odebrat',
    onclick: () => confirm(`Odebrat hráče ${p.nick}?`) && emit('host:kick', p.id),
  }, p.nick));
  return el('div', {},
    el('div', { class: 'lobby' },
      el('div', { class: 'qr' }, el('img', { src: s.qr, alt: 'QR kód pro připojení' })),
      el('div', {},
        el('div', { style: { fontSize: '1.5em', fontWeight: 600 } }, 'Naskenuj QR kód nebo jdi na'),
        el('div', { style: { fontSize: '2em', fontWeight: 800 } }, new URL(s.joinUrl).host),
        el('div', { style: { fontSize: '1.3em', marginTop: '.5em', opacity: .85 } }, 'a zadej PIN'),
        el('div', { class: 'pin-big' }, s.pin.replace(/(\d{3})(\d{3})/, '$1 $2')),
        s.requireLogin ? el('div', { class: 'pill', style: { display: 'inline-block', marginTop: '.6em' } }, '🔒 Přihlášení školním účtem') : null)),
    el('div', { style: { marginTop: '1.5em', fontSize: '1.2em', fontWeight: 700 } },
      s.players.length ? `Připojeno: ${s.players.length}` : 'Čekáme na hráče…'),
    el('div', { class: 'players' }, chips));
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
  const box = el('div', { class: 'answered-count' }, `${s.stats?.answered ?? 0}`, el('small', {}, 'odpovědí'));
  return box;
}

function optionTiles(q, { counts = null, solution = false } = {}) {
  return el('div', { class: 'answer-grid', style: { gridTemplateColumns: q.options.length > 4 ? '1fr 1fr 1fr' : '1fr 1fr' } },
    q.options.map((o, i) => el('div', { class: `answer opt-${i}${solution && !o.correct ? ' dim' : ''}` },
      el('span', { class: 'shape' }, SHAPES[i]), o.text,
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
    if (q.multi) parts.push(el('div', { class: 'center' }, 'Může být více správných odpovědí'));
  } else if (q.type === 'wordcloud') {
    if (!m) center.remove();
    parts.push(cloudEl());
  } else if (q.type === 'open') {
    if (!m) center.remove();
    parts.push(openBoardEl(q));
  } else if (q.type === 'order') {
    parts.push(el('div', { class: 'big-msg' }, '🔢 Seřaďte položky na svém zařízení'));
  } else if (q.type === 'pin') {
    parts.push(el('div', { class: 'big-msg', style: { fontSize: '1.2em' } }, '📍 Označte místo na svém zařízení'));
  } else {
    parts.push(el('div', { class: 'big-msg', style: { fontSize: '1.2em' } }, '⌨️ Napište odpověď na svém zařízení'));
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
    el('button', { class: `chip${st.cloudHidden ? '' : ' active'}`, onclick: () => emit('host:cloudMode', false) }, '👁 Zobrazit'),
    el('button', { class: `chip${st.cloudHidden ? ' active' : ''}`, onclick: () => emit('host:cloudMode', true) }, '🙈 Skrýt vše'),
    el('span', { style: { flex: 1 } }),
    hiddenWords.length ? el('button', { class: 'chip', onclick: () => { showHiddenWords = !showHiddenWords; render(); } }, `Skrytá slova (${hiddenWords.length})`) : null,
    !st.cloudHidden && visible.length ? el('span', { style: { opacity: .75, fontSize: '.85em' } }, 'Kliknutím na slovo ho skryjete') : null);

  const parts = [toolbar];
  if (st.cloudHidden) {
    parts.push(el('div', { class: 'big-msg', style: { fontSize: '1.4em', padding: '1em 0' } },
      el('span', { class: 'icon' }, '🙈'), `Odpovědi jsou skryté (${st.answered ?? 0} odpovědí)`,
      el('div', {}, el('button', { class: 'btn', style: { marginTop: '.6em' }, onclick: () => emit('host:cloudMode', false) }, 'Odkrýt word cloud'))));
  } else {
    parts.push(renderWordcloud(visible, { onClick: (w) => setWord(w, true), seen: seenWords }));
  }
  if (showHiddenWords && hiddenWords.length) {
    parts.push(el('div', { class: 'pending' }, el('b', {}, 'Skrytá slova'),
      hiddenWords.map((w) => el('div', { class: 'pending-row' }, el('span', {}, `${w.text} ×${w.count}`),
        el('button', { class: 'btn small secondary', onclick: () => setWord(w, false) }, 'Obnovit')))));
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
    modeBtn('visible', '👁 Zobrazovat hned'), modeBtn('approve', '✅ Schvalovat'), modeBtn('hidden', '🙈 Skrýt vše'),
    el('span', { style: { flex: 1 } }),
    hidden.length ? el('button', { class: 'chip', onclick: () => { showHiddenPosts = !showHiddenPosts; render(); } }, `Skryté (${hidden.length})`) : null,
    el('span', { class: 'pill' }, `${posts.length} odpovědí`));

  const voteBtn = (x) => (q.allowVotes
    ? el('button', { class: `vote${x.hostVoted ? ' voted' : ''}`, title: 'Hlasovat', onclick: () => emit('host:vote', x.id) }, `👍 ${x.votes}`) : null);
  const box = (x) => el('div', { class: `post opt-${postColor(x.id)}${x === visible[0] && x.votes > 0 ? ' top' : ''}${seenPosts.has(x.id) ? '' : ' new'}` },
    el('div', { class: 'post-text' }, x.text),
    el('div', { class: 'post-foot' },
      q.showNames ? el('span', { class: 'post-nick' }, x.nick) : el('span'),
      el('span', { class: 'post-actions' }, voteBtn(x),
        el('button', { class: 'post-btn', title: 'Skrýt', onclick: () => moderate(x.id, 'hidden') }, '✕'))));

  const parts = [toolbar];
  if (pending.length) {
    parts.push(el('div', { class: 'pending' }, el('b', {}, `Čeká na schválení (${pending.length})`),
      pending.map((x) => el('div', { class: 'pending-row' }, el('span', {}, q.showNames ? `${x.nick}: ` : '', x.text),
        el('button', { class: 'btn small', onclick: () => moderate(x.id, 'visible') }, '✓ Zobrazit'),
        el('button', { class: 'btn small danger', onclick: () => moderate(x.id, 'hidden') }, '✕')))));
  }
  if (st.mode === 'hidden') {
    parts.push(el('div', { class: 'big-msg', style: { fontSize: '1.4em', padding: '1em 0' } },
      el('span', { class: 'icon' }, '🙈'), `Odpovědi jsou skryté (${visible.length})`,
      el('div', {}, el('button', { class: 'btn', style: { marginTop: '.6em' }, onclick: () => emit('host:openMode', 'visible') }, 'Odkrýt odpovědi'))));
  } else {
    parts.push(el('div', { class: 'open-board' }, visible.length ? visible.map(box)
      : el('div', { class: 'muted-light' }, pending.length ? 'Schvalte odpovědi, aby se zobrazily…' : 'Zatím žádné odpovědi…')));
  }
  if (showHiddenPosts && hidden.length) {
    parts.push(el('div', { class: 'pending' }, el('b', {}, 'Skryté odpovědi'),
      hidden.map((x) => el('div', { class: 'pending-row' }, el('span', {}, x.text),
        el('button', { class: 'btn small secondary', onclick: () => moderate(x.id, 'visible') }, 'Obnovit')))));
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
    el('div', { class: 'center', style: { fontSize: '1.3em', fontWeight: 700 } }, `Zcela správně: ${st.fullyCorrect ?? 0} z ${st.answered ?? 0}`)];
  }

  if (q.type === 'pin') {
    const wrap = el('div', { class: 'pin-wrap' }, el('img', { src: q.media?.url, alt: '', style: { maxHeight: '56vh' } }));
    const r = q.pin.r;
    wrap.append(el('div', { class: 'pin-zone', style: { left: `${q.pin.x - r}%`, top: `${q.pin.y - r * (q.pin.aspect || 1)}%`, width: `${2 * r}%`, height: `${2 * r * (q.pin.aspect || 1)}%` } }));
    for (const p of st.pins || []) wrap.append(el('div', { class: `pin-dot ${p.correct ? 'ok' : 'bad'}`, style: { left: `${p.x}%`, top: `${p.y}%` } }));
    const ok = (st.pins || []).filter((p) => p.correct).length;
    return [head, el('div', { class: 'center' }, wrap), el('div', { class: 'center', style: { fontSize: '1.3em', fontWeight: 700 } }, `Trefilo se: ${ok} z ${st.answered ?? 0}`)];
  }

  // text / reveal bez možností
  const accepted = q.accepted?.length ? el('div', { class: 'host-q', style: { background: 'var(--ok)', color: '#fff' } }, `✔ ${q.accepted.join(' / ')}`) : null;
  const groups = el('div', { class: 'players', style: { justifyContent: 'center' } }, (st.groups || []).map((g) =>
    el('span', { class: 'player-chip', style: { background: g.correct ? '#d3f9d8' : '#fff', cursor: 'default', textDecoration: 'none' } }, `${g.text} ×${g.count}`)));
  const small = m ? el('div', { class: 'host-media', style: { maxHeight: '35vh' } }, m.node) : null;
  return [head, small, accepted, groups];
}

function leaderboard() {
  return el('div', { class: 'leaderboard' }, el('h1', { class: 'center' }, 'Průběžné pořadí'),
    (s.ranking || []).slice(0, 8).map((r) => el('div', { class: 'lrow' }, el('span', {}, `${r.rank}.`), el('span', {}, r.nick), el('span', {}, r.score))));
}

function endScreen() {
  if (s.mode === 'present') return el('div', { class: 'big-msg' }, el('span', { class: 'icon' }, '👏'), 'Konec prezentace');
  const r = s.ranking || [];
  const place = (i, cls) => r[i] ? el('div', { class: cls }, ['🥇', '🥈', '🥉'][i], el('div', {}, r[i].nick), el('div', { style: { fontWeight: 600 } }, `${r[i].score} b.`)) : el('div', { class: cls, style: { visibility: 'hidden' } });
  return el('div', {}, el('h1', { class: 'center', style: { fontSize: '2.5em' } }, '🏆 Výsledky'),
    el('div', { class: 'podium' }, place(1, 'p2'), place(0, 'p1'), place(2, 'p3')));
}

$('#btnFull').onclick = toggleFull;
function toggleFull() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}

document.addEventListener('keydown', (e) => {
  if (!s || e.target.closest('input, textarea')) return;
  if (e.key === 'f' || e.key === 'F') toggleFull();
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') emit('host:prev');
  if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
    e.preventDefault();
    if (s.phase === 'end') return;
    if (s.phase === 'question' && s.question?.type !== 'slide') emit('host:close');
    else emit('host:next');
  }
});

