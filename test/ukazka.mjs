// Test: ukázkový kvíz se všemi typy otázek – nabídne se učiteli jednou, přijetím dostane vlastní kopii (bez duplicit).
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
async function login(name, role) {
  const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `name=${encodeURIComponent(name)}&role=${role}&return=/` });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const j = (p, o = {}) => fetch(L + '/api' + p, { method: o.method || (o.body ? 'POST' : 'GET'), body: o.body ? JSON.stringify(o.body) : undefined, headers: { cookie, 'content-type': 'application/json' } });
  return j;
}
const run = Date.now().toString(36);
const a = await login(`Ukazka Ucitel A ${run}`, 'teacher');
ok((await (await a('/me')).json()).demoOffered === false, 'nový učitel ukázku ještě nedostal nabídnutou');
const d1 = await (await a('/demo', { body: {} })).json();
ok(Number.isInteger(d1.id), 'přijetím vznikne kvíz v jeho účtu');
const q = await (await a(`/quizzes/${d1.id}`)).json();
const types = new Set(q.questions.map((x) => x.type));
ok(types.size === 11, `ukázka obsahuje všech 11 typů otázek (${types.size})`);
ok(q.questions.some((x) => x.media?.kind === 'youtube') && q.questions.some((x) => x.multi) && q.questions.every((x) => x.notes), 'je v ní video, více správných odpovědí a u každé otázky vysvětlení typu');
const imgs = [...new Set(q.questions.flatMap((x) => [x.media?.kind === 'image' ? x.media.url : null, ...(x.pairs || []).map((p) => p.left.img)]).filter(Boolean))];
ok((await Promise.all(imgs.map((u) => fetch(L + u).then((r) => r.ok)))).every(Boolean), `všechny obrázky ukázky se načtou (${imgs.length})`);
ok((await (await a('/me')).json()).demoOffered === true, 'příště se už sama nenabídne');
const d2 = await (await a('/demo', { body: {} })).json();
ok(d2.id === d1.id, 'opakované spuštění nevyrobí další kopii');
await a(`/quizzes/${d1.id}`, { method: 'DELETE' });
const d3 = await (await a('/demo', { body: {} })).json();
ok(d3.id !== d1.id, 'po smazání si ji může vytvořit znovu');
await a(`/quizzes/${d3.id}`, { method: 'DELETE' });

const b = await login(`Ukazka Ucitel B ${run}`, 'teacher');
ok((await b('/me/demo-offer', { body: {} })).ok && (await (await b('/me')).json()).demoOffered === true, '„Teď ne“ se zapamatuje');
const s = await login(`Ukazka Zak ${run}`, 'student');
ok((await s('/demo', { body: {} })).status === 403, 'žák si ukázku vytvořit nemůže (403)');
const page = await (await fetch(L + '/teacher.html', { headers: { cookie: (await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `name=Ukazka+C+${run}&role=teacher&return=/` })).headers.get('set-cookie').split(';')[0] } })).text();
ok(page.includes('id="btnDemo"'), 'v nabídce ＋ Vytvořit kvíz je položka Ukázkový kvíz');
