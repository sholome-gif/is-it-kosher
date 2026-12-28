// Barcode identity proxy (v160 prep, Dec 21 2026) — DORMANT by default.
// GET /.netlify/functions/barcode?gtin=<digits>&market=<CC|unknown>
// Enabled only when env BARCODE_PROXY_ENABLED === 'true' (server flag;
// the client has its own default-off flag, see barcode-client.js).
// Both must be flipped, after Sholom's go + real-device check, before
// any user traffic reaches this. Nothing here mints a verdict:
// barcode = product identity only; the printed seal decides; agency
// name-matches (client-side, labels field only) are possible-only;
// not-found is not a ruling.
//
// Why proxy Open Food Facts at all (client calls it directly today):
//  1. OFF asks API clients for a custom User-Agent
//     "AppName/Version (ContactEmail)"; browsers cannot set it.
//  2. OFF limit is 15 product reads/min/IP — direct calls spend each
//     user's IP budget with no coordination; the proxy enforces a
//     shared upstream budget (12/min, under the limit) + caching, so
//     repeat scans of the same GTIN cost zero upstream calls.
//  3. User IPs stay out of OFF logs (only the GTIN leaves the device,
//     to our own function, then to OFF/USDA).
//  4. USDA FoodData Central needs a data.gov API key on every request;
//     keys found in public code are deactivated, so it can only live
//     here as env USDA_FDC_API_KEY. No key configured = USDA simply
//     not checked (reported in sourcesChecked, never faked).
//
// Caching: in-memory per warm instance, key = exact GTIN + market
// country (barcode-identity cacheKey; unknown market is its own
// bucket, GS1 prefix is never market/origin). Found: 6h server TTL.
// Not-found: 1h. Upstream errors are never cached. Responses also
// carry CDN cache headers (Netlify-CDN-Cache-Control) so the edge
// can serve repeats without invoking the function. The client has
// NO identity cache (agency hints are online-only; the existing
// 90-day barcodeCache holds the product) — barcode-identity
// entryFreshness is unused until a client identity cache exists.
// Rate limits (best-effort, per warm instance, same pattern as
// scan.mjs): 10 req/min/IP here; upstream OFF budget 12/min shared;
// USDA budget 900/hour shared (their limit: 1,000/hour/IP, then the
// key is blocked for an hour — stay under it). Over-budget = 503
// with Retry-After; client falls back to cache + seal flow, which
// never depended on this lookup.
import identity from '../../barcode-identity.js';

const {
  normalizeGtin, marketCountry, cacheKey, sanitizeOffIdentity,
  pickUsdaExactMatch, mergeIdentities, notFoundWording, offRequestPlan,
} = identity;

export const OFF_ATTRIBUTION =
  'Contains data from Open Food Facts, available under the Open Database License.';
export const USDA_ATTRIBUTION = 'Source: USDA FoodData Central (CC0 1.0).';

const json = (obj, status, extra) => Response.json(obj, {
  status: status || 200,
  headers: { 'X-Content-Type-Options': 'nosniff', ...(extra || {}) },
});
const noStore = { 'Cache-Control': 'no-store' };

const headerOf = (req, name) => {
  try { return req.headers && req.headers.get ? req.headers.get(name) : null; }
  catch { return null; }
};
/* Same cross-site abuse guard as scan.mjs: a foreign page must not
   burn our OFF/USDA budget from visitors' browsers. */
function originOk(req) {
  const origin = headerOf(req, 'origin');
  if (!origin) return true;
  try { return new URL(origin).host === new URL(req.url).host; }
  catch { return false; }
}
function rateLimited(map, ip, limit, windowMs) {
  const now = Date.now();
  if (map.size > 5000)
    for (const [k, v] of map) if (!v.length || now - v[v.length - 1] >= windowMs) map.delete(k);
  /* Hard bound (v178 ws5): a flood of distinct IPs inside one
     window previously grew this map without limit in a warm
     instance. Evict oldest-inserted entries past the cap; the
     evicted IP simply starts a fresh window (best-effort limit,
     upstream budgets below are the real guard). */
  while (map.size > 10000) map.delete(map.keys().next().value);
  const recent = (map.get(ip) || []).filter(t => now - t < windowMs);
  if (recent.length >= limit) { map.set(ip, recent); return true; }
  recent.push(now); map.set(ip, recent); return false;
}
/* Shared upstream budget: sliding window of upstream call times. */
function budgetOk(times, limit, windowMs) {
  const now = Date.now();
  while (times.length && now - times[0] >= windowMs) times.shift();
  if (times.length >= limit) return false;
  times.push(now); return true;
}

const FOUND_TTL_MS = 6 * 3600_000;
const NOT_FOUND_TTL_MS = 3600_000;
const CACHE_MAX = 500;

