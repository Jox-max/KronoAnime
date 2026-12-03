const CACHE_NAME = 'kronoanime-v14';
const IMAGE_CACHE_NAME = 'kronoanime-images-v1';
const MAX_CACHED_IMAGES = 200;
const BASE_PATH = self.location.pathname.replace(/sw\.js$/, '') || '/KronoAnime/';
const PRECACHE_URLS = [
  BASE_PATH,
  `${BASE_PATH}index.html`,
  `${BASE_PATH}manifest.json`,
  `${BASE_PATH}logo.svg`,
];

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|avif|gif)(\?.*)?$/i;

function isCacheableImageRequest(request, url) {
  if (request.headers.get('range')) return false;
  // Nunca cachear APIs REST, Auth, Realtime, Edge Functions ni streams de video
  if (
    url.hostname.includes('backblazeb2.com') ||
    url.pathname.includes('/rest/v1/') ||
    url.pathname.includes('/auth/v1/') ||
    url.pathname.includes('/realtime/v1/') ||
    url.pathname.includes('/functions/v1/')
  ) {
    return false;
  }
  return request.destination === 'image' || IMAGE_EXT_RE.test(url.pathname);
}

async function trimImageCache() {
  try {
    const cache = await caches.open(IMAGE_CACHE_NAME);
    const keys = await cache.keys();
    if (keys.length > MAX_CACHED_IMAGES) {
      const overflow = keys.length - MAX_CACHED_IMAGES;
      await Promise.all(keys.slice(0, overflow).map((req) => cache.delete(req)));
    }
  } catch {}
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== IMAGE_CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Cache-First en disco para portadas y banners (incluyendo CDNs externos y Storage)
  if (isCacheableImageRequest(event.request, url)) {
    event.respondWith(
      caches.open(IMAGE_CACHE_NAME).then((cache) =>
        cache.match(event.request).then((cached) => {
          if (cached) return cached;
          return fetch(event.request).then((response) => {
            if (response && (response.ok || response.type === 'opaque')) {
              cache.put(event.request, response.clone()).then(trimImageCache).catch(() => {});
            }
            return response;
          });
        })
      )
    );
    return;
  }

  // No cachear streams de video ni peticiones de API de Supabase
  if (
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('backblazeb2.com') ||
    event.request.headers.get('range')
  ) {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  const isHtmlNavigation =
    event.request.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  // Assets con hash de Vite (/assets/...): Cache-First para carga instantánea
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // Navegación / index.html: Network-First con fallback rápido a caché
  if (isHtmlNavigation) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(event.request)
            .then((cached) => cached || caches.match(`${BASE_PATH}index.html`) || caches.match('./index.html'))
        )
    );
    return;
  }

  // Otros archivos estáticos (logo.svg, iconos, manifest): Stale-While-Revalidate
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
