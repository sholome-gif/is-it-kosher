/* DORMANT in v158 candidate: shipped in zip but NOT loaded by index.html/app.js and NOT precached; wiring needs OFF proxy + ODbL line (and USDA key/proxy if used) + real-device check. */
/* Barcode identity layer prototype (pre-publish workstream D, Dec 21 2026).
   NOT wired into candidate v157. Pure functions, no network, no storage:
   callers fetch and persist. Design invariants, enforced by tests:
   1. A barcode identifies a product; it never proves kosher status.
   2. Agency name-matches from crowdsourced label tags are POSSIBLE ONLY,
      shown with an agency link, and never change a verdict.
   3. A printed seal decision always wins; barcode data never overrides,
      upgrades, downgrades or contradicts it into a different verdict.
   4. Not-found (OFF/USDA) is not a ruling: no verdict, no requirement
      change, only "not in that database".
   5. Cache identity is exact GTIN + market country. The GS1 prefix is a
      registration country, NOT origin and NOT market, so it is never
      used as the country part of a key.
   6. Generic "kosher" tags (en:kosher) match no agency: they appear on
      kosher salt / kosher dills (style words) in Open Food Facts. */
(function (root) {
  'use strict';

  /* ---------- GTIN (mirrors app.js normalizeBarcode semantics) ---------- */
  function gtinCheckOk(d) {
    var sum = 0;
    for (var i = d.length - 2, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3)
      sum += (d.charCodeAt(i) - 48) * w;
    return (10 - (sum % 10)) % 10 === d.charCodeAt(d.length - 1) - 48;
  }
  function expandUpcE(d) {
    if (!/^[01]/.test(d)) return '';
    var x = d.slice(1, 7), last = x[5];
    var mid = '012'.indexOf(last) >= 0 ? x.slice(0, 2) + last + '0000' + x.slice(2, 5)
      : last === '3' ? x.slice(0, 3) + '00000' + x.slice(3, 5)
      : last === '4' ? x.slice(0, 4) + '00000' + x[4]
      : x.slice(0, 5) + '0000' + last;
    return d[0] + mid + d[7];
  }
  function normalizeGtin(raw, format) {
    function fail(reason) { return { ok: false, code: '', reason: reason }; }
    if (format && ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf'].indexOf(format) < 0)
      return fail('format');
    var s = String(raw == null ? '' : raw).trim().replace(/[\s-]/g, '');
    if (!/^\d+$/.test(s)) return fail('digits');
    if (s.length === 8) {
      var expanded = expandUpcE(s);
      var upcOk = !!expanded && gtinCheckOk(expanded);
      if (format === 'upc_e') return upcOk ? { ok: true, code: '0' + expanded } : fail('check');
      var eanOk = gtinCheckOk(s);
      if (format === 'ean_8') return eanOk ? { ok: true, code: s } : fail('check');
      if (eanOk && upcOk) return fail('ambiguous');
      if (eanOk) return { ok: true, code: s };
      if (upcOk) return { ok: true, code: '0' + expanded };
      return fail('check');
    }
    if (s.length === 12) {
      if (!gtinCheckOk(s)) return fail('check');
      if (/^[245]/.test(s)) return fail('internal');
      return { ok: true, code: '0' + s };
    }
    if (s.length === 13) {
      if (!gtinCheckOk(s)) return fail('check');
      if (/^(02|2\d|97[789])/.test(s)) return fail('internal');
      return { ok: true, code: s };
    }
    if (s.length === 14) {
      if (!gtinCheckOk(s)) return fail('check');
      if (s[0] === '9') return fail('internal');
      return { ok: true, code: s };
    }
    return fail('length');
  }
  /* Lookup spellings for databases that store UPC-A without the leading
     zero (USDA gtinUpc is commonly 12 digits, sometimes 14). Identity
     comparison always goes through normalizeGtin, never string equality
     of raw spellings alone. */
  function gtinSpellings(code) {
    var n = normalizeGtin(code);
    if (!n.ok) return [];
    var out = [n.code];
    if (n.code.length === 13 && n.code[0] === '0') out.push(n.code.slice(1));
    if (n.code.length === 13) out.push('0' + n.code);
    if (n.code.length === 12) out.push('0' + n.code);
    return out.filter(function (v, i) { return out.indexOf(v) === i; });
  }
  function sameGtin(a, b) {
    var na = normalizeGtin(a), nb = normalizeGtin(b);
    return !!(na.ok && nb.ok && na.code === nb.code);
  }

  /* ---------- cache key: exact GTIN + market country ---------- */
  var COUNTRY_RE = /^[A-Z]{2}$/;
  function marketCountry(v) {
    var s = String(v == null ? '' : v).trim().toUpperCase();
    return COUNTRY_RE.test(s) ? s : 'unknown';
  }
  /* country = where the package was bought / market it was sold for,
     as confirmed by the caller (user setting or explicit choice).
     Never derive it from the barcode prefix, device locale alone, or
     a multi-country OFF countries_tags list. 'unknown' is its own
     bucket: an unknown-market entry must not serve a known-market
     lookup and vice versa (same GTIN, different market = possibly
     different formulation/certification). */
  function cacheKey(gtin, country) {
    var n = normalizeGtin(gtin);
    if (!n.ok) return '';
    return 'gtin:' + n.code + '|market:' + marketCountry(country);
  }
  var IDENTITY_STALE_DAYS = 90;   // matches existing barcodeCache
  var AGENCY_HINT_STALE_DAYS = 30; // possible-only hints age faster
  var NOT_FOUND_STALE_DAYS = 7;    // negative cache, short
  function entryFreshness(entry, nowMs) {
    if (!entry || typeof entry !== 'object') return { usable: false, stale: true, reason: 'no-entry' };
    var t = Date.parse(entry.fetchedAt || '');
    if (!Number.isFinite(t)) return { usable: false, stale: true, reason: 'no-date' };
    var ageDays = ((nowMs || Date.now()) - t) / 86400000;
    if (!(ageDays >= 0)) return { usable: false, stale: true, reason: 'future-dated' };
    if (entry.notFound)
      return { usable: ageDays <= NOT_FOUND_STALE_DAYS, stale: ageDays > NOT_FOUND_STALE_DAYS, ageDays: ageDays };
    return {
      usable: true, ageDays: ageDays,
      identityStale: ageDays > IDENTITY_STALE_DAYS,
      agencyHintStale: ageDays > AGENCY_HINT_STALE_DAYS
    };
  }

  /* ---------- sanitizers: known string fields only, capped ---------- */
  function str(v, cap) { return typeof v === 'string' ? v.trim().slice(0, cap) : ''; }
  function strList(v, capEach, capN) {
    return Array.isArray(v)
      ? v.filter(function (x) { return typeof x === 'string'; })
          .map(function (x) { return x.trim().slice(0, capEach); })
          .filter(Boolean).slice(0, capN)
      : [];
  }
  /* Open Food Facts product -> identity. labels/labels_tags are kept
     (new vs candidate sanitizeOffProduct) because they are the only
     field an agency possible-match may read. Product name, brand and
     ingredients are NEVER agency evidence. */
  function sanitizeOffIdentity(p, expectedGtin) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    var out = {
      source: 'open-food-facts',
      productName: str(p.product_name, 300), genericName: str(p.generic_name, 300),
      brands: str(p.brands, 200), ingredientsText: str(p.ingredients_text, 2000),
      categories: str(p.categories, 600),
      categoriesTags: strList(p.categories_tags, 120, 30),
      labels: str(p.labels, 600), labelsTags: strList(p.labels_tags, 120, 30),
      origins: str(p.origins, 200), countries: str(p.countries, 200),
      countriesTags: strList(p.countries_tags, 80, 20),
      manufacturingPlaces: str(p.manufacturing_places, 200),
      quantity: str(p.quantity, 80)
    };
    if (p.code != null && String(p.code).trim() !== '') {
      if (!sameGtin(String(p.code), expectedGtin)) return null;
      out.gtin = normalizeGtin(String(p.code)).code;
    } else {
      var exp = normalizeGtin(expectedGtin);
      if (!exp.ok) return null;
      out.gtin = exp.code;
    }
    if (!out.productName && !out.genericName && !out.brands && !out.categories
        && !out.categoriesTags.length) return null;
    return out;
  }
  /* USDA FoodData Central Branded search has no barcode endpoint: the
     caller searches the code as a query with dataType=Branded, then
     ONLY a row whose gtinUpc exactly matches (after normalization)
     counts. Fuzzy neighbours are discarded here, by construction. */
  /* USDA marketCountry is a full name ("United States"), not ISO —
     marketCountry() alone turned every row into 'unknown', so the
     exact-GTIN+country rule was vacuous. Normalize the names USDA
     actually returns; anything unmapped stays 'unknown'. */
  var USDA_COUNTRY_NAMES = {
    'united states': 'US', 'usa': 'US', 'canada': 'CA', 'mexico': 'MX',
    'united kingdom': 'GB', 'israel': 'IL'
  };
  function usdaMarketCountry(v) {
    var iso = marketCountry(v);
    if (iso !== 'unknown') return iso;
    return USDA_COUNTRY_NAMES[normWords(v)] || 'unknown';
  }
  function sanitizeUsdaIdentity(food, expectedGtin, market) {
    if (!food || typeof food !== 'object' || Array.isArray(food)) return null;
    if (!food.gtinUpc || !sameGtin(String(food.gtinUpc), expectedGtin)) return null;
    /* Exact GTIN + country: when the caller's market is known, a row
       for a different (or unstated) market does not count — same
       GTIN can be a different formulation/certification by market.
       Unknown caller market keeps today's behavior (possible-only
       note + printed seal governs). */
    var want = marketCountry(market);
    if (want !== 'unknown' && usdaMarketCountry(food.marketCountry) !== want)
      return null;
    /* A discontinued row is not current product identity: it must
       not supply the name/ingredients an exempt claim rests on. */
    var disc = Date.parse(str(food.discontinuedDate, 40));
    if (Number.isFinite(disc) && disc <= Date.now()) return null;
    var out = {
      source: 'usda-fdc',
      gtin: normalizeGtin(String(food.gtinUpc)).code,
      productName: str(food.description, 300),
      brands: str(food.brandName, 200) || str(food.brandOwner, 200),
      brandOwner: str(food.brandOwner, 200),
      ingredientsText: str(food.ingredients, 2000),
      categories: str(food.brandedFoodCategory, 300),
      marketCountry: usdaMarketCountry(food.marketCountry),
      fdcId: Number.isInteger(food.fdcId) ? food.fdcId : null,
      modifiedDate: str(food.modifiedDate, 40),
      discontinuedDate: str(food.discontinuedDate, 40)
    };
    if (!out.productName && !out.brands) return null;
    return out;
  }
  function pickUsdaExactMatch(searchResponse, expectedGtin, market) {
    var foods = searchResponse && Array.isArray(searchResponse.foods)
      ? searchResponse.foods : [];
    for (var i = 0; i < foods.length; i++) {
      var id = sanitizeUsdaIdentity(foods[i], expectedGtin, market);
      if (id) return id;
    }
    return null;
  }

  /* Merge OFF + USDA identity with provenance. Conflicting name/brand
     does not get averaged away: identity is flagged unconfirmed, which
     callers must treat as Check for any exempt/no-hechsher claim. */
  function normWords(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function mergeIdentities(off, usda) {
    var list = [off, usda].filter(Boolean);
    if (!list.length) return null;
    var names = list.map(function (x) { return normWords(x.productName); }).filter(Boolean);
    var brands = list.map(function (x) { return normWords(x.brands); }).filter(Boolean);
    var disagree = function (a) {
      return a.length > 1 && a[0] !== a[1]
        && a[0].indexOf(a[1]) < 0 && a[1].indexOf(a[0]) < 0;
    };
    /* Brand disagreement is identity disagreement too: same GTIN,
       different brand in the two databases must block an exempt
       claim exactly like a name conflict does. */
    var nameConflict = disagree(names) || disagree(brands);
    return {
      gtin: list[0].gtin,
      sources: list.map(function (x) { return x.source; }),
      productName: (off && off.productName) || (usda && usda.productName) || '',
      brands: (off && off.brands) || (usda && usda.brands) || '',
      /* Ingredient lists stay per-source; never silently merged. */
      ingredientsBySource: list.filter(function (x) { return x.ingredientsText; })
        .map(function (x) { return { source: x.source, text: x.ingredientsText }; }),
      categories: (off && off.categories) || (usda && usda.categories) || '',
      labels: off ? off.labels : '', labelsTags: off ? off.labelsTags : [],
      identityConfirmed: !nameConflict,
      nameConflict: nameConflict
    };
  }

  /* ---------- agency possible-match (labels field ONLY) ---------- */
  var GENERIC_LABELS = {
    'kosher': 1, 'kosher certified': 1, 'certified kosher': 1,
    'kosher certification': 1, 'kasher': 1, 'cacher': 1
  };
  /* Display label / tag -> comparable phrase. "en:orthodox-union-kosher"
     and "Orthodox Union Kosher" both -> "orthodox union" + kosherContext.
     A short alias (OU/OK/COR...) may only match when the label itself
     carried a kosher/certification word, so a stray "OK" tag or a brand
     named Ok cannot become OK Kosher Certification. */
  function labelPhrase(raw) {
    var s = String(raw || '').trim().toLowerCase();
    s = s.replace(/^[a-z]{2}:/, '').replace(/[-_]+/g, ' ');
    s = s.replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    var kosherContext = /\b(kosher|kasher|cacher|certification|certified|hechsher|hashgacha|kashrut|kashrus)\b/.test(s);
    var phrase = s.replace(/\b(kosher|kasher|cacher|certification|certified|hechsher|hashgacha|kashrut|kashrus)\b/g, ' ')
      .replace(/\s+/g, ' ').trim();
    return { raw: String(raw || '').slice(0, 120), phrase: phrase, kosherContext: kosherContext };
  }
  function slug(s) { return normWords(s).replace(/ /g, '-'); }
  /* agencies: [{name, aliases:[], symbol, url}] — caller adapts
     agencies.json (cRc name+aliases, notOnCrc symbol+agency+aliases).
     Returns possible matches only; there is deliberately no verdict,
     tier or recommended field in the output. */
  function agencyPossibleMatches(identity, agencies) {
    var out = { possible: [], genericKosherClaim: false, note: '' };
    if (!identity || !Array.isArray(agencies)) return out;
    var labels = [];
    if (identity.labels) labels = labels.concat(identity.labels.split(','));
    if (Array.isArray(identity.labelsTags)) labels = labels.concat(identity.labelsTags);
    var phrases = labels.map(labelPhrase).filter(function (p) { return p.phrase || p.kosherContext; });
    phrases.forEach(function (p) {
      if (!p.phrase && p.kosherContext) out.genericKosherClaim = true;
      if (GENERIC_LABELS[p.phrase]) out.genericKosherClaim = true;
    });
    var seen = {};
    agencies.forEach(function (a) {
      if (!a || !a.name) return;
      /* normWords is ASCII-only: a Hebrew alias carrying one Latin
         letter ("ועד הכשרות חי K") collapses to "k", which then
         matched a generic "K Kosher" label to that agency. A plain
         K is generic, never an agency — drop 1-char names. */
      var names = [a.name, a.symbol].concat(Array.isArray(a.aliases) ? a.aliases : [])
        .filter(Boolean).map(normWords).filter(function (n) { return n.length >= 2; });
      var hit = null;
      phrases.forEach(function (p) {
        if (hit || !p.phrase || GENERIC_LABELS[p.phrase]) return;
        names.forEach(function (n) {
          if (hit || n !== p.phrase) return;
          if (n.length <= 3 && !p.kosherContext) return; // OU/OK need context
          hit = p;
        });
      });
      if (!hit) return;
      var key = normWords(a.name);
      if (seen[key]) return;
      seen[key] = 1;
      out.possible.push({
        agencyName: a.name,
        matchedLabel: hit.raw,
        certainty: 'possible-only',
        /* In-app agency card link; caller may substitute the official
           agency URL when the database carries one. */
        agencyLink: (typeof a.url === 'string' && /^https:\/\/[^\s"'<>\\]+$/.test(a.url))
          ? a.url : '#agency:' + slug(a.name),
        wording: 'Open Food Facts lists “' + hit.raw + '” for this barcode. '
          + 'That may mean ' + a.name + ' certifies a version of this product — '
          + 'crowdsourced data can be wrong or out of date. '
          + 'Look for the printed symbol on your package; the symbol decides.'
      });
    });
    /* Same label, several agencies (MK = Montreal and Monterrey):
       say the label is ambiguous instead of presenting each as an
       independent possible certifier. */
    var byLabel = {};
    out.possible.forEach(function (p) {
      var k = normWords(p.matchedLabel);
      byLabel[k] = (byLabel[k] || 0) + 1;
    });
    if (Object.keys(byLabel).some(function (k) { return byLabel[k] > 1; }))
      out.note = 'That label matches more than one agency with the same '
        + 'letters/name, so it does not identify which one — if any — '
        + 'certifies this product. Look for the printed symbol; the symbol decides.';
    else if (out.genericKosherClaim && !out.possible.length)
      out.note = 'Open Food Facts tags this barcode “kosher” without naming an agency. '
        + 'That tag also appears on style words (kosher salt, kosher dills) and is not a certification. '
        + 'Look for a printed symbol; the symbol decides.';
    return out;
  }

  /* ---------- seal precedence + not-found ---------- */
  /* sealDecision is whatever the existing verdict engine produced
     (or null when no seal was read). Barcode data is attached as a
     note only. This function cannot mint, upgrade or downgrade a
     verdict — tests assert the decision object passes through. */
  function combineWithSeal(sealDecision, identity, agencyMatches) {
    var possible = (agencyMatches && agencyMatches.possible) || [];
    if (sealDecision) {
      return {
        decision: sealDecision, decisionSource: 'printed-seal',
        barcodeNote: possible.length
          ? 'Barcode data also mentions ' + possible.map(function (p) { return p.agencyName; }).join(', ')
            + ' (possible only). The printed symbol on your package is what counts.'
          : '',
        possibleAgencies: possible
      };
    }
    return {
      decision: null, decisionSource: 'none',
      barcodeNote: identity
        ? 'Barcode identifies the product only; it does not show kosher status. '
          + 'Frame the symbol close-up for the verdict.'
        : notFoundWording(),
      possibleAgencies: possible
    };
  }
  function notFoundWording() {
    return 'This barcode was not found in the product databases checked. '
      + 'That is not a ruling — it does not mean the product is or is not kosher. '
      + 'Photograph the package or the symbol, or ask a rabbi.';
  }

  /* ---------- request plans (callers execute; keys stay server-side) ---------- */
  var OFF_FIELDS = 'code,product_name,generic_name,brands,ingredients_text,'
    + 'categories,categories_tags,labels,labels_tags,origins,countries,'
    + 'countries_tags,manufacturing_places,quantity';
  function offRequestPlan(gtin) {
    var n = normalizeGtin(gtin);
    if (!n.ok) return null;
    return {
      method: 'GET',
      url: 'https://world.openfoodfacts.org/api/v3/product/'
        + encodeURIComponent(n.code) + '.json?fields=' + OFF_FIELDS,
      /* Browsers cannot set User-Agent; OFF asks API clients to send a
         custom one (AppName/Version (contact)). That is a reason to
         proxy this lookup through a Netlify function at launch, where
         the header can be set and the 15 req/min/IP product limit is
         shared/managed deliberately. See REPORT.md. */
      headers: { 'User-Agent': 'IsItKosher/1.0 (contact via app site)' },
      attribution: 'Contains data from Open Food Facts, available under the Open Database License.'
    };
  }
  function usdaRequestPlan(gtin) {
    var n = normalizeGtin(gtin);
    if (!n.ok) return null;
    /* No api_key in client code, ever: USDA keys found in public code
       are deactivated. The key belongs in a Netlify env var behind a
       function; this plan is the server-side shape. */
    return {
      method: 'GET',
      url: 'https://api.nal.usda.gov/fdc/v1/foods/search'
        + '?query=' + encodeURIComponent(n.code)
        + '&dataType=Branded&pageSize=25',
      requiresServerSideKey: true,
      attribution: 'Source: USDA FoodData Central (CC0 1.0).'
    };
  }

  var api = {
    normalizeGtin: normalizeGtin, gtinSpellings: gtinSpellings, sameGtin: sameGtin,
    marketCountry: marketCountry, cacheKey: cacheKey, entryFreshness: entryFreshness,
    sanitizeOffIdentity: sanitizeOffIdentity, sanitizeUsdaIdentity: sanitizeUsdaIdentity,
    usdaMarketCountry: usdaMarketCountry,
    pickUsdaExactMatch: pickUsdaExactMatch, mergeIdentities: mergeIdentities,
    labelPhrase: labelPhrase, agencyPossibleMatches: agencyPossibleMatches,
    combineWithSeal: combineWithSeal, notFoundWording: notFoundWording,
    offRequestPlan: offRequestPlan, usdaRequestPlan: usdaRequestPlan,
    IDENTITY_STALE_DAYS: IDENTITY_STALE_DAYS,
    AGENCY_HINT_STALE_DAYS: AGENCY_HINT_STALE_DAYS,
    NOT_FOUND_STALE_DAYS: NOT_FOUND_STALE_DAYS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KosherBarcodeIdentity = api;
})(typeof window !== 'undefined' ? window : globalThis);
