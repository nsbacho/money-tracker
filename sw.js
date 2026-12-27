// Offline support: try the network first so updates arrive quickly, fall back to the cache when offline.
const CACHE = 'money-v15';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'icons.js', 'backup.js', 'manifest.webmanifest', 'icons/apple-touch-icon-v2.png', 'icons/icon-192-v2.png', 'icons/favicon-32-v2.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }) // always revalidate with GitHub so updates show up right away
      .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./')))
  );
});
