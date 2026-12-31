/* Offline: the app itself, plus every Bible version that has been opened once. */
const APP = 'app-2', TEXT = 'text-1';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'live.html', 'live.css', 'live.js', 'overlay.html', 'worker.js', 'engine.js', 'versions.json', 'booknames.json', 'manifest.webmanifest', 'icons/icon-192.png'];
addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== APP && n !== TEXT).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const ours = u.origin === location.origin, font = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (!ours && !font) return;
  const text = font || u.pathname.includes('/data/');
  const net = () => fetch(e.request).then(async r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(text ? TEXT : APP).then(x => x.put(e.request, c)).catch(() => {})); } return r; });
  // texts never change: cache first. The app: newest first, cached copy when offline.
  e.respondWith(text ? caches.match(e.request).then(r => r || net()) : net().catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || caches.match('index.html'))));
});
