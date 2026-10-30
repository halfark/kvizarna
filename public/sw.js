// Service worker: umožní instalaci na plochu a zobrazí poslední známou verzi stránek bez připojení.
// Vždy se nejdřív ptáme serveru (síť má přednost), cache je jen záloha – aktualizace se tak projeví hned.
const CACHE = 'kvz-v2';
const SHELL = ['/', '/play.html', '/css/app.css', '/js/common.js', '/js/play.js', '/js/i18n.js', '/js/avatar.js', '/icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // API, přihlášení, Socket.IO a nahraná média necháváme vždy na síti.
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|auth|socket\.io|mcp|uploads)\//.test(url.pathname)) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('/'))),
  );
});
