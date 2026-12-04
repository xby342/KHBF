const CACHE = 'visit-tracker-v2';
const ASSETS = ['/api/page', '/api/page?f=style.css', '/api/page?f=app.js', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const cacheable = url.pathname === '/api/page' || url.pathname === '/manifest.webmanifest' || url.pathname === '/icon.svg';
  if (e.request.method !== 'GET' || url.origin !== location.origin || !cacheable) return;
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok && !res.redirected) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match(e.request).then(r => r || Response.error()))
  );
});
