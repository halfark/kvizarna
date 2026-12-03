// Test fotobanky Wikimedia Commons (běžící server na localhost:3000 s DEV_LOGIN, server potřebuje internet):
// hledání, stažení obrázku k nám, uložení autora a licence u otázky, odmítnutí podvržených názvů.
const L = 'http://localhost:3000';
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Fotobanka&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then(async (x) => ({ status: x.status, ...(await x.json()) }));

const s = await j('/api/images/commons?q=owl');
ok(s.status === 200 && s.items.length > 5, `hledání „owl“: ${s.items.length} obrázků, další stránka od ${s.next}`);
const first = s.items[0];
ok(first.thumb?.startsWith('https://') && first.credit.author && first.credit.license && first.credit.source === 'Wikimedia Commons', `údaje: ${first.name} – ${first.credit.author}, ${first.credit.license}`);
const p2 = await j(`/api/images/commons?q=owl&offset=${s.next}`);
ok(p2.items.length > 0 && p2.items[0].title !== first.title, 'druhá stránka výsledků');

const imp = await j('/api/images/commons', { method: 'POST', body: JSON.stringify({ title: first.title }) });
ok(imp.status === 200 && imp.url?.startsWith('/uploads/') && imp.credit?.link?.startsWith('https://commons.wikimedia.org/'), `stažení: ${imp.url}`);
const img = await fetch(L + imp.url);
ok(img.ok && /^image\//.test(img.headers.get('content-type')) && Number(img.headers.get('content-length')) > 1000, `obrázek je na našem serveru (${img.headers.get('content-type')}, ${img.headers.get('content-length')} B)`);

for (const bad of ['../../etc/passwd', 'https://evil.example/x.jpg', 'File:Neexistuje-kvizarna-test-123456.jpg']) {
  const x = await j('/api/images/commons', { method: 'POST', body: JSON.stringify({ title: bad }) });
  ok(x.status === 400, `odmítnuto: ${bad} → ${x.error}`);
}

const { id } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test fotobanky',
  questions: [{ type: 'choice', text: 'Co je na obrázku?', media: { kind: 'image', url: imp.url, credit: imp.credit }, options: [{ text: 'sova', correct: true }, { text: 'kos' }] }] }) });
const q = (await j(`/api/quizzes/${id}`)).questions[0];
ok(q.media.credit?.author === imp.credit.author && q.media.credit.license === imp.credit.license, `u otázky uložen autor: ${q.media.credit?.author}, ${q.media.credit?.license}`);
await j(`/api/quizzes/${id}`, { method: 'DELETE' });

// Animované GIFy: hledání jen GIFů, stažení v původní podobě (zůstane animovaný), příliš velký GIF odmítnut.
const g = await j('/api/images/commons?q=cat&gif=1');
ok(g.status === 200 && g.items.length > 0 && g.items.every((x) => x.gif), `hledání GIFů „cat“: ${g.items.length}, všechny GIF`);
const small = g.items.find((x) => x.size < 2 * 1048576);
const big = g.items.find((x) => x.size > 8 * 1048576) || (await j('/api/images/commons?q=cat&gif=1&offset=24')).items.find((x) => x.size > 8 * 1048576);
const gi = await j('/api/images/commons', { method: 'POST', body: JSON.stringify({ title: small.title }) });
const gf = await fetch(L + gi.url);
const head = Buffer.from(await gf.arrayBuffer());
ok(gi.url?.endsWith('.gif') && head.subarray(0, 3).toString() === 'GIF' && head.length === small.size, `GIF stažen v původní podobě (${head.length} B, ${small.title})`);
if (big) {
  const x = await j('/api/images/commons', { method: 'POST', body: JSON.stringify({ title: big.title }) });
  ok(x.status === 400 && /příliš velký/.test(x.error), `velký GIF odmítnut: ${x.error}`);
} else console.log('– velký GIF ve výsledcích nebyl, kontrola limitu přeskočena');
