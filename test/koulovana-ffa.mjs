// Test koulované „všichni proti všem“ (běžící server na localhost:3000 s DEV_LOGIN):
// bez týmů, hráči rozmístění po aréně, zásah kohokoli, body hráči, vlastní pořadí.
import { io } from 'socket.io-client';
import { aimPitch, getArena, collide } from '../public/js/snow-map.js';
const L = 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Koulovac&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());

const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test FFA',
  questions: [{ type: 'truefalse', text: 'Sníh je bílý.', answer: true }] }) });
const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const res = await new Promise((x) => host.emit('host:create', { quizId, mode: 'snow', ffa: true, teams: 3, minutes: 2, arena: 'dvur' }, x));
const players = [];
for (const nick of ['Ema', 'Jakub', 'Tereza']) {
  const p = io(L, { transports: ['websocket'] });
  p.on('game:state', (s) => (p.st = s));
  p.on('snow:w', (x) => (p.world = x));
  await new Promise((x) => p.emit('player:join', { pin: res.pin, nick }, x));
  players.push(p);
}
await w(300);
ok(host.st.teams === 0 && players.every((p) => p.st.team == null), `bez týmů (teams=${host.st.teams})`);
host.emit('host:next'); await w(800);
const [a, b] = players;
ok(host.st.phase === 'play' && a.st.snow.n && a.st.snow.rank === 1 && a.st.snow.players === 3, `hra běží, pořadí ${a.st.snow.rank}. z ${a.st.snow.players}`);
const pos = (p) => a.world.p.find((x) => x[0] === p.st.snow.n);
const dists = [];
for (let i = 0; i < 3; i++) for (let k = i + 1; k < 3; k++) { const P = pos(players[i]), Q = pos(players[k]); dists.push(Math.hypot(P[1] - Q[1], P[2] - Q[2])); }
ok(Math.min(...dists) > 6, `hráči rozmístění daleko od sebe (nejmenší vzdálenost ${Math.min(...dists).toFixed(1)} m)`);

// B dojde k A (po krocích, server hlídá rychlost a překážky), A pak hází na B.
const map = getArena({ id: 'dvur' });
let B = pos(b);
const A = pos(a);
for (let k = 0; k < 160; k++) {
  const dx = A[1] - B[1], dz = A[2] - B[2], d = Math.hypot(dx, dz);
  if (d < 2.5) break;
  // jednoduché obcházení: když by krok vedl do překážky, uhneme do boku
  let nx = B[1] + (dx / d) * 0.6, nz = B[2] + (dz / d) * 0.6;
  const [cx, cz] = collide(map, nx, nz);
  if (Math.hypot(cx - nx, cz - nz) > 0.05) { nx = B[1] - (dz / d) * 0.6; nz = B[2] + (dx / d) * 0.6; }
  b.emit('snow:move', { x: nx, z: nz, r: 0 });
  await w(110);
  B = pos(b) || B;
}
await w(2200); // ochrana po spawnu
let hit = false;
a.on('snow:x', (x) => { if (x.hit === b.st.snow.n) hit = true; });
for (let k = 0; k < 3 && !hit; k++) {
  const P = pos(a), Q = pos(b);
  const dist = Math.hypot(Q[1] - P[1], Q[2] - P[2]);
  a.emit('snow:throw', { r: Math.atan2(Q[1] - P[1], Q[2] - P[2]), p: aimPitch(dist) }, () => {});
  await w(900);
}
{ const P = pos(a), Q = pos(b); console.log('   vzdálenost A–B', Math.hypot(Q[1] - P[1], Q[2] - P[2]).toFixed(1), 'm, A', P.slice(1, 3).map((v) => v.toFixed(1)), 'B', Q.slice(1, 3).map((v) => v.toFixed(1)), 'koule A', a.st.snow.ammo); }
ok(hit, 'zásah soupeře bez týmu funguje');
await w(400);
ok(a.st.score >= 1 && host.st.snow.teamScore.length === 0, `body jdou hráči (${a.st.score} b.), týmové skóre žádné`);
ok(host.st.snow.top[0]?.nick === 'Ema', `projektor: vede ${host.st.snow.top[0]?.nick}`);
host.emit('host:end'); await w(500);
ok(host.st.phase === 'end' && !host.st.teamRanking, 'konec hry bez pořadí týmů');
await j(`/api/quizzes/${quizId}`, { method: 'DELETE' });
host.close(); players.forEach((p) => p.close());
process.exit();
