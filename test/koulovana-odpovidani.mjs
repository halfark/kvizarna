// Test koulované: ochrana hráče, který odpovídá na otázku (📖), a úspora zpráv, když se nikdo nehýbe.
import { io } from 'socket.io-client';
import { aimPitch, getArena, collide } from '../public/js/snow-map.js';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Odpovidac&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());

const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test odpovídání',
  questions: [{ type: 'truefalse', text: 'Sníh je bílý.', answer: true }] }) });
const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const res = await new Promise((x) => host.emit('host:create', { quizId, mode: 'snow', ffa: true, teams: 2, minutes: 2, arena: 'dvur' }, x));
const players = [];
for (const nick of ['Adam', 'Bara']) {
  const p = io(L, { transports: ['websocket'] });
  p.on('game:state', (s) => (p.st = s));
  p.on('snow:w', (x) => { p.world = x; p.wCount = (p.wCount || 0) + 1; });
  await new Promise((x) => p.emit('player:join', { pin: res.pin, nick }, x));
  players.push(p);
}
host.emit('host:next'); await w(800);
const [a, b] = players;
const pos = (p) => a.world.p.find((x) => x[0] === p.st.snow.n);

// Úspora: když nikdo nechodí, poloh chodí ~1× za sekundu místo 10×.
a.wCount = 0; await w(2000);
ok(a.wCount <= 6, `bez pohybu jen ${a.wCount} zpráv o poloze za 2 s (dřív ~20)`);

// B dojde k A.
const map = getArena({ id: 'dvur' });
let B = pos(b);
const A = pos(a);
for (let k = 0; k < 160; k++) {
  const dx = A[1] - B[1], dz = A[2] - B[2], d = Math.hypot(dx, dz);
  if (d < 2.5) break;
  let nx = B[1] + (dx / d) * 0.6, nz = B[2] + (dz / d) * 0.6;
  const [cx, cz] = collide(map, nx, nz);
  if (Math.hypot(cx - nx, cz - nz) > 0.05) { nx = B[1] - (dz / d) * 0.6; nz = B[2] + (dx / d) * 0.6; }
  b.emit('snow:move', { x: nx, z: nz, r: 0 });
  await w(110);
  B = pos(b) || B;
}
await w(2200); // ochrana po oživení
// A si odpovědí doplní koule (3 + 3), ať má na všechny hody.
const qa = await new Promise((x) => a.emit('snow:question', null, x));
await new Promise((x) => a.emit('snow:answer', { id: qa.question.id, answer: 0 }, x));
const q = await new Promise((x) => b.emit('snow:question', null, x));
ok(Boolean(q.question), 'B otevřel otázku');
await w(250);
ok((pos(b)[5] & 8) === 8, 'B má značku 📖 (odpovídá)');
let hit = false;
a.on('snow:x', (x) => { if (x.hit === b.st.snow.n) hit = true; });
const throwAt = async () => {
  const P = pos(a), Q = pos(b);
  a.emit('snow:throw', { r: Math.atan2(Q[1] - P[1], Q[2] - P[2]), p: aimPitch(Math.hypot(Q[1] - P[1], Q[2] - P[2])) }, () => {});
  await w(900);
};
await throwAt(); await throwAt();
ok(!hit, 'hráče, který odpovídá, koule nezasáhne');
b.emit('snow:read'); await w(250);
ok((pos(b)[5] & 8) === 0, 'po zavření otázek značka zmizí');
for (let k = 0; k < 3 && !hit; k++) await throwAt();
ok(hit, 'po zavření otázek už zásah funguje');

host.emit('host:end'); await w(200);
host.close(); players.forEach((p) => p.close());
await j(`/api/quizzes/${quizId}`, { method: 'DELETE' });
setTimeout(() => process.exit(), 100);
