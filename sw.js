// Offline cache: cache-first for app files. Bump CACHE when any file changes
// (e.g. after regenerating questions.js), otherwise users keep the old version.
const CACHE = 'tsw2026-v3';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'questions.js', 'manifest.webmanifest', 'icon.svg'];

self.addEventListener('install', (e) => {
  // No skipWaiting here: the new version waits until the page asks for it (update banner),
  // so a test in progress is never swapped out under the user.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
});
