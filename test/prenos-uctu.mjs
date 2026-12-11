// Test: správce přenese kvízy a hry z jednoho účtu na jiný (např. z místního na školní Microsoft); úvodní stránka ukazuje verzi a logo.
import fs from 'node:fs';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
async function login(name, role) {
  const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `name=${encodeURIComponent(name)}&role=${role}&return=/` });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  return { cookie, j: (p, o = {}) => fetch(L + '/api' + p, { method: o.body ? 'POST' : 'GET', ...o, body: o.body ? JSON.stringify(o.body) : undefined, headers: { cookie, 'content-type': 'application/json' } }) };
}
const run = Date.now().toString(36);
const from = await login(`Prenos Stary ${run}`, 'teacher');
const to = await login(`Prenos Novy ${run}`, 'student');
const admin = await login('Prenos Spravce', 'admin');
const title = `Test přenosu ${run}`;
const { id: quizId } = await (await from.j('/quizzes', { body: { title, questions: [{ type: 'choice', text: '1 + 1?', options: [{ text: '2', correct: true }, { text: '3' }] }] } })).json();

ok((await from.j('/admin/users/1/transfer', { body: { to: 2 } })).status === 403, 'učitel přenos spustit nemůže (403)');
const users = await (await admin.j('/admin/users')).json();
const uFrom = users.find((u) => u.name === `Prenos Stary ${run}`), uTo = users.find((u) => u.name === `Prenos Novy ${run}`);
ok(uFrom?.quizzes === 1 && uTo?.quizzes === 0, `seznam uživatelů ukazuje počet kvízů (${uFrom?.quizzes} / ${uTo?.quizzes})`);
ok((await admin.j(`/admin/users/${uFrom.id}/transfer`, { body: { to: uFrom.id } })).status === 400, 'přenos na tentýž účet se odmítne');
const r = await (await admin.j(`/admin/users/${uFrom.id}/transfer`, { body: { to: uTo.id } })).json();
ok(r.ok && r.quizzes === 1, `přeneseno kvízů: ${r.quizzes}`);
const after = await (await admin.j('/admin/users')).json();
const aFrom = after.find((u) => u.id === uFrom.id), aTo = after.find((u) => u.id === uTo.id);
ok(aFrom.quizzes === 0 && aTo.quizzes === 1, 'kvíz teď patří novému účtu');
ok(aTo.role === 'teacher', `nový účet dostal vyšší roli (${aTo.role})`);
const mine = await (await to.j('/quizzes')).json();
ok(mine.mine.some((q) => q.id === quizId), 'nový účet vidí kvíz mezi svými');
await to.j('/quizzes/' + quizId, { method: 'DELETE' });

const home = await (await fetch(L + '/')).text();
const version = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version;
ok(home.includes(`Verze ${version}`), `úvodní stránka ukazuje verzi ${version}`);
ok(home.includes('/img/logo-skoly.jpg') && (await fetch(L + '/img/logo-skoly.jpg')).ok, 'úvodní stránka ukazuje logo školy');
setTimeout(() => process.exit(), 100);