export function createBarcodeHandler(deps = {}) {
  const fetchFn = deps.fetchFn || ((...a) => fetch(...a));
  const env = deps.env || process.env;
  const now = deps.now || (() => Date.now());
  const cache = new Map();       // cacheKey -> {expires, body}
  const inflight = new Map();    // cacheKey -> Promise<body-ish>
  const ipHits = new Map();
  const offTimes = [], usdaTimes = [];

  async function fetchJson(url, headers) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const r = await fetchFn(url, { headers, signal: ctrl.signal });
      const data = r && r.ok ? await r.json().catch(() => null) : null;
      return { status: r ? r.status : 0, ok: !!(r && r.ok), data };
    } catch { return { status: 0, ok: false, data: null }; }
    finally { clearTimeout(timer); }
  }

  async function lookup(gtin, market) {
    const sourcesChecked = [], sourceErrors = [];
    let off = null, usda = null;

    // --- Open Food Facts (no key; custom User-Agent required) ---
    /* OFF budget exhausted is one source unavailable, not a whole-
       lookup failure: USDA (if configured) must still be tried, and
       a USDA-only answer is a partial lookup (served, never cached)
       exactly like an OFF error. Before, this returned 503 without
       trying USDA at all. */
    const offBudgeted = !budgetOk(offTimes, 12, 60_000);
    if (offBudgeted) sourceErrors.push('open-food-facts');
    const plan = offRequestPlan(gtin);
    /* Header value: strip CR/LF/control chars so a malformed env
       value can never split the User-Agent header. */
    const contact = String(env.OFF_CONTACT || 'https://is-it-kosher.netlify.app')
      .replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120)
      || 'https://is-it-kosher.netlify.app';
    const offRes = offBudgeted ? { status: 0, ok: false, data: null }
      : await fetchJson(plan.url, {
      'User-Agent': `IsItKosher/1.0 (${contact})`,
      Accept: 'application/json',
    });
    if (offRes.status === 404 || (offRes.ok && offRes.data &&
        (offRes.data.status === 0 || offRes.data.status === 'failure' || !offRes.data.product))) {
      sourcesChecked.push('open-food-facts'); // checked, genuinely absent
    } else if (offRes.ok && offRes.data) {
      off = sanitizeOffIdentity(offRes.data.product, gtin);
      if (off) sourcesChecked.push('open-food-facts');
      else sourceErrors.push('open-food-facts'); // stub/mismatch: not identity, not not-found
    } else if (!offBudgeted) {
      sourceErrors.push('open-food-facts'); // 429/5xx/network: unknown, never not-found
    }

    // --- USDA FoodData Central (only with server-side key) ---
    const usdaKey = typeof env.USDA_FDC_API_KEY === 'string' ? env.USDA_FDC_API_KEY.trim() : '';
    let usdaStatus = usdaKey ? 'checked' : 'not-configured';
    if (usdaKey) {
      if (!budgetOk(usdaTimes, 900, 3600_000)) {
        usdaStatus = 'budget'; sourceErrors.push('usda-fdc');
      } else {
        // Documented api_key query param; the URL is never logged or
        // returned. No barcode endpoint exists: search the code in
        // Branded, then only an exact gtinUpc match counts.
        const url = 'https://api.nal.usda.gov/fdc/v1/foods/search?query='
          + encodeURIComponent(gtin) + '&dataType=Branded&pageSize=25'
          + '&api_key=' + encodeURIComponent(usdaKey);
        const uRes = await fetchJson(url, { Accept: 'application/json' });
        if (uRes.ok && uRes.data) {
          usda = pickUsdaExactMatch(uRes.data, gtin, market); // fuzzy + wrong-market discarded
          sourcesChecked.push('usda-fdc');
        } else { usdaStatus = 'error'; sourceErrors.push('usda-fdc'); }
      }
    }

    const merged = mergeIdentities(off, usda);
    const found = !!merged;
    if (!found && sourceErrors.length) {
      // One database said absent, the other could not be checked:
      // that is not a not-found. Never word or cache it as one
      // (v165 cached it for 1h, suppressing the unchecked source).
      return { error: 'lookup-unavailable', retryAfter: 60, sourceErrors };
    }
    if (!found && !sourcesChecked.length) {
      // Nothing was actually checked: this is "lookup unavailable",
      // which must never be worded as not-found.
      return { error: 'lookup-unavailable', retryAfter: 60, sourceErrors };
    }
    return {
      found,
      identity: merged,           // provenance + nameConflict flag inside
      off, usda,
      /* Legacy OFF-shaped product so the existing barcodeRequirement
         classifier in app.js keeps working unchanged. Labels ride
         along for the possible-only agency note; the classifier
         ignores them. */
      product: off ? {
        code: off.gtin, product_name: off.productName,
        generic_name: off.genericName, brands: off.brands,
        ingredients_text: off.ingredientsText, categories: off.categories,
        categories_tags: off.categoriesTags, labels: off.labels,
        labels_tags: off.labelsTags, origins: off.origins,
        countries: off.countries, manufacturing_places: off.manufacturingPlaces,
      } : (usda ? {
        code: usda.gtin, product_name: usda.productName, generic_name: '',
        brands: usda.brands, ingredients_text: usda.ingredientsText,
        categories: usda.categories, categories_tags: [],
        labels: '', labels_tags: [], origins: '', countries: '',
        manufacturing_places: '',
      } : null),
      sourcesChecked, sourceErrors, usdaStatus,
    };
  }

  return async (req, context) => {
    if (env.BARCODE_PROXY_ENABLED !== 'true')
      return json({ error: 'barcode proxy disabled' }, 503, noStore);
    if (req.method !== 'GET')
      return json({ error: 'method not allowed' }, 405, noStore);
    if (!originOk(req))
      return json({ error: 'cross-origin refused' }, 403, noStore);
    const ip = (context && context.ip) || headerOf(req, 'x-nf-client-connection-ip') || 'unknown';
    if (rateLimited(ipHits, ip, 10, 60_000))
      return json({ error: 'rate limited' }, 429, { ...noStore, 'Retry-After': '60' });

    const url = new URL(req.url);
    const n = normalizeGtin(url.searchParams.get('gtin') || '');
    if (!n.ok)
      return json({ error: 'invalid gtin', reason: n.reason }, 400, noStore);
    const market = marketCountry(url.searchParams.get('market') || 'unknown');
    const key = cacheKey(n.code, market);

    const hit = cache.get(key);
    if (hit && hit.expires > now())
      return json({ ...hit.body, cached: true }, 200, hit.headers);
    if (hit) cache.delete(key);

    if (!inflight.has(key)) {
      /* A lookup throw (malformed upstream shape) is unavailable,
         never a 500 and never not-found (v178 ws5). */
      inflight.set(key, lookup(n.code, market)
        .catch(() => ({ error: 'lookup-unavailable', retryAfter: 60, sourceErrors: [] }))
        .finally(() => inflight.delete(key)));
    }
    const result = await inflight.get(key);
    if (result.error) {
      return json({ error: result.error, gtin: n.code, market,
        sourceErrors: result.sourceErrors || [],
        note: 'Product lookup unavailable — this is not a ruling. '
          + 'The printed symbol on the package decides.' },
        503, { ...noStore, 'Retry-After': String(result.retryAfter || 60) });
    }
    const body = {
      gtin: n.code, market, found: result.found,
      identity: result.identity, product: result.product,
      sourcesChecked: result.sourcesChecked,
      sourceErrors: result.sourceErrors, usdaStatus: result.usdaStatus,
      fetchedAt: new Date(now()).toISOString(),
      attribution: {
        ...(result.sourcesChecked.includes('open-food-facts')
          ? { openFoodFacts: OFF_ATTRIBUTION } : {}),
        ...(result.sourcesChecked.includes('usda-fdc')
          ? { usda: USDA_ATTRIBUTION } : {}),
      },
      ...(result.found ? {} : { notFoundNote: notFoundWording() }),
      cached: false,
    };
    const ttl = result.found ? FOUND_TTL_MS : NOT_FOUND_TTL_MS;
    /* Partial lookup must not be cached anywhere: the in-memory
       cache already skipped it, but public CDN headers below let
       the edge serve it for the full TTL anyway, suppressing the
       unchecked source just the same. */
    const headers = result.sourceErrors.length ? { ...noStore } : {
      'Cache-Control': 'public, max-age=300',
      'Netlify-CDN-Cache-Control':
        /* SWR bounded to 1h (was 86400): a day of stale serving could
           keep a not-found (or a reformulated product's old identity)
           alive long past its TTL. Identity is context only, but
           stale context must still age out promptly. */
        `public, s-maxage=${ttl / 1000}, stale-while-revalidate=3600`,
    };
    /* Partial lookup (one source errored/budgeted, the other found):
       serve it, but do not cache it — caching would suppress the
       unchecked source (and its possible name/brand conflict) for
       the full TTL. */
    if (!result.sourceErrors.length) {
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
      cache.set(key, { expires: now() + ttl, body, headers });
    }
    return json(body, 200, headers);
  };
}

export default createBarcodeHandler();
export const __test = { rateLimited, budgetOk, FOUND_TTL_MS, NOT_FOUND_TTL_MS };
