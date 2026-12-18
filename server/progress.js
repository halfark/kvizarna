// Pokrok žáků přihlášených školním účtem: výsledky každé hry, evidence chyb k procvičení a přehled pro učitele.
// Ukládá se jen u hráčů s účtem (player.userId) – anonymní přezdívky zůstávají anonymní.
import express from 'express';
import { db, now } from './db.js';
import { requireUser, requireTeacher } from './auth.js';
import { publicQuestion, SCORED } from './questions.js';
import { evaluate, sanitizeAnswer } from './grading.js';
import { MATH_TYPES, isMath, mathSolutionText, mathAnswerText } from '../public/js/mathq.js';
import { MORE_SCORED, isMore, moreSolutionText, moreAnswerText } from '../public/js/moreq.js';

db.exec(`
-- Výsledek žáka v jedné hře (jen hráči přihlášení účtem).
CREATE TABLE IF NOT EXISTS student_games (
  game_id    INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  host_id    INTEGER,
  quiz_id    INTEGER,
  title      TEXT NOT NULL,
  mode       TEXT NOT NULL,
  score      INTEGER NOT NULL DEFAULT 0,
  rank       INTEGER,
  players    INTEGER NOT NULL DEFAULT 0,
  correct    INTEGER NOT NULL DEFAULT 0,
  wrong      INTEGER NOT NULL DEFAULT 0,
  missed     INTEGER NOT NULL DEFAULT 0,
  at         INTEGER NOT NULL,
  PRIMARY KEY (game_id, user_id)
);
CREATE INDEX IF NOT EXISTS student_games_user ON student_games(user_id, at);

-- Evidence chyb: otázka (i se správnou odpovědí), co žák odpověděl a zda už ji umí (fixed_at).
-- Stejná otázka stejného kvízu je u žáka jen jednou; nová chyba ji znovu otevře a zvýší počet.
CREATE TABLE IF NOT EXISTS mistakes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quiz_id     INTEGER,
  quiz_title  TEXT NOT NULL,
  question_id TEXT NOT NULL,
  question    TEXT NOT NULL,
  answer      TEXT,
  game_id     INTEGER,
  host_id     INTEGER,
  times       INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL,
  last_at     INTEGER NOT NULL,
  fixed_at    INTEGER,
  UNIQUE (user_id, quiz_id, question_id)
);
`);

const cleanTitle = (t) => String(t || '').replace(/^❄️ /, '');

/** Čitelná podoba odpovědi žáka. */
export function answerText(q, ans) {
  if (ans == null) return '';
  if (isMath(q.type)) return mathAnswerText(q, ans);
  if (isMore(q.type)) return moreAnswerText(q, ans);
  switch (q.type) {
    case 'choice': case 'truefalse': case 'reveal':
      if (!q.options?.length) return String(ans);
      return (Array.isArray(ans) ? ans : [ans]).map((i) => q.options[Number(i)]?.text).filter(Boolean).join(', ');
    case 'text': return String(ans);
    case 'order': return (Array.isArray(ans) ? ans : []).map((i) => q.items[Number(i)]).filter(Boolean).join(' → ');
    case 'match': return (Array.isArray(ans) ? ans : []).map((r, i) => (r >= 0 ? `${pairSide(q.pairs[i]?.left)} – ${pairSide(q.pairs[r]?.right)}` : null)).filter(Boolean).join(', ');
    case 'pin': return 'špendlík mimo správné místo';
    default: return '';
  }
}

const pairSide = (s) => s?.text || (s?.img ? '🖼️' : '');

/** Čitelná správná odpověď. */
export function solutionText(q) {
  if (isMath(q.type)) return mathSolutionText(q);
  if (isMore(q.type)) return moreSolutionText(q);
  switch (q.type) {
    case 'choice': case 'truefalse': case 'reveal':
      if (q.options?.length) return q.options.filter((o) => o.correct).map((o) => o.text).join(', ');
      return q.accepted?.[0] || '';
    case 'text': return q.accepted?.join(' / ') || '';
    case 'order': return q.items.join(' → ');
    case 'match': return q.pairs.map((p) => `${pairSide(p.left)} – ${pairSide(p.right)}`).join(', ');
    case 'pin': return 'správné místo je vyznačené na obrázku';
    default: return '';
  }
}

