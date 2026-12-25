// Test: rozehrané hry přežijí restart serveru (řádné vypnutí i pád). Spouští si vlastní server s prázdnou databází.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';
const PORT = 3977, L = `http://localhost:${PORT}`;
const w = (ms) => new Promise((x) => setTimeout(x, ms));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kvizarna-restart-'));
// Windows neumí poslat SIGTERM – server ho dostane přes zprávu, obsluha je stejná jako v Dockeru.
const hook = `data:text/javascript,${encodeURIComponent("process.on('message', (m) => m === 'stop' && process.emit('SIGTERM'));")}`;
let srv, log = '';
async function start() {
  srv = spawn(process.execPath, ['--import', hook, 'server/index.js'], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, DEV_LOGIN: 'true', SESSION_SECRET: 'jen-pro-test', PUBLIC_URL: L, BACKUP_KEEP: '0', NODE_ENV: '' } });
  srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 100; i++) { try { if ((await fetch(L + '/healthz')).ok) return; } catch {} await w(100); }
  throw new Error('server nenaběhl:\n' + log);
}
const socks = [];
// Po vypnutí se stav na klientech vymaže – testy pak vidí jen to, co poslal nově spuštěný server.
const stop = async (hard) => {
  await new Promise((x) => { srv.once('exit', x); hard ? srv.kill('SIGKILL') : srv.send('stop'); });
  await until(() => socks.every((s) => !s.connected));
  for (const s of socks) s.st = null;
};
const until = async (f, ms = 9000) => { for (const end = Date.now() + ms; Date.now() < end; await w(50)) { try { const v = f(); if (v) return v; } catch {} } return null; };

