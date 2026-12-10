// Test: zpětná vazba žáků se zapíše správci do oznámení (jedno oznámení na hru, nepřečtené, označení přečtení).
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
async function login(name, role) {
  const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `name=${encodeURIComponent(name)}&role=${role}&return=/` });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  return { cookie, j: (p, o = {}) => fetch(L + '/api' + p, { method: o.body ? 'POST' : 'GET', ...o, body: o.body ? JSON.stringify(o.body) : undefined, headers: { cookie, 'content-type': 'application/json' } }) };
}
const teacher = await login('Oznameni Ucitel', 'teacher');
const admin = await login('Oznameni Spravce', 'admin');
ok((await teacher.j('/admin/notices')).status === 403, 'učitel oznámení správce nevidí (403)');
await admin.j('/admin/notices/read', { body: {} });
const title = `Test oznámení ${Date.now().toString(36)}`;
const { id: quizId } = await (await teacher.j('/quizzes', { body: { title, questions: [{ type: 'choice', text: '1 + 1?', options: [{ text: '2', correct: true }, { text: '3' }] }] } })).json();

const host = io(L, { extraHeaders: { cookie: teacher.cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const { pin } = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz', noTimer: true }, x));
const kids = [];
for (const nick of ['Ema', 'Filip']) {
  const k = io(L, { transports: ['websocket'], forceNew: true });
  await new Promise((x) => k.on('connect', x));
  await new Promise((x) => k.emit('player:join', { pin, nick, token: `Token_ozn_${nick}_abcdefghij` }, x));
  kids.push(k);
}
await w(200);
for (let k = 0; k < 6 && host.st?.phase !== 'question'; k++) { host.emit('host:next'); await w(250); }
host.emit('host:end'); await w(400);
const r1 = await new Promise((x) => kids[0].emit('player:feedback', { rating: 2, text: 'Otázka 1 byla moc lehká, chci těžší.' }, x));
const r2 = await new Promise((x) => kids[1].emit('player:feedback', { rating: 5 }, x));
ok(r1?.ok && r2?.ok, 'žáci odeslali zpětnou vazbu');
await w(200);
const n = await (await admin.j('/admin/notices')).json();
const mine = n.items.filter((x) => x.quizTitle === title);
ok(mine.length === 1, `jedno oznámení na hru (je ${mine.length})`);
const it = mine[0];
ok(it && !it.read && n.unread >= 1, 'oznámení je nepřečtené');
ok(it && it.count === 2 && it.avg === 3.5, `souhrn 2 hodnocení, průměr 3,5 (je ${it?.count}, ${it?.avg})`);
ok(it && it.messages.length === 1 && it.messages[0].text.includes('těžší') && it.messages[0].status === 'pending', 'vzkaz je v oznámení a čeká na schválení');
ok(it && it.teacher === 'Oznameni Ucitel', 'oznámení uvádí učitele');
const rd = await (await admin.j('/admin/notices/read', { body: { ids: [it.id] } })).json();
const n2 = await (await admin.j('/admin/notices')).json();
ok(n2.items.find((x) => x.id === it.id)?.read && rd.unread === n2.unread, 'po přečtení je oznámení přečtené');
const ap = await admin.j(`/feedback/${it.messages[0].id}`, { method: 'PUT', body: { status: 'approved' } });
ok(ap.status === 200, 'správce může vzkaz schválit z oznámení');
host.close(); kids.forEach((k) => k.close());
await teacher.j(`/quizzes/${quizId}`, { method: 'DELETE' });
setTimeout(() => process.exit(), 100);
