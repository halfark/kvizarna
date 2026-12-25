// Test: žák může změnit odeslanou odpověď, dokud otázka běží; skóre se do konce otázky neprozradí.
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Zmenar&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());
const questions = [
  { type: 'truefalse', text: 'Led je studený.', answer: true },
  { type: 'fraction', text: 'Vybarvi 3/4', frac: { shape: 'rect', parts: 8, num: 3, den: 4 } },
  { type: 'sort', text: 'Roztřiď', sort: { groups: [{ name: 'Savci', items: ['pes', 'velryba'] }, { name: 'Ptáci', items: ['kos'] }] } },
  { type: 'cloze', text: 'Doplň', cloze: { text: 'Ps[i|y] štěkali na [kočku/kocoura].' } },
  { type: 'wordcloud', text: 'Léto', maxWords: 1 },
];
const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test změna odpovědi', questions }) });

async function game(opts) {
  const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
  host.on('host:state', (s) => (host.st = s));
  const { pin } = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz', ...opts }, x));
  const join = async (nick) => {
    const p = io(L, { transports: ['websocket'] });
    p.on('game:state', (s) => (p.st = s));
    await new Promise((x) => p.emit('player:join', { pin, nick }, x));
    return p;
  };
  const a = await join('Anna'), b = await join('Bára');
  const send = async (ev) => { host.emit(ev); await w(350); };
  const next = async () => { await send('host:next'); if (host.st.phase === 'leaderboard') await send('host:next'); };
  return { host, a, b, send, next, stop: () => [host, a, b].forEach((x) => x.close()) };
}
const answer = async (p, v) => { const x = await new Promise((y) => p.emit('player:answer', v, y)); await w(120); return x; };

let g = await game({});
await g.next();
await answer(g.a, 1);
ok(g.a.st.answered && g.a.st.canChange && g.a.st.myAnswer === 1, 'žák vidí svou odpověď a smí ji změnit');
await answer(g.a, 0);
ok(g.a.st.myAnswer === 0 && g.a.st.score === 0, 'změna na správnou: skóre se zatím neprozradí');
ok(!JSON.stringify(g.a.st).includes('"correct"'), 'telefon před koncem otázky nedostane správnost');
await g.send('host:close');
const s1 = g.a.st.score;
ok(g.a.st.result.correct && s1 > 0 && s1 === g.a.st.result.points, 'platí poslední odpověď, body jen jednou');
ok(!(await answer(g.a, 1)).ok && g.a.st.result.correct, 'po skončení otázky už měnit nejde');
ok(g.b.st.result.missed && g.b.st.solution.correct.join() === 'true,false', 'kdo nestihl odpovědět, dostane řešení');

await g.next();
ok(!(await answer(g.a, [])).ok, 'prázdný zlomek server odmítne');
ok((await answer(g.a, [0, 1, 2, 3, 4, 5])).ok, 'po odmítnutí jde odpovědět znovu');
await answer(g.a, [0]);
await g.send('host:close');
ok(!g.a.st.result.correct && g.a.st.score === s1, 'změna ze správné na špatnou body odebere');

await g.next();
await answer(g.a, [0, 1, 1]);
await g.send('host:close');
ok(g.a.st.solution.place.join() === '0,0,1', 'třídění: řešení po položkách');
await g.next();
await g.send('host:close');
ok(g.a.st.solution.gaps[1].join() === 'kočku,kocoura', 'doplňování: řešení po mezerách');
await g.next();
await answer(g.a, ['moře']);
ok(g.a.st.answered && !g.a.st.canChange, 'myšlenková mapa se nemění');
g.stop();

g = await game({ allowChange: false });
await g.next();
await answer(g.a, 1);
ok(!g.a.st.canChange && !(await answer(g.a, 0)).ok && g.a.st.myAnswer === 1, 'učitel může změnu odpovědi vypnout');
g.stop();
await j(`/api/quizzes/${quizId}`, { method: 'DELETE' });
process.exit();
