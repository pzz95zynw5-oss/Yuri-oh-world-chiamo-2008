// Pagina "Le mie guide". Sostituisce il vecchio service worker della guida WC 2008, che prima stava qui.
const CACHE = 'hub-v1';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'dq4/data.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('hub-') && k !== CACHE || /^wc08-v[123]$/.test(k)).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  e.respondWith(fetch(req).then(r => { if (r.ok && !/\/(wc2008|dq4)\//.test(url.pathname)) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)) } return r })
    .catch(() => caches.match(req).then(h => h || caches.match('index.html'))));
});
