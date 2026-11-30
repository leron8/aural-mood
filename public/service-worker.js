// Bump the version when this file's caching logic changes. App code doesn't
// need a bump: pages are network-first and Vite assets have hashed names.
const CACHE_NAME = 'auralmood-v3';
const APP_SHELL = ['/', '/manifest.json', '/favicon.svg', '/web-app-manifest-192x192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

// Missing files get the SPA's index.html (status 200) from the hosting
// rewrite; never cache that HTML under an asset URL such as /sounds/x.mp3.
async function putInCache(request, response, { allowHtml = false } = {}) {
  const isHtml = (response.headers.get('content-type') || '').includes('text/html');
  if (response.ok && (allowHtml || !isHtml)) {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  }
  return response;
}

// Pages: always try the network so a new deploy shows up right away;
// fall back to the cached shell when offline.
async function networkFirstPage(request) {
  try {
    // cache: 'no-cache' revalidates with the server even if the HTTP cache has a copy.
    const response = await fetch(request, { cache: 'no-cache' });
    return await putInCache('/', response, { allowHtml: true });
  } catch {
    return (await caches.match('/')) || Response.error();
  }
}

// /assets/* files have content hashes in their names, so a cached copy is never stale.
async function cacheFirst(request) {
  const cached = await caches.match(request);
  return cached || putInCache(request, await fetch(request));
}

// Everything else (icons, images): serve the cache, refresh it in the background.
async function staleWhileRevalidate(request) {
  const cached = await caches.match(request);
  const refresh = fetch(request)
    .then((response) => putInCache(request, response))
    .catch(() => cached);
  return cached || refresh;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only handle our own GET requests; Firebase, fonts, etc. go straight to the network.
  if (request.method !== 'GET' || url.origin !== self.location.origin) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request));
  } else {
    event.respondWith(staleWhileRevalidate(request));
  }
});
