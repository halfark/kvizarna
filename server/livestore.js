// Rozehrané hry přežijí restart serveru: stav se průběžně ukládá do databáze a po startu se z něj hry obnoví.
// Ukládá se po částech (hra, otázky, každý žák zvlášť) a zapisuje se jen to, co se změnilo – kresby jsou velké.
import { db, now } from './db.js';

db.exec(`
CREATE TABLE IF NOT EXISTS live_games (
  pin  TEXT NOT NULL,
  part TEXT NOT NULL,                 -- 'game' | 'quiz' | 'p:<id žáka>'
  data TEXT NOT NULL,
  PRIMARY KEY (pin, part)
);
CREATE TABLE IF NOT EXISTS live_state (id INTEGER PRIMARY KEY CHECK (id = 1), alive_at INTEGER NOT NULL);
`);
const VERSION = 1;                    // při nekompatibilní změně stavu hry zvýšit – staré uložené hry se zahodí
const put = db.prepare('INSERT OR REPLACE INTO live_games (pin, part, data) VALUES (?, ?, ?)');
const delPart = db.prepare('DELETE FROM live_games WHERE pin = ? AND part = ?');
const delGame = db.prepare('DELETE FROM live_games WHERE pin = ?');
const alive = db.prepare('INSERT OR REPLACE INTO live_state (id, alive_at) VALUES (1, ?)');

// Co se neukládá: časovače, spojení a údaje, které si server dopočítá.
const SKIP = new Set(['sockets', 'lastSnap', 'pending', 'balls', 'lastW']);
function replacer(key, v) {
  if (SKIP.has(key) || v?.constructor?.name === 'Timeout') return undefined;
  if (v instanceof Map) return { $map: [...v] };
  if (v instanceof Set) return { $set: [...v] };
  return v;
}
const reviver = (key, v) => (Array.isArray(v?.$map) ? new Map(v.$map) : Array.isArray(v?.$set) ? new Set(v.$set) : v);

function parts(game) {
  const { players, quiz, snow, mini, ...rest } = game;
  const out = new Map();
  // Balík otázek koulované a her jsou otázky kvízu, těla hráčů odkazují na hráče – uloží se jen odkazy.
  const lite = {
    v: VERSION, ...rest, order: [...players.keys()],
    snow: snow && { ...snow, pool: snow.pool.map((q) => q.id), bodies: [...snow.bodies].map(([id, { p, ...b }]) => [id, b]) },
    mini: mini && { ...mini, pool: mini.pool.map((q) => q.id) },
  };
  out.set('game', JSON.stringify(lite, replacer));
  out.set('quiz', JSON.stringify(quiz, replacer));
  for (const p of players.values()) out.set(`p:${p.id}`, JSON.stringify({ ...p, on: p.sockets.size > 0 || undefined }, replacer));
  return out;
}

const written = new Map();            // pin → Map(část → uložený text)

function write(game) {
  const next = parts(game);
  const prev = written.get(game.pin) || new Map();
  for (const [part, data] of next) if (prev.get(part) !== data) put.run(game.pin, part, data);
  for (const part of prev.keys()) if (!next.has(part)) delPart.run(game.pin, part);
  written.set(game.pin, next);
}

/** Uloží změněné hry najednou v jedné transakci a poznamená, že server v tu chvíli běžel. */
export function saveGames(list) {
  db.exec('BEGIN');
  try {
    // Jedna vadná hra nesmí zabránit uložení ostatních.
    for (const g of list) { try { write(g); } catch (e) { console.error(`Hru ${g.pin} se nepodařilo uložit:`, e); } }
    alive.run(now());
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); written.clear(); throw e; }
}

export function forgetGame(pin) { written.delete(pin); delGame.run(pin); }

/** Hry uložené před restartem a čas, kdy server naposledy běžel. Poškozenou nebo starou hru zahodí. */
export function loadGames() {
  const aliveAt = db.prepare('SELECT alive_at FROM live_state WHERE id = 1').get()?.alive_at || 0;
  const byPin = new Map();
  for (const r of db.prepare('SELECT pin, part, data FROM live_games').all()) {
    if (!byPin.has(r.pin)) byPin.set(r.pin, new Map());
    byPin.get(r.pin).set(r.part, r.data);
  }
  const games = [];
  for (const [pin, rows] of byPin) {
    try {
      const { v, order, ...game } = JSON.parse(rows.get('game'), reviver);
      if (v !== VERSION) throw new Error('jiná verze uloženého stavu');
      game.quiz = JSON.parse(rows.get('quiz'), reviver);
      game.players = new Map();
      for (const id of order) {
        const p = JSON.parse(rows.get(`p:${id}`), reviver);
        p.sockets = new Set();
        game.players.set(id, p);
      }
      const pool = (ids) => { const byId = new Map(game.quiz.questions.map((q) => [q.id, q])); return ids.map((id) => byId.get(id)).filter(Boolean); };
      if (game.mini) game.mini.pool = pool(game.mini.pool);
      if (game.snow) {
        game.snow.pool = pool(game.snow.pool);
        game.snow.balls = new Map();
        game.snow.bodies = new Map(game.snow.bodies.map(([id, b]) => [id, { ...b, p: game.players.get(id) }]).filter(([, b]) => b.p));
      }
      games.push(game);
    } catch (e) {
      console.error(`Rozehranou hru ${pin} nejde obnovit:`, e.message);
      forgetGame(pin);
    }
  }
  return { games, aliveAt };
}

/** Posune všechny časy ve stavu hry o dobu výpadku. Odpovědi žáků a otázky se nemění. */
const FIXED = new Set(['quiz', 'qPublic', 'answers', 'created', 'pool', 'dbId']);
export function shiftTimes(o, ms) {
  if (o instanceof Map) { for (const [k, v] of o) typeof v === 'number' ? v > 1.6e12 && o.set(k, v + ms) : v && typeof v === 'object' && shiftTimes(v, ms); return; }
  if (o instanceof Set) return;
  for (const [k, v] of Object.entries(o)) {
    if (FIXED.has(k)) continue;
    if (typeof v === 'number') { if (v > 1.6e12) o[k] = v + ms; }
    // Těla v koulované odkazují zpátky na hráče – ten se posouvá sám.
    else if (v && typeof v === 'object' && k !== 'p') shiftTimes(v, ms);
  }
}
