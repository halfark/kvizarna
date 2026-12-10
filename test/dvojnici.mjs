// Test: špatná wifi nesmí vyrábět dvojníky žáků (běžící server na localhost:3000 s DEV_LOGIN).
// Telefon pošle připojení a spojení spadne dřív, než dorazí odpověď; další pokusy se stejným klíčem = stejný žák.
import { io } from 'socket.io-client';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const r = await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Dvojnik&role=teacher&return=/' });
const cookie = r.headers.get('set-cookie').split(';')[0];
const j = (p, o = {}) => fetch(L + p, { ...o, headers: { cookie, 'content-type': 'application/json' } }).then((x) => x.json());

const { id: quizId } = await j('/api/quizzes', { method: 'POST', body: JSON.stringify({ title: 'Test dvojníci',
  questions: [{ type: 'truefalse', text: 'Sníh je bílý.', answer: true }] }) });
const host = io(L, { extraHeaders: { cookie }, transports: ['websocket'] });
host.on('host:state', (s) => (host.st = s));
const { pin } = await new Promise((x) => host.emit('host:create', { quizId, mode: 'quiz' }, x));
const sock = () => io(L, { transports: ['websocket'], forceNew: true });
const connected = (s) => new Promise((x) => s.on('connect', x));

// 1) Žák odešle přezdívku a hned mu spadne spojení (odpověď serveru nedorazí). Zkusí to 5× za sebou.
const token = 'Tel3fonEmy_abcdefghij123';
for (let i = 0; i < 5; i++) {
  const s = sock(); await connected(s);
  s.emit('player:join', { pin, nick: 'Ema', token });
  await w(30);
  s.disconnect();
}
await w(400);
ok(host.st.players.filter((p) => p.nick.startsWith('Ema')).length === 1, `5 přerušených pokusů = 1 žák (${host.st.players.map((p) => p.nick).join(', ')})`);

// 2) Po obnovení wifi se telefon připojí jen s klíčem (bez přezdívky) a je to pořád Ema.
const back = sock(); await connected(back);
const res = await new Promise((x) => back.emit('player:join', { pin, token }, x));
await w(300);
ok(res?.ok && res.nick === 'Ema', `návrat se stejným klíčem: ${res?.nick}`);
ok(host.st.players.length === 1 && host.st.players[0].online, 'na projektoru 1 připojený žák');

// 3) Starý telefon bez klíče dostane klíč od serveru (zpětná kompatibilita).
const old = sock(); await connected(old);
const r2 = await new Promise((x) => old.emit('player:join', { pin, nick: 'Jakub' }, x));
ok(r2?.ok && r2.token?.length >= 16, 'bez klíče od telefonu přidělí klíč server');

// 4) Nesmyslný klíč se nepoužije.
const bad = sock(); await connected(bad);
const r3 = await new Promise((x) => bad.emit('player:join', { pin, nick: 'Tereza', token: 'x' }, x));
ok(r3?.ok && r3.token !== 'x', 'neplatný klíč server nahradí vlastním');

// 5) Odpojení žáci se nepočítají a učitel je může z čekárny odebrat.
old.disconnect(); bad.disconnect();
await w(400);
ok(host.st.players.filter((p) => p.online).length === 1 && host.st.players.length === 3, 'odpojení žáci zůstávají, ale nejsou online');
host.emit('host:pruneOffline'); await w(300);
ok(host.st.players.length === 1 && host.st.players[0].nick === 'Ema', 'tlačítko Odebrat odpojené nechá jen připojené');

// 6) Krátký odkaz /PIN otevře připojení s vyplněným PINem.
const link = await fetch(`${L}/${pin}`, { redirect: 'manual' });
ok(link.status === 302 && link.headers.get('location') === `/play.html?pin=${pin}`, `odkaz /${pin} → ${link.headers.get('location')}`);
const other = await fetch(`${L}/12345`, { redirect: 'manual' });
ok(other.status !== 302, 'jiný počet číslic není odkaz do hry');

host.emit('host:end'); await w(300);
await j(`/api/quizzes/${quizId}`, { method: 'DELETE' });
host.close(); back.close();
process.exit();
