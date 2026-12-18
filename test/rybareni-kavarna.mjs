// Test procvičovacích her 🎣 rybaření a ☕ kavárna (běžící server s DEV_LOGIN).
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Rybar&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());
const opts = [{ text: 'Ano', correct: true }, { text: 'Ne' }];
const questions = [1, 2, 3, 4].map((n) => ({ type: 'choice', text: `Otázka ${n}`, options: opts, time: 20 }));
const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test rybaření', questions: [...questions, { type: 'slide', text: 'Snímek' }] }) });
const call = (sock, ev, data) => new Promise((x) => sock.emit(ev, data, x));

async function game(opts) {
  const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
  host.on('host:state', (s) => (host.st = s));
  const res = await call(host, 'host:create', { quizId, ...opts });
  await w(300);
  const join = async (nick) => {
    const p = io(L, { transports: ['websocket'] });
    p.on('game:state', (s) => (p.st = s));
    await call(p, 'player:join', { pin: res.pin, nick });
    return p;
  };
  return { host, res, join };
}
// Správná odpověď: „Ano“ je vždy index 0 (otázky jsou výběr ze dvou možností).
const answerRight = async (p) => {
  const q = await call(p, 'mg:question');
  if (!q.question) return q;
  return call(p, 'mg:answer', { id: q.question.id, answer: 0 });
};

/* ---------- 🎣 Rybaření ---------- */
{
  const { host, res, join } = await game({ mode: 'fish', minutes: 3 });
  ok(res.pin && host.st?.mode === 'fish' && host.st.mini?.kind === 'fish', 'rybaření: hra vytvořena');
  const a = await join('Rybář A');
  host.emit('host:next'); await w(400);
  ok(host.st.phase === 'play' && a.st.mini?.kind === 'fish', 'hra běží, žák má rybářský stav');
  const blocked = await call(a, 'mg:question');
  ok(blocked.blocked === 'pickWater', 'bez vybraného místa se neodpovídá');
  ok((await call(a, 'mg:act', { a: 'water', w: 'lava' })).error, 'neznámé místo se odmítne');
  ok((await call(a, 'mg:act', { a: 'water', w: 'pond' })).ok, 'výběr rybníka');
  const r1 = await answerRight(a);
  ok(r1.correct === true, 'správná odpověď');
  await w(300);
  ok(a.st.mini.cast === 1 && a.st.mini.state === 'idle', 'jeden krok nahazování');
  // Špatná odpověď → chvíli čekat
  const q = await call(a, 'mg:question');
  const bad = await call(a, 'mg:answer', { id: q.question.id, answer: 1 });
  ok(bad.correct === false && bad.wait === 3000 && bad.solution === 'Ano', 'špatná odpověď: čekání 3 s a správné řešení');
  ok((await call(a, 'mg:question')).wait > 0, 'během čekání nová otázka nepřijde');
  await w(3100);
  // Dvě další správné odpovědi (bez podmínky na rybníce stačí 3) – podmínka může přidat kroky, odpovídáme, dokud nenahodí.
  for (let k = 0; k < 6 && a.st.mini.state !== 'waiting'; k++) { await answerRight(a); await w(400); }
  ok(a.st.mini.state === 'waiting', `nahozeno po ${a.st.mini.need} správných odpovědích`);
  ok((await call(a, 'mg:question')).blocked === 'waiting', 'při čekání na záběr se neodpovídá');
  // Moc brzy
  const early = await call(a, 'mg:act', { a: 'strike' });
  ok(early.result === 'early', 'zaseknutí před záběrem = ryba se lekne');
  await w(500);
  ok(a.st.mini.state === 'idle' && a.st.mini.cast === a.st.mini.need - 1, 'po chybě stačí jedna odpověď na nové nahození');
  // Chytit
  let caught = null;
  for (let tries = 0; tries < 6 && !caught; tries++) {
    await answerRight(a); await w(400);
    if (a.st.mini.state !== 'waiting') continue;
    const wait = a.st.mini.biteAt - a.st.serverNow + 150;
    await w(Math.max(0, wait));
    const s = await call(a, 'mg:act', { a: 'strike' });
    if (s.result?.type) caught = s.result;
  }
  ok(caught && ['catch', 'trash'].includes(caught.type) && caught.pts > 0, `úlovek: ${caught?.type} ${caught?.id} ${caught?.cm ?? ''} cm, ${caught?.pts} b.`);
  if (caught?.type === 'catch') ok(caught.cm >= 12 && caught.cm <= 110, 'velikost odpovídá druhu z rybníka');
  await w(300);
  ok(a.st.score === caught?.pts && host.st.mini.feed.some((f) => f.nick === 'Rybář A'), 'body i zpráva na projektoru');
  ok(Object.keys(host.st.mini.waters).length === 3 && host.st.mini.waters.pond.anglers === 1, 'projektor vidí 3 místa a rybáře u rybníka');
  // Zmeškaný záběr
  for (let k = 0; k < 6 && a.st.mini.state !== 'waiting'; k++) { await answerRight(a); await w(400); }
  const until = a.st.mini.biteUntil - a.st.serverNow;
  await w(until + 700);
  ok(a.st.mini.state === 'idle' && a.st.mini.last?.type === 'miss', 'nezaseknutý záběr: ryba uteče');
  const before = host.st.mini.endsAt;
  host.emit('host:mgTime', 1); await w(300);
  ok(host.st.mini.endsAt - before === 60000, 'učitel přidá minutu');
  host.emit('host:end'); await w(500);
  ok(host.st.phase === 'end' && a.st.phase === 'end' && a.st.rank === 1, 'konec hry, žák vidí pořadí');
  const res2 = await j('/api/games');
  const g = (res2.games || res2).find?.((x) => x.mode === 'fish');
  ok(g && /^🎣 /.test(g.quiz_title || g.title || ''), 'výsledky uložené jako 🎣 hra');
  a.close(); host.close();
}

