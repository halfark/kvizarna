// Test: učitel vidí počet právě připojených uživatelů (žáci ve hrách, učitelé, běžící hry).
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const login = async (name, role) => (await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `name=${name}&role=${role}&return=/` })).headers.get('set-cookie').split(';')[0];
const cookie = await login('Online', 'teacher');
const online = () => fetch(L + '/api/online', { headers: { cookie } }).then((x) => x.json());
const student = await login('OnlineZak', 'student');
ok((await fetch(L + '/api/online', { headers: { cookie: student } })).status === 403, 'žák počet nevidí');

const before = await online();
ok(before.teachers >= 1 && before.total >= 1, `učitel se počítá sám (celkem ${before.total})`);
const { id: quizId } = await fetch(L + '/api/quizzes', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Test online',
  questions: [{ type: 'choice', text: '2 + 2?', options: [{ text: '3' }, { text: '4', correct: true }] }] }) }).then((x) => x.json());
const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
const { pin } = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz', noTimer: true }, x));
const kids = [];
for (const nick of ['Ola', 'Petr']) {
  const k = io(L, { transports: ['websocket'], forceNew: true });
  await new Promise((x) => k.on('connect', x));
  await new Promise((x) => k.emit('player:join', { pin, nick, token: `Token_onl_${nick}_abcdefghij` }, x));
  kids.push(k);
}
await w(200);
const mid = await online();
ok(mid.players === before.players + 2, `2 žáci ve hře navíc (${before.players} → ${mid.players})`);
ok(mid.games === before.games + 1, `1 běžící hra navíc (${before.games} → ${mid.games})`);
ok(mid.total === before.total + 2, `celkem o 2 víc (${before.total} → ${mid.total})`);
kids[0].close(); await w(300);
ok((await online()).players === before.players + 1, 'odpojený žák se už nepočítá');
host.emit('host:end'); await w(300);
// Statistika využití: jen správce.
ok((await fetch(L + '/api/admin/usage', { headers: { cookie } })).status === 403, 'učitel statistiku využití nevidí');
const admin = await login('OnlineSpravce', 'admin');
const u = await fetch(L + '/api/admin/usage', { headers: { cookie: admin } }).then((x) => x.json());
ok(u.teachers.today >= 2 && u.students.today >= 1, `aktivní dnes: ${u.teachers.today} učitelů, ${u.students.today} žáků`);
ok(u.weeks.length === 12 && u.weeks[11].players >= 2 && u.weekday.length === 7, 'týdenní přehled obsahuje dnešní hru');
host.close(); kids.forEach((k) => k.close());
await fetch(L + `/api/quizzes/${quizId}`, { method: 'DELETE', headers: { cookie } });
setTimeout(() => process.exit(), 100);
