const CACHE_NAME = 'stratengine-v2-offline-cache-v2';

function scopeUrl(relPath) {
  return new URL(relPath, self.registration.scope).href;
}

self.addEventListener('install', (event) => {
  const precache = [
    self.registration.scope,
    scopeUrl('index.html'),
    scopeUrl('solver_core/manifest.json'),
  ];
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(precache).catch(() => undefined)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first for WASM, Pyodide, solver_core, and built assets
  if (url.pathname.includes('/wasm/') || url.pathname.includes('/solver_core/') || url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const resp = await fetch(req);
        if (resp && resp.ok) {
          cache.put(req, resp.clone()).catch(() => undefined);
        }
        return resp;
      }),
    );
    return;
  }

  // Network-first with subpath-safe cache fallback for SPA shell
  event.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp && resp.ok) {
          caches.open(CACHE_NAME).then((cache) => cache.put(req, resp.clone()).catch(() => undefined));
        }
        return resp;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match(scopeUrl('index.html')))),
  );
});
