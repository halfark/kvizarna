import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { db, now, effectiveLang } from './db.js';
import { config } from './config.js';
import { getUser } from './auth.js';
import { publicQuestion, normText, SCORED } from './questions.js';

/** Běžící hry jsou v paměti; výsledky se po skončení zapíší do databáze. */
const games = new Map(); // pin -> game

const rid = (n = 12) => crypto.randomBytes(n).toString('base64url');

function newPin() {
  for (;;) {
    const pin = String(crypto.randomInt(100000, 1000000));
    if (!games.has(pin)) return pin;
  }
}

function levenshtein(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length];
}

/** Volná textová odpověď: shoda po normalizaci, u delších slov tolerujeme 1 překlep. */
function textMatches(answer, accepted) {
  const a = normText(answer);
  if (!a) return false;
  return accepted.some((acc) => {
    const b = normText(acc);
    return a === b || (b.length >= 5 && levenshtein(a, b) <= 1);
  });
}

/** Vyhodnotí odpověď. Vrací { correct, fraction } nebo null u nehodnocených typů. */
function evaluate(q, ans) {
  switch (q.type) {
    case 'choice': {
      const correct = q.options.map((o, i) => (o.correct ? i : -1)).filter((i) => i >= 0);
      if (q.multi) {
        const set = new Set(Array.isArray(ans) ? ans.map(Number) : []);
        const ok = set.size === correct.length && correct.every((i) => set.has(i));
        return { correct: ok, fraction: ok ? 1 : 0 };
      }
      const ok = correct.includes(Number(ans));
      return { correct: ok, fraction: ok ? 1 : 0 };
    }
    case 'truefalse': {
      const ok = Boolean(q.options[Number(ans)]?.correct);
      return { correct: ok, fraction: ok ? 1 : 0 };
    }
    case 'reveal': {
      const ok = q.options.length ? Boolean(q.options[Number(ans)]?.correct) : textMatches(ans, q.accepted);
      return { correct: ok, fraction: ok ? 1 : 0 };
    }
    case 'text': {
      const ok = textMatches(ans, q.accepted);
      return { correct: ok, fraction: ok ? 1 : 0 };
    }
    case 'order': {
      const arr = Array.isArray(ans) ? ans.map(Number) : [];
      if (arr.length !== q.items.length) return { correct: false, fraction: 0 };
      const hits = arr.filter((v, i) => v === i).length;
      return { correct: hits === arr.length, fraction: hits / arr.length };
    }
    case 'pin': {
      const x = Number(ans?.x), y = Number(ans?.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return { correct: false, fraction: 0 };
      const aspect = q.pin.aspect || 1;
      const dist = Math.hypot(x - q.pin.x, (y - q.pin.y) / aspect);
      const ok = dist <= q.pin.r;
      return { correct: ok, fraction: ok ? 1 : 0, dist };
    }
    default:
      return null;
  }
}

function sanitizeAnswer(q, ans) {
  switch (q.type) {
    case 'choice':
      if (q.multi) return [...new Set((Array.isArray(ans) ? ans : []).map(Number))].filter((i) => i >= 0 && i < q.options.length);
      return Number.isInteger(Number(ans)) && ans >= 0 && ans < q.options.length ? Number(ans) : null;
    case 'truefalse':
    case 'poll':
      return Number.isInteger(Number(ans)) && ans >= 0 && ans < q.options.length ? Number(ans) : null;
    case 'reveal':
      if (q.options.length) return Number.isInteger(Number(ans)) && ans >= 0 && ans < q.options.length ? Number(ans) : null;
      return String(ans ?? '').slice(0, 100).trim() || null;
    case 'text':
      return String(ans ?? '').slice(0, 100).trim() || null;
    case 'order':
      return Array.isArray(ans) ? ans.slice(0, q.items.length).map(Number) : null;
    case 'pin':
      return ans && Number.isFinite(Number(ans.x)) && Number.isFinite(Number(ans.y))
        ? { x: Math.min(100, Math.max(0, Number(ans.x))), y: Math.min(100, Math.max(0, Number(ans.y))) } : null;
    case 'wordcloud': {
      const words = (Array.isArray(ans) ? ans : [ans]).map((w) => String(w ?? '').trim().slice(0, 30)).filter(Boolean);
      return words.length ? words.slice(0, q.maxWords || 1) : null;
    }
    default:
      return null;
  }
}

/* ---------- Otevřené otázky: příspěvky, moderace, hlasy ---------- */
const OPEN_MAX_LEN = 500;

function openBoard(game, q) {
  let b = game.open.get(q.id);
  if (!b) {
    b = { posts: [], mode: q.display || 'visible' };
    game.open.set(q.id, b);
  }
  return b;
}

/** Host vidí vše včetně čekajících a skrytých příspěvků. */
function boardForHost(game, q) {
  const b = openBoard(game, q);
  return {
    mode: b.mode,
    posts: b.posts.map((x) => ({ id: x.id, text: x.text, nick: x.nick, status: x.status, votes: x.votes.size, hostVoted: x.votes.has('host'), at: x.at })),
  };
}

/** Žák vidí své příspěvky a schválené příspěvky ostatních (pokud učitel nástěnku neskryl). */
function boardForPlayer(game, q, p) {
  const b = openBoard(game, q);
  const voter = `p:${p.id}`;
  const showOthers = b.mode !== 'hidden';
  const mine = b.posts.filter((x) => x.playerId === p.id).length;
  return {
    mode: b.mode,
    left: Math.max(0, q.maxAnswers - mine),
    posts: b.posts.filter((x) => x.playerId === p.id || (showOthers && x.status === 'visible')).map((x) => ({
      id: x.id, text: x.text, votes: x.votes.size, voted: x.votes.has(voter), mine: x.playerId === p.id,
      nick: q.showNames ? x.nick : null, status: x.playerId === p.id ? x.status : undefined,
    })),
  };
}

function postOpen(game, p, q, raw) {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, OPEN_MAX_LEN);
  if (!text) return false;
  const b = openBoard(game, q);
  const mine = b.posts.filter((x) => x.playerId === p.id);
  if (mine.length >= q.maxAnswers || mine.some((x) => x.text === text)) return false;
  b.posts.push({ id: rid(6), playerId: p.id, nick: p.nick, text, at: now(), votes: new Set(), status: b.mode === 'approve' ? 'pending' : 'visible' });
  p.answers[q.id] = { answer: [...mine.map((x) => x.text), text], correct: null, points: 0, at: now() - (game.qStartedAt || now()) };
  return true;
}

