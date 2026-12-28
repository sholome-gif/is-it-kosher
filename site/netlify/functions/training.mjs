// Training-photo intake (BETA default-on, Sholom Dec 16, 2026). The client
// shares every scan photo + answer automatically during beta testing, with
// a clear notice and an easy off toggle (a prior explicit off is respected
// client-side; this function still requires consent:true in the payload).
//
// Storage: Netlify Blobs, site-wide store "training-submissions", one JSON
// object per submission at key submissions/<received-date>-<uploadId>.json
// containing the resized EXIF-stripped JPEG (base64), answer summary,
// detected symbols, picker choice, product info and barcode. Blobs needs
// no provisioning and no keys: Netlify injects NETLIFY_BLOBS_CONTEXT
// (base64 JSON: edgeURL/apiURL, token, siteID) into Functions. This file
// speaks that REST protocol directly because the site deploys as a zip
// drop with no build step / node_modules, so @netlify/blobs cannot be
// bundled. If Blobs context is absent, falls back to the optional webhook:
//   TRAINING_WEBHOOK_URL    https endpoint that stores the JSON payload
//   TRAINING_WEBHOOK_TOKEN  bearer token for that endpoint (optional)
// If neither is available: 503 and the client keeps photos queued on-device.
//
// Retrieval (owner only): set env TRAINING_READ_TOKEN, then
//   GET /.netlify/functions/training?list=1   Authorization: Bearer <token>
//   GET /.netlify/functions/training?list=1&meta=1&since=<ISO>  (no images)
//   GET /.netlify/functions/training?key=submissions/<...>.json[&meta=1]
// Without TRAINING_READ_TOKEN set, GET is disabled (404). See
// work/training-retrieval.md for the full read-back procedure.
import { sanitizeCatalogCandidate, decideCatalogAction, overlayEntry,
  indexSummary, applyOccurrence, sweepCatalogDuplicates,
  applyOwnerReview, CATALOG_INDEX_KEY, CATALOG_PREFIX,
  MAX_CATALOG_CANDIDATES } from './seal-catalog.mjs';
const MAX_IMAGE_B64 = 2_800_000; // ~2 MB JPEG
/* Picker telemetry whitelist: client sends it, but it was dropped here,
   so no tap timing/position/candidate data ever reached storage. */
const boundedPos = v => (Number.isInteger(v) && v >= 0 && v <= 32) ? v : null;
function sanitizePickerTap(t) {
  if (!t || typeof t !== 'object') return null;
  return { kind: cleanStr(t.kind, 40),
           id: cleanStr(t.id, 160),
           position: boundedPos(t.position),
           msToTap: Number.isFinite(t.msToTap) ? Math.max(0, Math.min(3_600_000, Math.round(t.msToTap))) : null };
}
/* Scan-process whitelist (timing/stages/calls/escalation/basis):
   owner review needs elapsed + process, client values untrusted. */
const boundedMs = v => Number.isFinite(v)
  ? Math.max(0, Math.min(600000, Math.round(v))) : null;
function sanitizeScanProcess(pr) {
  if (!pr || typeof pr !== 'object' || Array.isArray(pr)) return null;
  return { kind: cleanStr(pr.kind, 40), totalMs: boundedMs(pr.totalMs),
    stages: Array.isArray(pr.stages) ? pr.stages.slice(0, 24).map(x => ({
      stage: cleanStr(x && x.stage, 40), ms: boundedMs(x && x.ms),
      detail: cleanStr(x && x.detail, 160) })) : [],
    calls: Array.isArray(pr.calls) ? pr.calls.slice(0, 16).map(x => ({
      mode: cleanStr(x && x.mode, 40),
      images: Number.isInteger(x && x.images) ? Math.max(0, Math.min(12, x.images)) : 0,
      ms: boundedMs(x && x.ms) })) : [],
    escalation: cleanStr(pr.escalation, 80), basis: cleanStr(pr.basis, 500) };
}
function sanitizePickerTelemetry(t) {
  if (!t || typeof t !== 'object') return null;
  return { shownAt: cleanStr(t.shownAt, 40),
    candidates: Array.isArray(t.candidates) ? t.candidates.slice(0, 16).map((c, i) => ({
      position: boundedPos(c && c.position) ?? i,
      id: cleanStr(c && c.id, 160),
      hasImage: !!(c && c.hasImage) })) : [],
    tap: sanitizePickerTap(t.tap),
    changedFrom: sanitizePickerTap(t.changedFrom) };
}
/* Client checkedAt is untrusted (datetime audit Dec 19): the old
   prefix regex stored "9999-99-99T..." and future dates from a
   skewed client clock, which then poisoned since-filtering/sorting
   in owner review. Keep only a real calendar timestamp not ahead
   of the server clock (small skew allowance); receivedAt remains
   the authoritative server time either way. */
