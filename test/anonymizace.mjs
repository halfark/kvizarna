// Anonymizace na začátku školního roku (bez serveru, dočasná databáze).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kviz-anon-'));
process.env.DATA_DIR = dir;
const { db } = await import('../server/db.js');
await import('../server/progress.js');
const { anonymizeOldYears, schoolYearStart, schoolYearLabel } = await import('../server/anonymize.js');

let bad = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) bad++; };

const now = new Date(2026, 11, 12).getTime();            // 12. 12. 2026 → školní rok 2026/27
const last = new Date(2026, 4, 20).getTime();            // 20. 5. 2026 → minulý rok 2025/26
ok(schoolYearStart(now) === new Date(2026, 8, 1).getTime(), 'začátek školního roku je 1. září');
ok(schoolYearStart(new Date(2026, 7, 31).getTime()) === new Date(2025, 8, 1).getTime(), '31. srpna patří ještě do minulého roku');
ok(schoolYearLabel(last) === '2025/26', 'označení roku 2025/26');

const teacher = db.prepare("INSERT INTO users (email, name, role, created_at) VALUES ('u@s.cz', 'Učitel', 'teacher', 0)").run().lastInsertRowid;
const pupil = db.prepare("INSERT INTO users (email, name, role, created_at) VALUES ('zak@s.cz', 'Jan Novák', 'student', 0)").run().lastInsertRowid;
const results = {
  questions: [{ id: 'a', type: 'choice', text: '1+1', options: ['2', '3'] }, { id: 'b', type: 'text', text: 'Hlavní město?' }, { id: 'c', type: 'wordcloud', text: 'Slovo' }],
  open: { c: [{ nick: 'Honza', text: 'Pepa je super', votes: 2 }] },
  players: [
    { nick: 'Honza', name: 'Jan Novák', email: 'zak@s.cz', score: 1800, rank: 1, answers: { a: { answer: 0, correct: true, points: 900 }, b: { answer: 'Praha', correct: true, points: 900 }, c: { answer: ['Pepa'], correct: null } } },
    { nick: 'Eva', name: null, email: null, score: 0, rank: 2, answers: { a: { answer: 1, correct: false, points: 0 } } },
  ],
  teams: [], qa: [{ nick: 'Eva', text: 'Proč?', votes: 1 }], quizIds: [1],
};
const game = (at) => db.prepare("INSERT INTO games (host_id, quiz_title, mode, started_at, ended_at, results) VALUES (?, 'Test', 'classic', ?, ?, ?)")
  .run(teacher, at, at + 60000, JSON.stringify(results)).lastInsertRowid;
const oldId = game(last), newId = game(now - 86400000);
for (const g of [oldId, newId]) {
  db.prepare("INSERT INTO reflections (game_id, user_id, nick, pct, improve, unclear, question, created_at) VALUES (?, ?, 'Honza', 50, 'víc číst', '', '', 0)").run(g, pupil);
  db.prepare("INSERT INTO feedback (game_id, nick, rating, text, created_at) VALUES (?, 'Honza', 5, 'Bavilo mě to', 0)").run(g);
}
db.prepare("INSERT INTO student_games (game_id, user_id, title, mode, at) VALUES (?, ?, 'Test', 'classic', ?)").run(oldId, pupil, last);
db.prepare("INSERT INTO student_games (game_id, user_id, title, mode, at) VALUES (?, ?, 'Test', 'classic', ?)").run(newId, pupil, now - 86400000);
db.prepare("INSERT INTO mistakes (user_id, quiz_title, question_id, question, created_at, last_at) VALUES (?, 'Test', 'x', 'Q', ?, ?)").run(pupil, last, last);
db.prepare("INSERT INTO mistakes (user_id, quiz_title, question_id, question, created_at, last_at) VALUES (?, 'Test', 'y', 'Q', ?, ?)").run(pupil, now, now);

ok(anonymizeOldYears(now) === 1, 'anonymizována jen hra z minulého roku');
ok(anonymizeOldYears(now) === 0, 'podruhé už nic (jednou stačí)');
const oldR = db.prepare('SELECT results FROM games WHERE id = ?').get(oldId).results;
const r = JSON.parse(oldR);
ok(!/Honza|Eva|Novák|zak@s\.cz|Praha|Pepa|Proč/.test(oldR), 've výsledcích nezůstalo žádné jméno ani napsaný text');
ok(r.anonymized === '2025/26' && r.players.length === 2 && r.players[0].score === 1800, 'zůstal počet hráčů a body');
ok(r.players[0].answers.a.correct === true && r.players[0].answers.a.answer === 0 && r.players[1].answers.a.correct === false, 'zůstaly počty správných odpovědí');
ok(r.counts.qa === 1 && r.counts.reflections === 1 && r.open.c === 1, 'dotazy, sebehodnocení a příspěvky jako počty');
ok(db.prepare('SELECT count(*) n FROM reflections WHERE game_id = ?').get(oldId).n === 0, 'sebehodnocení z minulého roku smazáno');
ok(db.prepare("SELECT nick FROM feedback WHERE game_id = ?").get(oldId).nick === '' && db.prepare("SELECT rating FROM feedback WHERE game_id = ?").get(oldId).rating === 5, 'hodnocení zůstalo bez přezdívky');
ok(db.prepare('SELECT count(*) n FROM student_games').get().n === 1 && db.prepare('SELECT count(*) n FROM mistakes').get().n === 1, 'pokrok a chyby z minulého roku smazány, letošní zůstaly');
const cur = db.prepare('SELECT results FROM games WHERE id = ?').get(newId).results;
ok(cur.includes('Honza') && db.prepare('SELECT count(*) n FROM reflections WHERE game_id = ?').get(newId).n === 1, 'letošní hra beze změny');

db.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(bad ? `\n${bad} chyb` : '\nVše v pořádku');
process.exit(bad ? 1 : 0);
