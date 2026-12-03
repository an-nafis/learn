/* Service worker: tampilan aplikasi disimpan di perangkat agar terbuka seketika dan tahan sinyal lemah.
 * Naikkan VERSI setiap kali Anda mengubah file tampilan. */
const VERSI = 'nl-app-1.0.0';
const INTI = [
  './', 'index.html', 'app.css', 'app.js', 'admin.js', 'config.js', 'manifest.webmanifest',
  'assets/logo-192.webp', 'assets/logo-480.webp', 'assets/maskot.webp', 'assets/favicon.png',
  'fonts/fredoka-latin-500-normal.woff2', 'fonts/fredoka-latin-600-normal.woff2', 'fonts/fredoka-latin-700-normal.woff2',
  'fonts/nunito-latin-500-normal.woff2', 'fonts/nunito-latin-700-normal.woff2', 'fonts/nunito-latin-800-normal.woff2'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSI).then((c) => c.addAll(INTI.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('nl-app-') && k !== VERSI).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;   // permintaan ke Google tidak disentuh

  e.respondWith((async () => {
    const cache = await caches.open(VERSI);
    const kunci = req.mode === 'navigate' ? 'index.html' : req;
    const ambil = () => fetch(req, { cache: 'no-cache' }).then((r) => {
      if (r.ok) cache.put(kunci, r.clone());
      return r;
    });
    // config.js selalu coba dari internet dulu agar perubahan alamat server langsung berlaku.
    if (url.pathname.endsWith('/config.js')) return ambil().catch(() => cache.match(req));
    const simpanan = await cache.match(kunci, { ignoreSearch: true });
    if (simpanan) { e.waitUntil(ambil().catch(() => {})); return simpanan; }
    return ambil();
  })());
});
