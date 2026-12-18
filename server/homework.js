// Domácí úkol: kvíz, který žáci projdou sami vlastním tempem přes odkaz (bez projektoru) do zadaného termínu.
// Každý úkol je zároveň záznam v tabulce games (mode 'homework') – výsledky, CSV, rozbor a anonymizace tak fungují stejně jako u her.
import crypto from 'node:crypto';
import express from 'express';
import QRCode from 'qrcode';
import { db, now, parseTags } from './db.js';
import { config } from './config.js';
import { getUser, requireTeacher } from './auth.js';
import { publicQuestion, SCORED } from './questions.js';
import { evaluate, sanitizeAnswer } from './grading.js';
import { isMath, mathSolutionText } from '../public/js/mathq.js';
import { MORE_SCORED, isMore, moreSolutionText, moreAnswerText } from '../public/js/moreq.js';

db.exec(`CREATE TABLE IF NOT EXISTS homework (
  code          TEXT PRIMARY KEY,
  game_id       INTEGER NOT NULL UNIQUE REFERENCES games(id) ON DELETE CASCADE,
  quiz_id       INTEGER REFERENCES quizzes(id) ON DELETE SET NULL,
  questions     TEXT NOT NULL,
  lang          TEXT NOT NULL DEFAULT 'cs',
  due_at        INTEGER NOT NULL,
  require_login INTEGER NOT NULL DEFAULT 0,
  closed_at     INTEGER,
  created_at    INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS homework_attempts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id     INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  token       TEXT NOT NULL,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  nick        TEXT NOT NULL,
  answers     TEXT NOT NULL DEFAULT '{}',
  score       INTEGER NOT NULL DEFAULT 0,
  started_at  INTEGER NOT NULL,
  finished_at INTEGER,
  UNIQUE (game_id, token)
);
CREATE INDEX IF NOT EXISTS homework_attempts_user ON homework_attempts(game_id, user_id);`);

// Do úkolu jdou bodované otázky a snímky (výklad); ankety, myšlenkové mapy a otevřené otázky potřebují třídu, ty se vynechají.
const HW_TYPES = new Set([...SCORED, 'slide']);
const BASE = 1000;
const pointsOf = (q, fraction) => (q.points === 'none' ? 0 : Math.round((q.points === 'double' ? 2 : 1) * BASE * fraction));
const newCode = () => crypto.randomBytes(6).toString('base64url').replace(/[-_]/g, 'x').slice(0, 8);
export const homeworkUrl = (code) => `${config.publicUrl}/ukol/${code}`;

const load = (code) => db.prepare(`SELECT h.*, g.quiz_title title, g.host_id FROM homework h JOIN games g ON g.id = h.game_id WHERE h.code = ?`).get(String(code));
const isOpen = (h) => !h.closed_at && h.due_at > now();

/** Správná odpověď čitelně (zpětná vazba žákovi po odeslání). */
function solution(q) {
  if (isMath(q.type)) return mathSolutionText(q);
  if (isMore(q.type)) return moreSolutionText(q);
  switch (q.type) {
    case 'choice': case 'truefalse': return q.options.filter((o) => o.correct).map((o) => o.text).join(', ');
    case 'reveal': return q.options.length ? q.options.filter((o) => o.correct).map((o) => o.text).join(', ') : q.accepted[0] || '';
    case 'text': return q.accepted[0] || '';
    case 'order': return q.items.join(' → ');
    case 'match': return q.pairs.map((p) => `${p.left.text || '🖼️'} – ${p.right.text || '🖼️'}`).join(', ');
    case 'pin': return '';
    default: return '';
  }
}

