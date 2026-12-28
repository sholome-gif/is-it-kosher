/* Share target intake + share-response formatting (overnight Dec 18).
   Pure logic, no DOM: unit-tested in test-share.js, then pasted into
   site/app.js (or loaded as site/share.js) in the v114+ batch.
   Privacy: output carries only product/symbol/verdict/source — never
   who asked, chat names, or attribution fields, even if passed in. */
(function (root) {
  'use strict';

  var MAX_SHARED_FILES = 20;          /* matches bulk upload cap */
  var MAX_FILE_BYTES = 25 * 1024 * 1024;
  var APP_URL = 'https://is-it-kosher.netlify.app/';

  /* Deep-link audit Dec 19: ?shared= is the app's only URL parameter
     and sw.js redirects with exactly two values. Anything else —
     junk, empty, oversized, or duplicated (first-wins ambiguity) —
     must never consume the share inbox or trigger a scan: a crafted
     link could otherwise fire an upload of a stashed photo.
     -> 'consume' | 'error' | 'ignore' (present but invalid) | null */
  function sharedParamAction(search) {
    if (typeof search !== 'string' || !search) return null;
    var values = [];
    search.replace(/^\?/, '').split('&').forEach(function (pair) {
      if (!pair) return;
      var eq = pair.indexOf('=');
      var key = eq === -1 ? pair : pair.slice(0, eq);
      var val = eq === -1 ? '' : pair.slice(eq + 1);
      try { key = decodeURIComponent(key.replace(/\+/g, ' ')); } catch (e) { /* raw key */ }
      if (key !== 'shared') return;
      try { val = decodeURIComponent(val.replace(/\+/g, ' ')); } catch (e) { /* raw: won't match */ }
      values.push(val);
    });
    if (!values.length) return null;
    if (values.length !== 1) return 'ignore';
    if (values[0] === '1') return 'consume';
    if (values[0] === 'error') return 'error';
    return 'ignore';
  }

  /* A share redirect lands immediately; an inbox older than a day is
     stale (tab killed, link revisited) and must not auto-scan.
     Missing/invalid ts = inbox written by an older SW: consume
     (back-compat), it is deleted on claim either way. */
  function sharedInboxExpired(meta, now) {
    var ts = meta && typeof meta.ts === 'number' && isFinite(meta.ts) ? meta.ts : null;
    if (ts === null || typeof now !== 'number') return false;
    return now - ts > 24 * 60 * 60 * 1000;
  }

  /* Decide what to do with a Web Share Target POST payload.
     input: { title, text, url, files: [{name,type,size}] }
     -> { action: 'scan'|'bulk'|'text-only'|'none',
          fileIndexes: [..], question: string, warnings: [..] } */
  function parseSharedPayload(input) {
    input = input || {};
    var warnings = [];
    var files = Array.isArray(input.files) ? input.files : [];
    var imageIndexes = [];
    files.forEach(function (f, i) {
      if (!f) return;
      /* Filename is sharer-controlled and rendered in warnings:
         cap it and strip bidi controls like every other shared text. */
      var fname = clean(f.name, 80) || 'unnamed';
      /* Ingest audit Dec 19: SVG is a drawing file, not a photo —
         skip it (deeplink proposal). An unknown claimed type (empty /
         octet-stream, put on real JPEG/HEIC bytes by some Android
         shares) lets the decoder decide, like the upload gate. */
      var ftype = String(f.type || '').split(';')[0].trim().toLowerCase();
      if (ftype === 'image/svg+xml') { warnings.push('Skipped an SVG drawing file (' + fname + ') — share a JPG/PNG photo or screenshot instead.'); return; }
      if (ftype && ftype !== 'application/octet-stream' && ftype !== 'binary/octet-stream'
          && !/^image\//.test(ftype)) { warnings.push('Skipped a non-image file (' + fname + ').'); return; }
      if (!f.size) { warnings.push('Skipped an empty image file (' + fname + ').'); return; }
      if (f.size && f.size > MAX_FILE_BYTES) { warnings.push('Skipped an image over 25 MB (' + fname + ').'); return; }
      imageIndexes.push(i);
    });
    if (imageIndexes.length > MAX_SHARED_FILES) {
      warnings.push('Only the first ' + MAX_SHARED_FILES + ' shared photos were taken.');
      imageIndexes = imageIndexes.slice(0, MAX_SHARED_FILES);
    }
    /* Share sheets often duplicate the same string across title/text
       (and embed the URL in text): keep each part once. */
    var parts = [];
    [input.title, input.text, input.url].forEach(function (raw) {
      var part = stripBidi(String(raw || '')).replace(/\s+/g, ' ').trim();
      if (!part) return;
      var low = part.toLowerCase();
      if (parts.some(function (kept) {
        var k = kept.toLowerCase();
        return k === low || k.indexOf(low) !== -1;
      })) return;
      parts = parts.filter(function (kept) {
        return low.indexOf(kept.toLowerCase()) === -1;
      });
      parts.push(part);
    });
    var question = parts.join(' — ').slice(0, 500)
      .replace(/[\uD800-\uDBFF]$/, ''); /* never split a surrogate pair */
    var action = imageIndexes.length > 1 ? 'bulk'
      : imageIndexes.length === 1 ? 'scan'
      : question ? 'text-only' : 'none';
    return { action: action, fileIndexes: imageIndexes, question: question, warnings: warnings };
  }

  var VERDICT_HEAD = {
    'recommended': '✅ Recommended',
    'not-recommended': '❌ Not recommended',
    'check': '⚠️ Check needed',
    'non-food': 'ℹ️ Not a food — hechsher generally not required',
    'no-hechsher-needed': 'ℹ️ Usually no hechsher needed',
    /* Acceptable-without-certification is NOT "Recommended": keep the
       list's own wording so a shared answer never overstates it. */
    'acceptable': 'ℹ️ Acceptable (not certified)'
  };

  /* Bidi controls can reorder the shared verdict line: drop them. */
  function stripBidi(s) {
    return String(s == null ? '' : s)
      .replace(/[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g, '');
  }

  function clean(s, cap) {
    var out = stripBidi(s).replace(/\s+/g, ' ').trim();
    cap = cap || 200;
    if (out.length <= cap) return out;
    /* Mark truncation; never split a surrogate pair or orphan a
       combining mark (nikud) before the ellipsis. */
    var cut = out.slice(0, cap - 1)
      .replace(/[\uD800-\uDBFF]$/, '')
      .replace(/[\u0591-\u05C7\u0300-\u036F]+$/, '')
      .trim();
    return cut + '…';
  }

  /* Verdict text for sharing back (WhatsApp etc.) or copying as plain
     text. state: { verdict, product, symbol, agency, designation,
     source, sourceDate, scopeNote, passoverMode, passoverConfirmed,
     question, answerDate } — unknown/attribution fields are ignored
     by design. answerDate is set only when sharing a SAVED Past-
     searches answer (replay audit Dec 19): a months-old green must
     not reach the recipient reading as a fresh check. Live-scan
     shares pass no answerDate and are unchanged. */
  function verdictShareText(state) {
    state = state || {};
    var head = VERDICT_HEAD[state.verdict] || VERDICT_HEAD.check;
    var lines = [head];
    var answerDate = clean(state.answerDate, 40);
    if (answerDate)
      lines.push('Answer from ' + answerDate +
        ' (saved answer, not a fresh check) — lists and certifications change.');
    var product = clean(state.product, 120);
    if (product) lines.push('Product: ' + product);
    var symbol = clean(state.symbol, 120);
    var agency = clean(state.agency, 120);
    if (symbol || agency) {
      lines.push('Symbol: ' + [symbol, agency && agency.toLowerCase() !== symbol.toLowerCase() ? '(' + agency + ')' : '']
        .filter(Boolean).join(' '));
    }
    var designation = clean(state.designation, 240);
    if (designation) lines.push('Designation: ' + designation);
    var scope = clean(state.scopeNote, 600);
    /* A no-hechsher headline must never be shared bare: if the caller
       dropped the scope note, the conditions ride along by default. */
    if (!scope && state.verdict === 'no-hechsher-needed')
      scope = 'Only for plain, unflavored, additive-free items made in the US/Canada (not Israel), and not for Pesach — if any condition does not hold, it needs a reliable hechsher.';
    if (scope) lines.push(scope);
    var source = clean(state.source, 240);
    var sourceDate = clean(state.sourceDate, 40);
    if (source) lines.push('Source: ' + source + (sourceDate ? ', checked ' + sourceDate : ''));
    if (state.passoverMode) {
      /* Strict booleans (verdict-invariant audit Dec 19): a corrupt
         truthy string ("false") must never claim the package is
         marked kosher for Passover, or that it says NOT. */
      lines.push(state.passoverNotConfirmed === true
        ? 'Passover: label says NOT kosher for Passover.'
        : state.passoverConfirmed === true
          ? 'Passover: marked kosher for Passover on the package.' +
            (state.passoverKitniyot === true ? ' Kitniyot noted — ask your rabbi.' : '')
          : 'Passover: not confirmed for Pesach — year-round verdict only.');
    }
    var question = clean(state.question, 200);
    if (question) lines.push('Asked: ' + question);
    lines.push('Confirm the symbol on the package — status can change.');
    lines.push('Checked with Is It Kosher? ' + APP_URL);
    return lines.join('\n');
  }

  /* Plain-text option is the same text (no markup to strip); kept as a
     named entry point so the UI can offer Share / Copy separately. */
  function verdictPlainText(state) { return verdictShareText(state); }


  /* ---- Research deeper with your AI / Google (v147) ----
     Pure prompt/link builders. The app never sends the photo or prompt
     anywhere itself: copy/share/open happen only on the user's tap.
     State carries only what the app read from THIS label — no personal
     data, no WhatsApp/chat attribution, unknown fields ignored. */
  function researchPrompt(state, scale) {
    /* scale<1 shortens optional context for prefill-link length caps;
       copy/share always use the full prompt (scale 1). */
    scale = (typeof scale === 'number' && scale > 0 && scale < 1) ? scale : 1;
    var cap = function (n) { return Math.max(24, Math.round(n * scale)); };
    state = state || {};
    var lines = [];
    var restaurant = state.restaurant && typeof state.restaurant === 'object'
      ? state.restaurant : null;
    lines.push(restaurant
      ? 'Research this kosher restaurant/establishment question for me. I will attach a photo (sign, certificate, or menu) if I have one.'
      : 'Research this kosher certification symbol for me. I will attach a photo of the package/label — use the photo as the primary evidence.');
    var product = clean(state.product, cap(160));
    var productType = clean(state.productType, cap(120));
    if (product || productType)
      lines.push('Product: ' + [product, productType && productType !== product ? '(' + productType + ')' : '']
        .filter(Boolean).join(' '));
    if (restaurant) {
      var rname = clean(restaurant.name, cap(160)), rloc = clean(restaurant.location, cap(160)),
          rcert = clean(restaurant.certifier, cap(160));
      if (rname) lines.push('Establishment: ' + rname + (rloc ? ', ' + rloc : ''));
      if (rcert) lines.push('Certifier shown/claimed: ' + rcert);
    }
    var barcode = clean(state.barcode, 20);
    if (barcode) lines.push('Barcode: ' + barcode);
    var seals = (Array.isArray(state.seals) ? state.seals : []).slice(0, scale < 0.5 ? 2 : scale < 1 ? 3 : 6)
      .map(function (d) {
        if (!d || typeof d !== 'object') return '';
        var bits = [clean(d.name, cap(120)), clean(d.letters, 60), clean(d.shape, cap(80)),
          clean(d.printed, cap(160)), clean(d.hebrew, cap(160)), clean(d.adjacent, cap(160)),
          clean(d.modifier, cap(80))].filter(Boolean);
        /* dedupe consecutive repeats */
        return bits.filter(function (b, i) { return bits.indexOf(b) === i; }).join(' · ');
      }).filter(Boolean);
    if (seals.length) lines.push('What the app read on the label: ' + seals.join(' | '));
    var cands = (Array.isArray(state.candidates) ? state.candidates : []).slice(0, scale < 0.5 ? 2 : scale < 1 ? 4 : 8)
      .map(function (c) { return clean(c, cap(120)); }).filter(Boolean);
    if (cands.length)
      lines.push('Candidates the app considered (unconfirmed): ' + cands.join('; '));
    var desig = clean(state.designations, cap(300));
    if (desig) lines.push('Designations read: ' + desig);
    var verdict = clean(state.verdict, cap(240));
    if (verdict) lines.push('App result so far: ' + verdict);
    if (state.passover === true) lines.push('I am asking for Pesach (Passover), not only year-round.');
    lines.push('');
    lines.push('Please research in two stages:');
    /* Stage 1: our own app resources first. Compact fetchable URLs —
       sections live in the home page; data files are the app's public
       snapshots (check dates inside). answers.json deliberately NOT
       listed: WhatsApp-derived, private. Zero cost to the app: the
       user's own AI/search does this work. */
    lines.push('Stage 1 — search deeply within the Is It Kosher? web app resources first (fetch these URLs): ' +
      APP_URL + ' (Resources links, Agencies list, Symbol lists, Establishments, Produce, No Hechsher Needed and Alcohol sections are all in that page); ' +
      APP_URL + 'data/agencies.json (agency/symbol database); ' +
      APP_URL + 'data/recommended-lists-agencies.json (which lists approve which agencies); ' +
      APP_URL + 'establishments.js (kosher places + certifiers); ' +
      APP_URL + 'produce.js (insect-checking guidance); ' +
      APP_URL + 'no-hechsher.js (no-hechsher-needed list); ' +
      APP_URL + 'e-numbers.js (E-numbers/additives guide, per-source); ' +
      APP_URL + 'resources.html (dated source-link directory); ' +
      APP_URL + 'data/alcohol.json (cRc alcohol list, accurate until Dec 31, 2026); ' +
      APP_URL + 'data/alcohol-stark.json (STAR-K liquor list, undated source, extracted Dec 18, 2026). ' +
      'App data is a dated snapshot — note the date of anything you use from it, and absence from the app is not a rejection.');
    lines.push('Stage 2 — then research beyond the app:');
    lines.push('1. Identify the exact seal and certifying agency from the photo (letters, shape, printed name, Hebrew wording). If you cannot identify it confidently, say so — do not guess.');
    lines.push('2. Check approval against named sources, in this order: cRc acceptable agencies list, Kosharot recommended list, COR, Seattle Vaad, KA (Kashrut Authority Australia), Chief Rabbinate of Israel recognized-for-import list, and the agency\'s own official site. For each source that covers it, give the approval, its date, and its scope (all products / meat / wine / specific products only). Absence from a list is not a rejection; an explicit not-recommended listing is a conflict — report both sides.');
    lines.push('3. Separate the seal itself from modifiers next to it: pareve/dairy/meat/DE, kosher for Passover, mevushal, Pas Yisroel, Chalav Yisroel, glatt. A modifier is not a separate agency, and silence on Pas/Chalav Yisroel proves neither way.');
    if (restaurant)
      lines.push('4. For a restaurant: kashrut is branch-specific. Verify THIS branch\'s current certificate, certifier, expiry date, and stated standards (glatt, chalav, pas, bishul, yoshon, mevushal wine, mashgiach). Do not rely on another branch or an old listing.');
    lines.push((restaurant ? '5' : '4') + '. Cite a source link for every claim. Do not infer kosher status from ingredients, brand reputation, or a similar-looking symbol. "Not found / unknown" does not mean not kosher.');
    lines.push((restaurant ? '6' : '5') + '. End with: identified agency, approval source + date + scope, any conflicts, what remains unknown, and whether I should ask a rabbi before relying on it.');
    lines.push('');
    lines.push('Context: checked first with Is It Kosher? ' + APP_URL +
      ' No private chat/WhatsApp data is included in this prompt.');
    return lines.join('\n');
  }

  /* Google query from read letters/wording — short, quoted where exact. */
  function googleQuery(state) {
    state = state || {};
    var parts = [];
    var restaurant = state.restaurant && typeof state.restaurant === 'object'
      ? state.restaurant : null;
    if (restaurant && clean(restaurant.name, 120)) {
      parts.push('"' + clean(restaurant.name, 120) + '"');
      if (clean(restaurant.location, 80)) parts.push(clean(restaurant.location, 80));
      parts.push('kosher certification');
      return parts.join(' ');
    }
    (Array.isArray(state.seals) ? state.seals : []).slice(0, 3).forEach(function (d) {
      if (!d || typeof d !== 'object') return;
      [d.printed, d.name, d.letters].forEach(function (v) {
        var t = clean(v, 80);
        if (t && parts.indexOf('"' + t + '"') === -1) parts.push('"' + t + '"');
      });
    });
    if (!parts.length && clean(state.product, 100))
      parts.push('"' + clean(state.product, 100) + '"');
    parts.push('kosher certification agency symbol');
    return parts.join(' ');
  }

  /* Prefilled AI links, verified Dec 21, 2026: ChatGPT chatgpt.com/?q=
     and Claude claude.ai/new?q= prefill the composer (undocumented but
     observed working Nov-Dec 2026). Gemini has NO working prefill
     parameter (gemini.google.com/app?q= is ignored) — gemini is null
     here; the UI copies the prompt, then opens Gemini for pasting.
     Prompt is encodeURIComponent'd exactly once. */
  /* Prefill URLs must stay short: worst-case full prompt encoded to
     14,361 chars (v148 internal test), which mobile browsers / the AI
     composers truncate or reject. Cap the LINK prompt so the whole URL
     stays <= ~6,500 chars, shortening optional context first and
     saying so in the prompt; copy/share keep the full prompt. */
  var MAX_LINK_URL = 6500;
  function researchLinks(state) {
    var prompt = researchPrompt(state);
    var linkPrompt = prompt, shortened = false;
    if (encodeURIComponent(linkPrompt).length + 30 > MAX_LINK_URL) {
      var scales = [0.6, 0.4, 0.25, 0.15];
      for (var i = 0; i < scales.length; i++) {
        linkPrompt = researchPrompt(state, scales[i]) +
          '\n(Note: context shortened to fit this link — the photo is the primary evidence; ask me for any detail you need.)';
        shortened = true;
        if (encodeURIComponent(linkPrompt).length + 30 <= MAX_LINK_URL) break;
      }
    }
    var q = encodeURIComponent(linkPrompt);
    return {
      prompt: prompt,
      linkPrompt: linkPrompt,
      shortened: shortened,
      google: 'https://www.google.com/search?q=' + encodeURIComponent(googleQuery(state)),
      chatgpt: 'https://chatgpt.com/?q=' + q,
      claude: 'https://claude.ai/new?q=' + q,
      gemini: null,
      geminiOpen: 'https://gemini.google.com/app'
    };
  }

  var api = {
    sharedParamAction: sharedParamAction,
    sharedInboxExpired: sharedInboxExpired,
    parseSharedPayload: parseSharedPayload,
    verdictShareText: verdictShareText,
    verdictPlainText: verdictPlainText,
    researchPrompt: researchPrompt,
    googleQuery: googleQuery,
    researchLinks: researchLinks,
    MAX_SHARED_FILES: MAX_SHARED_FILES
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KosherShare = api;
})(typeof window !== 'undefined' ? window : globalThis);