function cleanCheckedAt(v, nowMs) {
  const s = String(v || '').slice(0, 40);
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/.exec(s);
  if (!m) return '';
  const y = +m[1], mo = +m[2], d = +m[3];
  const dim = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28,
    31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  if (!dim || d < 1 || d > dim || +m[4] > 23 || +m[5] > 59 || +m[6] > 60) return '';
  const ts = Date.parse(s);
  if (!Number.isFinite(ts) || ts > nowMs + 5 * 60_000) return '';
  return s;
}
/* EXIF audit Dec 19 (defense in depth): the client sends only canvas
   re-encodes (metadata-free) and refuses to upload an unstripped
   original, but storage must not trust that flag — a stale/buggy/other
   client could POST an original JPEG and its EXIF GPS/device/timestamp
   would be stored verbatim. Strip metadata segments server-side
   before the payload is stored or webhooked; pixel data is copied
   verbatim. A malformed image whose cleanliness cannot be proved
   returns null (submission rejected, never stored unstripped); a
   malformed image with no metadata segments passes as before.
   Mirrors scan.mjs stripJpegMetadata. */
function stripJpegMetadataB64(image) {
  try {
    const buf = Buffer.from(image, 'base64');
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    const metaMarker = m => (m >= 0xe1 && m <= 0xef && m !== 0xee) || m === 0xfe;
    const restClean = rest => {
      for (let k = 0; k + 1 < rest.length; k++)
        if (rest[k] === 0xff && metaMarker(rest[k + 1])) return false;
      return true;
    };
    const parts = [buf.subarray(0, 2)];
    let i = 2;
    while (i + 4 <= buf.length) {
      if (buf[i] !== 0xff) {
        const rest = buf.subarray(i);
        return restClean(rest) ? Buffer.concat([...parts, rest]).toString('base64') : null;
      }
      let marker = buf[i + 1];
      while (marker === 0xff && i + 2 < buf.length) { i++; marker = buf[i + 1]; }
      if (marker === 0xda) { // SOS entropy walk (see scan.mjs): drop
        // post-EOI appendages, resume stripping on progressive scans.
        const slen = buf.readUInt16BE(i + 2);
        if (slen < 2 || i + 2 + slen > buf.length) return null;
        parts.push(buf.subarray(i, i + 2 + slen));
        let j = i + 2 + slen;
        while (j + 1 < buf.length) {
          if (buf[j] !== 0xff) { j++; continue; }
          const m2 = buf[j + 1];
          if (m2 === 0x00 || (m2 >= 0xd0 && m2 <= 0xd7)) { j += 2; continue; }
          if (m2 === 0xff) { j++; continue; }
          parts.push(buf.subarray(i + 2 + slen, j));
          if (m2 === 0xd9) { parts.push(buf.subarray(j, j + 2)); return Buffer.concat(parts).toString('base64'); }
          i = j; break;
        }
        if (j + 1 >= buf.length) { parts.push(buf.subarray(i + 2 + slen)); return Buffer.concat(parts).toString('base64'); }
        continue;
      }
      if (marker === 0xd9) { parts.push(buf.subarray(i, i + 2)); return Buffer.concat(parts).toString('base64'); }
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        parts.push(buf.subarray(i, i + 2)); i += 2; continue;
      }
      const len = buf.readUInt16BE(i + 2);
      if (len < 2 || i + 2 + len > buf.length) {
        if (metaMarker(marker)) return null;
        const rest = buf.subarray(i);
        return restClean(rest) ? Buffer.concat([...parts, rest]).toString('base64') : null;
      }
      if (!metaMarker(marker)) parts.push(buf.subarray(i, i + 2 + len));
      i += 2 + len;
    }
    const rest = buf.subarray(i);
    return restClean(rest) ? Buffer.concat([...parts, rest]).toString('base64') : null;
  } catch { return null; }
}
const STORE = 'training-submissions';
const hits = new Map(); // best-effort per-IP rate limit (per warm instance)
const authHits = new Map(); // failed owner-token attempts per IP
/* Stored photos + owner reads must never be cacheable; _headers cannot
   cover /.netlify/functions/*, so every response sets it here. */
