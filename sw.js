// İchavos — Güvenli Offline-First Service Worker (GitHub Pages alt dizin uyumlu)
// NOT: Arka plan görselleri (bg-*.jpg) veya veri dosyaları (data/*.json) güncellendiğinde
// eski cache'in takılı kalmaması için CACHE_VERSION değerini artırın (ör. ichavos-v10 -> ichavos-v11).
const CACHE_VERSION = 'ichavos-v10';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/tokens.css',
  './css/base.css',
  './css/components.css',
  './js/app.js',
  './js/db.js',
  './js/store.js',
  './js/dataLoader.js',
  './js/foodParser.js',
  './js/calculators.js',
  './js/themeEngine.js',
  './js/timer.js',
  './js/storyCard.js',
  './js/charts.js',
  './js/backup.js',
  './js/inAppGuard.js',
  './js/ui.js',
  './js/utils.js',
  './js/views/summaryView.js',
  './js/views/nutritionView.js',
  './js/views/workoutView.js',
  './js/views/statsView.js',
  './js/views/profileView.js',
  './data/foods.json',
  './data/exercises.json',
  './data/themes.json',
  './assets/logo-ichavos.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-192.svg',
  './assets/icons/icon-512.svg',
  './assets/icons/theme-tank.svg',
  './assets/icons/theme-cr7.svg',
  './assets/icons/theme-ronnie.svg',
  './assets/icons/theme-tyson.svg',
  './assets/icons/theme-ali.svg',
  './assets/icons/theme-kobe.svg',
  './assets/icons/theme-goggins.svg'
];

const OPTIONAL_BACKGROUNDS = [
  './assets/backgrounds/bg-tank.jpg',
  './assets/backgrounds/bg-ronaldo.jpg',
  './assets/backgrounds/bg-coleman.jpg',
  './assets/backgrounds/bg-tyson.jpg',
  './assets/backgrounds/bg-ali.jpg',
  './assets/backgrounds/bg-kobe.jpg',
  './assets/backgrounds/bg-goggins.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await Promise.all(
      CORE_ASSETS.map(async (url) => {
        const res = await fetch(url, { cache: 'reload' });
        if (!res || !res.ok) throw new Error(`Core asset fetch failed: ${url}`);
        await cache.put(url, res);
      })
    );
    // Arka plan görsellerinden biri eksikse bile kurulum ASLA başarısız olmaz
    await Promise.allSettled(
      OPTIONAL_BACKGROUNDS.map(async (url) => {
        const res = await fetch(url, { cache: 'no-cache' });
        if (res && res.ok) await cache.put(url, res);
      })
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigasyon istekleri için network-first + index.html yedeği
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_VERSION);
      const cached = await cache.match('./index.html');
      try {
        const fresh = await fetch(req, { cache: 'no-cache' });
        if (fresh && fresh.ok) cache.put('./index.html', fresh.clone());
        return fresh;
      } catch (_) {
        return cached || Response.error();
      }
    })());
    return;
  }

  // Statik varlıklar: Cache-first + arka planda tazeleme (HTTP cache atlatarak)
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(req, { ignoreSearch: true });
    const fetchPromise = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res && res.ok && res.type === 'basic') {
        cache.put(req, res.clone());
      }
      return res;
    }).catch(() => null);

    if (cached) {
      event.waitUntil(fetchPromise);
      return cached;
    }
    const net = await fetchPromise;
    return net || Response.error();
  })());
});