/** Přepočítá výsledky úkolu (games.results) ze všech dokončených pokusů – stejný tvar jako u živé hry. */
function rebuildResults(h) {
  const qs = JSON.parse(h.questions);
  const rows = db.prepare(`SELECT a.*, u.name, u.email FROM homework_attempts a LEFT JOIN users u ON u.id = a.user_id
    WHERE a.game_id = ? AND a.finished_at IS NOT NULL ORDER BY a.score DESC, a.finished_at`).all(h.game_id);
  let rank = 0, prev = null;
  const players = rows.map((r, i) => {
    if (r.score !== prev) { rank = i + 1; prev = r.score; }
    return { nick: r.nick, name: r.name || null, email: r.email || null, score: r.score, rank, answers: JSON.parse(r.answers), team: null, finishedAt: r.finished_at };
  });
  const old = JSON.parse(db.prepare('SELECT results FROM games WHERE id = ?').get(h.game_id)?.results || '{}');
  if (old.anonymized) return; // úkol z minulého školního roku: zůstávají jen počty, nepřepisovat
  const results = {
    ...old,
    questions: qs.map((q) => ({ id: q.id, type: q.type, text: q.text, options: q.options?.map((o) => o.text), items: q.items, pairs: q.pairs })),
    open: {}, qa: [], teams: null, players,
    quizIds: h.quiz_id ? [h.quiz_id] : [],
    homework: { code: h.code, due: h.due_at, requireLogin: Boolean(h.require_login), closed: h.closed_at || null, started: db.prepare('SELECT count(*) n FROM homework_attempts WHERE game_id = ?').get(h.game_id).n },
  };
  db.prepare('UPDATE games SET results = ? WHERE id = ?').run(JSON.stringify(results), h.game_id);
}

/** Přihlášený žák: výsledek do „Můj pokrok“ a chyby k procvičení (stejně jako po živé hře). */
function recordProgress(h, attempt) {
  if (!attempt.user_id) return;
  const qs = JSON.parse(h.questions).filter((q) => SCORED.has(q.type) && q.points !== 'none');
  const answers = JSON.parse(attempt.answers);
  const at = now();
  let correct = 0, wrong = 0;
  const title = h.title;
  for (const q of qs) {
    const a = answers[q.id];
    if (!a) continue;
    if (a.correct) {
      correct++;
      db.prepare('UPDATE mistakes SET fixed_at = ? WHERE user_id = ? AND quiz_id IS ? AND question_id = ? AND fixed_at IS NULL').run(at, attempt.user_id, h.quiz_id, q.id);
    } else {
      wrong++;
      db.prepare(`INSERT INTO mistakes (user_id, quiz_id, quiz_title, question_id, question, answer, game_id, host_id, created_at, last_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (user_id, quiz_id, question_id) DO UPDATE SET question = excluded.question, answer = excluded.answer, quiz_title = excluded.quiz_title,
          game_id = excluded.game_id, host_id = excluded.host_id, times = times + 1, last_at = excluded.last_at, fixed_at = NULL`)
        .run(attempt.user_id, h.quiz_id, title, q.id, JSON.stringify(q), JSON.stringify(a.answer ?? null), h.game_id, h.host_id, at, at);
    }
  }
  const players = db.prepare('SELECT count(*) n FROM homework_attempts WHERE game_id = ? AND finished_at IS NOT NULL').get(h.game_id).n;
  db.prepare(`INSERT OR REPLACE INTO student_games (game_id, user_id, host_id, quiz_id, title, mode, score, rank, players, correct, wrong, missed, at)
    VALUES (?, ?, ?, ?, ?, 'homework', ?, NULL, ?, ?, ?, ?, ?)`)
    .run(h.game_id, attempt.user_id, h.host_id, h.quiz_id, title, attempt.score, players, correct, wrong, Math.max(0, qs.length - correct - wrong), at);
}

export const homeworkRouter = express.Router();

