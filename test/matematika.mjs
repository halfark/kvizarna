// Test matematických otázek: číslo, výraz, číselná osa, zlomek, úhel, čtverečková síť (živá hra, úkol, CSV, tisk).
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Matikar&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());

const questions = [
  { type: 'number', text: 'Obvod čtverce se stranou 3,1 cm', num: { value: '12,4', tol: 0.05, unit: 'cm' } },
  { type: 'expr', text: 'Roznásob 2(x + 3)', expr: { answers: ['2x+6'] } },
  { type: 'expr', text: 'Zkrať 6/8', expr: { answers: ['3/4'], strict: true } },
  { type: 'numline', text: 'Ukaž 3/4', line: { min: 0, max: 2, den: 4, value: '3/4' } },
  { type: 'fraction', text: 'Vybarvi 3/4', frac: { shape: 'circle', parts: 8, num: 3, den: 4 } },
  { type: 'angle', text: 'Nastav 135°', angle: { value: 135, tol: 5 } },
  { type: 'grid', text: 'Obdélník s obsahem 12', grid: { cols: 10, rows: 8, mode: 'polygon', area: 12, perimeter: 14 } },
  { type: 'grid', text: 'Souměrnost', grid: { cols: 10, rows: 8, mode: 'mirror', given: [[1, 1], [3, 1], [1, 4]], axis: { dir: 'v', at: 5 } } },
];
const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test matematika', subject: 'Matematika', questions }) });
const full = await j(`/api/quizzes/${quizId}`);
ok(full.questions.length === 8 && full.questions[0].num.value === 12.4 && full.questions[3].line.value === 0.75, 'otázky se uložily a hodnoty převedly na čísla (12,4; 3/4)');
ok(full.questions[7].grid.axis.at === 5 && full.questions[6].grid.area === 12, 'síť: osa i obsah uloženy');

const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const { pin } = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz' }, x));
const join = async (nick) => {
  const p = io(L, { transports: ['websocket'] });
  p.on('game:state', (s) => (p.st = s));
  await new Promise((x) => p.emit('player:join', { pin, nick }, x));
  return p;
};
const a = await join('Dobrý'), b = await join('Chybující');
const send = async (ev, arg) => { host.emit(ev, arg); await w(350); };

// [odpověď dobrého, odpověď chybujícího, kontrola veřejné otázky]
const rounds = [
  ['12,4 cm', '12', (q) => q.unit === 'cm' && q.num === undefined],
  ['2(x + 3)', '2x+3', (q) => !q.expr],
  ['3/4', '6/8', () => true],
  [0.75, 1.25, (q) => q.line?.den === 4 && q.line.value === undefined],
  [[0, 2, 4, 5, 6, 7], [0, 1], (q) => q.frac?.parts === 8 && q.frac.num === undefined],
  [132, 45, (q) => q.angle && q.angle.value === undefined],
  [[[1, 1], [5, 1], [5, 4], [1, 4]], [[1, 1], [7, 1], [7, 3], [1, 3]], (q) => q.grid && q.grid.area === undefined],
  [[[9, 1], [7, 1], [9, 4]], [[9, 1], [7, 1]], (q) => q.grid?.given?.length === 3 && q.grid.points === undefined],
];
for (const [i, [good, bad, pub]] of rounds.entries()) {
  await send('host:next');
  if (host.st.phase === 'leaderboard') await send('host:next');
  const q = full.questions[i];
  ok(host.st.phase === 'question' && a.st.question?.id === q.id && pub(a.st.question), `${q.type}: žák dostal otázku bez řešení`);
  a.emit('player:answer', good); b.emit('player:answer', bad);
  await w(500);
  if (host.st.phase !== 'results') await send('host:close');
  ok(a.st.result?.correct === true && b.st.result?.correct === false, `${q.type} „${q.text}“: správně ${JSON.stringify(good)}, špatně ${JSON.stringify(bad)}`);
  ok(typeof a.st.solution?.math === 'string' && a.st.solution.math.length > 0, `${q.type}: řešení pro žáky „${a.st.solution?.math}“`);
  ok(host.st.stats?.fullyCorrect === 1 && host.st.stats.answered === 2, `${q.type}: projektor – 1 ze 2 správně`);
  if (q.type === 'numline' || q.type === 'angle') ok(host.st.stats.values?.length === 2, `${q.type}: projektor má hodnoty všech žáků`);
  if (q.type === 'grid' && q.grid.mode === 'mirror') ok(b.st.result.points > 0 && b.st.result.points < a.st.result.points, 'souměrnost: částečné body za 2 ze 3 vrcholů');
}
await send('host:next'); await send('host:next');
const sa = host.st.players.find((p) => p.nick === 'Dobrý')?.score;
ok(sa > 7000, `dobrý žák má body za všech 8 otázek (${sa})`);
await send('host:end'); await w(600);
const games = await j('/api/games');
const g = games.find((x) => x.title === 'Test matematika' && x.mode === 'quiz');
if (g) {
  const csv = await fetch(`${L}/api/games/${g.id}/csv`, { headers: { cookie } }).then((x) => x.text());
  ok(csv.includes('12,4 cm') && csv.includes('132°') && csv.includes('6/8'), 'CSV obsahuje čitelné odpovědi (12,4 cm; 132°)');
} else ok(false, 'hra je ve výsledcích');

// Domácí úkol
const hw = await j('/api/homework', { method: 'POST', body: JSON.stringify({ quizId, due: Date.now() + 86400_000, requireLogin: false }) });
const T = 'tok_mat_aaaaaaaaaaaaaaaaaaa';
const call = (p, body) => fetch(`${L}/api/hw/${hw.code}${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json());
await call('/start', { token: T, nick: 'Doma' });
const h1 = await call('/answer', { token: T, qid: full.questions[0].id, answer: '12.4' });
const h2 = await call('/answer', { token: T, qid: full.questions[5].id, answer: 90 });
ok(h1.correct && !h2.correct && h2.solution === '135° (± 5°)', `úkol: hodnocení a řešení („${h2.solution}“)`);

for (const s of [host, a, b]) s.close();
