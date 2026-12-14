// Test koulované „ukořisti vlajku“ (běžící server na localhost:3000 s DEV_LOGIN):
// sebrání vlajky soupeře, nosič nemůže uhýbat, donesení na základnu (+10), upuštění po odchodu nosiče a vrácení obráncem.
import { io } from 'socket.io-client';
import { getArena, collide, BASES } from '../public/js/snow-map.js';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Vlajkar&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());

const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test vlajka',
  questions: [{ type: 'truefalse', text: 'Sníh je bílý.', answer: true }] }) });
const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const res = await new Promise((x) => host.emit('host:create', { quizId, mode: 'snow', teams: 2, ctf: true, minutes: 3, arena: 'dvur' }, x));
const players = [];
for (const nick of ['Ema', 'Jakub']) {
  const p = io(L, { transports: ['websocket'] });
  p.on('game:state', (s) => (p.st = s));
  p.on('snow:w', (x) => (p.world = x));
  p.events = [];
  p.on('snow:flag', (f) => p.events.push(f));
  await new Promise((x) => p.emit('player:join', { pin: res.pin, nick }, x));
  players.push(p);
}
await w(300);
const [thief, guard] = [...players].sort((a, b) => b.st.team - a.st.team); // zloděj = tým 1, obránce = tým 0
ok(thief.st.team === 1 && guard.st.team === 0, `dva týmy (${thief.st.team}, ${guard.st.team})`);
// Učitel v čekárně vlajky vypne a zase zapne.
const off = await new Promise((x) => host.emit('host:snowCtf', false, x)); await w(200);
ok(off?.ok && host.st.snow.ctf === false && thief.st.snow.ctf === false, 'v čekárně jdou vlajky vypnout');
const on = await new Promise((x) => host.emit('host:snowCtf', true, x)); await w(200);
ok(on?.ok && host.st.snow.ctf === true, '…a zase zapnout');
host.emit('host:next'); await w(800);
const late = await new Promise((x) => host.emit('host:snowCtf', false, x));
ok(late?.ok === false && host.st.snow.ctf === true, 'během hry už přepnout nejdou');
ok(host.st.snow.ctf === true && thief.st.snow.ctf === true, 'režim ukořisti vlajku je zapnutý');
ok(thief.world?.f?.length === 2 && thief.world.f.every((f) => f[2] === 0), 'obě vlajky stojí doma');

// Cesta po aréně: BFS po mřížce 1 m mezi volnými místy.
const map = getArena({ id: 'dvur' });
const free = (x, z) => { const [cx, cz] = collide(map, x, z); return Math.hypot(cx - x, cz - z) < 0.01; };
function path(from, to) {
  const key = (x, z) => `${x},${z}`;
  const sx = Math.round(from[0]), sz = Math.round(from[1]), tx = Math.round(to[0]), tz = Math.round(to[1]);
  const prev = new Map([[key(sx, sz), null]]);
  const q = [[sx, sz]];
  while (q.length) {
    const [x, z] = q.shift();
    if (x === tx && z === tz) break;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (prev.has(key(nx, nz)) || Math.abs(nx) > 40 || Math.abs(nz) > 30 || !free(nx, nz)) continue;
      prev.set(key(nx, nz), [x, z]);
      q.push([nx, nz]);
    }
  }
  const out = [];
  for (let c = [tx, tz]; c; c = prev.get(key(...c))) out.unshift(c);
  return out;
}
const pos = (p) => { const me = p.world.p.find((x) => x[0] === p.st.snow.n); return [me[1], me[2]]; };
async function walk(p, to, until) {
  for (const [x, z] of path(pos(p), to)) {
    // kroky po ~0,6 m, aby server pohyb přijal
    let [cx, cz] = pos(p);
    while (Math.hypot(x - cx, z - cz) > 0.05) {
      const d = Math.hypot(x - cx, z - cz), s = Math.min(0.6, d);
      cx += (x - cx) / d * s; cz += (z - cz) / d * s;
      p.emit('snow:move', { x: cx, z: cz, r: 0 });
      await w(110);
      if (until?.()) return true;
    }
  }
  await w(300);
  return until?.() ?? true;
}

const [home0, home1] = BASES[2];
// U vlastní vlajky se odpovídat nedá (hráči se objevují na své základně).
const nf = await new Promise((x) => guard.emit('snow:question', null, x));
ok(nf?.nearFlag && !nf.question, 'u vlastní vlajky nejde odpovídat');
const took = await walk(thief, home0, () => thief.events.some((e) => e.ev === 'take'));
ok(took && thief.events.find((e) => e.ev === 'take')?.team === 0, 'zloděj sebral vlajku soupeře');
const far = await new Promise((x) => thief.emit('snow:question', null, x));
ok(Boolean(far?.question), 'daleko od vlastní vlajky odpovídat jde');
await w(300);
ok(thief.world.f[0][2] === thief.st.snow.n, 'vlajka se v datech hýbe s nosičem');
const dash = await new Promise((x) => thief.emit('snow:dash', null, x));
ok(dash?.ok === false && dash.flag, 'nosič vlajky nemůže uhýbat');
const before = host.st.snow.teamScore[1];
const capped = await walk(thief, home1, () => thief.events.some((e) => e.ev === 'cap'));
await w(400);
ok(capped, 'vlajka donesena na vlastní základnu');
ok(host.st.snow.teamScore[1] - before >= 10, `tým dostal +10 (${before} → ${host.st.snow.teamScore[1]})`);
ok(thief.world.f[0][0] === home0[0] && thief.world.f[0][1] === home0[1] && thief.world.f[0][2] === 0, 'vlajka se vrátila domů');
ok(host.st.snow.totals.caps === 1, 'projektor počítá donesené vlajky');

// Podruhé: zloděj vlajku sebere a odpojí se → vlajka leží na zemi → obránce ji vrátí.
thief.events.length = 0;
await walk(thief, home0, () => thief.events.some((e) => e.ev === 'take'));
await walk(thief, [home0[0] + 10, home0[1]]);
const dropAt = pos(thief);
thief.close();
await w(800);
ok(guard.events.some((e) => e.ev === 'drop' && e.team === 0), 'po odchodu nosiče vlajka spadla');
ok(Math.hypot(guard.world.f[0][0] - dropAt[0], guard.world.f[0][1] - dropAt[1]) < 1.5 && guard.world.f[0][2] === 0, 'vlajka leží tam, kde nosič byl');
const returned = await walk(guard, [Math.round(dropAt[0]), Math.round(dropAt[1])], () => guard.events.some((e) => e.ev === 'ret'));
await w(300);
ok(returned && guard.world.f[0][0] === home0[0] && guard.world.f[0][1] === home0[1], 'obránce vrátil vlajku domů dotykem');

host.emit('host:end'); await w(500);
ok(host.st.phase === 'end', 'konec hry');
await j(`/api/quizzes/${quizId}`, { method: 'DELETE' });
host.close(); guard.close();
process.exit();
