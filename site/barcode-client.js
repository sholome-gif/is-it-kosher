/* Barcode identity client (v160 prep, Dec 21 2026) — FEATURE FLAG
   DEFAULT OFF. app.js lazy-loads this + barcode-identity.js only
   when window.BARCODE_IDENTITY_ENABLED === true (set false inline
   in index.html), so flag-off costs zero bytes/memory on the home
   screen and the existing direct-Open-Food-Facts flow is untouched.
   Enabling needs, in order: Sholom's go, server env
   BARCODE_PROXY_ENABLED=true, USDA_FDC_API_KEY env if USDA wanted,
   OFF_CONTACT env, real-device check, then flip the client flag.
   Rules: barcode never overrides the printed seal; agency
   name-match is possible-only with an agency link; not-found is
   not a ruling; market country is never derived from the GS1
   prefix (unknown bucket until a real user setting exists). */
(function (root) {
  'use strict';
  /* Single gate: window.BARCODE_IDENTITY_ENABLED in index.html.
     This file is lazy-loaded only when that flag is true, so there
     is no second mirror flag to flip (v165 comment claimed app.js
     checked both; it never read this one). */
  var ENABLED = root.BARCODE_IDENTITY_ENABLED === true;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* Adapt app agency data (cRc agencies + notOnCrcList) to the
     barcode-identity agency shape. Aliases only — sealKeys are
     emblem letters, not label names, and must not match. */
  function adaptAgencies(agencies, notOnCrc) {
    var out = [];
    /* Real data shape (data/agencies.json): cRc entries carry no
       URL field at all; notOnCrcList entries carry sourceUrl.
       v165 read a.url, so every possible-match link fell back to a
       dead '#agency:<slug>' fragment with no target element. */
    function httpsUrl(a) {
      var u = a && (a.url || a.sourceUrl);
      /* No whitespace/control/quote breakout in an href-bound URL
         (v178 ws5): esc() already neutralizes quotes, but a URL
         with spaces is not a URL — drop it to plain text. */
      return (typeof u === 'string' && /^https:\/\/[^\s"'<>\\]+$/.test(u)) ? u : '';
    }
    (agencies || []).forEach(function (a) {
      if (a && a.name) out.push({ name: a.name, aliases: a.aliases || [],
        url: httpsUrl(a) });
    });
    (notOnCrc || []).forEach(function (a) {
      if (!a) return;
      var name = a.agency || a.name;
      if (name) out.push({ name: name, symbol: a.symbol || '',
        aliases: a.aliases || [], url: httpsUrl(a) });
    });
    return out;
  }

  /* Pure view-model for the barcode card note. sealDone only changes
     wording precedence ("symbol governs"), never any verdict. */
  function identityNoteHtml(identity, agencies, opts) {
    var B = root.KosherBarcodeIdentity;
    /* Flag OFF holds even if this file was somehow loaded: no note,
       no fetch, no attribution — enabling is Sholom's go plus the
       server env, never a stray script tag. */
    if (!ENABLED || !B || !identity) return '';
    var matches = B.agencyPossibleMatches(identity, agencies || []);
    var h = '';
    matches.possible.forEach(function (p) {
      var name = /^https:\/\/[^\s"'<>\\]+$/.test(p.agencyLink)
        ? '<a href="' + esc(p.agencyLink) + '" target="_blank" rel="noopener noreferrer">'
          + esc(p.agencyName) + '</a>'
        : esc(p.agencyName); // no URL on file: plain text, never a dead link
      h += '<p class="meta"><strong>Possible certifier — unconfirmed:</strong> '
        + name + '. Open Food Facts lists “' + esc(p.matchedLabel)
        + '” for this barcode; crowdsourced data may be wrong or old. '
        + 'The printed symbol decides.</p>';
    });
    if (matches.note) h += '<p class="meta">' + esc(matches.note) + '</p>';
    if (identity.nameConflict)
      h += '<p class="meta"><strong>Product unconfirmed:</strong> '
        + 'the databases disagree on this barcode, so no “no hechsher '
        + 'needed” claim is made from it. The printed symbol decides.</p>';
    if (opts && opts.sealDone && matches.possible.length)
      h += '<p class="meta">Symbol verdict above governs; this note '
        + 'cannot change it.</p>';
    return h;
  }

  function attributionHtml(attribution) {
    if (!ENABLED || !attribution) return '';
    var parts = [];
    if (attribution.openFoodFacts)
      parts.push('Contains data from <a href="https://openfoodfacts.org" '
        + 'target="_blank" rel="noopener noreferrer">Open Food Facts</a>, '
        + 'available under the <a href="https://opendatacommons.org/licenses/odbl/1-0/" '
        + 'target="_blank" rel="noopener noreferrer">Open Database License (ODbL)</a>.');
    if (attribution.usda) parts.push(esc(attribution.usda));
    return parts.length ? '<p class="meta">' + parts.join(' ') + '</p>' : '';
  }

  /* No second client cache: v165 shipped cacheRead/cacheWrite but
     app.js never called them. The existing barcodeCache (90-day,
     code-keyed) already serves the product offline; a parallel
     identity cache would only drift from it. Agency hints are
     online-only until a real need is shown. */

  /* One proxy call per real scan. Returns the proxy body or null on
     any failure — caller keeps cache/seal flow; failure is never
     worded as not-found. */
  function fetchIdentity(gtin, market, fetchFn) {
    if (!ENABLED) return Promise.resolve(null);
    var f = fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) return Promise.resolve(null);
    /* Validate before spending proxy rate budget (v178 ws5): an
       invalid/internal GTIN never leaves the device, and market is
       a 2-letter code or 'unknown' — never free text, never the
       GS1 prefix. Server re-validates regardless. */
    var B = root.KosherBarcodeIdentity;
    var n = B && B.normalizeGtin ? B.normalizeGtin(gtin) : null;
    if (!n || !n.ok) return Promise.resolve(null);
    var mkt = B && B.marketCountry ? B.marketCountry(market) : 'unknown';
    var url = '/.netlify/functions/barcode?gtin=' + encodeURIComponent(n.code)
      + '&market=' + encodeURIComponent(mkt);
    /* Bounded like the direct-OFF flow (15s): a hung proxy must not
       hang the barcode step. Failure = null = unavailable wording,
       never not-found. */
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 15000) : null;
    return f(url, ctrl ? { signal: ctrl.signal } : undefined).then(function (r) {
      return r && r.ok ? r.json().catch(function () { return null; }) : null;
    }).catch(function () { return null; })
      .then(function (v) { if (timer) clearTimeout(timer); return v; });
  }

  var api = { ENABLED: ENABLED, adaptAgencies: adaptAgencies,
    identityNoteHtml: identityNoteHtml, attributionHtml: attributionHtml,
    fetchIdentity: fetchIdentity };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KosherBarcodeClient = api;
})(typeof window !== 'undefined' ? window : globalThis);