/** Word cloud: učitel může skrýt celý mrak nebo jednotlivá slova. */
function cloudState(game, q) {
  let c = game.cloud.get(q.id);
  if (!c) {
    c = { hidden: q.display === 'hidden', hiddenWords: new Set() };
    game.cloud.set(q.id, c);
  }
  return c;
}

/** Souhrn odpovědí pro projektor. */
function stats(game, q, { forPlayer = false } = {}) {
  const answers = [...game.players.values()].map((p) => p.answers[q.id]).filter(Boolean);
  const base = { answered: answers.length };
  switch (q.type) {
    case 'choice':
    case 'truefalse':
    case 'poll':
    case 'reveal':
      if (q.options?.length) {
        const counts = q.options.map(() => 0);
        for (const a of answers) for (const i of [].concat(a.answer)) if (counts[i] !== undefined) counts[i]++;
        return { ...base, counts };
      }
    // eslint-disable-next-line no-fallthrough
    case 'text': {
      const groups = new Map();
      for (const a of answers) {
        const k = normText(a.answer);
        const g = groups.get(k) || { text: a.answer, count: 0, correct: a.correct };
        g.count++;
        groups.set(k, g);
      }
      return { ...base, groups: [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 30) };
    }
    case 'order':
      return { ...base, fullyCorrect: answers.filter((a) => a.correct).length };
    case 'pin':
      return { ...base, pins: answers.map((a) => ({ ...a.answer, correct: a.correct })) };
    case 'open':
      return { ...base, ...boardForHost(game, q) };
    case 'wordcloud': {
      const freq = new Map();
      for (const a of answers) for (const w of a.answer) {
        const k = normText(w);
        if (!k) continue;
        const f = freq.get(k) || { key: k, text: w.toLowerCase(), count: 0 };
        f.count++;
        freq.set(k, f);
      }
      const c = cloudState(game, q);
      let words = [...freq.values()].sort((a, b) => b.count - a.count).map((w) => ({ ...w, hidden: c.hiddenWords.has(w.key) }));
      // Žáci nevidí skrytá slova, a když je skrytý celý mrak, nevidí nic.
      if (forPlayer) words = c.hidden ? [] : words.filter((w) => !w.hidden);
      return { ...base, cloudHidden: c.hidden, words: words.slice(0, forPlayer ? 80 : 150) };
    }
    default:
      return base;
  }
}

