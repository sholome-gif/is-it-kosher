/* Is It Kosher? service worker — network-first for shell code + data so safety fixes reach users on next load; cache is offline fallback only.
   SW/PWA audit Dec 18: error responses never poison the cache, versioned
   (?v=119) and precached (unversioned) URLs share one cache entry, offline
   navigation falls back to the shell, function/version requests are never
   intercepted, one precache failure cannot kill install. */
const CACHE = 'is-it-kosher-v248';
/* ws5 v177 payload: symbol/icon images live in a version-independent
   static cache. Previously every version bump evicted ~477KB of
   picker symbol JPEGs + 512px icons and install re-downloaded them
   (cache:'reload') on a low-memory phone, though the files had not
   changed. Images are stale-while-revalidate at fetch time, so a
   corrected seal still refreshes in the background. */
const CACHE_STATIC = 'is-it-kosher-static-v1';
const SHARE_INBOX = 'share-inbox';
/* Perf audit Dec 19: './' dropped — it precached a second copy of
   index.html (18,348 B) under a different cache key; offline
   navigation to '/' already falls back to shellUrl() (index.html). */
/* Dec 21 low-memory camera kill: produce/establishments/local and
   resources.html are lazy (section-open) and are NOT precached —
   precaching 1.9MB of establishments on install competed for memory
   and bandwidth with the first scans. The fetch handler runtime-
   caches them on first use, so offline still works after one open.
   data/agencies.json likewise stays runtime-cached only. */
/* v166: bulk/alcohol/no-hechsher stay in the precache even though
   they are lazy-loaded now — precache is disk, not parsed heap, and
   it keeps the first lazy load working offline. */
/* WS4 payload: core shell precaches in parallel; lazy modules +
   picker symbol images (~477KB, JPEGs incompressible) precache
   sequentially AFTER core, so a version update's install burst does
   not compete with the first scans on a low-memory phone. Same files
   end up cached for offline; only the order/concurrency changes. */
const SHELL = ['index.html', 'styles.css', 'app.js', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png'];
/* ws4 v174: 512px install icons precache sequentially after core —
   install prompt fetches them over network anyway; core burst is
   what competes with first scans. Still cached for offline. */
const SHELL_LAZY = ['bulk.js', 'alcohol.js', 'no-hechsher.js', 'history.js',
  /* ws4 v178: match/share lazy-loaded by app.js; precached here
     (disk, sequential) so first use works offline. */
  'match.js', 'share.js',
  /* v119: NO data precached — no agency/drink/answer data in SHELL;
     all data/*.json is runtime-cached on first fetch only */
  /* Drink-list data is NOT precached: alcohol.js lazy-fetches it when
     a drink section is first used, and precaching ~430 KB of it on
     every update competed with the user's first scans for memory/
     bandwidth (Dec 19 white-screen audit). Runtime caching still
     stores it after first use for offline. */
];
const SHELL_STATIC = ['icon-512.png', 'icon-maskable-512.png',
  'symbols/nks-national-kosher-supervision.jpg', 'symbols/k-in-peru-outline-schematic.svg',
  'symbols/nsk-variant-1.jpg', 'symbols/nsk-variant-2.jpg',
  'symbols/nsk-variant-3.jpg', 'symbols/nsk-variant-4.jpg',
  'symbols/badatz-amsterdam.jpg', 'symbols/lamed-k.jpg', 'symbols/ka-kosher-mexico.jpg',
  'symbols/bka.jpg', 'symbols/rabbanut-lachish.jpg', 'symbols/badatz-bnei-zion.jpg',
  'symbols/badatz-hidur-hakashrut-petach-tikva.jpg', 'symbols/chief-rabbinate-chalak-red-sticker.jpg',
  'symbols/variants/weissmandl-circle-seal.jpg'];
self.addEventListener('install', e => {
  /* Per-file precache, cache:'reload': addAll was atomic (one 404 killed
     the whole SW: no offline, no share target) and could store HTTP-cached
     stale code in the new cache. A missing optional file now just means
     network-first fetches it on first use. */
  /* Cache Storage itself can be unavailable/quota-full: that must not
     fail install (no SW = no offline, no share target). Precache is
     best-effort; install is best-effort. */
  e.waitUntil((async () => {
    try {
      const c = await caches.open(CACHE);
      const cs = await caches.open(CACHE_STATIC);
      const putTo = (cache, u) =>
        fetchWithDeadline(new Request(new URL(u, (self.registration && self.registration.scope) || location.origin + '/'), { cache: 'reload' }), undefined, 15000)
          .then(r => { if (r.ok) return cache.put(u, r); })
          .catch(() => { /* offline install: runtime caching fills in */ });
      const put = u => putTo(c, u);
      await Promise.all(SHELL.map(put));
      for (const u of SHELL_LAZY) await put(u); // sequential, see above
      /* Static images: fetch only the ones not already cached from a
         previous version — the update burst drops by ~477KB. */
      for (const u of SHELL_STATIC) {
        const hit = await cs.match(u).catch(() => undefined);
        if (!hit) await putTo(cs, u);
      }
    } catch (err) { /* runtime caching fills in */ }
    /* v127: no skipWaiting — a new worker waits and applies on next
       launch; it never interrupts a displayed result. */
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter(k => k !== CACHE && k !== CACHE_STATIC && k !== SHARE_INBOX).map(k => caches.delete(k)));
    } catch (err) { /* old caches linger; activation must still claim */ }
    try { await self.clients.claim(); } catch (err) {}
  })());
});
/* One cache entry per path: ?v=118 / ?v=119 / junk queries must not pile
   up duplicates or miss the precached copy offline. */
