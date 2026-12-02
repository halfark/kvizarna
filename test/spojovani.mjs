// Test spojování (běžící server na localhost:3000 s DEV_LOGIN): formát, zamíchání, body za část dvojic, statistiky, CSV.
import { io } from 'socket.io-client';
const L = 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Spojovac&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());

const pairs = [
  { left: { text: 'dog' }, right: { text: 'pes' } },
  { left: { text: 'owl', img: '/img/kvizy/clenove/owl.svg' }, right: { text: 'sova' } },
  { left: { text: 'sun' }, right: { img: '/img/kvizy/clenove/sun.svg' } },
  { left: { text: '' }, right: { text: 'prázdná levá strana – vypustí se' } },
];
const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test spojování',
  questions: [{ type: 'match', text: 'Spoj slovo s překladem', pairs, time: 60 }] }) });
const saved = (await j(`/api/quizzes/${quizId}`)).questions[0];
ok(saved.type === 'match' && saved.pairs.length === 3, `uloženo ${saved.pairs?.length} dvojic (prázdná vypuštěna)`);
ok(saved.pairs[1].left.img === '/img/kvizy/clenove/owl.svg' && saved.pairs[2].right.img && !saved.pairs[2].right.text, 'obrázky na obou stranách zachovány');

const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const res = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz' }, x));
const join = async (nick) => {
  const p = io(L, { transports: ['websocket'] });
  p.on('game:state', (s) => (p.st = s));
  await new Promise((x) => p.emit('player:join', { pin: res.pin, nick }, x));
  return p;
};
const a = await join('Vše správně'), b = await join('Jedna dobře');
await w(300);
host.emit('host:next'); await w(5500);
const q = a.st.question;
ok(q?.type === 'match' && q.left.length === 3 && q.right.length === 3, 'žák dostal levou i pravou stranu');
ok(!('pairs' in q), 'žák nedostal správné dvojice');
ok(q.left.every((x) => Number.isInteger(x.i)) && q.right.every((x, k) => x.i !== q.left[k].i), `obě strany zamíchané, žádná dvojice vedle sebe: vlevo ${q.left.map((x) => x.i).join(',')}, vpravo ${q.right.map((x) => x.i).join(',')}`);
ok(host.st.matchOrder && host.st.matchOrder.right.join() === q.right.map((x) => x.i).join(), 'projektor má stejné pořadí jako telefon');
a.emit('player:answer', [0, 1, 2]);
b.emit('player:answer', [0, 2, 1]);
await w(600);
host.emit('host:next'); await w(800);
const st = host.st.stats;
ok(st.fullyCorrect === 1 && JSON.stringify(st.pairCorrect) === '[2,1,1]', `statistika: zcela správně ${st.fullyCorrect}, po dvojicích ${JSON.stringify(st.pairCorrect)}`);
ok(a.st.score > b.st.score && b.st.score > 0, `body: vše správně ${a.st.score}, jedna dobře ${b.st.score} (třetina)`);
host.emit('host:end'); await w(600);
const games = await j('/api/games');
const g = games.find((x) => x.title === 'Test spojování');
const csv = await fetch(`${L}/api/games/${g.id}/csv`, { headers: { cookie } }).then((x) => x.text());
ok(csv.includes('dog – pes') && csv.includes('sun – sova'), 'CSV ukazuje spojené dvojice textem');
if (!csv.includes('sun – sova')) console.log(csv.slice(0, 900));
await j(`/api/quizzes/${quizId}`, { method: 'DELETE' });
host.close(); a.close(); b.close();
process.exit();
