// Test: po skončení kvízu projektor dostane úspěšnost celé třídy v % (nezodpovězená otázka = špatně).
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Uspesnost&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const { id: quizId } = await fetch(L + '/api/quizzes', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Test úspěšnost',
  questions: [
    { type: 'choice', text: 'Kolik je 2 + 2?', options: [{ text: '3' }, { text: '4', correct: true }] },
    { type: 'slide', text: 'Snímek se nepočítá' },
    { type: 'choice', text: 'Kolik je 3 + 3?', options: [{ text: '6', correct: true }, { text: '5' }] },
  ] }) }).then((x) => x.json());

const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const { pin } = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz', noTimer: true }, x));
const kids = [];
for (const nick of ['Anna', 'Bert', 'Cyril']) {
  const k = io(L, { transports: ['websocket'], forceNew: true });
  await new Promise((x) => k.on('connect', x));
  await new Promise((x) => k.emit('player:join', { pin, nick, token: `Token_usp_${nick}_abcdefghij` }, x));
  kids.push(k);
}
await w(200);
// Anna: 2× správně, Bert: 1× správně + 1× špatně, Cyril: 2. otázku nezodpoví → 4 z 6 = 67 %.
const plan = { 0: [1, 1, 1], 2: [0, 1, null] };
for (const qi of [0, 2]) {
  for (let k = 0; k < 8 && !(host.st?.phase === 'question' && host.st.index === qi); k++) { host.emit('host:next'); await w(250); }
  for (let i = 0; i < kids.length; i++) if (plan[qi][i] != null) await new Promise((x) => kids[i].emit('player:answer', plan[qi][i], x));
  await w(300);
}
ok(host.st.classSuccess == null, 'během hry se úspěšnost třídy neposílá');
host.emit('host:end'); await w(500);
const c = host.st.classSuccess;
ok(host.st.phase === 'end', 'hra skončila');
ok(c && c.total === 6, `počítá se 2 bodované otázky × 3 žáci = 6 (je ${c?.total})`);
ok(c && c.correct === 4, `správně 4 odpovědi (je ${c?.correct})`);
ok(c && c.pct === 67, `úspěšnost třídy 67 % (je ${c?.pct})`);
host.close(); kids.forEach((k) => k.close());
await fetch(L + `/api/quizzes/${quizId}`, { method: 'DELETE', headers: { cookie } });
setTimeout(() => process.exit(), 100);
