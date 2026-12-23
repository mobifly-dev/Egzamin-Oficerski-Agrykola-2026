// Offline cache only. The version comes from the registration URL (sw.js?v=X.Y.Z, set from
// APP_VERSION in app.js), so a version bump creates a fresh cache.
// Update detection is done by app.js via version.json, which is never cached here.
const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const CACHE = 'tsw2026-' + VERSION;
const q = '?v=' + VERSION;
// vehicles.js defines self.VEHICLES; its image paths are precached so the vehicle test works offline.
// Images carry ?v= like the other assets (app.js adds it to every src), because their file names
// are reused across versions with different content. "images" (1.14.0+) lists every photo of a
// question; "image" is the older single-photo field.
importScripts('vehicles.js' + q);
const IMAGES = (self.VEHICLES || []).flatMap((v) => v.images || [v.image]).filter(Boolean).map((f) => f + q);
const FILES = ['./', 'index.html', 'style.css' + q, 'app.js' + q, 'questions.js' + q, 'vehicles.js' + q, 'patent.js' + q, 'knowledge.js' + q, 'manifest.webmanifest', 'icon.svg'].concat(IMAGES);

self.addEventListener('install', (e) => {
  // cache: 'reload' bypasses the HTTP cache (GitHub Pages sends max-age=600),
  // otherwise a new SW could store stale files.
  // No skipWaiting: the page shows a reload banner instead of swapping versions mid-test.
  e.waitUntil(caches.open(CACHE).then((c) =>
    Promise.all(FILES.map((f) => fetch(new Request(f, { cache: 'reload' })).then((r) => {
      if (!r.ok) throw new Error('Failed to cache ' + f);
      return c.put(f, r);
    })))
  ));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tsw2026-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // Version check must always hit the network.
  if (new URL(req.url).pathname.endsWith('/version.json')) return;

  // Page navigation: network first (always the newest index.html when online,
  // which references versioned assets), cached copy when offline.
  // The network copy is NOT written into the cache: while a new version is deployed but this
  // (older) worker still runs, that copy would reference ?v= assets this cache does not have,
  // and an offline start would show the page without CSS and JS. install already stores the
  // index.html that matches this cache.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req, { cache: 'no-cache' })
        .catch(() => caches.open(CACHE)
          .then((c) => c.match('index.html'))
          .then((hit) => hit || caches.match('./')))
    );
    return;
  }

  // Versioned assets: cache first, only from this version's cache. caches.match() without a
  // cache name searches every cache, so a not-yet-deleted older cache could answer first.
  // Network failure: any cache as a last resort (URLs carry ?v=, so a hit is still the right file).
  // A Cache Storage error (e.g. evicted storage) must not block the network path.
  const own = caches.open(CACHE).then((c) => c.match(req)).catch(() => undefined);
  e.respondWith(own.then((hit) => hit || fetch(req).catch((err) =>
    caches.match(req).then((any) => any || Promise.reject(err)))));
});
