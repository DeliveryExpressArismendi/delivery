const CACHE_NAME = 'arismendi-express-v1.0.211';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/logo.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/promo-rider.jpg'
];

async function precacheFreshAssets(cache) {
  await Promise.allSettled(
    ASSETS_TO_CACHE.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && res.ok) {
          await cache.put(url, res);
        }
      } catch (_) {}
    })
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => precacheFreshAssets(cache))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'PURGE_ALL_CACHES') {
    const task = caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => caches.open(CACHE_NAME))
      .then((cache) => precacheFreshAssets(cache))
      .then(() => {
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({ ok: true });
        }
      })
      .catch(() => {
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({ ok: false });
        }
      });
    event.waitUntil(task);
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (
    reqUrl.pathname.endsWith('/catalog.json') ||
    reqUrl.pathname.endsWith('/version.json') ||
    reqUrl.pathname.endsWith('/sw.js') ||
    reqUrl.hostname === 'api.github.com' ||
    reqUrl.hostname === 'raw.githubusercontent.com'
  ) {
    event.respondWith(fetch(event.request.url, { cache: 'no-store' }));
    return;
  }

  // Para la página principal y manifest en GitHub Pages: network-first sin caché HTTP intermedia
  if (
    event.request.mode === 'navigate' ||
    reqUrl.pathname.endsWith('/index.html') ||
    reqUrl.pathname.endsWith('/') ||
    reqUrl.pathname.endsWith('/manifest.webmanifest')
  ) {
    const isManifest = reqUrl.pathname.endsWith('/manifest.webmanifest');
    event.respondWith(
      fetch(event.request.url, { cache: 'no-store' })
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, copy.clone());
              if (!isManifest) {
                cache.put('./index.html', copy.clone());
                cache.put('./', copy);
              }
            });
          }
          return response;
        })
        .catch(() =>
          caches.match(event.request).then((c) => c || (isManifest ? caches.match('./manifest.webmanifest') : caches.match('./index.html')))
        )
    );
    return;
  }

  // Íconos y recursos estáticos: respuesta rápida con revalidación en segundo plano para reflejar cambios visuales
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkPromise = fetch(event.request.url, { cache: 'no-cache' })
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }
      return networkPromise.then((res) => res || caches.match('./index.html'));
    })
  );
});
