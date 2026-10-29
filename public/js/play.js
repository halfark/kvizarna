import { $, el, api, toast, SHAPES, clock, revealImage, renderWordcloud } from './common.js';

const pin = new URLSearchParams(location.search).get('pin')?.trim();
const screen = $('#screen');
const tokenKey = `kvz:${pin}`;
const socket = io({ transports: ['websocket', 'polling'] });

let joined = false;
let lastKey = '';
let ticker = null;
let state = null;
let openUpdate = null; // překreslení nástěnky otevřené otázky

const show = (...nodes) => { stopTicker(); screen.replaceChildren(...nodes.flat().filter(Boolean)); };
const msg = (icon, text, sub) => el('div', { class: 'big-msg' }, el('span', { class: 'icon' }, icon), text, sub ? el('div', { style: { fontSize: '.6em', fontWeight: 600, opacity: .85, marginTop: '.5em' } }, sub) : null);
function stopTicker() { if (ticker) cancelAnimationFrame(ticker); ticker = null; }

if (!pin) location.href = '/';

function join(nick) {
  const token = localStorage.getItem(tokenKey);
  socket.emit('player:join', { pin, nick, token }, (res) => {
    if (res?.ok) {
      joined = true;
      localStorage.setItem(tokenKey, res.token);
      $('#hNick').textContent = res.nick;
      return;
    }
    if (res?.loginRequired) return showLogin();
    if (res?.error === 'Zadejte přezdívku.') return showNickForm();
    if (nick !== undefined) toast(res?.error || 'Připojení selhalo', true);
    else show(msg('😕', res?.error || 'Připojení selhalo'), el('a', { class: 'btn secondary', href: '/' }, 'Zpět'));
  });
}

async function showNickForm() {
  let me = null;
  try { me = (await api('/me')).user; } catch {}
  const input = el('input', { maxlength: 24, placeholder: 'Tvoje přezdívka', value: me?.name || '', autocomplete: 'off', required: true });
  const form = el('form', { class: 'card', onsubmit: (e) => { e.preventDefault(); join(input.value); } },
    el('div', { class: 'center muted', style: { marginBottom: '.5em' } }, `Hra ${pin}`),
    input, el('button', { class: 'btn big', style: { width: '100%', marginTop: '.7em' } }, 'Jdu na to!'));
  show(el('div', { class: 'join-box', style: { marginTop: 0 } }, form));
  input.focus();
}

function showLogin() {
  const ret = encodeURIComponent(location.pathname + location.search);
  show(msg('🔒', 'Tato hra vyžaduje přihlášení školním účtem'),
    el('a', { class: 'btn big', href: `/auth/login?return=${ret}` }, 'Přihlásit se účtem Microsoft'));
}

socket.on('connect', () => join(joined ? '' : undefined));
socket.on('player:kicked', () => { localStorage.removeItem(tokenKey); joined = false; show(msg('🚪', 'Učitel tě z hry odebral.')); });
socket.on('disconnect', () => toast('Spojení přerušeno, obnovuji…', true));

socket.on('game:state', (s) => {
  clock.sync(s.serverNow);
  state = s;
  $('#hNick').textContent = s.nick;
  $('#hScore').textContent = s.mode === 'quiz' ? `${s.score} b.` : '';
  const isOpen = s.question?.type === 'open' && (s.phase === 'question' || s.phase === 'results');
  const key = isOpen ? `${s.phase}|${s.index}|open`
    : `${s.phase}|${s.index}|${s.answered}|${s.phase === 'results' ? JSON.stringify(s.stats || '') : ''}`;
  if (key === lastKey) { if (isOpen) openUpdate?.(s); return; }
  openUpdate = null;
  lastKey = key;
  render(s);
});

function send(answer) {
  socket.emit('player:answer', answer, (res) => { if (!res?.ok) toast('Odpověď se nepodařilo odeslat', true); });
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
  return el('div', {}, el('div', { class: 'center', style: { opacity: .8, fontWeight: 600 } }, `Otázka ${s.index + 1} / ${s.total}`),
    s.showOnDevices || q.type === 'pin' ? el('div', { class: 'qtext' }, q.text) : null);
}

function deviceImage(s, q) {
  if (!s.showOnDevices || q.media?.kind !== 'image' || q.type === 'pin' || q.type === 'reveal') return null;
  return el('div', { class: 'media', style: { maxHeight: '28vh' } }, el('img', { src: q.media.url, alt: '', style: { maxHeight: '28vh' } }));
}

