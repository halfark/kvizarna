// Test: doplňování do textu, třídění, popisky na obrázek, škála, kreslení a myšlenková mapa po jednom slově.
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Typar&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());
const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const questions = [
  { type: 'wordcloud', text: 'Léto', maxWords: 3 },
  { type: 'cloze', text: 'Doplň', cloze: { text: 'Ps[i|y] štěkal[i|y] na [kočku/kocoura].' } },
  { type: 'sort', text: 'Roztřiď', sort: { groups: [{ name: 'Savci', items: ['pes', 'velryba'] }, { name: 'Ptáci', items: ['kos', 'sova'] }] } },
  { type: 'label', text: 'Popiš', media: { kind: 'image', url: '/img/logo-skoly.jpg' }, label: { marks: [{ x: 20, y: 30, text: 'hlava' }, { x: 60, y: 70, text: 'ocas' }], extra: ['křídlo'] } },
  { type: 'scale', text: 'Jak tě to bavilo?', scale: { kind: 'stars' } },
  { type: 'draw', text: 'Nakresli slunce' },
];
const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test další typy', questions }) });
const full = await j(`/api/quizzes/${quizId}`);
ok(full.questions[1].cloze.gaps.length === 3 && full.questions[1].cloze.gaps[0].options.length === 2, 'doplňování: 3 mezery, první s nabídkou');
ok(full.questions[4].points === 'none' && full.questions[5].points === 'none', 'škála a kreslení jsou bez bodů');

const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const { pin } = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz' }, x));
const join = async (nick) => {
  const p = io(L, { transports: ['websocket'] });
  p.on('game:state', (s) => (p.st = s));
  await new Promise((x) => p.emit('player:join', { pin, nick }, x));
  return p;
};
const a = await join('Anna'), b = await join('Bára');
const send = async (ev, arg) => { host.emit(ev, arg); await w(350); };
const answer = (p, v) => new Promise((x) => p.emit('player:answer', v, x));
const next = async () => { await send('host:next'); if (host.st.phase === 'leaderboard') await send('host:next'); };

// --- Myšlenková mapa po slovech ---
await next();
ok(a.st.question.type === 'wordcloud' && Array.isArray(a.st.myWords) && !a.st.answered, 'mapa: žák zatím nic neposlal');
ok((await answer(a, ['moře'])).ok, 'mapa: 1. slovo');
ok((await answer(a, ['Moře'])).error === 'dup', 'mapa: stejné slovo podruhé odmítnuto');
await answer(a, ['slunce']); await w(300);
ok(a.st.answered === false && a.st.myWords?.length === 2 && host.st.phase === 'question', 'mapa: po 2 ze 3 slov může psát dál');
await answer(a, ['tábor']); await answer(b, ['moře']); await w(300);
ok(a.st.answered === true && host.st.stats.words.find((x) => x.text === 'moře')?.count === 2, 'mapa: 3. slovo uzavře odpovídání, „moře“ 2×');
await send('host:close');

// --- Doplňování ---
await next();
const cz = a.st.question.cloze;
ok(cz.filter((x) => typeof x !== 'string').length === 3 && !JSON.stringify(a.st.question).includes('kocoura'), 'doplňování: žák vidí mezery bez řešení');
await answer(a, ['i', 'i', 'Kocoura']); await answer(b, ['y', 'y', 'kocka']); await w(700);
if (host.st.phase !== 'results') await send('host:close');
ok(a.st.result.correct && !b.st.result.correct && b.st.result.points === 0, 'doplňování: Anna vše správně, Bára nic (diakritika se posuzuje)');
ok(host.st.stats.gapCorrect?.join() === '1,1,1', 'doplňování: projektor má úspěšnost každé mezery');

// --- Třídění ---
await next();
const items = a.st.question.sort.items;
const good = []; for (const it of items) good[it.i] = ['pes', 'velryba'].includes(it.text) ? 0 : 1;
const half = good.map((g, i) => (i < 2 ? g : 1 - g));
await answer(a, good); await answer(b, half); await w(700);
if (host.st.phase !== 'results') await send('host:close');
ok(a.st.result.correct && b.st.result.points > 0 && b.st.result.points < a.st.result.points, `třídění: plné body / poloviční (${b.st.result.points})`);

// --- Popisky ---
await next();
const labels = a.st.question.label.labels;
const li = (t) => labels.find((l) => l.text === t).i;
await answer(a, [li('hlava'), li('ocas')]); await answer(b, [li('křídlo'), li('ocas')]); await w(700);
if (host.st.phase !== 'results') await send('host:close');
ok(a.st.result.correct && !b.st.result.correct && host.st.stats.markCorrect?.join() === '1,2', 'popisky: hodnocení po značkách');

// --- Škála ---
await next();
await answer(a, 5); await answer(b, 3); await w(700);
if (host.st.phase !== 'results') await send('host:close');
ok(host.st.stats.avg === 4 && host.st.stats.counts.join() === '0,0,1,0,1' && a.st.result.points === 0, 'škála: průměr 4, histogram, bez bodů');

// --- Kreslení ---
await next();
ok(!(await answer(a, 'data:text/html;base64,AAAA')).ok, 'kreslení: jiný než obrázek odmítnut');
await answer(a, IMG); await w(400);
ok(host.st.stats.drawings?.length === 1 && !JSON.stringify(host.st).includes('base64'), 'kreslení: projektor má seznam kreseb bez dat');
const got = await new Promise((x) => host.emit('host:drawings', { qid: full.questions[5].id, ids: [host.st.stats.drawings[0].id] }, x));
ok(Object.values(got)[0] === IMG, 'kreslení: projektor si kresbu stáhne');
await answer(b, IMG); await w(700);
await send('host:end'); await w(600);

const games = await j('/api/games');
const g = games.find((x) => x.title === 'Test další typy' && x.mode === 'quiz');
const csv = await fetch(`${L}/api/games/${g.id}/csv`, { headers: { cookie } }).then((x) => x.text());
ok(csv.includes('[kresba]') && !csv.includes('base64') && csv.includes('Savci: pes, velryba'), 'CSV: kresba jen jako značka, třídění čitelně');

// Domácí úkol (doplňování, třídění)
const hw = await j('/api/homework', { method: 'POST', body: JSON.stringify({ quizId, due: Date.now() + 86400_000, requireLogin: false }) });
const T = 'tok_typy_aaaaaaaaaaaaaaaaaa';
const call = (p, body) => fetch(`${L}/api/hw/${hw.code}${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json());
const st = await call('/start', { token: T, nick: 'Doma' });
ok(st.questions?.some((q) => q.type === 'cloze') && !st.questions.some((q) => q.type === 'draw'), 'úkol: doplňování ano, kreslení ne');
const h = await call('/answer', { token: T, qid: full.questions[1].id, answer: ['y', 'i', 'kočku'] });
ok(!h.correct && h.points > 0 && h.solution === 'Psi štěkali na kočku.', `úkol: částečně správně, řešení „${h.solution}“`);

for (const s of [host, a, b]) s.close();
