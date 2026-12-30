/* eslint-disable no-restricted-globals */
const CACHE_NAME = 'green-consulting-v18';
const APP_SHELL = ['/', '/index.html', '/manifest.json', '/logo192.png', '/logo512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
  )));
  self.clients.claim();
});

self.addEventListener('message', event => {
  if (event.data?.type === 'CLEAR_PRIVATE_CACHES') {
    event.waitUntil(caches.keys().then(keys => Promise.all(keys.map(key => caches.delete(key)))));
  }
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    // Revalidate the page with the server on every visit. Without this the
    // browser may reuse a cached index.html for days after a release, because
    // the server sends no Cache-Control header for it.
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .catch(() => fetch(request))
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Vite puts the hashed bundles in /assets/ (Create React App used /static/).
  if (url.pathname.startsWith('/assets/') || /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(url.pathname)) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok && response.type === 'basic') {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    })));
  }
});
