'use strict';
/* Alcohol + Slurpee deterministic matcher (overnight Dec 17-18, prototype
   in work/ — NOT yet wired into site/; main chat was deploying v112).
   Vision transcribes brand + version/flavor + type + symbol seen; ALL
   verdicts come from list data here, never from the vision model.
   Entry schema (data/*.json, one file per source list):
     { brand, version, type, recommendation, hashgacha, symbolRequired,
       note, dairy, sourceOrg, sourceUrl, accurateUntil, scope, list }
     recommendation: 'Certified' | 'Acceptable (not certified)' |
       'Not Recommended' | 'Other'   (cRc wording; other orgs mapped to it,
       original wording kept in note)
     list: 'alcohol' | 'liquor' | 'alcohol-pesach' | 'slurpee'
     conditional: true = condition in note; verdict is always Check
   Rules (OVERNIGHT-PROMPT.md): show which org/list approves it (not
   necessarily certifies); Certified+symbol-required is green only when
   that symbol was seen; not-found is Check, never "not kosher";
   disagreements / close matches -> picker; Passover mode uses the
   Pesach alcohol list only. */
(function (global) {
  const norm = s => String(s || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ')
    /* Brand spelling variants across lists / typed queries must meet:
       STAR-K writes 7-11, cRc 7-Eleven; COR Fruitworks, STAR-K/cRc
       Fruit Works; Barq's -> "barq s" vs typed Barqs. Canonicalize
       both entry and query sides (queue 2, Dec 18-19). */
    .replace(/\b7 (?:11|eleven)\b/g, '7eleven').replace(/\b711\b/g, '7eleven')
    .replace(/\bfruit works\b/g, 'fruitworks')
    .replace(/\bbarq s\b/g, 'barqs')
    .replace(/\byo cream\b/g, 'yocream')
    .replace(/\bmaster chill\b/g, 'masterchill')
    /* Signs print "Mtn Dew", lists print both spellings; labels print
       "Fine De Luxe", lists "Deluxe (original)" (queue 8 photo test). */
    .replace(/\bmtn dew\b/g, 'mountain dew')
    .replace(/\bde luxe\b/g, 'deluxe');
  const toks = s => norm(s).split(' ').filter(Boolean);
  const STOP = new Set(['the', 'of', 'and', 'co', 'company', 'brewing', 'brewery', 'distillery']);
  const sig = s => toks(s).filter(t => !STOP.has(t));

  /* Symbol seen on label vs hashgacha named in list. Circled U = OU,
     circled K = OK (never plain K). A list hashgacha of bare "K" is
     ambiguous across agencies -> never auto-green on it. */
  function symbolMatches(hashgacha, symbolSeen) {
    // Multi-agency rows ("OU or KLBD", "STAR-K or OU"): any named
    // agency's symbol satisfies the condition.
    if (/\bor\b/i.test(String(hashgacha || '')))
      return String(hashgacha).split(/\s+or\s+/i)
        .some(h => symbolMatches(h.trim(), symbolSeen));
    // Designation suffixes (OU-P, OU-D, OK-P, Star-K-P, KSA-D) name the
    // same agency symbol; strip them for comparison (detail text keeps
    // the full designation so the user knows which variant to look for).
    // STAR-D is an agency name, not STAR + dairy designation.
    const h = norm(/^star-d$/i.test(String(hashgacha || '').trim())
      ? 'STAR-D'
      : String(hashgacha || '').replace(/-(d|de|p|dp|m|pareve|dairy)$/i, '')).replace(/ /g, ''),
      /* Designation suffix on the SEEN symbol too (v178 ws5):
         vision/typed "OU-P" / "OU-D" / "OK-P" / "STAR-K-P" matched
         nothing before — the suffix was stripped only from the
         hashgacha side, so a Dead Drop bottle bearing OU-P stayed
         Check against both its OU and OU-P rows. Strip the same
         suffix set from symbolSeen; STAR-D is an agency name, not
         STAR + dairy, so it is exempt on both sides. Dairy is
         disclosed separately (dairyDesignation below), never
         silently dropped by this strip. */
      s = norm(/^star-d$/i.test(String(symbolSeen || '').trim())
        ? 'STAR-D'
        : String(symbolSeen || '')
            .replace(/[- ](d|de|p|dp|m|pareve|dairy)$/i, '')).replace(/ /g, '');
    if (!h || !s) return false;
    if (h === 'k') return false; // ambiguous, caller shows "look for K"
    const alias = { ou: ['ou', 'u', 'circled u', 'orthodox union'], ok: ['ok', 'circled k', 'ok kosher'],
      stark: ['stark', 'star k', 'star-k'], stard: ['stard', 'star d', 'star-d'],
      crc: ['crc', 'crckosher'], kofk: ['kofk', 'kof k'],
      klbd: ['klbd'], cor: ['cor'], mk: ['mk'], kcor: ['kcor'], hka: ['hka'],
      mkmanchester: ['mkmanchester', 'mk manchester', 'mk'],
      crchisachdus: ['crchisachdus', 'crc hisachdus', 'hisachdus'],
      kosheraustralia: ['kosheraustralia', 'kosher australia'],
      michigankosher: ['michigankosher', 'michigan kosher'] };
    const seen = norm(/^star-d$/i.test(String(symbolSeen || '').trim())
      ? 'STAR-D'
      : String(symbolSeen || '')
          .replace(/[- ](d|de|p|dp|m|pareve|dairy)$/i, ''));
    return (alias[h] || [h]).some(a => a.replace(/ /g, '') === s || a === seen);
  }
  /* Dairy designation carried by the hashgacha name or the seen
     symbol ("OU-D", "KSA-D", seen "OU-D" against an OU row): the
     cRc rows for these carry dairy:false with "(DAIRY)" only in the
     version name, so the headline read plain "Recommended" for a
     dairy-certified bottle. Effective dairy = row flag OR either
     designation. STAR-D rows in the data are likewise the dairy
     variants, so no exemption here. */
  function dairyDesignation(entry, q) {
    return /-(d|de|dp)$/i.test(String((entry && entry.hashgacha) || '').trim())
      || /[- ](d|de|dp)$/i.test(String((q && q.symbolSeen) || '').trim());
  }
  /* Row requires "a kosher symbol" but names no agency: a named,
     identifiable symbol seen satisfies it; no symbol, or a bare/
     plain K (ambiguous agency), never auto-greens. */
  function genericSymbolOk(symbolSeen) {
    const s = norm(symbolSeen);
    return !!s && s !== 'k' && s !== 'plain k';
  }
  function symbolGateOk(entry, q) {
    if (!entry.symbolRequired) return true;
    return entry.hashgacha ? symbolMatches(entry.hashgacha, q.symbolSeen)
      : genericSymbolOk(q.symbolSeen);
  }

  const WILDCARD = /^(all|assorted|any)( varieties| flavors| versions)?$/;
  /* Label slogan / heritage noise is not a version: "600 Years of
     Brewing Heritage", "Anno 1366", "Est. 1873", "Since 1795" must not
     block a brand-level row or invent a variety (Stella Artois photo,
     Dec 18). Applied to BOTH query and entry version tokens, so a real
     age statement still matches ("12 Year" -> [12] on both sides) and
     designations like 0.0 (tokens 0,0) survive; only 3-4 digit years
     and slogan words are dropped. */
  const SLOGAN = new Set(['anno', 'est', 'established', 'since', 'heritage',
    'brewing', 'years', 'year', 'tradition', 'traditional', 'founded']);
  /* A 3-4 digit number is slogan noise only next to slogan words
     ("Anno 1366", "600 Years..."). A bare year can BE the version
     ("New Belgium 1969", "1876 Vodka") — dropping it made those rows
     brand-level, so any typed flavor/brand-only query greened them
     (drink-fuzz audit Dec 19). */
  const deSlogan = toksArr => {
    const sloganCtx = toksArr.some(t => SLOGAN.has(t));
    return toksArr.filter(t =>
      !SLOGAN.has(t) && !(sloganCtx && /^[0-9]{3,4}$/.test(t)));
  };
  /* Typed-query token classes (drink-fuzz audit Dec 19). A flat green
     requires the query version and the list version to agree on every
     SIGNIFICANT token: an extra flavor/dairy/diet/cask/scope token, or
     a missing one, denotes a different product and demotes the row to
     picker territory — it must never green the plain/other version.
     Benign tokens are pure descriptors: drink type words, package
     size, and (only against a brand-level row) original/plain words. */
  const TYPE_TOKENS = new Set(['vodka', 'whisky', 'whiskey', 'bourbon', 'scotch',
    'beer', 'ale', 'lager', 'pilsner', 'pils', 'stout', 'porter', 'ipa', 'cider',
    'seltzer', 'wine', 'liqueur', 'gin', 'tequila', 'rum', 'sake', 'soju',
    'slurpee', 'soda', 'drink', 'beverage', 'spirit', 'spirits', 'liquor', 'alcohol']);
  const PLAIN_TOKENS = new Set(['original', 'plain', 'regular', 'classic']);
  const SCOPE_TOKENS = new Set(['usa', 'us', 'canada', 'uk', 'belgium', 'israel',
    'europe', 'domestic', 'imported']);
  const DAIRY_TOKENS = new Set(['cream', 'milk', 'latte', 'cappuccino',
    'macchiato', 'dairy']);
  const isSizeToken = t => /^\d+(\.\d+)?(ml|cl|l|oz|pack)$/.test(t)
    || ['ml', 'cl', 'oz', 'liter', 'litre', 'liters', 'litres', 'pack',
        'can', 'cans', 'bottle', 'bottles'].includes(t);
  function scoreEntry(entry, q) {
    // cRc folds scope into brand ("Fanta (Canada)", "Barq's (USA & Canada)");
    // scope is its own field — parentheticals must not block brand match.
    const scopeToks = sig((String(entry.brand || '').match(/\(([^)]*)\)/) || [])[1] || '');
    const eb = sig(String(entry.brand || '').replace(/\([^)]*\)/g, ' ')),
      qb = sig(q.brand),
      qv = deSlogan(sig(q.version || q.flavor || '')).filter(t => !eb.includes(t));
    if (!eb.length || !qb.length) return -1;
    // Brand: every significant entry-brand token must appear in the
    // query brand (vision may put part of brand in version, so check both).
    const qAll = new Set([...qb, ...qv]);
    if (!eb.every(t => qAll.has(t))) return -1;
    let score = 100 - Math.max(0, qb.length - eb.length) * 2;
    // Origin/scope folded into brand ("Stella Artois (Belgium & UK)",
    // "Fanta (Canada)"): if the query does not confirm that scope, the
    // scoped row ranks below the plain row but stays a picker candidate.
    if (scopeToks.length && !scopeToks.every(t => qAll.has(t))) score -= 5;
    // Brand repeated inside version ("Fanta Strawberry Shortcake") is not
    // flavor evidence — otherwise any Fanta query partial-matches it.
    const ev = deSlogan(sig(entry.version || entry.flavor || '')).filter(t => !eb.includes(t));
    /* Significant-token agreement (drink-fuzz Dec 19): extra query
       tokens the row does not contain, and row tokens the query does
       not contain, each denote a different product unless benign.
       Scope words are benign only when they match this row's own
       scope/brand-parenthetical (a "USA" query must not green a
       Canada-scope row, and vice versa). */
    const scopeSet = new Set([...scopeToks, ...sig(entry.scope || '')]);
    if (scopeSet.has('usa') || scopeSet.has('us')) { scopeSet.add('usa'); scopeSet.add('us'); }
    const extraBenign = t => TYPE_TOKENS.has(t) || isSizeToken(t)
      || (SCOPE_TOKENS.has(t) && scopeSet.has(t))
      || (!ev.length && PLAIN_TOKENS.has(t));
    const missingBenign = t => TYPE_TOKENS.has(t) || isSizeToken(t)
      || PLAIN_TOKENS.has(t) || t === 'recipe' || t === 'style';
    const sigExtra = qv.filter(t => !ev.includes(t) && !extraBenign(t));
    const sigMissing = ev.filter(t => !qAll.has(t) && !missingBenign(t));
    if (WILDCARD.test(norm(entry.version || entry.flavor || ''))) {
      // All/Assorted Varieties covers any flavor variety, but a dairy
      // or scope-mismatched query still must not flat-green a row whose
      // dairy flag/scope does not cover it — picker instead.
      const statusExtra = sigExtra.filter(t => DAIRY_TOKENS.has(t) || SCOPE_TOKENS.has(t));
      return statusExtra.length ? Math.min(score + 40, 124) : score + 40;
    }
    if (!ev.length) // brand-level row answers the regular product only
      return sigExtra.length ? Math.min(score + 10, 104) : score + 10;
    if (!qv.length) return score; // brand-only query: close match, picker territory
    const hit = ev.filter(t => qAll.has(t)).length;
    if (hit === ev.length)
      // Exact version, but extra significant query tokens (added
      // flavor/dairy/diet/cask/scope) are a different product: picker.
      return sigExtra.length ? Math.min(score + 50 + ev.length, 124)
        : score + 50 + ev.length;
    // Every transcribed version token appears in the entry version
    // (label may omit a benign suffix like "Rye Recipe"): near-exact,
    // must outrank a same-brand All-Varieties wildcard row. A missing
    // SIGNIFICANT token ("Coca Cola Diet" vs "Diet Cherry Frost") is a
    // different/unknown version: picker, never green.
    if (qv.length && qv.every(t => ev.includes(t)))
      return sigMissing.length ? Math.min(score + 45 + qv.length, 124)
        : score + 45 + qv.length;
    if (hit === 0) {
      // Brand + only benign descriptor tokens ("Heineken Beer"): the
      // brand is listed, the version is unconfirmed — picker candidate,
      // never a fall-through to general guidance for a listed brand.
      return qv.every(t => extraBenign(t)) ? Math.min(score + 4, 104) : -1;
    }
    return Math.min(score + Math.round(30 * hit / ev.length), 124); // partial version
  }

  /* Strict YYYY-MM-DD real-calendar-date check (datetime audit
     Dec 19): a bare string compare greens forever on a malformed
     accurateUntil ("31-12-2026") and skips expiry entirely when
     today is missing/malformed. Fail closed: an expiry we cannot
     evaluate is Check, never green. Valid dates compare correctly
     as strings; green ON the accurate-until date, Check after. */
  function validDateStr(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return false;
    const y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1) return false;
    const dim = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28,
      31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
    return d <= dim;
  }
  function listExpired(entry, q) {
    if (!entry.accurateUntil) return false;
    if (!validDateStr(entry.accurateUntil) || !validDateStr(q && q.today)) return true;
    return q.today > entry.accurateUntil;
  }
  /* Relative age for freshness wording only — never a verdict input
     (the undated-list demotion question is Sholom's, unchanged).
     Whole days from a YYYY-MM-DD date to today; null when either
     date is unreadable or the source date is in the future (clock
     skew must not print a negative age). */
  function ageDays(dateStr, todayStr) {
    if (!validDateStr(dateStr) || !validDateStr(todayStr)) return null;
    const ms = Date.parse(todayStr + 'T00:00:00Z')
      - Date.parse(dateStr + 'T00:00:00Z');
    const d = Math.round(ms / 86400000);
    return d >= 0 ? d : null;
  }
  function ageLabel(dateStr, todayStr) {
    const d = ageDays(dateStr, todayStr);
    if (d === null) return '';
    return d === 0 ? 'today' : d === 1 ? '1 day ago' : d + ' days ago';
  }

  function verdictFor(entry, q) {
    q = (q && typeof q === 'object' && !Array.isArray(q)) ? q : {};
    /* Corrupt entry/fields (verdict-invariant audit Dec 19): a null
       entry or non-string recommendation/note/hashgacha previously
       crashed (stale verdict could stand) instead of Checking. */
    if (!entry || typeof entry !== 'object' || Array.isArray(entry))
      return { entry: null, listedBy: '', certifiedBy: null, dairy: false, note: '',
        kind: 'check', headline: 'Check needed',
        detail: 'The list data could not be read — check your connection and try again, or ask a rabbi.' };
    const str = v => typeof v === 'string' ? v : '';
    entry = { ...entry, sourceOrg: str(entry.sourceOrg), hashgacha: str(entry.hashgacha) || undefined,
      note: str(entry.note) || undefined, scope: str(entry.scope) || undefined,
      recommendation: str(entry.recommendation), list: str(entry.list) };
    const effDairy = !!entry.dairy || dairyDesignation(entry, q);
    const base = { entry, listedBy: entry.sourceOrg, certifiedBy: entry.hashgacha || null,
      dairy: effDairy, note: entry.note || '' };
    if (listExpired(entry, q))
      return { ...base, kind: 'check', headline: 'Check needed',
        detail: validDateStr(entry.accurateUntil)
          ? `This ${entry.sourceOrg} list was accurate until ${entry.accurateUntil}` +
            (ageLabel(entry.accurateUntil, q.today) &&
             ageLabel(entry.accurateUntil, q.today) !== 'today'
              ? ` (expired ${ageLabel(entry.accurateUntil, q.today)})` : '') +
            ' — verify current status.'
          : `This ${entry.sourceOrg} list's accurate-until date could not be read — verify current status.` };
    if (q.passover && entry.list !== 'alcohol-pesach')
      return { ...base, kind: 'check', headline: 'Check needed',
        detail: entry.list === 'slurpee'
          ? 'Passover mode: not confirmed for Pesach — the year-round Slurpee list does not confirm Pesach status. Look for כשר לפסח on the flavor box or ask a rabbi.'
          : 'Passover mode: year-round alcohol list does not apply; check the Pesach list.' };
    /* Conditional row (STAR-K exception / not-acceptable-when-labeled /
       unless / requires-certification / label-must-state / purchase
       place ...): the condition cannot be proved from a label
       transcription, so never flat-green and never flat-red. */
    if (entry.conditional)
      return { ...base, kind: 'check', headline: 'Check needed',
        detail: `${entry.sourceOrg} lists this with a condition${entry.note ? ': ' + entry.note : ''}. Check that condition on the actual bottle/package, or ask a rabbi.` };
    const rec = entry.recommendation || '';
    /* Conditional not-recommended (cRc bourbon rows: "Not Recommended
       unless purchased before Pesach YYYY", sometimes + "NOTE: Some
       products are certified when bearing the X logo"): a photo cannot
       prove purchase date, and a bearing-logo exception may apply, so
       never flat-red and never green — Check with the exact condition. */
    if (/^not recommended/i.test(rec) && (/unless/i.test(rec) || /certified when bearing/i.test(entry.note || '')))
      return { ...base, kind: 'check', headline: 'Check needed',
        detail: `${entry.sourceOrg}: ${rec}${entry.note ? ' — ' + entry.note : ''}. A photo cannot show when it was purchased; check the purchase date${/certified when bearing/i.test(entry.note || '') ? ' and whether it bears that logo' : ''}, or ask a rabbi.` };
    if (/^not recommended/i.test(rec))
      return { ...base, kind: 'not-recommended', headline: 'Not recommended',
        detail: `Not recommended on the ${entry.sourceOrg} list${entry.note ? ' — ' + entry.note : ''}.` };
    if (/^recommended$/i.test(rec.trim())) { // list approval (not certification by the listing org)
      // STAR-K-style rows can still require a symbol on the container
      // (e.g. OU-D Symbol Required, HKA logo must be printed): never
      // green until that symbol is seen.
      if (!symbolGateOk(entry, q))
        return { ...base, kind: 'check', headline: 'Check needed',
          detail: `Recommended on the ${entry.sourceOrg} list only when bearing ${entry.hashgacha ? 'the ' + entry.hashgacha + ' symbol' : 'its required symbol'} — check the flavor box/container${entry.note ? ' (' + entry.note + ')' : ''}.` };
      return { ...base, kind: 'recommended', headline: effDairy ? 'Recommended — dairy' : 'Recommended',
        detail: `Recommended on the ${entry.sourceOrg} list${entry.scope ? ' (' + entry.scope + ' scope)' : ''}${entry.hashgacha ? '; hashgacha listed: ' + entry.hashgacha : ''}${effDairy ? '; dairy (chalav stam)' : ''}${/canada/i.test(entry.scope || '') && !/usa|us\b/i.test(entry.scope || '') ? '. Canada-scope approval — it does not by itself approve a US version' : ''}${entry.note ? ' — ' + entry.note : ''}. Verify the flavor box hechsher where possible.` };
    }
    if (/^acceptable \(not certified\)$/i.test(rec.trim())) {
      if (!symbolGateOk(entry, q))
        return { ...base, kind: 'check', headline: 'Check needed',
          detail: `Acceptable per ${entry.sourceOrg} only when bearing ${entry.hashgacha ? 'the ' + entry.hashgacha + ' symbol' : 'a kosher symbol'} — check the bottle/package${entry.note ? ' (' + entry.note + ')' : ''}.` };
      return { ...base, kind: 'acceptable',
        headline: effDairy ? 'Acceptable (not certified) — dairy' : 'Acceptable (not certified)',
        /* "no symbol needed" only when the row truly requires none:
           a symbol-required acceptable row that passed the gate was
           approved BECAUSE the symbol was seen. */
        detail: `Acceptable without certification per ${entry.sourceOrg}${entry.symbolRequired ? '; symbol seen as required' : '; no symbol needed'}${effDairy ? '; dairy (non-cholov Yisroel)' : ''}.` +
          (entry.note && !/^STAR-K: Approved\.?$/i.test(entry.note.trim())
            ? ` Note: ${entry.note.replace(/^note:\s*/i, '')}` : '') };
    }
    if (/^certified$/i.test(rec.trim())) {
      /* Extra condition beyond "when bearing the X logo" (which the
         symbolRequired gate below already enforces) -> Check even if
         the symbol was seen. */
      const extraNote = (entry.note || '')
        .replace(/certified when bearing the [^.]*?logo\.?/i, '')
        // Symbol-condition phrases are enforced by the gate below,
        // not an extra condition (STAR-K note wording).
        .replace(/(only )?when bearing [^;.]+[;.]?/gi, '')
        .replace(/certified by [^;.]+; symbol required[;.]?/gi, '')
        .replace(/STAR-K: Approved;?/g, '').trim();
      /* Condition phrasings beyond must/only/unless/requires
         (data-integrity audit Dec 18-19): "When produced in
         Belgium" Certified rows greened without confirming origin. */
      if (extraNote && /must|only|unless|requires|when (produced|made|bottled)|produced in|except|excluding/i.test(extraNote))
        return { ...base, kind: 'check', headline: 'Check needed',
          detail: `Certified by ${entry.hashgacha || 'listed agency'} with a condition: ${entry.note}` };
      if (!symbolGateOk(entry, q))
        return { ...base, kind: 'check', headline: 'Check needed',
          detail: entry.hashgacha === 'K'
            ? `Listed by ${entry.sourceOrg} as certified when bearing a "K" logo, but the list does not name which agency that K is — a plain K is generic and does not identify a certifier. Verify the exact symbol/agency on this bottle/package, or ask a rabbi.`
            : entry.hashgacha
            ? `Certified by ${entry.hashgacha} only when bearing its symbol — look for the ${entry.hashgacha} symbol on this bottle/package.`
            : `Listed by ${entry.sourceOrg} only when bearing a kosher symbol (agency not named) — check the bottle/package for a reliable hechsher.` };
      return { ...base, kind: 'recommended',
        headline: effDairy ? 'Recommended — dairy' : 'Recommended',
        detail: `Certified by ${entry.hashgacha || entry.sourceOrg}, listed by ${entry.sourceOrg}${effDairy ? '; dairy' : ''}.` +
          /* Exclusion/scope notes (e.g. "Noir is not certified") must
             ride along on the green, not vanish. */
          (extraNote && !/when bearing/i.test(extraNote) ? ` Note: ${entry.note.replace(/^note:\s*/i, '')}` : '') };
    }
    return { ...base, kind: 'check', headline: 'Check needed',
      detail: `${entry.sourceOrg} lists this as "${rec || 'Other'}"${entry.note ? ' — ' + entry.note : ''}.` };
  }

  /* Unified alcohol/general requirement engine (queue 1, Dec 18-19).
     ONE deterministic logic for the Alcohol section, the main package
     scan, and the barcode flow: callers pass whatever text they have
     ({brand,version,flavor,type} or {text}); vision only transcribes.
     requirement: 'generally-not-required' | 'required' | 'depends'.
     In the Alcohol section this is shown ONLY when the exact
     brand/version is not on a list — a list verdict always overrides
     it — and it never greens an unknown bottle (kind stays 'check').
     Sources: cRc liquor guidance + STAR-K Beer/Liquor listing, checked
     Dec 18, 2026. Beer is the split case: STAR-K now requires
     certification for all beer, so beer never gets a flat
     no-hechsher-needed line. Other spirits (gin/tequila/rum/sake...)
     are NOT given a general rule here — exact-list Check only, since
     no sourced general rule for them is on record in this app.
     Passover: no general rule at all. */
  function alcoholRequirement(q) {
    q = q || {};
    const text = norm(q.text || [q.brand, q.version, q.flavor, q.type].filter(Boolean).join(' '));
    if (!text) return null;
    // Foods / non-drinks that merely mention alcohol are not drinks:
    // their requirement comes from the food rules, not this engine.
    if (/\b(root beer|vodka sauce|alla vodka|a la vodka|vodka pasta|wine vinegar|beer batter|beer bread|whisky cake|whiskey cake|wine gums?|cooking spray)\b/.test(text))
      return null;
    /* Flavor lexicon (expanded drink-fuzz Dec 19: peanut-butter
       bourbon, cotton-candy/pickle/cake vodka etc. previously read as
       "plain"). Any flavor word demotes to required/Check — the safe
       direction; plain category words are deliberately absent. */
    const FLAVOR_WORDS = ['flavored', 'flavoured', 'flavor', 'flavour',
      'flavoring', 'flavouring', 'infused', 'infusion', 'botanical', 'essence',
      'spiced', 'citrus', 'citron', 'vanilla', 'raspberry', 'strawberry',
      'blueberry', 'blackberry', 'berry', 'berri', 'cherry', 'peach', 'mango',
      'pineapple', 'coconut', 'coffee', 'chocolate', 'honey', 'apple', 'pear',
      'lemon', 'lime', 'orange', 'grapefruit', 'watermelon', 'cucumber',
      'pepper', 'ginger', 'cinnamon', 'caramel', 'maple', 'cream', 'creme',
      'melon', 'passionfruit', 'lychee', 'pomegranate', 'fig', 'plum',
      'apricot', 'banana', 'hazelnut', 'almond', 'mint', 'basil', 'rosemary',
      'lavender', 'rose', 'elderflower', 'hibiscus', 'sweetened', 'peanut',
      'butter', 'cake', 'marshmallow', 'candy', 'pickle', 'bacon', 'sriracha',
      'wasabi', 'truffle', 'whipped', 'bubblegum', 'licorice', 'liquorice',
      'donut', 'doughnut', 'frosting', 'yuzu', 'dragonfruit', 'kiwi', 'guava',
      'papaya', 'tangerine', 'blackcurrant', 'currant', 'butterscotch',
      'salted', 'toffee', 'fudge', 'brownie', 'cookie', 'cupcake',
      'cheesecake', 'tiramisu', 'cola', 'rootbeer', 'jalapeno', 'acai', 'tea'];
    const flavorSet = new Set(FLAVOR_WORDS);
    const textToks = text.split(' ');
    /* One-letter typo of a flavor word ("Vanila Vodka", "Flavord
       Vodka") is still a flavored drink, not plain (drink-fuzz
       Dec 19). Edit distance 1 against flavor words of length >= 5;
       demotion only, never a green. */
    const nearFlavor = t => t.length >= 5 && FLAVOR_WORDS.some(w => {
      if (w.length < 5 || Math.abs(w.length - t.length) > 1) return false;
      let i = 0, j = 0, edits = 0;
      while (i < t.length && j < w.length) {
        if (t[i] === w[j]) { i++; j++; }
        else if (++edits > 1) return false;
        else if (t.length > w.length) i++;
        else if (w.length > t.length) j++;
        else { i++; j++; }
      }
      return edits + (t.length - i) + (w.length - j) <= 1;
    });
    const flavored = textToks.some(t => flavorSet.has(t) || nearFlavor(t))
      || /natural flavors?/.test(text);
    const wineCask = /\b(sherry|port|madeira|oloroso|sauterne|sauternes|shiraz|cognac|brandy|mezcal|wine cask|wine barrel|dual cask|double matured|double aged|double oaked|rum cask|rum barrel|tequila cask|tequila barrel|brandy cask|brandy barrel|beer barrel|cider cask|cider barrel|stout barrel|ipa barrel|cask finish|barrel finish|cask finished|barrel finished|finished|toasted barrel|liqueur|doublewood|double wood|triplewood|triple wood|kurant|mandrin|razberi|vanil|poire|peppar|ruby red|bison grass|portwood|port wood|pedro ximenez|ximenez|px|marsala|amarone|rioja|pinot|bordeaux|burgundy|barolo|tokaji|tokay|chardonnay|cabernet|merlot|syrah|zinfandel|malbec|moscatel|muscat|muscatel|amontillado|manzanilla|palo cortado|vermouth|wine casks|wine barrels|wine finish|rum casks|rum barrels|tequila casks|tequila barrels|cider casks|cider barrels|beer barrels|stout barrels|ipa barrels)\b/.test(text);
    let r = null;
    if (/\b(grape juice|grape drink)\b/.test(text))
      r = { category: 'grape-juice', requirement: 'required',
        headline: 'Check needed — grape juice requires certification',
        detail: 'Grape juice requires reliable kosher certification; there is no general no-hechsher rule for grape products.' };
    else if (/\b(beer|ale|lager|stout|porter|pilsner|pils|ipa|hefeweizen|saison|gose|kolsch|helles|dunkel|bock|marzen|radler|shandy|wheat beer|sour beer|hard seltzer|hard cider)\b/.test(text) || q.type === 'beer')
      r = { category: 'beer', requirement: 'depends',
        headline: 'Check needed — beer is list/certification-dependent',
        detail: 'Do not assume unflavored beer needs no hechsher: STAR-K now requires certification for all beer, even unflavored, and cRc answers beer by exact brand/version (craft, flavored, lactose/milk and additive beers especially need checking). Check the exact brand/version on the Alcohol lists, look for a reliable symbol, or ask a rabbi.' };
    else if (/\bvodka\b/.test(text)) {
      if (flavored || wineCask || /\b(grape|grapes|wine|milk|lactose|whey|dairy)\b/.test(text))
        r = { category: 'vodka-flavored', requirement: 'required',
          headline: 'Check needed — flavored/grape/dairy vodka needs a hechsher',
          detail: 'Flavored vodka, and vodka made from grapes/wine or with milk, lactose or whey, requires reliable certification (or exact list approval). Plain unflavored grain/potato vodka is the category that generally needs none.' };
      else
        r = { category: 'vodka-plain', requirement: 'generally-not-required',
          headline: 'Generally no hechsher needed — plain unflavored vodka',
          detail: 'Plain unflavored vodka is generally acceptable without certification per cRc/STAR-K — provided the label does not say it is made from grapes/wine or with milk, lactose or whey, and it is not flavored. If any of that applies, it needs a reliable hechsher.' };
    }
    else if (/\b(whisky|whiskey|bourbon|scotch|rye)\b/.test(text)) {
      if (/\bcanadian\b/.test(text))
        r = { category: 'whisky-canadian', requirement: 'required',
          headline: 'Check needed — Canadian whisky needs approval',
          detail: 'Canadian whisky is not covered by the general unflavored-whisky rule (it may contain wine/flavoring) — it needs exact list approval or a reliable hechsher.' };
      else if (flavored || wineCask)
        r = { category: 'whisky-flavored-cask', requirement: 'required',
          headline: 'Check needed — flavored/wine-cask whisky needs a hechsher',
          detail: 'Flavored whisky and whisky aged/finished in sherry, port or other wine (or rum) casks is not covered by the general rule — it needs exact list approval or a reliable hechsher.' };
      else if (/\b(bourbon|rye|american|tennessee|irish|scotch)\b/.test(text))
        r = { category: 'whisky-plain', requirement: 'generally-not-required',
          headline: 'Generally no hechsher needed — plain unflavored whisky',
          detail: 'Plain unflavored bourbon, rye, American/Tennessee, Irish and Scotch whisky are generally acceptable without certification per cRc/STAR-K — provided it is not flavored and not aged/finished in sherry, port or other wine casks (Canadian whisky is different and needs approval).' };
      else
        // Generic "whisky" with no qualifying origin/style read: the
        // general rule names specific styles, so origin-unconfirmed
        // whisky is Check, never a flat no-hechsher line.
        r = { category: 'whisky-origin-unknown', requirement: 'depends',
          headline: 'Check needed — whisky origin/style not confirmed',
          detail: 'The general no-hechsher rule covers plain unflavored bourbon, rye, American/Tennessee, Irish and Scotch whisky. This label/text does not confirm one of those styles (Canadian, flavored and wine-cask whisky are excluded) — check the exact bottle on the Alcohol lists or ask a rabbi.' };
    }
    else if (/\b(wine|brandy|cognac|armagnac|grappa|pisco|liqueur|cordial|vermouth|champagne|prosecco|cava|sangria|mead|amaro|aperitif|schnapps|ouzo|arak|pastis|port|sherry|madeira|marsala|cabernet|chardonnay|merlot|pinot|riesling|sauvignon|zinfandel|malbec|syrah|shiraz|moscato|gewurztraminer|tempranillo|sangiovese|nebbiolo|barbera|viognier|chenin|semillon|albarino|gruner)\b/.test(text) || q.type === 'wine')
      r = { category: 'wine-liqueur', requirement: 'required',
        headline: 'Check needed — this category requires certification',
        detail: 'Wine (including fortified/sparkling wine), brandy/cognac, liqueurs and vermouth require reliable kosher certification; there is no general no-hechsher rule for them. Check the exact bottle on the Alcohol lists — a listed approval still governs.' };
    else if (/\b(gin|tequila|mezcal|rum|sake|soju|baijiu|aquavit|akvavit|cachaca|pisco|raki|tsipouro|slivovitz|palinka|moonshine|everclear|grain alcohol|neutral spirits?|distilled spirits?)\b/.test(text) || q.type === 'spirits')
      r = { category: 'other-spirits', requirement: 'depends',
        headline: 'Check needed — check the exact bottle on the lists',
        detail: 'No general no-hechsher rule is applied to this spirit category here. Check the exact brand/version on the cRc/STAR-K Alcohol lists, look for a reliable symbol, or ask a rabbi — flavored versions especially need certification.' };
    if (!r) return null;
    if (q.passover)
      return { category: r.category, requirement: 'depends',
        headline: 'Check needed — no general Pesach rule',
        detail: 'Passover mode: the year-round alcohol guidance does not apply and there is no general Pesach rule for alcohol. Check the Pesach alcohol list / look for explicit Kosher for Passover certification, or ask a rabbi.' };
    return r;
  }
  function generalGuidance(q) {
    const r = alcoholRequirement(q);
    if (!r) return null;
    const notFound = q && q.text ? '' : 'Not found on the lists checked. ';
    const gAge = ageLabel('2026-12-18', q && q.today);
    return { headline: r.headline, detail: notFound + r.detail +
      ' (General alcohol guidance checked Dec 18, 2026' +
      (gAge && gAge !== 'today' ? ', ' + gAge : '') +
      '; an exact list verdict overrides it.)',
      requirement: r.requirement, category: r.category };
  }

  /* Brand-level row: list gives no version, or repeats the brand as the
     version (STAR-K "Stella Artois" / "Stella Artois"). That is the
     list answering for the regular product, not an unconfirmed variety. */
  function isBrandLevel(entry) {
    const eb = sig(String(entry.brand || '').replace(/\([^)]*\)/g, ' '));
    return !deSlogan(sig(entry.version || entry.flavor || ''))
      .filter(t => !eb.includes(t)).length;
  }

  /* Picker for mixed verdict kinds. An expired list is stale, not
     disagreeing: say so factually (picker kept — the stale side's
     current status is unknown, so neither side auto-wins). */
  function disagreePicker(verdicts, q) {
    /* Same list, same exact brand+version, green AND red rows
       (cRc Speyburn 10 Year Old: Certified-KF and Not Recommended):
       a picker tap cannot resolve which row of the SAME list
       applies — tapping the green chip greened it. Cross-org
       disagreement stays a picker (the user chooses the authority
       they rely on); a same-list contradiction is Check. */
    const exactKey = v => norm((v.entry && v.entry.brand) || '') + '|'
      + norm((v.entry && (v.entry.version || v.entry.flavor)) || '');
    const byKey = {};
    verdicts.forEach(v => {
      if (!v.entry) return;
      const k = (v.listedBy || '') + '|' + (v.entry.list || '') + '|' + exactKey(v);
      (byKey[k] = byKey[k] || []).push(v);
    });
    const clash = Object.values(byKey).find(vs =>
      vs.some(v => v.kind === 'recommended' || v.kind === 'acceptable')
      && vs.some(v => v.kind === 'not-recommended'));
    if (clash)
      return { kind: 'check', matches: verdicts,
        headline: 'Check needed — conflicting rows on the '
          + (clash[0].listedBy || 'same') + ' list',
        detail: 'The ' + (clash[0].listedBy || 'same')
          + ' list itself has conflicting rows for this exact '
          + 'brand/version (' + clash.map(v => v.headline).join(' vs ')
          + '), so neither row can be relied on from the list alone. '
          + 'Check the symbol on the actual bottle/package and ask a rabbi.' };
    var stale = verdicts.filter(v => v.entry && listExpired(v.entry, q));
    var detail = verdicts.map(v => `${v.listedBy}: ${v.headline}`).join(' · ');
    if (stale.length && stale.length < verdicts.length) {
      /* Dedupe org/date (two stale rows from one list read as one
         list), and distinguish a truly undated source (STAR-K)
         from a dated-but-no-expiry one (COR, updated May 2026):
         calling COR "undated" misstates its freshness. */
      const uniq = a => [...new Set(a.filter(Boolean))];
      const others = verdicts.filter(v => v.entry && !v.entry.accurateUntil);
      return { kind: 'picker', matches: verdicts,
        headline: 'One list is out of date — check which applies',
        detail: detail + '. The ' + uniq(stale.map(v => v.listedBy)).join(', ') +
          ' list was accurate until ' +
          uniq(stale.map(v => v.entry.accurateUntil)).join(', ') +
          ', so its current status is unknown. The other list(s) above have not expired in the app' +
          (others.some(v => !v.entry.listUpdated)
            ? ' — but at least one is undated on its source (extraction date shown on its source line), so recheck it before relying'
            : others.length
              ? ' — but at least one shows no accurate-until date on its source (update/extraction date shown on its source line), so recheck it before relying' : '') +
          '. Tap the list you rely on, or ask a rabbi.' };
    }
    return { kind: 'picker', headline: 'Lists disagree — check which applies',
      matches: verdicts, detail: detail };
  }

  /* v227 drink headline ordering (wsB fix 4): a Check verdict must
     never lead with "Generally no hechsher needed" — that reads as
     the answer (Maker's Mark artifact: kind was check, headline
     greened). Lead with the condition to verify; the general rule
     follows as a subordinate clause. Kind unchanged. */
  function checkHeadline(headline) {
    const h = String(headline || '');
    if (!/^(generally|usually) no hechsher needed\b/i.test(h)) return h;
    return 'Check needed — verify the plain, unflavored version first '
      + '(no flavor, grape/dairy, or wine-cask finish); '
      + h.charAt(0).toLowerCase() + h.slice(1) + ' only if that holds';
  }
  /* q: {brand, version|flavor, type, symbolSeen, passover, today,
         genericSign (Slurpee handwritten/renamed flavor sign)} */
  function matchList(entries, q) {
    /* Malformed entries (data-loading audit Dec 19): a corrupt list
       must fail closed as Check — never crash scoreEntry, and never
       fall through to general "no hechsher needed" guidance as if
       the lists had been checked and the bottle were unlisted.
       (An empty array keeps its pure-matcher meaning of "not found";
       the loader rejects empty files so they never reach here.) */
    q = (q && typeof q === 'object' && !Array.isArray(q)) ? q : {};
    if (!Array.isArray(entries) || entries.some(e => !e ||
        typeof e !== 'object' || Array.isArray(e) ||
        typeof e.brand !== 'string' ||
        (e.version !== undefined && typeof e.version !== 'string') ||
        (e.flavor !== undefined && typeof e.flavor !== 'string')))
      return { kind: 'check', headline: 'Check needed', matches: [],
        detail: 'The list data could not be read — check your connection and try again, or ask a rabbi.' };
    if (q.genericSign)
      return { kind: 'check', headline: 'Check needed', matches: [],
        detail: 'Handwritten or renamed flavor sign — the actual syrup box flavor may differ. Ask to see the flavor box and its hechsher.' };
    const scored = (entries || []).map(e => ({ e, s: scoreEntry(e, q) }))
      .filter(x => x.s >= 100).sort((a, b) => b.s - a.s);
    if (!scored.length) {
      /* Flavor-only Slurpee sign (brand not printed on the sign, queue 8):
         exact-flavor rows across brands go to a picker naming each brand —
         never a direct green, since the same flavor name under a different
         syrup brand can carry a different status/dairy flag. */
      const flavor = norm(q.version || q.flavor || '');
      if (flavor) {
        const exact = (entries || []).filter(e => e.list === 'slurpee'
          && norm(e.version || e.flavor || '') === flavor);
        if (exact.length)
          return { kind: 'picker', headline: 'Which brand is on the flavor box?',
            matches: exact.slice(0, 8).map(e => verdictFor(e, q)),
            detail: 'The flavor name matches these listed brands — tap the brand printed on the flavor box. If none matches, check the box hechsher or ask a rabbi.' };
      }
      /* A symbol was seen but the exact bottle is unlisted (queue 8:
         OU-P wine): acknowledge it instead of reciting category guidance
         as if no symbol existed. Still Check — a misread symbol must
         not green an unlisted bottle from this section. */
      const symNote = q.symbolSeen
        ? `A ${q.symbolSeen} symbol was seen on the label, but this exact brand/version is not on the lists checked — verify that symbol really is ${q.symbolSeen} and from a reliable agency, or ask a rabbi. `
        : '';
      const g = generalGuidance(q);
      if (g) return { kind: 'check', headline: checkHeadline(g.headline), matches: [], detail: symNote + g.detail };
      return { kind: 'check', headline: 'Check needed', matches: [],
        detail: symNote + 'Not found on the lists checked — that does not mean it is not kosher. Check the label for a reliable hechsher or ask a rabbi.' };
    }
    const top = scored[0].s;
    const best = scored.filter(x => x.s >= top - 2).map(x => x.e); // exact-version row must not be diluted by near-exact siblings
    const verdicts = best.map(e => verdictFor(e, q));
    const kinds = [...new Set(verdicts.map(v => v.kind))];
    /* Hidden exact conflict (drink-fuzz Dec 19): another org's row for
       the SAME brand+version can score >2 below the top row (brand
       spelling token count, scope penalty) and fall out of the best
       window, hiding a kind/dairy disagreement (or an expired list's
       stale verdict) behind a flat green/red. Same-version rows are
       never hidden: disagreement goes to the picker. Scoped rows
       (brand parenthetical the query does not confirm) are a different
       scoped claim, not a conflict with the unscoped row. */
    const evOf = e => deSlogan(sig(e.version || e.flavor || ''))
      .filter(t => !sig(String(e.brand || '').replace(/\([^)]*\)/g, ' ')).includes(t));
    const ebOf = e => sig(String(e.brand || '').replace(/\([^)]*\)/g, ' ')).slice().sort().join(' ');
    const qvSig = deSlogan(sig(q.version || q.flavor || ''));
    const hiddenConflicts = () => {
      if (kinds.length !== 1) return [];
      return scored.filter(x => !best.includes(x.e)
        && ebOf(x.e) === ebOf(best[0])
        && evOf(x.e).length && evOf(x.e).every(t => qvSig.includes(t))
        && qvSig.filter(t => !TYPE_TOKENS.has(t) && !isSizeToken(t))
             .every(t => evOf(x.e).includes(t) || ebOf(x.e).split(' ').includes(t))
        && !sig((String(x.e.brand || '').match(/\(([^)]*)\)/) || [])[1] || '')
             .some(t => !qvSig.includes(t) && !sig(q.brand).includes(t)))
        .map(x => verdictFor(x.e, q))
        .filter(v => v.kind !== kinds[0] || !!v.dairy !== !!verdicts[0].dairy);
    };
    /* Same verdict kind but lists differ on dairy: never present the
       first list's dairy flag as settled — picker naming each org. */
    if (kinds.length === 1 && verdicts.length > 1
        && new Set(verdicts.map(v => !!v.dairy)).size > 1
        && (top >= 140 || (top >= 105 && best.every(isBrandLevel))))
      return { kind: 'picker', headline: 'Lists differ on dairy — check which applies',
        matches: verdicts,
        detail: verdicts.map(v => `${v.listedBy}: ${v.headline}`).join(' · ') };
    // Single match whose list entry has no version (brand-level row,
    // e.g. Lemon "Other"): answer it, not a one-item picker — only at
    // brand-level score; a demoted row (extra flavor token typed)
    // falls through to the picker (drink-fuzz Dec 19).
    if (top >= 105 && best.length === 1 && !(best[0].version || best[0].flavor)) {
      const hc = hiddenConflicts();
      if (hc.length) return disagreePicker([...verdicts, ...hc].slice(0, 8), q);
      return { ...verdicts[0], matches: verdicts };
    }
    // Brand-level rows only (slogan-only version read, or brand typed
    // alone): the lists are answering for the regular product. Answer
    // when orgs agree, picker naming each org when they disagree —
    // never dilute with a different variety row (e.g. cRc Stella 0.0).
    if (top >= 105 && best.every(isBrandLevel)) {
      if (kinds.length === 1) {
        const hc = hiddenConflicts();
        if (hc.length) return disagreePicker([...verdicts, ...hc].slice(0, 8), q);
        return { ...verdicts[0], matches: verdicts };
      }
      return disagreePicker(verdicts, q);
    }
    /* A wildcard All-Varieties row must not flat-answer over specific
       close matches (drink-fuzz Dec 19): "Buffalo Trace Kosher
       Bourbon" + cRc symbol demoted the two certified recipe rows to
       picker territory, and the wildcard unless-row's flat Check hid
       them entirely. Specific candidates >= 120 go to the picker. */
    const wildcardOverSpecific = best.every(e =>
        WILDCARD.test(norm(e.version || e.flavor || '')))
      && scored.some(x => x.s >= 120
        && !WILDCARD.test(norm(x.e.version || x.e.flavor || '')));
    // Exact single verdict (or several orgs agreeing): answer it, naming each org.
    if (top >= 140 && kinds.length === 1 && !wildcardOverSpecific) {
      const hc = hiddenConflicts();
      if (hc.length) return disagreePicker([...verdicts, ...hc].slice(0, 8), q);
      return { ...verdicts[0], matches: verdicts };
    }
    if (top >= 140 && kinds.length > 1) return disagreePicker(verdicts, q);
    /* v157 exact brand+version: when the transcribed version is only
       type/plain/scope words (plain vodka, Kentucky straight bourbon,
       Canadian whisky, London dry gin, Belgium beer) and no exact
       plain/brand-level row answered above, the close matches are
       other varieties — answer the category guidance (Check / generally
       no hechsher) instead of burying it under a variant picker.
       A symbolSeen still gates: guidance never greens a symbol row. */
    if (!q.symbolSeen && !q.passover) {
      const qvToks = sig(q.version || q.flavor || '')
        .filter(t => !sig(q.brand).includes(t));
      const plainOnly = qvToks.every(t => TYPE_TOKENS.has(t)
        || PLAIN_TOKENS.has(t) || SCOPE_TOKENS.has(t) || isSizeToken(t)
        || ['kentucky','straight','canadian','london','dry','blended',
            'fine','deluxe','original'].includes(t));
      const g157 = plainOnly ? generalGuidance(q) : null;
      if (g157 && top < 140)
        return { kind: 'check', headline: checkHeadline(g157.headline), matches: [],
          detail: g157.detail
            + ' No exact brand/version row on the lists checked answered this bottle; close list rows are other varieties and were not used.' };
    }
    // Brand matched, version unsure: picker of close matches (product
    // names are fine here — this is a product, not a symbol). Plain/
    // original/brand-level rows first: a brand-only photo of the plain
    // product must not bury "Original" under flavored variants past the
    // 8-item cap (queue 8 plain-vodka photo).
    /* Picker candidates: every scored row of the brand, not only the
       top window — a demoted close match (extra/missing significant
       token) must not hide the plain/brand-level row the user may
       actually have, and vice versa (drink-fuzz Dec 19). */
    const pickerVerdicts = scored.map(x => ({ v: verdictFor(x.e, q), s: x.s }));
    const plainFirst = pickerVerdicts.slice().sort((a, b) => {
      const rank = v => isBrandLevel(v.entry) ? 0
        : /\b(original|plain|regular|classic)\b/i.test(v.entry.version || '') ? 1 : 2;
      // Close specific matches first; within a band, plain/brand-level
      // rows first so a brand-only photo does not bury Original.
      return ((b.s >= 120) - (a.s >= 120)) || (rank(a.v) - rank(b.v)) || (b.s - a.s);
    }).map(x => x.v);
    return { kind: 'picker', headline: 'Which one matches yours?', matches: plainFirst.slice(0, 8),
      detail: 'Close matches on the lists checked — tap the exact brand/version. If none matches yours (for example the plain/original), do not pick a flavored variant — type the brand and type above, or ask a rabbi.' };
  }
  const api = { matchList, verdictFor, scoreEntry, symbolMatches, symbolGateOk, genericSymbolOk, generalGuidance, alcoholRequirement, isBrandLevel, norm, validDateStr, listExpired, ageDays, ageLabel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.KosherAlcoholSlurpee = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* ---------- client wiring (wiring-combined, Dec 18) ----------
   Compact data is lazy-fetched only when a section is first used.
   Alcohol merges cRc + STAR-K liquor lists (v115) so the verdict can
   name which org/list approves it, with scope/expiry shown, and
   disagreements go to a picker.
   Slurpee search UI removed Dec 20 (link to the cRc list instead,
   until the basics are solid): the Slurpee matcher + data files stay
   in the build internally for a future return, but no user-facing
   control wires them up — only the alcohol section is wired below.
   Photo flow: scan.mjs mode 'read-drink-label' transcribes only;
   every verdict below comes from KosherAlcoholSlurpee.matchList. */
(function (global) {
  'use strict';
  var REC = { C: 'Certified', A: 'Acceptable (not certified)', N: 'Not Recommended',
              O: 'Other', R: 'Recommended', '': '' };
  /* Compact-payload validation (data-loading audit Dec 19): wrong-shape
     JSON previously expanded to an EMPTY entry list, so matchList
     answered "Not found on the lists checked" + general no-hechsher
     guidance from a list that never loaded — and a missing org list
     could hide its Not Recommended row behind another org's green.
     Any defect throws; loadEntries' catch turns it into the honest
     "list could not be loaded" Check and clears the cache for retry.
     `expect` pins file identity (list + sourceOrg) so a stale/mixed
     SW copy of the wrong file cannot green the wrong section.
     meta count must match rows (truncated/mixed-version guard). */
  function expandCompact(c, expect) {
    var bad = function (why) { throw new Error('data list shape: ' + why); };
    if (!c || typeof c !== 'object' || Array.isArray(c)) bad('payload');
    if (typeof c.list !== 'string' || !c.list ||
        typeof c.sourceOrg !== 'string' || !c.sourceOrg) bad('identity');
    if (expect && (c.list !== expect.list || c.sourceOrg !== expect.sourceOrg))
      bad('wrong list file');
    if (!Array.isArray(c.rows) || !c.rows.length) bad('rows');
    if (c.count !== c.rows.length) bad('count'); // missing/string count = mixed-version file
    ['sourceUrl', 'accurateUntil', 'listUpdated', 'dateNote', 'extractedAt'].forEach(function (k) {
      if (c[k] !== undefined && typeof c[k] !== 'string') bad(k);
    });
    /* Freshness identity (v173 ws5): a cRc file that lost its
       accurateUntil in a refresh would otherwise green forever —
       listExpired treats missing as undated. cRc lists are dated
       lists; require a real date. An undated list (STAR-K) must
       carry extractedAt so its age can ride on every verdict, and
       a malformed accurateUntil/listUpdated fails the file closed
       instead of rendering as a date. */
    var validD = global.KosherAlcoholSlurpee.validDateStr;
    if (c.sourceOrg === 'cRc' && !validD(c.accurateUntil)) bad('cRc accurateUntil');
    if (c.accurateUntil !== undefined && !validD(c.accurateUntil)) bad('accurateUntil');
    if (c.listUpdated !== undefined && !validD(c.listUpdated)) bad('listUpdated');
    if (!c.accurateUntil && !validD(String(c.extractedAt || '').slice(0, 10)))
      bad('undated list extractedAt');
    if (c.extractedAt !== undefined &&
        !validD(String(c.extractedAt).slice(0, 10))) bad('extractedAt');
    if (c.sourceUrl !== undefined && !/^https:\/\//.test(c.sourceUrl)) bad('sourceUrl');
    c.rows.forEach(function (r) {
      if (!Array.isArray(r) || r.length < 3) bad('row');
      if (typeof r[0] !== 'string' || typeof r[1] !== 'string' ||
          (!r[0].trim() && !r[1].trim())) bad('row brand/version');
      /* Recommendation must be a string; an unknown code is NOT a
         whole-file failure — verdictFor already maps it to Check for
         that row only, which is the fail-closed direction and keeps
         a future list code from bricking the section. */
      if (typeof r[2] !== 'string') bad('row recommendation');
      [3, 5, 7].forEach(function (i) {
        if (r[i] !== undefined && r[i] !== null && typeof r[i] !== 'string') bad('row text field');
      });
      [4, 6, 8].forEach(function (i) {
        if (r[i] !== undefined && r[i] !== null &&
            r[i] !== 0 && r[i] !== 1 && typeof r[i] !== 'boolean') bad('row flag field');
      });
    });
    return c.rows.map(function (r) {
      return { brand: r[0], version: r[1], list: c.list, sourceOrg: c.sourceOrg,
        sourceUrl: c.sourceUrl, accurateUntil: c.accurateUntil,
        listUpdated: c.listUpdated, dateNote: c.dateNote, extractedAt: c.extractedAt,
        recommendation: String(r[2] || '').indexOf('U:') === 0 ? r[2].slice(2) : (REC[r[2]] || ''),
        hashgacha: r[3] || undefined, symbolRequired: !!r[4], note: r[5] || undefined,
        dairy: !!r[6], scope: r[7] || undefined, conditional: !!r[8] || undefined };
    });
  }
  global.KosherAlcoholSlurpee.expandCompact = expandCompact;
  if (typeof module !== 'undefined' && module.exports) module.exports = global.KosherAlcoholSlurpee;
  if (typeof document === 'undefined') return; // node tests: matcher + expandCompact only

  var CLIENT_VERSION = 159; // keep >= scan.mjs MIN_CLIENT_VERSION
  var esc = function (s) { return String(s == null ? '' : s)
    .replace(/[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g, '').replace(/[&<>"']/g,
    function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  /* Data-file sourceUrl lands in an href: esc() stops attribute
     breakout, not a javascript:/data: scheme (XSS audit Dec 19).
     Source lists are web pages — http(s) only. */
  var safeSourceUrl = function (u) {
    var v = String(u || '').trim();
    return /^https?:\/\/[^\s\u0000-\u001f\\"']+$/i.test(v) ? v : '';
  };
  /* Local calendar date, not UTC: an accurate-until date must flip at
     the user's midnight — UTC flipped it hours early in US evenings
     and hours late (expired list still greening) east of UTC. */
  var today = function () { var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
      '-' + String(d.getDate()).padStart(2, '0'); };
  var cache = {};   // kind -> Promise<entries>
  var lastPicker = {}; // kind -> verdicts[] awaiting a tap
  var lastShareText = {}; // kind -> share/copy text for the shown verdict
  /* ws4 v173: re-encoded (EXIF-free) label photo for Share with AI,
     photo-by-default like the package scan. Cleared by any typed
     search so a stale bottle never rides a typed question. */
  var lastPhotoFile = {}; // kind -> File|null
  function drinkAiPrompt(kind, result, queryNote, shareText) {
    var what = kind === 'slurpee' ? 'this Slurpee flavor' : 'this alcohol bottle';
    return 'Research whether ' + what + ' is kosher for me.\n\n' +
      (queryNote ? queryNote + '\n' : '') +
      'The Is It Kosher? app said: ' + (result.headline || '') +
      (result.detail ? ' — ' + result.detail : '') + '\n' +
      (shareText ? shareText + '\n' : '') +
      '\nCheck the exact brand and version/flavor (not just the brand), ' +
      'whether certification is required for this type, which agency/list ' +
      'approves it, the list date/expiry and scope (country, dairy, ' +
      'flavored/cask-finished variants), and whether a symbol must be on ' +
      'the bottle. Cite a source link for every claim. Absence from a ' +
      'list is not a rejection. End with what remains unknown and ' +
      'whether I should ask a rabbi.' +
      (global._passoverMode ? '\nPassover mode is on: year-round approval does not confirm Pesach.' : '');
  }
  function shareAiHtml(prominent) {
    /* ONE Share with AI button (Sholom Dec 21 rule) — alcohol was
       the last result surface without one. Native share sheet is
       the chooser; the label photo rides along when there is one. */
    return '<section class="research-deeper' + (prominent ? ' research-prominent' : '') + '">' +
      '<h4 class="research-title">' + (prominent ? 'Not sure? Search with AI' : 'Search with AI') + '</h4>' +
      '<button class="ask-btn research-share" type="button" data-share-ai="1">Share with AI</button>' + '</section>';
  }

  function loadEntries(kind) {
    if (!cache[kind]) {
      var files = kind === 'alcohol' ? ['alcohol', 'alcohol-stark']
        : ['slurpee', 'slurpee-stark', 'slurpee-cor'];
      /* Expected identity per file: a stale/mixed copy of another
         list (SW cache, partial deploy) must fail closed, not merge
         into this section's verdicts (data-loading audit Dec 19). */
      var expect = { 'alcohol': { list: 'alcohol', sourceOrg: 'cRc' },
        'alcohol-stark': { list: 'liquor', sourceOrg: 'STAR-K' },
        'slurpee': { list: 'slurpee', sourceOrg: 'cRc' },
        'slurpee-stark': { list: 'slurpee', sourceOrg: 'STAR-K' },
        'slurpee-cor': { list: 'slurpee', sourceOrg: 'COR (Canada)' } };
      cache[kind] = Promise.all(files.map(function (f) {
        return fetchWithTimeout('data/' + f + '.json?v=226', {}, 30000)
          .then(function (r) { if (!r.ok) throw new Error('data ' + r.status); return r.json(); })
          .then(function (c) { return expandCompact(c, expect[f]); });
      })).then(function (lists) { return [].concat.apply([], lists); })
        .catch(function (e) { delete cache[kind]; throw e; });
    }
    return cache[kind];
  }
  function verdictClass(kind) {
    return kind === 'recommended' || kind === 'acceptable' ? 'drink-ok'
      : kind === 'not-recommended' ? 'drink-not' : 'drink-check';
  }
  function sourceLine(entry) {
    if (!entry) return '';
    var bits = ['Listed by ' + (entry.sourceOrg || 'cRc') + ' (' +
      (entry.list === 'slurpee' ? 'Slurpee list' : 'liquor list') + ')'];
    if (entry.accurateUntil) {
      /* Near/after expiry the countdown is the freshness fact a
         reader needs; the verdict itself already demotes after. */
      const left = global.KosherAlcoholSlurpee.ageDays(today(), entry.accurateUntil);
      const ago = global.KosherAlcoholSlurpee.ageLabel(entry.accurateUntil, today());
      bits.push('accurate until ' + entry.accurateUntil +
        (left !== null && left > 0 ? ' (' + left + (left === 1 ? ' day' : ' days') + ' left)'
          : left === 0 ? ' (last day)'
          : ago && ago !== 'today' ? ' (expired ' + ago + ')' : ''));
    }
    if (entry.listUpdated) {
      const uAge = global.KosherAlcoholSlurpee.ageLabel(entry.listUpdated, today());
      bits.push('list updated ' + entry.listUpdated +
        (uAge && uAge !== 'today' ? ' (' + uAge + ')' : ''));
    }
    if (entry.dateNote) bits.push(entry.dateNote);
    /* Undated lists (STAR-K liquor/Slurpee) never expire in code, so
       the extraction date must ride on every verdict — otherwise a
       months-old snapshot greens with no visible age. */
    if (!entry.accurateUntil && entry.extractedAt) {
      const xAge = global.KosherAlcoholSlurpee.ageLabel(
        String(entry.extractedAt).slice(0, 10), today());
      bits.push('app copy extracted ' + String(entry.extractedAt).slice(0, 10) +
        (xAge ? ' (' + xAge + ')' : '') +
        (entry.listUpdated
          ? ' — no accurate-until date on source; recheck before relying'
          : ' — undated source list, no accurate-until date; recheck before relying'));
    }
    if (entry.scope) bits.push('scope: ' + entry.scope);
    if (entry.hashgacha) bits.push('hashgacha: ' + entry.hashgacha);
    if (entry.dairy || /-(d|de|dp)$/i.test(String(entry.hashgacha || '').trim()))
      bits.push('dairy');
    var link = safeSourceUrl(entry.sourceUrl)
      ? ' · <a href="' + esc(safeSourceUrl(entry.sourceUrl)) + '" target="_blank" rel="noopener noreferrer">source list</a>' : '';
    return '<p class="meta drink-source">' + esc(bits.join(' · ')) + link + '</p>';
  }
  /* Passover mode: a drink verdict (or picker) never stands without
     its Pesach line, for Slurpee as well as alcohol. */
  function passoverDrinkLine() {
    return global._passoverMode
      ? '<p class="result-warning" data-passover-line="1"><strong>Passover mode:</strong> not confirmed for Pesach — year-round list verdict only. Look for כשר לפסח on the package/flavor box or ask a rabbi.</p>'
      : '';
  }
  function renderResult(kind, result, queryNote) {
    var box = document.getElementById(kind + 'Result');
    if (!box) return;
    var html = '';
    if (queryNote) html += '<p class="meta">' + esc(queryNote) + '</p>';
    if (result.kind === 'picker') {
      lastPicker[kind] = result.matches || [];
      lastShareText[kind] = '';
      html += '<article class="card verdict drink-check"><h3>⚠️ ' + esc(result.headline) + '</h3>' +
        '<p>' + esc(result.detail || '') + '</p>' + passoverDrinkLine() + '<div class="drink-picker">' +
        lastPicker[kind].map(function (v, i) {
          var e = v.entry || {};
          /* Chip freshness mirrors the source line: a dated chip
             past its date must say expired (not bare "until"), and
             an undated chip carries the extraction age. */
          var chipAge = global.KosherAlcoholSlurpee;
          var meta = [e.scope, v.dairy ? 'dairy' : '',
            e.accurateUntil ? (chipAge.ageDays(today(), e.accurateUntil) !== null
              ? 'until ' + e.accurateUntil +
                (chipAge.ageDays(today(), e.accurateUntil) === 0 ? ', last day'
                  : ', ' + chipAge.ageDays(today(), e.accurateUntil) + ' days left')
              : 'expired ' + e.accurateUntil) : '',
            e.listUpdated ? 'updated ' + e.listUpdated +
              (chipAge.ageLabel(e.listUpdated, today()) &&
               chipAge.ageLabel(e.listUpdated, today()) !== 'today'
                ? ' (' + chipAge.ageLabel(e.listUpdated, today()) + ')' : '') : '',
            /* Undated list (STAR-K): the picker chip itself shows a
               green/red headline, so its age must ride on the chip,
               not only on the source line after a tap. */
            !e.accurateUntil && e.extractedAt
              ? (e.listUpdated ? 'no accurate-until date' : 'undated list') +
                ', app copy extracted ' + String(e.extractedAt).slice(0, 10) +
                (chipAge.ageLabel(String(e.extractedAt).slice(0, 10), today())
                  ? ' (' + chipAge.ageLabel(String(e.extractedAt).slice(0, 10), today()) + ')' : '') : '']
            .filter(Boolean).join(', ');
          return '<button class="chip drink-pick" type="button" data-kind="' + kind +
            '" data-idx="' + i + '">' + esc([e.brand, e.version].filter(Boolean).join(' — ')) +
            ' · ' + esc(v.listedBy || '') + ': ' + esc(v.headline) +
            (meta ? ' (' + esc(meta) + ')' : '') + '</button>';
        }).join('') + '</div>' + shareAiHtml(true) + '</article>';
    } else {
      var icon = result.kind === 'recommended' || result.kind === 'acceptable' ? '✅'
        : result.kind === 'not-recommended' ? '❌' : '⚠️';
      html += '<article class="card verdict ' + verdictClass(result.kind) + '"><h3>' + icon + ' ' +
        esc(result.headline) + '</h3>' +
        (result.dairy ? '<p class="drink-dairy"><strong>Dairy</strong> (chalav stam / non-cholov Yisroel)</p>' : '') +
        '<p>' + esc(result.detail || '') + '</p>' + passoverDrinkLine() +
        /* One source line per approving org (deduped), so a multi-org
           agreement shows every list's scope/expiry, not just the first. */
        (function () {
          var seen = {}, lines = [];
          (result.matches && result.matches.length ? result.matches : [result])
            .forEach(function (v) {
              var e = v.entry; if (!e) return;
              var key = (e.sourceOrg || '') + '|' + (e.scope || '') + '|' + (e.hashgacha || '') +
                '|' + (e.accurateUntil || '') + '|' + (e.extractedAt || '');
              if (!seen[key]) { seen[key] = 1; lines.push(sourceLine(e)); }
            });
          return lines.join('') || sourceLine(result.entry);
        })() +
        ((result.matches || []).length > 1
          ? '<p class="meta drink-also">Also listed: ' + result.matches.map(function (v) {
              return esc((v.listedBy || '') + ': ' + v.headline); }).join(' · ') + '</p>' : '') +
        (kind === 'slurpee'
          ? '<p class="meta">The lists approve flavors, not the store or machine ' +
            '(cRc exception: Touhy, Chicago) — verify the flavor-box hechsher where possible. ' +
            'Canada-scope (COR) approval applies to Canada.</p>' : '') +
        /* Queue 9: drink verdicts are shareable like scan verdicts.
           Acceptable stays "Acceptable (not certified)", general
           no-hechsher guidance stays conditional in the detail, and
           the source names the actual listing org(s). */
        '<button class="ask-btn share-result" type="button" data-share-kind="' + kind + '">Share result</button>' +
        '<button class="ask-btn copy-result" type="button" data-copy-kind="' + kind + '">Copy result text</button>' +
        shareAiHtml(result.kind === 'check') +
        '</article>';
      lastShareText[kind] = (function () {
        var entry = result.entry || {};
        var product = [entry.brand, entry.version].filter(Boolean).join(' — ') ||
          String(queryNote || '').replace(/^(Searched|Read from photo|You picked):\s*/, '');
        var verdict = result.kind === 'recommended' ? 'recommended'
          : result.kind === 'acceptable' ? 'acceptable'
          : result.kind === 'not-recommended' ? 'not-recommended'
          : /^generally no hechsher/i.test(result.headline || '') ? 'no-hechsher-needed' : 'check';
        var orgs = [];
        (result.matches && result.matches.length ? result.matches : [result]).forEach(function (v) {
          var e = v.entry; if (!e) return;
          /* Shared text carries the same freshness as the source
             line/chip: a forwarded green must show days-left or
             expired, and an undated list's extraction age — not
             bare dates a reader may skim as current. */
          var shareAge = global.KosherAlcoholSlurpee;
          var datedNote = '';
          if (e.accurateUntil) {
            var left = shareAge.ageDays(today(), e.accurateUntil);
            var ago = shareAge.ageLabel(e.accurateUntil, today());
            datedNote = ', accurate until ' + e.accurateUntil +
              (left !== null && left > 0
                ? ' (' + left + (left === 1 ? ' day' : ' days') + ' left)'
                : left === 0 ? ' (last day)'
                : ago && ago !== 'today' ? ' (expired ' + ago + ')' : '');
          }
          var label = (e.sourceOrg || 'cRc') + ' ' + (e.list === 'slurpee' ? 'Slurpee' : 'liquor') + ' list' +
            (e.scope ? ' (' + e.scope + ' scope)' : '') +
            datedNote +
            (e.listUpdated ? ', updated ' + e.listUpdated +
              (shareAge.ageLabel(e.listUpdated, today()) &&
               shareAge.ageLabel(e.listUpdated, today()) !== 'today'
                ? ' (' + shareAge.ageLabel(e.listUpdated, today()) + ')' : '') : '') +
            (!e.accurateUntil && e.extractedAt
              ? ', ' + (e.listUpdated ? 'no accurate-until date' : 'undated list') +
                ', app copy extracted ' + String(e.extractedAt).slice(0, 10) +
                (shareAge.ageLabel(String(e.extractedAt).slice(0, 10), today())
                  ? ' (' + shareAge.ageLabel(String(e.extractedAt).slice(0, 10), today()) + ')' : '') +
                ' — recheck before relying' : '');
          if (orgs.indexOf(label) === -1) orgs.push(label);
        });
        var scope = [result.headline, result.dairy ? 'Dairy (chalav stam / non-cholov Yisroel).' : '',
          result.detail || '',
          kind === 'slurpee' ? 'Lists approve flavors, not the store or machine (cRc exception: Touhy, Chicago); Canada-scope (COR) approval applies to Canada.' : '']
          .filter(Boolean).join(' ');
        if (global.KosherShare) return global.KosherShare.verdictShareText({
          verdict: verdict, product: product, scopeNote: scope,
          source: orgs.join(' · '),
          passoverMode: !!global._passoverMode,
          passoverConfirmed: false });
        return scope + (orgs.length ? '\nSource: ' + orgs.join(' · ') : '');
      })();
    }
    box.innerHTML = html;
    /* Capture THIS card's share text: reading the per-kind global at
       click time could share a newer search's verdict from an older
       card still on screen. */
    var cardShareText = lastShareText[kind];
    var cardAiPrompt = drinkAiPrompt(kind, result, queryNote, cardShareText);
    var cardPhoto = lastPhotoFile[kind] || null;
    box.querySelectorAll('[data-share-ai]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (global.shareWithAi) {
          global.shareWithAi(cardAiPrompt, 'Research this kosher drink',
            btn, 'kosher-drink-label', true, cardPhoto);
          return;
        }
        if (global.shareTextOrCopy)
          global.shareTextOrCopy(cardAiPrompt, 'Research this kosher drink', 'into your AI chat');
      });
    });
    box.querySelectorAll('[data-share-kind],[data-copy-kind]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var text = cardShareText; if (!text) return;
        if (btn.dataset.copyKind) {
          if (global.copyTextOrPrompt) global.copyTextOrPrompt(text, 'anywhere');
          return;
        }
        if (global.shareTextOrCopy) { global.shareTextOrCopy(text, 'Is It Kosher?', 'anywhere'); return; }
        if (navigator.share) Promise.resolve(navigator.share({ title: 'Is It Kosher?', text: text }))
          .catch(function () { /* cancelled: stay silent */ });
      });
    });
    box.querySelectorAll('.drink-pick').forEach(function (btn) {
      btn.addEventListener('click', function () {
        /* The tap is the newest intent: an earlier slow photo read or
           typed search still in flight must not overwrite it. */
        drinkSeq[kind] = (drinkSeq[kind] || 0) + 1;
        var v = (lastPicker[kind] || [])[Number(btn.dataset.idx)];
        if (!v || !v.entry) return;
        var symEl = document.getElementById(kind + 'Symbol');
        var picked = global.KosherAlcoholSlurpee.verdictFor(v.entry, {
          brand: v.entry.brand, version: v.entry.version,
          symbolSeen: symEl ? symEl.value.trim() : '',
          passover: !!global._passoverMode, today: today() });
        renderResult(kind, picked, 'You picked: ' +
          [v.entry.brand, v.entry.version].filter(Boolean).join(' — '));
        /* The tapped chip is gone; land focus on the verdict. */
        var h = box.querySelector('.verdict h3');
        if (h) { h.setAttribute('tabindex', '-1');
          try { h.focus({ preventScroll: true }); } catch (e) {} }
      });
    });
  }
  function setStatus(kind, msg) {
    var el = document.getElementById(kind + 'Status');
    if (el) el.textContent = msg || '';
  }
  function updatePassoverNotice() {
    var el = document.getElementById('alcoholPassoverNotice');
    if (el) el.hidden = !global._passoverMode;
  }
  function runMatch(kind, q, queryNote, seq) {
    setStatus(kind, kind === 'alcohol' ? 'Checking the cRc + STAR-K lists…'
      : 'Checking the cRc + STAR-K + COR (Canada) lists…');
    return loadEntries(kind).then(function (entries) {
      if (seq != null && drinkSeq[kind] !== seq) return; // superseded
      /* Date/Passover state as of the MATCH, not the tap: a search
         started Dec 31 23:59 whose list load crosses midnight must
         not render a green from an expired list on Jan 1. */
      q.today = today(); q.passover = !!global._passoverMode;
      setStatus(kind, '');
      renderResult(kind, global.KosherAlcoholSlurpee.matchList(entries, q), queryNote);
    }).catch(function () {
      if (seq != null && drinkSeq[kind] !== seq) return;
      setStatus(kind, '');
      renderResult(kind, { kind: 'check', headline: 'Check needed',
        detail: 'The list could not be loaded — check your connection and try again, or ask a rabbi.' }, queryNote);
    });
  }
  /* Race token per section: a slow label-photo read must not
     overwrite a newer typed search (or a newer photo) result. */
  var drinkSeq = { alcohol: 0, slurpee: 0 };
  function searchTyped(kind) {
    var seq = drinkSeq[kind] = (drinkSeq[kind] || 0) + 1;
    /* One answer on screen: a stale package verdict below must not
       stand under this alcohol check (app.js hook, bulk-safe). */
    if (global.__clearScanForDrinkCheck) global.__clearScanForDrinkCheck();
    lastPhotoFile[kind] = null; // typed question: no stale label photo
    var text = (document.getElementById(kind + 'Search') || {}).value || '';
    text = text.trim();
    if (!text) { setStatus(kind, kind === 'alcohol' ? 'Type a brand and version first.' : 'Type a brand and flavor first.');
      var box = document.getElementById(kind + 'Result');
      if (box) box.innerHTML = ''; // no stale verdict under an empty search
      lastPicker[kind] = []; lastShareText[kind] = '';
      return; }
    var sym = ((document.getElementById(kind + 'Symbol') || {}).value || '').trim();
    updatePassoverNotice();
    // Brand+version in one box: pass the text as both — scoreEntry
    // filters brand tokens out of the version side, so exact-version
    // rows score highest and brand-only text lands in the picker.
    runMatch(kind, { brand: text, version: text, flavor: text, symbolSeen: sym,
      passover: !!global._passoverMode, today: today() },
      'Searched: ' + text + (sym ? ' · symbol: ' + sym : ''), seq);
  }
  function fileToImage(file) {
    /* Ingest audit Dec 19: this was the one photo path with no
       decompression guard — a tiny file declaring gigantic dimensions
       (e.g. a crafted PNG/BMP/AVIF) materialized a full-size bitmap
       via <img> and could kill the tab silently, where app.js
       decodeBitmap refuses >~120 MP. Sniff first (app.js helper,
       loaded by call time); unknown size still decodes as before. */
    var sniff = (typeof global.sniffImageSize === 'function')
      ? global.sniffImageSize(file).catch(function () { return null; })
      : Promise.resolve(null);
    return sniff.then(function (size) {
      if (size && size.width * size.height > 120 * 1000 * 1000)
        throw new Error('photo dimensions too large to decode safely');
      return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      /* Canvas re-encode below strips EXIF; make sure the decode
         applies EXIF orientation first (EXIF audit Dec 19). */
      try { img.style.imageOrientation = 'from-image'; } catch (e) { /* default */ }
      var done = false;
      var finish = function (fn, v) {
        if (done) return; done = true; clearTimeout(timer);
        img.src = ''; URL.revokeObjectURL(url); fn(v);
      };
      var timer = setTimeout(function () {
        finish(reject, new Error('decode timed out')); }, 20000);
      img.onload = function () {
        try {
          /* No intrinsic size (e.g. a dimension-less drawing): the old
             math encoded a 1x1 white JPEG and paid to "read" it. */
          if (!img.naturalWidth || !img.naturalHeight)
            throw new Error('decode');
          var scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.naturalWidth * scale));
          c.height = Math.max(1, Math.round(img.naturalHeight * scale));
          var ctx = c.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          var out = { image: c.toDataURL('image/jpeg', 0.85).split(',')[1], mime: 'image/jpeg' };
          c.width = 0; c.height = 0;
          if (!out.image) throw new Error('decode');
          finish(resolve, out);
        } catch (e) { finish(reject, e); }
      };
      img.onerror = function () { finish(reject, new Error('decode')); };
      img.src = url;
      });
    });
  }
  /* Double-submit audit Dec 19: the drink-label POST had no timeout
     (every app.js scan fetch has one), so a stalled connection left
     "Reading the label…" forever and the user's re-pick fired a second
     paid read while the first still hung. Bound it like app.js. */
  function fetchWithTimeout(url, opts, ms) {
    var init = {};
    Object.keys(opts || {}).forEach(function (k) { init[k] = opts[k]; });
    var ctl = null;
    if (typeof AbortController !== 'undefined') {
      try { ctl = new AbortController(); init.signal = ctl.signal; }
      catch (e) { ctl = null; }
    }
    var timer = null;
    var timeout = new Promise(function (res, rej) {
      timer = setTimeout(function () {
        if (ctl) { try { ctl.abort(); } catch (e) {} }
        var err = new Error('drink label read timed out'); err.name = 'AbortError';
        rej(err);
      }, ms || 60000);
    });
    if (timer && timer.unref) timer.unref();
    var p;
    try { p = Promise.resolve(fetch(url, init)); }
    catch (e) { clearTimeout(timer); return Promise.reject(e); }
    /* Timer NOT cleared at headers: callers read r.json() next, and a
       stalled body hung "Reading the label…" / list checks forever
       (network audit Dec 19). Deadline covers headers + body. */
    return Promise.race([p, timeout]).then(
      function (r) { return r; },
      function (e) { clearTimeout(timer); throw e; });
  }
  global.KosherAlcoholPhoto = { readPhoto: function(k,f){ return readPhoto(k,f); } };
  function readPhoto(kind, file) {
    /* Even a rejected pick is the newest intent: an earlier slow
       read must not land over its message. */
    if (!file || !file.size) { drinkSeq[kind] = (drinkSeq[kind] || 0) + 1;
      setStatus(kind, 'No photo came back — try again.'); return; }
    if (file.size > 25 * 1024 * 1024) { drinkSeq[kind] = (drinkSeq[kind] || 0) + 1;
      setStatus(kind, 'That photo is over 25 MB — too large here. Retake it smaller, or type the brand and ' + (kind === 'alcohol' ? 'version' : 'flavor') + ' above.'); return; }
    /* Ingest audit Dec 19: SVG (drawing file, not a photo) rejected;
       unknown claimed type (empty / octet-stream) lets decoder decide. */
    var ftype = String(file.type || '').split(';')[0].trim().toLowerCase();
    if (ftype === 'image/svg+xml') { drinkSeq[kind] = (drinkSeq[kind] || 0) + 1;
      setStatus(kind, 'That is an SVG drawing file, not a photo — screenshot it or export it as JPG/PNG, or type the brand and ' + (kind === 'alcohol' ? 'version' : 'flavor') + ' above.'); return; }
    if (ftype && ftype !== 'application/octet-stream' && ftype !== 'binary/octet-stream'
        && !/^image\//.test(ftype)) { drinkSeq[kind] = (drinkSeq[kind] || 0) + 1;
      setStatus(kind, 'That file is not an image — choose a photo, or type the brand and ' + (kind === 'alcohol' ? 'version' : 'flavor') + ' above.'); return; }
    var seq = drinkSeq[kind] = (drinkSeq[kind] || 0) + 1;
    if (global.__clearScanForDrinkCheck) global.__clearScanForDrinkCheck();
    setStatus(kind, kind === 'alcohol' ? 'Reading the label…' : 'Reading the sign/box…');
    updatePassoverNotice();
    fileToImage(file).then(function (img) {
      /* Keep the re-encoded JPEG for Share with AI (photo default);
         original file/EXIF never leaves via share. */
      try {
        var bin = atob(img.image), bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        lastPhotoFile[kind] = new File([bytes], 'kosher-drink-label.jpg',
          { type: 'image/jpeg' });
      } catch (e) { lastPhotoFile[kind] = null; }
      return fetchWithTimeout('/.netlify/functions/scan', { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientVersion: CLIENT_VERSION, mode: 'read-drink-label', images: [img] }) });
    }).then(function (r) {
      if (!r.ok) {
        var err = new Error(r.status === 426 ? 'update-required'
          : r.status === 429 ? 'rate-limited'
          : (r.status === 502 || r.status === 503) ? 'reader-unavailable'
          : 'vision unavailable');
        err.status = r.status;
        throw err;
      }
      return r.json();
    }).then(function (raw) {
      if (drinkSeq[kind] !== seq) return;
      /* Transcription is untrusted: type + cap every field before it
         reaches the matcher, the search box, or the result card. */
      var t = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
      var cap = function (v) { return typeof v === 'string' ? v.slice(0, 200) : ''; };
      t = { kind: cap(t.kind), brand: cap(t.brand), version: cap(t.version),
            type: cap(t.type), symbolSeen: cap(t.symbolSeen),
            genericSign: t.genericSign === true };
      var brand = t.brand.trim(), version = t.version.trim();
      /* Kind mismatch (queue 8): an alcohol label read in the Slurpee
         section (or vice versa) must not be matched against the wrong
         lists. kind 'other' with a readable flavor still proceeds. */
      if ((t.kind === 'alcohol' || t.kind === 'slurpee') && t.kind !== kind) {
        setStatus(kind, '');
        renderResult(kind, { kind: 'check', headline: 'Check needed',
          detail: 'That photo looks like ' + (t.kind === 'alcohol'
            ? 'an alcohol label — use the Alcohol section above.'
            : 'a Slurpee sign — check the flavor on the cRc Slurpee list linked below.') });
        return;
      }
      if (!brand && !version) {
        setStatus(kind, '');
        renderResult(kind, { kind: 'check', headline: 'Check needed',
          detail: 'The brand/flavor could not be read from that photo. Try a closer, glare-free photo, or type it above.' });
        return;
      }
      var searchEl = document.getElementById(kind + 'Search');
      if (searchEl) searchEl.value = [brand, version].filter(Boolean).join(' ');
      var symEl = document.getElementById(kind + 'Symbol');
      if (symEl && t.symbolSeen) symEl.value = t.symbolSeen;
      runMatch(kind, { brand: brand, version: version, flavor: version, type: String(t.type || ''),
        symbolSeen: String(t.symbolSeen || ''), genericSign: !!t.genericSign,
        passover: !!global._passoverMode, today: today() },
        'Read from photo: ' + [brand, version].filter(Boolean).join(' — ') +
        (t.symbolSeen ? ' · symbol seen: ' + t.symbolSeen : ' · no symbol seen'), seq);
    }).catch(function (e) {
      if (drinkSeq[kind] !== seq) return;
      setStatus(kind, '');
      renderResult(kind, { kind: 'check', headline: 'Check needed',
        detail: e && e.message === 'update-required'
          ? 'This copy of the app is out of date — please close and reopen the app to update, then try again. Or type the brand and ' + (kind === 'alcohol' ? 'version' : 'flavor') + ' above.'
          : e && e.message === 'rate-limited'
          ? 'Too many photo reads in a short time — please wait a minute, then try again. Or type the brand and ' + (kind === 'alcohol' ? 'version' : 'flavor') + ' above.'
          : e && (e.name === 'AbortError' || /abort|timed?\s*out|network|fetch/i.test(String(e.message || '')))
          ? 'The photo could not be uploaded in time — the connection looks slow or dropped, so this photo was not checked. That does not mean it is not kosher. Try again on a stronger connection (or switch between Wi-Fi and mobile data), or type the brand and ' + (kind === 'alcohol' ? 'version' : 'flavor') + ' above.'
          : e && e.message === 'reader-unavailable'
          ? 'The online photo reader is unavailable right now, so this photo was not checked. That does not mean it is not kosher. Try again later, or type the brand and ' + (kind === 'alcohol' ? 'version' : 'flavor') + ' above.'
          : 'That photo could not be read (it may be a format the browser cannot open — if your camera saves HEIC/HEIF, switch it to JPEG/most compatible). Try again, or type the brand and ' + (kind === 'alcohol' ? 'version' : 'flavor') + ' above.' });
    });
  }
  ['alcohol'].forEach(function (kind) { // Slurpee link-only Dec 20: no search/photo wiring
    var btn = document.getElementById(kind + 'SearchBtn');
    if (btn) btn.addEventListener('click', function () { searchTyped(kind); });
    var input = document.getElementById(kind + 'Search');
    if (input) input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); searchTyped(kind); } });
    /* Explicit camera/gallery (v143): Take picture input carries
       capture="environment", Choose-from-gallery has no capture;
       both are real labels wrapping real inputs (Android + iOS
       native activation) and both route to this same label check,
       never the generic package verdict. Value is cleared on click
       and after change so the same photo can be reselected; cancel
       leaves the section usable with a plain message. */
    [kind + 'CameraPhoto', kind + 'Photo'].forEach(function (id) {
      var photo = document.getElementById(id);
      if (!photo) return;
      /* Dec 21: alcohol picks now register with the shared pending-
         pick registry (app.js, looked up at event time) — before,
         a low-memory kill in the camera lost an alcohol photo
         silently, with no recovery message at all. */
      photo.addEventListener('click', function () {
        photo.value = '';
        if (global.KosherPendingPick)
          global.KosherPendingPick.begin(id,
            /CameraPhoto$/.test(id) ? 'Take picture' : 'Choose from gallery',
            { status: false });
        setStatus(kind, /CameraPhoto$/.test(id) ? 'Opening camera…' : 'Opening gallery…');
      });
      photo.addEventListener('change', function (e) {
        var files = e.target.files ? Array.prototype.slice.call(e.target.files) : [];
        var f = files[0] || null; e.target.value = '';
        if (global.KosherPendingPick) global.KosherPendingPick.finish(id, !!f);
        if (f && global.KosherPendingPick) global.KosherPendingPick.hideRecovery();
        if (f) { var sec = document.getElementById(kind + 'Section');
          if (sec && sec.scrollIntoView) sec.scrollIntoView({ block: 'start' }); }
        readPhoto(kind, f);
        if (!f && global.KosherPendingPick)
          global.KosherPendingPick.showRecovery({ id: id }); });
      photo.addEventListener('cancel', function () {
        if (global.KosherPendingPick) global.KosherPendingPick.finish(id, false);
        if (global.KosherPendingPick) global.KosherPendingPick.hideRecovery();
        setStatus(kind, 'No photo was taken or selected, so nothing was checked.'); });
    });
    var section = document.getElementById(kind + 'Section');
    if (section) section.addEventListener('toggle', updatePassoverNotice);
  });
  var passBtn = document.getElementById('passoverModeBtn');
  if (passBtn) passBtn.addEventListener('click', function () { setTimeout(updatePassoverNotice, 0); });
  updatePassoverNotice();
})(typeof window !== 'undefined' ? window : globalThis);
