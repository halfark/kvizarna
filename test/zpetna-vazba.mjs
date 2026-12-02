// Test zpětné vazby (běžící server na localhost:3000 s DEV_LOGIN): anonymní vzkazy, schvalování, počty na kartě kvízu.
import { io } from 'socket.io-client';
const L = 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => console.log(c ? '✔' : '✘', m);
const login = async (name, role) => {
  const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `name=${name}&role=${role}&return=/` });
  return r.headers.get('set-cookie').split(';')[0];
};
const owner = await login('Autor', 'teacher');
const colleague = await login('Kolega', 'teacher');
const j = (cookie, p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());

const { id: quizId } = await j(owner, '/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test zpětné vazby', shared: true,
  questions: [{ type: 'truefalse', text: 'Země je kulatá.', answer: true }] }) });
const host = io(L, { extraHeaders: { cookie: owner }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const res = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz' }, x));
const players = [];
for (const nick of ['Ema', 'Jakub', 'Tereza']) {
  const p = io(L, { transports: ['websocket'] });
  p.on('game:state', (s) => (p.st = s));
  await new Promise((x) => p.emit('player:join', { pin: res.pin, nick }, x));
  players.push(p);
}
await w(300);
host.emit('host:end'); await w(600);
const send = (p, rating, text) => new Promise((x) => p.emit('player:feedback', { rating, text }, x));
ok((await send(players[0], 5, 'Super kvíz!')).ok, 'vzkaz odeslán');
ok((await send(players[1], 2, 'Nuda, ty jsi blbej')).ok, 'nevhodný vzkaz odeslán');
ok((await send(players[2], 4, '')).ok, 'jen smajlík odeslán');
await w(400);
ok(host.st.feedback.count === 3 && host.st.feedback.messages === 2 && !('comments' in host.st.feedback), `projektor: jen souhrn ${JSON.stringify(host.st.feedback)}`);

let card = (await j(owner, '/api/quizzes')).mine.find((q) => q.id === quizId);
ok(card.runs === 1 && card.pending === 2 && card.ratingCount === 3 && card.messages === 0, `karta autora: spuštěno ${card.runs}×, ke schválení ${card.pending}, hodnocení ${card.ratingCount}, schválené vzkazy ${card.messages}`);
const fb = await j(owner, `/api/quizzes/${quizId}/feedback`);
ok(fb.canModerate && fb.items.length === 3 && fb.items.every((x) => !('nick' in x)), 'autor vidí 3 položky, bez přezdívek');
ok(fb.items[0].status === 'pending', `čekající jsou první: ${fb.items.map((x) => x.status).join(', ')}`);
let peer = await j(colleague, `/api/quizzes/${quizId}/feedback`);
ok(!peer.canModerate && peer.items.length === 0, 'kolega zatím nevidí nic');

const good = fb.items.find((x) => x.text === 'Super kvíz!'), bad = fb.items.find((x) => x.text.startsWith('Nuda'));
ok((await j(colleague, `/api/feedback/${good.id}`, { method: 'PUT', body: JSON.stringify({ status: 'approved' }) })).error, 'kolega schvalovat nesmí');
await j(owner, `/api/feedback/${good.id}`, { method: 'PUT', body: JSON.stringify({ status: 'approved' }) });
await j(owner, `/api/feedback/${bad.id}`, { method: 'PUT', body: JSON.stringify({ status: 'rejected' }) });
peer = await j(colleague, `/api/quizzes/${quizId}/feedback`);
ok(peer.items.length === 1 && peer.items[0].text === 'Super kvíz!', 'kolega vidí jen schválený vzkaz');
card = (await j(owner, '/api/quizzes')).mine.find((q) => q.id === quizId);
ok(card.pending === 0 && card.ratingCount === 2 && card.messages === 1 && Math.abs(card.rating - 4.5) < 0.01, `po schválení: hodnocení ${card.rating} (${card.ratingCount}), vzkazů ${card.messages}`);

const games = await j(owner, '/api/games');
const g = games.find((x) => x.title === 'Test zpětné vazby');
const gf = await j(owner, `/api/games/${g.id}/feedback`);
ok(gf.items.length === 2, `zpětná vazba ke hře bez zamítnuté: ${gf.items.length}`);
const csv = await fetch(`${L}/api/games/${g.id}/csv`, { headers: { cookie: owner } }).then((r) => r.text());
ok(!csv.includes('Super kvíz') && !csv.includes('Hodnocení'), 'CSV výsledků neobsahuje zpětnou vazbu');

await j(owner, `/api/quizzes/${quizId}`, { method: 'DELETE' });
host.close(); players.forEach((p) => p.close());
process.exit(0);
