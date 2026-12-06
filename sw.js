/**
 * sw.js — service worker for offline use.
 * - Pre-caches the app shell on install.
 * - Page navigations: network first, cached index.html when offline.
 * - App files: served from cache instantly, refreshed in the background.
 * - GIFs (repo /gifs folder or pasted URLs): cached after the first view.
 * Paths are relative to this file, so it works from a GitHub Pages sub-path.
 *
 * After changing any file, bump VERSION so users get the update.
 */
const VERSION = 'gymbae-v1.2.0';
const SHELL_CACHE = `${VERSION}-shell`;
const MEDIA_CACHE = 'gymbae-media-v1';

const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/base.css',
  './css/themes.css',
  './css/components.css',
  './css/animations.css',
  './js/app.js',
  './js/router.js',
  './js/store.js',
  './js/stats.js',
  './js/timer.js',
  './js/audio.js',
  './js/theme.js',
  './js/utils.js',
  './js/gifstore.js',
  './js/workoutState.js',
  './js/workoutEngine.js',
  './js/components/icons.js',
  './js/components/ui.js',
  './js/components/stepper.js',
  './js/components/modal.js',
  './js/components/toast.js',
  './js/components/gif.js',
  './js/components/confetti.js',
  './js/components/chart.js',
  './js/components/workoutBar.js',
  './js/sync.js',
  './js/ui/githubCard.js',
  './js/components/setEditor.js',
  './js/components/exerciseDialog.js',
  './js/ui/home.js',
  './js/ui/plans.js',
  './js/ui/planEditor.js',
  './js/ui/startWorkout.js',
  './js/ui/workout.js',
  './js/ui/workoutSetup.js',
  './js/ui/workoutPick.js',
  './js/ui/workoutExercise.js',
  './js/ui/workoutRecap.js',
  './js/ui/summary.js',
  './js/ui/history.js',
  './js/ui/exerciseProgress.js',
  './js/ui/settings.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

// Cached when present, but a missing file never breaks the install.
const OPTIONAL = ['./icons/favicon.png', './icons/logo.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL).then(() => Promise.all(OPTIONAL.map((u) => cache.add(u).catch(() => {})))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => (k.startsWith('liftlog-') || k.startsWith('gymbae-')) && k !== SHELL_CACHE && k !== MEDIA_CACHE)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Synced plans (data/*.json) must never come from a cache: let the browser go to the network.
  if (new URL(req.url).pathname.includes('/data/')) return;

  // Page loads: try the network (fresh deploys), fall back to the cached shell offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))),
    );
    return;
  }

  // Images (GIFs from the repo or from the web): cache after first view.
  if (req.destination === 'image' || /\.(gif|png|jpe?g|webp|svg)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(req, MEDIA_CACHE));
    return;
  }

  // Our own files: stale-while-revalidate.
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(event, SHELL_CACHE));
  }
});

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
  } catch {
    return Response.error();
  }
}

async function staleWhileRevalidate(event, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(event.request, { ignoreSearch: true });
  const network = fetch(event.request)
    .then((res) => {
      if (res && res.ok) cache.put(event.request, res.clone());
      return res;
    })
    .catch(() => cached || Response.error());
  if (cached) {
    event.waitUntil(network.then(() => {}, () => {}));
    return cached;
  }
  return network;
}
