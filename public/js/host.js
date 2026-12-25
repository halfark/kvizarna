import { $, el, toast, SHAPES, shapeIcon, clock, renderMedia, youtubeEmbed, YT_REFERRER, revealImage, renderWordcloud, keepAwake, nextCountdown, preloadImage, motionSetting, setMotion, applyTheme, TEAMS, teamName, creditLine } from './common.js';
import * as audio from './audio.js';
import { t, setLang, lang, optionText } from './i18n.js';
import { avatarEl } from './avatar.js';
import { getArena } from './snow-map.js';
import { renderMiniHost, tickMiniHost } from './minigame-ui.js';
import { mathQuestionVisual, mathResultVisual, prettyExpr } from './mathui.js';
import { isMath, mathSolutionText } from './mathq.js';
import { moreQuestionVisual, moreResultVisual, drawGallery } from './moreui.js';
import { isMore, moreSolutionText, seededShuffle } from './moreq.js';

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
      allowChange: params.get('change') !== '0',
      shuffleAnswers: params.get('shuffle') === '1',
      noTimer: params.get('timer') === '0',
      manual: params.get('manual') === '1',
      tempo: params.get('tempo') || 'normal',
      feedback: params.get('feedback') !== '0',
      theme: params.get('theme') || undefined,
      teams: Number(params.get('teams') || 0),
      ffa: params.get('ffa') === '1',
      ctf: params.get('ctf') === '1',
      teamPick: params.get('teamPick') || 'auto',
      qa: params.get('qa') === '1',
      qaMode: params.get('qaMode') || 'visible',
      minutes: Number(params.get('minutes') || 5),
      arena: params.get('arena') || undefined,
      balls: Number(params.get('balls') || 3),
      limit: params.get('limit') || 'time',
      target: Number(params.get('target') || 500),
      sabotage: params.get('sabotage') !== '0',
      continuePin: params.get('continue') || undefined,
      extraQuizIds: (params.get('extra') || '').split(',').filter(Boolean).map(Number),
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
  applyTheme(s.theme, s.look);
  document.body.classList.toggle('phase-lobby', s.phase === 'lobby');
  render();
  preloadImage(s.nextImage);
});

const emit = (ev, arg, ack) => (ack ? socket.emit(ev, arg, ack) : socket.emit(ev, arg));
const btn = (label, onclick, cls = '') => el('button', { class: `btn ${cls}`, onclick }, label);

/* ---------- YouTube u otázek ----------
   Přehrávač žije mimo #main: přesun iframu v DOM by ho znovu načetl a píseň by začala od začátku
   (stalo by se to při každém překreslení, např. otázka → výsledky). Leží jako fixed nad místem .yt-slot.
   - viditelné video: při otázce je nad .yt-slot, horní lišta s názvem videa je zakrytá (poznej píseň);
   - media.hidden (jen zvuk): při otázce je neviditelný, místo videa je ekvalizér s ovládáním;
   s výsledky se video odhalí celé. */
let jukebox = null; // { key, index, wrap, iframe }
const ytCmd = (func, args = []) => jukebox?.iframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');

function jukeboxPanel(m, key) {
  if (jukebox?.key !== key) {
    closeJukebox();
    const iframe = el('iframe', { src: `${youtubeEmbed(m.url)}&autoplay=1&enablejsapi=1&cc_load_policy=0&iv_load_policy=3&origin=${encodeURIComponent(location.origin)}`, allow: 'autoplay; encrypted-media; fullscreen', allowfullscreen: true, referrerPolicy: YT_REFERRER });
    const wrap = el('div', { class: 'jukebox' }, iframe, el('div', { class: 'yt-title-cover' }, '🎵'));
    document.body.append(wrap);
    jukebox = { key, index: s.index, wrap, iframe };
    // Titulky by prozradily text písně – vypneme je, jakmile se přehrávač rozběhne (YouTube je zapíná podle nastavení prohlížeče).
    iframe.addEventListener('load', () => { for (const t of [800, 2000, 4000, 8000]) setTimeout(() => ytCmd('unloadModule', ['captions']), t); });
  }
  if (!m.hidden) return el('div', { class: 'yt-slot' });
  return el('div', { class: 'yt-audio' },
    el('div', { class: 'eq' }, el('span'), el('span'), el('span'), el('span'), el('span')),
    el('div', { class: 'yt-audio-btns' },
      el('button', { class: 'btn secondary', title: 'Od začátku', onclick: () => { ytCmd('seekTo', [0, true]); ytCmd('playVideo'); } }, '⏮'),
      el('button', { class: 'btn secondary', title: 'Přehrát', onclick: () => ytCmd('playVideo') }, '▶'),
      el('button', { class: 'btn secondary', title: 'Pozastavit', onclick: () => ytCmd('pauseVideo') }, '⏸')));
}

function closeJukebox() {
  jukebox?.wrap.remove();
  jukebox = null;
}

