// Anonymizace na začátku školního roku (prohlášení o ochraně osobních údajů, /gdpr).
// Výsledky her z minulých školních let si učitel ponechá jen jako počty bez jmen:
//  – u hráčů zmizí přezdívka, jméno, e-mail a vlastní texty odpovědí (zůstane body, pořadí, správně/špatně),
//  – nástěnky, dotazy žáků a sebehodnocení se nahradí počty,
//  – u hodnocení kvízu zmizí přezdívka (známka a schválený vzkaz zůstávají, jsou už teď anonymní),
//  – přehled pokroku a evidence chyb jednotlivých žáků z minulých let se smažou.
import { db } from './db.js';
import './online.js'; // tabulka user_days
import './homework.js'; // tabulky úkolů

/** Začátek školního roku (1. září, místní čas), do kterého patří čas t. */
export function schoolYearStart(t = Date.now()) {
  const d = new Date(t);
  const y = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1;
  return new Date(y, 8, 1).getTime();
}

const isoDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Označení školního roku, např. „2025/26“. */
export function schoolYearLabel(t) {
  const y = new Date(schoolYearStart(t)).getFullYear();
  return `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
}

/** Odpověď bez osobního textu: čísla možností, pořadí a souřadnice zůstanou, napsaný text ne. */
function safeAnswer(v) {
  if (typeof v === 'number') return v;
  if (Array.isArray(v) && v.every((x) => typeof x === 'number')) return v;
  if (v && typeof v === 'object' && typeof v.x === 'number' && typeof v.y === 'number') return { x: v.x, y: v.y };
  return undefined;
}

export function anonymizeResults(r, label, reflections = 0) {
  const players = (r.players || []).map((p, i) => ({
    nick: `Žák ${i + 1}`, name: null, email: null, score: p.score ?? 0, rank: p.rank ?? null, team: p.team ?? null,
    snow: p.snow,
    answers: Object.fromEntries(Object.entries(p.answers || {}).map(([qid, a]) => [qid, { answer: safeAnswer(a?.answer), correct: a?.correct ?? null, points: a?.points ?? 0 }])),
  }));
  const open = Object.fromEntries(Object.entries(r.open || {}).map(([qid, posts]) => [qid, Array.isArray(posts) ? posts.length : Number(posts) || 0]));
  return {
    anonymized: label, questions: r.questions || [], teams: r.teams, quizIds: r.quizIds, players, open, qa: [],
    counts: { players: players.length, qa: r.counts?.qa ?? (r.qa || []).length, reflections: (r.counts?.reflections ?? 0) + reflections },
  };
}

/** Anonymizuje vše ze starších školních let. Vrací počet anonymizovaných her. */
export function anonymizeOldYears(t = Date.now()) {
  const start = schoolYearStart(t);
  const games = db.prepare(`SELECT id, started_at, results FROM games WHERE started_at < ? AND results IS NOT NULL
    AND json_extract(results, '$.anonymized') IS NULL`).all(start);
  const upd = db.prepare('UPDATE games SET results = ? WHERE id = ?');
  const countRefl = db.prepare('SELECT count(*) n FROM reflections WHERE game_id = ?');
  db.exec('BEGIN');
  try {
    for (const g of games) {
      let r;
      try { r = JSON.parse(g.results); } catch { r = {}; }
      upd.run(JSON.stringify(anonymizeResults(r, schoolYearLabel(g.started_at), countRefl.get(g.id).n)), g.id);
    }
    const old = 'SELECT id FROM games WHERE started_at < ?';
    db.prepare(`DELETE FROM reflections WHERE game_id IN (${old})`).run(start);
    // Úkoly z minulých let: jména a odpovědi žáků pryč, výsledky (počty) zůstanou v games.results.
    db.prepare(`DELETE FROM homework_attempts WHERE game_id IN (${old})`).run(start);
    db.prepare(`UPDATE homework SET closed_at = coalesce(closed_at, ?) WHERE game_id IN (${old})`).run(start, start);
    db.prepare(`UPDATE feedback SET nick = '' WHERE nick != '' AND game_id IN (${old})`).run(start);
    db.prepare('DELETE FROM student_games WHERE at < ?').run(start);
    db.prepare('DELETE FROM mistakes WHERE last_at < ?').run(start);
    db.prepare("DELETE FROM user_days WHERE day < ?").run(isoDay(start));
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return games.length;
}

/** Spustí anonymizaci hned a pak každých 6 hodin (1. září ji tak server udělá sám, i bez restartu). */
export function scheduleAnonymize() {
  const run = () => {
    try {
      const n = anonymizeOldYears();
      if (n) console.log(`Anonymizace minulého školního roku: ${n} her`);
    } catch (e) { console.error('Anonymizace selhala:', e); }
  };
  run();
  setInterval(run, 6 * 3600_000).unref();
}
