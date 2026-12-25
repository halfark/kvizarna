import crypto from 'node:crypto';
import { pinByIp, socketIp, PIN_PER_SOCKET } from './limits.js';
import { markSeen } from './online.js';
import { db, now, effectiveLang } from './db.js';
import { config } from './config.js';
import { getUser } from './auth.js';
import { publicQuestion, normText, SCORED } from './questions.js';
import { evaluate, sanitizeAnswer } from './grading.js';
import { sortItems, MORE_TYPES, MORE_SCORED, isMore, normalizeMore, publicMore, evaluateMore, sanitizeMore, moreStats, moreSolutionText, moreAnswerText } from '../public/js/moreq.js';
import { isMath, mathStats, mathSolutionText, expectedPoints } from '../public/js/mathq.js';
import { createSnow } from './snow.js';
import { createMinigames, MINI_KINDS } from './minigames.js';
import { recordGame } from './progress.js';
import { noteFeedback } from './notices.js';
import { saveGames, forgetGame, loadGames, shiftTimes } from './livestore.js';
import { quizLook } from '../public/js/pastel.js';

/** Běžící hry jsou v paměti (průběžně se ukládají, viz livestore.js); výsledky se po skončení zapíší do databáze. */
const games = new Map(); // pin -> game

const rid = (n = 12) => crypto.randomBytes(n).toString('base64url');