function cacheKey(url) { const u = new URL(url); u.search = ''; return u.href; }
function putCached(e, url, response) {
  if (!response || response.status !== 200) return;
  const copy = response.clone();
  /* ws5 v177: runtime-cached images go to the static cache so a
     version bump does not evict every symbol/produce photo the user
     has already downloaded. */
  const name = /\.(?:png|jpe?g|svg|webp|gif)$/i.test(url.pathname)
    ? CACHE_STATIC : CACHE;
  e.waitUntil(caches.open(name).then(c => c.put(cacheKey(url), copy)).catch(() => { /* quota: response still served */ }));
}
function shellUrl() {
  return new URL('index.html', (self.registration && self.registration.scope) || location.origin + '/');
}
function matchCached(url) {
  return caches.match(cacheKey(url), { ignoreSearch: true }).catch(() => undefined);
}
/* Network audit Dec 19: a stalled (not failed) connection previously
   hung everything cache could have served — network-first only fell
   back on rejection, and one hung precache file blocked install /
   skipWaiting, so a safety-fix SW might never activate on weak signal.
   fetchWithDeadline aborts at the deadline (covers body reads: the
   timer is not cleared at headers). Guards keep very old SW engines
   on the plain-fetch path. */
function fetchWithDeadline(request, init, ms) {
  if (typeof setTimeout === 'undefined' || typeof AbortController === 'undefined')
    return fetch(request, init);
  let ctl = null;
  try { ctl = new AbortController(); } catch (err) { return fetch(request, init); }
  const opts = Object.assign({}, init || {}, { signal: ctl.signal });
  const timer = setTimeout(() => { try { ctl.abort(); } catch (err) {} }, ms);
  if (timer && timer.unref) timer.unref();
  return fetch(request, opts).then(
    r => r,
    e => { clearTimeout(timer); throw e; });
}
const STALL_MS = 5000; // network-first: cache wins after this, refresh continues
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Web Share Target POST (manifest share_target): stash photos+question
  // in share-inbox, redirect into the app; app.js consumeSharedPhoto()
  // reads and deletes it. Must run BEFORE the non-GET early return.
  if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    /* Deep-link audit Dec 19: a cross-site page can auto-submit a form
       POST to /share-target (SW intercepts scope navigations), which
       would stash attacker photo/text and auto-scan it. The OS share
       sheet is not cross-site (Sec-Fetch-Site: none/same-origin or
       absent on older browsers); reject only the explicit cross-site
       case so genuine shares keep working everywhere. */
    if (e.request.headers.get('sec-fetch-site') === 'cross-site') {
      e.respondWith(Response.redirect(new URL('./', e.request.url), 303));
      return;
    }
    e.respondWith((async () => {
      /* Queue 9 audit: cap/filter HERE, before storing — the inbox
         previously stored every file (any type/size/count), so one
         huge share could blow the cache quota and the unhandled
         rejection left the user on a browser error page. Filenames
         are percent-encoded: a raw non-Latin-1 name (e.g. Hebrew)
         throws in a Response header. Any failure still redirects
         into the app with an explanation. */
      try {
        const form = await e.request.formData();
        await caches.delete(SHARE_INBOX); // no stale photos from an earlier share
        const cache = await caches.open(SHARE_INBOX);
        /* Text fields are sharer-controlled: strings only (a file part
           under these names stringified to "[object Object]"), capped
           before storing so a huge share cannot blow the cache quota.
           ts lets the app refuse a stale inbox (crafted-link trigger). */
        const strField = (name, cap) => {
          const v = form.get(name);
          return typeof v === 'string' ? v.slice(0, cap) : '';
        };
        const meta = { title: strField('title', 500), text: strField('text', 2000),
                       url: strField('url', 2000), count: 0, skipped: 0,
                       ts: Date.now() };
        for (const f of form.getAll('photos')) {
          /* Ingest audit Dec 19, same rule as the app gate: SVG (a
             drawing file, not a photo) is skipped; an unknown claimed
             type (empty / octet-stream on real JPEG/HEIC bytes from
             some Android shares) is stored and the decoder decides. */
          const ftype = String((f && f.type) || '').split(';')[0].trim().toLowerCase();
          if (!f || !f.size || ftype === 'image/svg+xml' ||
              (ftype && ftype !== 'application/octet-stream'
               && ftype !== 'binary/octet-stream' && !/^image\//.test(ftype)) ||
              f.size > 25 * 1024 * 1024 || meta.count >= 20) { meta.skipped++; continue; }
          await cache.put('./shared-photo-' + meta.count,
            new Response(f, { headers: { 'Content-Type': /^image\//.test(ftype) ? ftype : 'image/jpeg',
                                          'X-File-Name': encodeURIComponent(f.name || 'shared.jpg') } }));
          meta.count++;
        }
        await cache.put('./shared-meta', new Response(JSON.stringify(meta),
          { headers: { 'Content-Type': 'application/json' } }));
        return Response.redirect(new URL('./?shared=1', e.request.url), 303);
      } catch (err) {
        try { await caches.delete(SHARE_INBOX); } catch (e2) { /* redirect anyway */ }
        return Response.redirect(new URL('./?shared=error', e.request.url), 303);
      }
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // symbol images / OCR CDN: network
  /* API/function calls and the version probe must never be served from or
     written to the SW cache (version.json is no-store by design; a cached
     copy could mask a required update). */
  if (url.pathname.startsWith('/.netlify/') || url.pathname.endsWith('/version.json')) return;
  const isNavigate = e.request.mode === 'navigate';
  /* Network-first for code/data/manifest/navigation: cache-first shell
     served stale verdict logic after a publish (Dec 16: v38 logic ran
     after v40 was live). A server error falls back to the cached copy
     instead of overwriting it (cache poisoning) or blanking the app
     mid-deploy; only a cache miss surfaces the error. */
  if (isNavigate || url.pathname.includes('/data/') ||
      /\.(?:html|js|css|json|webmanifest)$/.test(url.pathname) || url.pathname.endsWith('/')) {
    e.respondWith((async () => {
      let putP = null;
      const networkP = (async () => {
        try {
          const r = await fetch(e.request, isNavigate ? undefined : { cache: 'no-cache' });
          if (r.ok) {
            if (r.status === 200) {
              const copy = r.clone();
              putP = caches.open(CACHE).then(c => c.put(cacheKey(url), copy))
                .catch(() => { /* quota: response still served */ });
              try { e.waitUntil(putP); } catch (err) { /* stall path chains putP below */ }
            }
            return r;
          }
          const hit = await matchCached(url) ||
            (isNavigate ? await matchCached(shellUrl()) : undefined);
          return hit || r;
        } catch (err) {
          const hit = await matchCached(url) ||
            (isNavigate ? await matchCached(shellUrl()) : undefined);
          if (hit) return hit;
          if (isNavigate) return new Response(
            '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
            '<title>Is It Kosher?</title><p style="font-family:sans-serif;padding:24px">' +
            'You are offline and the app is not saved on this device yet. ' +
            'Reconnect once to load Is It Kosher?, then it works offline for symbol lists.</p>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
          throw err;
        }
      })();
      /* Stall, not failure: after STALL_MS a cached copy wins and the
         network request keeps running in the background to refresh
         the cache for next load (safety fixes still land, one load
         later on a stalled connection). No cache = keep waiting for
         the network exactly as before. */
      if (typeof setTimeout === 'undefined') return networkP;
      let timer = null;
      const stall = new Promise(res => { timer = setTimeout(() => res(null), STALL_MS); });
      if (timer && timer.unref) timer.unref();
      const first = await Promise.race([networkP.then(r => ({ r })), stall]);
      if (first) { clearTimeout(timer); return first.r; }
      const hit = await matchCached(url) ||
        (isNavigate ? await matchCached(shellUrl()) : undefined);
      if (!hit) return networkP;
      try { e.waitUntil(networkP.then(() => putP).catch(() => {})); } catch (err) {}
      return hit;
    })());
    return;
  }
  /* Everything else same-origin (icons, local symbol images):
     stale-while-revalidate — instant offline copy, background refresh so
     a changed icon/image is not stuck cache-first until a cache bump;
     runtime misses are stored for offline. */
  e.respondWith((async () => {
    const hit = await matchCached(url);
    const network = fetchWithDeadline(e.request, undefined, 15000).then(r => { if (r.ok) putCached(e, url, r); return r; });
    if (hit) { e.waitUntil(network.catch(() => {})); return hit; }
    return network;
  })());
});

