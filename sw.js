const CACHE = 'splittit-v5';   // = APP_VERSION in index.html
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

// Nur eigene alte Caches löschen: andere Apps unter motdf2.github.io teilen sich denselben Cache-Speicher.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('splittit-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if(req.method !== 'GET') return;
  if(new URL(req.url).origin !== self.location.origin) return;

  // Icons: Cache zuerst
  if(/\.(png|ico)$/.test(new URL(req.url).pathname)){
    e.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if(res.ok){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
        return res;
      }))
    );
    return;
  }

  // index.html (und die Startadresse ./): nie aus dem HTTP-Cache, Netzwerk zuerst, offline aus dem Cache.
  // Alles andere (Manifest u. a.): Netzwerk zuerst mit Nachfrage, offline aus dem Cache.
  const path = new URL(req.url).pathname;
  const isIndex = req.mode === 'navigate' || path.endsWith('/') || path.endsWith('/index.html');
  e.respondWith(
    fetch(req, { cache: isIndex ? 'no-store' : 'no-cache' }).then(res => {
      if(res.ok){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
