// Test: průvodce pro učitele se nabídne jen při prvním přihlášení; po zavření se zapamatuje.
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
async function login(name, role) {
  const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `name=${encodeURIComponent(name)}&role=${role}&return=/` });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const j = (p, o = {}) => fetch(L + '/api' + p, { method: o.body ? 'POST' : 'GET', body: o.body ? JSON.stringify(o.body) : undefined, headers: { cookie, 'content-type': 'application/json' } });
  j.cookie = cookie;
  return j;
}
const run = Date.now().toString(36);
const teacher = await login(`Pruvodce Ucitel ${run}`, 'teacher');
ok((await (await teacher('/me')).json()).guideSeen === false, 'nový učitel průvodce ještě neviděl');
ok((await teacher('/me/guide', { body: {} })).ok, 'zavření průvodce se uloží');
ok((await (await teacher('/me')).json()).guideSeen === true, 'příště se průvodce sám nenabídne');
const again = await login(`Pruvodce Ucitel ${run}`, 'teacher');
ok((await (await again('/me')).json()).guideSeen === true, 'platí i po novém přihlášení');
const student = await login(`Pruvodce Zak ${run}`, 'student');
ok((await student('/me/guide', { body: {} })).status === 403, 'žák si průvodce učitele označit nemůže (403)');
const page = await (await fetch(L + '/teacher.html', { headers: { cookie: teacher.cookie } })).text();
ok(page.includes('id="btnGuide"') && (await fetch(L + '/js/guide.js')).ok, 'na stránce učitele je tlačítko ❓ Průvodce');
// Nepřihlášený učitel se má dostat na přihlášení (ne na prázdnou stránku) – i přes adresu bez „.html“.
for (const p of ['/teacher.html', '/teacher', '/editor', '/host.html']) {
  const r = await fetch(L + p, { redirect: 'manual' });
  ok(r.status === 302 && /\/auth\/login/.test(r.headers.get('location') || ''), `${p} bez přihlášení → přihlášení`);
}
const sw = await (await fetch(L + '/sw.js')).text();
ok(/teacher\|editor\|host/.test(sw), 'service worker stránky učitele neukládá');
