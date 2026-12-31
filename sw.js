/* 金算盘 Pro Service Worker v5.8.10 - Network-First with Seamless Offline Fallback */
const CACHE_NAME = 'jinpan-pro-v5.8.10';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './js/utils.js',
  './js/state.js',
  './js/api.js',
  './js/market.js',
  './js/receiving.js',
  './js/finance.js',
  './js/daily.js',
  './js/pricing.js',
  './js/reports.js',
  './js/admin.js',
  './js/app.js',
  './data/market_quotes.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/favicon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(APP_SHELL);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) { return caches.delete(k); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url = new URL(req.url);
  // API calls: pure network-first, no static cache hijack
  if (url.pathname.indexOf('/api/') !== -1 || url.hostname.indexOf('supabase.co') !== -1) {
    event.respondWith(
      fetch(req).catch(function () {
        return new Response(JSON.stringify({ error: 'offline' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        });
      })
    );
    return;
  }

  // Same-origin static assets: Network-First with ETag revalidation so updates land immediately, cache fallback when offline
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' }).then(function (netRes) {
        if (netRes && netRes.status === 200) {
          var copy = netRes.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
        }
        return netRes;
      }).catch(function () {
        return caches.match(req).then(function (cached) {
          if (cached) return cached;
          if (req.mode === 'navigate') return caches.match('./index.html');
          return new Response('', { status: 504 });
        });
      })
    );
  }
});
