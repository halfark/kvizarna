// Test: omezení hádání PINu a zálohy databáze pro správce.
import { io } from 'socket.io-client';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const login = async (name, role) => (await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `name=${name}&role=${role}&return=/` })).headers.get('set-cookie').split(';')[0];
const join = (s, pin) => new Promise((x) => s.emit('player:join', { pin, nick: 'Hadac', token: 'Token_ochrana_abcdefghijkl' }, x));

// --- PIN ---
const cookie = await login('Ochrana', 'teacher');
const { id: quizId } = await fetch(L + '/api/quizzes', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Test ochrana',
  questions: [{ type: 'choice', text: '2 + 2?', options: [{ text: '3' }, { text: '4', correct: true }] }] }) }).then((x) => x.json());
const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
const { pin } = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz', noTimer: true }, x));
const wrong = pin === '100000' ? '100001' : '100000';
const guesser = io(L, { transports: ['websocket'], forceNew: true });
await new Promise((x) => guesser.on('connect', x));
const codes = [];
for (let i = 0; i < 10; i++) codes.push((await join(guesser, wrong)).code);
ok(codes.every((c) => c === 'not_found'), '10 špatných PINů: „hra neexistuje“');
ok((await join(guesser, wrong)).code === 'too_many', '11. pokus ze stejného spojení je zablokovaný');
ok((await join(guesser, pin)).code === 'too_many', 'zablokované spojení neprojde ani se správným PINem');
const kid = io(L, { transports: ['websocket'], forceNew: true });
await new Promise((x) => kid.on('connect', x));
ok((await new Promise((x) => kid.emit('player:join', { pin, nick: 'Ola', token: 'Token_ochrana_ola_abcdefgh' }, x))).ok, 'spolužák z nového spojení se připojí normálně');
host.emit('host:end');
guesser.close(); kid.close(); host.close();
await fetch(L + `/api/quizzes/${quizId}`, { method: 'DELETE', headers: { cookie } });

// --- Zálohy ---
ok((await fetch(L + '/api/admin/backups', { headers: { cookie } })).status === 403, 'učitel zálohy nevidí');
const admin = await login('OchranaSpravce', 'admin');
const made = await fetch(L + '/api/admin/backups', { method: 'POST', headers: { cookie: admin } }).then((x) => x.json());
ok(/^kvizarna-\d{4}-\d{2}-\d{2}-\d{6}\.db$/.test(made.name || '') && made.size > 0, `ruční záloha vytvořena (${made.name})`);
const { backups } = await fetch(L + '/api/admin/backups', { headers: { cookie: admin } }).then((x) => x.json());
ok(backups.some((b) => b.name === made.name), 'záloha je v seznamu');
ok((await fetch(L + '/api/admin/backups/..%2Fkvizarna.db', { headers: { cookie: admin } })).status === 404, 'jiný soubor než záloha stáhnout nejde');
const r = await fetch(L + `/api/admin/backups/${made.name}`, { headers: { cookie: admin } });
const buf = Buffer.from(await r.arrayBuffer());
ok(r.status === 200 && buf.subarray(0, 15).toString() === 'SQLite format 3', 'stažená záloha je databáze SQLite');
const file = path.join(os.tmpdir(), `zaloha-test-${Date.now()}.db`);
fs.writeFileSync(file, buf);
const copy = new DatabaseSync(file, { readOnly: true });
ok(copy.prepare('SELECT COUNT(*) n FROM sessions').get().n === 0, 'záloha neobsahuje přihlášení');
ok(copy.prepare('SELECT COUNT(*) n FROM users').get().n > 0, 'záloha obsahuje uživatele');
copy.close(); fs.rmSync(file);
setTimeout(() => process.exit(), 100);
