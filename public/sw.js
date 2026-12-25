// Service worker: umožní instalaci na plochu a zobrazí poslední známou verzi stránek bez připojení.
// Skripty a styly mají v adrese otisk obsahu (?v=…): uložený soubor je vždy ten správný, bere se rovnou ze zálohy.
// U ostatního má přednost síť, záloha je jen pro případ bez připojení – aktualizace se tak projeví hned.
// CACHE a SHELL doplňuje server podle obsahu souborů (server/assets.js), ručně se nic nezvyšuje.
const CACHE = '{{CACHE}}';
const SHELL = ['{{SHELL}}'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // API, přihlášení, Socket.IO a nahraná média necháváme vždy na síti (service worker do nich nezasahuje).
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|auth|socket\.io|mcp|uploads)\//.test(url.pathname)) return;
  // Stránky jen pro přihlášené (učitel, editor, projektor, pokrok) neukládáme – bez přihlášení musí server přesměrovat na přihlášení,
  // ne ukázat starou uloženou kopii.
  if (/^\/(teacher|editor|host|pokrok|print|ukol)(\.html)?$/.test(url.pathname)) return;
  if (url.searchParams.has('v')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  // Zbytek se ověří u serveru (ETag); obrázky a zvuky se řídí svou platností. Navigaci (otevření stránky)
  // nejde přepsat na nový Request, ta jde na síť sama.
  const media = /^\/(img|icons|audio)\//.test(url.pathname);
  const req = e.request.mode === 'navigate' || media ? e.request : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || (e.request.mode === 'navigate' ? caches.match('/') : Response.error()))),
  );
});