const json = (obj, opts) => Response.json(obj, { ...(opts || {}),
  headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    ...((opts && opts.headers) || {}) } });
const headerOf = (req, name) => {
  try { return req.headers && req.headers.get ? req.headers.get(name) : null; }
  catch { return null; } };
/* Same cross-site guard as scan.mjs: JSON content-type forces a CORS
   preflight (never granted), mismatched Origin refused outright. */
function originOk(req) {
  const origin = headerOf(req, 'origin');
  if (!origin) return true;
  try { return new URL(origin).host === new URL(req.url).host; }
  catch { return false; }
}
/* Cap + strip control/bidi-override chars from stored strings: they
   are display-spoofing material in owner review tooling. */
const cleanStr = (v, n) => String(v == null ? '' : v)
  .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, n);
/* Every upstream fetch is time-bounded: a hung blobs/webhook call must
   fail into the client's keep-queued path, not the platform timeout. */
async function timedFetch(url, init) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  if (timer.unref) timer.unref(); // never hold the function open for the deadline
  /* Timer NOT cleared at headers (network audit Dec 19): callers read
     r.json()/r.text() next, and a stalled body was unbounded. The
     deadline covers headers + body; abort after consumption is a
     no-op. */
  try { return await fetch(url, { ...(init || {}), signal: ctl.signal }); }
  catch (e) { clearTimeout(timer); throw e; }
}

/* ---------- Netlify Blobs REST (injected context, no dependency) ---------- */
// Protocol mirrors @netlify/blobs Client.getFinalRequest exactly:
//   edge:  <edgeURL>/<siteID>/site:<store>[/<key>]     (list = NO key, NO
//          trailing slash; a trailing slash reads an empty key and fails —
//          that was the v69 list bug, live Dec 16: write+read OK, list 502)
//   api:   <apiURL>/api/v1/blobs/<siteID>/site:<store>[/<key>]; list is a
//          direct authed GET, get/put first request a signed URL with
//          Accept: application/json;type=signed-url, then use it unsigned.
// List 404 means empty/nonexistent store, not an error (client treats same).
function blobsContext() {
  try {
    const raw = globalThis.netlifyBlobsContext || process.env.NETLIFY_BLOBS_CONTEXT;
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    return JSON.parse(Buffer.from(String(raw), 'base64').toString('utf8'));
  } catch { return null; }
}
const encKey = key => String(key).split('/').map(encodeURIComponent).join('/');
// key === null/undefined => list the store. params => query string (cursor).
async function blobsRequest(method, key, body, params) {
  const ctx = blobsContext();
  if (!ctx || !ctx.siteID || !ctx.token) return null; // not configured
  const path = `/${ctx.siteID}/site:${STORE}${key ? '/' + encKey(key) : ''}`;
  const qs = params && Object.keys(params).length
    ? '?' + new URLSearchParams(params).toString() : '';
  if (ctx.edgeURL || ctx.uncachedEdgeURL) {
    // Reads prefer the uncached edge (strong consistency) so a just-written
    // submission lists immediately; writes use the regular edge endpoint.
    const base = (method === 'GET' && ctx.uncachedEdgeURL)
      ? ctx.uncachedEdgeURL : (ctx.edgeURL || ctx.uncachedEdgeURL);
    return timedFetch(base.replace(/\/$/, '') + path + qs, {
      method,
      headers: { Authorization: 'Bearer ' + ctx.token,
                 ...(body ? { 'Content-Type': 'application/json',
                              'cache-control': 'max-age=0, stale-while-revalidate=60' } : {}) },
      body: body || undefined,
    });
  }
  const apiURL = (ctx.apiURL || 'https://api.netlify.com').replace(/\/$/, '');
  const url = `${apiURL}/api/v1/blobs${path}${qs}`;
  if (!key) { // list: direct authed request, no signed URL
    return timedFetch(url, { method, headers: { Authorization: 'Bearer ' + ctx.token } });
  }
  const signed = await timedFetch(url, {
    method,
    headers: { Authorization: 'Bearer ' + ctx.token,
               Accept: 'application/json;type=signed-url' },
  });
  if (!signed.ok) return signed;
  let signedUrl = null;
  try { signedUrl = (await signed.json()).url; } catch {}
  if (!signedUrl) return signed;
  return timedFetch(signedUrl, { method, body: body || undefined,
    headers: body ? { 'Content-Type': 'application/json' } : {} });
}
// Owner-only diagnostics: upstream status + Netlify error header (never tokens).
const upstreamDiag = r => ({ upstreamStatus: r.status,
  ...(r.headers && r.headers.get && r.headers.get('x-nf-error')
    ? { nfError: String(r.headers.get('x-nf-error')).slice(0, 200) } : {}) });