function render(s) {
  const q = s.question;
  switch (s.phase) {
    case 'lobby':
      return show(msg('✅', 'Jsi ve hře!', 'Počkej, až učitel spustí kvíz. Tvoje jméno vidíš na tabuli.'));
    case 'preview':
      return show(questionHeader(s, q), deviceImage(s, q), msg('👀', 'Připrav se…', 'Sleduj tabuli'));
    case 'question':
      if (q.type === 'slide') return show(msg('📺', 'Sleduj tabuli'));
      if (q.type === 'open') return show(timerBar(s), questionHeader(s, q), deviceImage(s, q), openUI(s, q, true));
      if (s.answered) return show(msg('⏳', 'Odpověď odeslána', s.mode === 'quiz' ? 'Čekáme na ostatní…' : null));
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
  const buttons = q.options.map((o, i) => {
    const b = el('button', { class: `answer opt-${i}${state.showOnDevices ? ' with-text' : ''}`, onclick: () => {
      if (!multi) return onPick(i);
      chosen.has(i) ? chosen.delete(i) : chosen.add(i);
      b.classList.toggle('selected', chosen.has(i));
    } }, el('span', { class: 'shape' }, SHAPES[i]), state.showOnDevices ? o.text : null);
    return b;
  });
  grid.append(...buttons);
  if (q.options.length === 2 || q.options.length === 3) grid.style.gridTemplateColumns = '1fr';
  const out = [grid];
  if (multi) out.push(el('button', { class: 'btn big', onclick: () => chosen.size ? onPick([...chosen]) : toast('Vyber alespoň jednu možnost') }, 'Odeslat'));
  return out;
}

function textInput(placeholder, onSend, count = 1) {
  const inputs = [...Array(count)].map((_, i) => el('input', { maxlength: count > 1 ? 30 : 100, placeholder: count > 1 ? `${placeholder} ${i + 1}` : placeholder, autocomplete: 'off', style: { marginBottom: '.5em' } }));
  const form = el('form', { class: 'card', onsubmit: (e) => {
    e.preventDefault();
    const vals = inputs.map((x) => x.value.trim()).filter(Boolean);
    if (!vals.length) return;
    onSend(vals);
  } }, inputs, el('button', { class: 'btn big', style: { width: '100%' } }, 'Odeslat'));
  setTimeout(() => inputs[0].focus(), 50);
  return form;
}

function answerUI(s, q) {
  switch (q.type) {
    case 'choice':
      return [deviceImage(s, q), ...optionButtons(q, send, { multi: q.multi }),
        q.multi ? el('div', { class: 'center', style: { opacity: .8 } }, 'Více správných odpovědí') : null];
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
      out.push(...(q.freeText ? [textInput('Co je na obrázku?', (v) => send(v[0]))] : optionButtons(q, send)));
      return out;
    }
    case 'text':
      return [deviceImage(s, q), textInput('Tvoje odpověď', (v) => send(v[0]))];
    case 'wordcloud':
      return [deviceImage(s, q), textInput('Slovo', (v) => send(v), q.maxWords || 1)];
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
  const STATUS = { pending: 'čeká na schválení', hidden: 'skryto učitelem' };
  const input = el('textarea', { maxlength: 500, rows: 3, placeholder: 'Napiš svou odpověď…' });
  const counter = el('div', { class: 'muted', style: { fontSize: '.85em' } });
  const sendBtn = el('button', { class: 'btn big', style: { width: '100%', marginTop: '.5em' } }, 'Odeslat');
  const form = el('form', { class: 'card', onsubmit: (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    socket.emit('player:answer', text, (res) => {
      if (!res?.ok) return toast('Odpověď se nepodařilo odeslat (limit odpovědí nebo stejný text)', true);
      input.value = '';
    });
  } }, input, counter, sendBtn);
  const info = el('div', { class: 'center', style: { opacity: .85, fontSize: '.9em' } });
  const list = el('div', { class: 'open-board' });

  const draw = (st) => {
    const b = st.board || { posts: [], left: 0, mode: 'visible' };
    const canWrite = live && b.left > 0;
    form.classList.toggle('hidden', !canWrite);
    counter.textContent = `Můžeš poslat ještě ${b.left} ${b.left === 1 ? 'odpověď' : b.left < 5 ? 'odpovědi' : 'odpovědí'}.`;
    info.textContent = b.mode === 'hidden' ? 'Odpovědi ostatních učitel zatím skryl.'
      : live && q.allowVotes ? 'Dej 👍 odpovědím, se kterými souhlasíš.' : '';
    const posts = [...b.posts].sort((x, y) => y.votes - x.votes);
    list.replaceChildren(...(posts.length ? posts.map((x) => el('div', { class: `post opt-${colorOf(x.id)}${seen.has(x.id) ? '' : ' new'}` },
      el('div', { class: 'post-text' }, x.text),
      el('div', { class: 'post-foot' },
        el('span', { class: 'post-nick' }, x.mine ? 'Ty' : x.nick || '', x.status && STATUS[x.status] ? el('span', { class: 'post-status', style: { marginLeft: '.4em' } }, STATUS[x.status]) : null),
        q.allowVotes && x.status !== 'pending' && x.status !== 'hidden'
          ? el('button', { class: `vote${x.voted ? ' voted' : ''}`, disabled: !live || x.mine, onclick: () => socket.emit('player:vote', x.id) }, `👍 ${x.votes}`)
          : null)))
      : [el('div', { class: 'muted-light' }, live ? 'Buď první, kdo odpoví!' : 'Žádné odpovědi.')]));
    for (const x of posts) seen.add(x.id);
  };
  draw(s);
  if (live) {
    openUpdate = draw;
    setTimeout(() => input.focus(), 50);
  }
  return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '.8em' } }, form, info, list);
}

