// Test vypnutí časovače, ručního řízení a předčasného ukončení kvízu s vyhlášením výsledků (běžící server na localhost:3000 s DEV_LOGIN).
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Časovač&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());
const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test časovače',
  questions: [1, 2, 3, 4].map((i) => ({ type: 'truefalse', text: `Otázka ${i}`, answer: true, time: 2 })) }) });

const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const res = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz', noTimer: true }, x));
const p = io(L, { transports: ['websocket'] });
p.on('game:state', (s) => (p.st = s));
await new Promise((x) => p.emit('player:join', { pin: res.pin, nick: 'Ema' }, x));
await w(200);
host.emit('host:next'); await w(300);
ok(host.st.phase === 'question' && host.st.noTimer && host.st.endsAt == null, 'bez časovače: otázka nemá konec');
await w(2500);
ok(host.st.phase === 'question', 'po uplynutí času (2 s) se odpovídání samo neukončí');

host.emit('host:timer', true); await w(300);
ok(!host.st.noTimer && host.st.endsAt > Date.now(), 'zapnutí během otázky spustí odpočet');
await w(2500);
ok(host.st.phase === 'results', 'po zapnutí se odpovídání po čase ukončí');

host.emit('host:next'); await w(200);
if (host.st.phase === 'leaderboard') { host.emit('host:next'); await w(300); }
ok(host.st.phase === 'question' && host.st.index === 1 && host.st.endsAt, 'další otázka má časovač');
host.emit('host:timer', false); await w(300);
ok(host.st.noTimer && host.st.endsAt == null, 'vypnutí během otázky odpočet zastaví');
await w(2500);
ok(host.st.phase === 'question', '…a odpovídání běží dál');


await new Promise((x) => p.emit('player:answer', 0, x));
await w(200);
host.emit('host:end'); await w(400);
ok(host.st.phase === 'end' && host.st.ranking?.[0]?.nick === 'Ema' && host.st.ranking[0].score > 0 && p.st.podium?.length === 1, `předčasné ukončení → stupně vítězů (Ema ${host.st.ranking?.[0]?.score} b.)`);

// Ruční řízení: otázka neskončí ani když odpoví všichni.
const res2 = await new Promise((x) => host.emit("host:create", { quizId, mode: "quiz", manual: true }, x));
const p2 = io(L, { transports: ["websocket"] });
p2.on("game:state", (s) => (p2.st = s));
await new Promise((x) => p2.emit("player:join", { pin: res2.pin, nick: "Kuba" }, x));
await w(200);
host.emit("host:next"); await w(300);
ok(host.st.manual && host.st.noTimer && host.st.endsAt == null, "ruční řízení: bez časovače");
await new Promise((x) => p2.emit("player:answer", 0, x));
await w(1200);
ok(host.st.phase === "question", "ruční řízení: odpověděli všichni, otázka běží dál");
host.emit("host:timer", true); await w(300);
ok(!host.st.manual && host.st.endsAt, "zapnutí časovače ruční řízení vypne");
host.emit("host:manual", true); await w(300);
ok(host.st.manual && host.st.endsAt == null, "ruční řízení jde zapnout během otázky");
host.emit("host:close"); await w(300);
ok(host.st.phase === "results", "učitel ukončí odpovídání tlačítkem");
p2.close();

host.close(); p.close();
await j(`/api/quizzes/${quizId}`, { method: 'DELETE' });
