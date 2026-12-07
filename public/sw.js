/*
 * AGENDA-PWA-01: service worker mínimo de EasiAcc.
 *
 * Solo guarda una página «Sin conexión» y su ícono. NUNCA guarda la API, datos de clientes ni el código de la app
 * (index.html, main-*.js): todo lo demás va siempre a la red, así una versión nueva nunca queda atrapada en caché.
 * Si la red falla al abrir una página, se muestra /offline.html.
 * Para retirarlo: publicar un sw.js que solo llame a self.registration.unregister().
 */
const CACHE = 'easiacc-offline-v1';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/icons/icon-192.png'];
const PASSTHROUGH = ['/api/', '/e/', '/web-media/', '/web-assets/'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || PASSTHROUGH.some(prefix => url.pathname.startsWith(prefix))) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
  } else if (PRECACHE.includes(url.pathname)) {
    // Recursos de la página «Sin conexión» (su ícono): red primero, copia guardada si no hay red.
    event.respondWith(fetch(request).catch(() => caches.match(url.pathname)));
  }
});
