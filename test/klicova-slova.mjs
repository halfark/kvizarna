// Test: klíčová slova kvízů – uložení, úprava, kopie, export a návrhy. (Běžící server na localhost:3000 s DEV_LOGIN.)
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Stitky&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, body: o.body && JSON.stringify(o.body), headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());
const questions = [{ type: 'truefalse', text: 'Sníh je bílý.', answer: true }];

const { id } = await j('/api/quizzes', { method: 'POST', body: { title: 'Test štítky', questions, tags: ['#Zlomky', 'opakování', 'zlomky', ' ', 'x'.repeat(50)] } });
let q = await j(`/api/quizzes/${id}`);
ok(JSON.stringify(q.tags) === JSON.stringify(['Zlomky', 'opakování', 'x'.repeat(30)]), `uložení vyčistí #, duplicity a délku (${q.tags})`);

await j(`/api/quizzes/${id}`, { method: 'PUT', body: { ...q, tags: 'Vánoce, písemka; Vánoce' } });
q = await j(`/api/quizzes/${id}`);
ok(JSON.stringify(q.tags) === JSON.stringify(['Vánoce', 'písemka']), `úprava v editoru (text s čárkami): ${q.tags}`);

await j(`/api/quizzes/${id}`, { method: 'PUT', body: { title: q.title, questions: q.questions, shared: true } });
q = await j(`/api/quizzes/${id}`);
ok(q.tags.length === 2, 'uložení bez pole tags klíčová slova nesmaže');

await j(`/api/quizzes/${id}`, { method: 'PATCH', body: { subject: 'Matematika' } });
q = await j(`/api/quizzes/${id}`);
ok(q.subject === 'Matematika' && q.tags.length === 2, 'přesun do složky klíčová slova zachová');
await j(`/api/quizzes/${id}`, { method: 'PATCH', body: { tags: ['zlomky'] } });
q = await j(`/api/quizzes/${id}`);
ok(JSON.stringify(q.tags) === '["zlomky"]', 'dialog Složka a klíčová slova je změní');

const list = await j('/api/quizzes');
ok(list.mine.find((x) => x.id === id)?.tags?.[0] === 'zlomky', 'seznam kvízů obsahuje klíčová slova');

const { id: copyId } = await j(`/api/quizzes/${id}/copy`, { method: 'POST' });
ok((await j(`/api/quizzes/${copyId}`)).tags?.[0] === 'zlomky', 'kopie převezme klíčová slova');
const exp = await j(`/api/quizzes/${id}/export`);
ok(exp.tags?.[0] === 'zlomky', 'export JSON obsahuje klíčová slova');

const tags = await j('/api/tags');
ok(tags.find((x) => x.tag === 'zlomky')?.n >= 2, `návrhy klíčových slov s počty (${tags.slice(0, 3).map((x) => `${x.tag}:${x.n}`).join(', ')})`);

for (const x of [id, copyId]) await j(`/api/quizzes/${x}`, { method: 'DELETE' });
