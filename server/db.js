import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import session from 'express-session';
import { config } from './config.js';
import { cleanLook } from '../public/js/pastel.js';

fs.mkdirSync(config.dataDir, { recursive: true });
export const db = new DatabaseSync(path.join(config.dataDir, 'kvizarna.db'));

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA synchronous = NORMAL;   -- s WAL bezpečné, zápis nečeká na disk po každé odpovědi

CREATE TABLE IF NOT EXISTS users (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ms_oid     TEXT UNIQUE,
  email      TEXT,
  name       TEXT,
  role       TEXT NOT NULL DEFAULT 'student',   -- student | teacher | admin
  created_at INTEGER NOT NULL,
  last_login INTEGER
);

CREATE TABLE IF NOT EXISTS quizzes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  questions   TEXT NOT NULL DEFAULT '[]',
  shared      INTEGER NOT NULL DEFAULT 0,          -- 1 = vidí ostatní učitelé (mohou kopírovat)
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS games (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  quiz_id    INTEGER REFERENCES quizzes(id) ON DELETE SET NULL,
  host_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quiz_title TEXT NOT NULL,
  mode       TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at   INTEGER,
  results    TEXT
);

-- Zpětná vazba žáků na konci hry (hodnocení 1–5 a nepovinný vzkaz učiteli).
CREATE TABLE IF NOT EXISTS feedback (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id    INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  quiz_id    INTEGER REFERENCES quizzes(id) ON DELETE SET NULL,
  nick       TEXT NOT NULL,
  rating     INTEGER NOT NULL,
  text       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS games_host ON games(host_id, started_at);
CREATE INDEX IF NOT EXISTS games_quiz ON games(quiz_id);
CREATE INDEX IF NOT EXISTS quizzes_owner ON quizzes(owner_id);
CREATE INDEX IF NOT EXISTS feedback_quiz ON feedback(quiz_id);
CREATE INDEX IF NOT EXISTS feedback_game ON feedback(game_id);

-- Poděkování kolegovi za sdílený kvíz (od každého učitele nejvýš jedno, s nepovinným vzkazem).
-- seen = autor už poděkování viděl.
CREATE TABLE IF NOT EXISTS thanks (
  quiz_id    INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  seen       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (quiz_id, user_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  sid     TEXT PRIMARY KEY,
  data    TEXT NOT NULL,
  expires INTEGER NOT NULL
);
`);

/** Úložiště relací v SQLite, aby restart serveru neodhlásil učitele. */
export class SqliteStore extends session.Store {
  constructor() {
    super();
    this.getStmt = db.prepare('SELECT data, expires FROM sessions WHERE sid = ?');
    this.setStmt = db.prepare('INSERT OR REPLACE INTO sessions (sid, data, expires) VALUES (?, ?, ?)');
    this.touchStmt = db.prepare('UPDATE sessions SET expires = ? WHERE sid = ?');
    this.delStmt = db.prepare('DELETE FROM sessions WHERE sid = ?');
    setInterval(() => db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now()), 3600_000).unref();
  }
  expiry(sess) {
    return sess?.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 86400_000;
  }
  get(sid, cb) {
    try {
      const row = this.getStmt.get(sid);
      if (!row || row.expires < Date.now()) return cb(null, null);
      cb(null, JSON.parse(row.data));
    } catch (e) { cb(e); }
  }
  set(sid, sess, cb) {
    try { this.setStmt.run(sid, JSON.stringify(sess), this.expiry(sess)); cb?.(null); } catch (e) { cb?.(e); }
  }
  destroy(sid, cb) {
    try { this.delStmt.run(sid); cb?.(null); } catch (e) { cb?.(e); }
  }
  // Prodloužení platnosti se volá při každém požadavku – zapisuje se nejvýš jednou za hodinu.
  touch(sid, sess, cb) {
    try {
      const expires = this.expiry(sess);
      const row = this.getStmt.get(sid);
      if (row && row.expires < expires - 3600_000) this.touchStmt.run(expires, sid);
      cb?.(null);
    } catch (e) { cb?.(e); }
  }
}

// Migrace: předmět a ročník kvízu (doplněno později).
const quizCols = db.prepare('PRAGMA table_info(quizzes)').all().map((c) => c.name);
if (!quizCols.includes('subject')) db.exec("ALTER TABLE quizzes ADD COLUMN subject TEXT NOT NULL DEFAULT ''");
if (!quizCols.includes('grade')) db.exec('ALTER TABLE quizzes ADD COLUMN grade INTEGER');
// Jazyk ovládání pro žáky: 'auto' (podle předmětu), 'cs', 'en'.
// Rozmezí ročníků: grade = od, grade_to = do (u jednoho ročníku stejné).
if (!quizCols.includes('grade_to')) {
  db.exec('ALTER TABLE quizzes ADD COLUMN grade_to INTEGER');
  db.exec('UPDATE quizzes SET grade_to = grade');
}
if (!quizCols.includes('lang')) db.exec("ALTER TABLE quizzes ADD COLUMN lang TEXT NOT NULL DEFAULT 'auto'");
// Pastelový vzhled kvízu jako JSON { hue, pattern }; NULL = odvodí se z čísla kvízu.
if (!quizCols.includes('look')) db.exec('ALTER TABLE quizzes ADD COLUMN look TEXT');
// Klíčová slova kvízu (JSON pole textů) – štítky pro hledání a třídění vedle předmětu a ročníku.
if (!quizCols.includes('tags')) db.exec("ALTER TABLE quizzes ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'");

// Zpětná vazba je anonymní, vzkazy proto učitel schvaluje: 'pending' | 'approved' | 'rejected'.
// Dřívější záznamy už učitel viděl – berou se jako schválené; přezdívky se u nich nikde nezobrazují.
// Kdy učitel viděl (nebo odmítl) průvodce – při prvním přihlášení se mu nabídne.
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userCols.includes('guide_seen')) db.exec('ALTER TABLE users ADD COLUMN guide_seen INTEGER');
// Kdy se učiteli nabídl ukázkový kvíz se všemi typy otázek (nabízí se jednou, pak je v nabídce ＋ Vytvořit).
if (!userCols.includes('demo_offered')) db.exec('ALTER TABLE users ADD COLUMN demo_offered INTEGER');
// Sebehodnocení žáka na konci kvízu (pod 90 %): co může zlepšit, čemu nerozumí, otázka učiteli. Není anonymní – učitel má komu pomoct.
db.exec(`CREATE TABLE IF NOT EXISTS reflections (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id    INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  quiz_id    INTEGER REFERENCES quizzes(id) ON DELETE SET NULL,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  nick       TEXT NOT NULL,
  pct        INTEGER,
  improve    TEXT NOT NULL DEFAULT '',
  unclear    TEXT NOT NULL DEFAULT '',
  question   TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS reflections_game ON reflections(game_id);`);
// Kdy učitel sebehodnocení viděl (upozornění na nová v horní liště).
if (!db.prepare('PRAGMA table_info(reflections)').all().some((c) => c.name === 'read_at')) db.exec('ALTER TABLE reflections ADD COLUMN read_at INTEGER');
const feedbackCols = db.prepare('PRAGMA table_info(feedback)').all().map((c) => c.name);
if (!feedbackCols.includes('status')) {
  db.exec("ALTER TABLE feedback ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'");
  db.exec("UPDATE feedback SET status = 'approved'");
}

export const now = () => Date.now();
/** Klíčová slova: pole nebo text oddělený čárkami; bez #, max. 12 slov po 30 znacích, bez duplicit (velikost písmen nerozhoduje). */
export function cleanTags(v) {
  const list = Array.isArray(v) ? v : String(v ?? '').split(/[,;\n]/);
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const t = String(raw ?? '').replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 30);
    const key = t.toLocaleLowerCase('cs');
    if (!t || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= 12) break;
  }
  return out;
}
export const tagsJson = (v) => JSON.stringify(cleanTags(v));
export const parseTags = (s) => { try { return cleanTags(JSON.parse(s || '[]')); } catch { return []; } };

export const lookJson = (v) => { const l = cleanLook(v); return l ? JSON.stringify(l) : null; };

/** Předmět: oříznutý text; ročníky: celá čísla 1–13 (od–do), jinak null (neurčeno). */
export function cleanMeta({ subject, grade, gradeTo } = {}) {
  const ok = (v) => { const g = parseInt(v, 10); return Number.isInteger(g) && g >= 1 && g <= 13 ? g : null; };
  let from = ok(grade);
  let to = ok(gradeTo);
  if (from == null) { from = to; to = null; }
  if (to == null || from == null) to = from;
  if (from > to) [from, to] = [to, from];
  return { subject: String(subject ?? '').replace(/\s+/g, ' ').trim().slice(0, 60), grade: from, gradeTo: to };
}

/** questions = již normalizovaný seznam otázek nebo jeho JSON. */
// Nové kvízy jsou ve výchozím stavu sdílené s ostatními učiteli (učitel to může v editoru vypnout).
export const cleanLang = (l) => (['cs', 'en'].includes(l) ? l : 'auto');

/** Skutečný jazyk ovládání: 'auto' = angličtina pro předmět Anglický jazyk, jinak čeština. */
export function effectiveLang(row) {
  if (row.lang === 'cs' || row.lang === 'en') return row.lang;
  return /anglick|english/i.test(row.subject || '') ? 'en' : 'cs';
}

export function insertQuiz({ ownerId, title, description = '', questions, shared = true, subject, grade, gradeTo, lang, look, tags }) {
  const m = cleanMeta({ subject, grade, gradeTo });
  const qs = typeof questions === 'string' ? questions : JSON.stringify(questions);
  const r = db.prepare(`INSERT INTO quizzes (owner_id, title, description, questions, shared, subject, grade, grade_to, lang, look, tags, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(ownerId, String(title || 'Nový kvíz').slice(0, 200), String(description || '').slice(0, 1000), qs, shared ? 1 : 0, m.subject, m.grade, m.gradeTo, cleanLang(lang), lookJson(look), tagsJson(tags), now(), now());
  return Number(r.lastInsertRowid);
}