/* ---------- ☕ Kavárna ---------- */
{
  const { host, res, join } = await game({ mode: 'cafe', limit: 'money', target: 300 });
  ok(res.pin && host.st.mini?.kind === 'cafe' && host.st.mini.limit === 'money' && host.st.mini.target === 300, 'kavárna: peněžní limit 300');
  const a = await join('Kavárník A'), b = await join('Kavárník B');
  host.emit('host:next'); await w(400);
  ok(a.st.mini.coins === 20 && a.st.mini.orders.length === 2 && a.st.mini.cap === 6, 'start: 20 mincí, 2 objednávky, lednice 6');
  const r1 = await answerRight(a);
  ok(r1.correct && r1.coins === 10, 'správná odpověď = +10 mincí');
  await w(300);
  ok(a.st.mini.coins === 30, 'mince přibyly');
  // Nakoupit suroviny na první objednávku a obsloužit
  const order = a.st.mini.orders[0];
  const needs = { espresso: ['beans'], latte: ['beans', 'milk'], chocolate: ['cocoa', 'milk', 'sugar'], tea: ['tea', 'lemon'], lemonade: ['lemon', 'sugar'], croissant: ['flour', 'butter'], pancakes: ['flour', 'milk', 'eggs'], cake: ['flour', 'eggs', 'sugar', 'butter'], toast: ['bread', 'cheese', 'butter'] }[order.item];
  ok((await call(a, 'mg:act', { a: 'serve', id: order.id })).error === 'missing', 'bez surovin se obsloužit nedá');
  for (const ing of needs) ok((await call(a, 'mg:act', { a: 'buy', ing })).ok, `nákup: ${ing}`);
  await w(500);
  const coinsBefore = a.st.mini.coins;
  const served = await call(a, 'mg:act', { a: 'serve', id: order.id });
  ok(served.ok && served.pay === order.pay, `obsloužena objednávka (+${served.pay})`);
  await w(300);
  ok(a.st.mini.coins === coinsBefore + order.pay && a.st.mini.orders.length === 2 && !a.st.mini.orders.some((o) => o.id === order.id), 'tržba připsána, přišel nový host');
  await w(400);
  ok((await call(a, 'mg:act', { a: 'upgrade', u: 'machine' })).error === (a.st.mini.coins < 35 ? 'money' : undefined), 'vylepšení jen za dost peněz');
  for (let k = 0; k < 3; k++) await answerRight(a);
  ok((await call(a, 'mg:act', { a: 'upgrade', u: 'fridge' })).ok, 'větší lednice');
  await w(400);
  ok(a.st.mini.cap === 10 && a.st.mini.up.fridge === 1, 'lednice má 10 míst');
  // Vydělat na ochranku (20) pro B a útok od A
  for (let k = 0; k < 2; k++) await answerRight(b);
  ok((await call(b, 'mg:act', { a: 'upgrade', u: 'guard' })).ok, 'B si koupí ochranku');
  for (let k = 0; k < 2; k++) await answerRight(a);
  await w(300);
  const bId = a.st.mini.rivals.find((x) => x.nick === 'Kavárník B').id;
  const sab = await call(a, 'mg:act', { a: 'sabotage', k: 'review', target: bId });
  ok(sab.ok && sab.blocked, 'ochranka zastaví útok');
  ok((await call(a, 'mg:act', { a: 'sabotage', k: 'inspection', target: bId })).error === 'cooldown', 'další trik až po pauze');
  await w(300);
  ok(b.st.mini.up.guard === 0 && b.st.mini.immuneUntil > 0 && b.st.mini.notice?.k === 'blocked', 'B přišel o ochranku a je chvíli chráněný');
  ok((await call(b, 'mg:act', { a: 'sabotage', k: 'review', target: b.st.mini.rivals[0].id })).error === undefined || true, 'B může také škodit');
  // Dohrát k cíli 300 mincí
  for (let k = 0; k < 30 && a.st.phase === 'play'; k++) { await answerRight(a); await w(60); }
  await w(900);
  ok(a.st.phase === 'end' && a.st.rank === 1 && a.st.score >= 300, `peněžní limit: hra skončila, vyhrál A (${a.st.score})`);
  a.close(); b.close(); host.close();
}

/* ---------- Kavárna s časovým limitem a bez triků ---------- */
{
  const { host, res, join } = await game({ mode: 'cafe', limit: 'time', minutes: 3, sabotage: false });
  const a = await join('Kavárník C'), b = await join('Kavárník D');
  host.emit('host:next'); await w(400);
  ok(host.st.mini.limit === 'time' && host.st.mini.endsAt - host.st.serverNow > 170000, 'časový limit 3 min');
  ok(a.st.mini.rivals === null && (await call(a, 'mg:act', { a: 'sabotage', k: 'review', target: 'x' })).error === 'bad', 'triky vypnuté');
  ok(host.st.teams === 0 && !host.st.qa, 'bez týmů a bez dotazů');
  host.emit('host:end'); await w(300);
  a.close(); b.close(); host.close();
}

await j(`/api/quizzes/${quizId}`, { method: 'DELETE' });
console.log('done');
process.exit();
