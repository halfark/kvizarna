// Test odpočtu k další otázce v kvízu (běžící server s DEV_LOGIN): po výsledcích a pořadí se pokračuje samo,
// učitel může odpočet zastavit, ruční řízení a prezentace odpočet nemají.
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Odpocet&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());
const opts = [{ text: 'Ano', correct: true }, { text: 'Ne' }];
const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test odpočtu',
  questions: [{ type: 'choice', text: 'Q1', options: opts, time: 30 }, { type: 'choice', text: 'Q2', options: opts, time: 30 }] }) });
const { id: pollId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test odpočtu 2',
  questions: [{ type: 'choice', text: 'N1', options: opts, time: 30, points: 'none' }, { type: 'choice', text: 'N2', options: opts, time: 30 }] }) });

async function start(mode, extra = {}, id = quizId) {
  const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
  host.on('host:state', (s) => (host.st = s));
  const res = await new Promise((x) => host.emit('host:create', { quizId: id, mode, ...extra }, x));
  const p = io(L, { transports: ['websocket'] });
  p.on('game:state', (s) => (p.st = s));
  await new Promise((x) => p.emit('player:join', { pin: res.pin, nick: 'Žák' }, x));
  host.emit('host:next'); await w(400);
  return { host, p };
}

{
  const { host, p } = await start('quiz', { tempo: 'fast' });
  p.emit('player:answer', 0); await w(1200);           // odpověděli všichni → výsledky
  const left = host.st.nextAt - host.st.serverNow;
  ok(host.st.phase === 'results' && left > 4000 && left <= 5000, `výsledky: odpočet ${Math.round(left / 1000)} s`);
  ok(host.st.nextStep === 'leaderboard' && p.st.nextAt === host.st.nextAt && p.st.nextStep === 'leaderboard', 'žák vidí stejný odpočet (další je pořadí)');
  host.emit('host:autoNext', true); await w(300);
  ok(host.st.autoPaused && host.st.nextAt == null && p.st.nextAt == null, 'učitel odpočet zastavil');
  host.emit('host:autoNext', false); await w(300);
  ok(!host.st.autoPaused && host.st.nextAt - host.st.serverNow > 4000, 'po obnovení běží odpočet znovu celý');
  await w(5300);
  const cd = host.st.nextAt - host.st.serverNow;
  ok(host.st.phase === 'leaderboard' && host.st.nextStep === 'question' && cd > 2000 && cd <= 3000, `po 5 s samo pořadí s odpočtem 3 – 2 – 1 (${Math.round(cd / 1000)} s)`);
  await w(3300);
  ok(host.st.phase === 'question' && host.st.index === 1 && host.st.nextAt == null, 'samo začala další otázka (bez odpočtu během otázky)');
  host.emit('host:close'); await w(300);
  ok(host.st.phase === 'results' && host.st.nextStep === 'end', 'u poslední otázky odpočet vede ke konečným výsledkům');
  host.emit('host:manual', true); await w(300);
  ok(host.st.nextAt == null, 'ruční řízení odpočet vypne');
  host.emit('host:end'); await w(200);
  host.close(); p.close();
}
{
  const { host, p } = await start('quiz', { tempo: 'fast' }, pollId);
  host.emit('host:close'); await w(300);
  const left = host.st.nextAt - host.st.serverNow;
  ok(host.st.nextStep === 'question' && left > 7000 && left <= 8000, `nebodovaná otázka: 5 s výsledky + 3 – 2 – 1 rovnou (${Math.round(left / 1000)} s)`);
  host.emit('host:end'); await w(200);
  host.close(); p.close();
}
{
  const { host, p } = await start('present');
  host.emit('host:close'); await w(300);
  ok(host.st.nextAt == null && p.st.nextAt == null, 'prezentace odpočet nemá');
  host.emit('host:end'); await w(200);
  host.close(); p.close();
}
await j(`/api/quizzes/${quizId}`, { method: 'DELETE' });
await j(`/api/quizzes/${pollId}`, { method: 'DELETE' });
setTimeout(() => process.exit(), 100);