function newPin() {
  for (;;) {
    const pin = String(crypto.randomInt(100000, 1000000));
    if (!games.has(pin)) return pin;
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
  if (isMath(q.type)) return mathStats(q, answers);
  if (isMore(q.type)) return moreStats(q, answers, [...game.players.values()]);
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
    case 'match':
      // Kolik žáků spojilo správně celou otázku a kolik spojilo správně jednotlivé dvojice.
      return { ...base, fullyCorrect: answers.filter((a) => a.correct).length,
        pairCorrect: q.pairs.map((_, i) => answers.filter((a) => a.answer?.[i] === i).length) };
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

/** Odpovědi k uložení – kresby jsou velké, do výsledků se ukládá jen značka, že žák kreslil. */
function storedAnswers(game, p) {
  const draws = new Set(game.quiz.questions.filter((q) => q.type === 'draw').map((q) => q.id));
  if (!draws.size) return p.answers;
  return Object.fromEntries(Object.entries(p.answers).map(([id, a]) => [id, draws.has(id) ? { ...a, answer: '[kresba]' } : a]));
}

/** Data matematické otázky, která potřebuje čitelný výpis odpovědí (CSV, rozbor hry). */
const mathPart = (q) => (isMath(q.type) ? { num: q.num, line: q.line, expr: q.expr, grid: q.grid, angle: q.angle, frac: q.frac }
  : isMore(q.type) ? { cloze: q.cloze, sort: q.sort, label: q.label, scale: q.scale } : {});

/** Správná odpověď – zobrazí se až ve fázi výsledků. */
function solution(q) {
  switch (q.type) {
    case 'choice': case 'truefalse': case 'reveal':
      return q.options?.length ? { correct: q.options.map((o) => o.correct) } : { accepted: q.accepted };
    case 'text': return { accepted: q.accepted };
    case 'order': return { items: q.items };
    case 'match': return { pairs: q.pairs };
    case 'pin': return { pin: q.pin };
    case 'number': case 'numline': case 'expr': case 'angle': case 'fraction':
      return { math: mathSolutionText(q), value: q.type === 'numline' ? q.line.value : q.type === 'angle' ? q.angle.value : null };
    case 'grid': return { math: mathSolutionText(q), points: q.grid.mode === 'polygon' ? null : expectedPoints(q.grid) };
    // Podrobnosti po položkách – telefon ukáže, co přesně bylo správně a co špatně.
    case 'cloze': return { math: moreSolutionText(q), gaps: q.cloze.gaps.map((g) => g.answers) };
    case 'sort': return { math: moreSolutionText(q), place: sortItems(q).map((it) => it.group) };
    case 'label': return { math: moreSolutionText(q), labels: q.label.marks.map((m) => m.text) };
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
  eyes: ['normal', 'stastne', 'bryle', 'mrk', 'srdicka', 'slunecni'],
  acc: ['nic', 'cepice', 'koruna', 'masle', 'sluchatka', 'klobouk', 'kulich', 'parohy', 'kvetina', 'pirat', 'svatozar'],
  neck: ['nic', 'sala', 'motylek', 'medaile', 'kravata'],
  colors: 8,
};
const pickOf = (arr) => arr[Math.floor(Math.random() * arr.length)];
export function cleanAvatar(a) {
  a = a && typeof a === 'object' ? a : {};
  const color = Number(a.color);
  return {
    animal: AV.animal.includes(a.animal) ? a.animal : pickOf(AV.animal),
    color: Number.isInteger(color) && color >= 0 && color < AV.colors ? color : Math.floor(Math.random() * AV.colors),
    eyes: AV.eyes.includes(a.eyes) ? a.eyes : 'normal',
    acc: AV.acc.includes(a.acc) ? a.acc : 'nic',
    neck: AV.neck.includes(a.neck) ? a.neck : 'nic',
  };
}

const activePlayers = (game) => [...game.players.values()].filter((p) => !p.kicked && !p.needsNick);

/**
 * Úspěšnost celé třídy na konci hry: podíl správných odpovědí ze všech, které žáci mohli dát.
 * Kvíz: bodované otázky, ke kterým se hra dostala × žáci (nezodpovězená = špatně). Koulovaná: správné / zodpovězené.
 */
function classSuccess(game) {
  const players = activePlayers(game);
  if (!players.length) return null;
  let correct = 0, total = 0;
  if (game.snow || game.mini) {
    for (const p of players) { const st = p.snow || p.mini; correct += st?.correct || 0; total += (st?.correct || 0) + (st?.wrong || 0); }
  } else {
    const qs = game.quiz.questions.slice(0, game.index + 1).filter((q) => SCORED.has(q.type) && q.points !== 'none');
    total = qs.length * players.length;
    for (const p of players) for (const q of qs) if (p.answers[q.id]?.correct) correct++;
  }
  return total ? { pct: Math.round((correct / total) * 100), correct, total, players: players.length } : null;
}

/** Úspěšnost jednoho žáka (stejný výpočet jako u celé třídy). Pod 90 % se žák na konci zamyslí nad sebou (sebehodnocení). */
const REFLECT_BELOW = 90;
function playerSuccess(game, p) {
  let correct = 0, total = 0;
  if (game.snow || game.mini) { const st = p.snow || p.mini; correct = st?.correct || 0; total = correct + (st?.wrong || 0); }
  else {
    const qs = game.quiz.questions.slice(0, game.index + 1).filter((q) => SCORED.has(q.type) && q.points !== 'none');
    total = qs.length;
    for (const q of qs) if (p.answers[q.id]?.correct) correct++;
  }
  return total ? { pct: Math.round((correct / total) * 100), correct, total } : null;
}

function ranking(game) {
  return activePlayers(game)
    .sort((a, b) => b.score - a.score)
    .map((p, i) => ({ id: p.id, nick: p.nick, score: p.score, rank: i + 1, avatar: p.avatar, team: p.team ?? null }));
}

/* ---------- Týmy ---------- */
// Názvy a barvy týmů má i klient (public/js/common.js TEAMS) – server posílá jen číslo týmu.
export const TEAM_MAX = 4;
const THEMES = ['pastel', 'klasik', 'vanoce', 'zima', 'les', 'vesmir', 'more', 'podzim'];

/** Tým s nejmenším počtem hráčů (při shodě náhodně) – noví hráči se tak rozdělují rovnoměrně. */
function smallestTeam(game) {
  const counts = Array.from({ length: game.teams }, () => 0);
  for (const p of game.players.values()) if (!p.kicked && p.team != null) counts[p.team]++;
  const min = Math.min(...counts);
  return pickOf(counts.map((c, i) => (c === min ? i : -1)).filter((i) => i >= 0));
}

/**
 * Pořadí týmů. V kvízu rozhoduje průměr bodů na hráče (menší tým není znevýhodněný),
 * v koulované součet zásahů celého týmu.
 */
function teamRanking(game) {
  if (!game.teams) return null;
  const teams = Array.from({ length: game.teams }, (_, id) => ({ id, members: 0, total: 0 }));
  for (const p of activePlayers(game)) {
    if (p.team == null) continue;
    teams[p.team].members++;
    teams[p.team].total += p.score;
  }
  for (const t of teams) {
    t.score = game.mode === 'snow' ? (game.snow?.teamScore[t.id] ?? 0) : t.members ? Math.round(t.total / t.members) : 0;
  }
  // Při shodě skóre sdílejí týmy stejné místo.
  return [...teams].sort((a, b) => b.score - a.score || b.total - a.total)
    .map((t, i, arr) => ({ ...t, rank: 1 + arr.filter((x) => x.score > t.score).length }));
}

/* ---------- Dotazy žáků (Q&A) ---------- */
const QA_MAX_LEN = 300;
const QA_PER_PLAYER = 5;

function qaForHost(game) {
  const qa = game.qa;
  return {
    mode: qa.mode, spotlight: qa.spotlight,
    items: qa.items.map((x) => ({ id: x.id, text: x.text, nick: x.nick, status: x.status, votes: x.votes.size, at: x.at })),
  };
}

/** Žák vidí schválené a zodpovězené dotazy ostatních (bez jmen) a všechny své. */
function qaForPlayer(game, p) {
  const qa = game.qa;
  const voter = `p:${p.id}`;
  const mine = qa.items.filter((x) => x.playerId === p.id && x.status !== 'answered').length;
  return {
    left: Math.max(0, QA_PER_PLAYER - mine),
    items: qa.items.filter((x) => x.playerId === p.id || x.status === 'visible' || x.status === 'answered').map((x) => ({
      id: x.id, text: x.text, votes: x.votes.size, voted: x.votes.has(voter), mine: x.playerId === p.id, status: x.status,
    })),
  };
}

/** Lobby: emoji reakce a sněhové koule (jen na projektor, nic se neukládá). */
const REACTIONS = ['👋', '😂', '🔥', '❤️', '👍', '😮', '🥶', '🎉'];

/** Volitelné zamíchání možností odpovědí (pravda/nepravda a seřazení se nemíchají – seřazení se míchá vždy). */
function prepareQuestions(questions, opts) {
  if (!opts?.shuffleAnswers) return questions;
  for (const q of questions) {
    if (['choice', 'poll', 'reveal'].includes(q.type) && q.options?.length > 1) shuffle(q.options);
  }
  return questions;
}

/** Běžící hry (pro počet připojených uživatelů). */
export const liveGames = () => games.values();

export function createGameServer(io) {
  const roomHost = (pin) => `host:${pin}`;
  const roomPlayers = (pin) => `players:${pin}`;
  const dirty = new Set();            // hry změněné od posledního uložení
  const touch = (g) => { dirty.add(g); };
  const { snowSetup, snowStart, snowResume, snowStop, snowSpawn, snowHostInfo, snowPlayerInfo, snowHandlers } = createSnow(io, {
    roomHost, roomPlayers, broadcast: (g) => broadcast(g), broadcastSoon: (g) => broadcastSoon(g), end: (g) => end(g),
  });
  // Procvičovací hry bez projektoru (rybaření, kavárna) – stejné rozhraní jako koulovaná.
  const { miniSetup, miniStart, miniResume, miniStop, miniSpawn, miniHostInfo, miniPlayerInfo, miniHandlers, miniStats } = createMinigames({
    broadcast: (g) => broadcast(g), broadcastSoon: (g) => broadcastSoon(g), end: (g) => end(g),
  });

  function current(game) { return game.quiz.questions[game.index] || null; }
  // Obrázek následující otázky/snímku – klient si ho stáhne dopředu, přechod je pak okamžitý.
  // Žákům jen u snímků – obrázek k odkrývání nebo ke špendlíku nemají dostat dřív.
  function nextImage(game, { slidesOnly = false } = {}) {
    const q = game.quiz.questions[game.index + 1];
    if (slidesOnly && q?.type !== 'slide') return null;
    return q?.media?.kind === 'image' ? q.media.url : null;
  }

  function hostSnapshot(game) {
    const q = current(game);
    const players = [...game.players.values()].filter((p) => !p.kicked)
      .map((p) => ({ id: p.id, nick: p.nick, avatar: p.avatar, score: p.score, online: p.sockets.size > 0, needsNick: Boolean(p.needsNick),
        answered: q ? Boolean(p.answers[q.id]) : false, team: p.team ?? null }));
    return {
      pin: game.pin,
      lang: game.lang,
      theme: game.theme,
      look: game.look,
      teams: game.teams,
      teamPick: game.teamPick,
      teamRanking: teamRanking(game),
      qa: game.qa ? qaForHost(game) : null,
      snow: game.snow ? snowHostInfo(game) : null,
      mini: game.mini ? miniHostInfo(game) : null,
      joinUrl: game.joinUrl,
      qr: `/api/qr/${game.pin}.svg`,
      title: game.quiz.title,
      mode: game.mode,
      requireLogin: game.requireLogin,
      locked: game.locked,
      phase: game.phase,
      index: game.index,
      total: game.quiz.questions.length,
      question: q,                               // host vidí i správné odpovědi
      // Spojování: projektor ukáže stejné zamíchané pořadí jako telefony žáků.
      matchOrder: q?.type === 'match' && game.qPublic?.id === q.id ? { left: game.qPublic.left.map((x) => x.i), right: game.qPublic.right.map((x) => x.i) } : null,
      startedAt: game.qStartedAt,
      endsAt: game.qEndsAt,
      nextAt: game.nextAt ?? null, nextStep: game.nextStep ?? null, autoPaused: Boolean(game.autoPaused), tempo: game.tempo,
      noTimer: game.noTimer,
      manual: game.manual,
      serverNow: now(),
      stats: q && game.phase !== 'lobby' ? stats(game, q) : null,
      players,
      ranking: ['leaderboard', 'end'].includes(game.phase) ? ranking(game).slice(0, 10) : null,
      nextImage: nextImage(game),
      scored: game.scored,
      feedback: game.feedback ? feedbackSummary(game) : null,
      classSuccess: game.phase === 'end' ? classSuccess(game) : null,
    };
  }

  function playerSnapshot(game, p) {
    const q = current(game);
    const s = {
      pin: game.pin, lang: game.lang, theme: game.theme, look: game.look, avatar: p.avatar, title: game.quiz.title, mode: game.mode, phase: game.phase,
      index: game.index, total: game.quiz.questions.length,
      nick: p.nick, score: p.score, showOnDevices: game.showOnDevices, needsNick: Boolean(p.needsNick),
      startedAt: game.qStartedAt, endsAt: game.qEndsAt, nextAt: game.nextAt ?? null, nextStep: game.nextStep ?? null, serverNow: now(),
      nextImage: game.showOnDevices ? nextImage(game, { slidesOnly: true }) : null,
      scored: game.scored,
      feedback: game.feedback && game.phase === 'end' ? { sent: Boolean(p.feedback) } : null,
      teams: game.teams, teamPick: game.teamPick, team: p.team ?? null,
      account: Boolean(p.userId),           // přihlášený školním účtem → výsledky se ukládají do „Můj pokrok“
      reflect: null,
      qa: game.qa ? qaForPlayer(game, p) : null,
    };
    // V lobby žák vidí ostatní (cíle pro sněhové koule) a v týmovém módu obsazenost týmů.
    if (game.phase === 'lobby') {
      s.others = activePlayers(game).filter((x) => x !== p).slice(0, 60).map((x) => ({ id: x.id, nick: x.nick, avatar: x.avatar, team: x.team ?? null }));
      if (game.teams) s.teamCounts = Array.from({ length: game.teams }, (_, i) => activePlayers(game).filter((x) => x.team === i).length);
    }
    if (game.phase === 'end' && game.scored) {
      const succ = playerSuccess(game, p);
      if (succ && succ.pct < REFLECT_BELOW) s.reflect = { pct: succ.pct, done: Boolean(p.reflection) };
    }
    if (game.snow) {
      s.snow = snowPlayerInfo(game, p);
      if (game.phase === 'end') s.teamRanking = teamRanking(game);
      return s;
    }
    // Rybaření / kavárna: index zůstává -1, takže níž se doplní už jen pořadí na konci.
    if (game.mini) s.mini = miniPlayerInfo(game, p);
    if (q && game.phase !== 'lobby' && game.phase !== 'end') {
      s.question = game.qPublic;
      const a = p.answers[q.id];
      s.answered = doneWith(p, q);
      if (game.phase === 'question' && a) {
        // Skóre až po skončení otázky – jinak by hned prozradilo, jestli je odpověď správně (a šla by podle toho změnit).
        s.score = p.score - a.points;
        s.canChange = canChange(game, q);
        // Kresbu telefon má u sebe, zpátky se neposílá (je velká).
        if (!['wordcloud', 'open', 'draw'].includes(q.type)) s.myAnswer = a.answer;
      }
      if (q.type === 'wordcloud') s.myWords = a?.answer || [];
      if (game.phase === 'results' || game.phase === 'leaderboard') {
        s.result = a ? { correct: a.correct, points: a.points, answer: a.answer } : { missed: true };
        s.solution = solution(q);
        if (q.type === 'wordcloud' || q.type === 'poll') s.stats = stats(game, q, { forPlayer: true });
      }
      if (q.type === 'open') s.board = boardForPlayer(game, q, p);
    }
    if (game.scored && ['results', 'leaderboard', 'end'].includes(game.phase)) {
      const r = ranking(game);
      s.rank = r.find((x) => x.id === p.id)?.rank;
      s.playerCount = r.length;
      if (game.phase === 'end') s.podium = r.slice(0, 3);
      if (game.teams) s.teamRanking = teamRanking(game);
    }
    return s;
  }

  /** Souhrn zpětné vazby pro projektor (komentáře vidí jen učitel). */
  function feedbackSummary(game) {
    // Projektor ukáže jen souhrn – vzkazy jsou anonymní a učitel je nejdřív schválí v seznamu kvízů.
    const list = [...game.players.values()].filter((p) => p.feedback && !p.kicked).map((p) => p.feedback);
    return {
      count: list.length,
      avg: list.length ? list.reduce((a, x) => a + x.rating, 0) / list.length : null,
      dist: [1, 2, 3, 4, 5].map((r) => list.filter((x) => x.rating === r).length),
      messages: list.filter((x) => x.text).length,
    };
  }

  function renamePlayer(game, p, name) {
    p.nick = name;
    // Příspěvky v otevřených otázkách nesou jméno autora – přejmenujeme i je.
    for (const b of game.open.values()) for (const x of b.posts) if (x.playerId === p.id) x.nick = name;
    for (const x of game.qa?.items || []) if (x.playerId === p.id) x.nick = name;
    if (game.snow) game.snow.rosterDirty = true;
    broadcast(game);
  }

  /* Kvíz: po výsledcích otázky a po průběžném pořadí běží odpočet, pak se samo pokračuje dál.
     Jen v kvízu bez ručního řízení; učitel může odpočet pozastavit. Prezentace a koulovaná ho nemají. */
  // Tempo: normální = výsledky 8 s, pořadí 5 s + 3 – 2 – 1; rychlé = výsledky 5 s, během pořadí rovnou 3 – 2 – 1.
  // U nebodované otázky (bez pořadí) následuje 3 – 2 – 1 hned po výsledcích.
  const COUNT_MS = 3000;
  const TEMPO = { normal: { results: 8000, board: 5000 + COUNT_MS }, fast: { results: 5000, board: COUNT_MS } };
  function syncAutoNext(game) {
    const q = current(game);
    const on = game.mode === 'quiz' && !game.manual && !game.autoPaused && q && q.type !== 'slide' && ['results', 'leaderboard'].includes(game.phase);
    const last = game.index >= game.quiz.questions.length - 1;
    const toBoard = game.phase === 'results' && q?.points !== 'none' && !last;
    const { results, board } = TEMPO[game.tempo] || TEMPO.normal;
    const ms = !on ? 0 : game.phase === 'leaderboard' ? board : toBoard || last ? results : results + COUNT_MS;
    const key = ms ? `${game.phase}|${game.index}` : '';
    if (key === game.autoKey) return;
    game.autoKey = key;
    clearTimeout(game.autoTimer);
    game.nextAt = ms ? now() + ms : null;
    // Co přijde po odpočtu (stejná pravidla jako next()): pořadí, další otázka, nebo konec.
    game.nextStep = !ms ? null : toBoard ? 'leaderboard' : last ? 'end' : 'question';
    if (ms) game.autoTimer = setTimeout(() => { if (game.autoKey === key) next(game); }, ms);
  }

  const isScored = (mode, questions) => mode !== 'present' || questions.some((q) => SCORED.has(q.type) && q.points !== 'none');

  function broadcast(game) {
    game.activity = now();
    touch(game);
    syncAutoNext(game);
    io.to(roomHost(game.pin)).emit('host:state', hostSnapshot(game));
    for (const p of game.players.values()) {
      if (p.kicked) continue;
      const snap = playerSnapshot(game, p);
      // Když se u hráče nic nezměnilo (jiný žák jen odpověděl), zprávu mu neposíláme – šetří to Wi-Fi.
      const key = JSON.stringify({ ...snap, serverNow: 0 });
      if (key === p.lastSnap) continue;
      p.lastSnap = key;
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
    const limit = game.mode === 'quiz' && q.type !== 'slide' && !game.noTimer ? q.time : 0;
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

  /** Při startu dostane tým každý, kdo si ho v lobby sám nevybral. */
  function assignTeams(game) {
    if (!game.teams) return;
    for (const p of game.players.values()) if (!p.kicked && p.team == null) p.team = smallestTeam(game);
  }

  function next(game) {
    clearTimer(game);
    if (game.mode === 'snow') {
      if (game.phase === 'lobby') { assignTeams(game); return snowStart(game); }
      return end(game);
    }
    if (game.mini) return game.phase === 'lobby' ? miniStart(game) : end(game);
    const q = current(game);
    const last = game.index >= game.quiz.questions.length - 1;
    if (game.phase === 'lobby') { assignTeams(game); game.index = 0; return game.quiz.questions.length ? showQuestion(game) : end(game); }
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
    if (game.snow) snowStop(game);
    if (game.mini) miniStop(game);
    game.phase = 'end';
    broadcast(game);
    saveResults(game);
    // Po skončení hra ještě 2 hodiny čeká – učitel může se stejnými žáky pokračovat dalším kvízem.
    game.endedAt = now();
    armCleanup(game);
  }
  function armCleanup(game) {
    clearTimeout(game.cleanup);
    game.cleanup = setTimeout(() => { if (games.get(game.pin) === game && game.phase === 'end') { games.delete(game.pin); dirty.delete(game); forgetGame(game.pin); } },
      Math.max(0, game.endedAt + 2 * 3600_000 - now()));
    game.cleanup.unref?.();
  }

  /* ---------- Restart serveru ----------
     Stav se ukládá do sekundy po každé změně a při řádném vypnutí hned. Po startu se hry obnoví tam, kde byly:
     čas výpadku se nepočítá a žáci dostanou pár sekund navíc, než se jim telefon znovu připojí. */
  const GRACE = 5000;                 // o tolik se prodlouží běžící odpočty
  const WAIT_BACK = 30_000;           // tak dlouho se čeká na návrat žáků (otázka se neukončí dřív, než se vrátí)
  const TOO_LONG = 30 * 60_000;       // po delším výpadku už hodina skončila – hra se jen uzavře a uloží výsledky
  let stopped = false;
  function saveNow() {
    if (stopped) return;
    let live = false;
    for (const g of games.values()) {
      if (g.phase !== 'end') live = true;
      if (g.phase === 'play') touch(g);   // koulovaná a hry se mění pořád (pohyb, rozdané otázky)
    }
    if (!dirty.size && !live) return;
    const list = [...dirty].filter((g) => games.get(g.pin) === g);
    dirty.clear();
    try { saveGames(list); } catch (e) { list.forEach(touch); console.error('Uložení rozehraných her selhalo:', e.message); }
  }

  function restore(game, away) {
    const { phase } = game;
    if (phase !== 'end' && away > TOO_LONG) {
      if (phase === 'lobby') return forgetGame(game.pin);
      if (game.snow) game.snow.loop = null;
      games.set(game.pin, game);
      return end(game);
    }
    if (phase !== 'end') shiftTimes(game, away + GRACE);
    games.set(game.pin, game);
    for (const p of game.players.values()) {
      if (p.on && phase !== 'end') p.expectedUntil = now() + WAIT_BACK;
      delete p.on;
    }
    game.autoKey = null;
    if (phase === 'end') return armCleanup(game);
    if (phase === 'play') return game.snow ? snowResume(game) : miniResume(game);
    const q = current(game);
    if (phase === 'question' && q) {
      game.qStartedAt = Math.min(game.qStartedAt, now());
      if (game.qEndsAt) {
        // Nejvýš celý čas otázky – jinak by rychlá odpověď dostala víc než plný počet bodů.
        game.qEndsAt = Math.min(game.qEndsAt, now() + q.time * 1000);
        game.timer = setTimeout(() => closeAnswers(game), Math.max(0, game.qEndsAt - now()) + 300);
      }
      setTimeout(() => { if (current(game) === q) closeIfAllAnswered(game); }, WAIT_BACK + 100).unref();
    }
    syncAutoNext(game);
  }

  {
    const { games: saved, aliveAt } = loadGames();
    const away = Math.max(0, now() - aliveAt);
    let n = 0;
    for (const g of saved) {
      try { restore(g, away); n++; } catch (e) {
        console.error(`Rozehranou hru ${g.pin} nejde obnovit:`, e);
        clearTimer(g); games.delete(g.pin); forgetGame(g.pin);
      }
    }
    if (n) console.log(`Obnovené hry po restartu: ${n} (server neběžel ${Math.round(away / 1000)} s)`);
    setInterval(saveNow, 1000).unref();
  }

  /**
   * Navázání další aktivity na skončenou hru: stejný objekt hry (sokety žáků na něj odkazují) dostane nový kvíz
   * a nastavení, žáci zůstanou připojení, body a odpovědi se vynulují. Výsledky předchozí hry jsou už uložené.
   */
  function continueGame(old, fresh) {
    clearTimeout(old.cleanup);
    clearTimer(old);
    const players = old.players;
    for (const k of Object.keys(old)) if (k !== 'pending') delete old[k];
    Object.assign(old, fresh, { players });
    // Zařízení převzal nový žák – původní už v další hře nebude.
    for (const [id, p] of players) if (p.left) players.delete(id);
    for (const p of players.values()) {
      if (p.kicked) continue;
      Object.assign(p, { score: 0, answers: {}, snow: undefined, mini: undefined, feedback: undefined, reflection: undefined, lastSnap: null, team: null });
      if (old.teams && old.teamPick === 'auto') p.team = smallestTeam(old);
    }
  }

  function saveResults(game) {
    if (game.saved) return;
    game.saved = true;
    const results = {
      questions: game.quiz.questions.map((q) => ({ id: q.id, type: q.type, text: q.text, options: q.options?.map((o) => o.text), items: q.items, pairs: q.pairs, ...mathPart(q) })),
      // Nástěnky otevřených otázek včetně počtu hlasů (pro pozdější rozbor).
      open: Object.fromEntries([...game.open].map(([qid, b]) => [qid, b.posts.map((x) => ({ nick: x.nick, text: x.text, votes: x.votes.size, status: x.status }))])),
      players: ranking(game).map((r) => {
        const p = game.players.get(r.id);
        return { nick: p.nick, name: p.userName || null, email: p.userEmail || null, score: p.score, rank: r.rank, answers: storedAnswers(game, p),
          team: p.team ?? null, snow: p.snow ? { hits: p.snow.hits, freezes: p.snow.freezes, correct: p.snow.correct, wrong: p.snow.wrong } : undefined,
          mini: game.mini ? miniStats(game, p) : undefined };
      }),
      teams: teamRanking(game),
      qa: game.qa ? game.qa.items.map((x) => ({ nick: x.nick, text: x.text, votes: x.votes.size, status: x.status, at: x.at })) : [],
      quizIds: game.quizIds,
    };
    // Koulovaná: otázky se berou z balíku, do výsledků dáme jen ty, na které někdo odpovídal.
    if (game.snow || game.mini) {
      const pool = (game.snow || game.mini).pool;
      const used = new Set(results.players.flatMap((p) => Object.keys(p.answers)));
      results.questions = pool.filter((q) => used.has(q.id)).map((q) => ({ id: q.id, type: q.type, text: q.text, options: q.options?.map((o) => o.text), items: q.items, pairs: q.pairs, ...mathPart(q) }));
    }
    db.prepare('UPDATE games SET ended_at = ?, results = ? WHERE id = ?').run(now(), JSON.stringify(results), game.dbId);
    // Žáci přihlášení školním účtem: výsledek do jejich přehledu pokroku a chybné odpovědi do evidence chyb.
    recordGame(game, ranking(game), (game.snow || game.mini)?.pool || game.quiz.questions);
  }

  function recordAnswer(game, p, raw) {
    if (p.needsNick) return false;
    const q = current(game);
    if (q?.type === 'open') return game.phase === 'question' && postOpen(game, p, q, raw);
    if (q?.type === 'wordcloud') return game.phase === 'question' && addWords(game, p, q, raw);
    if (!q || game.phase !== 'question' || q.type === 'slide') return false;
    const prev = p.answers[q.id];
    if (prev && !canChange(game, q)) return false;
    const answer = sanitizeAnswer(q, raw);
    if (answer == null || (Array.isArray(answer) && !answer.length)) return false;
    const ev = evaluate(q, answer);
    let points = 0;
    if (ev && q.points !== 'none' && ev.fraction > 0) {
      const base = q.points === 'double' ? 2000 : 1000;
      // Uplynulý čas z konce odpočtu – časovač mohl učitel zapnout až během otázky.
      const elapsed = game.qEndsAt ? q.time - (game.qEndsAt - now()) / 1000 : 0;
      // Bonus za rychlost jen s časovým limitem (v prezentaci limit není – správná odpověď má plné body).
      const timeFactor = q.time && game.qEndsAt ? Math.max(0.5, 1 - 0.5 * (elapsed / q.time)) : 1;
      points = Math.round(base * timeFactor * ev.fraction);
    }
    p.answers[q.id] = { answer, correct: ev ? ev.correct : null, points, at: now() - game.qStartedAt };
    // Změna odpovědi: platí poslední, body se počítají podle jejího času.
    p.score += points - (prev?.points || 0);
    closeIfAllAnswered(game);
    return true;
  }
  /** Smí žák odeslanou odpověď ještě změnit? (dokud běží otázka; učitel to může vypnout) */
  function canChange(game, q) { return game.allowChange && !['wordcloud', 'open', 'slide'].includes(q.type); }

  /** Myšlenková mapa: žák posílá slova postupně po jednom (nejvýš maxWords), stejné slovo dvakrát nepošle. */
  function addWords(game, p, q, raw) {
    const words = sanitizeAnswer(q, raw);
    if (!words) return false;
    const prev = p.answers[q.id];
    const list = prev ? [...prev.answer] : [];
    for (const w of words) {
      if (list.length >= (q.maxWords || 1)) break;
      if (list.some((x) => normText(x) === normText(w))) { if (words.length === 1) return 'dup'; continue; }
      list.push(w);
    }
    if (prev && list.length === prev.answer.length) return false;
    p.answers[q.id] = { answer: list, correct: null, points: 0, at: prev?.at ?? now() - game.qStartedAt };
    closeIfAllAnswered(game);
    return true;
  }
  /** Hotovo s otázkou? U myšlenkové mapy až po všech slovech. */
  function doneWith(p, q) { const a = p.answers[q.id]; return Boolean(a) && (q.type !== 'wordcloud' || a.answer.length >= (q.maxWords || 1)); }

  /** Kvíz: jakmile odpoví všichni připojení, ukončíme otázku dřív. */
  function closeIfAllAnswered(game) {
    const q = current(game);
    if (game.mode !== 'quiz' || game.manual || game.phase !== 'question' || q.type === 'slide') return;
    // Po restartu serveru se počítá i s žáky, kteří se teprve vracejí.
    const active = [...game.players.values()].filter((x) => !x.kicked && (x.sockets.size || x.expectedUntil > now()));
    if (!active.length || !active.every((x) => doneWith(x, q))) return;
    const idx = game.index;
    setTimeout(() => { if (game.index === idx && game.mode === 'quiz') closeAnswers(game); }, 600);
  }

  io.on('connection', (socket) => {
    const session = socket.request.session;
    markSeen(session);
    let hostPin = null;
    let badPins = 0; // špatné PINy z tohoto spojení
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
        const canUse = (r) => r && (r.owner_id === user.id || r.shared || user.role === 'admin');
        const row = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(Number(opts?.quizId));
        if (!canUse(row)) return ack?.({ error: 'Kvíz nenalezen' });
        // Další sady kvízů: otázky se připojí za hlavní kvíz (v koulované tvoří společný balík).
        const extra = [...new Set((Array.isArray(opts.extraQuizIds) ? opts.extraQuizIds : []).map(Number))]
          .filter((id) => id && id !== row.id).slice(0, 20)
          .map((id) => db.prepare('SELECT * FROM quizzes WHERE id = ?').get(id)).filter(canUse);
        // Pokračování: skončená hra dostane nový kvíz/aktivitu, žáci zůstanou připojení pod stejným PINem.
        const prevGame = opts.continuePin ? games.get(String(opts.continuePin)) : null;
        if (opts.continuePin && !(prevGame && prevGame.phase === 'end' && (prevGame.hostId === user.id || user.role === 'admin'))) {
          return ack?.({ error: 'Předchozí hra už neběží – spusťte novou hru.' });
        }
        const pin = prevGame ? prevGame.pin : newPin();
        const mode = ['present', 'snow', ...MINI_KINDS].includes(opts.mode) ? opts.mode : 'quiz';
        const practice = mode === 'snow' || MINI_KINDS.includes(mode);
        const title = extra.length ? `${row.title} + ${extra.length} ${extra.length === 1 ? 'další sada' : extra.length < 5 ? 'další sady' : 'dalších sad'}` : row.title;
        const res = db.prepare('INSERT INTO games (quiz_id, host_id, quiz_title, mode, started_at) VALUES (?, ?, ?, ?, ?)')
          .run(row.id, user.id, `${{ snow: '❄️ ', fish: '🎣 ', cafe: '☕ ' }[mode] || ''}${title}`, mode, now());
        const joinUrl = `${config.publicUrl}/play.html?pin=${pin}`;
        // Každá sada má vlastní id otázek; při kopiích kvízu by se ale mohla opakovat – pak id doplníme.
        const seenIds = new Set();
        const all = [row, ...extra].flatMap((r) => JSON.parse(r.questions)).map((q) => {
          if (seenIds.has(q.id)) q = { ...q, id: `${q.id}-${rid(4)}` };
          seenIds.add(q.id);
          return q;
        });
        const questions = prepareQuestions(all, opts);
        // Koulovaná je týmová (2–4 týmy), nebo všichni proti všem (opts.ffa) – pak bez týmů.
        const teams = mode === 'snow' ? (opts.ffa ? 0 : Math.min(TEAM_MAX, Math.max(2, Number(opts.teams) || 2)))
          : MINI_KINDS.includes(mode) ? 0 : Math.min(TEAM_MAX, Math.max(0, Number(opts.teams) || 0));
        const game = {
          pin, dbId: Number(res.lastInsertRowid), quizId: row.id, quizIds: [row.id, ...extra.map((r) => r.id)], hostId: user.id, mode,
          // Body a stupně vítězů: v kvízu vždy, v prezentaci jen když obsahuje bodované otázky.
          scored: isScored(mode, questions),
          feedback: opts.feedback !== false,
          requireLogin: Boolean(opts.requireLogin),
          // Bez časovače: odpovídání ukončuje učitel (jde přepnout i během hry).
          // Ruční řízení: navíc se otázka neukončí ani když odpoví všichni (např. ať dohraje video).
          noTimer: Boolean(opts.noTimer || opts.manual),
          manual: Boolean(opts.manual),
          tempo: opts.tempo === 'fast' ? 'fast' : 'normal',
          showOnDevices: opts.showOnDevices !== false,
          allowChange: opts.allowChange !== false,
          locked: false,
          lang: effectiveLang(row),
          theme: THEMES.includes(opts.theme) ? opts.theme : mode === 'snow' ? 'zima' : 'pastel',
          look: quizLook(row),
          teams: teams >= 2 ? teams : 0,
          teamPick: opts.teamPick === 'self' ? 'self' : 'auto',
          qa: opts.qa && !practice ? { mode: opts.qaMode === 'approve' ? 'approve' : 'visible', items: [], spotlight: null } : null,
          quiz: { title, questions },
          players: new Map(), open: new Map(), cloud: new Map(), phase: 'lobby', index: -1,
          joinUrl,
          created: now(), activity: now(),
        };
        if (practice) {
          const err = mode === 'snow' ? snowSetup(game, { minutes: opts.minutes, arena: opts.arena, ctf: opts.ctf, balls: opts.balls })
            : miniSetup(game, { minutes: opts.minutes, limit: opts.limit, target: opts.target, sabotage: opts.sabotage !== false });
          if (err) {
            db.prepare('DELETE FROM games WHERE id = ?').run(game.dbId);
            return ack?.({ error: err });
          }
        }
        if (prevGame) continueGame(prevGame, game);
        else games.set(pin, game);
        hostPin = pin;
        socket.join(roomHost(pin));
        ack?.({ pin });
        broadcast(games.get(pin));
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
    // Kresby žáků: projektor si stahuje jen ty, které ještě nemá (ve stavu hry jsou jen jejich id).
    socket.on('host:drawings', ({ qid, ids } = {}, ack) => {
      const g = hostGame();
      if (!g || typeof ack !== 'function') return;
      const out = {};
      for (const id of (Array.isArray(ids) ? ids : []).slice(0, 60)) {
        const p = g.players.get(String(id));
        const a = p?.answers[String(qid)];
        if (a && typeof a.answer === 'string' && a.answer.startsWith('data:image/')) out[id] = a.answer;
      }
      ack(out);
    });
    socket.on('host:end', () => { const g = hostGame(); if (g && g.phase !== 'end') end(g); });
    // Pozastavení / obnovení odpočtu k další otázce (kvíz). Po obnovení běží odpočet znovu celý.
    socket.on('host:autoNext', (paused) => {
      const g = hostGame();
      if (!g || g.mode !== 'quiz') return;
      g.autoPaused = Boolean(paused);
      g.autoKey = null;
      broadcast(g);
    });
    socket.on('host:lock', (locked) => { const g = hostGame(); if (g) { g.locked = Boolean(locked); broadcast(g); } });
    // Časovač zap/vyp. Vypnutí zastaví odpočet i u běžící otázky; zapnutí ho u běžící otázky spustí znovu od začátku.
    const setTimer = (g, on) => {
      g.noTimer = !on;
      restartTimer(g, on);
    };
    const restartTimer = (g, on) => {
      const q = current(g);
      if (g.phase === 'question' && q && q.type !== 'slide') {
        clearTimer(g);
        g.qEndsAt = null;
        if (on && q.time) {
          g.qEndsAt = now() + q.time * 1000;
          g.timer = setTimeout(() => closeAnswers(g), q.time * 1000 + 300);
        }
      }
    };
    socket.on('host:timer', (on) => {
      const g = hostGame();
      if (!g || g.mode !== 'quiz') return;
      // Zapnutý časovač = už ne ruční řízení.
      if (on) g.manual = false;
      setTimer(g, Boolean(on));
      broadcast(g);
    });
    // Ruční řízení zap/vyp – vypne/zapne zároveň časovač.
    socket.on('host:manual', (on) => {
      const g = hostGame();
      if (!g || g.mode !== 'quiz') return;
      g.manual = Boolean(on);
      setTimer(g, !on);
      broadcast(g);
    });
    // Tempo výsledků a odpočtu (kvíz). Běžící odpočet začne znovu v novém tempu.
    socket.on('host:tempo', (tempo) => {
      const g = hostGame();
      if (!g || g.mode !== 'quiz' || !['normal', 'fast'].includes(tempo)) return;
      g.tempo = tempo;
      g.autoKey = null;
      broadcast(g);
    });
    // Přepnutí kvíz ⇄ prezentace během hry. Odpovědi, body i místo v kvízu zůstávají.
    socket.on('host:mode', (mode) => {
      const g = hostGame();
      if (!g || !['quiz', 'present'].includes(mode) || !['quiz', 'present'].includes(g.mode) || g.mode === mode || g.phase === 'end') return;
      g.mode = mode;
      g.scored = isScored(mode, g.quiz.questions);
      db.prepare('UPDATE games SET mode = ? WHERE id = ?').run(mode, g.dbId);
      // Prezentace nemá časovač, průběžné pořadí ani odpočet k další otázce.
      if (mode === 'present' && g.phase === 'leaderboard') g.phase = 'results';
      restartTimer(g, mode === 'quiz' && !g.noTimer);
      g.autoPaused = false;
      g.autoKey = null;
      broadcast(g);
      closeIfAllAnswered(g);
    });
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

    // Čekárna: odebere žáky, kteří nejsou připojení (např. dvojníci po výpadku wifi z dřívějších verzí).
    socket.on('host:pruneOffline', () => {
      const g = hostGame();
      if (!g || g.phase !== 'lobby') return;
      for (const [id, p] of g.players) if (!p.sockets.size) g.players.delete(id);
      broadcast(g);
    });

    socket.on('host:kick', (playerId) => {
      const g = hostGame();
      const p = g?.players.get(playerId);
      if (!p) return;
      p.kicked = true;
      if (g.snow) g.snow.bodies.delete(p.id);
      for (const sid of p.sockets) io.to(sid).emit('player:kicked');
      broadcast(g);
    });

    socket.on('player:join', ({ pin, nick, token, avatar } = {}, ack) => {
      const ip = socketIp(socket);
      if (badPins >= PIN_PER_SOCKET || pinByIp.blocked(ip)) return ack?.({ error: 'Příliš mnoho špatných PINů. Zkus to znovu za pár minut.', code: 'too_many' });
      const game = games.get(String(pin || '').trim());
      const user = getUser(session);
      // Návrat po obnovení stránky / výpadku sítě. Do skončené hry se smí vrátit jen ten, kdo v ní byl (učitel může navázat dalším kvízem).
      const player0 = game && [...game.players.values()].find((p) => (token && p.token === token) || (user && p.userId === user.id));
      if (!game || (game.phase === 'end' && !player0)) {
        badPins++;
        pinByIp.fail(ip);
        return ack?.({ error: 'Hra s tímto PINem neexistuje.', code: 'not_found' });
      }
      if (game.requireLogin && !user) return ack?.({ error: 'login', loginRequired: true, lang: game.lang });

      let player = player0;
      if (player?.kicked) return ack?.({ error: 'Byli jste z této hry odebráni.', code: 'kicked', lang: game.lang });

      if (!player) {
        if (game.locked) return ack?.({ error: 'Hra je uzamčená, nové připojení není možné.', code: 'locked', lang: game.lang });
        let name = String((game.requireLogin && user ? user.name : nick) || '').replace(/\s+/g, ' ').trim().slice(0, 24);
        if (!name) return ack?.({ error: 'Zadejte přezdívku.', code: 'nick_required', lang: game.lang });
        const taken = new Set([...game.players.values()].map((p) => p.nick.toLowerCase()));
        const baseName = name;
        for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${baseName} ${i}`;
        player = {
          // Klíč posílá telefon (vzniká v něm před připojením), takže opakovaný pokus při špatné wifi najde stejného žáka.
          id: rid(8), token: typeof token === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(token) ? token : rid(18), nick: name, score: 0, answers: {}, sockets: new Set(),
          userId: user?.id || null, userName: user?.name || null, userEmail: user?.email || null,
          avatar: cleanAvatar(avatar), team: null,
        };
        // Tým: automaticky hned, při vlastním výběru až v lobby (kdo nevybere, dostane tým při startu).
        if (game.teams && (game.teamPick === 'auto' || game.phase !== 'lobby')) player.team = smallestTeam(game);
        game.players.set(player.id, player);
        if (game.snow && game.phase === 'play') snowSpawn(game, player);
        if (game.mini && game.phase === 'play') miniSpawn(game, player);
      }
      if (playing) {
        playing.player.sockets.delete(socket.id);
        socket.leave(roomPlayers(playing.game.pin));
      }
      player.sockets.add(socket.id);
      delete player.expectedUntil;
      delete player.left;
      socket.join(roomPlayers(game.pin));
      playing = { game, player };
      ack?.({ ok: true, token: player.token, nick: player.nick, lang: game.lang });
      socket.emit('game:state', playerSnapshot(game, player));
      broadcastSoon(game);
    });

    // „Začít jako nový žák“ po konci hry (společný tablet): výsledky zůstanou, do navazující hry už žák nepůjde.
    socket.on('player:leave', (data, ack) => {
      if (playing?.game.phase === 'end') { playing.player.left = true; touch(playing.game); }
      ack?.({ ok: true });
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
      ack?.(ok === 'dup' ? { error: 'dup' } : { ok });
      if (ok) {
        socket.emit('game:state', playerSnapshot(playing.game, playing.player));
        broadcastSoon(playing.game);
      }
    });

    // Zpětná vazba na konci hry – jednou za hráče.
    // Sebehodnocení žáka (jen na konci a pod 90 %). Prázdné = přeskočil.
    socket.on('player:reflect', (data, ack) => {
      if (!playing) return ack?.({ error: 'Nejste ve hře' });
      const { game: g, player: p } = playing;
      const succ = playerSuccess(g, p);
      if (g.phase !== 'end' || !g.scored || p.kicked || p.reflection || !succ || succ.pct >= REFLECT_BELOW) return ack?.({ error: 'Sebehodnocení teď nelze poslat.' });
      const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
      const r = { improve: clean(data?.improve), unclear: clean(data?.unclear), question: clean(data?.question) };
      p.reflection = r.improve || r.unclear || r.question ? 'sent' : 'skipped';
      if (p.reflection === 'sent') {
        db.prepare('INSERT INTO reflections (game_id, quiz_id, user_id, nick, pct, improve, unclear, question, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .run(g.dbId, g.quizId, p.userId || null, p.nick, succ.pct, r.improve, r.unclear, r.question, now());
      }
      ack?.({ ok: true });
      touch(g);
      socket.emit('game:state', playerSnapshot(g, p));
    });

    socket.on('player:feedback', (data, ack) => {
      const { rating, text } = data || {};
      if (!playing) return ack?.({ error: 'Nejste ve hře' });
      const { game: g, player: p } = playing;
      const r = Math.round(Number(rating));
      if (!g.feedback || g.phase !== 'end' || p.kicked || p.feedback || !(r >= 1 && r <= 5)) return ack?.({ error: 'Zpětnou vazbu teď nelze poslat.' });
      p.feedback = { rating: r, text: String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 500), at: now() };
      // Anonymně (bez přezdívky). Vzkaz čeká na schválení učitelem, samotný smajlík se schválí rovnou.
      db.prepare('INSERT INTO feedback (game_id, quiz_id, nick, rating, text, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(g.dbId, g.quizId, '', r, p.feedback.text, p.feedback.text ? 'pending' : 'approved', now());
      noteFeedback(g.dbId);   // správce ji uvidí v oznámeních 🔔
      ack?.({ ok: true });
      socket.emit('game:state', playerSnapshot(g, p));
      broadcastSoon(g);
    });

    /* ---------- Týmy ---------- */
    socket.on('player:team', (team) => {
      if (!playing || playing.player.kicked) return;
      const { game: g, player: p } = playing;
      const t = Number(team);
      if (!g.teams || g.teamPick !== 'self' || g.phase !== 'lobby' || !(Number.isInteger(t) && t >= 0 && t < g.teams)) return;
      p.team = t;
      broadcastSoon(g);
    });
    socket.on('host:team', ({ playerId, team } = {}) => {
      const g = hostGame();
      const p = g?.players.get(playerId);
      const t = Number(team);
      if (!p || !g.teams || !(Number.isInteger(t) && t >= 0 && t < g.teams)) return;
      p.team = t;
      broadcastSoon(g);
    });
    // Rozlosovat znovu: rovnoměrně a náhodně (třeba když si všichni vybrali stejný tým).
    socket.on('host:shuffleTeams', () => {
      const g = hostGame();
      if (!g?.teams || g.phase !== 'lobby') return;
      shuffle(activePlayers(g)).forEach((p, i) => { p.team = i % g.teams; });
      broadcast(g);
    });

    /* ---------- Lobby: reakce a sněhové koule ---------- */
    const fxAllowed = () => {
      if (!playing || playing.player.kicked || !['lobby', 'end'].includes(playing.game.phase)) return false;
      const p = playing.player;
      if (now() - (p.lastFx || 0) < 700) return false;
      p.lastFx = now();
      return true;
    };
    socket.on('player:react', (emoji) => {
      if (!REACTIONS.includes(emoji) || !fxAllowed()) return;
      io.to(roomHost(playing.game.pin)).emit('lobby:fx', { type: 'react', from: playing.player.id, emoji });
    });
    socket.on('player:snowball', (targetId) => {
      if (!playing || playing.game.phase !== 'lobby') return;
      const { game: g, player: p } = playing;
      const target = g.players.get(targetId);
      if (!target || target === p || target.kicked || !fxAllowed()) return;
      target.lobbyHits = (target.lobbyHits || 0) + 1;
      io.to(roomHost(g.pin)).emit('lobby:fx', { type: 'snow', from: p.id, to: target.id });
      for (const sid of target.sockets) io.to(sid).emit('player:splat', { from: p.nick });
    });

    /* ---------- Dotazy žáků (Q&A) ---------- */
    const qaItem = (g, id) => g?.qa?.items.find((x) => x.id === id) || null;
    socket.on('player:ask', (raw, ack) => {
      if (!playing || playing.player.kicked || !playing.game.qa) return ack?.({ error: 'Dotazy nejsou zapnuté.' });
      const { game: g, player: p } = playing;
      const text = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, QA_MAX_LEN);
      const mine = g.qa.items.filter((x) => x.playerId === p.id);
      if (!text || p.needsNick) return ack?.({ error: 'empty' });
      if (mine.filter((x) => x.status !== 'answered').length >= QA_PER_PLAYER || mine.some((x) => x.text === text)) return ack?.({ error: 'limit' });
      if (now() - (p.lastAsk || 0) < 5000) return ack?.({ error: 'slow' });
      p.lastAsk = now();
      g.qa.items.push({ id: rid(6), playerId: p.id, nick: p.nick, text, at: now(), votes: new Set(), status: g.qa.mode === 'approve' ? 'pending' : 'visible' });
      ack?.({ ok: true });
      broadcastSoon(g);
    });
    socket.on('player:qaVote', (id) => {
      if (!playing || playing.player.kicked) return;
      const { game: g, player: p } = playing;
      const item = qaItem(g, id);
      if (!item || item.playerId === p.id || item.status !== 'visible') return;
      const v = `p:${p.id}`;
      item.votes.has(v) ? item.votes.delete(v) : item.votes.add(v);
      broadcastSoon(g);
    });
    socket.on('host:qa', ({ id, status } = {}) => {
      const g = hostGame();
      const item = qaItem(g, id);
      if (!item || !['visible', 'hidden', 'answered'].includes(status)) return;
      item.status = status;
      if (status !== 'visible' && g.qa.spotlight === id) g.qa.spotlight = null;
      broadcastSoon(g);
    });
    socket.on('host:qaMode', (mode) => {
      const g = hostGame();
      if (!g?.qa || !['visible', 'approve'].includes(mode)) return;
      if (mode === 'visible') for (const x of g.qa.items) if (x.status === 'pending') x.status = 'visible';
      g.qa.mode = mode;
      broadcastSoon(g);
    });
    // Zvýraznění dotazu na projektoru (velký pruh nahoře), null = zrušit.
    socket.on('host:qaSpotlight', (id) => {
      const g = hostGame();
      if (!g?.qa) return;
      const item = id ? qaItem(g, id) : null;
      if (item && item.status === 'pending') item.status = 'visible';
      g.qa.spotlight = item ? item.id : null;
      broadcastSoon(g);
    });

    /* ---------- Rybaření a kavárna ---------- */
    for (const [ev, fn] of Object.entries(miniHandlers)) {
      socket.on(ev, (data, ack) => {
        if (ev.startsWith('host:')) {
          const g = hostGame();
          if (g?.mini) fn(g, null, data, ack);
          return;
        }
        if (!playing || playing.player.kicked || !playing.game.mini) return ack?.({ error: 'Nejste ve hře' });
        if (!playing.player.mini) return ack?.({ error: 'Počkejte na začátek hry' });
        fn(playing.game, playing.player, data, ack);
      });
    }

    /* ---------- Berounská koulovaná ---------- */
    for (const [ev, fn] of Object.entries(snowHandlers)) {
      socket.on(ev, (data, ack) => {
        if (ev.startsWith('host:')) {
          const g = hostGame();
          if (g?.snow) fn(g, null, data, ack);
          return;
        }
        if (!playing || playing.player.kicked || !playing.game.snow) return ack?.({ error: 'Nejste ve hře' });
        fn(playing.game, playing.player, data, ack);
      });
    }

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

  /** Řádné vypnutí serveru: uloží všechny hry v přesném stavu. Pak už se nic neukládá (odpojení žáků by stav zkreslilo). */
  return { stop() { games.forEach(touch); saveNow(); stopped = true; } };
}