function orderUI(q) {
  let items = [...q.items];
  const list = el('div', { class: 'order-list' });
  const draw = () => {
    list.replaceChildren(...items.map((it, pos) => el('div', { class: 'order-item' },
      el('span', { class: 'n' }, pos + 1), it.text,
      el('span', { class: 'mv' },
        el('button', { disabled: pos === 0, onclick: () => { [items[pos - 1], items[pos]] = [items[pos], items[pos - 1]]; draw(); } }, '▲'),
        el('button', { disabled: pos === items.length - 1, onclick: () => { [items[pos + 1], items[pos]] = [items[pos], items[pos + 1]]; draw(); } }, '▼')))));
  };
  draw();
  return [list, el('button', { class: 'btn big', onclick: () => send(items.map((i) => i.i)) }, 'Potvrdit pořadí')];
}

function pinUI(q) {
  let pos = null;
  const img = el('img', { src: q.media?.url, alt: '' });
  const dot = el('div', { class: 'pin-dot mine hidden' });
  const wrap = el('div', { class: 'pin-wrap', onclick: (e) => {
    const r = img.getBoundingClientRect();
    pos = { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
    Object.assign(dot.style, { left: `${pos.x}%`, top: `${pos.y}%` });
    dot.classList.remove('hidden');
    btn.disabled = false;
  } }, img, dot);
  const btn = el('button', { class: 'btn big', disabled: true, onclick: () => pos && send(pos) }, 'Potvrdit místo');
  return [el('div', { class: 'center', style: { opacity: .85 } }, 'Klepni na obrázek'), el('div', { class: 'center' }, wrap), btn];
}

function resultView(s) {
  const q = s.question;
  const r = s.result || {};
  const rank = s.rank ? el('div', { style: { marginTop: '1em', fontSize: '.7em' } }, `Jsi na ${s.rank}. místě z ${s.playerCount}`) : null;
  if (q.type === 'wordcloud') {
    return el('div', {}, el('div', { class: 'qtext', style: { marginBottom: '.5em' } }, q.text),
      s.stats?.cloudHidden ? msg('🙈', 'Díky za odpověď!', 'Učitel odpovědi zatím skryl.') : renderWordcloud(s.stats?.words));
  }
  if (q.type === 'open') return el('div', {}, el('div', { class: 'qtext', style: { marginBottom: '.5em' } }, q.text), openUI(s, q, false));
  if (r.correct == null && !r.missed) return el('div', { class: 'result-neutral big-msg' }, el('span', { class: 'icon' }, '🙌'), 'Díky za odpověď!', rank);
  if (r.missed) return el('div', { class: 'result-neutral big-msg' }, el('span', { class: 'icon' }, '⌛'), 'Nestihl(a) jsi odpovědět', rank);
  if (r.correct) return el('div', { class: 'result-ok big-msg' }, el('span', { class: 'icon' }, '🎉'), 'Správně!', el('div', {}, `+${r.points} b.`), rank);
  if (r.points > 0) return el('div', { class: 'result-neutral big-msg' }, el('span', { class: 'icon' }, '👍'), 'Částečně správně', el('div', {}, `+${r.points} b.`), rank);
  return el('div', { class: 'result-bad big-msg' }, el('span', { class: 'icon' }, '😬'), 'Tentokrát ne', correctText(s), rank);
}

function correctText(s) {
  const q = s.question, sol = s.solution;
  let t = null;
  if (sol?.correct && q.options) t = q.options.filter((_, i) => sol.correct[i]).map((o) => o.text).join(', ');
  else if (sol?.accepted?.length) t = sol.accepted[0];
  else if (sol?.items) t = sol.items.join(' → ');
  return t ? el('div', { style: { fontSize: '.6em', marginTop: '.6em', fontWeight: 600 } }, `Správně: ${t}`) : null;
}

function endView(s) {
  if (s.mode !== 'quiz') return msg('👋', 'Konec', 'Díky za účast!');
  const medal = ['🥇', '🥈', '🥉'][s.rank - 1] || '🏁';
  return msg(medal, s.rank ? `${s.rank}. místo` : 'Konec hry', `Celkem ${s.score} bodů`);
}
