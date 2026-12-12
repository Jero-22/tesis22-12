/* ZenPause · service worker
   - Precarga la app completa para que funcione sin conexión.
   - Páginas (HTML): red primero, con copia guardada si no hay internet (así las actualizaciones llegan solas).
   - Archivos estáticos (CSS, JS, fuentes, imágenes): copia guardada primero y se actualiza en segundo plano.
   Para publicar una versión nueva, cambiá el número de VERSION. */
const VERSION = 'v5';
const CACHE = `zenpause-${VERSION}`;
const OFFLINE_PAGE = './pages/inicio.html';
const FILES = [
  './', './index.html', './manifest.webmanifest',
  './css/styles.css', './js/app.js', './js/vendor/qrcode.js',
  './css/fonts/dm-sans-latin-400-normal.woff2', './css/fonts/dm-sans-latin-500-normal.woff2',
  './css/fonts/dm-sans-latin-600-normal.woff2', './css/fonts/dm-sans-latin-700-normal.woff2',
  './css/fonts/dm-sans-latin-800-normal.woff2', './css/fonts/dm-sans-latin-ext-400-normal.woff2',
  './css/fonts/dm-sans-latin-ext-700-normal.woff2',
  './pages/inicio.html', './pages/enfoque.html', './pages/estadisticas.html', './pages/comunidad.html',
  './pages/profesionales.html', './pages/soporte.html', './pages/perfil.html', './pages/instalar.html',
  './assets/logo.png', './assets/icon-192.png', './assets/icon-512.png',
  './assets/icon-maskable-512.png', './assets/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  // Se guarda archivo por archivo: si uno falla, el resto se instala igual.
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.all(FILES.map(url => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('zenpause-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE).then(c => c.put(request, copy));
          return response;
        })
        .catch(() => caches.match(request, { ignoreSearch: true }).then(r => r || caches.match(OFFLINE_PAGE)))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      const network = fetch(request)
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then(c => c.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
