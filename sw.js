// เก็บไฟล์ของแอปไว้ในเครื่อง เปิดได้แม้ไม่มีเน็ต (ข้อมูลผู้ใช้ไม่ได้ผ่าน service worker)
const CACHE = 'expense-share-v4';
const SHELL = ['./', './index.html', './app.js', './tax.js', './config.js', './invcalc.js', './invest.js', './pin.js', './vendor/jspdf.umd.min.js',
  './manifest.json', './icons/icon-192.png', './icons/icon-512.png', './privacy.html'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const isFont = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (u.origin !== location.origin && !isFont) return; // ไม่ยุ่งกับ Google API
  e.respondWith(fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});
