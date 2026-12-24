/* Service worker: lets the installed app open with no connection.

   App files use "network first, fall back to cache": when you're online you
   always get the latest version (the cache is refreshed as a side effect), and
   when you're offline — or the connection is so slow that waiting is pointless —
   the last good copy is served. Fonts are cached on first use. Requests to other
   origins (the sync API in particular) are never touched. */
/* Bump CACHE whenever SHELL changes, so installed copies pick up the new list.
   Every script and stylesheet catching-days.html loads belongs here, so the
   installed app opens whole the first time it's offline (test/sw.test.js checks).
   The Journal app (journal/) lives under the same worker, so its files are
   listed here too. */
const CACHE = 'catching-days-v25';
const SHELL = [
  './',
  './catching-days.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  // scripts
  './pond-catalog-index.js',
  './pond-catalog.js',          // the artwork: pond.js loads it after first paint
  './pond.js',
  './pond-seasons.js',
  './pond-lore.js',
  './reed-bugs.js',
  './rain.js',
  './addons/bio/bio.js',
  './sync-core.js',
  './sync.js',
  './projects.js',
  './planner-ical.js',
  './planner.js',
  './exam-checkoff.js',
  './toad-art.js',
  './toads-design/toad-art-cast.js',
  './toad-companions.js',
  './toad-collection.js',
  './toad-lines.js',
  './toads.js',
  './journal.js',
  './journal-vault.js',
  './focus.js',
  './stats.js',
  './daily-letter.js',
  './journal-insights.js',
  './task-finish.js',
  './pond-share.js',
  './pond-events-content.js',
  './pond-events-core.js',
  './pond-events-stage.js',
  './pond-events.js',
  './desktop-pet-link.js',
  // styles
  './addons/bio/bio.css',
  './daily-letter.css',
  './journal-insights.css',
  './exam-checkoff.css',
  './planner.css',
  './pond-events.css',
  './projects.css',
  './reed-bugs.css',
  './pond-seasons.css',
  './task-finish.css',
  './pond-share.css',
  './journal.css',
  './focus.css',
  './stats.css',
  './toad-collection.css',
  './toads.css',
  './tab-merge.js',
  './quick-add.js',
  './quick-find.js',
  // the Journal app
  './journal/',
  './journal/index.html',
  './journal/manifest.webmanifest',
  './journal/journal-app.css',
  './journal/journal-core.js',
  './journal/journal-prompts.js',
  './journal/journal-store.js',
  './journal/journal-app.js',
  './journal/journal-letters.js',
  './journal/journal-stats.js',
  './journal/journal-lock.js',
  './journal/journal-voice.js',
  './journal/journal-recap.js',
  './journal/journal-remind.js',
  './journal/journal-people.js',
  './journal/journal-book.js',
  './journal/journal-audio.js',
  './journal/journal-ambient.js',
  './journal/journal-sketch.js',
  './journal/journal-import.js',
  './journal/journal-acts.js',
  './journal/journal-weather.js',
  './journal/journal-projects.js',
  './journal/journal-gallery.js',
  './journal/journal-sprint.js',
  './journal/journal-highlights.js',
  './journal/journal-welcome.js',
  './journal/journal-year.js', './journal/journal-paths.js',
  './icons/journal-192.png',
  './icons/journal-512.png',
  './icons/journal-apple-touch-icon.png',
  './icons/journal-favicon-32.png',
];
const NETWORK_TIMEOUT_MS = 3500;
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  // one missing file must not stop the app installing, so add them individually
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* an unknown page offline opens the app it belongs to: the Journal under journal/, Catching Days elsewhere */
function homeFor(req) {
  return /\/journal(\/|$)/.test(new URL(req.url).pathname) ? './journal/index.html' : './catching-days.html';
}

function networkFirst(req) {
  return new Promise(resolve => {
    let settled = false;
    const fallback = () => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match(homeFor(req)));
    const timer = setTimeout(() => {
      fallback().then(hit => { if (hit && !settled) { settled = true; resolve(hit); } });
    }, NETWORK_TIMEOUT_MS);
    fetch(req)
      .then(res => {
        clearTimeout(timer);
        if (res && res.ok && !settled) {
          settled = true;
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
          resolve(res);
        } else if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        } else if (!settled) {
          settled = true;
          fallback().then(hit => resolve(hit || res));
        }
      })
      .catch(() => {
        clearTimeout(timer);
        if (!settled) { settled = true; fallback().then(hit => resolve(hit || Response.error())); }
      });
  });
}

function cacheFirst(req) {
  return caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res && (res.ok || res.type === 'opaque')) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
    }
    return res;
  }));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    e.respondWith(networkFirst(req));
  } else if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith(cacheFirst(req));
  }
  // anything else (e.g. api.github.com) goes straight to the network
});

/* the daily writing reminder (journal/journal-remind.js): tapping it brings
   back an open Journal, or opens one */
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || new URL('./journal/', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.indexOf(url) === 0);
    return open ? open.focus() : self.clients.openWindow(url);
  }));
});
