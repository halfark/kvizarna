// Test: po skončení hry učitel pokračuje jiným kvízem a aktivitou, žáci zůstávají připojení pod stejným PINem.
// Zároveň volba počtu koulí za správnou odpověď v koulované. (Běžící server na localhost:3000 s DEV_LOGIN.)
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Pokracovani&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());

const { id: snowQuiz } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test koule',
  questions: [{ type: 'truefalse', text: 'Sníh je bílý.', answer: true }] }) });
const { id: nextQuiz } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test další kvíz',
  questions: [{ type: 'truefalse', text: 'Led je studený.', answer: true }, { type: 'truefalse', text: 'Oheň je studený.', answer: false }] }) });

const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const { pin } = await new Promise((x) => host.emit('host:create', { quizId: snowQuiz, mode: 'snow', teams: 2, minutes: 3, balls: 5 }, x));
await w(200);
ok(host.st.snow.perAnswer === 5, `koulovaná: učitel zvolil 5 koulí za odpověď (${host.st.snow.perAnswer})`);
host.emit('host:snowBalls', 2); await w(200);
ok(host.st.snow.perAnswer === 2, 'v čekárně jde počet koulí změnit (2)');
host.emit('host:snowBalls', 99); await w(200);
ok(host.st.snow.perAnswer === 3, 'nesmyslná hodnota = výchozí 3');
host.emit('host:snowBalls', 4); await w(200);

const kids = [];
for (const nick of ['Ema', 'Ota']) {
  const s = io(L, { transports: ['websocket'], forceNew: true });
  s.on('game:state', (st) => (s.st = st));
  await new Promise((x) => s.on('connect', x));
  await new Promise((x) => s.emit('player:join', { pin, nick, token: `Token_${nick}_abcdefghijklmn` }, x));
  kids.push(s);
}
host.emit('host:next'); await w(400);
const ema = kids[0];
ok(ema.st.phase === 'play' && ema.st.snow.perAnswer === 4, `žák ví, že dostane 4 koule (${ema.st.snow?.perAnswer})`);
const ammo0 = ema.st.snow.ammo;
const q = await new Promise((x) => ema.emit('snow:question', null, x));
const res = await new Promise((x) => ema.emit('snow:answer', { id: q.question?.id ?? q.id, answer: 0 }, x));
ok(res.correct && res.ammo === ammo0 + 4, `správná odpověď přidá 4 koule (${ammo0} → ${res.ammo})`);

host.emit('host:end'); await w(400);
ok(host.st.phase === 'end' && ema.st.phase === 'end', 'hra skončila');

// Pokračování: nový projektor (stejný učitel) naváže kvízem v režimu „kvíz“.
const host2 = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host2.on('host:state', (s) => (host2.st = s));
const cont = await new Promise((x) => host2.emit('host:create', { quizId: nextQuiz, mode: 'quiz', continuePin: pin }, x));
await w(400);
ok(cont.pin === pin, `stejný PIN (${cont.pin})`);
ok(host2.st.phase === 'lobby' && host2.st.mode === 'quiz' && host2.st.title === 'Test další kvíz', 'projektor: čekárna nového kvízu');
ok(host2.st.players.length === 2 && host2.st.players.every((p) => p.online && p.score === 0), `oba žáci připojení s nulovými body (${host2.st.players.map((p) => `${p.nick}:${p.score}`).join(', ')})`);
ok(kids.every((s) => s.st.phase === 'lobby' && s.st.mode === 'quiz' && !s.st.snow), 'telefony žáků jsou v čekárně nového kvízu');

host2.emit('host:next'); await w(300);
ok(ema.st.phase === 'question' && ema.st.question?.text === 'Led je studený.', 'žáci dostali první otázku nového kvízu');
const ans = await new Promise((x) => ema.emit('player:answer', 0, x));
ok(ans?.ok, 'odpověď v novém kvízu přijata');

// Cizí učitel ani běžící hra pokračovat nejde.
const again = await new Promise((x) => host2.emit('host:create', { quizId: nextQuiz, mode: 'quiz', continuePin: pin }, x));
ok(again.error, 'běžící hru nejde přepsat dalším kvízem');

// „Začít jako nový žák“ (společný tablet): výsledek zůstane, do další hry původní žák nejde a nový se připojí pod svým jménem.
await new Promise((x) => ema.emit('player:leave', null, x)); await w(100);
host2.emit('host:end'); await w(300);
const left = await new Promise((x) => ema.emit('player:leave', null, x));
ok(left?.ok && host2.st.players.length === 2, 'po konci hry zůstává výsledek odcházejícího žáka');
ema.close();
await new Promise((x) => host2.emit('host:create', { quizId: nextQuiz, mode: 'quiz', continuePin: pin }, x)); await w(400);
ok(host2.st.players.map((p) => p.nick).join() === 'Ota', `v další hře už původní žák není (${host2.st.players.map((p) => p.nick).join()})`);
const novy = io(L, { transports: ['websocket'], forceNew: true });
const nj = await new Promise((x) => novy.emit('player:join', { pin, nick: 'Ema', token: 'Token_novy_abcdefghijklmn' }, x));
ok(nj.ok && nj.nick === 'Ema', 'nový žák se připojí a může mít i stejné jméno');
novy.close();
host2.emit('host:end'); await w(300);
for (const id of [snowQuiz, nextQuiz]) await j(`/api/quizzes/${id}`, { method: 'DELETE' });
host.close(); host2.close(); kids.forEach((s) => s.close());
process.exit();
