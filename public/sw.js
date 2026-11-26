// v2: cached responses are stored without their redirect flag. A redirected response cannot be
// served for a navigation, which broke the offline launch of the installed app (start_url "/").
// Changing the cache name also clears the faulty v1 cache on devices that already have it.
const CACHE_NAME = 'uniconnect-v2';
// Last dashboard visited (/student, /teacher or /admin): what "/" shows when offline.
const HOME_KEY = '/__home';
const DASHBOARDS = ['/student', '/teacher', '/admin'];
const PRECACHE_URLS = [
  '/offline',
  '/manifest.webmanifest',
  '/logo.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable.png',
  '/apple-touch-icon.png',
];

/** Copy of a response without the "redirected" flag, so that it can be served for a navigation. */
async function clean(response) {
  if (!response.redirected) return response;
  return new Response(await response.blob(), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

// 1. Installation & Precaching
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          PRECACHE_URLS.map((url) =>
            fetch(url).then(async (res) => {
              if (res.ok) await cache.put(url, await clean(res));
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

// 2. Activation & Clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => Promise.all(cacheNames.filter((c) => c !== CACHE_NAME).map((c) => caches.delete(c))))
      .then(() => self.clients.claim())
  );
});

// 3. Fetch strategy
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigations (HTML pages): network first, cached copy when offline, then the offline page.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response && response.status === 200 && !url.pathname.startsWith('/api/')) {
            const copy = await clean(response.clone());
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, copy.clone());
            if (DASHBOARDS.includes(url.pathname)) await cache.put(HOME_KEY, copy);
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const cached =
            (await cache.match(request, { ignoreSearch: true })) ||
            (url.pathname === '/' ? await cache.match(HOME_KEY) : undefined);
          if (cached) return cached;
          return (
            (await cache.match('/offline')) ||
            new Response('Hors ligne - Veuillez vous reconnecter à internet.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        })
    );
    return;
  }

  // Static assets (CSS, JS, images, fonts): cache first, refreshed in the background.
  if (['style', 'script', 'image', 'font'].includes(request.destination)) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        const fetchPromise = fetch(request)
          .then(async (networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const copy = await clean(networkResponse.clone());
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return networkResponse;
          })
          .catch(() => cachedResponse);
        return cachedResponse || fetchPromise;
      })
    );
  }
});