/** Správná odpověď – zobrazí se až ve fázi výsledků. */
function solution(q) {
  switch (q.type) {
    case 'choice': case 'truefalse': case 'reveal':
      return q.options?.length ? { correct: q.options.map((o) => o.correct) } : { accepted: q.accepted };
    case 'text': return { accepted: q.accepted };
    case 'order': return { items: q.items };
    case 'pin': return { pin: q.pin };
    default: return null;
  }
}

/** Přezdívka: zkrácená, bez nadbytečných mezer; null = neplatná nebo obsazená jiným hráčem. */
function cleanNick(game, raw, self = null) {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
  if (!name) return null;
  const taken = [...game.players.values()].some((p) => p !== self && !p.kicked && p.nick.toLowerCase() === name.toLowerCase());
  return taken ? null : name;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* ---------- Avatary (stejné klíče jako public/js/avatar.js) ---------- */
const AV = {
  animal: ['kocka', 'pes', 'liska', 'medved', 'panda', 'zaba', 'sova', 'kralik'],
  eyes: ['normal', 'stastne', 'bryle', 'mrk'],
  acc: ['nic', 'cepice', 'koruna', 'masle', 'sluchatka', 'klobouk'],
  colors: 8,
};
const pickOf = (arr) => arr[Math.floor(Math.random() * arr.length)];
function cleanAvatar(a) {
  a = a && typeof a === 'object' ? a : {};
  const color = Number(a.color);
  return {
    animal: AV.animal.includes(a.animal) ? a.animal : pickOf(AV.animal),
    color: Number.isInteger(color) && color >= 0 && color < AV.colors ? color : Math.floor(Math.random() * AV.colors),
    eyes: AV.eyes.includes(a.eyes) ? a.eyes : 'normal',
    acc: AV.acc.includes(a.acc) ? a.acc : 'nic',
  };
}

function ranking(game) {
  return [...game.players.values()].filter((p) => !p.kicked && !p.needsNick)
    .sort((a, b) => b.score - a.score)
    .map((p, i) => ({ id: p.id, nick: p.nick, score: p.score, rank: i + 1, avatar: p.avatar }));
}

/** Volitelné zamíchání možností odpovědí (pravda/nepravda a seřazení se nemíchají – seřazení se míchá vždy). */
function prepareQuestions(questions, opts) {
  if (!opts?.shuffleAnswers) return questions;
  for (const q of questions) {
    if (['choice', 'poll', 'reveal'].includes(q.type) && q.options?.length > 1) shuffle(q.options);
  }
  return questions;
}

export function createGameServer(io) {
  const roomHost = (pin) => `host:${pin}`;

  function current(game) { return game.quiz.questions[game.index] || null; }

  function hostSnapshot(game) {
    const q = current(game);
    const players = [...game.players.values()].filter((p) => !p.kicked)
      .map((p) => ({ id: p.id, nick: p.nick, avatar: p.avatar, score: p.score, online: p.sockets.size > 0, needsNick: Boolean(p.needsNick), answered: q ? Boolean(p.answers[q.id]) : false }));
    return {
      pin: game.pin,
      lang: game.lang,
      joinUrl: game.joinUrl,
      qr: game.qr,
      title: game.quiz.title,
      mode: game.mode,
      requireLogin: game.requireLogin,
      locked: game.locked,
      phase: game.phase,
      index: game.index,
      total: game.quiz.questions.length,
      question: q,                               // host vidí i správné odpovědi
      startedAt: game.qStartedAt,
      endsAt: game.qEndsAt,
      serverNow: now(),
      stats: q && game.phase !== 'lobby' ? stats(game, q) : null,
      players,
      ranking: ['leaderboard', 'end'].includes(game.phase) ? ranking(game).slice(0, 10) : null,
    };
  }

  function playerSnapshot(game, p) {
    const q = current(game);
    const s = {
      pin: game.pin, lang: game.lang, avatar: p.avatar, title: game.quiz.title, mode: game.mode, phase: game.phase,
      index: game.index, total: game.quiz.questions.length,
      nick: p.nick, score: p.score, showOnDevices: game.showOnDevices, needsNick: Boolean(p.needsNick),
      startedAt: game.qStartedAt, endsAt: game.qEndsAt, serverNow: now(),
    };
    if (q && game.phase !== 'lobby' && game.phase !== 'end') {
      s.question = game.qPublic;
      const a = p.answers[q.id];
      s.answered = Boolean(a);
      if (game.phase === 'results' || game.phase === 'leaderboard') {
        s.result = a ? { correct: a.correct, points: a.points, answer: a.answer } : { missed: true };
        s.solution = solution(q);
        if (q.type === 'wordcloud' || q.type === 'poll') s.stats = stats(game, q, { forPlayer: true });
      }
      if (q.type === 'open') s.board = boardForPlayer(game, q, p);
    }
    if (game.mode === 'quiz' && ['results', 'leaderboard', 'end'].includes(game.phase)) {
      const r = ranking(game);
      s.rank = r.find((x) => x.id === p.id)?.rank;
      s.playerCount = r.length;
      if (game.phase === 'end') s.podium = r.slice(0, 3);
    }
    return s;
  }

  function renamePlayer(game, p, name) {
    p.nick = name;
    // Příspěvky v otevřených otázkách nesou jméno autora – přejmenujeme i je.
    for (const b of game.open.values()) for (const x of b.posts) if (x.playerId === p.id) x.nick = name;
    broadcast(game);
  }

  function broadcast(game) {
    game.activity = now();
    io.to(roomHost(game.pin)).emit('host:state', hostSnapshot(game));
    for (const p of game.players.values()) {
      if (p.kicked) continue;
      const snap = playerSnapshot(game, p);
      for (const sid of p.sockets) io.to(sid).emit('game:state', snap);
    }
  }

  // Častá aktualizace (nový hráč, odpověď) – sloučíme do jedné zprávy za 250 ms.
  function broadcastSoon(game) {
    if (game.pending) return;
    game.pending = setTimeout(() => { game.pending = null; broadcast(game); }, 250);
  }

  function clearTimer(game) {
    if (game.timer) clearTimeout(game.timer);
    game.timer = null;
  }

  function openAnswers(game) {
    const q = current(game);
    game.phase = 'question';
    game.qStartedAt = now();
    const limit = game.mode === 'quiz' && q.type !== 'slide' ? q.time : 0;
    game.qEndsAt = limit ? game.qStartedAt + limit * 1000 : null;
    clearTimer(game);
    if (limit) game.timer = setTimeout(() => closeAnswers(game), limit * 1000 + 300);
    broadcast(game);
  }

  function showQuestion(game) {
    const q = current(game);
    game.qPublic = publicQuestion(q);
    game.qStartedAt = null;
    game.qEndsAt = null;
    if (q.manualStart && q.type !== 'slide') {
      game.phase = 'preview';
      broadcast(game);
    } else {
      openAnswers(game);
    }
  }

  function closeAnswers(game) {
    if (game.phase !== 'question') return;
    clearTimer(game);
    const q = current(game);
    game.phase = q.type === 'slide' ? 'question' : 'results';
    broadcast(game);
  }

  function next(game) {
    clearTimer(game);
    const q = current(game);
    const last = game.index >= game.quiz.questions.length - 1;
    if (game.phase === 'lobby') { game.index = 0; return game.quiz.questions.length ? showQuestion(game) : end(game); }
    if (game.phase === 'preview') return openAnswers(game);
    if (game.phase === 'question' && q.type !== 'slide') return closeAnswers(game);
    // Žebříček jen v kvízovém režimu a jen pokud byla otázka bodovaná.
    if (game.phase === 'results' && game.mode === 'quiz' && q.points !== 'none' && !last) {
      game.phase = 'leaderboard';
      return broadcast(game);
    }
    if (last) return end(game);
    game.index++;
    showQuestion(game);
  }

  function prev(game) {
    if (game.mode !== 'present' || game.index <= 0) return;
    clearTimer(game);
    game.index--;
    showQuestion(game);
  }

  function end(game) {
    clearTimer(game);
    game.phase = 'end';
    broadcast(game);
    saveResults(game);
    setTimeout(() => games.delete(game.pin), 2 * 3600_000).unref();
  }

  function saveResults(game) {
    if (game.saved) return;
    game.saved = true;
    const results = {
      questions: game.quiz.questions.map((q) => ({ id: q.id, type: q.type, text: q.text, options: q.options?.map((o) => o.text), items: q.items })),
      // Nástěnky otevřených otázek včetně počtu hlasů (pro pozdější rozbor).
      open: Object.fromEntries([...game.open].map(([qid, b]) => [qid, b.posts.map((x) => ({ nick: x.nick, text: x.text, votes: x.votes.size, status: x.status }))])),
      players: ranking(game).map((r) => {
        const p = game.players.get(r.id);
        return { nick: p.nick, name: p.userName || null, email: p.userEmail || null, score: p.score, rank: r.rank, answers: p.answers };
      }),
    };
    db.prepare('UPDATE games SET ended_at = ?, results = ? WHERE id = ?').run(now(), JSON.stringify(results), game.dbId);
  }

  function recordAnswer(game, p, raw) {
    if (p.needsNick) return false;
    const q = current(game);
    if (q?.type === 'open') return game.phase === 'question' && postOpen(game, p, q, raw);
    if (!q || game.phase !== 'question' || q.type === 'slide' || p.answers[q.id]) return false;
    const answer = sanitizeAnswer(q, raw);
    if (answer == null || (Array.isArray(answer) && !answer.length)) return false;
    const ev = evaluate(q, answer);
    let points = 0;
    if (ev && game.mode === 'quiz' && q.points !== 'none' && ev.fraction > 0) {
      const base = q.points === 'double' ? 2000 : 1000;
      const elapsed = (now() - game.qStartedAt) / 1000;
      const timeFactor = q.time ? Math.max(0.5, 1 - 0.5 * (elapsed / q.time)) : 1;
      points = Math.round(base * timeFactor * ev.fraction);
    }
    p.answers[q.id] = { answer, correct: ev ? ev.correct : null, points, at: now() - game.qStartedAt };
    p.score += points;
    // Kvíz: jakmile odpoví všichni připojení, ukončíme otázku dřív.
    if (game.mode === 'quiz') {
      const active = [...game.players.values()].filter((x) => !x.kicked && x.sockets.size);
      if (active.length && active.every((x) => x.answers[q.id])) {
        const idx = game.index;
        setTimeout(() => { if (game.index === idx) closeAnswers(game); }, 600);
      }
    }
    return true;
  }

  io.on('connection', (socket) => {
    const session = socket.request.session;
    let hostPin = null;
    let playing = null; // { game, player }

    const hostGame = () => {
      const g = hostPin && games.get(hostPin);
      const u = getUser(session);
      return g && u && (g.hostId === u.id || u.role === 'admin') ? g : null;
    };

    socket.on('host:create', async (opts, ack) => {
      try {
        const user = getUser(session);
        if (!user || user.role === 'student') return ack?.({ error: 'Pouze pro učitele' });
        const row = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(Number(opts?.quizId));
        if (!row || (row.owner_id !== user.id && !row.shared && user.role !== 'admin')) return ack?.({ error: 'Kvíz nenalezen' });
        const pin = newPin();
        const mode = opts.mode === 'present' ? 'present' : 'quiz';
        const res = db.prepare('INSERT INTO games (quiz_id, host_id, quiz_title, mode, started_at) VALUES (?, ?, ?, ?, ?)')
          .run(row.id, user.id, row.title, mode, now());
        const joinUrl = `${config.publicUrl}/play.html?pin=${pin}`;
        const game = {
          pin, dbId: Number(res.lastInsertRowid), hostId: user.id, mode,
          requireLogin: Boolean(opts.requireLogin),
          showOnDevices: opts.showOnDevices !== false,
          locked: false,
          lang: effectiveLang(row),
          quiz: { title: row.title, questions: prepareQuestions(JSON.parse(row.questions), opts) },
          players: new Map(), open: new Map(), cloud: new Map(), phase: 'lobby', index: -1,
          joinUrl, qr: await QRCode.toDataURL(joinUrl, { margin: 1, width: 600 }),
          created: now(), activity: now(),
        };
        games.set(pin, game);
        hostPin = pin;
        socket.join(roomHost(pin));
        ack?.({ pin });
        broadcast(game);
      } catch (e) {
        console.error(e);
        ack?.({ error: 'Hru se nepodařilo vytvořit' });
      }
    });

    socket.on('host:attach', ({ pin } = {}, ack) => {
      hostPin = String(pin);
      const g = hostGame();
      if (!g) { hostPin = null; return ack?.({ error: 'Hra neexistuje nebo k ní nemáte přístup' }); }
      socket.join(roomHost(g.pin));
      ack?.({ ok: true });
      socket.emit('host:state', hostSnapshot(g));
    });

    socket.on('host:next', () => { const g = hostGame(); if (g && g.phase !== 'end') next(g); });
    socket.on('host:prev', () => { const g = hostGame(); if (g) prev(g); });
    socket.on('host:close', () => { const g = hostGame(); if (g) closeAnswers(g); });
    socket.on('host:end', () => { const g = hostGame(); if (g && g.phase !== 'end') end(g); });
    socket.on('host:lock', (locked) => { const g = hostGame(); if (g) { g.locked = Boolean(locked); broadcast(g); } });
    // Otevřené otázky: moderace a hlasování.
    const openPost = (g, postId) => {
      const q = g && current(g);
      if (!q || q.type !== 'open') return null;
      return openBoard(g, q).posts.find((x) => x.id === postId) || null;
    };
    socket.on('host:openMode', (mode) => {
      const g = hostGame();
      const q = g && current(g);
      if (!q || q.type !== 'open' || !['visible', 'approve', 'hidden'].includes(mode)) return;
      const b = openBoard(g, q);
      // Přepnutím na „zobrazovat ihned“ se schválí i čekající příspěvky.
      if (mode === 'visible') for (const x of b.posts) if (x.status === 'pending') x.status = 'visible';
      b.mode = mode;
      broadcastSoon(g);
    });
    socket.on('host:moderate', ({ postId, status } = {}) => {
      const g = hostGame();
      const post = openPost(g, postId);
      if (!post || !['visible', 'hidden'].includes(status)) return;
      post.status = status;
      broadcastSoon(g);
    });
    socket.on('host:vote', (postId) => {
      const g = hostGame();
      const post = openPost(g, postId);
      if (!post || post.status !== 'visible' || !current(g).allowVotes) return;
      post.votes.has('host') ? post.votes.delete('host') : post.votes.add('host');
      broadcastSoon(g);
    });
    socket.on('player:vote', (postId) => {
      if (!playing || playing.player.kicked || playing.game.phase !== 'question') return;
      const { game: g, player: p } = playing;
      const post = openPost(g, postId);
      const q = current(g);
      if (!post || !q.allowVotes || post.playerId === p.id || post.status !== 'visible' || openBoard(g, q).mode === 'hidden') return;
      const v = `p:${p.id}`;
      post.votes.has(v) ? post.votes.delete(v) : post.votes.add(v);
      broadcastSoon(g);
    });

    socket.on('host:cloudMode', (hidden) => {
      const g = hostGame();
      const q = g && current(g);
      if (q?.type !== 'wordcloud') return;
      cloudState(g, q).hidden = Boolean(hidden);
      broadcastSoon(g);
    });
    socket.on('host:cloudWord', ({ key, hidden } = {}) => {
      const g = hostGame();
      const q = g && current(g);
      if (q?.type !== 'wordcloud' || typeof key !== 'string') return;
      const set = cloudState(g, q).hiddenWords;
      hidden ? set.add(key.slice(0, 60)) : set.delete(key);
      broadcastSoon(g);
    });

    socket.on('host:rename', ({ playerId, nick } = {}, ack) => {
      const g = hostGame();
      const p = g?.players.get(playerId);
      if (!p || p.kicked) return ack?.({ error: 'Hráč nenalezen' });
      const name = cleanNick(g, nick, p);
      if (!name) return ack?.({ error: 'Přezdívka je prázdná nebo ji už má jiný hráč.' });
      renamePlayer(g, p, name);
      ack?.({ ok: true });
    });
    socket.on('host:requireNick', (playerId) => {
      const g = hostGame();
      const p = g?.players.get(playerId);
      if (!p || p.kicked) return;
      p.needsNick = true;
      p.oldNick = p.nick;
      broadcast(g);
    });

    socket.on('host:kick', (playerId) => {
      const g = hostGame();
      const p = g?.players.get(playerId);
      if (!p) return;
      p.kicked = true;
      for (const sid of p.sockets) io.to(sid).emit('player:kicked');
      broadcast(g);
    });

    socket.on('player:join', ({ pin, nick, token, avatar } = {}, ack) => {
      const game = games.get(String(pin || '').trim());
      if (!game || game.phase === 'end') return ack?.({ error: 'Hra s tímto PINem neexistuje.', code: 'not_found' });
      const user = getUser(session);
      if (game.requireLogin && !user) return ack?.({ error: 'login', loginRequired: true, lang: game.lang });

      // Návrat po obnovení stránky / výpadku sítě.
      let player = [...game.players.values()].find((p) => (token && p.token === token) || (user && p.userId === user.id));
      if (player?.kicked) return ack?.({ error: 'Byli jste z této hry odebráni.', code: 'kicked', lang: game.lang });

      if (!player) {
        if (game.locked) return ack?.({ error: 'Hra je uzamčená, nové připojení není možné.', code: 'locked', lang: game.lang });
        let name = String((game.requireLogin && user ? user.name : nick) || '').replace(/\s+/g, ' ').trim().slice(0, 24);
        if (!name) return ack?.({ error: 'Zadejte přezdívku.', code: 'nick_required', lang: game.lang });
        const taken = new Set([...game.players.values()].map((p) => p.nick.toLowerCase()));
        const baseName = name;
        for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${baseName} ${i}`;
        player = {
          id: rid(8), token: rid(18), nick: name, score: 0, answers: {}, sockets: new Set(),
          userId: user?.id || null, userName: user?.name || null, userEmail: user?.email || null,
          avatar: cleanAvatar(avatar),
        };
        game.players.set(player.id, player);
      }
      if (playing) playing.player.sockets.delete(socket.id);
      player.sockets.add(socket.id);
      playing = { game, player };
      ack?.({ ok: true, token: player.token, nick: player.nick, lang: game.lang });
      socket.emit('game:state', playerSnapshot(game, player));
      broadcastSoon(game);
    });

    socket.on('player:avatar', (avatar) => {
      if (!playing || playing.player.kicked) return;
      playing.player.avatar = cleanAvatar(avatar);
      socket.emit('game:state', playerSnapshot(playing.game, playing.player));
      broadcastSoon(playing.game);
    });

    socket.on('player:setNick', (nick, ack) => {
      if (!playing || playing.player.kicked || !playing.player.needsNick) return ack?.({ error: 'Nelze' });
      const { game: g, player: p } = playing;
      const name = cleanNick(g, nick, p);
      if (!name || name.toLowerCase() === (p.oldNick || '').toLowerCase()) return ack?.({ error: 'Zvol jinou přezdívku.', code: 'nick_same' });
      p.needsNick = false;
      renamePlayer(g, p, name);
      ack?.({ ok: true });
    });

    socket.on('player:answer', (answer, ack) => {
      if (!playing || playing.player.kicked) return ack?.({ error: 'Nejste ve hře' });
      const ok = recordAnswer(playing.game, playing.player, answer);
      ack?.({ ok });
      if (ok) {
        socket.emit('game:state', playerSnapshot(playing.game, playing.player));
        broadcastSoon(playing.game);
      }
    });

    socket.on('disconnect', () => {
      if (playing) {
        playing.player.sockets.delete(socket.id);
        broadcastSoon(playing.game);
      }
    });
  });

  // Úklid opuštěných her (host nehrál 6 hodin).
  setInterval(() => {
    for (const [pin, g] of games) {
      if (g.phase !== 'end' && now() - g.activity > 6 * 3600_000) end(g);
    }
  }, 600_000).unref();
}
