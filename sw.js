// Offline support. Every app file is served from the cache at once, and a
// fresh copy is fetched in the background, so a published update is used by
// the following launch at the latest (and nothing waits on a weak signal).
// Change CACHE when the list of files below changes. The barcode reader in
// vendor/ is cached the first time it is used, not up front: scanning needs
// a connection to look products up anyway. Product lookups go to other
// sites and are never cached.
const CACHE = 'allergen-checker-v4';
const FILES = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/engine.js',
  'js/products.js',
  'js/memory.js',
  'js/scanner.js',
  'data/dictionary.json',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = request.mode === 'navigate' ? './' : request;
    const cached = await cache.match(key, { ignoreSearch: true });
    const refresh = fetch(request, { cache: 'no-cache' })
      .then((response) => {
        if (response.ok) cache.put(key, response.clone());
        return response;
      });
    if (cached) {
      event.waitUntil(refresh.catch(() => {}));
      return cached;
    }
    return refresh;
  })());
});
