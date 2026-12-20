const CACHE_NAME = 'fosol-surokkha-shell-v7';
const CORE_FILES = [
  './',
  './index.html',
  './dealer.html',
  './styles.css',
  './dealer.css',
  './officer.html',
  './officer.css',
  './officer.js',
  './app.js',
  './data/crops.json',
  './dealer.js',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/fosol-surokkha-192.png',
  './icons/fosol-surokkha-512.png',
  './icons/fosol-surokkha.svg'
];
const STATIC_FILE_PATTERN = /\.(?:css|html|ico|js|json|png|svg|webmanifest|woff2?)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_FILES.map((path) => new URL(path, self.registration.scope))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith('fosol-surokkha-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const requestUrl = new URL(request.url);
  const appBase = new URL(self.registration.scope);

  if (request.method !== 'GET' || requestUrl.origin !== appBase.origin) return;
  if (!requestUrl.pathname.startsWith(appBase.pathname)) return;
  const appPath = requestUrl.pathname.slice(appBase.pathname.length);
  if (/^api(?:\/|$)/i.test(appPath)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return await cache.match(request)
          || await cache.match(new URL('./index.html', appBase))
          || Response.error();
      })
    );
    return;
  }

  if (!['script', 'style', 'image', 'font', 'manifest'].includes(request.destination)
    && !STATIC_FILE_PATTERN.test(requestUrl.pathname)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;

    const response = await fetch(request);
    const cacheControl = response.headers.get('Cache-Control') || '';
    if (response.ok
      && response.type === 'basic'
      && !/\bno-store\b/i.test(cacheControl)) {
      await cache.put(request, response.clone());
    }
    return response;
  })());
});