// ---------- Učitel ----------
homeworkRouter.post('/homework', requireTeacher, (req, res) => {
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(Number(req.body?.quizId));
  if (!quiz || (quiz.owner_id !== req.user.id && !quiz.shared && req.user.role !== 'admin')) return res.status(404).json({ error: 'Kvíz nenalezen' });
  const qs = JSON.parse(quiz.questions).filter((q) => HW_TYPES.has(q.type));
  if (!qs.some((q) => SCORED.has(q.type))) return res.status(400).json({ error: 'Kvíz nemá žádnou otázku, kterou jde zadat jako úkol (ankety a myšlenkové mapy potřebují třídu).' });
  const due = Number(req.body?.due);
  if (!Number.isFinite(due) || due < now() + 10 * 60_000 || due > now() + 120 * 86400_000) return res.status(400).json({ error: 'Termín musí být nejdřív za 10 minut a nejpozději za 4 měsíce.' });
  const lang = quiz.lang === 'en' || (quiz.lang === 'auto' && /angli/i.test(quiz.subject || '')) ? 'en' : 'cs';
  const t = now();
  const code = newCode();
  db.exec('BEGIN');
  try {
    const g = db.prepare("INSERT INTO games (quiz_id, host_id, quiz_title, mode, started_at, ended_at, results) VALUES (?, ?, ?, 'homework', ?, ?, '{}')")
      .run(quiz.id, req.user.id, quiz.title, t, t);
    db.prepare('INSERT INTO homework (code, game_id, quiz_id, questions, lang, due_at, require_login, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(code, Number(g.lastInsertRowid), quiz.id, JSON.stringify(qs), lang, due, req.body?.requireLogin ? 1 : 0, t);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  rebuildResults(load(code));
  res.json({ code, url: homeworkUrl(code), gameId: load(code).game_id });
});

const ownHomework = (req) => {
  const h = db.prepare('SELECT h.*, g.host_id FROM homework h JOIN games g ON g.id = h.game_id WHERE h.game_id = ?').get(Number(req.params.gameId));
  return h && (h.host_id === req.user.id || req.user.role === 'admin') ? h : null;
};
homeworkRouter.get('/homework/:gameId', requireTeacher, (req, res) => {
  const h = ownHomework(req);
  if (!h) return res.status(404).json({ error: 'Úkol nenalezen' });
  const st = db.prepare('SELECT count(*) started, count(finished_at) finished FROM homework_attempts WHERE game_id = ?').get(h.game_id);
  res.json({ code: h.code, url: homeworkUrl(h.code), due: h.due_at, closed: h.closed_at, open: isOpen(h), requireLogin: Boolean(h.require_login), ...st,
    unfinished: db.prepare('SELECT nick, started_at startedAt FROM homework_attempts WHERE game_id = ? AND finished_at IS NULL ORDER BY nick').all(h.game_id) });
});
homeworkRouter.get('/homework/:gameId/qr.svg', requireTeacher, async (req, res) => {
  const h = ownHomework(req);
  if (!h) return res.status(404).end();
  res.type('image/svg+xml').send(await QRCode.toString(homeworkUrl(h.code), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
});
homeworkRouter.put('/homework/:gameId', requireTeacher, (req, res) => {
  const h = ownHomework(req);
  if (!h) return res.status(404).json({ error: 'Úkol nenalezen' });
  if (JSON.parse(db.prepare('SELECT results FROM games WHERE id = ?').get(h.game_id)?.results || '{}').anonymized) return res.status(409).json({ error: 'Úkol z minulého školního roku už nejde znovu otevřít.' });
  if (req.body?.close) db.prepare('UPDATE homework SET closed_at = ? WHERE code = ?').run(now(), h.code);
  if (req.body?.due) {
    const due = Number(req.body.due);
    if (!Number.isFinite(due) || due < now() || due > now() + 120 * 86400_000) return res.status(400).json({ error: 'Neplatný termín.' });
    db.prepare('UPDATE homework SET due_at = ?, closed_at = NULL WHERE code = ?').run(due, h.code);
  }
  rebuildResults(load(h.code));
  res.json({ ok: true });
});

// ---------- Žák ----------
const tokenOk = (t) => typeof t === 'string' && /^[\w-]{16,64}$/.test(t);
function attemptFor(h, req, token) {
  const user = getUser(req.session);
  if (user) {
    const mine = db.prepare('SELECT * FROM homework_attempts WHERE game_id = ? AND user_id = ?').get(h.game_id, user.id);
    if (mine) return mine;
  }
  return tokenOk(token) ? db.prepare('SELECT * FROM homework_attempts WHERE game_id = ? AND token = ?').get(h.game_id, token) : null;
}
const summary = (h, a) => {
  const qs = JSON.parse(h.questions).filter((q) => SCORED.has(q.type) && q.points !== 'none');
  const ans = JSON.parse(a.answers);
  const correct = qs.filter((q) => ans[q.id]?.correct).length;
  return { score: a.score, correct, total: qs.length, pct: qs.length ? Math.round((correct / qs.length) * 100) : 0, finished: Boolean(a.finished_at) };
};

homeworkRouter.get('/hw/:code', (req, res) => {
  const h = load(req.params.code);
  if (!h) return res.status(404).json({ error: 'Úkol neexistuje.', code: 'hw_missing' });
  const user = getUser(req.session);
  const a = attemptFor(h, req, req.query.t);
  const quiz = h.quiz_id ? db.prepare('SELECT look, tags FROM quizzes WHERE id = ?').get(h.quiz_id) : null;
  res.json({ title: h.title, due: h.due_at, open: isOpen(h), lang: h.lang, requireLogin: Boolean(h.require_login),
    user: user ? { name: user.name } : null, count: JSON.parse(h.questions).length, look: quiz?.look ? JSON.parse(quiz.look) : null,
    attempt: a ? { nick: a.nick, ...summary(h, a) } : null, tags: parseTags(quiz?.tags) });
});

homeworkRouter.post('/hw/:code/start', (req, res) => {
  const h = load(req.params.code);
  if (!h) return res.status(404).json({ error: 'Úkol neexistuje.', code: 'hw_missing' });
  const user = getUser(req.session);
  if (h.require_login && !user) return res.status(401).json({ error: 'login', code: 'hw_login' });
  const token = String(req.body?.token || '');
  if (!tokenOk(token)) return res.status(400).json({ error: 'Chybí klíč zařízení.' });
  let a = attemptFor(h, req, token);
  if (!a) {
    if (!isOpen(h)) return res.status(403).json({ error: 'Termín úkolu už vypršel.', code: 'hw_closed' });
    const nick = user ? user.name : String(req.body?.nick || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    if (!nick) return res.status(400).json({ error: 'Napiš své jméno.', code: 'nick_required' });
    db.prepare('INSERT OR IGNORE INTO homework_attempts (game_id, token, user_id, nick, started_at) VALUES (?, ?, ?, ?, ?)').run(h.game_id, token, user?.id ?? null, nick, now());
    a = attemptFor(h, req, token);
    rebuildResults(h);
  }
  const answers = JSON.parse(a.answers);
  res.json({
    nick: a.nick, token: a.token, ...summary(h, a),
    questions: JSON.parse(h.questions).map((q) => ({ ...publicQuestion(q), ...(q.type === 'slide' ? { body: q.body } : {}), credit: q.media?.credit })),
    done: Object.fromEntries(Object.entries(answers).map(([qid, x]) => [qid, { correct: x.correct, points: x.points }])),
  });
});

homeworkRouter.post('/hw/:code/answer', (req, res) => {
  const h = load(req.params.code);
  if (!h) return res.status(404).json({ error: 'Úkol neexistuje.' });
  const a = attemptFor(h, req, req.body?.token);
  if (!a) return res.status(400).json({ error: 'Nejdřív úkol začni.' });
  if (a.finished_at) return res.status(409).json({ error: 'Úkol už je odevzdaný.', code: 'hw_done' });
  if (!isOpen(h)) return res.status(403).json({ error: 'Termín úkolu už vypršel.', code: 'hw_closed' });
  const q = JSON.parse(h.questions).find((x) => x.id === String(req.body?.qid));
  if (!q || !SCORED.has(q.type)) return res.status(400).json({ error: 'Neznámá otázka.' });
  const answers = JSON.parse(a.answers);
  if (answers[q.id]) return res.status(409).json({ error: 'Na tuto otázku už jsi odpověděl/a.' });
  const answer = sanitizeAnswer(q, req.body?.answer);
  const ev = evaluate(q, answer) || { correct: false, fraction: 0 };
  const points = pointsOf(q, ev.fraction);
  answers[q.id] = { answer, correct: ev.correct, points, at: now() - a.started_at };
  const score = Object.values(answers).reduce((s, x) => s + (x.points || 0), 0);
  db.prepare('UPDATE homework_attempts SET answers = ?, score = ? WHERE id = ?').run(JSON.stringify(answers), score, a.id);
  res.json({ correct: ev.correct, fraction: ev.fraction, points, score, solution: ev.correct ? '' : solution(q),
    pin: q.type === 'pin' ? q.pin : undefined, order: q.type === 'order' ? q.items : undefined });
});

homeworkRouter.post('/hw/:code/finish', (req, res) => {
  const h = load(req.params.code);
  if (!h) return res.status(404).json({ error: 'Úkol neexistuje.' });
  const a = attemptFor(h, req, req.body?.token);
  if (!a) return res.status(400).json({ error: 'Nejdřív úkol začni.' });
  if (!a.finished_at) {
    db.prepare('UPDATE homework_attempts SET finished_at = ? WHERE id = ?').run(now(), a.id);
    const fresh = db.prepare('SELECT * FROM homework_attempts WHERE id = ?').get(a.id);
    rebuildResults(h);
    try { recordProgress(h, fresh); } catch (e) { console.error('Úkol – pokrok žáka:', e.message); }
    return res.json(summary(h, fresh));
  }
  res.json(summary(h, a));
});