async function storeInBlobs(key, payload) {
  const r = await blobsRequest('PUT', key, JSON.stringify(payload));
  if (r === null) return 'unconfigured';
  return r.ok ? 'stored' : 'failed';
}

/* ---------- owner-only retrieval ---------- */
async function readCatalogIndex() {
  const r = await blobsRequest('GET', CATALOG_INDEX_KEY);
  if (!r || !r.ok) return [];
  try { const d = await r.json(); return Array.isArray(d.entries) ? d.entries : []; }
  catch { return []; }
}
async function handleGet(req, context) {
  const url0 = new URL(req.url);
  /* Public dynamic-catalog overlay (Dec 21 auto-catalog rule): names,
     aliases and template hashes so future runs match seals added since
     the last deploy. No crop bytes are ever served here. */
  if (url0.searchParams.get('catalog') === '1') {
    const entries = await readCatalogIndex();
    /* v180 ws3: hash sweep at the public boundary — merged and
       rejected entries never reach the overlay. */
    const { keep } = sweepCatalogDuplicates(entries);
    const live = keep.filter(e => e.status !== 'rejected');
    return json({ catalog: live.map(overlayEntry), count: live.length });
  }
  const token = process.env.TRAINING_READ_TOKEN;
  if (!token) return json({ error: 'not found' }, { status: 404 });
  // Constant-time compare: the read token guards every stored photo.
  const given = String(req.headers.get('authorization') || '');
  const want = 'Bearer ' + token;
  let diff = given.length ^ want.length;
  for (let i = 0; i < Math.max(given.length, want.length); i++)
    diff |= (given.charCodeAt(i) || 0) ^ (want.charCodeAt(i) || 0);
  const ip = (context && context.ip)
    || headerOf(req, 'x-nf-client-connection-ip') || 'unknown';
  if (diff !== 0) {
    // Token guessing is rate-limited per IP (failures only: a correct
    // token still works, and success clears the failure window).
    const now = Date.now();
    const recent = (authHits.get(ip) || []).filter(t => now - t < 60_000);
    recent.push(now); authHits.set(ip, recent);
    if (recent.length > 10)
      return json({ error: 'rate limited' },
        { status: 429, headers: { 'Retry-After': '60' } });
    return json({ error: 'unauthorized' }, { status: 401 });
  }
  authHits.delete(ip);
  const url = new URL(req.url);
  /* Owner review list: pending auto-catalog entries WITH crops, for
     promotion into the static gallery (provenance-labelled) or removal. */
  if (url.searchParams.get('catalogReview') === '1') {
    const index = await readCatalogIndex();
    /* v171: paginate — entries past the first 200 were
       unreachable for owner review/promotion. */
    const offset = Math.max(0, Math.min(index.length,
      parseInt(url.searchParams.get('offset') || '0', 10) || 0));
    const limit = Math.max(1, Math.min(200,
      parseInt(url.searchParams.get('limit') || '200', 10) || 200));
    const items = [];
    for (const e of index.slice(offset, offset + limit)) {
      try {
        const r = await blobsRequest('GET', CATALOG_PREFIX + e.id + '.json');
        if (r && r.ok) items.push(await r.json());
      } catch {}
    }
    return json({ catalogReview: items, count: items.length,
      total: index.length, offset, limit });
  }
  const key = url.searchParams.get('key');
  if (key) {
    if (!key.startsWith('submissions/') || key.includes('..')
        || key.length > 200 || /[\\\u0000-\u001f]/.test(key))
      return json({ error: 'bad key' }, { status: 400 });
    const r = await blobsRequest('GET', key);
    if (r === null) return json({ error: 'blobs not configured' }, { status: 503 });
    if (!r.ok) return json({ error: 'not found', ...upstreamDiag(r) },
      { status: r.status === 404 ? 404 : 502 });
    const text = await r.text();
    if (url.searchParams.get('meta') === '1') {
      // Metadata-only read: full submissions carry a ~200-500KB base64
      // photo, which truncates under parallel review downloads (Dec 16
      // bulk review). meta=1 strips the image server-side.
      try { const d = JSON.parse(text); delete d.image; d.key = key;
        return json(d); } catch { /* fall through to raw */ }
    }
    return new Response(text, { headers: { 'Content-Type': 'application/json',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  }
  // List, following next_cursor pagination (page size up to 1,000).
  const keys = [];
  let cursor = null;
  for (let page = 0; page < 50; page++) {
    const r = await blobsRequest('GET', null, null,
      cursor ? { cursor } : null);
    if (r === null) return json({ error: 'blobs not configured' }, { status: 503 });
    if (r.status === 404) break; // empty/nonexistent store = empty list
    if (!r.ok) return json({ error: 'list failed', ...upstreamDiag(r) }, { status: 502 });
    let data = {};
    try { data = await r.json(); } catch {}
    const blobs = Array.isArray(data.blobs) ? data.blobs : [];
    for (const b of blobs) {
      const k = typeof b === 'string' ? b : b && b.key;
      if (k) keys.push(k);
    }
    cursor = data.next_cursor || null;
    if (!cursor) break;
  }
  if (url.searchParams.get('meta') !== '1')
    return json({ store: STORE, count: keys.length, keys });
  // meta list: fetch each submission server-side, strip photos, optionally
  // filter checkedAt/receivedAt >= since. Lets a review pull one small
  // response instead of 100+ large photo JSONs.
  const since = url.searchParams.get('since') || '';
  const items = [];
  for (let i = 0; i < keys.length; i += 10) {
    const batch = await Promise.all(keys.slice(i, i + 10).map(async k => {
      try {
        const r = await blobsRequest('GET', k);
        if (!r || !r.ok) return null;
        const d = await r.json(); delete d.image; d.key = k; return d;
      } catch { return null; }
    }));
    for (const d of batch) if (d && (!since
      || (d.checkedAt || '') >= since || (d.receivedAt || '') >= since)) items.push(d);
  }
  items.sort((a, b) => String(a.checkedAt || '').localeCompare(String(b.checkedAt || '')));
  return json({ store: STORE, count: keys.length, matched: items.length, items });
}

/* ---------- intake ---------- */
/* Owner catalog review (v180 ws3): POST ?catalogReviewAction=1 with
   the owner bearer token, body {id, action:'approve'|'reject'}.
   Approve promotes + marks reviewed (crop hashes may join verify
   references); reject withdraws the entry. Never a client claim:
   no token configured = endpoint does not exist. */
async function handleCatalogReviewAction(req) {
  const token = process.env.TRAINING_READ_TOKEN;
  if (!token) return json({ error: 'not found' }, { status: 404 });
  const given = String(req.headers.get('authorization') || '');
  const want = 'Bearer ' + token;
  let diff = given.length ^ want.length;
  for (let i = 0; i < Math.max(given.length, want.length); i++)
    diff |= (given.charCodeAt(i) || 0) ^ (want.charCodeAt(i) || 0);
  if (diff !== 0) return json({ error: 'unauthorized' }, { status: 401 });
  let body;
  try { body = await req.json(); } catch {
    return json({ error: 'bad json' }, { status: 400 }); }
  const id = String((body && body.id) || '');
  const action = String((body && body.action) || '');
  if (!/^dyn-[0-9a-f]{16}$/.test(id)
      || !['approve', 'reject'].includes(action))
    return json({ error: 'bad request' }, { status: 400 });
  const index = await readCatalogIndex();
  const at = index.findIndex(e => e && e.id === id);
  if (at < 0) return json({ error: 'not found' }, { status: 404 });
  const nowIso = new Date().toISOString();
  const updated = applyOwnerReview(index[at], action, nowIso);
  if (!updated) return json({ error: 'nothing to approve' },
    { status: 409 });
  index[at] = { ...index[at], ...updated };
  delete index[at].crop;
  const putIndex = await blobsRequest('PUT', CATALOG_INDEX_KEY,
    JSON.stringify({ entries: index, updatedAt: nowIso }));
  if (!putIndex || !putIndex.ok)
    return json({ error: 'storage unavailable' }, { status: 503 });
  try {
    const r = await blobsRequest('GET', CATALOG_PREFIX + id + '.json');
    if (r && r.ok) { const full = await r.json();
      Object.assign(full, updated);
      await blobsRequest('PUT', CATALOG_PREFIX + id + '.json',
        JSON.stringify(full)); }
  } catch {}
  return json({ ok: true, id, action,
    status: updated.status, promoted: !!updated.promoted,
    reviewed: !!updated.reviewed });
}
export default async (req, context) => {
  if (req.method === 'GET') return handleGet(req, context);
  if (req.method === 'POST'
      && new URL(req.url).searchParams.get('catalogReviewAction') === '1')
    return handleCatalogReviewAction(req);
  if (req.method !== 'POST')
    return json({ error: 'POST only' },
      { status: 405, headers: { Allow: 'GET, POST' } });
  if (!originOk(req)) return json({ error: 'cross-origin refused' }, { status: 403 });
  const contentType = headerOf(req, 'content-type');
  if (contentType && !/^application\/json\b/i.test(contentType))
    return json({ error: 'json only' }, { status: 415 });
  // Rate limit BEFORE parsing/validation so invalid floods count too
  // (bulk legit burst is 20 uploads; limit stays 30/min/IP).
  const ip = (context && context.ip)
    || headerOf(req, 'x-nf-client-connection-ip') || 'unknown';
  const now = Date.now();
  if (hits.size > 5000) // bound per-instance memory: drop stale IPs
    for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] >= 60_000) hits.delete(k);
  const recent = (hits.get(ip) || []).filter(t => now - t < 60_000);
  if (recent.length >= 30)
    return json({ error: 'rate limited' },
      { status: 429, headers: { 'Retry-After': '60' } });
  recent.push(now); hits.set(ip, recent);
  // Reject absurd bodies before parsing (image cap is 2.8M b64 chars;
  // the whole JSON envelope fits well under 4 MB).
  const declared = Number(headerOf(req, 'content-length') || 0);
  if (declared > 5_000_000)
    return json({ error: 'body too large' }, { status: 413 });
  let body;
  try { body = await req.json(); } catch { return json({ error: 'bad json' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return json({ error: 'bad json' }, { status: 400 });
  if (body.consent !== true || !Number.isInteger(body.consentVersion)
      || body.consentVersion < 1 || body.consentVersion > 10)
    return json({ error: 'explicit consent required' }, { status: 400 });
  if (!body.image || typeof body.image !== 'string' || body.image.length > MAX_IMAGE_B64
      || !/^[A-Za-z0-9+/=]+$/.test(body.image))
    return json({ error: 'image missing or too large' }, { status: 400 });
  // Actually a JPEG (SOI FFD8FF ... EOI FFD9), not arbitrary base64
  // parked in training storage under an image label.
  try {
    const head = Buffer.from(body.image.slice(0, 16), 'base64');
    const tail = Buffer.from(body.image.slice(-8), 'base64');
    if (!(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)
        || !(tail[tail.length - 2] === 0xff && tail[tail.length - 1] === 0xd9))
      return json({ error: 'jpeg only' }, { status: 400 });
  } catch { return json({ error: 'jpeg only' }, { status: 400 }); }
  if (body.mime && body.mime !== 'image/jpeg')
    return json({ error: 'jpeg only' }, { status: 400 });
  // Server-side EXIF/metadata strip before storage (see above): the
  // stored/webhooked image is this stripped copy, never body.image.
  const strippedImage = stripJpegMetadataB64(body.image);
  if (!strippedImage)
    return json({ error: 'jpeg only' }, { status: 400 });


  const receivedAt = new Date().toISOString();
  // A short/guessable uploadId would let anyone overwrite another
  // submission stored the same day (key = date + uploadId). Client
  // ids are UUIDs; anything under 8 chars is replaced server-side.
  const claimedId = String(body.uploadId || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  const uploadId = claimedId.length >= 8 ? claimedId
    : (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID()
      : 'u' + now.toString(36) + Math.random().toString(36).slice(2, 14));
  const payload = {
    uploadId,
    hash: String(body.hash || '').replace(/[^A-Za-z0-9:_-]/g, '').slice(0, 80),
    kind: ['package', 'seal', 'barcode'].includes(body.kind) ? body.kind : 'package',
    consentVersion: body.consentVersion,
    beta: body.beta === true,
    image: strippedImage, mime: 'image/jpeg',
    summary: cleanStr(body.summary, 200),
    answerSummary: cleanStr(body.answerSummary || body.summary, 200),
    // Whitelist + cap every nested field: client objects must not forward
    // arbitrary/huge structures to storage.
    detectedSymbols: Array.isArray(body.detectedSymbols)
      ? body.detectedSymbols.slice(0, 12).map(d => (d && typeof d === 'object') ? {
          name: cleanStr(d.name, 120),
          letters: cleanStr(d.letters, 20),
          shape: cleanStr(d.shape || d.enclosingShape, 40),
          adjacentText: cleanStr(d.adjacentText, 40),
          confidence: cleanStr(d.confidence, 20),
        } : { name: cleanStr(d, 120) })
      : [],
    pickerChoice: body.pickerChoice && typeof body.pickerChoice === 'object'
      ? { kind: cleanStr(body.pickerChoice.kind, 40),
          name: cleanStr(body.pickerChoice.name, 120),
          symbol: cleanStr(body.pickerChoice.symbol, 60),
          agency: cleanStr(body.pickerChoice.agency, 160),
          index: boundedPos(body.pickerChoice.index),
          /* v180 ws3: picker tap = weak label, never ground truth. */
          labelStrength: 'weak',
          at: cleanStr(body.pickerChoice.at, 40) }
      : null,
    productInfo: body.productInfo && typeof body.productInfo === 'object' ? {
      product: cleanStr(body.productInfo.product, 200),
      productType: cleanStr(body.productInfo.productType, 120),
      hechsherRequirement: cleanStr(body.productInfo.hechsherRequirement, 60),
    } : {},
    pickerTelemetry: sanitizePickerTelemetry(body.pickerTelemetry),
    scanProcess: sanitizeScanProcess(body.scanProcess),
    appVersion: (Number.isInteger(body.appVersion) && body.appVersion >= 0
      && body.appVersion <= 10000) ? body.appVersion : null,
    faceBlur: String(body.faceBlur || '').replace(/[^A-Za-z0-9:+_-]/g, '').slice(0, 40),
    photoError: cleanStr(body.photoError, 200),
    barcode: String(body.barcode || '').replace(/\D/g, '').slice(0, 20),
    checkedAt: cleanCheckedAt(body.checkedAt, now),
    receivedAt,
  };

  /* Auto-catalog (Dec 21 rule): seal candidates ride the consent-gated
     training payload — no consent, no catalog addition, ever. Crops are
     metadata-stripped server-side exactly like the main photo; a crop
     whose cleanliness cannot be proved is dropped, not stored. */
  const catalogResults = [];
  const rawCands = Array.isArray(body.sealCatalog)
    ? body.sealCatalog.slice(0, MAX_CATALOG_CANDIDATES) : [];
  if (rawCands.length) {
    try {
      const index = await readCatalogIndex();
      let indexDirty = false;
      /* v180 ws3 dedupe hash sweep: merge exact/near duplicates
         already in the index before deciding new candidates. */
      const sweep = sweepCatalogDuplicates(index);
      for (const m of sweep.merges) {
        const dupE = index.find(e => e.id === m.from);
        if (dupE && !dupE.mergedInto) { dupE.mergedInto = m.into;
          dupE.status = 'merged'; indexDirty = true; }
      }
      for (const c of sweep.conflicts)
        for (const id of c.ids) {
          const e = index.find(x => x.id === id);
          if (e && e.ownerReview !== 'pending-conflict') {
            e.ownerReview = 'pending-conflict'; indexDirty = true; }
        }
      for (const raw of rawCands) {
        const cand = sanitizeCatalogCandidate(raw);
        if (!cand) { catalogResults.push({ action: 'rejected' }); continue; }
        const strippedCrop = stripJpegMetadataB64(cand.crop);
        if (!strippedCrop) { catalogResults.push({ action: 'rejected' }); continue; }
        cand.crop = strippedCrop;
        const decision = decideCatalogAction(cand, index, receivedAt,
          { uploadKey: uploadId });
        if (decision.action === 'duplicate') {
          const dup = index.find(e => e.id === decision.duplicateOf);
          if (dup) { dup.seenCount = (dup.seenCount || 1) + 1;
            dup.lastSeenAt = receivedAt; indexDirty = true;
            /* v180 ws3 QC: record the occurrence; promotion only at
               2+ independent (distinct crop + upload, one non-weak)
               or owner approval. Same-crop/same-upload repeats and
               weak-only picker taps stay pending, picker-only. */
            const applied = applyOccurrence(dup, cand,
              { uploadKey: uploadId, sha256: decision.sha256 },
              receivedAt);
            Object.assign(dup, applied.entry);
            dup.seenCount = (dup.seenCount || 1);
            dup.lastSeenAt = receivedAt;
            if (decision.conflict || applied.conflict) {
              dup.ownerReview = 'pending-conflict';
              dup.conflictingName = decision.conflict || applied.conflict;
            }
            /* v177 ws4: write duplicate bookkeeping back to the full
               entry blob too, not only the index — previously
               seenCount/lastSeenAt/conflict updated the index while
               the owner-review blob stayed stale (promotion was the
               only path that synced it). */
            try {
              const r = await blobsRequest('GET',
                CATALOG_PREFIX + dup.id + '.json');
              if (r && r.ok) {
                const full = await r.json();
                Object.assign(full, { status: dup.status,
                  pickerOnly: !!dup.pickerOnly,
                  assertedAgency: dup.assertedAgency || null,
                  identifiedName: dup.identifiedName || '',
                  identificationBasis: dup.identificationBasis,
                  recommendationStatus: 'unknown-check',
                  ownerReview: dup.ownerReview,
                  occurrences: dup.occurrences || [],
                  promoted: !!dup.promoted, reviewed: !!dup.reviewed,
                  promotionState: dup.promotionState || 'pending',
                  independentCount: dup.independentCount || 1,
                  labelStrength: dup.labelStrength || 'standard',
                  seenCount: dup.seenCount, lastSeenAt: receivedAt });
                if (dup.conflictingName)
                  full.conflictingName = dup.conflictingName;
                await blobsRequest('PUT',
                  CATALOG_PREFIX + dup.id + '.json',
                  JSON.stringify(full));
              }
            } catch {} }
          catalogResults.push({ action: dup && dup.promoted
            ? 'promoted' : 'duplicate', id: decision.duplicateOf,
            promotionState: (dup && dup.promotionState) || 'pending' });
          continue;
        }
        if (decision.action === 'already-catalogued') {
          catalogResults.push({ action: 'already-catalogued' }); continue;
        }
        const entry = { ...decision.entry, crop: cand.crop, mime: 'image/jpeg' };
        const put = await blobsRequest('PUT',
          CATALOG_PREFIX + entry.id + '.json', JSON.stringify(entry));
        if (put && put.ok) {
          index.push(indexSummary(entry)); indexDirty = true;
          catalogResults.push({ action: entry.status, id: entry.id,
            recommendationStatus: entry.recommendationStatus });
        } else catalogResults.push({ action: 'storage-unavailable' });
      }
      if (indexDirty) await blobsRequest('PUT', CATALOG_INDEX_KEY,
        JSON.stringify({ entries: index, updatedAt: receivedAt }));
    } catch { catalogResults.push({ action: 'storage-unavailable' }); }
  }
  payload.sealCatalog = catalogResults;

  const key = `submissions/${receivedAt.slice(0, 10)}-${uploadId}.json`;
  let blobsResult = 'unconfigured';
  try { blobsResult = await storeInBlobs(key, payload); } catch { blobsResult = 'failed'; }
  if (blobsResult === 'stored')
    return json({ ok: true, uploadId, stored: 'netlify-blobs', key, sealCatalog: catalogResults });

  const url = process.env.TRAINING_WEBHOOK_URL;
  // Photos + bearer token must never go over plaintext http, even if
  // the env var is misconfigured.
  if (url && /^https:\/\//i.test(url)) {
    try {
      const r = await timedFetch(url, { method: 'POST',
        headers: { 'Content-Type': 'application/json',
                   ...(process.env.TRAINING_WEBHOOK_TOKEN
                     ? { Authorization: 'Bearer ' + process.env.TRAINING_WEBHOOK_TOKEN } : {}) },
        body: JSON.stringify(payload) });
      if (r.ok) return json({ ok: true, uploadId, stored: 'webhook' });
    } catch { /* fall through to queued */ }
  }
  // Nothing stored: tell the client to keep it queued on-device (503).
  return json({ error: 'training storage unavailable', queued: true }, { status: 503 });
};

export const __test = { blobsContext, encKey, STORE, sanitizePickerTelemetry, sanitizePickerTap, cleanCheckedAt, stripJpegMetadataB64 };
