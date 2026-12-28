'use strict';
/* Past searches (Sholom Dec 16, 2026): every uploaded picture + the response
   it got, saved on THIS device (IndexedDB; localStorage fallback), revisit
   and recheck the same photo for updated information.
   Training database (BETA, Sholom Dec 16, 2026): sharing is ON BY DEFAULT
   while the app is in beta testing, with a clear notice on the scan screen
   and an easy off link in the beta notice on the Check photo screen. A prior explicit choice (on or
   off, any consent version) is always respected — default-on only applies
   when the user has never chosen. Copies are resized JPEGs re-encoded on
   the device, so EXIF/location metadata is stripped before upload. The
   server side is netlify/functions/training.mjs, which stores submissions
   in Netlify Blobs (site store "training-submissions"); if storage is
   unreachable uploads stay queued on-device and say so. */
(function (global) {
  const CONSENT_KEY = 'trainingConsentV1';
  const CONSENT_VERSION = 2; // v2 = beta default-on (Dec 16, 2026)
  const LS_KEY = 'pastSearchesV1';
  const MAX_ENTRIES = 300;        // IndexedDB
  const MAX_LS_ENTRIES = 20;      // localStorage fallback (quota)
  const MAX_CHECKS_KEPT = 5;
  /* Strip bidi controls at display/replay sinks (RTL audit Dec 19). */
  const stripBidi = s => String(s ?? '').replace(/[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g, '');
  const esc = s => stripBidi(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nowIso = () => new Date().toISOString();
  /* Passover mode is a viewing-time state: an answer saved with the
     mode OFF must not reappear as a bare year-round Recommended when
     viewed with the mode ON (and vice versa the stored line is left
     as the record of that scan). Inject the line the stored HTML
     lacks, from its own label facts only. */
  function passoverHistoryLine(html) {
    if (!global._passoverMode) return '';
    const h = String(html || '');
    if (/data-passover-line|Passover mode:/.test(h)) return '';
    if (!/✅|ℹ️/.test(h)) return '';
    if (/NOT Kosher for Passover \(label wording\)/.test(h))
      return '<p class="result-warning" data-passover-line="1">🫓 <strong>Passover mode:</strong> label says NOT Kosher for Passover.</p>';
    if (/<strong>(?:[^<]*·\s*)?Kosher for Passover/.test(h))
      return '<p class="passover-line" data-passover-line="1">🫓 <strong>Passover mode:</strong> Kosher for Passover wording was read on the label — kitniyot status: check the facts in the answer below or ask your rabbi.</p>';
    return '<p class="result-warning" data-passover-line="1">🫓 <strong>Passover mode:</strong> not confirmed for Pesach — the saved verdict below is year-round only. Look for כשר לפסח on the package, tap Recheck, or ask a rabbi.</p>';
  }
  const uid = () => (global.crypto && crypto.randomUUID) ? crypto.randomUUID()
    : 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  /* Multi-tab audit Dec 19: IndexedDB writes fire no storage event, so a
     second tab kept showing deleted entries / a stale consent toggle.
     BroadcastChannel carries "history changed" + consent choices between
     tabs of this origin; receivers re-read storage (never trust the
     message for entry data). Best-effort: unsupported browsers keep the
     storage-event path in wire(). */
  let historyChannel = null, bcRenderTimer = null;
  function notifyTabs(msg) { try { if (historyChannel) historyChannel.postMessage(msg); } catch (e) {} }
  function scheduleRender() {
    if (bcRenderTimer) return;
    bcRenderTimer = setTimeout(() => { bcRenderTimer = null; render(); }, 400);
  }
  try {
    if (global.BroadcastChannel) {
      historyChannel = new global.BroadcastChannel('is-it-kosher-history');
      /* Node test harnesses: a ref'd channel keeps the process alive
         forever after tests pass. Browsers have no unref (no-op there);
         where it exists the channel still delivers while the process
         runs for other reasons. */
      if (historyChannel.unref) historyChannel.unref();
      historyChannel.onmessage = e => {
        const m = (e && e.data) || {};
        if (m.type === 'consent' && typeof m.on === 'boolean') {
          /* Mirror the choice even if the other tab could not persist
             it (quota/private mode): its session-only OFF must stop
             THIS tab's queue too, not just its own. */
          consentOverride = { on: m.on, version: CONSENT_VERSION, at: m.at || null };
          scheduleRender();
          if (m.on) queueExisting();
        } else if (m.type === 'history') scheduleRender();
      };
    }
  } catch (e) { historyChannel = null; }

  /* ---------- consent ---------- */
  /* Session override: if persisting a choice fails (quota/private mode),
     the choice still holds for this session — turning sharing OFF must
     never silently revert to the beta default-on. */
  let consentOverride = null, consentNote = '';
  function getConsent() {
    if (consentOverride) return consentOverride;
    let raw = null;
    try { raw = global.localStorage.getItem(CONSENT_KEY); }
    catch (e) { /* Storage unreadable (blocked/private mode): an explicit
       OFF may exist but cannot be read. Fail CLOSED like a corrupted
       record — never as "never chosen" beta default-on (storage audit
       Dec 19). */
      return { on: false, version: CONSENT_VERSION, at: null, unavailable: true }; }
    if (raw == null) // Never chosen: beta default ON.
      return { on: true, version: CONSENT_VERSION, at: null, defaulted: true };
    try { const c = JSON.parse(raw);
      // Any stored record is an explicit user choice (incl. v1 off) — respect it.
      if (c && typeof c.on === 'boolean') return { on: c.on, version: CONSENT_VERSION, at: c.at || null };
    } catch (e) {}
    /* A record EXISTS but is corrupted/truncated: it was an explicit
       choice whose value we can no longer read. Fail CLOSED (off) —
       reverting to default-on would upload the backlog of a user who
       may have turned sharing off. */
    return { on: false, version: CONSENT_VERSION, at: null, corrupted: true };
  }
  /* Entries scanned while sharing was OFF ('not-consented') are never
     retroactively queued when sharing turns back on — they were taken
     under an explicit off. Legacy entries with no uploadState (pre-
     feature backlog under beta default-on) and retryable failures do
     queue; terminal failures stop after MAX_UPLOAD_ATTEMPTS. */
  const MAX_UPLOAD_ATTEMPTS = 3;
  const queueable = light => light.uploadState !== 'uploaded'
    && light.uploadState !== 'queued' && light.uploadState !== 'not-consented'
    && !(light.uploadState === 'failed' && (light.uploadAttempts || 0) >= MAX_UPLOAD_ATTEMPTS);
  async function queueExisting() {
    if (!getConsent().on) return { sent: 0, note: queueNote };
    for (const light of await getAllLight()) {
      if (queueable(light)) {
        await enqueueWrite(async () => {
          const e = await getOne(light.id); if (!e) return;
          e.uploadState = 'queued'; await put(e);
        });
      }
    }
    return processTrainingQueue();
  }
  async function setConsent(on) {
    const c = { on: !!on, version: CONSENT_VERSION, at: nowIso() };
    try { global.localStorage.setItem(CONSENT_KEY, JSON.stringify(c));
      consentOverride = null; consentNote = '';
    } catch (e) {
      consentOverride = c;
      consentNote = 'Your sharing choice could not be saved on this device — it stays '
        + (on ? 'on' : 'off') + ' for this session. Check device storage, then set it again.';
    }
    for (const light of await getAllLight()) {
      const want = on && queueable(light) ? 'queued'
        : !on && light.uploadState === 'queued' ? 'not-consented' : null;
      if (!want) continue;
      await enqueueWrite(async () => {
        const e = await getOne(light.id); if (!e) return;
        e.uploadState = want; await put(e);
      });
    }
    notifyTabs({ type: 'consent', on: !!on, at: c.at });
    render();
    if (on) processTrainingQueue();
    return c;
  }

  /* ---------- storage: IndexedDB, localStorage fallback ---------- */
  let dbPromise = null;
  function openDb() {
    let factory = null;
    try { factory = global.indexedDB; } catch (e) { /* blocked getter */ }
    if (!factory) return Promise.reject(new Error('no indexedDB'));
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        let req, settled = false;
        /* open() itself can throw synchronously (blocked storage):
           that used to cache a rejected promise forever, so IndexedDB
           never recovered this session even after unblocking. */
        try { req = factory.open('is-it-kosher', 1); }
        catch (e) { reject(e); return; }
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('scans')) {
            const store = db.createObjectStore('scans', { keyPath: 'id' });
            store.createIndex('createdAt', 'createdAt');
            store.createIndex('hash', 'hash');
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          if (settled) { try { db.close(); } catch (e) {} return; }
          settled = true;
          try { db.onversionchange = () => {
            try { db.close(); } catch (e) {} dbPromise = null; }; } catch (e) {}
          resolve(db);
        };
        req.onerror = () => { settled = true; reject(req.error); };
        // Blocked by another tab's older version: fail (LS fallback)
        // instead of hanging every history call forever, and allow retry.
        req.onblocked = () => { settled = true; reject(new Error('indexedDB blocked')); };
      });
      /* A failed open must not poison the session: clear the cached
         promise so the next call retries. */
      dbPromise.catch(() => { dbPromise = null; });
    }
    return dbPromise;
  }
  const idb = (mode, fn) => openDb().then(db => new Promise((resolve, reject) => {
    let req;
    try {
      const tx = db.transaction('scans', mode);
      req = fn(tx.objectStore('scans'));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
      /* Quota/commit abort fires ONLY the abort event (no request or
         tx error): without this the promise hung forever and the
         serialized write chain was dead for the session. */
      tx.onabort = () => reject(tx.error || new Error('indexedDB transaction aborted'));
      if (req) req.onerror = () => reject(req.error);
    } catch (e) { reject(e); }
  })).catch(e => {
    /* Closed connection / missing store: drop the cached handle so
       the next call reopens instead of failing all session. Quota
       aborts keep the (still usable) connection. */
    if (e && (e.name === 'InvalidStateError' || e.name === 'NotFoundError'))
      dbPromise = null;
    throw e;
  });
  const usingIdb = () => { try { return !!global.indexedDB; } catch (e) { return false; } };
  // Stored state is untrusted (quota truncation, older builds, manual
  // edits): a non-array, null rows, or ids that cannot safely round-trip
  // through the render onclick attributes must never throw or break
  // recording — drop them on read, keep the well-formed entries.
  const validEntry = e => !!e && typeof e === 'object' && !Array.isArray(e)
    && typeof e.id === 'string' && /^[A-Za-z0-9_-]+$/.test(e.id);
  /* Wrong-shape nested fields (checks/photos/state as object/string/
     number) crashed render/export/record/update and poisoned the
     training queue (non-string dataUrl .split threw, blocking every
     later entry). Coerce every field to its shape on read. Never
     mint uploadId here: a fresh id per read would break markUpload
     matching and double-submit. */
  const normalizeEntry = e => {
    if (!validEntry(e)) return null;
    const obj = v => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
    const str = v => typeof v === 'string' ? v : '';
    e.checks = (Array.isArray(e.checks) ? e.checks : [])
      .filter(c => c && typeof c === 'object' && !Array.isArray(c));
    e.photos = (Array.isArray(e.photos) ? e.photos : [])
      .filter(p => p && typeof p === 'object' && !Array.isArray(p))
      .map(p => { p.dataUrl = str(p.dataUrl); p.thumbDataUrl = str(p.thumbDataUrl); return p; });
    e.state = obj(e.state);
    e.thumbDataUrl = str(e.thumbDataUrl);
    e.responseHtml = str(e.responseHtml); e.summary = str(e.summary);
    e.uploadAttempts = (Number.isInteger(e.uploadAttempts) && e.uploadAttempts > 0)
      ? e.uploadAttempts : 0;
    return e;
  };
  function lsRead() {
    try {
      const v = JSON.parse(global.localStorage.getItem(LS_KEY) || '[]');
      if (!Array.isArray(v)) return [];
      const seen = new Set(), out = [];
      for (const e of v) { const n = normalizeEntry(e);
        if (n && !seen.has(n.id)) { seen.add(n.id); out.push(n); } }
      return out;
    } catch (e) { return []; }
  }
  function lsWrite(list) {
    // Fallback quota guard: keep newest MAX_LS_ENTRIES, drop oldest on quota.
    // Returns what was ACTUALLY written: if even one entry cannot be
    // stored, return [] so callers report stored=false instead of
    // claiming a save that never happened.
    let trimmed = list.slice(0, MAX_LS_ENTRIES);
    for (;;) {
      try { global.localStorage.setItem(LS_KEY, JSON.stringify(trimmed)); return trimmed; }
      catch (e) { if (trimmed.length <= 1) return []; trimmed = trimmed.slice(0, -1); }
    }
  }
  // Blobs cannot go in localStorage: fallback entries keep dataURLs only.
  const stripBlobs = e => JSON.parse(JSON.stringify(e, (k, v) => (k === 'blob' ? undefined : v)));
  async function getAll() {
    let list;
    if (usingIdb()) { try { list = await idb('readonly', s => s.getAll()); } catch (e) { list = lsRead(); } }
    else list = lsRead();
    return (Array.isArray(list) ? list.map(normalizeEntry).filter(Boolean) : [])
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }
  /* Light listing + single-entry fetch (Android memory fix, Dec 16):
     getAll() deserializes EVERY saved photo/response into memory, and it
     ran on every scan (record, render, training queue). After dozens of
     test photos that alone can OOM/kill the tab mid-scan. Internal paths
     now list light records (no photos/response/state) via cursor and
     fetch one full entry at a time. getAll() remains for export/tests. */
  const lightOf = e => !validEntry(e) ? null : ({ id: e.id, hash: e.hash, kind: e.kind, createdAt: e.createdAt,
    updatedAt: e.updatedAt, summary: e.summary, uploadState: e.uploadState,
    uploadId: e.uploadId, uploadAttempts: e.uploadAttempts, thumbDataUrl: e.thumbDataUrl,
    checks: (Array.isArray(e.checks) ? e.checks : []).filter(c => c && typeof c === 'object')
      .map(c => ({ at: c.at, summary: c.summary })) });
  async function getOne(id) {
    if (!id) return null;
    if (usingIdb()) {
      try { const e = await idb('readonly', store => store.get(id));
        if (validEntry(e)) return normalizeEntry(e); }
      catch (err) { /* fall through to LS */ }
    }
    return lsRead().find(e => e.id === id) || null;
  }
  async function getAllLight() {
    let list = null;
    if (usingIdb()) {
      try {
        list = await openDb().then(db => new Promise((resolve, reject) => {
          const out = [];
          const tx = db.transaction('scans', 'readonly');
          const req = tx.objectStore('scans').openCursor();
          req.onsuccess = () => { const cur = req.result;
            if (cur) { const l = lightOf(cur.value); if (l) out.push(l); cur.continue(); } else resolve(out); };
          req.onerror = () => reject(req.error);
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error || new Error('indexedDB transaction aborted'));
        }));
      } catch (e) { list = null; }
    }
    if (!list) list = lsRead().map(lightOf).filter(Boolean);
    return list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }
  async function put(entry) {
    if (usingIdb()) { try { await idb('readwrite', s => s.put(entry));
      // Drop any stale localStorage copy from an earlier fallback period:
      // if IndexedDB later fails, the stale copy (old uploadState/verdict)
      // must not resurrect over the current entry.
      const ls = lsRead();
      if (ls.some(e => e.id === entry.id)) lsWrite(ls.filter(e => e.id !== entry.id));
      notifyTabs({ type: 'history' });
      return true; } catch (e) { /* fall through */ } }
    const list = lsRead().filter(e => e.id !== entry.id);
    list.unshift(stripBlobs(entry));
    const kept = lsWrite(list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))));
    notifyTabs({ type: 'history' });
    return kept.some(e => e.id === entry.id); // false = quota dropped it
  }
  async function remove(id) {
    let ok = true;
    if (usingIdb()) { try { await idb('readwrite', s => s.delete(id)); } catch (e) { ok = false; } }
    const rest = lsRead().filter(e => e.id !== id);
    if (rest.length || lsRead().length) { if (!lsWrite(rest).length && rest.length) ok = false; }
    const gone = ok && !(await getOne(id));
    if (gone) notifyTabs({ type: 'history' });
    return gone;
  }
  function clearAll() { return enqueueWrite(() => clearAllInner()); }
  async function clearAllInner() {
    let ok = true;
    if (usingIdb()) { try { await idb('readwrite', s => s.clear()); } catch (e) { ok = false; } }
    try { global.localStorage.removeItem(LS_KEY); } catch (e) { ok = false; }
    /* "Delete all from this device" must mean it: also drop the other
       search-derived stores (barcode product cache, correction log,
       pending-pick marker, shared-photo inbox). The sharing on/off
       choice and display preferences are kept — they are not searches. */
    for (const k of ['barcodeCache', 'corrections', 'pendingPick']) {
      try { global.localStorage.removeItem(k); } catch (e) {}
    }
    try { if (global.caches) await global.caches.delete('share-inbox'); } catch (e) {}
    const cleared = ok && (await getAllLight()).length === 0;
    if (cleared) notifyTabs({ type: 'history' });
    return cleared;
  }
  async function trim() {
    const list = await getAllLight();
    if (list.length <= MAX_ENTRIES) return;
    // Evict oldest first, but queued-not-yet-shared entries last: cap
    // eviction must not silently discard consented training photos
    // while uploaded ones (already safe server-side) are kept.
    const excess = list.length - MAX_ENTRIES;
    const oldestFirst = [...list].reverse();
    const victims = [...oldestFirst.filter(e => e.uploadState !== 'queued'),
                     ...oldestFirst.filter(e => e.uploadState === 'queued')].slice(0, excess);
    for (const e of victims) await remove(e.id);
  }

  /* ---------- photo preparation (resize + EXIF strip + hash) ---------- */
  async function sha256Hex(buf) {
    try {
      if (global.crypto && crypto.subtle) {
        const digest = await crypto.subtle.digest('SHA-256', buf);
        return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (e) {}
    const bytes = new Uint8Array(buf); let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < bytes.length; i++) { h1 = Math.imul(h1 ^ bytes[i], 0x01000193); h2 = Math.imul(h2 + bytes[i], 31); }
    return 'fnv' + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16) + bytes.length;
  }
  const blobToDataUrl = blob => new Promise((resolve, reject) => {
    const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob);
  });
  /* Compat audit Dec 19 (Safari 13.1-14 / in-app webviews):
     createImageBitmap is Safari 15+, Blob.arrayBuffer Safari 14.1+,
     TextEncoder missing in some webviews. preparePhoto used all three
     unguarded, so every history photo on those engines fell back to the
     ORIGINAL file (no thumbnail, EXIF intact, training re-encode then
     failed too) — and the >8MB hash path threw out of the catch block
     (.arrayBuffer().catch on a missing method), rejecting recordScan's
     photo prep entirely. Fallbacks below mirror app.js decodeBitmap's
     <img> path; verdict logic is untouched. */
  const encodeText = str => {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    const utf8 = unescape(encodeURIComponent(String(str || '')));
    const out = new Uint8Array(utf8.length);
    for (let i = 0; i < utf8.length; i++) out[i] = utf8.charCodeAt(i);
    return out;
  };
  const blobBytes = blob => {
    if (blob && typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result); r.onerror = reject;
      r.readAsArrayBuffer(blob);
    });
  };
  /* EXIF/orientation audit Dec 19: canvas re-encode strips EXIF, so
     decode must apply EXIF orientation first or the stripped copy is
     permanently sideways. app.js owns createOrientedBitmap (loaded by
     call time, like sniffImageSize); the local fallback covers app.js
     failing to load. Engines rejecting the option get their default. */
  const orientedBitmap = async (file, opts) => {
    if (typeof global.createOrientedBitmap === 'function')
      return global.createOrientedBitmap(file, opts);
    try {
      return await createImageBitmap(file, { ...(opts || {}), imageOrientation: 'from-image' });
    } catch (e) {
      /* v119: only an option-rejection (TypeError/NotSupportedError)
         earns a retry without imageOrientation. Any other failure
         (decode/memory) rethrown as-is: retrying it plain could
         materialize a second full-size bitmap. Mirrors app.js. */
      if (!e || (e.name !== 'TypeError' && e.name !== 'NotSupportedError'
          && e.name !== 'NotSupported')) throw e;
      return opts ? createImageBitmap(file, opts) : createImageBitmap(file);
    }
  };
  /* Decode via <img> to a canvas capped at maxPx (long side). Returns a
     canvas with width/height, usable everywhere the ImageBitmap was
     (drawImage source; close() is guarded at every call site). */
  const decodeViaImg = (file, maxPx) => new Promise((resolve, reject) => {
    let url = '';
    try { url = URL.createObjectURL(file); } catch (e) { reject(e); return; }
    const img = new Image();
    try { img.style.imageOrientation = 'from-image'; } catch (e) { /* default is from-image */ }
    const timer = setTimeout(() => { img.src = ''; try { URL.revokeObjectURL(url); } catch (e) {}
      reject(new Error('photo decode timed out')); }, 20000);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const scale = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight, 1));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        img.src = ''; try { URL.revokeObjectURL(url); } catch (e) {}
        resolve(c);
      } catch (e) { img.src = ''; try { URL.revokeObjectURL(url); } catch (e2) {} reject(e); }
    };
    img.onerror = () => { clearTimeout(timer); img.src = '';
      try { URL.revokeObjectURL(url); } catch (e) {}
      reject(new Error('photo could not be decoded')); };
    img.src = url;
  });
  async function preparePhoto(file, role) {
    // Returns {role, blob, dataUrl, thumbDataUrl, hash}. Re-encoding through
    // canvas strips EXIF (incl. GPS) and caps size for storage/training.
    // Low-memory: decoder downscales the LONG side to 1600 (resizeWidth
    // alone left portrait photos taller), canvases are released after
    // encoding, and with IndexedDB only the compressed blob is kept —
    // no duplicate base64 dataUrl of the same photo in memory/storage.
    if (!file) return null;
    if (file.__testDataUrl) { // harness hook
      return { role, blob: null, dataUrl: file.__testDataUrl, thumbDataUrl: file.__testDataUrl,
               exifStripped: true,
               hash: file.__testHash || await sha256Hex(encodeText(file.__testDataUrl)) };
    }
    let bmp = null;
    const release = c => { try { c.width = 0; c.height = 0; } catch (e) {} };
    try {
      /* resizeWidth UPSCALES small photos to 1600px (stored/training
         copy blurrier + bigger). Sniff first (app.js helper, loaded by
         call time): decode plain when already <=1600, else ask the
         decoder for the LONG side directly (no portrait re-decode). */
      const sniffed = (typeof global.sniffImageSize === 'function')
        ? await global.sniffImageSize(file).catch(() => null) : null;
      /* Ingest audit Dec 19: app.js decodeBitmap refuses >~120 MP
         unless the decoder itself downscales, but this path fell
         back to a PLAIN full decode (and the <img> path) — a tiny
         file declaring gigantic dimensions could kill the tab while
         merely saving history. Huge: decoder-resize only, and a
         result still over 1600 (resize ignored) fails to the
         original-file fallback below instead of mkBlob on it. */
      const huge = !!(sniffed && sniffed.width * sniffed.height > 120 * 1000 * 1000);
      if (typeof createImageBitmap !== 'function') {
        if (huge) throw new Error('photo dimensions too large to decode safely');
        bmp = await decodeViaImg(file, 1600); // Safari < 15: still strip EXIF + thumbnail
      } else if (sniffed && Math.max(sniffed.width, sniffed.height) <= 1600) {
        bmp = await orientedBitmap(file);
      } else {
        try { bmp = await orientedBitmap(file, sniffed && sniffed.height > sniffed.width
          ? { resizeHeight: 1600, resizeQuality: 'high' }
          : { resizeWidth: 1600, resizeQuality: 'high' }); }
        catch (e) { bmp = null; }
        if (bmp && huge && Math.max(bmp.width, bmp.height) > 1600) {
          if (bmp.close) bmp.close(); bmp = null;
          throw new Error('photo dimensions too large to decode safely');
        }
        if (bmp && bmp.height > 1600) {
          // Portrait: close before re-decoding the long side.
          if (bmp.close) bmp.close();
          bmp = await orientedBitmap(file, { resizeHeight: 1600, resizeQuality: 'high' });
          if (bmp && huge && Math.max(bmp.width, bmp.height) > 1600) {
            if (bmp.close) bmp.close(); bmp = null;
            throw new Error('photo dimensions too large to decode safely');
          }
        }
        if (!bmp) {
          if (huge) throw new Error('photo dimensions too large to decode safely');
          bmp = await orientedBitmap(file);
        }
      }
      const mkBlob = async (maxPx, q) => {
        const scale = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
        const mctx = c.getContext('2d');
        mctx.fillStyle = '#fff'; mctx.fillRect(0, 0, c.width, c.height);
        mctx.drawImage(bmp, 0, 0, c.width, c.height);
        const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', q));
        release(c);
        return blob;
      };
      const fullBlob = await mkBlob(1600, 0.85);
      const thumbBlob = await mkBlob(480, 0.8);
      if (bmp && bmp.close) bmp.close();
      else if (bmp) release(bmp); // img-fallback canvas: free backing store
      bmp = null;
      const thumbDataUrl = thumbBlob ? await blobToDataUrl(thumbBlob) : '';
      // dataUrl only where blobs cannot be stored (localStorage fallback).
      const dataUrl = (!usingIdb() && fullBlob) ? await blobToDataUrl(fullBlob) : '';
      const buf = fullBlob ? await blobBytes(fullBlob) : encodeText(dataUrl);
      // Canvas re-encode: EXIF (incl. GPS) is gone. Training may send as-is.
      return { role, blob: fullBlob, dataUrl, thumbDataUrl, exifStripped: true,
               hash: await sha256Hex(buf) };
    } catch (e) {
      if (bmp && bmp.close) bmp.close();
      // Never materialize a full-res original as a base64 dataUrl.
      const dataUrl = usingIdb() ? '' : await blobToDataUrl(file).catch(() => '');
      /* Hash must never carry the filename: it is sent to training, and
         filenames can be personal. Sample head/tail bytes instead. */
      let hash;
      if (file.size > 8 * 1024 * 1024 && file.slice) {
        const head = await blobBytes(file.slice(0, 65536)).catch(() => new ArrayBuffer(0));
        const tail = await blobBytes(file.slice(file.size - 65536)).catch(() => new ArrayBuffer(0));
        const joined = new Uint8Array(head.byteLength + tail.byteLength);
        joined.set(new Uint8Array(head)); joined.set(new Uint8Array(tail), head.byteLength);
        hash = 'big' + file.size + ':' + (await sha256Hex(joined.buffer)).slice(0, 32);
      } else {
        hash = await sha256Hex(file.size ? await blobBytes(file).catch(() => encodeText(dataUrl))
                                           : encodeText(dataUrl));
      }
      /* Original file kept for on-device recheck only: EXIF intact, so
         training must re-encode (or use the thumbnail), never send as-is. */
      return { role, blob: file, dataUrl, thumbDataUrl: '', exifStripped: false, hash };
    }
  }
  /* ---------- response html / summary ---------- */
  function stripTags(html) {
    return String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function summarize(html, fallback) {
    /* Picker/verdict section head wins over any earlier product/detail
       h3 (verdict-invariant audit Dec 19, bulk parity): a product
       heading "✅ Recommended Snacks" before a picker/Check section
       previously became the saved headline. Class token exact, head
       bounded to its own section. */
    const sectionHead = cls => {
      const src = String(html || '');
      const open = src.match(new RegExp(
        '<(?:section|article)[^>]*class="(?:[^"]*\\s)?' + cls + '(?=[\\s"])[^"]*"[^>]*>', 'i'));
      if (!open) return '';
      const rest = src.slice(open.index + open[0].length);
      const close = rest.search(/<\/(?:section|article)>/i);
      const inner = close >= 0 ? rest.slice(0, close) : rest;
      const hm = inner.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
      return hm ? stripTags(hm[1]) : '';
    };
    const heads = [...String(html || '').matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gi)]
      .map(x => stripTags(x[1])).filter(Boolean);
    let s = sectionHead('picker-card')
      || heads.find(h => /which symbol matches|probably one of these|is this your symbol/i.test(h))
      || sectionHead('verdict')
      || heads.find(h => /^(✅ Recommended(?:\s+[—–-]\s|\s+\(|\s+hechsher\b|$)|❌ (No reliable hechsher|No hechsher|Not recommended|Requires a reliable)|⚠️ Check needed|ℹ️ (Usually no hechsher|Not a food))/.test(h))
      || heads[0] || '';
    /* Multi-seal parity: the saved headline carries the verdict's
       also-on-package qualifier (other seals / missing-seal note),
       never a bare Recommended for a multi-seal package. */
    const text = stripTags(html);
    /* Saved headline must not drop the designation (Dairy/Pareve/
       meat/cholov...) shown in the full result (designation audit).
       Facts line = verdict section's strong-only paragraph; picker
       summaries have none pre-tap. */
    if (!/which symbol matches|probably one of these|is this your symbol/i.test(s)) {
      const secM = String(html || '').match(/<(?:section|article)[^>]*class="(?:[^"]*\s)?verdict(?=[\s"])[^"]*"[^>]*>([\s\S]*?)<\/(?:section|article)>/i);
      const factsM = secM && [...secM[1].matchAll(/<p><strong>([^<]{1,160})<\/strong><\/p>/gi)]
        .map(m => stripTags(m[1]))
        .find(x => /\b(dairy|pareve|parve|meat|glatt|cholov|chalav|chalev|(?:pas|pat)[\s-]+(?:yisroel|yisrael)|bishul|mevushal|fish)\b|חלבי|פרווה|בשרי/i.test(x));
      if (factsM && s && !s.includes(factsM)) s += ' · ' + factsM.slice(0, 90);
    }
    /* Correction audit Dec 19: saved headline must not present a
       user-selected symbol as a bare app verdict. */
    if (/You selected this symbol/.test(text) && s && !/which symbol matches|probably one of these|is this your symbol/i.test(s))
      s += ' · you selected the symbol';
    const also = text.match(/Also on this package: ([^.]+)\./);
    if (also && /^(✅|ℹ️)/.test(s))
      s = s.slice(0, 105) + ' · Also on this package: ' + also[1].slice(0, 45);
    else if (/Other seal\(s\) on this package/.test(text) && /^✅/.test(s))
      s = s.slice(0, 100) + ' · other seal(s) not confirmed';
    return (s || fallback || 'Photo result').slice(0, 160);
  }
  // blob: URLs die with the session — point stored responses at the saved
  // thumbnail instead. Symbol-crop dataURLs stay (they are the evidence).
  function sanitizeResponseHtml(html, thumbDataUrl) {
    /* The thumbnail is interpolated into a quoted attribute of stored
       HTML: only a strict raster dataURL may ride there, anything else
       (corrupt record, quote breakout) becomes empty (XSS audit Dec 19). */
    const thumb = safeThumb(thumbDataUrl);
    let out = String(html || '').replace(/src="blob:[^"]*"/g, `src="${thumb}"`);
    out = out.replace(/data-fallback="blob:[^"]*"/g, `data-fallback="${thumb}"`);
    // Quota guard on BOTH backends (bulk writes 20 entries at once):
    // crop dataURLs are evidence, but a multi-MB response must not blow
    // the store and silently lose the entry — the thumbnail stands in.
    if (out.length > (usingIdb() ? 600000 : 350000))
      out = out.replace(/src="data:image[^"]*"/g, `src="${thumb}"`);
    return out;
  }
  /* Stored response HTML is replayed into the page on View. It is
     app-generated with esc() at scan time, but the stored record itself
     is untrusted (older builds, corruption, manual edits, a future
     escaping miss): strip anything executable before replay, keeping
     only the app's own known handlers so a saved picker/share still
     works. Archival (previous-answer) HTML gets NO handlers at all —
     its picker tiles would index into the CURRENT picker state.
     Retry/crop handlers pass `this` so app.js can verify the button's
     owner entry; legacy no-owner forms stay listed only so the tap
     reaches app.js's fail-closed refusal instead of silently dying. */
  const SAFE_ONCLICK = /^(?:pickSymbol\(\d+,this\)|pickerNone\(this\)|pickerUnclear\(this\)|showPickerAgain\(this\)|submitPicker\(this\)|shareResult\(this\)|copyResultText\(this\)|shareRabbiCard\(this\)|toggleSharpenView\(this\)|retryLastPhoto\((?:this)?\)|deepIdentify\(this\)|openCropSelector\('(?:symbol|barcode)'(?:,this)?\)|askGroup\('(?:[^'\\]|\\.)*'\)|showAgencyByName\('(?:[^'\\]|\\.)*'\)|symbolImgFallback\(this\)|if\(this\.dataset\.fallback&&this\.src!==this\.dataset\.fallback\)this\.src=this\.dataset\.fallback|this\.classList\.toggle\('zoomed'\)|var c=this\.closest\('\.scan-response'\);\(c\|\|document\)\.querySelectorAll\('\.uploaded-symbol-img'\).forEach\(function\(z\)\{z\.style\.filter=z\.style\.filter\?'':'invert\(1\) contrast\(1\.8\)'\}\))$/;
  /* Attribute values are entity-decoded by the browser BEFORE a handler
     is parsed as JS or a URL scheme is read, so the checks below must
     see the decoded form: askGroup('x&#39;);alert(1);//') and
     href="&#106;avascript:..." passed the old literal regexes and
     executed on tap (XSS audit Dec 19). Decode numeric + the named
     entities that can hide a quote/scheme, then judge. */
  function decodeAttrEntities(v) {
    return String(v || '')
      .replace(/&#x([0-9a-f]+);?/gi, (m, h) => { const cp = parseInt(h, 16);
        return cp >= 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : ''; })
      .replace(/&#(\d+);?/g, (m, d) => { const cp = Number(d);
        return cp >= 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : ''; })
      .replace(/&(amp|lt|gt|quot|apos|tab|newline|colon);/gi,
        (m, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
                     tab: '\t', newline: '\n', colon: ':' }[n.toLowerCase()]));
  }
  function storedUrlOk(attr, raw) {
    /* Browsers strip tab/newline/CR anywhere in a URL and leading
       C0/space before reading the scheme (java\tscript: executes). */
    const v = decodeAttrEntities(raw).replace(/[\t\n\r]/g, '')
      .replace(/^[\u0000-\u0020]+/, '');
    if (!v || v.startsWith('#')) return true;
    if (/^(?:https?:|mailto:|tel:)/i.test(v)) return true;
    if (attr === 'src' && /^(?:blob:|data:image\/(?:png|jpeg|gif|webp);)/i.test(v)) return true;
    /* Relative path only: no scheme, no protocol-relative //host, no
       backslash (browsers normalize \\ to / in special-scheme URLs). */
    return !/^[a-z][a-z0-9+.-]*:/i.test(v) && !v.startsWith('//') && !v.includes('\\');
  }
  function sanitizeStoredHtml(html, archival) {
    let out = stripBidi(String(html || ''));
    /* v235 (Sholom Dec 22): past results viewed by choice are as
       neat as fresh ones — strip the old How/More-details/checking
       sections (nested, so DOM removal, not regex) before the
       regex sanitizer below. */
    try {
      if (typeof DOMParser !== 'undefined') {
        const doc = new DOMParser().parseFromString(out, 'text/html');
        if (doc && doc.body) {
          doc.body.querySelectorAll('.how-details, .result-more,'
            + ' .checking-notes, .scan-process, .scan-process-summary,'
            + ' .related-notes, .research-how')
            .forEach(el => el.remove());
          /* Legacy narrowing repair (nested cards from the old
             oneScanResponse bug): flatten to sections. */
          doc.body.querySelectorAll('.scan-response article.card')
            .forEach(el => {
              const sec = doc.createElement('section');
              sec.className = 'result-section'
                + [...el.classList].filter(c => c !== 'card')
                    .map(c => ' ' + c).join('');
              [...el.attributes].forEach(a => {
                if (a.name !== 'class') sec.setAttribute(a.name, a.value); });
              sec.innerHTML = el.innerHTML;
              el.replaceWith(sec);
            });
          out = doc.body.innerHTML;
        }
      }
    } catch (e) { /* regex sanitizer below still applies */ }
    /* Elements the app never stores; svg/math/video are mutation-XSS
       and handler carriers, the rest load/navigate/submit. */
    out = out.replace(/<\s*(script|iframe|object|embed|form|base|meta|link|title|textarea|select|input|style|svg|math|video|audio|source|track|frame|frameset|applet|isindex|keygen)(?=[\s/>])[\s\S]*?(?:<\/\s*\1\s*>|\/>|>)/gi, '');
    out = out.replace(/<\/?\s*(script|iframe|object|embed|form|base|meta|link|title|textarea|select|input|style|svg|math|video|audio|source|track|frame|frameset|applet|isindex|keygen)(?=[\s/>])[^>]*>/gi, '');
    const handlerOk = code => !archival
      && !/&(?:#\d+|#x[0-9a-f]+|[a-z]+);/i.test(code) // entity = decoded quote/paren smuggling
      && SAFE_ONCLICK.test(code.trim());
    out = out.replace(/\son\w+\s*=\s*"([^"]*)"/gi, (m, code) => handlerOk(code) ? m : '');
    out = out.replace(/\son\w+\s*=\s*'([^']*)'/gi, (m, code) => handlerOk(code) ? m : '');
    out = out.replace(/\son\w+\s*=\s*(?![\"'])[^\s>]+/gi, '');
    /* URL attributes in every quoting style, judged decoded. Anything
       not clearly web/relative/raster-image loses the attribute. */
    out = out.replace(/\s(href|src|action|formaction|xlink:href|poster|cite|background|dynsrc|ping|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      (m, attr, dq, sq, uq) => {
        const name = attr.toLowerCase();
        if (name === 'ping' || name === 'srcset' || name === 'background' || name === 'dynsrc')
          return ''; // never stored by the app; tracking/legacy carriers
        return storedUrlOk(name, dq ?? sq ?? uq ?? '') ? m : '';
      });
    out = out.replace(/\ssrcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    out = out.replace(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      (m, dq, sq, uq) => /expression|javascript:|vbscript:|url\s*\(|behavior|-moz-binding/i
        .test(decodeAttrEntities(dq ?? sq ?? uq ?? '')) ? '' : m);
    return out;
  }
  const safeThumb = u => /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(u || ''))
    ? String(u) : '';

  /* ---------- serialized writes (race audit Dec 19) ----------
     recordScan/updateResponse/remove are read-modify-write over
     awaits (photo encode, IndexedDB). Concurrent calls — barcode +
     seal finishing together, a picker tap during the scan's own
     save, delete during a save — each read the pre-write state and
     the last put silently clobbered the others (duplicate entries
     for one photo, lost picker verdict). One queue for every
     entry mutation; reads stay unqueued. */
  let writeChain = Promise.resolve();
  function enqueueWrite(fn) {
    /* Multi-tab audit Dec 19: writeChain serializes only THIS tab. Two
       tabs recording at once (or delete vs picker-tap) read-modify-write
       the same entry — and in the localStorage fallback the whole list —
       so the last put clobbered the other tab's scan. Web Locks extends
       the same serialization across tabs where available; the in-tab
       chain stays as the fallback and ordering guarantee. No nested
       enqueueWrite is awaited inside fn, so the lock cannot deadlock. */
    const runLocked = async () => {
      const locks = global.navigator && global.navigator.locks;
      if (locks && locks.request) {
        let started = false;
        try {
          return await locks.request('is-it-kosher-history-write',
            async () => { started = true; return fn(); });
        } catch (e) { if (started) throw e; /* lock unavailable: run unlocked */ }
      }
      return fn();
    };
    const run = writeChain.then(runLocked, runLocked);
    writeChain = run.catch(() => {});
    return run;
  }

  /* ---------- record / update ---------- */
  /* recordScan({kind, file, extraFiles:[{file,role}], responseHtml, summary,
                 state, historyId, recheck}) -> entry
     Same photo (hash+kind) or explicit historyId updates the existing entry:
     the previous response is kept under checks[] so updated information is
     visible instead of silently replacing history. */
  function recordScan(opts) { return enqueueWrite(() => recordScanInner(opts)); }
  async function recordScanInner(opts) {
    opts = opts || {};
    const primary = await preparePhoto(opts.file, opts.kind === 'seal' ? 'seal' : opts.kind === 'barcode' ? 'barcode' : 'package');
    const extras = [];
    for (const x of (opts.extraFiles || [])) { const p = await preparePhoto(x.file, x.role); if (p) extras.push(p); }
    const photos = [primary, ...extras].filter(Boolean);
    const hash = primary ? primary.hash : (opts.hash || uid());
    const lights = await getAllLight();
    const found = (opts.historyId && lights.find(e => e.id === opts.historyId))
      || lights.find(e => e.hash === hash && e.kind === (opts.kind || 'package'));
    let entry = found ? await getOne(found.id) : null;
    const thumb = primary ? primary.thumbDataUrl : '';
    const responseHtml = sanitizeResponseHtml(opts.responseHtml || '', thumb);
    const summary = opts.summary || summarize(responseHtml);
    const photoError = String(opts.photoError || (opts.state && opts.state.photoError) || '').slice(0, 200);
    const at = nowIso();
    if (!entry) {
      entry = { id: uid(), hash, kind: opts.kind || 'package', createdAt: at, updatedAt: at,
                photos, thumbDataUrl: thumb, responseHtml, summary, state: opts.state || {},
                checks: [{ at, summary }], uploadState: getConsent().on ? 'queued' : 'not-consented',
                uploadId: uid(), consentVersion: CONSENT_VERSION, photoError };
    } else {
      if (responseHtml && entry.responseHtml && responseHtml !== entry.responseHtml)
        entry.checks = [...(entry.checks || []), { at: entry.updatedAt, summary: entry.summary, responseHtml: entry.responseHtml }].slice(-MAX_CHECKS_KEPT);
      entry.updatedAt = at; entry.hash = hash; entry.kind = opts.kind || entry.kind;
      if (photos.length) { entry.photos = photos; entry.thumbDataUrl = thumb; }
      if (responseHtml) entry.responseHtml = responseHtml;
      entry.summary = summary; entry.state = opts.state || entry.state || {}; entry.photoError = photoError;
      entry.checks = [...(entry.checks || []), { at, summary }].slice(-MAX_CHECKS_KEPT);
      if (entry.uploadState !== 'uploaded') entry.uploadState = getConsent().on ? 'queued' : 'not-consented';
      else if (opts.recheck && getConsent().on) {
        // Updated response is new training data — and a NEW uploadId, or
        // the server key (date+uploadId) overwrites the earlier record.
        entry.uploadState = 'queued'; entry.uploadId = uid();
      }
    }
    entry.stored = await put(entry); await trim(); render();
    if (getConsent().on) processTrainingQueue();
    return entry;
  }
  // Picker tap / safe-exit: same entry, response replaced, no new photo.
  function updateResponse(id, responseHtml, state) {
    return enqueueWrite(() => updateResponseInner(id, responseHtml, state));
  }
  async function updateResponseInner(id, responseHtml, state) {
    if (!id) return null;
    const entry = await getOne(id);
    if (!entry) return null;
    entry.responseHtml = sanitizeResponseHtml(responseHtml || '', entry.thumbDataUrl);
    entry.summary = summarize(entry.responseHtml, entry.summary);
    if (state) entry.state = state;
    entry.updatedAt = nowIso();
    entry.checks = [...(entry.checks || []), { at: entry.updatedAt, summary: entry.summary }].slice(-MAX_CHECKS_KEPT);
    // Picker tap is the ground-truth label: if consent is on, (re)queue so
    // the tapped verdict reaches training even if the pre-tap scan was
    // already uploaded. New uploadId: this is a new labeled record.
    if (getConsent().on) { entry.uploadState = 'queued'; entry.uploadId = uid(); }
    entry.stored = await put(entry); render();
    if (getConsent().on) processTrainingQueue();
    return entry;
  }

  /* ---------- training upload queue (consent-gated) ---------- */
  let queueRunning = false, queueNote = '';
  /* Face blur for training uploads (v109; FAIL-CLOSED for public
     launch, workstream D Dec 21 2026): when the browser exposes
     FaceDetector, blur detected faces in the copy sent for training.
     If face checking is unsupported, errors, or cannot produce a
     blurred copy, faces is null and the caller must NOT upload the
     photo (it stays on this device) unless the user explicitly
     enabled best-effort sending in settings
     (localStorage trainingFaceBlurBestEffort=1, default off).
     Previously this was best-effort: unsupported browsers uploaded
     the original, and a detector error was recorded as 0 faces. */
  function faceBlurBestEffortAllowed() {
    try { return global.localStorage.getItem('trainingFaceBlurBestEffort') === '1'; }
    catch (e) { return false; }
  }
  async function blurFacesForTraining(blob) {
    let bmp = null;
    try {
      if (!blob || !('FaceDetector' in global) || !global.createImageBitmap) return { blob, faces: null };
      /* v119: cap the face-blur decode/canvas at 1600px long side.
         Always decoder-resize (sniffed axis; target never upscales a
         sniffed-smaller photo), never a plain full-res decode of the
         stored original. A result still over 1600 (resize ignored /
         sniff understated, e.g. HEIC ispe) retries the other axis
         once, then gives up on blur (faces:null) rather than canvas
         a full-size bitmap. */
      const sniffed = (typeof global.sniffImageSize === 'function')
        ? await global.sniffImageSize(blob).catch(() => null) : null;
      const sniffLong = sniffed ? Math.max(sniffed.width, sniffed.height) : 0;
      const target = sniffLong ? Math.min(1600, sniffLong) : 1600;
      const axis = sniffed && sniffed.height > sniffed.width ? 'resizeHeight' : 'resizeWidth';
      const other = axis === 'resizeHeight' ? 'resizeWidth' : 'resizeHeight';
      bmp = await orientedBitmap(blob, { [axis]: target, resizeQuality: 'high' });
      if (bmp && Math.max(bmp.width, bmp.height) > 1600
          && Math.min(bmp.width, bmp.height) <= 1600) {
        if (bmp.close) bmp.close(); bmp = null;
        bmp = await orientedBitmap(blob, { [other]: 1600, resizeQuality: 'high' });
      }
      if (!bmp || Math.max(bmp.width, bmp.height) > 1600) {
        if (bmp && bmp.close) bmp.close(); bmp = null;
        return { blob, faces: null };
      }
      const faces = await new FaceDetector({ fastMode: true }).detect(bmp)
        .catch(() => null);
      if (!faces) { if (bmp.close) bmp.close(); bmp = null; return { blob, faces: null }; }
      if (!faces || !faces.length) { if (bmp.close) bmp.close(); bmp = null; return { blob, faces: 0 }; }
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(bmp, 0, 0);
      for (const f of faces) { const b = f.boundingBox; if (!b) continue;
        const pad = Math.max(b.width, b.height) * 0.25;
        x.save(); x.filter = 'blur(18px)';
        x.drawImage(c, Math.max(0,b.x-pad), Math.max(0,b.y-pad), b.width+2*pad, b.height+2*pad,
                       Math.max(0,b.x-pad), Math.max(0,b.y-pad), b.width+2*pad, b.height+2*pad);
        x.restore(); x.fillStyle = 'rgba(40,40,40,0.55)';
        x.fillRect(Math.max(0,b.x-pad), Math.max(0,b.y-pad), b.width+2*pad, b.height+2*pad); }
      if (bmp.close) bmp.close(); bmp = null;
      const out = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.85));
      c.width = 0; c.height = 0;
      return out ? { blob: out, faces: faces.length } : { blob, faces: null };
    } catch (e) {
      if (bmp && bmp.close) { try { bmp.close(); } catch (e2) {} }
      return { blob, faces: null };
    }
  }
  /* Training server caps image at 2.8M base64 chars (~2MB JPEG) and
     jpeg only. preparePhoto's decode-failure fallback stores the
     ORIGINAL file (HEIC/PNG/oversized), which used to be POSTed as-is
     labelled jpeg -> terminal 400, re-failing on every queueExisting.
     Plan: send as-is only if jpeg within cap; else downscale/re-encode
     on-device; if that fails, send the 480px thumbnail; else skip the
     upload (entry stays failed with uploadError, never a 400 loop). */
  const TRAINING_MAX_B64 = 2800000;
  function trainingImagePlan(type, size, hasThumb) {
    const b64 = Math.ceil((size || 0) / 3) * 4;
    if (type === 'image/jpeg' && b64 <= TRAINING_MAX_B64) return 'as-is';
    return hasThumb ? 'downscale-or-thumb' : 'downscale-or-skip';
  }
  async function downscaleForTraining(blob) {
    try {
      if (!global.document) return null;
      /* Ingest audit Dec 19: the stored original can be a tiny file
         declaring gigantic dimensions; plain-decoding it here (on
         every queue drain) could kill the tab.
         v119: ALWAYS decoder-resize on the sniffed axis, never a
         plain full-res decode and never the <img> full decode (no
         createImageBitmap = null, thumbnail/skip takes over). The
         resize target is min(maxPx, sniffed long side) so a small
         photo is not upscaled; unknown size resizes width to maxPx
         and a still-tall result retries height. A result still over
         maxPx (resize ignored / sniff understated) fails to null
         instead of canvasing a full-size bitmap. */
      const sniffed = (typeof global.sniffImageSize === 'function')
        ? await global.sniffImageSize(blob).catch(() => null) : null;
      if (!global.createImageBitmap) return null;
      const sniffLong = sniffed ? Math.max(sniffed.width, sniffed.height) : 0;
      const axis = sniffed && sniffed.height > sniffed.width ? 'resizeHeight' : 'resizeWidth';
      const other = axis === 'resizeHeight' ? 'resizeWidth' : 'resizeHeight';
      for (const [maxPx, q] of [[1600, 0.8], [1024, 0.7]]) {
        const target = sniffLong ? Math.min(maxPx, sniffLong) : maxPx;
        let bmp = await orientedBitmap(blob,
          { [axis]: target, resizeQuality: 'high' }).catch(() => null);
        if (bmp && Math.max(bmp.width, bmp.height) > maxPx
            && Math.min(bmp.width, bmp.height) <= maxPx) {
          if (bmp.close) bmp.close(); bmp = null;
          bmp = await orientedBitmap(blob,
            { [other]: maxPx, resizeQuality: 'high' }).catch(() => null);
        }
        if (!bmp) return null;
        if (Math.max(bmp.width, bmp.height) > maxPx) {
          if (bmp.close) bmp.close();
          return null;
        }
        const scale = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(bmp.width * scale));
        c.height = Math.max(1, Math.round(bmp.height * scale));
        const dctx = c.getContext('2d');
        dctx.fillStyle = '#fff'; dctx.fillRect(0, 0, c.width, c.height);
        dctx.drawImage(bmp, 0, 0, c.width, c.height);
        if (bmp.close) bmp.close();
        const out = await new Promise(res => c.toBlob(res, 'image/jpeg', q));
        c.width = 0; c.height = 0;
        if (out && Math.ceil(out.size / 3) * 4 <= TRAINING_MAX_B64) return out;
      }
      return null;
    } catch (e) { return null; }
  }
  /* Thumbnail stand-in still goes through face blur where supported —
     the fallback path must not bypass the privacy step the notice
     promises. The thumbnail is canvas-made, so EXIF is already gone. */
  async function thumbBase64ForTraining(entry, label) {
    const p = (entry.photos || [])[0] || {};
    const thumb = p.thumbDataUrl || entry.thumbDataUrl || '';
    /* Stored thumb is untrusted: only a data:image/ URL may be
       fetched — a corrupted remote URL would beacon out of the
       training queue (network audit Dec 19). */
    if (!/^data:image\//.test(String(thumb))) return '';
    const b64 = thumb.split(',')[1] || '';
    if (!b64) return '';
    try {
      const blob = await (await fetch(thumb)).blob();
      const r = await blurFacesForTraining(blob);
      entry.faceBlur = label + (r.faces === null ? '+unsupported' : '+blurred:' + r.faces);
      if (r.faces === null && !faceBlurBestEffortAllowed()) {
        entry.uploadError = 'face check unavailable on this browser — photo kept on this device, not shared';
        return '';
      }
      if (r.faces) { const d = await blobToDataUrl(r.blob); return d.split(',')[1] || ''; }
    } catch (e) {
      entry.faceBlur = label;
      if (!faceBlurBestEffortAllowed()) {
        entry.uploadError = 'face check failed — photo kept on this device, not shared';
        return '';
      }
    }
    return b64;
  }
  async function entryImageBase64(entry) {
    const p = (entry.photos || [])[0];
    if (!p) return '';
    let blob = p.blob || null;
    if (!blob && /^data:image\//.test(String(p.dataUrl || ''))) {
      try { blob = await (await fetch(p.dataUrl)).blob(); } catch (e) {} }
    const thumb = p.thumbDataUrl || entry.thumbDataUrl || '';
    /* Only a canvas re-encode (exifStripped) may be sent as-is. The
       decode-failure fallback stores the ORIGINAL file — a small JPEG
       original previously uploaded with EXIF/GPS intact despite the
       "metadata removed" notice. Legacy photos without the flag are
       treated as unstripped: re-encode, else thumbnail, else skip. */
    const stripped = p.exifStripped === true;
    if (blob) {
      let plan = trainingImagePlan(blob.type, blob.size, !!thumb);
      if (plan === 'as-is' && !stripped) plan = thumb ? 'downscale-or-thumb' : 'downscale-or-skip';
      if (plan !== 'as-is') {
        const small = await downscaleForTraining(blob);
        if (small) blob = small;
        else if (thumb) return thumbBase64ForTraining(entry, 'thumb-fallback');
        else { entry.uploadError = 'photo could not be converted to a training JPEG'; return ''; }
      }
      const r = await blurFacesForTraining(blob);
      entry.faceBlur = r.faces === null ? 'unsupported' : ('blurred:' + r.faces);
      if (r.faces === null && !faceBlurBestEffortAllowed()) {
        entry.uploadError = 'face check unavailable on this browser — photo kept on this device, not shared';
        return '';
      }
      const d = await blobToDataUrl(r.blob); return d.split(',')[1] || ''; }
    if (p.dataUrl) {
      const b64 = p.dataUrl.split(',')[1] || '';
      /* Fail-closed face check applies here too: this branch previously
         returned the stored JPEG with no blur attempt at all. */
      if (stripped && /^data:image\/jpeg/.test(p.dataUrl) && b64.length <= TRAINING_MAX_B64) {
        try {
          const blob2 = await (await fetch(p.dataUrl)).blob();
          const r2 = await blurFacesForTraining(blob2);
          entry.faceBlur = r2.faces === null ? 'unsupported' : ('blurred:' + r2.faces);
          if (r2.faces === null && !faceBlurBestEffortAllowed()) {
            entry.uploadError = 'face check unavailable on this browser — photo kept on this device, not shared';
            return '';
          }
          if (r2.faces) { const d2 = await blobToDataUrl(r2.blob); return d2.split(',')[1] || ''; }
          return b64;
        } catch (e) {
          if (!faceBlurBestEffortAllowed()) {
            entry.uploadError = 'face check failed — photo kept on this device, not shared';
            return '';
          }
          return b64;
        }
      }
      if (thumb) return thumbBase64ForTraining(entry, 'thumb-fallback');
      entry.uploadError = 'photo could not be converted to a training JPEG'; return '';
    }
    return '';
  }
  /* Multi-tab audit Dec 19: queueRunning is per-tab, so two open tabs
     both POSTed the same queued entries (same uploadId: server key
     overwrites same-day, duplicates across midnight, double cost).
     One tab drains under a Web Lock; the other skips and retries
     briefly in case new entries landed after the drainer's last pass. */
  let queueRetryTimer = null, queueRetryCount = 0;
  /* v119: training decode/base64/POST must not compete with a scan
     in flight for memory. Defer (entries stay queued in storage)
     and re-kick on a short poll until the scan counter clears;
     the poll is unbounded because a scan may run minutes, and it
     preserves the caller's fetchFn/timeout. */
  let queueScanDeferTimer = null;
  function deferQueueForScan(fetchFn, timeoutMs) {
    if (!queueScanDeferTimer) {
      queueScanDeferTimer = setTimeout(() => {
        queueScanDeferTimer = null;
        processTrainingQueue(fetchFn, timeoutMs);
      }, 2500);
      if (queueScanDeferTimer && queueScanDeferTimer.unref) queueScanDeferTimer.unref();
    }
    return { sent: 0, note: queueNote, deferred: true, deferredScan: true };
  }
  /* Network audit Dec 19: a transient failure (offline blip / 503)
     stopped the queue with a note promising automatic send, but
     nothing retried while the user stayed online in the app — only
     an online event, a new scan, or reopening did. Bounded backoff
     retry (30s doubling to 5min, reset on any successful send);
     skipped while known-offline, where the online event is the
     trigger. Same uploadIds re-POST, server overwrites. */
  let queueBackoffTimer = null, queueBackoffMs = 30000;
  function scheduleQueueBackoff() {
    if (queueBackoffTimer || !getConsent().on) return;
    if (global.navigator && global.navigator.onLine === false) return;
    const delay = queueBackoffMs;
    queueBackoffMs = Math.min(queueBackoffMs * 2, 300000);
    queueBackoffTimer = setTimeout(() => {
      queueBackoffTimer = null; queueExisting();
    }, delay);
    if (queueBackoffTimer && queueBackoffTimer.unref) queueBackoffTimer.unref();
  }
  /* Double-submit audit Dec 19: the training POST had no timeout, so a
     stalled connection held queueRunning=true forever and the queue was
     dead for the session (every later queueExisting no-oped). Bound
     each POST; a timeout is treated like offline (entry stays queued,
     same uploadId re-POSTs later — server overwrites, never duplicates). */
  function fetchWithTimeout(fetchFn, url, init, ms) {
    const opts = Object.assign({}, init);
    let ctl = null;
    if (global.AbortController) {
      try { ctl = new global.AbortController(); opts.signal = ctl.signal; }
      catch (e) { ctl = null; }
    }
    let timer = null;
    const timeout = new Promise((res, rej) => {
      timer = setTimeout(() => {
        if (ctl) { try { ctl.abort(); } catch (e) {} }
        const err = new Error('training upload timed out'); err.name = 'AbortError';
        rej(err);
      }, ms || 60000);
    });
    if (timer && timer.unref) timer.unref();
    let p;
    try { p = Promise.resolve(fetchFn(url, opts)); }
    catch (e) { clearTimeout(timer); return Promise.reject(e); }
    /* Timer NOT cleared at headers (network audit Dec 19): the
       deadline covers the body too, so a stalled response cannot
       hold queueRunning past the bound. */
    return Promise.race([p, timeout]).then(
      r => r,
      e => { clearTimeout(timer); throw e; });
  }
  async function processTrainingQueue(fetchFn, timeoutMs) {
    if (global._scanInFlight > 0) return deferQueueForScan(fetchFn, timeoutMs);
    const locks = global.navigator && global.navigator.locks;
    if (!locks || !locks.request) return processTrainingQueueInner(fetchFn, timeoutMs);
    let started = false;
    try {
      return await locks.request('is-it-kosher-training-queue', { ifAvailable: true },
        async lock => {
          if (!lock) {
            if (!queueRetryTimer && queueRetryCount < 20) {
              queueRetryCount++;
              queueRetryTimer = setTimeout(() => {
                queueRetryTimer = null; processTrainingQueue(fetchFn, timeoutMs);
              }, 3000);
              if (queueRetryTimer && queueRetryTimer.unref) queueRetryTimer.unref();
            }
            return { sent: 0, note: queueNote, skipped: 'other-tab' };
          }
          started = true; queueRetryCount = 0;
          return processTrainingQueueInner(fetchFn, timeoutMs);
        });
    } catch (e) {
      if (started) throw e;
      return processTrainingQueueInner(fetchFn, timeoutMs);
    }
  }
  async function processTrainingQueueInner(fetchFn, timeoutMs) {
    /* Bulk batch running: defer upload decode/base64 until it ends
       (bulk.js clears the flag and re-kicks the queue; entries stay
       queued in storage, so a killed tab loses nothing). */
    if (global._bulkDeferBackground) return { sent: 0, note: queueNote, deferred: true };
    if (global._scanInFlight > 0) return deferQueueForScan(fetchFn, timeoutMs);
    if (queueRunning || !getConsent().on) return { sent: 0, note: queueNote };
    queueRunning = true; let sent = 0, transientStop = false, scanDeferred = false;
    // Mark an upload outcome WITHOUT overwriting a newer version of the
    // entry: a picker tap (or duplicate-photo rescan) during the POST
    // replaces state/response and mints a new uploadId — that labeled
    // record must stay queued and upload next, never be clobbered back
    // to "uploaded" with the pre-tap answer.
    const markUpload = (entry, patch) => enqueueWrite(async () => {
      const cur = await getOne(entry.id);
      if (!cur || cur.uploadId !== entry.uploadId) return false;
      Object.assign(cur, patch);
      await put(cur);
      return true;
    });
    /* Whitelist nested fields HERE, before they leave the device — the
       server whitelist drops extras, but whole state objects (label
       text, descriptions, any future field) must not be transmitted
       just to be discarded. Mirrors training.mjs caps. */
    const cap = (v, n) => String(v == null ? '' : v).slice(0, n);
    const payload = (entry, image, faceBlur) => {
      const st = (entry.state && typeof entry.state === 'object'
        && !Array.isArray(entry.state)) ? entry.state : {};
      const pi = (st.productInfo && typeof st.productInfo === 'object') ? st.productInfo : {};
      const pc = (st.pickerChoice && typeof st.pickerChoice === 'object') ? st.pickerChoice : null;
      return JSON.stringify({
      consent: true, consentVersion: CONSENT_VERSION,
      uploadId: entry.uploadId, hash: cap(entry.hash, 80), kind: entry.kind,
      image, mime: 'image/jpeg', summary: cap(entry.summary, 200),
      answerSummary: cap(entry.summary, 200), beta: true,
      detectedSymbols: (Array.isArray(st.detectedSymbols) ? st.detectedSymbols : [])
        .slice(0, 12).map(d => (d && typeof d === 'object') ? {
          name: cap(d.name, 120), letters: cap(d.letters, 20),
          shape: cap(d.shape || d.enclosingShape, 40),
          adjacentText: cap(d.adjacentText, 40), confidence: cap(d.confidence, 20),
        } : { name: cap(d, 120) }),
      pickerChoice: pc ? { kind: cap(pc.kind, 40), name: cap(pc.name, 120),
        symbol: cap(pc.symbol, 60), agency: cap(pc.agency, 160),
        index: Number.isInteger(pc.index) ? pc.index : null, at: cap(pc.at, 40) } : null,
      /* Stored telemetry is untrusted: a huge/circular value must not
         bloat or break the payload (queue poison). */
      pickerTelemetry: (() => { try {
        const s = JSON.stringify(st.pickerTelemetry || null);
        return s.length <= 4000 ? JSON.parse(s) : null;
      } catch (e) { return null; } })(),
      appVersion: Number.isInteger(st.appVersion) ? st.appVersion : null,
      /* Scan process (timing/stages/calls/escalation/basis) so owner
         review sees how long + why, not just the verdict. Rebuilt
         field-by-field; mirrors training.mjs sanitizeScanProcess. */
      scanProcess: (() => { const pr = (st.scanProcess && typeof st.scanProcess === 'object'
          && !Array.isArray(st.scanProcess)) ? st.scanProcess : null;
        if (!pr) return null;
        const ms = v => Number.isFinite(v) ? Math.max(0, Math.min(600000, Math.round(v))) : null;
        return { kind: cap(pr.kind, 40), totalMs: ms(pr.totalMs),
          stages: (Array.isArray(pr.stages) ? pr.stages : []).slice(0, 24).map(x => ({
            stage: cap(x && x.stage, 40), ms: ms(x && x.ms), detail: cap(x && x.detail, 160) })),
          calls: (Array.isArray(pr.calls) ? pr.calls : []).slice(0, 16).map(x => ({
            mode: cap(x && x.mode, 40),
            images: Number.isInteger(x && x.images) ? Math.max(0, Math.min(12, x.images)) : 0,
            ms: ms(x && x.ms) })),
          escalation: cap(pr.escalation, 80), basis: cap(pr.basis, 500) }; })(),
      photoError: cap(entry.photoError || st.photoError, 200),
      faceBlur: faceBlur || entry.faceBlur || 'unknown',
      productInfo: { product: cap(pi.product, 200), productType: cap(pi.productType, 120),
        hechsherRequirement: cap(pi.hechsherRequirement, 60) },
      barcode: cap(st.barcode, 20).replace(/\D/g, ''), checkedAt: entry.updatedAt,
      /* Auto-catalog candidates (Dec 21 rule): rebuilt field-by-field
         like everything else leaving the device; crops are canvas
         re-encodes from the scan, capped, consent-gated with the rest
         of this payload. */
      sealCatalog: (Array.isArray(st.sealCatalog) ? st.sealCatalog : [])
        .slice(0, 4).map(c => (c && typeof c === 'object') ? {
          crop: /^data:image\/jpeg;base64,/.test(String(c.crop || ''))
            ? String(c.crop).split(',')[1].slice(0, 200000) : '',
          identifiedName: cap(c.identifiedName, 160),
          identificationBasis: cap(c.identificationBasis, 40),
          catalogMatched: c.catalogMatched === true,
          catalogName: cap(c.catalogName, 160),
          hasVariantImage: c.hasVariantImage === true,
          letters: cap(c.letters, 20), shape: cap(c.shape, 40),
          printedAgencyText: cap(c.printedAgencyText, 200),
          hebrewRaw: cap(c.hebrewRaw, 200), marks: cap(c.marks, 300),
          phash: cap(c.phash, 16), dhash: cap(c.dhash, 16),
        } : null).filter(c => c && c.crop) });
    };
    /* Deletion / consent-off during image preparation must be honored:
       re-verify immediately before the POST that sharing is still on
       and this exact upload is still queued on the device. */
    const stillWanted = async (entry) => {
      if (!getConsent().on) return false;
      const cur = await getOne(entry.id);
      return !!cur && cur.uploadId === entry.uploadId && cur.uploadState === 'queued';
    };
    try {
      const doFetch = fetchFn || global.fetch;
      if (!doFetch) { queueNote = 'Offline — consented photos stay queued on this device.'; return { sent: 0, note: queueNote }; }
      // Drain in passes: bulk records up to 20 entries while the first
      // upload is still in flight, and each recordScan's queue call
      // no-ops behind queueRunning — a single snapshot pass would
      // strand every later row queued until the next app open.
      const seenUploadIds = new Set();
      for (let pass = 0; pass < 20; pass++) {
        let attempted = 0, stop = false;
        for (const light of await getAllLight()) {
          if (light.uploadState !== 'queued') continue;
          const entry = await getOne(light.id);
          if (!entry || entry.uploadState !== 'queued') continue;
          if (!getConsent().on) { stop = true; break; } // turned off mid-queue
          /* v119: a scan started mid-drain — pause before decoding
             the next entry; it stays queued and the poll re-kicks. */
          if (global._scanInFlight > 0) { scanDeferred = true; stop = true; break; }
          if (typeof entry.uploadId !== 'string' || !entry.uploadId
              || seenUploadIds.has(entry.uploadId)) {
            /* Missing/duplicate uploadId: the server key is
               date+uploadId, so these entries would overwrite another
               record and still be marked uploaded. Mint + persist a
               fresh id before any POST. */
            const minted = await enqueueWrite(async () => {
              const cur = await getOne(entry.id);
              if (!cur || cur.uploadState !== 'queued') return null;
              if (typeof cur.uploadId !== 'string' || !cur.uploadId
                  || seenUploadIds.has(cur.uploadId)) {
                cur.uploadId = uid(); await put(cur);
              }
              return cur.uploadId;
            });
            if (!minted) continue;
            entry.uploadId = minted;
          }
          seenUploadIds.add(entry.uploadId);
          attempted++;
          const image = await entryImageBase64(entry);
          if (!image) {
            await markUpload(entry, { uploadState: 'failed',
              uploadAttempts: (entry.uploadAttempts || 0) + 1,
              uploadError: entry.uploadError || 'photo could not be converted to a training JPEG' });
            continue;
          }
          if (!(await stillWanted(entry))) { stop = !getConsent().on; continue; }
          let r;
          try {
            r = await fetchWithTimeout(doFetch, '/.netlify/functions/training', { method: 'POST',
              headers: { 'Content-Type': 'application/json' }, body: payload(entry, image) }, timeoutMs);
          } catch (e) { queueNote = 'Offline — consented photos stay queued on this device and send when you are back online.'; transientStop = true; stop = true; break; }
          if (r && r.ok) {
            if (await markUpload(entry, { uploadState: 'uploaded', uploadedAt: nowIso(),
              faceBlur: entry.faceBlur })) sent++;
            queueNote = '';
          } else if (r && (r.status === 400 || r.status === 413)) {
            // One retry with the 480px thumbnail (covers any size/format
            // case the plan missed); still 400 = terminal, reason kept.
            const thumbB64 = await thumbBase64ForTraining(entry, 'thumb-retry');
            let retried = null, retryThrew = false;
            if (thumbB64 && thumbB64 !== image && await stillWanted(entry)) {
              try { retried = await fetchWithTimeout(doFetch, '/.netlify/functions/training', { method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: payload(entry, thumbB64, entry.faceBlur || 'thumb-retry') }, timeoutMs);
              } catch (e) { retryThrew = true; }
            }
            if (retryThrew) {
              // Network stall/timeout on the retry is not a rejection:
              // keep the entry queued (no burned attempt), like the
              // main POST's offline path.
              queueNote = 'Offline — consented photos stay queued on this device and send when you are back online.';
              transientStop = true; stop = true; break;
            }
            if (retried && retried.ok) {
              if (await markUpload(entry, { uploadState: 'uploaded', uploadedAt: nowIso(),
                faceBlur: entry.faceBlur || 'thumb-retry' })) sent++;
              queueNote = '';
            } else {
              await markUpload(entry, { uploadState: 'failed',
                uploadAttempts: (entry.uploadAttempts || 0) + 1,
                uploadError: 'training server rejected the photo (' + r.status + ')' });
            }
          } else {
            // 503/502/429/etc: storage unreachable — keep queued, never lose it.
            queueNote = 'Training storage is not reachable yet — your photos stay queued safely on this device and will send automatically.';
            transientStop = true; stop = true; break;
          }
        }
        if (stop || !attempted) break;
      }
    } finally { queueRunning = false; render(); }
    if (sent) queueBackoffMs = 30000;
    if (transientStop) scheduleQueueBackoff();
    if (scanDeferred) { deferQueueForScan(fetchFn, timeoutMs);
      return { sent, note: queueNote, deferred: true, deferredScan: true }; }
    return { sent, note: queueNote };
  }

  /* ---------- export ---------- */
  async function exportData() {
    const entries = [];
    for (const light of await getAllLight()) { const e = await getOne(light.id); if (e) entries.push(e); }
    const out = [];
    for (const e of entries) {
      const p0 = (e.photos || [])[0] || {};
      out.push({ id: e.id, hash: e.hash, kind: e.kind, createdAt: e.createdAt,
        updatedAt: e.updatedAt, summary: e.summary, uploadState: e.uploadState, uploadId: e.uploadId,
        photoError: e.photoError || '',
        checks: (e.checks || []).map(c => ({ at: c.at, summary: c.summary })),
        state: e.state || {}, thumbDataUrl: e.thumbDataUrl,
        photoDataUrl: p0.dataUrl || (p0.blob ? await blobToDataUrl(p0.blob).catch(() => '') : '') });
    }
    return { exportedAt: nowIso(), consent: getConsent(), entries: out };
  }
  let exportInFlight = false;
  async function downloadExport() {
    /* Double-tap during the (slow, photo-converting) export downloaded
       the same JSON twice; one export at a time, reset in finally. */
    if (exportInFlight) return;
    exportInFlight = true;
    try { return await downloadExportInner(); }
    finally { exportInFlight = false; }
  }
  async function downloadExportInner() {
    const data = await exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    try {
      a.href = URL.createObjectURL(blob); a.download = 'is-it-kosher-past-searches.json';
      document.body.appendChild(a); a.click();
      if (a.remove) a.remove(); else if (a.parentNode) a.parentNode.removeChild(a);
      setTimeout(() => { try { URL.revokeObjectURL(a.href); } catch (e) {} }, 5000);
    } catch (e) {
      /* No blob URLs (some webviews): open the JSON as a data URL so the
         export is still reachable instead of failing silently. */
      try { a.href = 'data:application/json;charset=utf-8,' +
              encodeURIComponent(JSON.stringify(data, null, 2));
        a.download = 'is-it-kosher-past-searches.json';
        document.body.appendChild(a); a.click();
        if (a.remove) a.remove(); else if (a.parentNode) a.parentNode.removeChild(a);
      } catch (e2) { if (global.alert) global.alert('Export could not be downloaded in this browser.'); }
    }
  }

  /* ---------- UI ---------- */
  const KIND_LABEL = { package: 'Package photo', seal: 'Symbol close-up', barcode: 'Barcode + symbol' };
  /* Datetime audit Dec 19: an unparseable stored date rendered the
     literal "Invalid Date" (toLocaleString does not throw), and a
     year-old answer showed no year, reading like today's. Unknown
     dates say so; other years are shown. */
  const fmtDate = iso => {
    const d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return 'date unknown';
    const opts = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleString([], opts);
  };
  function uploadBadge(e) {
    if (e.uploadState === 'failed' && (e.uploadAttempts || 0) >= MAX_UPLOAD_ATTEMPTS)
      return 'Training share failed — kept on this device only';
    return { uploaded: 'Shared for training ✓', queued: 'Queued to share for training',
             failed: 'Training share failed — will retry', 'not-consented': 'On this device only' }[e.uploadState] || '';
  }
  let viewId = null, renderSeq = 0, viewSeq = 0;
  async function render() {
    /* Bulk batch running: rebuilding up to 300 history cards (thumb
       data-URLs) after every photo is pure memory/DOM churn; bulk.js
       renders once at batch end. */
    if (global._bulkDeferBackground) return;
    const seq = ++renderSeq; // a slow older render must not overwrite a newer list
    const list = document.getElementById('historyList');
    /* v142 (Sholom Dec 20): the Past searches panel is removed to
       simplify — history/training recording stays internal. With no
       list element, still update the beta notice / consent state
       below, then skip the entry-list DOM build entirely. */
    const historyTab = document.getElementById('tab-history');
    const historyHidden = !list || !!(historyTab && historyTab.hidden);
    const consent = getConsent();
    const toggle = document.getElementById('trainingConsent');
    if (toggle) toggle.checked = !!consent.on;
    const note = document.getElementById('historyQueueNote');
    if (note) note.textContent = consentNote || queueNote || '';
    /* Scan-screen notice must match reality: after turning sharing
       off it previously still claimed photos are shared. */
    const beta = document.getElementById('betaTrainingNotice');
    if (beta) beta.innerHTML = consent.on
      ? 'Beta: photos you check help improve recognition. <a href="#" onclick="KosherHistory.setConsent(false);return false">Turn off</a>'
      : 'Beta: training sharing is OFF. <a href="#" onclick="KosherHistory.setConsent(true);return false">Turn on</a>';
    if (historyHidden) return;
    const entries = await getAllLight();
    if (seq !== renderSeq) return;
    const detail = viewId ? await getOne(viewId) : null;
    if (seq !== renderSeq) return;
    const meta = document.getElementById('historyMeta');
    if (meta) meta.textContent = entries.length
      ? `${entries.length} past search${entries.length === 1 ? '' : 'es'} saved on this device (keeps the newest ${usingIdb() ? MAX_ENTRIES : MAX_LS_ENTRIES}; older ones are removed when full). Tap View to revisit the answer, or Recheck to run the same photo again for updated information.`
      : 'No past searches yet. Package and symbol photos are saved here with their answers, on this device, when storage allows. Typed alcohol and product searches are not saved here.';
    /* data-history-answer-at: share/copy/rabbi buttons inside the
       viewed detail stamp this date into the outgoing text (replay
       audit Dec 19), so a saved answer is never shared as fresh. */
    list.innerHTML = (global._historyShowAll ? entries : entries.slice(0,30)).map(e => `
      <article class="card history-card" data-history-id="${esc(e.id)}" data-history-answer-at="${esc(e.updatedAt || '')}">
        <div class="history-head">
          ${safeThumb(e.thumbDataUrl) ? `<img class="history-thumb" loading="lazy" decoding="async" src="${esc(safeThumb(e.thumbDataUrl))}" alt="Your uploaded photo">` : ''}
          <div class="history-main">
            <h3>${esc(e.summary || 'Photo result')}${global._passoverMode && /^(✅|ℹ️)/.test(e.summary || '') && !/Pesach/.test(e.summary || '') ? ' · 🫓 Pesach not confirmed' : ''}</h3>
            <p class="meta">${esc(KIND_LABEL[e.kind] || e.kind)} · ${esc(fmtDate(e.createdAt))}${e.updatedAt !== e.createdAt ? ' · updated ' + esc(fmtDate(e.updatedAt)) : ''}</p>
            <p class="meta">${esc(uploadBadge(e))}${(e.checks || []).length > 1 ? ` · checked ${(e.checks || []).length} times` : ''}</p>
            <div class="history-actions">
              <button class="chip" type="button" data-history-action="view" data-history-entry="${esc(e.id)}" aria-expanded="${viewId === e.id}" aria-controls="history-detail-${esc(e.id)}" onclick="KosherHistory.view(this.dataset.historyEntry)">${viewId === e.id ? 'Hide' : 'View answer'}</button>
              <button class="chip" type="button" data-history-action="recheck" data-history-entry="${esc(e.id)}" onclick="KosherHistory.recheck(this.dataset.historyEntry)"><span aria-hidden="true">↺</span> Recheck same photo</button>
              <button class="chip" type="button" data-history-action="remove" data-history-entry="${esc(e.id)}" onclick="KosherHistory.removeEntry(this.dataset.historyEntry)">Delete</button>
            </div>
          </div>
        </div>
        ${viewId === e.id && detail ? `<div class="history-detail" id="history-detail-${esc(e.id)}"><p class="meta">Answer from ${esc(fmtDate(e.updatedAt))} — lists and certifications change; tap Recheck for the current answer before relying on this one.</p>${passoverHistoryLine(detail.responseHtml || '')}${sanitizeStoredHtml(detail.responseHtml || '')}
          ${(detail.checks || []).filter(c => c.responseHtml).length ? `<details><summary>Previous answer(s)</summary>${(detail.checks || []).filter(c => c.responseHtml).map(c => `<p class="meta">${esc(fmtDate(c.at))} — ${esc(c.summary || '')}</p>${passoverHistoryLine(c.responseHtml || '')}${sanitizeStoredHtml(c.responseHtml, true)}`).join('')}</details>` : ''}
        </div>` : ''}
      </article>`).join('');
  }
  const bulkBusy = () => !!(global.KosherBulk && global.KosherBulk.isRunning
    && global.KosherBulk.isRunning());
  async function view(id) {
    if (bulkBusy()) { if (global.alert) global.alert('A batch is still checking — view past searches once it finishes.'); return; }
    /* Restoring a saved entry overwrites the scan globals; doing it
       while a scan is in flight makes that scan build/record its
       verdict from the saved entry's symbols/product/photo. Hiding
       the open entry restores nothing, so it stays allowed. */
    if (global._scanInFlight > 0 && viewId !== id) {
      if (global.alert) global.alert('A scan is still finishing — view past searches once it completes.');
      return;
    }
    const seq = ++viewSeq;
    viewId = viewId === id ? null : id;
    if (viewId) { // restore scan state so a saved picker still works
      const entry = await getOne(id);
      if (seq !== viewSeq || viewId !== id) return; // a newer tap won
      if (entry) restoreState(entry);
    }
    await render();
    /* Re-render replaces the button that had focus; put focus back on it
       instead of dropping keyboard/screen-reader users at the top. */
    try {
      const btn = document.querySelector
        && document.querySelector('[data-history-action="view"][data-history-entry="' + id + '"]');
      if (btn && btn.focus) btn.focus({ preventScroll: true });
    } catch (e) { /* focus restore is best-effort */ }
  }
  function restoreState(entry) {
    /* Stored state is untrusted: wrong types here crashed labelFacts/
       historyState on the next scan. Coerce every field to its shape. */
    const s = (entry.state && typeof entry.state === 'object' && !Array.isArray(entry.state))
      ? entry.state : {};
    const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
    const str = (v, n) => (typeof v === 'string' ? v.slice(0, n || 4000) : '');
    const obj = v => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
    global._detectedSymbols = arr(s.detectedSymbols, 24).filter(x => x && typeof x === 'object');
    global._labelText = str(s.labelText); global._ingredients = str(s.ingredients);
    global._nonKosherSymbols = arr(s.nonKosherSymbols, 12).filter(x => x && typeof x === 'object');
    global._productInfo = obj(s.productInfo);
    global._barcode = str(s.barcode, 20).replace(/\D/g, '');
    global._picker = arr(s.picker, 16).filter(x => x && typeof x === 'object');
    global._pickerChoice = (s.pickerChoice && typeof s.pickerChoice === 'object') ? s.pickerChoice : null;
    global._pickerTelemetry = (s.pickerTelemetry && typeof s.pickerTelemetry === 'object')
      ? s.pickerTelemetry : null;
    global._scanProcess = (s.scanProcess && typeof s.scanProcess === 'object'
      && !Array.isArray(s.scanProcess)) ? s.scanProcess : null;
    global._lastPickerCands = global._picker;
    global._symbolCrops = arr(s.symbolCrops, 4)
      .filter(c => c && /^data:image\//.test(String(c.src || '')) && String(c.src).length <= 400000);
    global._pickerCrop = /^data:image\//.test(str(s.pickerCrop, 400000)) ? str(s.pickerCrop, 400000) : '';
    const p0 = (entry.photos || [])[0] || {};
    global._photoUrl = (/^data:image\//.test(String(p0.dataUrl || '')) ? p0.dataUrl : '')
      || safeThumb(entry.thumbDataUrl);
    global._currentHistoryId = entry.id;
    global._sealCountMismatch = (s.sealCountMismatch && typeof s.sealCountMismatch === 'object'
      && Number(s.sealCountMismatch.reported) > Number(s.sealCountMismatch.found))
      ? { reported: Number(s.sealCountMismatch.reported), found: Number(s.sealCountMismatch.found) } : null;
    global._pickerOwnerId = entry.id; // picker candidates belong to THIS entry
  }
  let recheckInFlight = false;
  async function recheck(id) {
    if (bulkBusy()) { if (global.alert) global.alert('A batch is still checking — recheck once it finishes.'); return; }
    /* Double-submit audit Dec 19: the _scanInFlight check ran before
       `await getOne(id)`, so a rapid double-tap passed it twice and
       dispatched two scans of the same photo (duplicate vision cost;
       the seq guard discards the first result, not its request).
       Claim synchronously, before any await; reset in finally. */
    if (recheckInFlight || global._scanInFlight > 0) {
      if (global.alert) global.alert('A scan is still finishing — recheck once it completes.');
      return;
    }
    recheckInFlight = true;
    try {
      const entry = await getOne(id);
      if (!entry) return;
      if (typeof global.__recheckHistory === 'function')
        return await global.__recheckHistory(entry);
      if (global.alert) global.alert('Recheck is unavailable right now — check the photo again from the Check photo tab.');
    } finally { recheckInFlight = false; }
  }
  async function removeEntry(id, opts) {
    if (!(opts && opts.force) && global.confirm
        && !global.confirm('Delete this past search from this device? The photo and answer will be gone. A copy already shared for training cannot be recalled from here.'))
      return false;
    if (viewId === id) { viewId = null; viewSeq++; }
    const ok = await enqueueWrite(() => remove(id));
    if (global._currentHistoryId === id) {
      global._currentHistoryId = '';
      if (global._pickerOwnerId === id) global._pickerOwnerId = '';
    }
    if (!ok) queueNote = 'That past search could not be deleted from this device — it is still saved on this device.';
    await render();
    /* The Delete button is gone after re-render; move focus to the list
       heading area (meta line) rather than losing it to <body>. */
    const meta = document.getElementById && document.getElementById('historyMeta');
    if (meta) { meta.setAttribute('tabindex', '-1'); if (meta.focus) meta.focus({ preventScroll: true }); }
    return ok;
  }
  function wire() {
    const toggle = document.getElementById('trainingConsent');
    if (toggle && !toggle.__wired) { toggle.__wired = true;
      toggle.addEventListener('change', () => setConsent(toggle.checked)); }
    const exp = document.getElementById('historyExport');
    if (exp && !exp.__wired) { exp.__wired = true; exp.addEventListener('click', downloadExport); }
    const clr = document.getElementById('historyClear');
    if (clr && !clr.__wired) { clr.__wired = true; clr.addEventListener('click', async () => {
      if (global.confirm && !global.confirm('Clear history? Delete all past searches from this device? Photos already shared for training cannot be recalled from here. Your sharing on/off choice is kept.')) return;
      viewId = null;
      const ok = await clearAll();
      global._currentHistoryId = ''; global._pickerOwnerId = '';
      if (!ok) queueNote = 'Some past searches could not be deleted from this device — they are still saved on this device.';
      render(); }); }
    if (global.addEventListener) global.addEventListener('online', () => queueExisting());
    /* Multi-tab audit Dec 19: consent/history changes in another tab
       (storage event fires only in OTHER tabs) must update this tab's
       toggle and list; a persisted choice there supersedes this tab's
       session-only override. key===null means clear() elsewhere. */
    if (global.addEventListener && !wire.__storageWired) {
      wire.__storageWired = true;
      global.addEventListener('storage', e => {
        if (!e) return;
        if (e.key === CONSENT_KEY) {
          consentOverride = null; consentNote = '';
          render();
          if (getConsent().on) queueExisting();
        } else if (e.key === LS_KEY || e.key === null) render();
      });
    }
    render();
    if (getConsent().on) queueExisting();
  }

  const api = { recordScan, updateResponse, getAll, getOne, getAllLight, removeEntry, clearAll, render, view, recheck,
                getConsent, setConsent, processTrainingQueue, queueExisting, exportData, downloadExport, wire,
                summarize, sanitizeResponseHtml, sanitizeStoredHtml, preparePhoto, passoverHistoryLine, CONSENT_VERSION };
  global.KosherHistory = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (global.document && document.getElementById
      && (document.getElementById('historyList')
        || document.getElementById('betaTrainingNotice')
        || document.getElementById('trainingConsent'))) wire();
})(typeof window !== 'undefined' ? window : globalThis);
