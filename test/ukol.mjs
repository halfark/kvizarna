// Test: domácí úkol, rozbor hry s opakovacím kvízem, banka otázek, upozornění na sebehodnocení, kontrola médií a tisk.
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const login = async (name, role) => (await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `name=${name}&role=${role}&return=/` })).headers.get('set-cookie').split(';')[0];
const call = (cookie, path, body, method) => fetch(L + '/api' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  .then(async (r) => { const j = await r.json().catch(() => ({})); return Array.isArray(j) ? Object.assign(j, { status: r.status }) : { status: r.status, ...j }; });

const teacher = await login('UkolUcitel', 'teacher');
const other = await login('UkolKolega', 'teacher');
const quiz = await call(teacher, '/quizzes', { title: 'Test úkol – fotosyntéza', shared: true, subject: 'Přírodopis', questions: [
  { type: 'slide', text: 'Úvod', body: 'Rostliny vyrábějí cukr.' },
  { type: 'choice', text: 'Co rostlina potřebuje k fotosyntéze?', options: [{ text: 'Světlo', correct: true }, { text: 'Tmu' }] },
  { type: 'truefalse', text: 'Kyslík je produkt fotosyntézy.', options: [{ text: 'Pravda', correct: true }, { text: 'Nepravda' }] },
  { type: 'text', text: 'Zelené barvivo rostlin je…', accepted: ['chlorofyl'] },
  { type: 'order', text: 'Seřaď', items: ['A', 'B', 'C'] },
  { type: 'poll', text: 'Bavilo tě to?', options: [{ text: 'Ano' }, { text: 'Ne' }] },
] });
const full = await call(teacher, `/quizzes/${quiz.id}`);
const qid = (type) => full.questions.find((q) => q.type === type).id;

// --- Úkol ---
ok((await call(teacher, '/homework', { quizId: quiz.id, due: Date.now() + 60_000 })).status === 400, 'termín za minutu je odmítnut');
const hw = await call(teacher, '/homework', { quizId: quiz.id, due: Date.now() + 86400_000, requireLogin: false });
ok(/\/ukol\/\w{8}$/.test(hw.url || ''), `úkol zadán (${hw.url})`);
const r302 = await fetch(L + `/ukol/${hw.code}`, { redirect: 'manual' });
ok(r302.status === 302 && r302.headers.get('location') === `/ukol.html?c=${hw.code}`, 'krátký odkaz vede na stránku úkolu');
const info = await call(null, `/hw/${hw.code}?t=tok_ukol_aaaaaaaaaaaaaaaa`);
ok(info.open && info.count === 5 && !info.attempt, 'žák vidí úkol (5 položek – anketa vynechána)');
ok((await call(null, `/hw/${hw.code}/start`, { token: 'tok_ukol_aaaaaaaaaaaaaaaa', nick: '' })).code === 'nick_required', 'bez jména začít nejde');
const st = await call(null, `/hw/${hw.code}/start`, { token: 'tok_ukol_aaaaaaaaaaaaaaaa', nick: 'Anička' });
ok(st.questions?.length === 5 && !JSON.stringify(st.questions).includes('"correct"'), 'otázky přijdou bez správných odpovědí');
const a1 = await call(null, `/hw/${hw.code}/answer`, { token: 'tok_ukol_aaaaaaaaaaaaaaaa', qid: qid('choice'), answer: 0 });
ok(a1.correct && a1.points === 1000, 'správná odpověď: +1000 b.');
const a2 = await call(null, `/hw/${hw.code}/answer`, { token: 'tok_ukol_aaaaaaaaaaaaaaaa', qid: qid('text'), answer: 'chlorofil' });
ok(a2.correct, 'překlep v napsané odpovědi se toleruje');
const a3 = await call(null, `/hw/${hw.code}/answer`, { token: 'tok_ukol_aaaaaaaaaaaaaaaa', qid: qid('truefalse'), answer: 1 });
ok(!a3.correct && a3.solution === 'Pravda', 'špatná odpověď ukáže správné řešení');
ok((await call(null, `/hw/${hw.code}/answer`, { token: 'tok_ukol_aaaaaaaaaaaaaaaa', qid: qid('choice'), answer: 0 })).status === 409, 'na stejnou otázku nejde odpovědět dvakrát');
const fin = await call(null, `/hw/${hw.code}/finish`, { token: 'tok_ukol_aaaaaaaaaaaaaaaa' });
ok(fin.finished && fin.correct === 2 && fin.total === 4 && fin.pct === 50, `odevzdáno: ${fin.correct}/${fin.total} (${fin.pct} %)`);
ok((await call(null, `/hw/${hw.code}/answer`, { token: 'tok_ukol_aaaaaaaaaaaaaaaa', qid: qid('order'), answer: [0, 1, 2] })).code === 'hw_done', 'po odevzdání už odpovídat nejde');
// Přihlášený žák (do pokroku)
const kid = await login('UkolZak', 'student');
await call(kid, `/hw/${hw.code}/start`, { token: 'tok_ukol_bbbbbbbbbbbbbbbb' });
for (const [t, ans] of [['choice', 0], ['truefalse', 0], ['text', 'chlorofyl'], ['order', [0, 1, 2]]]) await call(kid, `/hw/${hw.code}/answer`, { token: 'tok_ukol_bbbbbbbbbbbbbbbb', qid: qid(t), answer: ans });
await call(kid, `/hw/${hw.code}/finish`, { token: 'tok_ukol_bbbbbbbbbbbbbbbb' });
const prog = await call(kid, '/progress');
ok((prog.games || []).some((g) => g.mode === 'homework'), 'přihlášenému žákovi se úkol zapsal do Můj pokrok');
const games = await call(teacher, '/games');
const g = (Array.isArray(games) ? games : []).find((x) => x.id === hw.gameId);
ok(g?.mode === 'homework' && g.players === 2, 'úkol je ve Výsledcích her se 2 žáky');
ok((await call(other, `/homework/${hw.gameId}`)).status === 404, 'kolega cizí úkol nespravuje');
await call(teacher, `/homework/${hw.gameId}`, { close: true }, 'PUT');
ok((await call(null, `/hw/${hw.code}/start`, { token: 'tok_ukol_cccccccccccccccc', nick: 'Pozdní' })).code === 'hw_closed', 'po uzavření nový žák nezačne');
const csv = await fetch(L + `/api/games/${hw.gameId}/csv`, { headers: { cookie: teacher } }).then((x) => x.text());
ok(csv.includes('Anička') && csv.includes('UkolZak'), 'CSV obsahuje oba žáky');

// --- Rozbor a opakovací kvíz ---
const an = await call(teacher, `/games/${hw.gameId}/analysis`);
const tf = an.questions?.find((q) => q.type === 'truefalse');
ok(an.questions?.length === 4 && tf?.pct === 50 && tf.canRepeat, 'rozbor: pravda/nepravda 50 %');
const rep = await call(teacher, `/games/${hw.gameId}/repeat`, { ids: [tf.id] });
const repQuiz = await call(teacher, `/quizzes/${rep.id}`);
ok(rep.count === 1 && repQuiz.title.startsWith('Opakování') && repQuiz.questions[0].text === 'Kyslík je produkt fotosyntézy.', 'opakovací kvíz s vybranou otázkou');
ok((await call(other, `/games/${hw.gameId}/analysis`)).status === 404, 'kolega rozbor cizí hry nevidí');

// --- Banka otázek ---
const bank = await call(other, '/question-bank?q=fotosynt');
ok(Array.isArray(bank) && bank.some((b) => b.quizId === quiz.id && b.question.type === 'choice'), 'kolega najde otázku ve sdíleném kvízu');
ok(!(await call(other, '/question-bank?q=Kyslik')).some?.((b) => b.quizId === rep.id), 'nesdílený kvíz v bance není');

// --- Tisk ---
ok((await fetch(L + `/print.html?id=${quiz.id}`, { headers: { cookie: teacher }, redirect: 'manual' })).status === 200, 'stránka tisku se učiteli otevře');
ok((await fetch(L + `/print.html?id=${quiz.id}`, { redirect: 'manual' })).status === 302, 'bez přihlášení tisk přesměruje na přihlášení');

// --- Kontrola médií ---
const admin = await login('UkolSpravce', 'admin');
const mq = await call(teacher, '/quizzes', { title: 'Test média', questions: [
  { type: 'choice', text: 'Obrázek chybí', media: { kind: 'image', url: '/uploads/neexistuje-123.png' }, options: [{ text: 'a', correct: true }, { text: 'b' }] },
  { type: 'choice', text: 'Obrázek je', media: { kind: 'image', url: '/img/logo-skoly.jpg' }, options: [{ text: 'a', correct: true }, { text: 'b' }] }] });
ok((await call(teacher, '/admin/media-check')).status === 403, 'kontrolu médií spustí jen správce');
const mc = await call(admin, '/admin/media-check');
const mine = (mc.broken || []).filter((b) => b.quizId === mq.id);
ok(mine.length === 1 && mine[0].url.includes('neexistuje') && mine[0].q === 1, 'kontrola najde chybějící obrázek (a existující ne)');

// Úklid
for (const id of [quiz.id, rep.id, mq.id]) await call(teacher, `/quizzes/${id}`, null, 'DELETE');
setTimeout(() => process.exit(), 100);