let cookie;
const j = (p, body, method) => fetch(L + p, { method: method || (body ? 'POST' : 'GET'), headers: { cookie, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then((x) => x.json());
// Stejné chování jako stránky: po obnovení spojení se samy přihlásí zpět.
async function hostGame(opts) {
  const h = io(L, { extraHeaders: { cookie }, transports: ['websocket'], forceNew: true, reconnectionDelayMax: 500 });
  socks.push(h);
  h.on('host:state', (s) => (h.st = s));
  h.pin = (await new Promise((x) => h.emit('host:create', opts, x))).pin;
  h.io.on('reconnect', () => { h.emit('host:attach', { pin: h.pin }, () => {}); });
  return h;
}
async function kid(pin, nick) {
  const s = io(L, { transports: ['websocket'], forceNew: true, reconnectionDelayMax: 500 });
  socks.push(s);
  const join = () => new Promise((x) => s.emit('player:join', { pin, nick, token: `Token_rst_${nick}_abcdefghijkl` }, x));
  s.on('game:state', (d) => (s.st = d));
  s.on('snow:w', (d) => (s.w = d));
  await join();
  s.io.on('reconnect', () => join());
  return s;
}
const close = (...list) => list.forEach((s) => s.close());

try {
  await start();
  cookie = (await fetch(L + '/auth/dev', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Restart&role=teacher&return=/' })).headers.get('set-cookie').split(';')[0];
  const tf = (text) => ({ type: 'truefalse', text, answer: true, time: 20 });
  const { id: quizId } = await j('/api/quizzes', { title: 'Restart', questions: [tf('Jedna'), tf('Dvě'),
    { type: 'match', text: 'Spoj', time: 30, pairs: ['a', 'b', 'c', 'd'].map((x) => ({ left: { text: x }, right: { text: x.toUpperCase() } })) },
    { type: 'wordcloud', text: 'Slova', maxWords: 2 }, { type: 'open', text: 'Názor', maxAnswers: 2, allowVotes: true, showNames: true }] });

  // --- Kvíz s časem, řádné vypnutí uprostřed otázky ---
  const h = await hostGame({ quizId, mode: 'quiz', teams: 2, qa: true });
  const [a, b] = [await kid(h.pin, 'Ada'), await kid(h.pin, 'Bob')];
  h.emit('host:next');
  await until(() => a.st.phase === 'question');
  a.emit('player:answer', 0); b.emit('player:answer', 1);
  await until(() => h.st.phase === 'results');
  const score = a.st.score, team = a.st.team;
  h.emit('host:next'); await until(() => h.st.phase === 'leaderboard'); h.emit('host:next');
  await until(() => a.st.phase === 'question' && a.st.index === 1);
  a.emit('player:answer', 0);
  await until(() => h.st.players.find((p) => p.nick === 'Ada').answered);
  const left = h.st.endsAt - Date.now();
  await stop(); await w(1500); await start();
  await until(() => h.st && a.st && b.st);
  ok(h.st?.phase === 'question' && h.st.index === 1 && h.st.pin === h.pin, 'řádné vypnutí: projektor je zpět ve stejné otázce pod stejným PINem');
  ok(a.st?.answered && a.st.myAnswer === 0 && a.st.team === team && b.st?.answered === false, 'žáci jsou zpět, odeslaná odpověď i tým zůstaly');
  const left2 = h.st.endsAt - Date.now();
  ok(left2 > left - 4000 && left2 <= 20100, `čas výpadku se nepočítá (před ${Math.round(left / 1000)} s, po ${Math.round(left2 / 1000)} s)`);
  await w(800);
  ok(h.st.phase === 'question', 'otázka neskončila dřív, než odpověděli všichni');
  b.emit('player:answer', 0);
  ok(await until(() => h.st.phase === 'results'), 'po odpovědi posledního žáka se otázka ukončí');
  const pts = a.st.score - score, bob = b.st.score;
  ok(pts > 500 && pts <= 1000 && bob > 0 && bob <= 1000, `body jsou správně (${pts} a ${bob})`);
  ok(h.st.nextAt > Date.now(), 'běží odpočet k dalšímu kroku');

  // --- Pád serveru (bez uložení při vypnutí) ve výsledcích, pak spojování se zamíchaným pořadím ---
  await w(1300); await stop(true); await start();
  await until(() => h.st && a.st);
  ok(['results', 'leaderboard'].includes(h.st.phase) && a.st.score === score + pts, 'pád serveru: body zůstaly');
  ok(await until(() => h.st.phase === 'question' && h.st.index === 2, 20000), 'kvíz pokračuje sám další otázkou');
  const order = JSON.stringify([h.st.matchOrder, a.st.question.right]);
  await w(1300); await stop(true); await start();
  await until(() => h.st && a.st);
  ok(JSON.stringify([h.st.matchOrder, a.st.question?.right]) === order, 'spojování má po restartu stejné pořadí');
  h.emit('host:manual', true); await w(200);
  h.emit('host:next'); await until(() => h.st.phase === 'results'); h.emit('host:next'); await until(() => h.st.phase === 'leaderboard'); h.emit('host:next');
  await until(() => a.st.question?.type === 'wordcloud');
  a.emit('player:answer', 'jaro'); a.emit('player:ask', 'Bude to v testu?', () => {}); await w(300);
  h.emit('host:cloudWord', { key: 'jaro', hidden: true }); await w(400);
  await stop(); await start(); await until(() => h.st && a.st);
  ok(h.st.stats.words[0]?.hidden === true && a.st.myWords[0] === 'jaro' && h.st.qa.items.length === 1, 'myšlenková mapa, skryté slovo i dotaz žáka zůstaly');
  h.emit('host:next'); await until(() => h.st.phase === 'results'); h.emit('host:next');
  if (await until(() => h.st.phase === 'leaderboard', 800)) h.emit('host:next');
  await until(() => a.st.question?.type === 'open');
  a.emit('player:answer', 'Líbí se mi to'); await until(() => h.st.stats.posts.length);
  b.emit('player:vote', h.st.stats.posts[0].id); await until(() => h.st.stats.posts[0].votes === 1);
  await stop(); await start(); await until(() => h.st && b.st);
  ok(h.st.stats.posts[0]?.votes === 1 && b.st.board.posts[0]?.voted, 'otevřená otázka: příspěvek i hlas zůstaly');
  b.emit('player:vote', h.st.stats.posts[0].id);
  ok(await until(() => h.st.stats.posts[0].votes === 0), 'hlas jde i po restartu vzít zpět');
  h.emit('host:end'); await until(() => a.st.phase === 'end');
  await stop(); await start(); await until(() => h.st);
  ok(h.st.phase === 'end' && h.st.ranking?.length === 2, 'konec hry s pořadím je po restartu pořád vidět');
  const next = await new Promise((x) => h.emit('host:create', { quizId, mode: 'quiz', continuePin: h.pin }, x));
  ok(next.pin === h.pin && await until(() => a.st?.phase === 'lobby' && b.st?.phase === 'lobby'), 'po restartu jde se stejnými žáky pokračovat dalším kvízem');
  const late = await new Promise((x) => { const s = io(L, { transports: ['websocket'], forceNew: true }); s.emit('player:join', { pin: h.pin, nick: 'Nový', token: 'Token_rst_novy_abcdefghijkl' }, (r) => { s.close(); x(r); }); });
  ok(late.ok, 'nový žák se může připojit');
  h.emit('host:end'); await w(200); close(h, a, b);

  // --- Koulovaná, rybaření, kavárna ---
  for (const mode of ['snow', 'fish', 'cafe']) {
    const g = await hostGame({ quizId, mode, teams: 2, minutes: 3, ctf: true });
    const ks = [await kid(g.pin, `${mode}A`), await kid(g.pin, `${mode}B`)];
    g.emit('host:next'); await until(() => ks[0].st.phase === 'play');
    const pre = mode === 'snow' ? 'snow' : 'mg';
    if (mode === 'fish') await new Promise((x) => ks[0].emit('mg:act', { a: 'water', w: 'pond' }, x));
    const ask = () => new Promise((x) => ks[0].emit(`${pre}:question`, null, x));
    let q = (await ask()).question;
    // Koulovaná s vlajkami: u vlastní vlajky se odpovídat nedá – tam stačí, že hra běží.
    if (q) await new Promise((x) => ks[0].emit(`${pre}:answer`, { id: q.id, answer: q.type === 'match' ? [0, 1, 2, 3] : 0 }, x));
    await w(1300);
    const before = ks[0].st, end = g.st[mode === 'snow' ? 'snow' : 'mini'].endsAt - Date.now();
    await stop(mode === 'cafe'); await w(700); await start();
    await until(() => g.st && ks.every((k) => k.st));
    const box = mode === 'snow' ? 'snow' : 'mini';
    const end2 = g.st[box].endsAt - Date.now();
    ok(g.st.phase === 'play' && end2 > end - 4000 && end2 < end + 6000, `${mode}: hra běží dál se správným časem`);
    ok(ks[0].st.score === before.score && ks[0].st[box].correct === before[box].correct, `${mode}: body a odpovědi zůstaly`);
    if (mode === 'snow') {
      ks[0].w = null;
      ok(await until(() => ks[0].w?.p.length === 2), 'snow: hráči jsou na mapě a polohy se posílají');
      const t = await new Promise((x) => ks[0].emit('snow:throw', { r: 0, p: 0.2 }, x));
      ok(t.ok, 'snow: po restartu jde házet');
    } else {
      const wait = ks[0].st.mini.waitUntil - Date.now(); if (wait > 0) await w(wait + 50);
      q = await ask();
      ok(q.question || q.blocked || q.wait, `${mode}: hra dává další otázky`);
    }
    g.emit('host:end'); ok(await until(() => ks[0].st.phase === 'end'), `${mode}: hra jde normálně ukončit`);
    close(g, ...ks);
  }

  // --- Dlouhý výpadek: hra se uzavře a výsledky se uloží ---
  const lh = await hostGame({ quizId, mode: 'quiz', manual: true });
  const lk = await kid(lh.pin, 'Dlouhý');
  lh.emit('host:next'); await until(() => lk.st.phase === 'question'); lk.emit('player:answer', 0);
  await until(() => lh.st.players[0].answered);
  close(lh, lk); await w(300); await stop();
  const { DatabaseSync } = await import('node:sqlite');
  let db = new DatabaseSync(path.join(dir, 'kvizarna.db'));
  db.exec('UPDATE live_state SET alive_at = alive_at - 7200000');
  db.prepare("INSERT INTO live_games (pin, part, data) VALUES ('999999', 'game', '{poškozeno')").run();
  db.close();
  await start();
  db = new DatabaseSync(path.join(dir, 'kvizarna.db'), { readOnly: true });
  const row = db.prepare('SELECT ended_at, results FROM games ORDER BY id DESC LIMIT 1').get();
  const bad = db.prepare("SELECT COUNT(*) n FROM live_games WHERE pin = '999999'").get().n;
  db.close();
  ok(row.ended_at && JSON.parse(row.results).players[0]?.score > 0, 'po dvouhodinovém výpadku se hra uzavře a výsledky se uloží');
  ok(bad === 0, 'poškozený záznam start serveru nezastaví');
} catch (e) { console.error(e, '\n--- výpis serveru ---\n', log.slice(-3000)); process.exitCode = 1; }
finally {
  srv?.kill('SIGKILL'); await w(500);
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
const errs = log.split('\n').filter((l) => /selhalo|nepodařilo|Error|nejde obnovit/.test(l) && !/999999/.test(l));
ok(!errs.length, `server bez chyb${errs.length ? `: ${errs.slice(0, 3).join(' | ')}` : ''}`);
process.exit();
