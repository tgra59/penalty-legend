const CACHE = 'penalty-legend-v36'
const FILES = ['./', 'index.html', 'style.css', 'game.js', 'textes.js', 'bulles.js', 'rig.js', 'body.js', 'toykit.js', 'keeper.js', 'striker.js', 'ending.js', 'medics.js', 'gift.js', 'gift-props.js', 'face.js', 'keeper-face.js', 'glove.js', 'taunts.js', 'taunt-doigt.js', 'taunt-flashball.js', 'taunt-poches.js', 'taunt-billet.js', 'toyhead.js', 'stadium.js', 'turf.js', 'goal.js', 'backdrop.js', 'manifest.json', 'lib/three.module.js', 'lib/three.core.js',
  'assets/face.png', 'assets/grass.webp', 'assets/head.bin', 'assets/controller-skin.webp', 'assets/controller.bin', 'assets/head-face.jpg', 'assets/keeper-head.bin', 'assets/keeper-face.jpg', 'assets/icon-180.png', 'assets/icon-192.png', 'assets/icon-512.png']
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return
  // network first so updates show up; cache keeps it playable offline
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone()
      caches.open(CACHE).then((c) => c.put(e.request, copy))
      return res
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  )
})
