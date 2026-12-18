// Test tempa výsledků (normální / rychlé) a přepnutí kvíz ⇄ prezentace během hry (běžící server s DEV_LOGIN).
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Prepinac&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());
const opts = [{ text: 'Ano', correct: true }, { text: 'Ne' }];
const q = (text) => ({ type: 'choice', text, options: opts, time: 30 });
const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test přepnutí', questions: [q('Q1'), q('Q2'), q('Q3')] }) });

const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const { pin } = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz' }, x));
const join = async (nick) => {
  const p = io(L, { transports: ['websocket'] });
  p.on('game:state', (s) => (p.st = s));
  await new Promise((x) => p.emit('player:join', { pin, nick }, x));
  return p;
};
const a = await join('Žák A'), b = await join('Žák B');
const left = () => host.st.nextAt - host.st.serverNow;
const near = (ms, want) => ms > want - 1000 && ms <= want;
const send = async (ev, arg) => { host.emit(ev, arg); await w(300); };

await send('host:next');
ok(host.st.tempo === 'normal', 'výchozí tempo je normální');
await send('host:close');
ok(near(left(), 8000), `normální tempo: výsledky 8 s (${left()} ms)`);
await send('host:tempo', 'fast');
ok(host.st.tempo === 'fast' && near(left(), 5000), 'přepnutí na rychlé během výsledků: 5 s');
await send('host:tempo', 'nesmysl');
ok(host.st.tempo === 'fast', 'neznámé tempo se ignoruje');
await send('host:next');
ok(host.st.phase === 'leaderboard' && near(left(), 3000), 'rychlé tempo: pořadí 3 s');
await send('host:tempo', 'normal');
ok(near(left(), 8000), 'normální tempo: pořadí 5 s + 3 – 2 – 1');

await send('host:mode', 'present');
ok(host.st.mode === 'present' && host.st.phase === 'results' && host.st.nextAt == null && a.st.mode === 'present', 'z pořadí do prezentace: zpět na výsledky, bez odpočtu');
await send('host:tempo', 'fast');
ok(host.st.tempo === 'normal', 'v prezentaci se tempo nemění');
await send('host:next');
ok(host.st.index === 1 && host.st.phase === 'question' && host.st.endsAt == null, 'prezentace: další otázka bez pořadí a bez časovače');
a.emit('player:answer', 0); await w(400);
await send('host:mode', 'quiz');
const limit = host.st.endsAt - host.st.serverNow;
ok(host.st.mode === 'quiz' && host.st.phase === 'question' && limit > 29000 && limit <= 30000 && b.st.endsAt === host.st.endsAt, 'do kvízu uprostřed otázky: běží celý časovač');
ok(a.st.answered && host.st.players.find((p) => p.nick === 'Žák A').score === 1000, 'odpověď i body zůstaly');
await w(3000);
b.emit('player:answer', 0); await w(1200);
const sb = host.st.players.find((p) => p.nick === 'Žák B').score;
ok(host.st.phase === 'results' && sb > 930 && sb < 960, `bonus za rychlost se počítá od zapnutí časovače (${sb})`);
ok(near(left(), 8000) || left() > 7000, 'po výsledcích běží odpočet');

await send('host:next'); await send('host:next');
await send('host:mode', 'present');
ok(host.st.phase === 'question' && host.st.endsAt == null && a.st.endsAt == null, 'do prezentace uprostřed otázky: časovač zmizí');
a.emit('player:answer', 0); b.emit('player:answer', 1); await w(1000);
ok(host.st.phase === 'question', 'prezentace otázku sama neukončí');
host.emit('host:mode', 'quiz'); await w(1200);
ok(host.st.phase === 'results', 'po přepnutí do kvízu se zodpovězená otázka ukončí');
await send('host:mode', 'snow');
ok(host.st.mode === 'quiz', 'do koulované přepnout nejde');
await send('host:end');
await send('host:mode', 'present');
ok(host.st.phase === 'end' && host.st.mode === 'quiz', 'po konci hry se režim nemění');

host.close(); a.close(); b.close();
await j(`/api/quizzes/${quizId}`, { method: 'DELETE' });
setTimeout(() => process.exit(), 100);
