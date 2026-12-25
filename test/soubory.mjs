// Test: skripty a styly mají v adrese otisk obsahu, jsou zabalené, dají se uložit napevno a service worker je zná.
import http from 'node:http';
const L = process.env.KVIZ_URL || 'http://localhost:3000';
// fetch v Node přidává k If-None-Match „no-cache“, server pak správně posílá soubor znovu – proto http.get jako prohlížeč.
const status = (path, headers) => new Promise((done, fail) => http.get(L + path, { headers }, (r) => { r.resume(); done(r.statusCode); }).on('error', fail));
const ok = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) process.exitCode = 1; };
const page = await (await fetch(L + '/play.html')).text();
const map = JSON.parse(page.match(/<script type="importmap">(.*?)<\/script>/)?.[1] || '{}').imports || {};
const preload = [...page.matchAll(/modulepreload" href="([^"]+)"/g)].map((m) => m[1]);
ok(page.indexOf('importmap') < page.indexOf('modulepreload') && preload.length >= 12, `stránka hry stáhne moduly naráz (${preload.length})`);
ok(preload.every((u) => Object.values(map).includes(u)), 'přednačtené moduly mají stejnou adresu jako v mapě');
ok(!preload.some((u) => u.includes('snow3d')) && map['/js/snow3d.js'], '3D koulovaná se nestahuje předem, ale mapa ji zná');
const urls = [...new Set([...Object.values(map), ...[...page.matchAll(/(?:href|src)="([^"]+\?v=[^"]+)"/g)].map((m) => m[1])])];
const res = await Promise.all(urls.map((u) => fetch(L + u, { headers: { 'accept-encoding': 'br' } })));
ok(res.every((r) => r.ok && r.headers.get('content-encoding') === 'br' && /immutable/.test(r.headers.get('cache-control'))), `všech ${urls.length} souborů je zabalených a uložitelných napevno`);
const css = urls.find((u) => u.includes('app.css'));
const old = await fetch(L + css.replace(/v=.*/, 'v=stara'));
ok(old.ok && old.headers.get('cache-control') === 'no-cache', 'starý otisk dostane aktuální soubor, ale napevno se neuloží');
const plain = await fetch(L + '/css/app.css');
ok(await status('/css/app.css', { 'if-none-match': (await fetch(L + '/css/app.css', { headers: { 'accept-encoding': 'identity' } })).headers.get('etag') }) === 304, 'nezměněný soubor se nestahuje znovu (304)');
ok(!plain.headers.get('set-cookie') && (await fetch(L + '/js/..%2f..%2fserver%2fdb.js')).status === 404 && (await fetch(L + '/js/neni.js')).status === 404, 'ven se nedostane nic mimo veřejné složky');
const sw = await (await fetch(L + '/sw.js')).text();
const shell = JSON.parse(sw.match(/const SHELL = (\[.*?\]);/)?.[1] || '[]');
ok(!sw.includes('{{') && preload.every((u) => shell.includes(u)), 'service worker má seznam souborů ze stejné verze');
ok((await Promise.all(shell.map((u) => fetch(L + u)))).every((r) => r.ok), 'všechny soubory pro práci bez připojení existují');
