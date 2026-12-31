/* match.js — OCR-text -> agency matching. Used by app.js in browser and by node tests.
   Matching is a suggestion only: logos OCR badly, so the UI always asks the user
   to tap/confirm the symbol that matches theirs. Never claim certainty. */
(function (root) {
  'use strict';
  function normalize(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[Ⓤⓤ]/g, ' ou ').replace(/[Ⓚⓚ]/g, ' ok ').replace(/[©®™]/g, ' ')
      .replace(/[*☆★✡]/g, ' star ')
      /* Hebrew variants must meet (RTL audit Dec 19): presentation
         forms fold, maqaf breaks words, nikud/geresh drop (בד״ץ=בדץ),
         sofit folds (positional, never merges distinct words). */
      .replace(/[\uFB1D-\uFB4F]/g, function (c) { return c.normalize('NFKC'); })
      .replace(/\u05BE/g, ' ').replace(/[\u0591-\u05C7\u05F3\u05F4]/g, '')
      .replace(/([\u05D0-\u05EA])["'](?=[\u05D0-\u05EA])/g, '$1')
      .replace(/[ךםןףץ]/g, function (c) { return 'כמנפצ'['ךםןףץ'.indexOf(c)]; })
      .replace(/[^a-z0-9\u0590-\u05FF]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  // Common OCR confusions for short symbols, applied to whole tokens only.
  var OCR_FIX = { '0u': 'ou', 'o0': 'ou', '0k': 'ok', 'crc': 'crc', 'k0f': 'kof', 'starx': 'star k', 'stark': 'star k', 'kai': 'kaj', 'kaj': 'kaj', 'crg': 'crc', 'cro': 'crc', 'crc1': 'crc' };
  function tokens(s) {
    var n = normalize(s);
    if (!n) return [];
    var out=[]; n.split(' ').forEach(function(t){ (OCR_FIX[t]||t).split(' ').forEach(function(x){out.push(x);}); }); return out;
  }
  function containsPhrase(hayTokens, phrase) {
    var p = tokens(phrase);
    if (!p.length) return false;
    for (var i = 0; i + p.length <= hayTokens.length; i++) {
      var ok = true;
      for (var j = 0; j < p.length; j++) if (hayTokens[i + j] !== p[j]) { ok = false; break; }
      if (ok) return true;
    }
    return false;
  }
  var STOP = { kosher: 1, kashrus: 1, kashrut: 1, certification: 1, supervision: 1, vaad: 1, hakashrus: 1, hakashruth: 1, of: 1, the: 1, and: 1, inc: 1, council: 1, rabbinical: 1, rabbi: 1, beth: 1, din: 1, for: 1, cholov: 1, yisroel: 1, dairy: 1, pareve: 1, non: 1, division: 1, agency: 1, certificate: 1, orthodox: 1, union: 1, hebrew: 1, congregations: 1 };
  /* OCR trust audit Dec 19: a mention is not a certification.
     "not/formerly certified by X", "X is not certified", expired /
     withdrawn certification, trademark and competitor mentions must
     not score. Checked per occurrence: a clean second mention of
     the same agency still counts, and "non-dairy" / "not for
     Passover" beside a seal do not suppress it (the intervening
     words must be certification-context words). */
  function phraseOccurrences(hayTokens, phrase) {
    var p = tokens(phrase), out = [];
    if (!p.length) return out;
    for (var i = 0; i + p.length <= hayTokens.length; i++) {
      var ok = true;
      for (var j = 0; j < p.length; j++) if (hayTokens[i + j] !== p[j]) { ok = false; break; }
      if (ok) out.push(i);
    }
    return out;
  }
  function occurrenceNegated(toks, i, len) {
    var before = toks.slice(Math.max(0, i - 6), i).join(' ');
    var after = toks.slice(i + len, i + len + 6).join(' ');
    if (/(^| )(not|no|never|without|formerly|previously|unlike|compare|compared)( (certified|certification|by|the|a|an|kosher|under|supervision|of|longer|approved|endorsed|affiliated|with|to|for))*$/.test(before)) return true;
    if (/(^| )trademark of( the)?$/.test(before)) return true;
    /* "X is not certified" — but a bare following "not by Y" negates
       Y, not X ("certified by OU, not by OK"), so the after-cue
       must name the certification state itself. */
    if (/^(is |was |are |were )?(not|no longer) (certified|kosher|approved|endorsed|under)\b/.test(after)) return true;
    if (/^(is |was |are |were )?(formerly|previously)\b/.test(after)) return true;
    if (/^(certification |kosher certification )?(expired|withdrawn|revoked|terminated|suspended)\b/.test(after)) return true;
    if (/^(is |was )?(a |an )?(registered )?trademark\b/.test(after)) return true;
    return false;
  }
  function hasCleanOccurrence(toks, phrase) {
    var occ = phraseOccurrences(toks, phrase), len = tokens(phrase).length;
    return occ.some(function (i) { return !occurrenceNegated(toks, i, len); });
  }
  /* Evidence is the STRONGEST single signal, never a sum (Dec 19):
     alias+keyword duplicates, two aliases of one agency (KM+KMD,
     from different OCR variants), alias+city/country (COR Canada,
     KLBD London) and alias+shape (circled U) all stacked past the
     >=60 OCR-green line on weak hints. A phrase that only matches
     after an OCR-confusion rewrite (Stark->Star-K, Kai->KAJ,
     cro->cRc) is a weak hint (<=45): ordinary words/surnames must
     never green. A phrase of <=3 letters total (O-U read as the
     separated letters "o u") is likewise weak however many tokens
     it splits into. */
  function scoreAgency(textTokens, agency, rawTokens) {
    rawTokens = rawTokens || textTokens;
    var reasons = [], best = 0;
    var seen = {};
    var phrases = [].concat(agency.aliases || [], agency.keywords || [])
      .map(function (ph) { return String(ph).replace(/\(.*?\)/g, '').trim(); })
      .filter(function (clean) {
        var k = normalize(clean);
        if (!clean || seen[k]) return false;
        seen[k] = 1; return true;
      });
    phrases.forEach(function (clean) {
      if (!hasCleanOccurrence(textTokens, clean)) return;
      var pt = tokens(clean);
      var w = (pt.length >= 2 && pt.join('').length >= 4) ? 60 : 45;
      if (!containsPhrase(rawTokens, clean)) w = Math.min(w, 45);
      if (w > best) best = w;
      reasons.push('matched “' + clean + '”');
    });
    var nameHit = [];
    if (hasCleanOccurrence(textTokens, agency.name)) {
      best = Math.max(best, containsPhrase(rawTokens, agency.name) ? 70 : 45);
      reasons.push('matched agency name');
    } else {
      /* Name words: distinct words only (Dallas twice in one name
         matched a lone "Dallas"), and never a token already counted
         as an alias/keyword (COR in the agency name). */
      var aliasToks = {};
      phrases.forEach(function (ph) {
        var pt = tokens(ph);
        if (pt.length === 1) aliasToks[pt[0]] = 1;
      });
      var nameSeen = {};
      var nameToks = tokens(agency.name).filter(function (t) {
        if (t.length <= 2 || STOP[t] || aliasToks[t] || nameSeen[t]) return false;
        nameSeen[t] = 1; return true;
      });
      nameHit = nameToks.filter(function (t) { return textTokens.indexOf(t) !== -1; });
      if (nameHit.length >= 2) {
        best = Math.max(best, Math.min(40, nameHit.length * 12));
        reasons.push('matched name word(s): ' + nameHit.join(', '));
      }
    }
    // Symbol-shape descriptions a user/OCR might produce
    var shapes = [
      [['circled u', 'u in a circle', 'u inside circle'], 'Orthodox Union'],
      [['circled k', 'k in a circle', 'k inside circle'], 'OK Kosher Certification'],
      [['k in a star', 'star with k'], 'Star-K Kosher Certification'],
      [['k in a diamond', 'diamond with k'], 'Diamond-K Industrial Division of the ORB'],
      [['k in a heart', 'heart with k'], 'Kehilla Kosher Heart K Igud Hakashrus of Los Angeles'],
      [['scroll k', 'k on a scroll'], 'Vaad Hakashrus of Denver']
    ];
    shapes.forEach(function (pair) {
      if (agency.name !== pair[1]) return;
      if (pair[0].some(function (ph) { return hasCleanOccurrence(textTokens, ph); })) {
        best = Math.max(best, 55);
        reasons.push('matched symbol description');
      }
    });
    /* Distinctive name-word corroboration ranks a weak hint above
       its lookalikes (cRc + Chicago over the other CRC) but is
       capped below the green line: place/name words on a label
       (COR + Canada) must never corroborate a weak alias into a
       verdict. */
    if (best > 0 && best < 60 && nameHit.length)
      best = Math.min(55, best + Math.min(10, nameHit.length * 5));
    return { agency: agency, score: best, reasons: reasons };
  }
  function confidence(score) {
    if (score >= 90) return 'strong match — still confirm the symbol';
    if (score >= 50) return 'possible match — confirm the symbol';
    if (score > 0) return 'weak match — confirm the symbol';
    return 'no match';
  }
  function matchAgencies(text, agencies, limit) {
    var t = tokens(text);
    if (!t.length) return [];
    /* Raw tokens (no OCR-confusion rewrites) decide strength: a
       match invented by OCR_FIX is only ever a weak hint. */
    var raw = normalize(text) ? normalize(text).split(' ') : [];
    var results = (agencies || []).map(function (a) { return scoreAgency(t, a, raw); });
    // Graphic-symbol hint: a circled U often OCRs as a lone "U" (or ©/Ⓤ -> ou).
    var loneU = t.some(function (tok, i) { return tok === 'u' && !occurrenceNegated(t, i, 1); });
    if (loneU && !results.some(function (r) { return r.agency.name === 'Orthodox Union' && r.score >= 24; })) {
      var ou = (agencies || []).filter(function (a) { return a.name === 'Orthodox Union'; })[0];
      if (ou) results.push({ agency: ou, score: 30, reasons: ['circled-U-like mark read as “U”'] });
    }
    return results
      .filter(function (r) { return r.score >= 24; })
      .sort(function (a, b) { return b.score - a.score || a.agency.name.localeCompare(b.agency.name); })
      .slice(0, limit || 6)
      .map(function (r) { r.confidence = confidence(r.score); return r; });
  }
  function answersForAgency(agency, answers) {
    if (!agency || !answers) return [];
    var needles = [agency.name].concat(agency.aliases || [], agency.keywords || [])
      .map(function (s) { return normalize(String(s).replace(/\(.*?\)/g, '')); })
      .filter(function (s) { return s.length >= 2; });
    return answers.filter(function (a) {
      var hay = normalize([a.agency, a.product, a.note, a.category].filter(Boolean).join(' '));
      var hayT = hay.split(' ');
      return needles.some(function (n) {
        if (n.length <= 3) return hayT.indexOf(n) !== -1; // OU / OK / MK as whole words
        return hay.indexOf(n) !== -1;
      });
    });
  }
  var SEARCH_STOP = { is:1, are:1, was:1, were:1, this:1, that:1, the:1, a:1, an:1, any:1, it:1, its:1, with:1, without:1, on:1, in:1, of:1, for:1, to:1, and:1, or:1, kosher:1, kashrus:1, kashrut:1, good:1, reliable:1, ok:1, okay:1, please:1, does:1, do:1, can:1, i:1, we:1, you:1, hechsher:1, hashgacha:1, certified:1, certification:1, have:1, has:1, what:1, about:1, there:1, if:1, at:1, by:1, from:1, be:1, me:1, my:1, need:1, needs:1, allowed:1, eat:1, use:1, using:1, acceptable:1, status:1, anyone:1, know:1, familiar:1, product:1, trying:1, again:1, remind:1, consensus:1, buying:1, assume:1, missing:1, words:1, around:1, fine:1, chance:1, hi:1, thanks:1, thank:1, tell:1, also:1, one:1, how:1, which:1, who:1, when:1, where:1, why:1, would:1, could:1, should:1, make:1, made:1, get:1, got:1, see:1, look:1, like:1, just:1, really:1, actually:1, still:1, yet:1, even:1, much:1, many:1, some:1, all:1, no:1, not:1, yes:1, edited:1, message:1, don:1 };
  var ABBREV = { py: 'pas yisroel', cy: 'cholov yisroel', by2: 'bishul yisroel' };
  function searchWords(query) {
    var raw = tokens(query);
    /* "OK" is a symbol (circled K), not only filler: keep it when the
       query is about the symbol itself ("OK", "is OK kosher?"), drop
       it as filler in product questions ("is Macallan ok?"). */
    var okSymbolQuery = raw.indexOf('ok') !== -1 && raw.length <= 4 &&
      raw.every(function (w) { return ['ok','kosher','certification','hechsher','symbol','circled','is','the'].indexOf(w) !== -1; });
    var out = [];
    raw.forEach(function (w) {
      if (w === 'py' || w === 'cy') { ABBREV[w].split(' ').forEach(function (x) { out.push(x); }); }
      else if (w === 's' && raw.length > 1) { /* possessive: Trader Joe's */ }
      else if (w === 'ok' && okSymbolQuery) out.push(w);
      else if (!SEARCH_STOP[w]) out.push(w);
    });
    return out;
  }
  /* Word-match weight: exact 3, plural/stem 2, weak compound/prefix 1.
     Substring-anywhere matched chai->Chaim, cara->caramel,
     peppermint->pepper and ranked them beside exact matches. */
  function stem(w) {
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (w.length > 3 && /(ses|xes|zes|ches|shes)$/.test(w)) return w.slice(0, -2);
    if (w.length > 2 && /s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function wordWeight(w, h) {
    if (w === h) return 3;
    if (stem(w) === stem(h)) return 2;
    var short = w.length < h.length ? w : h, long = w.length < h.length ? h : w;
    if (short.length >= 5 && long.indexOf(short) === 0 && long.length - short.length <= 3) return 1;
    if (w.length >= 4 && h.length > w.length && h.slice(-w.length) === w) return 1; /* berry in raspberry */
    return 0;
  }
  /* Greedy best-token assignment: one hay token cannot satisfy two
     query words ("cara cara" via one "caramel"). Exact matches claim
     tokens before stem/weak ones. */
  function scoreTokens(words, hayToks) {
    var used = {}, matched = 0, weight = 0;
    [3, 2, 1].forEach(function (want) {
      words.forEach(function (w, wi) {
        if (used['w' + wi]) return;
        for (var i = 0; i < hayToks.length; i++) {
          if (used[i]) continue;
          if (wordWeight(w, hayToks[i]) === want) {
            used[i] = 1; used['w' + wi] = 1; matched++; weight += want; break;
          }
        }
      });
    });
    return { matched: matched, weight: weight };
  }
  /* Per-entry token caches: typed search runs per keystroke over
     1,296 symbols + 313 notes; re-tokenizing identity fields each
     time doubled keystroke cost in the Dec 18 audit. */
  var tokCache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  function cachedToks(obj, key, build) {
    if (!tokCache || !obj || typeof obj !== 'object') return build();
    var slot = tokCache.get(obj);
    if (!slot) { slot = {}; tokCache.set(obj, slot); }
    if (!slot[key]) slot[key] = build();
    return slot[key];
  }
  function searchAnswers(query, answers) {
    var words = searchWords(query);
    if (!words.length) return { words: words, results: [] };
    var results = (answers || []).map(function (a, idx) {
      /* Field-weighted: a product-name match outranks a note mention. */
      var fields = cachedToks(a, 'answerFields', function () {
        return [[a.product, 3], [a.agency, 2], [a.category, 2],
          [(a.concerns || []).join(' '), 2], [a.note, 1]]
          .filter(function (f) { return f[0]; })
          .map(function (f) { return [normalize(f[0]).split(' ').filter(Boolean), f[1]]; });
      });
      var matchedWords = {}, weight = 0;
      fields.forEach(function (f) {
        var hayToks = f[0];
        words.forEach(function (w) {
          var best = 0;
          hayToks.forEach(function (h) { best = Math.max(best, wordWeight(w, h)); });
          if (best) { matchedWords[w] = 1; weight += best * f[1]; }
        });
      });
      return { answer: a, score: Object.keys(matchedWords).length, weight: weight, idx: idx };
    }).filter(function (x) {
      return x.score === words.length || (x.score >= 2 && x.score / words.length >= 0.6) || (words.length === 1 && x.score === 1);
    }).sort(function (x, y) { return y.weight - x.weight || y.score - x.score || x.idx - y.idx; })
      .map(function (x) { return x.answer; });
    return { words: words, results: results };
  }
  /* Generic agency words: alone they identify nobody ("Vaad", "Badatz"
     dumped four arbitrary cards). A partial-identity hit needs at
     least one distinctive word. */
  var GENERIC = { vaad:1, badatz:1, mehadrin:1, kosher:1, kashrus:1, kashrut:1,
    rabbinate:1, rabbanut:1, rabbi:1, beth:1, beis:1, beit:1, din:1, council:1,
    certification:1, supervision:1, hechsher:1, hashgacha:1, orthodox:1, union:1,
    congregation:1, community:1, jewish:1, israel:1, chabad:1, lubavitch:1,
    yisroel:1, pas:1, cholov:1, bishul:1, dairy:1, pareve:1, meat:1, wine:1 };
  function identityToks(parts) {
    var seen = {}, out = [];
    parts.forEach(function (p) {
      if (!p) return;
      tokens(p).forEach(function (w) { if (!seen[w]) { seen[w] = 1; out.push(w); } });
    });
    return out;
  }
  function searchSymbols(query, notOnCrcList, agencies) {
    var words = searchWords(query);
    if (!words.length) return [];
    var distinctive = words.filter(function (w) { return w.length >= 2 || /^[a-z]$/.test(w); });
    /* A lone letter is a symbol query ("K" = plain K, generic). */
    if (!distinctive.length && words.length === 1 && words[0].length === 1) distinctive = words.slice();
    if (!distinctive.length) return [];
    var allGeneric = distinctive.every(function (w) { return GENERIC[w]; });
    var queryKey = distinctive.join(' ');
    /* Not-on-cRc: identity only — symbol, aliases, and the agency
       identity head (before the descriptive " — ..." prose, whose
       product examples summoned symbol cards for chocolate/cheese/
       gelatin queries). Whole-token matches only. */
    var scored = (notOnCrcList || []).map(function (n) {
      var idt = cachedToks(n, 'notOnIdentity', function () {
        var head = String(n.agency || '').replace(/^HISTORICAL:\s*/i, '').split(/\s+[—–]\s+|;/)[0];
        if (head.length > 110) head = head.split(/\.\s+/)[0];
        return { sym: identityToks([n.symbol]),
          alias: identityToks((n.aliases || []).filter(function (al) { return tokens(al).length <= 12; })),
          head: identityToks([head]) };
      });
      var symToks = idt.sym, aliasToks = idt.alias, headToks = idt.head;
      var inToks = function (toks) {
        return distinctive.filter(function (w) { return toks.indexOf(w) !== -1; }).length;
      };
      var symScore = inToks(symToks), aliasScore = inToks(aliasToks), headScore = inToks(headToks);
      var best = Math.max(symScore, aliasScore, headScore);
      var exact = normalize(n.symbol) === queryKey ||
        (n.aliases || []).some(function (al) { return normalize(al) === queryKey; }) ||
        (distinctive.length === 1 && distinctive[0].length === 1 &&
          normalize(n.symbol) === 'plain ' + distinctive[0]);
      var ok = exact || (!allGeneric && (
        symScore === distinctive.length || aliasScore === distinctive.length ||
        (distinctive.length === 1 && headScore === 1) ||
        (distinctive.length >= 3 && best >= distinctive.length - 1 && symScore >= 1)));
      var score = (exact ? 100 : 0) + symScore * 4 + aliasScore * 3 + headScore * 2;
      return { n: n, score: score, ok: ok };
    }).filter(function (x) { return x.ok; })
      .sort(function (a, b) { return b.score - a.score; });
    var notHits = [];
    if (scored.length) {
      var top = scored[0].score;
      scored.filter(function (x) { return x.score >= top - 4; }).slice(0, 4)
        .forEach(function (x) { notHits.push({ kind: 'notOnCrc', entry: x.n }); });
    }
    /* cRc agencies: exact name/alias first; then partial identity
       (distinctive city/name token: London, Eda, Montreal) so a typed
       place finds its agency instead of only not-on lookalikes. */
    var agencyHits = (agencies || []).map(function (a) {
      var names = [a.name].concat(a.aliases || []);
      var exact = names.some(function (nm) {
        var nw = tokens(nm).filter(function (w) { return !SEARCH_STOP[w] || w === 'ok'; });
        return nw.length && nw.every(function (w) { return words.indexOf(w) !== -1; });
      });
      if (exact) return { kind: 'agency', entry: a, score: 100 };
      if (allGeneric) return null;
      var idt2 = cachedToks(a, 'agencyIdentity', function () {
        return { name: identityToks(names),
          place: identityToks([a.city, a.region, a.country]) };
      });
      var nameToks = idt2.name, placeToks = idt2.place;
      var allIn = function (toks) {
        return distinctive.every(function (w) { return toks.indexOf(w) !== -1; });
      };
      var hasDistinctive = distinctive.some(function (w) { return !GENERIC[w] && w.length >= 3; });
      if (!hasDistinctive) return null;
      if (allIn(nameToks)) return { kind: 'agency', entry: a, score: 60 };
      if (allIn(nameToks.concat(placeToks))) return { kind: 'agency', entry: a, score: 40 };
      return null;
    }).filter(Boolean).sort(function (x, y) { return y.score - x.score; }).slice(0, 3);
    /* cRc exact hits first (v104 audit); lookalikes of both kinds stay
       visible — same letters can be different agencies. */
    return agencyHits.concat(notHits).slice(0, 6)
      .map(function (h) { return { kind: h.kind, entry: h.entry }; });
  }
  /* Hebrew confusable skeleton (v180 ws2): RANK-ONLY / picker
     narrowing. Vision/OCR routinely swaps visually close letters;
     folding them lets a garbled transcription still surface the
     right picker tiles. It must NEVER identify or green alone:
     callers require >=2 distinct signature tokens and render a
     picker (tap identifies), whatever the skeleton score.
     Classes: dalet/resh/final-kaf, vav/yod/zayin/final-nun,
     bet/kaf/pe (+final pe; bet=kaf and pe=kaf force one class),
     he/het/tav, mem/samekh/final-mem. Nikud/geresh/maqaf strip;
     generic prefix words (badatz/behashgachat/kosher/mehadrin...)
     and a leading definite he on long tokens strip. */
  var HE_SKELETON_MAP = { '\u05D3':'\u05D3','\u05E8':'\u05D3','\u05DA':'\u05D3',
    '\u05D5':'\u05D5','\u05D9':'\u05D5','\u05D6':'\u05D5','\u05DF':'\u05D5',
    '\u05D1':'\u05D1','\u05DB':'\u05D1','\u05E4':'\u05D1','\u05E3':'\u05D1',
    '\u05D4':'\u05D4','\u05D7':'\u05D4','\u05EA':'\u05D4',
    '\u05DE':'\u05DE','\u05E1':'\u05DE','\u05DD':'\u05DE','\u05E5':'\u05E6' };
  var HE_GENERIC = { '\u05D1\u05D3\u05E6':1,'\u05D4\u05D1\u05D3\u05E6':1,
    '\u05D1\u05D4\u05E9\u05D2\u05D7\u05EA':1,'\u05D4\u05E9\u05D2\u05D7\u05EA':1,
    '\u05DB\u05E9\u05E8':1,'\u05DC\u05DE\u05D4\u05D3\u05E8\u05D9\u05DF':1,
    '\u05DE\u05D4\u05D3\u05E8\u05D9\u05DF':1,'\u05E8\u05D1\u05E0\u05D5\u05EA':1,
    '\u05D4\u05E8\u05D1\u05E0\u05D5\u05EA':1,'\u05D4\u05E8\u05D1':1,'\u05E8\u05D1':1,
    '\u05DB\u05E9\u05E8\u05D5\u05EA':1,'\u05D4\u05DB\u05E9\u05E8\u05D5\u05EA':1,
    '\u05DE\u05D5\u05E2\u05E6\u05D4':1,'\u05D3\u05EA\u05D9\u05EA':1,
    '\u05D1\u05D9\u05EA':1,'\u05D3\u05D9\u05DF':1,'\u05E6\u05D3\u05E7':1,
    '\u05DC\u05E4\u05E1\u05D7':1,'\u05E4\u05E8\u05D5\u05D5\u05D4':1,
    '\u05D7\u05DC\u05D1\u05D9':1,'\u05D1\u05E9\u05E8\u05D9':1,
    '\u05D9\u05E8\u05D5\u05E9\u05DC\u05D9\u05DD':1,'\u05E7\u05D4\u05DC':1,
    '\u05E7\u05D4\u05D9\u05DC\u05EA':1,'\u05DE\u05D7\u05D6\u05D9\u05E7\u05D9':1,
    '\u05D4\u05D3\u05EA':1,'\u05D5\u05E2\u05D3':1,'\u05DC\u05DE\u05E2\u05DF':1 };
  function hebrewSkeletonToken(tok) {
    var t = String(tok || '').normalize('NFKC')
      .replace(/\u05BE/g, ' ').replace(/[\u0591-\u05C7\u05F3\u05F4"'\u2019`]/g, '')
      .replace(/[^\u05D0-\u05EA]/g, '');
    var folded = t.replace(/[\u05DA\u05DD\u05DF\u05E3\u05E5]/g, function (c) {
      return '\u05DB\u05DE\u05E0\u05E4\u05E6'['\u05DA\u05DD\u05DF\u05E3\u05E5'.indexOf(c)]; });
    if (!t || HE_GENERIC[t] || HE_GENERIC[folded]) return '';
    /* Generic prefixes glued to the next word (behashgachat-X,
       badatz-X) and the definite article on long tokens. */
    t = t.replace(/^(\u05D1\u05D4\u05E9\u05D2\u05D7\u05EA|\u05D4\u05E9\u05D2\u05D7\u05EA|\u05D4\u05D1\u05D3\u05E6|\u05D1\u05D3\u05E6|\u05D4\u05D1\u05D3\u05E6|\u05D1\u05D3\u05E6)(?=.{3,})/, '');
    if (t.length >= 5 && t.charAt(0) === '\u05D4') t = t.slice(1);
    if (!t || HE_GENERIC[t]) return '';
    return t.split('').map(function (c) { return HE_SKELETON_MAP[c] || c; }).join('');
  }
  function hebrewSignatureTokens(text) {
    var seen = {}, out = [];
    String(text || '').normalize('NFKC').replace(/\u05BE/g, ' ')
      .split(/[^\u0590-\u05FF]+/).forEach(function (raw) {
        var sk = hebrewSkeletonToken(raw);
        /* Signature = distinctive skeleton, >=3 letters. Two-letter
           fragments (oz, har) collide across unrelated bodies. */
        if (sk.length >= 3 && !seen[sk]) { seen[sk] = 1; out.push(sk); }
      });
    return out;
  }
  /* Rank entries by shared skeleton signature tokens. Returns only
     entries sharing >=2; result carries NO verdict/identification
     field by design -- picker narrowing only, never solo green. */
  function rankHebrewSkeleton(text, entries, limit) {
    var sig = hebrewSignatureTokens(text);
    if (sig.length < 2) return [];
    var sigSet = {}; sig.forEach(function (t) { sigSet[t] = 1; });
    return (entries || []).map(function (entry, idx) {
      var fields = [entry && entry.symbol, entry && entry.name, entry && entry.agency]
        .concat((entry && entry.aliases) || [], (entry && entry.sealKeys) || [])
        .filter(Boolean).join(' ');
      var shared = hebrewSignatureTokens(fields)
        .filter(function (t) { return sigSet[t]; });
      return { entry: entry, shared: shared, sharedCount: shared.length, idx: idx };
    }).filter(function (r) { return r.sharedCount >= 2; })
      .sort(function (a, b) { return b.sharedCount - a.sharedCount || a.idx - b.idx; })
      .slice(0, limit || 4)
      .map(function (r) { return { entry: r.entry, shared: r.shared,
        sharedCount: r.sharedCount, basis: 'hebrew-skeleton-picker-only' }; });
  }

  /* ---- v183 garble-alias picker expansion (third-roadmap ws1) ----
     Reader garbles (heart-K read as circled K, MK as M/OK, triangle
     with K dropped, Hebrew ring text mangled...) sometimes leave the
     true body out of the symbol picker. These general confusion
     classes (mined from the v178 known-status triage, 76 failures;
     evidence counts in comments) may ADD picker tiles only:
     expandGarblePicker returns no verdict, every addition is
     pickerOnly/canGreen:false, existing candidates are never
     removed/reordered/downgraded, an asserted seal gets no expansion
     (neighbours return as verifyCandidates for crop-verify), and
     additions cap at +2 / picker size 8. The user's symbol tap is
     the identification; a garble match never asserts or greens.
     Agency strings are exact data names so tiles resolve to seal
     images; unresolved/no-image names drop at tile resolution. */
  function garbleLetters(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function garbleHebrewNorm(s) {
    var fin = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
    return String(s || '').replace(/[\u0591-\u05C7]/g, '')
      .replace(/["'״׳.,;:()\-–—\/\\|]/g, ' ')
      .replace(/[ךםןףץ]/g, function (c) { return fin[c]; })
      .replace(/\s+/g, ' ').trim();
  }
  function garbleLev(a, b) {
    var prev = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      var cur = [i];
      for (j = 1; j <= b.length; j++)
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  function garbleHebrewToken(hebrew, token) {
    var want = garbleHebrewNorm(token);
    if (!want) return false;
    var tol = want.length >= 5 ? 2 : 1;
    return garbleHebrewNorm(hebrew).split(' ').some(function (tok) {
      return tok && Math.abs(tok.length - want.length) <= tol && garbleLev(tok, want) <= tol;
    });
  }
  function garbleAgencyKey(name) {
    return String(name || '').toLowerCase().replace(/\(.*?\)/g, '')
      .replace(/[^a-z0-9\u05D0-\u05EA]+/g, ' ').trim();
  }
  function garbleSameAgency(a, b) {
    var ka = garbleAgencyKey(a), kb = garbleAgencyKey(b);
    if (ka === kb) return true;
    var short = ka.length <= kb.length ? ka : kb;
    var long = ka.length <= kb.length ? kb : ka;
    return short.length >= 6 && long.indexOf(short + ' ') === 0;
  }
  var GARBLE_RULES = [
    /* heart-K read as circled K (evidence 3; asserted OK twice) */
    { id: 'heart-k-as-circled-k', match: function (t) { return t.letters === 'K' && t.shape.indexOf('circle') === 0; },
      candidates: ['Kehilla Kosher Heart K Igud Hakashrus of Los Angeles'] },
    /* lined-K / star-K read as box-K (evidence 1+1). The K-pareve
       lined mark has no image-bearing row, so no tile for it. */
    { id: 'lined-or-star-k-as-box-k', match: function (t) { return t.letters === 'K' && t.shape === 'box'; },
      candidates: ['Star-K Kosher Certification', 'Truly Kosher Certification - TK Kosher'] },
    { id: 'star-without-k', match: function (t) { return t.shape === 'star' && t.letters !== 'K'; },
      candidates: ['Star-K Kosher Certification'] },
    /* triangle K dropped / read as C (evidence 4) */
    { id: 'triangle-without-k', match: function (t) { return t.shape === 'triangle' && t.letters !== 'K' && t.letters !== 'CRC'; },
      candidates: ['Triangle K', 'cRc Chicago Rabbinical Council'] },
    { id: 'crc-triangle', match: function (t) { return t.letters === 'CRC' && t.shape === 'triangle'; },
      candidates: ['cRc Chicago Rabbinical Council'] },
    /* CRC oval: Brooklyn vs Chicago genuine collision (evidence 1) */
    { id: 'crc-oval', match: function (t) { return (t.letters === 'CRC' || t.printed === 'CRC') && t.shape === 'oval'; },
      candidates: ["Beth Din Hameyuchud L'inyonei Kashrus", 'cRc Chicago Rabbinical Council'] },
    /* MK read as bare M or OK (evidence 3) */
    { id: 'mk-as-m-or-ok', match: function (t) { return (t.letters === 'M' || t.letters === 'OK') && (t.shape.indexOf('circle') === 0 || t.shape === 'box'); },
      candidates: ['Vaad Hair of Montreal', 'MK', 'Manchester Beis Din', 'United Mehadrin Kosher'] },
    /* KSA read as KS (evidence 1) */
    { id: 'ksa-as-ks', match: function (t) { return t.letters === 'KS' && ['box', 'scroll', 'other'].indexOf(t.shape) >= 0; },
      candidates: ['Kosher Supervision of America', 'KS — Soloveichik Rabbinic Supervision'] },
    /* OU-D/P read as bare designation letter in a circle (evidence 3) */
    { id: 'ou-designation-only', match: function (t) { return ['D', 'P', 'M'].indexOf(t.letters) >= 0 && t.shape.indexOf('circle') === 0; },
      candidates: ['Orthodox Union', 'OK Kosher Certification'] },
    /* UMK oval, letters missed, generic Hebrew only (evidence 1) */
    { id: 'umk-oval-generic-hebrew', match: function (t) { return t.shape === 'oval' && !t.letters && garbleHebrewToken(t.hebrew, 'כשר'); },
      candidates: ['United Mehadrin Kosher', 'Vaad Hair of Montreal'] },
    /* KM-family with a garbled extra letter (evidence 1; the one
       picker row missing its correct agency in triage) */
    { id: 'kmd-km-family', match: function (t) { return t.letters === 'KMD' || (t.letters.indexOf('KM') === 0 && t.letters.length > 2); },
      candidates: ['Kosher Miami Dade Vaad', 'KM (Kosher Michigan)', 'Kosher Mendoza'] },
    /* generic KOSHER only in double-wall circle (evidence 1) */
    { id: 'generic-kosher-double-wall', match: function (t) { return !t.letters && t.printed === 'KOSHER' && t.shape === 'circle-double-wall'; },
      candidates: ['Beth Din Minchas Chinuch', 'Rabbi Meshulam Natan Spiegel'] },
    /* empty-letter circle, unreadable (evidence 3; Star-K added
       v183 — two cached Star-K photos transcribed as empty circles,
       and the rescue picker must contain the true seal) */
    { id: 'empty-circle-unreadable', match: function (t) { return !t.letters && !t.hebrew && t.shape.indexOf('circle') === 0; },
      candidates: ['OK Kosher Certification', 'Kehilla Kosher Heart K Igud Hakashrus of Los Angeles', 'Orthodox Union', 'Star-K Kosher Certification'] },
    /* KD read for KM (evidence 1: KD box, expected KM; one more KD
       oval unknown) — KM-family tiles only, picker-only */
    { id: 'kd-as-km', match: function (t) { return t.letters === 'KD'; },
      candidates: ['Kosher Miami Dade Vaad', 'KM (Kosher Michigan)', 'Kosher Mendoza'] },
    /* Star-K Hebrew ring garbled, Baltimore mangled (evidence 2) */
    { id: 'stark-hebrew-ring-garble', match: function (t) {
        return garbleHebrewToken(t.hebrew, 'הכשרות')
          && (garbleHebrewToken(t.hebrew, 'בלטימור') || /לטימא|לטימו/.test(garbleHebrewNorm(t.hebrew))); },
      candidates: ['Star-K Kosher Certification'] },
    /* garbled בד"ץ token, no letters (evidence 1) */
    { id: 'badatz-hebrew-garble', match: function (t) { return !t.letters && garbleHebrewToken(t.hebrew, 'בדצ'); },
      candidates: ['Badatz Beit Yosef'] }
  ];
  function expandGarblePicker(opts) {
    var o = opts || {};
    var tr = o.transcription || {};
    var t = { letters: garbleLetters(tr.letters),
      shape: String(tr.shape || '').toLowerCase().trim(),
      printed: garbleLetters(tr.printed),
      hebrew: String(tr.hebrew || '') };
    var existing = Array.isArray(o.existingCandidates) ? o.existingCandidates : [];
    var asserted = o.assertedAgency || null;
    /* v184 printed non-agency marks: a circled M whose own printed
       text says MEHADRIN (glatt-meat brand, cached x4) or IFANCA
       (halal certifier, cached x2) is not a garbled MK/OU seal, yet
       mk-as-m-or-ok + ou-designation-only tiled Montreal/Manchester/
       UMK/OU/OK for it. Printed brand/halal wording suppresses
       garble additions only — exact/template candidates and any
       asserted verdict are untouched. TH/DH/Q audited v184: no
       catalog body (DH = Basil Hayden brand monogram; TH box
       monogram and Q kaf-in-circle are unknown bodies, cached
       expected not-recommended) — deliberately no garble rule. */
    if (/IFANCA|MEHADRIN/.test(t.printed))
      return { verdict: null, expansion: [], verifyCandidates: [],
        matchedRules: ['printed-non-agency-mark'] };
    var maxAdd = Number.isFinite(o.maxAdditions) ? o.maxAdditions : 2;
    var maxSize = Number.isFinite(o.maxPickerSize) ? o.maxPickerSize : 8;
    var matched = GARBLE_RULES.filter(function (r) {
      try { return r.match(t); } catch (e) { return false; }
    });
    var seen = existing.slice();
    if (asserted) seen.push(asserted);
    var additions = [];
    matched.forEach(function (rule) {
      rule.candidates.forEach(function (agency) {
        if (seen.some(function (s) { return garbleSameAgency(s, agency); })) return;
        if (additions.some(function (a) { return garbleSameAgency(a.agency, agency); })) return;
        additions.push({ agency: agency, ruleId: rule.id, pickerOnly: true, canGreen: false });
      });
    });
    var capped = additions.slice(0, Math.max(0, Math.min(maxAdd, maxSize - existing.length)))
      .map(function (a, i) { a.rank = existing.length + i + 1; return a; });
    return { verdict: null,
      expansion: asserted ? [] : capped,
      verifyCandidates: asserted ? capped : [],
      matchedRules: matched.map(function (r) { return r.id; }) };
  }

  var api = { normalize: normalize, tokens: tokens, matchAgencies: matchAgencies, answersForAgency: answersForAgency, confidence: confidence, searchWords: searchWords, searchAnswers: searchAnswers, searchSymbols: searchSymbols, hebrewSkeletonToken: hebrewSkeletonToken, hebrewSignatureTokens: hebrewSignatureTokens, rankHebrewSkeleton: rankHebrewSkeleton, expandGarblePicker: expandGarblePicker, GARBLE_RULES: GARBLE_RULES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KosherMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
