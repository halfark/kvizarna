// Service worker: umožní instalaci na plochu a zobrazí poslední známou verzi stránek bez připojení.
// Vždy se nejdřív ptáme serveru (síť má přednost), cache je jen záloha bez připojení – aktualizace se tak projeví hned.
// Při každé nové verzi aplikace zvyšte CACHE: prohlížeče pak starou zálohu smažou.
const CACHE = 'kvz-v32';
const SHELL = ['/', '/play.html', '/css/app.css', '/js/common.js', '/js/emoji.js', '/js/pastel.js', '/js/play.js', '/js/i18n.js', '/js/avatar.js', '/js/minigame-ui.js', '/js/minigame-data.js', '/js/mathq.js', '/js/mathui.js', '/js/moreq.js', '/js/moreui.js', '/js/review.js', '/js/drag.js', '/icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).catch(() => {}));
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
  // Každý soubor se ověří u serveru (ETag) – ani dřívější dlouhá platnost v cache prohlížeče nevrátí starou verzi.
  // Navigaci (otevření stránky) nejde přepsat na nový Request, ta jde na síť sama.
  const req = e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' });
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
