// Oznámení pro správce: zpětná vazba žáků z každé hry (jedno oznámení na hru, doplňuje se, jak žáci posílají).
import express from 'express';
import { db, now } from './db.js';
import { requireAdmin } from './auth.js';

db.exec(`CREATE TABLE IF NOT EXISTS admin_notices (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL DEFAULT 'feedback',
  game_id    INTEGER UNIQUE REFERENCES games(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  read_at    INTEGER
);`);

/** Žák poslal zpětnou vazbu → oznámení hry se vytvoří nebo posune nahoru a znovu označí jako nepřečtené. */
export function noteFeedback(gameId) {
  if (gameId == null) return;
  const t = now();
  db.prepare(`INSERT INTO admin_notices (kind, game_id, created_at, updated_at) VALUES ('feedback', ?, ?, ?)
    ON CONFLICT (game_id) DO UPDATE SET updated_at = excluded.updated_at, read_at = NULL`).run(gameId, t, t);
}

const unread = () => db.prepare('SELECT count(*) n FROM admin_notices WHERE read_at IS NULL').get().n;

export const noticesRouter = express.Router();

noticesRouter.get('/admin/notices', requireAdmin, (req, res) => {
  const rows = db.prepare(`SELECT n.id, n.game_id, n.updated_at, n.read_at, g.quiz_id, g.quiz_title, g.mode, g.started_at, u.name teacher
    FROM admin_notices n JOIN games g ON g.id = n.game_id LEFT JOIN users u ON u.id = g.host_id
    ORDER BY n.updated_at DESC LIMIT 60`).all();
  const fb = db.prepare('SELECT id, rating, text, status FROM feedback WHERE game_id = ? ORDER BY id');
  res.json({
    unread: unread(),
    items: rows.map((r) => {
      const list = fb.all(r.game_id);
      return {
        id: r.id, gameId: r.game_id, quizId: r.quiz_id, quizTitle: r.quiz_title, mode: r.mode, teacher: r.teacher || '?',
        startedAt: r.started_at, at: r.updated_at, read: r.read_at != null,
        count: list.length,
        avg: list.length ? list.reduce((a, x) => a + x.rating, 0) / list.length : null,
        dist: [1, 2, 3, 4, 5].map((k) => list.filter((x) => x.rating === k).length),
        messages: list.filter((x) => x.text).map((x) => ({ id: x.id, rating: x.rating, text: x.text, status: x.status })),
      };
    }),
  });
});

noticesRouter.get('/admin/notices/unread', requireAdmin, (req, res) => res.json({ unread: unread() }));

// Označit přečtené: konkrétní oznámení (ids), jinak všechna.
noticesRouter.post('/admin/notices/read', requireAdmin, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : null;
  if (ids?.length) {
    const st = db.prepare('UPDATE admin_notices SET read_at = ? WHERE id = ? AND read_at IS NULL');
    for (const id of ids) st.run(now(), id);
  } else db.prepare('UPDATE admin_notices SET read_at = ? WHERE read_at IS NULL').run(now());
  res.json({ ok: true, unread: unread() });
});
