// Test: žák pod 90 % dostane na konci sebehodnocení, učitel ho uvidí u hry; žák nad 90 % ne. Přeskočení nic neuloží.
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Sebehodnoceni&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const { id: quizId } = await fetch(L + '/api/quizzes', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Test sebehodnocení',
  questions: [
    { type: 'choice', text: 'Kolik je 2 + 2?', options: [{ text: '3' }, { text: '4', correct: true }] },
    { type: 'choice', text: 'Kolik je 3 + 3?', options: [{ text: '6', correct: true }, { text: '5' }] },
  ] }) }).then((x) => x.json());

const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const { pin } = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz', noTimer: true }, x));
const kids = [];
for (const nick of ['Adam', 'Bara', 'Cecil']) {
  const k = io(L, { transports: ['websocket'], forceNew: true });
  k.on('game:state', (s) => (k.st = s));
  await new Promise((x) => k.on('connect', x));
  await new Promise((x) => k.emit('player:join', { pin, nick, token: `Token_refl_${nick}_abcdefghij` }, x));
  kids.push(k);
}
await w(200);
// Adam 2/2 = 100 %, Bára 1/2 = 50 %, Cecil 0/2 = 0 %.
const plan = { 0: [1, 1, 0], 1: [0, 1, 1] };
for (const qi of [0, 1]) {
  for (let k = 0; k < 8 && !(host.st?.phase === 'question' && host.st.index === qi); k++) { host.emit('host:next'); await w(250); }
  for (let i = 0; i < kids.length; i++) await new Promise((x) => kids[i].emit('player:answer', plan[qi][i], x));
  await w(300);
}
const early = await new Promise((x) => kids[1].emit('player:reflect', { improve: 'brzy' }, x));
ok(!early?.ok, 'během hry sebehodnocení nejde poslat');
host.emit('host:end'); await w(600);
const [adam, bara, cecil] = kids;
ok(adam.st.phase === 'end' && adam.st.reflect == null, 'žák se 100 % sebehodnocení nedostane');
ok(bara.st.reflect?.pct === 50 && bara.st.reflect.done === false, `žák s 50 % ho dostane (pct ${bara.st.reflect?.pct})`);
ok(cecil.st.reflect?.pct === 0, 'žák s 0 % ho dostane');
const deny = await new Promise((x) => adam.emit('player:reflect', { improve: 'nic' }, x));
ok(!deny?.ok, 'žák nad 90 % ho poslat nemůže');
const sent = await new Promise((x) => bara.emit('player:reflect', { improve: 'Zopakovat sčítání', unclear: 'Přechod přes desítku', question: 'Kdy bude test?' }, x));
await w(200);
ok(sent?.ok && bara.st.reflect.done === true, 'odeslání se uloží a formulář zmizí');
const again = await new Promise((x) => bara.emit('player:reflect', { improve: 'znovu' }, x));
ok(!again?.ok, 'podruhé už poslat nejde');
const skip = await new Promise((x) => cecil.emit('player:reflect', {}, x));
await w(200);
ok(skip?.ok && cecil.st.reflect.done === true, 'přeskočení schová formulář');

const games = await fetch(L + '/api/games', { headers: { cookie } }).then((x) => x.json());
const g = games.find((x) => x.title === 'Test sebehodnocení');
ok(g?.reflections === 1, `v Výsledcích her je 1 sebehodnocení (je ${g?.reflections})`);
const list = await fetch(L + `/api/games/${g.id}/reflections`, { headers: { cookie } }).then((x) => x.json());
ok(list.length === 1 && list[0].nick === 'Bara' && list[0].pct === 50 && list[0].question === 'Kdy bude test?', 'učitel vidí jméno, úspěšnost i otázku');
const r2 = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Cizi%20ucitel&role=teacher&return=/' });
const other = r2.headers.get('set-cookie').split(';')[0];
ok((await fetch(L + `/api/games/${g.id}/reflections`, { headers: { cookie: other } })).status === 404, 'jiný učitel sebehodnocení nevidí');

host.close(); kids.forEach((k) => k.close());
await fetch(L + `/api/quizzes/${quizId}`, { method: 'DELETE', headers: { cookie } });
setTimeout(() => process.exit(), 100);
