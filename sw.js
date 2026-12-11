// Chipi service worker: the app opens fast and works with a weak connection.
// The page itself is always fetched fresh when there is a network, so updates arrive at once.
const CACHE = 'chipi-v1', DATA = 'chipi-data-v1';
// keep the data cache small: the newest 400 files
async function trim(c) { const ks = await c.keys(); for (let i = 0; i < ks.length - 400; i++) await c.delete(ks[i]); }
const SHELL = ['./', './index.html', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== DATA).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  const u = new URL(r.url);
  // Daily data files (supermarket prices, map tiles, exchange rates): network first, the last copy when offline,
  // so the shopping list and the nearby lists keep working without internet. Nothing personal is cached.
  if (r.method === 'GET' && u.hostname === 'raw.githubusercontent.com' && u.pathname.includes('/Live-prices/data/')) {
    e.respondWith(fetch(r).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(DATA).then(c => c.put(r, copy).then(() => trim(c))); }
      return res;
    }).catch(() => caches.open(DATA).then(c => c.match(r)).then(m => m || Response.error())));
    return;
  }
  if (r.method !== 'GET' || u.origin !== location.origin) return; // everything else outside the app goes to the network
  e.respondWith(fetch(r).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); }
    return res;
  }).catch(() => caches.match(r).then(m => m || caches.match('./index.html'))));
});
