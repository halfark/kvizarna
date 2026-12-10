// Test: pokrok žáků se školním účtem – uložení výsledku hry, evidence chyb, procvičení a přehled pro učitele.
// (Běžící server na localhost:3000 s DEV_LOGIN.)
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const login = async (name, role) => {
  const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `name=${encodeURIComponent(name)}&role=${role}&return=/` });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  return { cookie, j: (p, o = {}) => fetch(L + p, { ...o, body: o.body && JSON.stringify(o.body), method: o.method || (o.body ? 'POST' : 'GET'), headers: { cookie, 'content-type': 'application/json' } }).then(async (x) => ({ status: x.status, ...(await x.json().catch(() => ({}))) })) };
};
const teacher = await login('Pokrok Ucitel', 'teacher');
const other = await login('Jiny Ucitel', 'teacher');
// Jedinečné jméno, ať test jde pouštět opakovaně (výsledky žáka se v databázi hromadí).
const studentName = `Pokrok Zak ${Date.now().toString(36)}`;
const student = await login(studentName, 'student');
const anon = await fetch(L + '/api/progress');
ok(anon.status === 401, 'bez přihlášení se pokrok nezobrazí (401)');

const { id: quizId } = await teacher.j('/api/quizzes', { body: { title: 'Test pokrok', questions: [
  { type: 'choice', text: 'Kolik je 2 + 2?', options: [{ text: '3' }, { text: '4', correct: true }, { text: '5' }] },
  { type: 'text', text: 'Hlavní město ČR?', accepted: ['Praha'] },
  { type: 'order', text: 'Seřaď od nejmenšího', items: ['1', '2', '3'] },
] } });

async function play(answers) {
  const host = io(L, { extraHeaders: { cookie: teacher.cookie }, transports: ['websocket'], forceNew: true });
  host.on('host:state', (s) => (host.st = s));
  const { pin } = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz', noTimer: true }, x));
  const kid = io(L, { extraHeaders: { cookie: student.cookie }, transports: ['websocket'], forceNew: true });
  kid.on('game:state', (s) => (kid.st = s));
  await new Promise((x) => kid.on('connect', x));
  await new Promise((x) => kid.emit('player:join', { pin, nick: 'Zak', token: 'Token_pokrok_zak_abcdefgh' }, x));
  await w(200);
  for (let i = 0; i < answers.length; i++) {
    for (let k = 0; k < 6 && !(host.st.phase === 'question' && host.st.index === i); k++) { host.emit('host:next'); await w(250); }
    await new Promise((x) => kid.emit('player:answer', answers[i], x));
    await w(800);
  }
  host.emit('host:end'); await w(400);
  const account = kid.st.account;
  host.close(); kid.close();
  return account;
}

// Hra 1: první otázka špatně, druhá správně, třetí špatně.
const account = await play([0, 'praha', [2, 1, 0]]);
ok(account === true, 'telefon ví, že je žák přihlášený (odkaz Můj pokrok)');
let p = await student.j('/api/progress');
ok(p.totals.games === 1 && p.totals.correct === 1 && p.totals.answered === 3, `výsledek hry uložen (${p.totals.correct} z ${p.totals.answered})`);
ok(p.games[0].title === 'Test pokrok' && p.games[0].rank === 1 && p.games[0].wrong === 2, 'v seznamu her je kvíz, pořadí a počet chyb');
ok(p.totals.open === 2 && p.mistakes.length === 2, `evidence chyb: ${p.mistakes.length} otázky`);
const m1 = p.mistakes.find((m) => m.question.text === 'Kolik je 2 + 2?');
const m3 = p.mistakes.find((m) => m.type === 'order');
ok(m1.answer === '3' && m1.solution === '4', `u chyby je odpověď žáka (${m1.answer}) i správná (${m1.solution})`);
ok(m3.answer === '3 → 2 → 1' && m3.solution === '1 → 2 → 3', 'seřazení: čitelná odpověď i řešení');
ok(!('correct' in (m1.question.options[0] || {})), 'otázka k procvičení neprozrazuje správnou možnost v datech');

// Procvičení: špatně = zůstává, správně = zvládnuto.
let t = await student.j(`/api/progress/mistakes/${m1.id}/try`, { body: { answer: 2 } });
ok(t.correct === false && t.solution === '4', 'špatná odpověď při procvičení chybu neuzavře');
t = await student.j(`/api/progress/mistakes/${m1.id}/try`, { body: { answer: 1 } });
ok(t.correct === true, 'správná odpověď při procvičení chybu uzavře');
const order = m3.question.items;
t = await student.j(`/api/progress/mistakes/${m3.id}/try`, { body: { answer: [...order].sort((a, b) => a.i - b.i).map((x) => x.i) } });
ok(t.correct === true, 'seřazení jde procvičit');
p = await student.j('/api/progress');
ok(p.totals.open === 0 && p.totals.fixed === 2, 'obě chyby jsou mezi zvládnutými');
await student.j(`/api/progress/mistakes/${m1.id}/known`, { body: { known: false } });
p = await student.j('/api/progress');
ok(p.totals.open === 1, '„Vrátit k procvičení“ chybu znovu otevře');

// Hra 2: dříve chybná otázka správně (uzavře se sama), seřazení znovu špatně (otevře se, chyba 2×).
await play([1, 'Brno', [1, 0, 2]]);
p = await student.j('/api/progress');
const again = p.mistakes.find((m) => m.type === 'order');
ok(p.totals.games === 2, 'druhá hra uložena');
ok(p.mistakes.find((m) => m.id === m1.id).fixedAt, 'správná odpověď ve hře uzavře dřívější chybu');
ok(!again.fixedAt && again.times === 2, `opakovaná chyba se znovu otevře a počítá (${again.times}×)`);
ok(p.mistakes.some((m) => m.type === 'text' && !m.fixedAt && m.answer === 'Brno'), 'nová chyba (Brno) přibyla');

// Učitel vidí své žáky; cizí učitel jejich pokrok nevidí, žák nevidí cizí chyby.
const list = await fetch(L + '/api/students', { headers: { cookie: teacher.cookie } }).then((x) => x.json());
const me = list.find((x) => x.name === studentName);
ok(me && me.games === 2 && me.open === 2, `učitel vidí žáka ve statistikách (her ${me?.games}, chyb ${me?.open})`);
const tv = await teacher.j(`/api/students/${me.id}/progress`);
ok(tv.games.length === 2 && tv.own === false, 'učitel otevře přehled žáka');
ok((await other.j(`/api/students/${me.id}/progress`)).status === 404, 'jiný učitel pokrok žáka ze cizích her nevidí');
ok((await other.j(`/api/progress/mistakes/${m1.id}/try`, { body: { answer: 1 } })).status === 404, 'cizí chybu nejde procvičit');
ok((await student.j('/api/students')).status === 403, 'žák nevidí seznam žáků');

await teacher.j(`/api/quizzes/${quizId}`, { method: 'DELETE' });
process.exit();
