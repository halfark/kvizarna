// Kolik lidí právě používá aplikaci: žáci připojení do běžících her + přihlášení uživatelé aktivní v posledních minutách.
import { db } from './db.js';

const ACTIVE_MS = 5 * 60_000;
const seen = new Map(); // userId -> { at, role, day }

// Statistika využití pro správce: ve kterých dnech byl přihlášený uživatel aktivní (anonymizuje se se začátkem školního roku)
// a kolik lidí bylo nejvíc online najednou v každém dni (jen počet).
db.exec(`CREATE TABLE IF NOT EXISTS user_days (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     TEXT NOT NULL,
  role    TEXT NOT NULL,
  PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS user_days_day ON user_days(day);
CREATE TABLE IF NOT EXISTS usage_daily (
  day      TEXT PRIMARY KEY,
  peak     INTEGER NOT NULL DEFAULT 0,
  peak_at  INTEGER,
  players  INTEGER NOT NULL DEFAULT 0,
  teachers INTEGER NOT NULL DEFAULT 0,
  students INTEGER NOT NULL DEFAULT 0
);`);
const addDay = db.prepare('INSERT OR IGNORE INTO user_days (user_id, day, role) VALUES (?, ?, ?)');

/** Místní datum YYYY-MM-DD. */
export const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Zaznamená aktivitu přihlášeného uživatele (požadavek na API nebo připojení k hře). */
export function markSeen(session) {
  const id = session?.userId;
  if (!id) return;
  const t = Date.now();
  const day = dayKey(t);
  let s = seen.get(id);
  if (!s || t - s.roleAt >= ACTIVE_MS) {
    const role = db.prepare('SELECT role FROM users WHERE id = ?').get(id)?.role;
    if (!role) return;
    s = { ...s, role, roleAt: t };
    seen.set(id, s);
  }
  s.at = t;
  if (s.day !== day) { s.day = day; addDay.run(id, day, s.role === 'student' ? 'student' : 'teacher'); }
}

/** Každou minutu zapíše denní špičku současně připojených. */
export function startUsageSampler(games) {
  const up = db.prepare(`INSERT INTO usage_daily (day, peak, peak_at, players, teachers, students) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(day) DO UPDATE SET peak_at = CASE WHEN excluded.peak > peak THEN excluded.peak_at ELSE peak_at END, peak = max(peak, excluded.peak),
      players = max(players, excluded.players), teachers = max(teachers, excluded.teachers), students = max(students, excluded.students)`);
  const run = () => {
    try {
      const c = onlineCounts(games());
      if (c.total) up.run(dayKey(), c.total, Date.now(), c.players, c.teachers, c.students);
    } catch (e) { console.error('Statistika využití:', e); }
  };
  setInterval(run, 60_000).unref();
}

/** Souhrn pro učitele: celkem unikátních lidí, žáci ve hrách, učitelé, běžící hry. */
export function onlineCounts(games) {
  const t = Date.now();
  const people = new Set();
  let players = 0, running = 0;
  for (const g of games) {
    if (g.phase !== 'end') running++;
    for (const p of g.players.values()) {
      if (!p.sockets?.size) continue;
      players++;
      people.add(p.userId ? `u${p.userId}` : `p${g.pin}:${p.id}`);
    }
  }
  let teachers = 0, students = 0;
  for (const [id, s] of seen) {
    if (t - s.at > ACTIVE_MS) { seen.delete(id); continue; }
    if (s.role === 'student') { if (!people.has(`u${id}`)) students++; } else teachers++;
    people.add(`u${id}`);
  }
  return { total: people.size, players, students, teachers, games: running };
}