/** Položí přehrávač nad .yt-slot (je-li na obrazovce), jinak ho drží skrytý; před výsledky zakryje název videa. */
function placeJukebox() {
  if (!jukebox) return;
  const slot = $('.yt-slot', main);
  jukebox.wrap.classList.toggle('revealed', Boolean(slot));
  jukebox.wrap.classList.toggle('cover', s.phase !== 'results');
  if (!slot) return;
  const r = slot.getBoundingClientRect();
  Object.assign(jukebox.wrap.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
}
addEventListener('resize', placeJukebox);
main.addEventListener('scroll', placeJukebox);

function media(q, index) {
  if (!q.media) return null;
  const key = `${index}:${q.media.url}`;
  // Držíme jen média kolem aktuální otázky – u dlouhých prezentací by jinak rostla paměť.
  for (const k of mediaCache.keys()) if (Math.abs(Number(k.split(':')[0]) - index) > 2) mediaCache.delete(k);
  if (!mediaCache.has(key)) {
    if (q.type === 'reveal') mediaCache.set(key, revealImage(q.media.url, q.reveal.cols, q.reveal.rows, q.id));
    else if (q.type === 'pin') mediaCache.set(key, { node: el('div', { class: 'pin-wrap' }, el('img', { src: q.media.url, alt: '' })) });
    else if (q.media.kind === 'youtube' && q.type !== 'slide') mediaCache.set(key, { node: jukeboxPanel(q.media, key) });
    else mediaCache.set(key, { node: renderMedia(q.media, { autoplay: true }) });
  }
  return mediaCache.get(key);
}

function render() {
  const q = s.question;
  $('#tTitle').textContent = s.title;
  $('#tProgress').textContent = s.mode === 'snow' ? `❄️ ${t('h.snowTitle')}` : s.mini ? t(s.mode === 'fish' ? 'h.fishTitle' : 'h.cafeTitle') : s.index >= 0 && s.phase !== 'end' ? `${s.index + 1} / ${s.total}` : s.mode === 'present' ? t('h.present') : t('h.quiz');
  $('#tPlayers').textContent = `👥 ${s.players.length}`;
  // Během hry se lze stále připojit – adresa, PIN a malý QR kód jsou v záhlaví.
  const tPin = $('#tPin');
  $('#tPinText').textContent = t('h.joinShort', { host: new URL(s.joinUrl).host, pin: formatPin(s.pin) });
  if ($('#tPinQr').getAttribute('src') !== s.qr) $('#tPinQr').src = s.qr;
  tPin.title = t('h.zoomQr');
  tPin.classList.toggle('hidden', s.phase === 'lobby' || s.phase === 'end' || s.locked);
  document.title = `${s.title} – ${s.pin}`;
  // Průběh kvízu/prezentace – pruh nahoře se plynule posouvá.
  const prog = $('#progress');
  prog.classList.toggle('hidden', s.index < 0 || s.phase === 'end' || s.phase === 'lobby');
  prog.firstElementChild.style.width = `${((s.index + 1) / Math.max(1, s.total)) * 100}%`;

  renderControls(q);
  renderNotes(q);
  renderSource(q);
  renderQa();
  const structure = `${s.phase}|${s.index}`;
  const fresh = structure !== lastStructure;
  lastStructure = structure;
  soundForState(fresh);
  if (s.phase !== 'play') { disposeSnow(); clearInterval(miniTick); miniTick = null; }
  if (jukebox && (jukebox.index !== s.index || !['preview', 'question', 'results'].includes(s.phase))) closeJukebox();

  switch (s.phase) {
    case 'lobby': return fresh || lobbyChanged() ? setMain(lobby()) : undefined;
    case 'play': return s.mode === 'snow' ? renderSnowPlay() : renderMiniPlay();
    case 'preview':
    case 'question': renderQuestion(q, fresh); return placeJukebox();
    case 'results': setMain(...results(q)); return placeJukebox();
    case 'leaderboard': return fresh ? setMain(leaderboard()) : undefined;
    case 'end': return fresh ? setMain(endScreen()) : $('.fb-panel', main)?.replaceWith(feedbackPanel());
  }
}

let menuOpen = false;
// Klik mimo nabídku ⚙️ ji zavře.
document.addEventListener('pointerdown', (e) => {
  if (menuOpen && !e.target.closest('.ctl-menu')) { menuOpen = false; $('.ctl-menu')?.removeAttribute('open'); }
});

function renderControls(q) {
  const c = [];
  const isSlide = q?.type === 'slide';
  if (s.phase === 'lobby') {
    c.push(btn({ present: t('h.startPresent'), snow: t('h.startSnow'), fish: t('h.startFish'), cafe: t('h.startCafe') }[s.mode] || t('h.startQuiz'), () => emit('host:next'), 'big'));
    c.push(btn(s.locked ? t('h.unlock') : t('h.lock'), () => emit('host:lock', !s.locked), 'secondary'));
    if (s.teams) c.push(btn('🔀 Rozlosovat týmy', () => emit('host:shuffleTeams'), 'secondary'));
    // Koulovaná s týmy: „ukořisti vlajku“ jde zapnout/vypnout až do startu hry.
    if (s.mode === 'snow' && s.teams) c.push(btn(s.snow?.ctf ? t('h.ctfOn') : t('h.ctfOff'), () => emit('host:snowCtf', !s.snow?.ctf), 'secondary'));
    // Koulovaná: kolik koulí dostane žák za správnou odpověď (1–6), dokola klikáním.
    if (s.mode === 'snow') c.push(btn(t('h.ballsBtn', { n: s.snow?.perAnswer ?? 3 }), () => emit('host:snowBalls', ((s.snow?.perAnswer ?? 3) % 6) + 1), 'secondary'));
  } else if (s.phase === 'play' && s.mini) {
    c.push(btn(t('h.endGame'), () => confirm(t('h.endGameQ')) && emit('host:end'), 'big'));
    if (s.mini.limit !== 'money') {
      c.push(btn('➕ 1 min', () => emit('host:mgTime', 1), 'secondary'));
      c.push(btn('➖ 1 min', () => emit('host:mgTime', -1), 'secondary'));
    }
  } else if (s.phase === 'play') {
    c.push(btn('🏁 Ukončit koulovanou', () => confirm('Ukončit hru a ukázat výsledky?') && emit('host:end'), 'big'));
  } else if (s.phase === 'preview') {
    c.push(btn(t('h.openAnswers'), () => emit('host:next'), 'big'));
  } else if (s.phase === 'question' && !isSlide) {
    c.push(btn(t('h.close'), () => emit('host:close'), 'big'));
  } else if (s.phase !== 'end') {
    c.push(btn(s.index >= s.total - 1 && s.phase !== 'leaderboard' && (s.phase === 'results' || isSlide) ? t('h.finish') : t('h.next'), () => emit('host:next'), 'big'));
    // Kvíz: odpočet k další otázce s možností ho zastavit (třeba když chce učitel otázku vysvětlit).
    if (s.mode === 'quiz' && !s.manual && ['results', 'leaderboard'].includes(s.phase) && !isSlide) {
      if (s.autoPaused) c.push(el('span', { class: 'next-count paused' }, t('next.paused')));
      // Projektor k 3 – 2 – 1 pípá (telefony ne – třicet pípajících telefonů by byl zmatek). Ztlumí se s ostatními efekty.
      else { const cd = nextCountdown(s, t, 'next-count', { onCount: (n, left) => audio.sfx.countBeep(n === 1 ? left : null) }); if (cd) c.push(cd); }
      c.push(el('button', { class: 'btn secondary', title: t('next.pauseHint'), onclick: () => emit('host:autoNext', !s.autoPaused) }, s.autoPaused ? t('next.resume') : t('next.pause')));
    }
  }
  if (s.mode === 'present' && s.index > 0 && s.phase !== 'end' && s.phase !== 'lobby') c.unshift(btn(t('h.prev'), () => emit('host:prev'), 'secondary'));
  c.push(el('span', { style: { flex: 1 } }));
  if (s.qa && s.phase !== 'end') {
    const open = s.qa.items.filter((x) => x.status === 'visible' || x.status === 'pending').length;
    c.push(el('button', { class: `btn secondary${qaOpen ? ' on' : ''}`, title: 'Dotazy žáků (klávesa D)', onclick: toggleQa }, `❓ Dotazy${open ? ` (${open})` : ''}`));
  }
  if (q?.notes && s.phase !== 'end' && s.phase !== 'lobby') {
    c.push(el('button', { class: `btn secondary${notesOpen ? ' on' : ''}`, title: t('h.notesKey'), onclick: toggleNotes }, `📝 ${t('h.notes')}`));
  }
  // Přepínače, které se během hry mění jen občas, jsou v nabídce ⚙️ – ovládání se tak vejde do jednoho řádku i na nižší projektor.
  const opts = [];
  const opt = (label, hint, onclick, on = false) => opts.push(el('button', { class: `btn secondary${on ? ' on' : ''}`, onclick }, el('span', {}, label), el('small', {}, hint)));
  if (s.mode === 'quiz' && ['preview', 'question', 'results', 'leaderboard'].includes(s.phase)) {
    opt(s.noTimer ? t('h.timerOff') : t('h.timerOn'), t('h.timerHint'), () => emit('host:timer', s.noTimer), !s.noTimer);
    opt(s.manual ? t('h.manualOn') : t('h.manualOff'), t('h.manualHint'), () => emit('host:manual', !s.manual), s.manual);
    if (!s.manual) opt(s.tempo === 'fast' ? t('h.tempoFast') : t('h.tempoNormal'), t('h.tempoHint'), () => emit('host:tempo', s.tempo === 'fast' ? 'normal' : 'fast'));
  }
  // Přepnutí kvíz ⇄ prezentace – žáci, body i místo v kvízu zůstávají.
  if (['quiz', 'present'].includes(s.mode) && s.phase !== 'end') {
    opt(t(s.mode === 'quiz' ? 'h.toPresent' : 'h.toQuiz'), t(s.mode === 'quiz' ? 'h.toPresentHint' : 'h.toQuizHint'), () => { menuOpen = false; emit('host:mode', s.mode === 'quiz' ? 'present' : 'quiz'); });
  }
  if (opts.length) {
    const menu = el('details', { class: 'ctl-menu', open: menuOpen, ontoggle: (e) => { menuOpen = e.target.open; } },
      el('summary', { class: 'btn secondary', title: t('h.settings') }, `⚙️ ${t('h.settings')}`), el('div', { class: 'ctl-pop' }, opts));
    c.push(menu);
  }
  // Kvíz jde ukončit kdykoli – rovnou se vyhlásí výsledky (stupně vítězů). Body za dosavadní odpovědi zůstávají.
  const early = s.scored && s.mode === 'quiz' && s.phase !== 'lobby' && s.phase !== 'end';
  if (early) {
    const left = s.total - s.index - (['results', 'leaderboard'].includes(s.phase) ? 1 : 0);
    // Po poslední otázce dělá totéž hlavní tlačítko „Dokončit“.
    if (left > 0 || s.phase === 'question' || s.phase === 'preview') c.push(btn(t('h.endEarly'), () => confirm(left > 0 ? t('h.endEarlyConfirm', { n: left }) : t('h.endConfirm')) && emit('host:end'), 'secondary'));
  } else if (s.phase !== 'end') c.push(btn(t('h.end'), () => confirm(t('h.endConfirm')) && emit('host:end'), 'secondary'));
  else {
    // Žáci zůstávají připojení – učitel vybere další kvíz a aktivitu a hraje se dál pod stejným PINem.
    c.push(el('a', { class: 'btn big', href: `/teacher.html?continue=${s.pin}`, title: t('h.continueHint') }, t('h.continue')));
    c.push(el('a', { class: 'btn secondary', href: '/teacher.html' }, t('h.backToList')));
  }
  controls.replaceChildren(...c);
}

/* ---------- Poznámky pro učitele (klávesa N) ---------- */
let notesOpen = false;
try { notesOpen = localStorage.getItem('kvz:notes') === '1'; } catch {}
function toggleNotes() {
  notesOpen = !notesOpen;
  try { localStorage.setItem('kvz:notes', notesOpen ? '1' : '0'); } catch {}
  renderControls(s.question);
  renderNotes(s.question);
}
function renderNotes(q) {
  let box = $('#hostNotes');
  const show = notesOpen && q?.notes && s.phase !== 'lobby' && s.phase !== 'end';
  if (!show) return box?.remove();
  if (!box) {
    box = el('aside', { id: 'hostNotes', class: 'host-notes' });
    controls.before(box);
  }
  box.replaceChildren(el('b', {}, `📝 ${t('h.notes')}`), el('div', {}, q.notes));
}

// Zdroj informací – drobně dole nad ovládáním.
function renderSource(q) {
  let box = $('#hostSource');
  const show = q?.source && s.phase !== 'lobby' && s.phase !== 'end';
  if (!show) return box?.remove();
  if (!box) {
    box = el('div', { id: 'hostSource', class: 'host-source' });
    controls.before(box);
  }
  box.textContent = `${t('h.source')}: ${q.source}`;
}

// Lobby překreslujeme jen při změně hráčů – jinak by se animace avatarů pořád restartovaly.
let lobbyKey = '';
function lobbyChanged() {
  const key = JSON.stringify([s.locked, s.teams, s.snow?.ctf, s.snow?.perAnswer, s.players.map((p) => [p.id, p.nick, p.online, p.needsNick, p.avatar, p.team])]);
  if (key === lobbyKey) return false;
  lobbyKey = key;
  return true;
}

const tiles = new Map(); // id hráče -> dlaždice v lobby (cíl pro reakce a koule)
function lobby() {
  lobbyChanged();
  tiles.clear();
  const seen = lobby.seen || (lobby.seen = new Set());
  const looks = lobby.looks || (lobby.looks = new Map()); // poslední avatar hráče – po převlečení avatar poskočí
  const tile = (p, i) => {
    const look = JSON.stringify(p.avatar);
    const changed = looks.has(p.id) && looks.get(p.id) !== look;
    looks.set(p.id, look);
    const node = el('button', {
      class: `lobby-player${p.online ? '' : ' offline'}${seen.has(p.id) ? '' : ' new'}${changed ? ' changed' : ''}`, title: 'Kliknutím přejmenovat, přesunout nebo odebrat',
      onclick: () => openPlayerMenu(p),
    }, avatarEl(p.avatar, s.teams ? 64 : 76, { anim: true, delay: (i % 7) * 0.19 }), el('span', { class: 'lobby-nick' }, p.nick));
    seen.add(p.id);
    tiles.set(p.id, node);
    return node;
  };
  const list = s.players.filter((p) => !p.needsNick);
  let playersBox;
  if (s.teams) {
    const col = (team, members) => el('div', { class: 'team-col', style: `--tc:${TEAMS[team].color}` },
      el('h3', {}, teamName(team, lang()), el('span', { class: 'pill' }, members.length)),
      el('div', { class: 'lobby-players' }, members.map(tile)));
    const free = list.filter((p) => p.team == null);
    playersBox = el('div', {},
      el('div', { class: 'team-cols', style: `--n:${Math.min(s.teams, 4)}` }, [...Array(s.teams)].map((_, team) => col(team, list.filter((p) => p.team === team)))),
      free.length ? el('div', { style: { marginTop: '.8em' } }, el('b', {}, t('h.choosingTeam', { n: free.length })), el('div', { class: 'lobby-players' }, free.map(tile))) : null);
  } else {
    playersBox = el('div', { class: 'lobby-players' }, list.map(tile));
  }
  return el('div', {},
    el('div', { class: 'lobby' },
      el('div', { class: 'qr-box' },
        el('button', { class: 'qr', type: 'button', title: t('h.zoomQr'), onclick: openQr }, el('img', { src: s.qr, alt: 'QR' })),
        el('button', { class: 'btn small secondary qr-zoom', type: 'button', onclick: openQr }, t('h.zoomQr'))),
      el('div', {},
        s.mode === 'snow' ? el('div', { class: 'pill', style: { display: 'inline-block', marginBottom: '.6em', fontSize: '1.1em' } }, `❄️ ${t('h.snowTitle')}`) : null,
        s.mini ? el('div', { class: 'pill', style: { display: 'inline-block', marginBottom: '.6em', fontSize: '1.1em' } }, t(s.mode === 'fish' ? 'h.fishTitle' : 'h.cafeTitle')) : null,
        el('div', { style: { fontSize: '1.5em', fontWeight: 600 } }, t('h.scan')),
        el('div', { style: { fontSize: '2em', fontWeight: 800 } }, new URL(s.joinUrl).host),
        el('div', { style: { fontSize: '1.3em', marginTop: '.5em' } }, t('h.enterPin')),
        el('div', { class: 'pin-big' }, formatPin(s.pin)),
        joinLink(),
        s.requireLogin ? el('div', { class: 'pill', style: { display: 'inline-block', marginTop: '.6em' } }, t('h.login')) : null,
        s.mode === 'snow' ? el('div', { style: { marginTop: '.8em', maxWidth: '36em', fontSize: '1.05em' } }, t('h.snowRules', { m: s.snow?.minutes ?? 5, b: s.snow?.perAnswer ?? 3 }), s.teams ? '' : ` ${t('h.snowFfa')}`, s.snow?.ctf ? ` ${t('h.snowCtf')}` : '',
          s.snow?.arenaLabel ? el('div', { style: { marginTop: '.4em', fontWeight: 800 } }, `🗺️ ${t('h.arena')}: ${s.snow.arenaLabel}`) : null) : null,
        s.mini ? el('div', { style: { marginTop: '.8em', maxWidth: '36em', fontSize: '1.05em' } },
          s.mode === 'fish' ? t('h.fishRules', { m: s.mini.minutes })
            : `${t('h.cafeRules')} ${s.mini.limit === 'money' ? t('h.cafeMoney', { n: s.mini.target }) : t('h.cafeTime', { m: s.mini.minutes })}`) : null)),
    el('div', { style: { marginTop: '1.2em', fontSize: '1.2em', fontWeight: 700 } },
      s.players.length ? t('h.joined', { n: s.players.filter((p) => p.online).length }) : t('h.waiting'),
      // Odpojení žáci (vypadla wifi, zavřený prohlížeč) se nepočítají; učitel je může z čekárny odebrat.
      s.players.some((p) => !p.online) ? el('span', { style: { fontWeight: 400, marginLeft: '.6em' } }, t('h.offline', { n: s.players.filter((p) => !p.online).length }),
        ' ', el('button', { class: 'btn small secondary', type: 'button', onclick: () => emit('host:pruneOffline') }, t('h.pruneOffline'))) : null,
      s.players.some((p) => p.needsNick) ? el('span', { style: { fontWeight: 400, marginLeft: '.6em' } }, t('h.renaming', { n: s.players.filter((p) => p.needsNick).length })) : null,
      list.length > 1 ? el('span', { style: { fontWeight: 400, marginLeft: '.8em', opacity: 0.85, fontSize: '.85em' } }, t('h.lobbyFun')) : null),
    playersBox);
}

/* ---------- Lobby: reakce a sněhové koule od žáků ---------- */
socket.on('lobby:fx', (fx) => {
  if (s?.phase !== 'lobby' || document.documentElement.classList.contains('reduce-motion')) return;
  const from = tiles.get(fx.from);
  if (!from?.isConnected) return;
  if (fx.type === 'react') {
    const e = el('span', { class: 'fx-emoji' }, fx.emoji);
    from.append(e);
    setTimeout(() => e.remove(), 1900);
  }
  if (fx.type === 'snow') {
    const to = tiles.get(fx.to);
    if (to?.isConnected) flyBall(from, to);
  }
});

function flyBall(from, to) {
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const x0 = a.left + a.width / 2, y0 = a.top + a.height * 0.35, x1 = b.left + b.width / 2, y1 = b.top + b.height * 0.35;
  const ball = el('div', { class: 'fx-ball', style: { left: `${x0}px`, top: `${y0}px` } });
  document.body.append(ball);
  const dx = x1 - x0, dy = y1 - y0;
  const lift = Math.min(220, 60 + Math.hypot(dx, dy) * 0.35);
  const anim = ball.animate([
    { transform: 'translate(0, 0) scale(.8)' },
    { transform: `translate(${dx / 2}px, ${dy / 2 - lift}px) scale(1.25)`, offset: 0.5 },
    { transform: `translate(${dx}px, ${dy}px) scale(1)` },
  ], { duration: 650, easing: 'linear' });
  audio.sfx.swoosh();
  anim.onfinish = () => {
    ball.remove();
    const splat = el('span', { class: 'fx-splat' });
    to.append(splat);
    to.classList.add('hit');
    setTimeout(() => { splat.remove(); to.classList.remove('hit'); }, 1100);
  };
}

/* ---------- Dotazy žáků (Q&A) – panel pro učitele a zvýrazněný dotaz ---------- */
let qaOpen = false;
let qaNames = false;
function toggleQa() {
  if (!s?.qa) return;
  qaOpen = !qaOpen;
  renderControls(s.question);
  renderQa();
}
function renderQa() {
  const qa = s.qa;
  let spot = $('#qaSpot');
  const item = qa?.spotlight && qa.items.find((x) => x.id === qa.spotlight);
  if (!item || s.phase === 'play') spot?.remove();
  else {
    if (!spot) { spot = el('div', { id: 'qaSpot', class: 'qa-spot', title: 'Kliknutím zrušíte zvýraznění', onclick: () => emit('host:qaSpotlight', null) }); document.body.append(spot); }
    spot.replaceChildren(el('small', {}, `❓ ${t('h.qaFrom')} · 👍 ${item.votes}`), item.text);
  }
  let panel = $('#qaPanel');
  if (!qaOpen || !qa || s.phase === 'end') return panel?.remove();
  if (!panel) { panel = el('aside', { id: 'qaPanel', class: 'qa-panel' }); document.body.append(panel); }
  const order = { pending: 0, visible: 1, answered: 2, hidden: 3 };
  const items = qa.items.filter((x) => x.status !== 'hidden').sort((a, b) => order[a.status] - order[b.status] || b.votes - a.votes || a.at - b.at);
  const hidden = qa.items.filter((x) => x.status === 'hidden');
  const set = (id, status) => emit('host:qa', { id, status });
  const mode = (m, label) => el('button', { class: `chip${qa.mode === m ? ' active' : ''}`, onclick: () => emit('host:qaMode', m) }, label);
  panel.replaceChildren(
    el('h3', {}, `❓ Dotazy žáků`, el('span', { style: { flex: 1 } }), el('button', { class: 'btn small ghost', title: 'Zavřít (D)', onclick: toggleQa }, '✕')),
    el('div', { class: 'row', style: { gap: '.3em' } }, mode('visible', 'Zobrazovat hned'), mode('approve', 'Schvalovat'),
      el('span', { style: { flex: 1 } }),
      el('label', { class: 'inline', style: { margin: 0, fontSize: '.85em' } }, el('input', { type: 'checkbox', checked: qaNames, onchange: (e) => { qaNames = e.target.checked; renderQa(); } }), 'jména')),
    el('div', { class: 'muted', style: { fontSize: '.85em' } }, 'Žáci posílají dotazy z mobilního zařízení tlačítkem ❓ a hlasují 👍. 📌 ukáže dotaz velce na projektoru.'),
    el('div', { class: 'qa-list' }, items.length ? items.map((x) => el('div', { class: `qa-item ${x.status}${qa.spotlight === x.id ? ' spot' : ''}` },
      el('div', { class: 'qa-text' }, x.text),
      el('div', { class: 'qa-foot' },
        el('span', { class: 'qa-votes' }, `👍 ${x.votes}`),
        qaNames ? el('span', { class: 'muted' }, x.nick) : null,
        x.status === 'pending' ? el('span', { class: 'badge' }, 'čeká') : null,
        x.status === 'answered' ? el('span', { class: 'badge grade' }, 'zodpovězeno') : null,
        el('span', { style: { flex: 1 } }),
        x.status === 'pending' ? el('button', { class: 'btn small', onclick: () => set(x.id, 'visible') }, '✓ Zobrazit') : null,
        x.status !== 'answered' ? el('button', { class: 'btn small secondary', title: 'Zvýraznit na projektoru', onclick: () => emit('host:qaSpotlight', qa.spotlight === x.id ? null : x.id) }, qa.spotlight === x.id ? '📌 Zrušit' : '📌') : null,
        x.status !== 'answered' ? el('button', { class: 'btn small secondary', title: 'Zodpovězeno', onclick: () => set(x.id, 'answered') }, '✓') : el('button', { class: 'btn small ghost', onclick: () => set(x.id, 'visible') }, '↩'),
        el('button', { class: 'btn small danger', title: 'Skrýt', onclick: () => set(x.id, 'hidden') }, '✕'))))
      : el('p', { class: 'muted center' }, 'Zatím žádné dotazy.')),
    hidden.length ? el('details', {}, el('summary', { class: 'muted' }, `Skryté (${hidden.length})`), hidden.map((x) => el('div', { class: 'row', style: { justifyContent: 'space-between' } },
      el('span', {}, x.text), el('button', { class: 'btn small ghost', onclick: () => set(x.id, 'visible') }, 'Obnovit')))) : '');
}

/* ---------- Berounská koulovaná na projektoru ---------- */
let snowView = null;
const fmtClock = (ms) => { const sec = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };

// Rybaření / kavárna: přehled se překreslí s každým stavem, čas běží sám.
let miniTick = null;
function renderMiniPlay() {
  renderMiniHost(main, s);
  miniTick ??= setInterval(tickMiniHost, 500);
}

async function renderSnowPlay() {
  setMain(el('div', { class: 'big-msg' }, '❄️'));
  if (!snowView) {
    const stage = el('div', { class: 'snow-stage' });
    const hud = el('div', { class: 'snow-hud' });
    stage.append(hud);
    document.body.append(stage);
    document.body.classList.add('snow-on');
    snowView = { stage, hud, scene: null, roster: new Map(), scores: s.snow?.teamScore || [], feed: [] };
    snowView.timer = setInterval(drawSnowClock, 250);
    const view = snowView;
    const { SnowScene } = await import('./snow3d.js');
    if (snowView !== view) return;
    view.scene = new SnowScene(stage, { overview: true, teams: s.teams, arena: getArena(s.snow?.arena), ctf: Boolean(s.snow?.ctf) });
    socket.emit('host:snowHello', null, (r) => r?.roster && setSnowRoster(r.roster));
  }
  drawSnowHud();
}

function setSnowRoster(list) {
  if (!snowView) return;
  snowView.roster = new Map(list.map((x) => [x.n, x]));
  snowView.scene?.setRoster(list);
}
socket.on('snow:roster', setSnowRoster);
socket.on('snow:w', (w) => {
  if (!snowView) return;
  snowView.scene?.applyWorld(w.p);
  if (w.f) snowView.scene?.setFlags(w.f);
  if (JSON.stringify(w.s) !== JSON.stringify(snowView.scores)) { snowView.scores = w.s; drawSnowScores(); }
});
// Ukořisti vlajku: hlášky do přehledu vpravo.
socket.on('snow:flag', (f) => {
  if (!snowView) return;
  const msg = flagText(f);
  if (!msg) return;
  snowView.feed.unshift(msg);
  snowView.feed = snowView.feed.slice(0, 4);
  drawSnowFeed();
  if (f.ev === 'cap') audio.sfx.reveal();
});
function flagText({ ev, team, nick }) {
  const flag = TEAMS[team]?.emoji || '🚩';
  if (ev === 'take') return t('snow.flagTake', { nick, flag });
  if (ev === 'cap') return t('snow.flagCap', { nick, flag });
  if (ev === 'drop') return t('snow.flagDrop', { flag });
  if (ev === 'ret') return t('snow.flagRet', { flag });
  return null;
}
socket.on('snow:b', (b) => snowView?.scene?.spawnBall(b));
socket.on('snow:x', (x) => {
  if (!snowView) return;
  snowView.scene?.endBall(x);
  if (x.freeze) {
    const target = snowView.roster.get(x.hit);
    if (target) {
      snowView.feed.unshift(`🥶 ${target.nick}`);
      snowView.feed = snowView.feed.slice(0, 4);
      drawSnowFeed();
      audio.sfx.reveal();
    }
  }
});

function drawSnowClock() {
  const c = snowView?.hud.querySelector('.snow-host-timer');
  if (c && s.snow?.endsAt) {
    const left = s.snow.endsAt - clock.now();
    c.textContent = `⏱ ${fmtClock(left)}`;
    c.style.color = left < 30000 ? '#ffd34d' : '';
  }
}
function drawSnowScores() {
  const box = snowView?.hud.querySelector('.snow-big-scores');
  if (!box) return;
  if (!s.teams) {
    // Všichni proti všem: nahoře vede nejlepší hráč.
    const lead = s.snow?.top?.[0];
    box.replaceChildren(lead ? el('span', { class: 'snow-score', style: '--tc:#5b3df5' }, avatarEl(lead.avatar, 30), ` ${lead.nick} · ${lead.score} b.`) : '');
    return;
  }
  box.replaceChildren(...(snowView.scores || []).map((v, i) => el('span', { class: 'snow-score', style: `--tc:${TEAMS[i].color}` }, `${TEAMS[i].emoji} ${v}`)));
}
function drawSnowFeed() {
  const box = snowView?.hud.querySelector('.snow-kill');
  if (box) box.replaceChildren(...snowView.feed.map((f) => el('div', {}, f)));
}
function drawSnowHud() {
  const v = snowView;
  const info = s.snow || {};
  const top = (info.top || []).map((p, i) => el('div', { class: 'snow-top-row' }, `${i + 1}.`, avatarEl(p.avatar, 26), el('span', { style: { color: '#fff' } }, p.nick),
    p.team != null ? el('span', { class: 'team-tag', style: `--tc:${TEAMS[p.team]?.color};font-size:.7em` }, TEAMS[p.team]?.emoji) : '', el('span', { class: 's' }, `🎯 ${p.hits} · ${p.score} b.`)));
  v.hud.replaceChildren(
    el('div', { class: 'snow-host-timer' }),
    el('div', { class: 'snow-big-scores' }),
    el('button', { class: 'join-pill snow-host-join', type: 'button', onclick: openQr }, el('img', { src: s.qr, alt: '' }), el('span', {}, t('h.joinShort', { host: new URL(s.joinUrl).host, pin: formatPin(s.pin) }))),
    el('div', { class: 'snow-host-side' },
      el('div', { class: 'box' }, el('h4', {}, `🏆 ${t('h.snowTop')}`), top.length ? top : el('div', { class: 'snow-legend' }, t('h.snowNoHits'))),
      info.scholar ? el('div', { class: 'box' }, el('h4', {}, `📚 ${t('h.snowScholar')}`), el('div', { class: 'snow-top-row' }, avatarEl(info.scholar.avatar, 26), info.scholar.nick, el('span', { class: 's' }, `✔ ${info.scholar.correct}`))) : null,
      el('div', { class: 'box snow-legend' }, t('h.snowLegend', { n: info.totals?.correct ?? 0, h: info.totals?.hits ?? 0 })),
      el('div', { class: 'snow-kill', style: { position: 'static', alignItems: 'stretch' } })),
    el('div', { class: 'snow-host-bar' },
      btn('➕ 1 min', () => emit('host:snowTime', 1), 'secondary'),
      btn('➖ 1 min', () => emit('host:snowTime', -1), 'secondary'),
      el('span', { style: { flex: 1 } }),
      btn('🔊', openAudioSettings, 'secondary'),
      btn('⛶', toggleFull, 'secondary'),
      btn('🏁 Ukončit', () => confirm('Ukončit koulovanou a ukázat výsledky?') && emit('host:end'), '')));
  drawSnowClock();
  drawSnowScores();
  drawSnowFeed();
}

function disposeSnow() {
  if (!snowView) return;
  clearInterval(snowView.timer);
  snowView.scene?.dispose();
  snowView.stage.remove();
  document.body.classList.remove('snow-on');
  snowView = null;
}

function timerEl() {
  const num = el('span', {}, '∞');
  const ring = el('div', { class: 'timer-ring', 'data-ends': String(s.endsAt ?? '') }, num);
  if (!s.endsAt) return ring;
  const { startedAt, endsAt } = s;
  const tick = () => {
    if (!ring.isConnected && ring.dataset.started) return;
    ring.dataset.started = 1;
    const left = Math.max(0, endsAt - clock.now());
    num.textContent = Math.ceil(left / 1000);
    ring.style.setProperty('--p', (left / (endsAt - startedAt)).toFixed(4));
    ring.classList.toggle('hurry', left > 0 && left <= 5000);
    requestAnimationFrame(tick);
  };
  tick();
  return ring;
}

// Avatary žáků, kteří už odpověděli – naskakují, jak odpovědi přicházejí.
const stripSeen = new Set();
let stripIndex = null;
function answerStrip() {
  if (stripIndex !== s.index) { stripIndex = s.index; stripSeen.clear(); }
  const done = s.players.filter((p) => p.answered && !p.needsNick);
  const shown = done.slice(0, 40);
  return el('div', { class: 'answer-strip' }, shown.map((p) => {
    const a = avatarEl(p.avatar, 46);
    a.title = p.nick;
    if (!stripSeen.has(p.id)) { a.classList.add('new'); stripSeen.add(p.id); }
    return a;
  }), done.length > shown.length ? el('span', { class: 'more' }, `+${done.length - shown.length}`) : null);
}

function answeredEl() {
  const box = el('div', { class: 'answered-count' }, `${s.stats?.answered ?? 0}`, el('small', {}, t('h.answers')));
  return box;
}

function optionTiles(q, { counts = null, solution = false } = {}) {
  return el('div', { class: 'answer-grid', style: { gridTemplateColumns: q.options.length > 4 ? '1fr 1fr 1fr' : '1fr 1fr' } },
    q.options.map((o, i) => el('div', { class: `answer opt-${i}${solution ? (o.correct ? ' correct' : ' dim') : ''}` },
      shapeIcon(i), optionText(q, i),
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
    // Časovač mohl učitel během otázky vypnout / zapnout.
    const ring = $('.timer-ring', main);
    if (ring && ring.dataset.ends !== String(s.endsAt ?? '')) ring.replaceWith(timerEl());
    $('.answered-count', main)?.replaceWith(answeredEl());
    $('.answer-strip', main)?.replaceWith(answerStrip());
    if (q.type === 'wordcloud') $('.cloud-wrap', main)?.replaceWith(cloudEl());
    if (q.type === 'poll') $('.answer-grid', main)?.replaceWith(optionTiles(q, { counts: s.mode === 'present' ? s.stats?.counts : null }));
    if (q.type === 'open') $('.open-wrap', main)?.replaceWith(openBoardEl(q));
    if (q.type === 'draw') drawEl(q);
    return;
  }

  if (q.type === 'slide' && q.full && m) return setMain(el('div', { class: 'slide-full' }, m.node));
  if (q.type === 'slide') {
    return setMain(
      q.text ? el('div', { class: 'host-q' }, q.text) : null,
      m ? el('div', { class: `host-media${q.body ? '' : ' tall'}` }, m.node) : null,
      q.body ? el('div', { class: 'slide-body' }, q.body) : null);
  }

  const parts = [el('div', { class: 'host-q' }, q.text)];
  const side = s.phase === 'question' ? [timerEl()] : [];
  const tall = !q.options?.length && !['wordcloud', 'open'].includes(q.type);
  // Matematika bez obrázku: na místo obrázku přijde osa, síť, úhloměr nebo obrazec zlomku.
  const vis = isMath(q.type) ? mathQuestionVisual(q) : null;
  // Popisky na obrázek: místo samotného obrázku obrázek s očíslovanými značkami.
  const labelVis = q.type === 'label' && q.media?.url ? moreQuestionVisual(q) : null;
  const center = el('div', { class: `host-media${tall ? ' tall' : ''}${vis && !m ? ' mq-host' : ''}${labelVis ? ' mo-host-media' : ''}` }, labelVis || m?.node || vis);
  if (!(q.type === 'open' && !m && !s.endsAt)) {
    parts.push(el('div', { class: `side-by-side${m || vis ? '' : ' no-media'}` }, side.length ? side[0] : el('span'), center, s.phase === 'question' ? answeredEl() : el('span')));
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
    // Položky v zamíchaném pořadí, aby třída viděla, co se řadí.
    parts.push(el('div', { class: 'mo-pool host order-pool' }, mixedOrder(q.items || []).map((it) => el('span', { class: 'mo-item' }, it))),
      el('div', { class: 'big-msg' }, t('h.doOrder')));
  } else if (q.type === 'match') {
    parts.push(matchBoard(q), el('div', { class: 'center', style: { fontSize: '1.1em', fontWeight: 700 } }, t('h.doMatch')));
  } else if (q.type === 'pin') {
    parts.push(el('div', { class: 'big-msg', style: { fontSize: '1.2em' } }, t('h.doPin')));
  } else if (isMath(q.type)) {
    // Osa, síť se zadáním, úhloměr nebo obrazec zlomku – třída vidí, s čím žáci pracují.
    if (vis && m) parts.push(el('div', { class: 'mq-host mq-host-small' }, vis));
    parts.push(el('div', { class: 'big-msg', style: { fontSize: '1.2em' } }, q.type === 'number' && q.num?.unit ? t('h.doMathUnit', { u: q.num.unit }) : t('h.doMath')));
  } else if (isMore(q.type)) {
    if (q.type === 'draw') {
      if (!m) center.remove();
      parts.push(drawEl(q));
    } else if (q.type !== 'label') {
      if (!m) center.remove();
      parts.push(moreQuestionVisual(q));
    }
    parts.push(el('div', { class: 'big-msg', style: { fontSize: '1.2em' } }, t(`h.do.${q.type}`)));
  } else {
    parts.push(el('div', { class: 'big-msg', style: { fontSize: '1.2em' } }, t('h.doType')));
  }
  // Špendlík a odkrývání mají vlastní obrázek bez popisku – autora fotky z fotobanky uvedeme pod otázkou.
  if (['pin', 'reveal'].includes(q.type) && q.media?.credit) parts.push(creditLine(q.media.credit));
  if (s.phase === 'question' && q.type !== 'open') parts.push(answerStrip());
  setMain(...parts);
}

/* ---------- Spojování ---------- */
const matchFace = (it) => [it.img ? el('img', { src: it.img, alt: '' }) : null, it.text ? el('span', {}, it.text) : null];
/** Projektor během otázky: obě strany ve stejném zamíchaném pořadí, jaké vidí žáci na telefonech. */
function matchBoard(q) {
  const order = s.matchOrder || { left: q.pairs.map((_, i) => i), right: q.pairs.map((_, i) => i).reverse() };
  return el('div', { class: 'match-grid match-board' },
    el('div', { class: 'match-col' }, order.left.map((i) => el('div', { class: 'match-item' }, matchFace(q.pairs[i].left)))),
    el('div', { class: 'match-col' }, order.right.map((i) => el('div', { class: 'match-item' }, matchFace(q.pairs[i].right)))));
}

/* ---------- Word cloud: skrytí celého mraku nebo jednotlivých slov ---------- */
let showHiddenWords = false;
const seenWords = new Set(); // animujeme jen nově přibylá slova
let cloudBox = null;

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
    // Mrak zůstává stejný uzel po celou otázku – slova se jen plynule přesouvají a zvětšují.
    const qid = s.question?.id;
    if (!cloudBox || cloudBox._qid !== qid) {
      cloudBox = renderWordcloud(visible, { onClick: (w) => setWord(w, true), seen: seenWords, empty: t('h.cloudEmpty') });
      cloudBox._qid = qid;
    } else cloudBox.update(visible);
    parts.push(cloudBox);
  }
  if (showHiddenWords && hiddenWords.length) {
    parts.push(el('div', { class: 'pending' }, el('b', {}, t('h.hiddenWords', { n: hiddenWords.length })),
      hiddenWords.map((w) => el('div', { class: 'pending-row' }, el('span', {}, `${w.text} ×${w.count}`),
        el('button', { class: 'btn small secondary', onclick: () => setWord(w, false) }, t('h.restore'))))));
  }
  return el('div', { class: 'cloud-wrap open-wrap' }, parts);
}

/** Položky k řazení zamíchané (nikdy ve správném pořadí – to by prozradilo řešení). */
function mixedOrder(items) {
  const m = seededShuffle(items, items.join('|'));
  if (m.length > 1 && m.every((x, i) => x === items[i])) m.push(m.shift());
  return m;
}

/* ---------- Kreslení: galerie kreseb (obrázky se stahují zvlášť, jen jednou) ---------- */
let drawBox = null;
function drawEl(q) {
  if (!drawBox || drawBox._qid !== q.id) {
    drawBox = drawGallery((ids) => new Promise((res) => emit('host:drawings', { qid: q.id, ids }, res)));
    drawBox._qid = q.id;
  }
  drawBox.update(s.stats?.drawings || []);
  return drawBox;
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
  // YouTube hraje dál (i píseň „jen se zvukem“) a ukáže se celé video (přehrávač se přesune nad toto místo).
  if (q.media?.kind === 'youtube' && jukebox) return [head, el('div', { class: 'yt-slot' }), ...results({ ...q, media: null }).slice(1)];

  if (q.type === 'wordcloud') return [head, cloudEl()];
  if (q.type === 'open') return [head, openBoardEl(q)];

  if (q.options?.length) {
    const max = Math.max(1, ...(st.counts || []));
    const bars = el('div', { class: 'bars' }, q.options.map((o, i) => el('div', { class: `bar opt-${i}${q.type !== 'poll' && !o.correct ? ' wrong' : ''}` },
      el('div', { class: 'num' }, `${st.counts?.[i] ?? 0}`),
      el('div', { class: 'fill', style: { height: `${((st.counts?.[i] ?? 0) / max) * 80}%` } }),
      el('div', { class: 'lbl' }, shapeIcon(i), q.type !== 'poll' && o.correct ? ' ✔' : ''))));
    const small = m && q.type === 'reveal' ? el('div', { class: 'host-media', style: { maxHeight: '30vh' } }, m.node) : null;
    return [head, small, bars, optionTiles(q, { solution: q.type !== 'poll' })];
  }

  if (q.type === 'order') {
    return [head, el('div', { class: 'order-list', style: { maxWidth: '700px', margin: '0 auto', width: '100%' } },
      q.items.map((t, i) => el('div', { class: 'order-item', style: { fontSize: '1.3em' } }, el('span', { class: 'n' }, i + 1), t))),
    el('div', { class: 'center', style: { fontSize: '1.3em', fontWeight: 700 } }, t('h.fully', { a: st.fullyCorrect ?? 0, b: st.answered ?? 0 }))];
  }

  if (q.type === 'match') {
    const n = st.answered ?? 0;
    return [head, el('div', { class: 'match-solution' }, q.pairs.map((p, i) => el('div', { class: `match-pair m-${i}` },
      el('div', { class: 'match-item linked' }, matchFace(p.left)), el('span', { class: 'pair-link' }, '↔'),
      el('div', { class: 'match-item linked' }, matchFace(p.right)),
      el('span', { class: 'match-hits', title: t('h.pairHits') }, `✔ ${st.pairCorrect?.[i] ?? 0}/${n}`)))),
    el('div', { class: 'center', style: { fontSize: '1.3em', fontWeight: 700 } }, t('h.fully', { a: st.fullyCorrect ?? 0, b: n }))];
  }

  if (q.type === 'draw') return [head, drawEl(q)];
  if (isMore(q.type)) {
    const small = m && q.type !== 'label' ? el('div', { class: 'host-media', style: { maxHeight: '26vh' } }, m.node) : null;
    const scored = q.type !== 'scale';
    return [head, small, moreResultVisual(q, st),
      scored ? el('div', { class: 'center', style: { fontSize: '1.3em', fontWeight: 700 } }, t('h.fully', { a: st.fullyCorrect ?? 0, b: st.answered ?? 0 })) : null];
  }

  if (isMath(q.type)) {
    const sol = mathSolutionText(q);
    // Body v síti bez souřadnicových os: souřadnice by třídě nic neřekly, řešení je vyznačené v obrázku.
    const gridPic = q.type === 'grid' && q.grid.mode !== 'polygon' && !q.grid.axes;
    const banner = el('div', { class: 'host-q mq-solution' }, '✔ ', q.type === 'expr' ? prettyExpr(sol) : gridPic ? t('h.gridSolution') : sol);
    const vis = mathResultVisual(q, st, sol);
    const small = m ? el('div', { class: 'host-media', style: { maxHeight: '30vh' } }, m.node) : null;
    const groups = st.groups?.length ? el('div', { class: 'players', style: { justifyContent: 'center' } }, st.groups.map((g) =>
      el('span', { class: 'player-chip', style: { background: g.correct ? '#d3f9d8' : '#fff', cursor: 'default', textDecoration: 'none' } },
        q.type === 'expr' ? prettyExpr(g.text) : g.text, ` ×${g.count}`))) : null;
    return [head, small, banner, vis ? el('div', { class: 'mq-host mq-result' }, vis) : null, groups,
      el('div', { class: 'center', style: { fontSize: '1.3em', fontWeight: 700 } }, t('h.fully', { a: st.fullyCorrect ?? 0, b: st.answered ?? 0 }))];
  }

  if (q.type === 'pin') {
    const wrap = el('div', { class: 'pin-wrap' }, el('img', { src: q.media?.url, alt: '', style: { maxHeight: '62vh' } }));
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

/**
 * Hudba podle fáze: lobby, odpovídání (běžná / těžká = dvojnásobné body / finále = poslední otázky),
 * ukázka odpovědí (hudba otázky ztlumená), průběžné pořadí, závěr na stupních vítězů. V prezentaci hraje jen lobby a závěr.
 */
function musicFor(q) {
  if (s.phase === 'lobby') return 'lobby';
  if (s.phase === 'end') return 'podium_outro';
  if (s.phase === 'play') {
    const left = ((s.snow || s.mini)?.endsAt || 0) - clock.now();
    return left < 60000 ? ['final_sprint', 'question_hard'] : ['question_hard', 'question_normal'];
  }
  if (s.mode !== 'quiz' || !q || q.type === 'slide') return null;
  // Otázka s videem / zvukem / YouTube (např. poznej píseň) – hudba by ho přehlušila.
  if (['video', 'audio', 'youtube'].includes(q.media?.kind)) return null;
  if (s.phase === 'leaderboard') return 'leaderboard';
  // Při ukázce správných odpovědí hraje dál hudba otázky, jen ztlumená (viz soundForState).
  if (s.phase !== 'question' && s.phase !== 'results') return null;
  const finale = s.total >= 4 && s.index >= s.total - Math.max(1, Math.round(s.total * 0.2));
  if (finale) return ['final_sprint', 'question_hard', 'question_normal'];
  return q.points === 'double' ? ['question_hard', 'question_normal'] : 'question_normal';
}

function soundForState(fresh) {
  const q = s.question;
  audio.setMusic(musicFor(q));
  audio.duck(s.phase === 'results');

  if (s.phase === 'lobby') {
    // Každý nově připojený žák = jedno „pop“ (víc naráz rychle za sebou, nejvýš 6, ať to není kakofonie).
    const added = lastPlayerCount == null ? 0 : Math.min(6, s.players.length - lastPlayerCount);
    for (let i = 0; i < added; i++) audio.sfx.join(i * 0.11, Math.random());
    lastPlayerCount = s.players.length;
  }
  if (!fresh) return;
  if (s.phase === 'question') prevScores = new Map(s.players.map((p) => [p.id, p.score]));
  if (s.phase === 'results' && q?.type !== 'slide') audio.sfx.reveal();
  if (s.phase === 'end' && s.scored && s.ranking?.length) setTimeout(() => audio.sfx.fanfare(), 300);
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

/** Výběr skladby (seznam ze zvuky.json); při jediné skladbě se nezobrazí. */
function trackPicker(st, save) {
  const box = el('div');
  audio.trackList().then((list) => {
    if (list.length < 2) return;
    const current = list.some((x) => x.id === st.track) ? st.track : list[0].id;
    box.append(el('label', {}, 'Skladba'), el('select', { onchange: (e) => { st.track = e.target.value; save(); } },
      list.map((x) => el('option', { value: x.id, selected: x.id === current }, x.label))));
  });
  return box;
}
function openAudioSettings() {
  const st = audio.settings;
  const save = () => { audio.saveSettings(); updateSoundHint(); };
  const check = (key, label) => el('label', { class: 'inline' },
    el('input', { type: 'checkbox', checked: st[key], onchange: (e) => { st[key] = e.target.checked; save(); } }), label);
  const dlg = el('dialog', { class: 'audio-dlg' },
    el('h2', {}, '🔊 Hudba, zvuky a animace'),
    el('div', {}, check('music', 'Hudba (lobby, odpovídání, výsledky, závěr)')),
    el('div', {}, check('sfx', 'Zvukové efekty (odpočet, odhalení, pořadí)')),
    trackPicker(st, save),
    el('label', {}, 'Hlasitost hudby'),
    el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: st.musicVolume, oninput: (e) => { st.musicVolume = Number(e.target.value); save(); } }),
    el('label', {}, 'Hlasitost efektů'),
    el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: st.sfxVolume, oninput: (e) => { st.sfxVolume = Number(e.target.value); save(); },
      onchange: () => audio.sfx.reveal() }),
    el('p', { class: 'muted', style: { fontSize: '.85em' } }, {
      ok: '✅ Hudba je načtená (úseky podle /audio/zvuky.json).',
      loading: '⏳ Načítám zvuky…',
      missing: audio.isUnlocked() ? '🔇 Soubor s hudbou (/audio/zvuky.json a zvukový soubor) na serveru není – projektor hraje potichu.'
        : 'Zvuky se načtou po prvním kliknutí na stránku.',
    }[audio.status()]),
    (() => {
      const tests = [['tick', 'Tik'], ['timeUp', 'Konec času'], ['reveal', 'Odhalení'], ['join', 'Připojení'], ['swoosh', 'Posun v pořadí'], ['fanfare', 'Fanfára']];
      return tests.length ? el('div', { class: 'row', style: { marginTop: '.8em' } },
        el('span', { class: 'muted', style: { fontSize: '.85em' } }, 'Zkouška:'),
        tests.map(([k, l]) => el('button', { class: 'btn small ghost', onclick: () => audio.sfx[k](false) }, l))) : null;
    })(),
    el('label', {}, 'Animace (avatary, odpočet, pořadí, stupně vítězů)'),
    el('select', { onchange: (e) => setMotion(e.target.value) },
      [['on', 'Vždy zapnuté – i když jsou ve Windows animace vypnuté'], ['system', 'Podle nastavení Windows / systému'], ['off', 'Vypnuté (velmi slabý počítač)']]
        .map(([v, l]) => el('option', { value: v, selected: motionSetting() === v }, l))),
    el('p', { class: 'muted', style: { fontSize: '.85em' } }, 'Klávesa M zapne/vypne hudbu. Nastavení si pamatuje tento prohlížeč.'),
    el('div', { class: 'row', style: { justifyContent: 'flex-end' } }, el('button', { class: 'btn', onclick: () => dlg.close() }, 'Hotovo')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/* ---------- Animované pořadí: načítání skóre a posuny hráčů ---------- */
/** Pořadí týmů: pruh podle skóre (v kvízu průměr bodů na hráče, v koulované zásahy). */
function teamBoard() {
  const list = s.teamRanking || [];
  const max = Math.max(1, ...list.map((x) => x.score));
  const unit = s.mode === 'snow' ? t('h.teamHits') : t('h.teamAvg');
  return el('div', { class: 'team-board' }, list.map((x) => el('div', { class: 'team-row', style: `--tc:${TEAMS[x.id].color}` },
    el('span', {}, `${x.rank}.`),
    el('div', {}, teamName(x.id, lang()), el('small', {}, t('h.teamMembers', { n: x.members })), el('div', { class: 'bar-in', style: { width: `${(x.score / max) * 100}%` } })),
    el('span', {}, x.score, el('small', {}, unit)))));
}

function leaderboard() {
  const rows = (s.ranking || []).slice(0, s.teamRanking ? 5 : 8);
  const prev = (id) => prevScores.get(id) ?? 0;
  const before = [...rows].sort((a, b) => prev(b.id) - prev(a.id));
  const teamH = s.teamRanking ? s.teamRanking.length * 86 + 40 : 0;
  // Výška řádku podle místa na obrazovce, aby se pořadí vešlo celé (projektor 1280×720 i 1920×1080).
  const H = Math.max(46, Math.min(84, Math.floor((main.clientHeight - 100 - teamH) / Math.max(1, rows.length))));
  const wrap = el('div', { class: 'lb', style: { height: `${rows.length * H}px` } });
  const nodes = new Map();
  before.forEach((r, i) => {
    const gain = r.score - prev(r.id);
    const scoreEl = el('span', { class: 'lb-score' }, prev(r.id));
    const rankEl = el('span', {}, `${i + 1}.`);
    const row = el('div', { class: 'lrow lb-row', style: { top: `${i * H}px`, height: `${H - 10}px`, fontSize: `${Math.min(22, Math.round(H * 0.36))}px`, paddingTop: 0, paddingBottom: 0 } },
      rankEl, el('span', { class: 'lb-name' }, avatarEl(r.avatar, Math.round(H * 0.6)), r.nick), el('span', { class: 'lb-gain' }, gain > 0 ? `+${gain}` : ''), scoreEl);
    nodes.set(r.id, { row, scoreEl, rankEl, from: i });
    wrap.append(row);
  });

  const reorder = () => {
    let delay = 0;
    rows.forEach((r, i) => {
      const n = nodes.get(r.id);
      n.row.style.top = `${i * H}px`;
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
  return el('div', { class: 'leaderboard' }, el('h1', { class: 'center' }, t('h.standings')), s.teamRanking ? teamBoard() : null, wrap);
}

/** Úspěšnost celé třídy v % – kruhový ukazatel vedle stupňů vítězů. */
function classSuccessEl() {
  const c = s.classSuccess;
  if (!c) return null;
  const tone = c.pct >= 75 ? 'good' : c.pct >= 50 ? 'mid' : 'low';
  return el('div', { class: `class-success ${tone}`, style: `--pct:${c.pct}`, title: t('h.classSuccessHint', { c: c.correct, n: c.total }) },
    el('div', { class: 'cs-ring' }, el('b', {}, `${c.pct} %`)),
    el('div', { class: 'cs-text' }, el('b', {}, t('h.classSuccess')), el('small', {}, t('h.classSuccessHint', { c: c.correct, n: c.total }))));
}

/** Konec týmové hry: stupně vítězů pro týmy a pod nimi nejlepší hráči. */
function teamEndScreen() {
  const r = s.teamRanking;
  setTimeout(confetti, 3200);
  const place = (i, cls, delay) => (r[i]
    ? el('div', { class: `podium-col ${cls}`, style: `animation-delay:${delay}s;--tc:${TEAMS[r[i].id].color}` },
      el('div', { class: 'team-badge-big' }, TEAMS[r[i].id].emoji),
      el('div', { class: 'podium-nick' }, teamName(r[i].id, lang()).replace(/^\S+ /, '')),
      el('div', { class: 'podium-step' }, el('div', { class: 'podium-medal' }, ['🥇', '🥈', '🥉'][r[i].rank - 1] || '🏅'),
        el('div', {}, s.mode === 'snow' ? t('h.teamHitsN', { n: r[i].score }) : t('h.teamAvgN', { n: r[i].score }))))
    : el('div', { class: `podium-col ${cls}`, style: { visibility: 'hidden' } }));
  const best = (s.ranking || []).slice(0, 3).map((x) => el('div', { class: 'podium-rest-row' }, `${x.rank}.`, avatarEl(x.avatar, 30), x.nick,
    el('span', { class: 'team-tag', style: `--tc:${TEAMS[x.team]?.color}` }, TEAMS[x.team]?.emoji), el('span', { style: { opacity: .7, fontWeight: 600 } }, t('pts', { n: x.score }))));
  const scholar = s.snow?.scholar;
  return el('div', { class: 'podium-wrap team-podium' }, el('h1', { class: 'center', style: { fontSize: '2.5em', margin: 0 } }, t('h.results')),
    el('div', { class: 'podium' }, place(1, 'p2', 1.2), place(0, 'p1', 2.4), place(2, 'p3', 0.2)),
    classSuccessEl(),
    r.length > 3 ? el('div', { class: 'podium-rest' }, r.slice(3).map((x) => el('div', { class: 'podium-rest-row' }, `${x.rank}.`, teamName(x.id, lang()), el('span', {}, x.score)))) : null,
    best.length ? el('div', { class: 'podium-rest' }, el('b', { style: { alignSelf: 'center' } }, `⭐ ${t('h.bestPlayers')}`), best) : null,
    scholar ? el('div', { class: 'podium-rest' }, el('div', { class: 'podium-rest-row' }, `📚 ${t('h.snowScholar')}:`, avatarEl(scholar.avatar, 30), scholar.nick, el('span', { style: { opacity: .8 } }, `✔ ${scholar.correct}`))) : null,
    s.feedback ? feedbackPanel() : null);
}

function endScreen() {
  const r = s.ranking || [];
  if (s.teamRanking?.length && r.length) return teamEndScreen();
  const fb = s.feedback ? feedbackPanel() : null;
  // Prezentace bez bodů: poděkování a avatary všech, kdo se připojili.
  if (!s.scored || !r.length) {
    const crowd = s.players.filter((p) => !p.needsNick);
    return el('div', { class: 'thanks' }, el('div', { style: { fontSize: '3.4em', lineHeight: 1 } }, '👏'),
      el('h1', {}, s.mode === 'present' ? t('h.presentEnd') : t('h.thanks')),
      crowd.length ? el('div', { class: 'thanks-crowd' }, crowd.map((p, i) => {
        const a = avatarEl(p.avatar, crowd.length > 24 ? 52 : 72, { anim: true, delay: (i % 7) * 0.19 });
        a.style.animationDelay = `${Math.min(i * 0.07, 2.5)}s`;
        a.title = p.nick;
        return a;
      })) : null, fb);
  }
  setTimeout(confetti, 3200);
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
    classSuccessEl(),
    rest.length ? el('div', { class: 'podium-rest' }, rest) : null, fb);
}

function confetti() {
  if (s?.phase !== 'end' || document.documentElement.classList.contains('reduce-motion')) return;
  const colors = ['#ffd34d', '#ff6b6b', '#4dabf7', '#69db7c', '#da77f2', '#ffa94d'];
  const box = el('div', { class: 'confetti' }, [...Array(90)].map((_, i) => el('i', { style: {
    left: `${Math.random() * 100}%`, background: colors[i % colors.length],
    animationDuration: `${2.5 + Math.random() * 2.5}s`, animationDelay: `${Math.random() * 1.2}s`, rotate: `${Math.random() * 360}deg`,
  } })));
  document.body.append(box);
  setTimeout(() => box.remove(), 7000);
}

/* ---------- Zpětná vazba žáků (na konci) ---------- */
const FACES = ['😞', '🙁', '😐', '🙂', '😍'];
function feedbackPanel() {
  const f = s.feedback;
  if (!f) return null;
  if (!f.count) return el('div', { class: 'fb-panel' }, `💬 ${t('h.fbWaiting')}`);
  const avg = f.avg.toFixed(1).replace('.', lang() === 'cs' ? ',' : '.');
  // Vzkazy jsou anonymní – na projektoru jen jejich počet, číst a schvalovat je učitel může v seznamu kvízů.
  return el('div', { class: 'fb-panel' }, `💬 ${t('h.feedback')}: ${avg} / 5 (${f.count})`,
    el('span', { class: 'fb-dist' }, [...f.dist.keys()].reverse().filter((i) => f.dist[i]).map((i) => el('span', {}, `${FACES[i]} ${f.dist[i]}`))),
    f.messages ? el('span', { class: 'fb-note' }, t('h.fbMessages', { n: f.messages })) : null);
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
    s.teams ? el('div', {}, el('label', {}, 'Tým'), el('div', { class: 'row' }, [...Array(s.teams)].map((_, team) => el('button', {
      class: `btn small${p.team === team ? '' : ' secondary'}`, style: `background:${p.team === team ? TEAMS[team].color : ''}`,
      onclick: () => { emit('host:team', { playerId: p.id, team }); dlg.close(); },
    }, teamName(team))))) : null,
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

/** Odkaz do hry (adresa/PIN) s tlačítkem Kopírovat – učitel ho pošle žákům např. do Teams, nikdo nic neopisuje. */
function joinLink() {
  const url = `${new URL(s.joinUrl).origin}/${s.pin}`;
  const text = el('b', { style: { userSelect: 'all' } }, url.replace(/^https?:\/\//, ''));
  const copy = el('button', { class: 'btn small secondary', type: 'button', onclick: async () => {
    try { await navigator.clipboard.writeText(url); toast(t('h.linkCopied')); }
    catch { getSelection().selectAllChildren(text); } // bez přístupu ke schránce aspoň odkaz označíme pro Ctrl+C
  } }, `📋 ${t('h.copyLink')}`);
  return el('div', { class: 'join-link' }, `${t('h.orLink')} `, text, ' ', copy);
}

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
      joinLink(),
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
  if (!s || e.target.closest?.('input, textarea, select') || document.querySelector('dialog[open]')) return;
  if (e.key === 'f' || e.key === 'F') toggleFull();
  if (e.key === 'q' || e.key === 'Q') openQr();
  if ((e.key === 'n' || e.key === 'N') && s.question?.notes) toggleNotes();
  if ((e.key === 'd' || e.key === 'D') && s.qa) toggleQa();
  if (e.key === 'm' || e.key === 'M') { audio.settings.music = !audio.settings.music; audio.saveSettings(); toast(audio.settings.music ? '🎵 Hudba zapnuta' : '🔇 Hudba vypnuta'); }
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') emit('host:prev');
  if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
    e.preventDefault();
    if (s.phase === 'end' || s.phase === 'play') return;
    if (s.phase === 'question' && s.question?.type !== 'slide') emit('host:close');
    else emit('host:next');
  }
});

