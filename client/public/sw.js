const CACHE_NAME = 'plan-e-shell-v1';

const BYPASS_PREFIXES = ['/api/', '/ws/', '/@', '/src/', '/node_modules/'];
const STATIC_ASSET_PREFIXES = ['/icons/', '/assets/', '/media/builtin/'];
const STATIC_ASSET_PATHS = new Set([
  '/',
  '/index.html',
  '/plane.svg',
  '/plane_icon.svg',
  '/manifest.webmanifest',
]);

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('plan-e-shell-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (BYPASS_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return;
  }

  const isNavigation = request.mode === 'navigate';
  const isStaticAsset =
    STATIC_ASSET_PATHS.has(url.pathname) ||
    STATIC_ASSET_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));

  if (!isNavigation && !isStaticAsset) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (isNavigation) {
          const fallback = (await caches.match('/index.html')) || (await caches.match('/'));
          if (fallback) return fallback;
        }
        return new Response('', { status: 503, statusText: 'Offline' });
      })
  );
});