/** Typy, které jde procvičit přímo na stránce pokroku (ostatní žák jen zopakuje a označí „Už to umím“). */
const PRACTICE = new Set(['choice', 'truefalse', 'reveal', 'text', 'order', ...MATH_TYPES, ...MORE_SCORED]);

/**
 * Po skončení hry: uloží výsledky přihlášených žáků a jejich chyby, správné odpovědi uzavřou dřívější chyby.
 * questions = otázky, které hra používala (kvíz nebo balík koulované).
 */
export function recordGame(game, ranks, questions) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const rankOf = new Map(ranks.map((r) => [r.id, r.rank]));
  const reached = game.snow ? null : game.quiz.questions.slice(0, game.index + 1).filter((q) => SCORED.has(q.type) && q.points !== 'none').length;
  const at = now();
  const insGame = db.prepare(`INSERT OR REPLACE INTO student_games (game_id, user_id, host_id, quiz_id, title, mode, score, rank, players, correct, wrong, missed, at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const upMistake = db.prepare(`INSERT INTO mistakes (user_id, quiz_id, quiz_title, question_id, question, answer, game_id, host_id, created_at, last_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, quiz_id, question_id) DO UPDATE SET question = excluded.question, answer = excluded.answer, quiz_title = excluded.quiz_title,
      game_id = excluded.game_id, host_id = excluded.host_id, times = times + 1, last_at = excluded.last_at, fixed_at = NULL`);
  const fix = db.prepare('UPDATE mistakes SET fixed_at = ? WHERE user_id = ? AND quiz_id IS ? AND question_id = ? AND fixed_at IS NULL');
  const title = cleanTitle(game.quiz.title);
  db.exec('BEGIN');
  try {
    for (const p of game.players.values()) {
      if (!p.userId || p.kicked || !rankOf.has(p.id)) continue;
      let correct = 0, wrong = 0;
      for (const [qid, a] of Object.entries(p.answers)) {
        const q = byId.get(qid);
        if (!q || a.correct == null || !SCORED.has(q.type)) continue;
        if (a.correct) {
          correct++;
          fix.run(at, p.userId, game.quizId ?? null, qid);
        } else {
          wrong++;
          upMistake.run(p.userId, game.quizId ?? null, title, qid, JSON.stringify(q), JSON.stringify(a.answer ?? null), game.dbId, game.hostId, at, at);
        }
      }
      const missed = reached == null ? 0 : Math.max(0, reached - correct - wrong);
      insGame.run(game.dbId, p.userId, game.hostId, game.quizId ?? null, title, game.mode, p.score, game.scored ? rankOf.get(p.id) : null,
        ranks.length, correct, wrong, missed, at);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    console.error('Pokrok žáků:', e.message);
  }
}

/** Přehled pokroku žáka; hostId = jen hry daného učitele (pohled učitele), null = vše (žák sám, správce). */
function progressOf(userId, hostId = null) {
  const scope = hostId == null ? '' : ' AND host_id = ?';
  const args = hostId == null ? [userId] : [userId, hostId];
  const games = db.prepare(`SELECT game_id id, quiz_id quizId, title, mode, score, rank, players, correct, wrong, missed, at
    FROM student_games WHERE user_id = ?${scope} ORDER BY at DESC LIMIT 300`).all(...args);
  const rows = db.prepare(`SELECT * FROM mistakes WHERE user_id = ?${scope} ORDER BY fixed_at IS NOT NULL, last_at DESC LIMIT 500`).all(...args);
  const mistakes = rows.map((r) => {
    let q;
    try { q = JSON.parse(r.question); } catch { return null; }
    let ans = null;
    try { ans = JSON.parse(r.answer); } catch {}
    const pub = publicQuestion(q);
    if (q.type === 'pin') pub.pin = q.pin;           // u špendlíku ukážeme správné místo na obrázku
    if (q.type === 'match') pub.pairs = q.pairs;
    return {
      id: r.id, quizId: r.quiz_id, quizTitle: r.quiz_title, question: pub, type: q.type,
      answer: answerText(q, ans), solution: solutionText(q), times: r.times, lastAt: r.last_at, fixedAt: r.fixed_at,
      practice: PRACTICE.has(q.type),
    };
  }).filter(Boolean);
  const answered = games.reduce((n, g) => n + g.correct + g.wrong, 0);
  const correct = games.reduce((n, g) => n + g.correct, 0);
  return {
    totals: {
      games: games.length, points: games.reduce((n, g) => n + g.score, 0), answered, correct,
      correctRate: answered ? correct / answered : null,
      wins: games.filter((g) => g.rank === 1 && g.players > 1).length,
      open: mistakes.filter((m) => !m.fixedAt).length, fixed: mistakes.filter((m) => m.fixedAt).length,
    },
    games, mistakes,
  };
}

export const progressRouter = express.Router();
progressRouter.use(express.json({ limit: '50kb' }));

// Žák (kdokoli přihlášený): vlastní pokrok.
progressRouter.get('/progress', requireUser, (req, res) => {
  res.json({ user: { name: req.user.name, role: req.user.role }, own: true, ...progressOf(req.user.id) });
});

function ownMistake(req, res) {
  const r = db.prepare('SELECT * FROM mistakes WHERE id = ? AND user_id = ?').get(Number(req.params.id), req.user.id);
  if (!r) res.status(404).json({ error: 'Chyba nenalezena' });
  return r;
}

// Procvičení chyby: odpověď se vyhodnotí stejně jako ve hře; správně = otázka přejde mezi zvládnuté.
progressRouter.post('/progress/mistakes/:id/try', requireUser, (req, res) => {
  const r = ownMistake(req, res);
  if (!r) return;
  const q = JSON.parse(r.question);
  if (!PRACTICE.has(q.type)) return res.status(400).json({ error: 'Tuto otázku nejde procvičit tady' });
  const ans = sanitizeAnswer(q, req.body?.answer);
  const ok = ans != null && Boolean(evaluate(q, ans)?.correct);
  if (ok) db.prepare('UPDATE mistakes SET fixed_at = ? WHERE id = ?').run(now(), r.id);
  res.json({ correct: ok, solution: solutionText(q), fixedAt: ok ? now() : r.fixed_at });
});

// „Už to umím“ (spojování, špendlík) nebo vrácení mezi chyby k procvičení.
progressRouter.post('/progress/mistakes/:id/known', requireUser, (req, res) => {
  const r = ownMistake(req, res);
  if (!r) return;
  const known = req.body?.known !== false;
  db.prepare('UPDATE mistakes SET fixed_at = ? WHERE id = ?').run(known ? now() : null, r.id);
  res.json({ ok: true, fixedAt: known ? now() : null });
});

// Učitel: žáci s účtem, kteří hráli jeho hry (správce: všichni), s úspěšností a počtem otevřených chyb.
progressRouter.get('/students', requireTeacher, (req, res) => {
  const all = req.user.role === 'admin' && req.query.scope === 'school';
  const scope = all ? '' : 'WHERE s.host_id = ?';
  const args = all ? [] : [req.user.id];
  const list = db.prepare(`SELECT u.id, u.name, u.email, count(*) games, sum(s.score) points, sum(s.correct) correct, sum(s.wrong) wrong, max(s.at) last,
      (SELECT count(*) FROM mistakes m WHERE m.user_id = u.id AND m.fixed_at IS NULL ${all ? '' : 'AND m.host_id = ?'}) open
    FROM student_games s JOIN users u ON u.id = s.user_id ${scope} GROUP BY u.id ORDER BY u.name COLLATE NOCASE`).all(...(all ? [] : [req.user.id, ...args]));
  res.json(list.map((x) => ({ ...x, correctRate: x.correct + x.wrong ? x.correct / (x.correct + x.wrong) : null })));
});

progressRouter.get('/students/:id/progress', requireTeacher, (req, res) => {
  const u = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'Žák nenalezen' });
  const all = req.user.role === 'admin';
  const data = progressOf(u.id, all ? null : req.user.id);
  if (!all && !data.games.length) return res.status(404).json({ error: 'Žák nehrál žádnou vaši hru' });
  res.json({ user: { name: u.name, email: u.email }, own: false, ...data });
});
