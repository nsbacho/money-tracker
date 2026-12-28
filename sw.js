// Offline support: try the network first so updates arrive quickly, fall back to the cache when offline.
const CACHE = 'money-v16';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'icons.js', 'backup.js', 'manifest.webmanifest', 'icons/apple-touch-icon-v2.png', 'icons/icon-192-v2.png', 'icons/favicon-32-v2.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // other apps on this address have caches too, so only this app's old ones may go
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('money-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const cached = () => caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }).then((r) => r || c.match('./')));
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }) // always revalidate with GitHub so updates show up right away
      .then((res) => {
        if (res.status >= 500) return cached().then((r) => r || res);
        if (res.status === 200) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
        return res;
      }, cached)
  );
});
