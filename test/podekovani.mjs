// Test poděkování kolegovi za sdílený kvíz (běžící server na localhost:3000 s DEV_LOGIN).
const L = 'http://localhost:3000';
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const login = async (name) => {
  const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `name=${encodeURIComponent(name)}&role=teacher&return=/` });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  return (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' }, body: o.body && JSON.stringify(o.body) })
    .then(async (x) => ({ status: x.status, ...(await x.json()) }));
};
const autor = await login('Autorka Testová'), kolega = await login('Kolega Děkovný');
const q = { title: 'Test poděkování', shared: true, questions: [{ type: 'truefalse', text: 'Pravda?', answer: true }] };
const { id } = await autor('/api/quizzes', { method: 'POST', body: q });
const { id: soukromy } = await autor('/api/quizzes', { method: 'POST', body: { ...q, shared: false } });

ok((await autor(`/api/quizzes/${id}/thanks`, { method: 'POST', body: {} })).status === 400, 'autor nemůže poděkovat sám sobě');
ok((await kolega(`/api/quizzes/${soukromy}/thanks`, { method: 'POST', body: {} })).status === 404, 'nesdílenému kvízu poděkovat nejde');
const t1 = await kolega(`/api/quizzes/${id}/thanks`, { method: 'POST', body: { text: 'Díky, žáci si to užili!' } });
ok(t1.ok && t1.thanks === 1, 'kolega poděkuje se vzkazem');
const t2 = await kolega(`/api/quizzes/${id}/thanks`, { method: 'POST', body: { text: 'Díky moc!' } });
ok(t2.thanks === 1, 'opakované poděkování jen upraví vzkaz (počet zůstává 1)');

const sh = (await kolega('/api/quizzes')).shared.find((x) => x.id === id);
ok(sh.thanked === true && sh.thanks === 1 && sh.thanksNew === undefined, 'kolega vidí „poděkováno“ a počet, ne nepřečtená');
const own = await kolega(`/api/quizzes/${id}/thanks`);
ok(own.items.length === 0 && own.mine === 'Díky moc!', 'kolega nevidí cizí poděkování, jen svůj vzkaz');

let mine = (await autor('/api/quizzes')).mine.find((x) => x.id === id);
ok(mine.thanks === 1 && mine.thanksNew === 1, 'autor vidí 1 nové poděkování');
const list = await autor(`/api/quizzes/${id}/thanks`);
ok(list.items[0]?.name === 'Kolega Děkovný' && list.items[0].text === 'Díky moc!' && list.items[0].isNew, 'autor vidí jméno a vzkaz');
mine = (await autor('/api/quizzes')).mine.find((x) => x.id === id);
ok(mine.thanksNew === 0, 'po otevření už poděkování není nové');

await kolega(`/api/quizzes/${id}/thanks`, { method: 'DELETE' });
mine = (await autor('/api/quizzes')).mine.find((x) => x.id === id);
ok(mine.thanks === 0, 'poděkování lze vzít zpět');

await autor(`/api/quizzes/${id}`, { method: 'DELETE' });
await autor(`/api/quizzes/${soukromy}`, { method: 'DELETE' });
