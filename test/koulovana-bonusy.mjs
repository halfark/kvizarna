// Test bonusů koulované (běžící server na localhost:3000 s DEV_LOGIN): série odpovědí → speciální koule
// (velká = 2 životy, trojitý hod = 3 koule, ledová = zpomalení), úhyb s prodlevou, chybná odpověď sérii nuluje.
import { io } from 'socket.io-client';
import { aimPitch, getArena, collide, POWERS } from '../public/js/snow-map.js';
const L = 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Bonusy&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());

const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test bonusů',
  questions: [1, 2, 3, 4].map((i) => ({ type: 'truefalse', text: `Pravda ${i}`, answer: true })) }) });
const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const res = await new Promise((x) => host.emit('host:create', { quizId, mode: 'snow', ffa: true, minutes: 3, arena: 'zaveje' }, x));
const join = async (nick) => {
  const p = io(L, { transports: ['websocket'] });
  p.on('game:state', (s) => (p.st = s));
  p.on('snow:w', (x) => (p.world = x));
  await new Promise((x) => p.emit('player:join', { pin: res.pin, nick }, x));
  return p;
};
const a = await join('Střelec'), b = await join('Cíl');
await w(300);
host.emit('host:next'); await w(800);
const call = (p, ev, data) => new Promise((x) => p.emit(ev, data, x));
const answer = async (p, idx) => { const q = (await call(p, 'snow:question')).question; return call(p, 'snow:answer', { id: q.id, answer: idx }); };

// Série: 2 správně, 1 špatně (nuluje), pak 3 správně = speciální koule
await answer(a, 0); await answer(a, 0);
const wrong = await answer(a, 1);
ok(wrong.streak === 0 && !wrong.power, 'chybná odpověď sérii vynuluje');
await w(3100);
let last;
for (let k = 0; k < 3; k++) last = await answer(a, 0);
ok(last.streak === 3 && POWERS[last.gained] && last.power === last.gained, `3 správně za sebou → speciální koule ${last.gained} ${POWERS[last.gained]}`);
const kind = last.gained;

// Úhyb: povolený, pak prodleva
const d1 = await call(b, 'snow:dash');
const d2 = await call(b, 'snow:dash');
ok(d1.ok && !d2.ok, 'úhyb funguje a má prodlevu');

// B dojde k A, A hodí speciální kouli
const pos = (p) => a.world.p.find((x) => x[0] === p.st.snow.n);
const map = getArena({ id: 'zaveje' });
let B = pos(b);
for (let k = 0; k < 160; k++) {
  const A = pos(a), dx = A[1] - B[1], dz = A[2] - B[2], d = Math.hypot(dx, dz);
  if (d < 2.5) break;
  let nx = B[1] + (dx / d) * 0.6, nz = B[2] + (dz / d) * 0.6;
  const [cx, cz] = collide(map, nx, nz);
  if (Math.hypot(cx - nx, cz - nz) > 0.05) { nx = B[1] - (dz / d) * 0.6; nz = B[2] + (dx / d) * 0.6; }
  b.emit('snow:move', { x: nx, z: nz, r: 0 });
  await w(110);
  B = pos(b) || B;
}
await w(2300);
const balls = [];
a.on('snow:b', (x) => { if (x.by === a.st.snow.n) balls.push(x); });
let hurt = null;
b.on('snow:hurt', (x) => { hurt ||= x; });
const P = pos(a), Q = pos(b);
const thrown = await call(a, 'snow:throw', { r: Math.atan2(Q[1] - P[1], Q[2] - P[2]), p: aimPitch(Math.hypot(Q[1] - P[1], Q[2] - P[2])), power: true });
await w(1200);
ok(thrown.ok && !thrown.power, 'speciální koule se hodem spotřebuje');
if (kind === 'triple') ok(balls.length === 3, `trojitý hod: ${balls.length} koule`);
else ok(balls.length === 1 && balls[0].kind === kind, `koule druhu ${balls[0]?.kind}`);
if (hurt) {
  if (kind === 'big') ok(hurt.hp === 1, `velká koule vzala 2 životy (zbývá ${hurt.hp})`);
  if (kind === 'ice') ok(hurt.slow > 0 && (pos(b)[5] & 4), 'ledová koule zpomalila (příznak ve světě)');
  if (kind === 'triple') ok(true, 'trojitý hod zasáhl');
} else console.log(`– koule ${kind} nezasáhla (překážka v cestě), účinek zásahu nekontroluji`);
// Hod speciální koulí, kterou hráč nemá, je obyčejný hod
const plain = await call(a, 'snow:throw', { r: 0, p: 0, power: true });
await w(300);
ok(plain.ok && balls.at(-1).kind == null, 'bez speciální koule je hod obyčejný');
host.emit('host:end'); await w(400);
await j(`/api/quizzes/${quizId}`, { method: 'DELETE' });
host.close(); a.close(); b.close();
process.exit();
