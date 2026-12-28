/* E-number / additives guide (pre-publish Dec 21, 2026).
   Sourced, searchable, display-only: this file never decides a scan
   verdict. Every status is stated per source with its date and link;
   where sources differ, both are shown. An E-number not in this guide
   is NOT thereby kosher and NOT thereby not kosher — the guide covers
   the additives the sources below flag as problematic/questionable,
   plus a few they discuss individually. A reliable symbol on the
   package governs; ingredient reading alone does not settle equipment,
   source, or supervision. Year-round only; Pesach needs its own check.

   Sources:
   - KLBD "Problematic E numbers", Kosher Nosh Guide summer 2025
     (UK market). The printed list ends "...E542 E570 E572 E144" —
     the last code is truncated in print; KLBD's earlier list
     (quoted 2014) ends E1441, so E1441 is shown with that caveat
     and E144 is NOT listed as problematic.
   - OU consumer articles on colorants and emulsifiers (undated
     pages, checked Dec 21, 2026).
   - STAR-K "The Secret Ingredient" (Spring 2012) and STAR-K OTC
     medicine-list explanation (medicine scope, labelled as such).
   - cRc consumer pages: Questionable Additives list, Carmine,
     Glycerin (2023), Color (2023), Shellac (2023). */
(function (root) {
  'use strict';
  var SOURCES = {
    'KLBD': { label: 'KLBD Kosher Nosh Guide — Problematic E numbers', date: 'summer 2025 (UK market)', url: 'https://kosher.org.uk/assets/uploads/2025/07/Kosher-Nosh-Guide-2025_Web.pdf' },
    'KLBD-2014': { label: 'KLBD problematic E-numbers list (as quoted 2014)', date: 'Mar 18, 2014', url: 'https://yeahthatskosher.com/2014/03/are-soda-other-soft-drinks-from-europe-kosher/' },
    'OU-colors': { label: 'OU — Color Additives and Kashrus', date: 'undated, checked Dec 21, 2026', url: 'https://oukosher.org/blog/consumer-kosher/color-additives-kashrus/' },
    'OU-emulsifiers': { label: 'OU — Emulsifiers and Their Use in Kosher Food Production', date: 'undated, checked Dec 21, 2026', url: 'https://oukosher.org/blog/consumer-kosher/emulsifiers/' },
    'STAR-K': { label: 'STAR-K — The Secret Ingredient', date: 'Spring 2012, checked Dec 21, 2026', url: 'https://www.star-k.org/articles/kashrus-kurrents/565/the-secret-ingredient/' },
    'STAR-K-medicine': { label: 'STAR-K OTC medicine list explanation (medicine scope)', date: 'checked Dec 21, 2026', url: 'https://www.star-k.org/articles/articles/medicine/1533/medicine-list-explanation/' },
    'cRc': { label: 'cRc — Questionable Additives / Food Products & Ingredients', date: 'checked Dec 21, 2026', url: 'https://consumer.crckosher.org/consumer/food/' },
    'cRc-glycerin': { label: 'cRc — Glycerin', date: 'July 21, 2023', url: 'https://consumer.crckosher.org/publications/glycerin/' },
    'cRc-color': { label: 'cRc — Color', date: 'Dec 8, 2023', url: 'https://consumer.crckosher.org/publications/color/' },
    'cRc-shellac': { label: 'cRc — Shellac', date: 'Oct 20, 2023', url: 'https://consumer.crckosher.org/publications/shellac/' },
    'cRc-agencies': { label: 'cRc — Understanding the Reliability of Kosher Agencies', date: 'checked Dec 21, 2026', url: 'https://consumer.crckosher.org/publications/understanding-the-reliability-of-kosher-agencies/' }
  };
  /* status codes: not-kosher | needs-certification | problematic |
     questionable | permitted-note. Wording is per-source in `note`;
     the code only drives the badge, never a verdict. */
  var P = 'problematic', N = 'needs-certification';
  function klbd(note) { return { source: 'KLBD', status: P, note: note || 'On KLBD’s problematic E-numbers list — do not rely on it without a reliable hechsher / approved source.' }; }
  var ITEMS = [
    { code: 'E120', name: 'Carmine / cochineal / carminic acid', aliases: 'cochineal extract natural red 4 crimson lake CI 75470', statuses: [
      { source: 'KLBD', status: 'not-kosher', note: 'Problematic list; KLBD (2014) calls it the only non-permitted colour, derived from the cochineal beetle.' },
      { source: 'OU-colors', status: 'not-kosher', note: 'OU considers cochineal extract and carmine non-kosher.' },
      { source: 'STAR-K', status: 'not-kosher', note: 'Major kashrus agencies do not consider cochineal or carmine a kosher colorant.' },
      { source: 'cRc', status: 'not-kosher', note: 'Not kosher — the colour is produced from a bug.' },
      { source: 'cRc-agencies', status: 'questionable', note: 'Conflict noted: cRc says carmine (and gelatin) are leniencies some rely on; cRc itself rules carmine not kosher. Ask your rabbi.' } ] },
    { code: 'E163', name: 'Anthocyanins (incl. grape-skin extract / enocianina)', aliases: 'enocianina eno grape skin extract', statuses: [
      { source: 'cRc-color', status: N, note: 'Grape-skin extract (enocianina, E-163) is stam yayin unless specially made under hashgachah. Other anthocyanin sources differ — source matters.' } ] },
    { code: 'E330', name: 'Citric acid (citrates)', aliases: 'citrates', statuses: [
      { source: 'cRc', status: 'questionable', note: 'On cRc’s questionable-additives list (“citrates (e.g. citric acid, sodium citrate)”): certification required for food containing citrates.' } ] },
    /* E331–E333 are the citrate salts of the same cRc class entry
       (v178 ws5): before, a label reading E331/sodium citrate —
       cRc's own example — got "not in this guide", which read as
       unflagged. Names are the standard E-number identities; the
       status is cRc's class wording, no new ruling. */
    { code: 'E331', name: 'Sodium citrates', aliases: 'sodium citrate citrates', statuses: [
      { source: 'cRc', status: 'questionable', note: 'Citrates are on cRc’s questionable-additives list (“citrates (e.g. citric acid, sodium citrate)”): certification required.' } ] },
    { code: 'E332', name: 'Potassium citrates', aliases: 'potassium citrate citrates', statuses: [
      { source: 'cRc', status: 'questionable', note: 'Citrates are on cRc’s questionable-additives list: certification required.' } ] },
    { code: 'E333', name: 'Calcium citrates', aliases: 'calcium citrate citrates', statuses: [
      { source: 'cRc', status: 'questionable', note: 'Citrates are on cRc’s questionable-additives list: certification required.' } ] },
    { code: 'E414', name: 'Gum arabic / acacia gum', aliases: 'acacia gum', statuses: [
      { source: 'cRc', status: 'questionable', note: 'On cRc’s questionable-additives list: certification required.' } ] },
    { code: 'E415', name: 'Xanthan gum', aliases: '', statuses: [
      { source: 'cRc', status: 'questionable', note: 'On cRc’s questionable-additives list: certification required.' } ] },
    { code: 'E422', name: 'Glycerol / glycerin', aliases: 'glycerine vegetable glycerin', statuses: [
      klbd('Problematic: obtained commercially from oils and fats, which may be animal-derived.'),
      { source: 'OU-emulsifiers', status: N, note: 'Glycerin may come from animal fat, petroleum or vegetable oil; its kosher status is critical and needs supervision.' },
      { source: 'STAR-K', status: N, note: 'Very kosher-sensitive; animal, vegetable and synthetic versions are indistinguishable. Requires reliable certification.' },
      { source: 'cRc-glycerin', status: N, note: 'Food containing glycerin is kosher-sensitive and should only be eaten with a reputable hashgachah.' } ] },
    { code: 'E430', name: 'Polyoxyethylene (8) stearate', aliases: '', statuses: [klbd()] },
    { code: 'E431', name: 'Polyoxyethylene (40) stearate', aliases: '', statuses: [klbd()] },
    { code: 'E432', name: 'Polysorbate 20', aliases: 'polyoxyethylene sorbitan monolaurate', statuses: [klbd(),
      { source: 'cRc', status: N, note: 'Polysorbates are on cRc’s questionable-additives list: certification required.' },
      { source: 'STAR-K-medicine', status: 'questionable', note: 'Medicine scope: uncertified products with polysorbates were excluded from STAR-K’s OTC list unless confirmed batel.' } ] },
    { code: 'E433', name: 'Polysorbate 80', aliases: 'polyoxyethylene sorbitan monooleate', statuses: [klbd(),
      { source: 'cRc', status: N, note: 'Polysorbates: certification required (cRc questionable additives).' },
      { source: 'STAR-K-medicine', status: 'questionable', note: 'Medicine scope: see E432.' } ] },
    { code: 'E434', name: 'Polysorbate 40', aliases: 'polyoxyethylene sorbitan monopalmitate', statuses: [klbd(),
      { source: 'cRc', status: N, note: 'Polysorbates: certification required (cRc questionable additives).' } ] },
    { code: 'E435', name: 'Polysorbate 60', aliases: 'polyoxyethylene sorbitan monostearate', statuses: [klbd(),
      { source: 'cRc', status: N, note: 'Polysorbates: certification required (cRc questionable additives).' },
      { source: 'STAR-K-medicine', status: 'questionable', note: 'Medicine scope: see E432.' } ] },
    { code: 'E436', name: 'Polysorbate 65', aliases: 'polyoxyethylene sorbitan tristearate', statuses: [klbd(),
      { source: 'cRc', status: N, note: 'Polysorbates: certification required (cRc questionable additives).' } ] },
    { code: 'E441', name: 'Gelatine / gelatin', aliases: 'gelatin kosher gelatin k-gelatin collagen', statuses: [
      klbd('Problematic: may be animal-derived; avoid unless rabbinically approved.'),
      { source: 'STAR-K', status: N, note: 'Requires very reliable certification; “kosher gelatin” wording alone is not enough — the product must bear reliable certification.' },
      { source: 'cRc', status: N, note: 'Gelatin is on cRc’s questionable-additives list: certification required.' },
      { source: 'cRc-agencies', status: 'questionable', note: 'Conflict noted: cRc says gelatin (and carmine) are leniencies some rely on. Ask your rabbi; do not assume.' } ] },
    { code: 'E442', name: 'Ammonium phosphatides', aliases: '', statuses: [klbd()] },
    { code: 'E470', name: 'Salts of fatty acids (group)', aliases: '', statuses: [klbd('Problematic: fatty-acid derived; source may be animal.')] },
    { code: 'E470a', name: 'Sodium, potassium and calcium salts of fatty acids', aliases: '', statuses: [klbd()] },
    { code: 'E470b', name: 'Magnesium salts of fatty acids', aliases: '', statuses: [klbd()] },
    { code: 'E471', name: 'Mono- and diglycerides of fatty acids', aliases: 'mono and diglycerides monoglycerides diglycerides', statuses: [
      klbd('Problematic: emulsifier derived from fatty acids, which could be of animal origin.'),
      { source: 'OU-emulsifiers', status: N, note: 'Highly sensitive; requires supervision. Its presence signals kosher supervision is definitely required.' },
      { source: 'STAR-K', status: N, note: 'Can be kosher or non-kosher; requires reliable certification.' } ] },
    { code: 'E472a', name: 'Acetic acid esters of mono- and diglycerides', aliases: '', statuses: [klbd()] },
    { code: 'E472b', name: 'Lactic acid esters of mono- and diglycerides', aliases: 'lactylated mono diglycerides', statuses: [klbd(),
      { source: 'OU-emulsifiers', status: N, note: 'Lactylated mono- and diglycerides require optimal kosher control.' } ] },
    { code: 'E472c', name: 'Citric acid esters of mono- and diglycerides', aliases: '', statuses: [klbd()] },
    { code: 'E472d', name: 'Tartaric acid esters of mono- and diglycerides', aliases: '', statuses: [klbd()] },
    { code: 'E472e', name: 'Mono- and diacetyl tartaric acid esters (DATEM)', aliases: 'DATEM', statuses: [klbd()] },
    { code: 'E472f', name: 'Mixed acetic and tartaric acid esters', aliases: '', statuses: [klbd()] },
    { code: 'E473', name: 'Sucrose esters of fatty acids', aliases: '', statuses: [klbd()] },
    { code: 'E474', name: 'Sucroglycerides', aliases: '', statuses: [klbd()] },
    { code: 'E475', name: 'Polyglycerol esters of fatty acids', aliases: '', statuses: [klbd(),
      { source: 'OU-emulsifiers', status: N, note: 'Polyglycerol esters of fatty acids require optimal kosher control.' } ] },
    { code: 'E476', name: 'Polyglycerol polyricinoleate (PGPR)', aliases: 'PGPR', statuses: [klbd()] },
    { code: 'E477', name: 'Propylene glycol esters of fatty acids', aliases: '', statuses: [klbd()] },
    { code: 'E479b', name: 'Thermally oxidised soya bean oil with mono- and diglycerides', aliases: 'oxidized soybean oil', statuses: [klbd()] },
    { code: 'E481', name: 'Sodium stearoyl lactylate', aliases: 'sodium stearoyl-2-lactylate SSL', statuses: [klbd(),
      { source: 'OU-emulsifiers', status: N, note: 'Sodium stearoyl lactylate requires optimal kosher control.' } ] },
    { code: 'E482', name: 'Calcium stearoyl lactylate', aliases: '', statuses: [klbd()] },
    { code: 'E483', name: 'Stearyl tartrate', aliases: '', statuses: [klbd()] },
    /* No STAR-K-medicine status here (v178 ws5): that source names
       sorbitan monolaurate — E493, not this E491 monostearate.
       Attributing it to E491 overstated the source. */
    { code: 'E491', name: 'Sorbitan monostearate', aliases: '', statuses: [klbd()] },
    { code: 'E492', name: 'Sorbitan tristearate', aliases: '', statuses: [klbd()] },
    { code: 'E493', name: 'Sorbitan monolaurate', aliases: '', statuses: [klbd(),
      { source: 'STAR-K-medicine', status: 'questionable', note: 'Medicine scope: excluded from STAR-K OTC list uncertified unless confirmed batel.' } ] },
    { code: 'E494', name: 'Sorbitan monooleate', aliases: '', statuses: [klbd()] },
    { code: 'E495', name: 'Sorbitan monopalmitate', aliases: '', statuses: [klbd()] },
    { code: 'E542', name: 'Edible bone phosphate', aliases: 'bone phosphate', statuses: [
      klbd('Problematic: degreased steam extract of animal bones.'),
      { source: 'KLBD-2014', status: P, note: 'Listed problematic; animal-bone derived.' } ] },
    { code: 'E570', name: 'Stearic acid', aliases: 'stearates', statuses: [
      klbd('Problematic: fatty acid found in animal fats and vegetable oils — source matters.'),
      { source: 'cRc', status: N, note: 'Stearates (e.g. stearic acid, magnesium stearate): certification required (cRc questionable additives).' },
      { source: 'STAR-K-medicine', status: 'questionable', note: 'Medicine scope: stearates often animal-derived, commonly batel in tablets — food use is a different question.' } ] },
    { code: 'E572', name: 'Magnesium stearate', aliases: 'stearates', statuses: [
      klbd('Problematic: prepared from commercial stearic acid — source matters.'),
      { source: 'cRc', status: N, note: 'Stearates: certification required (cRc questionable additives).' },
      { source: 'STAR-K-medicine', status: 'questionable', note: 'Medicine scope: see E570.' } ] },
    { code: 'E904', name: 'Shellac / confectioner’s glaze', aliases: 'confectioners glaze resinous glaze', statuses: [
      { source: 'cRc-shellac', status: 'permitted-note', note: 'Conflict shown: shellac is an insect secretion, but cRc reports Iggeros Moshe permits it (inedible byproduct) and US national hashgachos certify products containing it. Communities differ — ask your rabbi.' } ] },
    { code: 'E951', name: 'Aspartame', aliases: '', statuses: [
      { source: 'cRc', status: 'questionable', note: 'On cRc’s questionable-additives list: certification required for food containing it.' } ] },
    { code: 'E1441', name: 'Hydroxypropyl distarch glycerol (modified starch)', aliases: '', statuses: [
      { source: 'KLBD-2014', status: P, note: 'On KLBD’s earlier problematic list (emulsifiers/stabilisers from fatty acids). KLBD summer 2025 prints the last code truncated as “E144” — read here as E1441 per the earlier list; E144 itself is not listed. Confirm with KLBD if it matters.' } ] }
  ];
  function normCode(q) {
    /* Accept label spellings: "E471", "E-471", "INS 471", "471,".
       A bare 2-digit fragment ("E47") is a family prefix, handled in
       search(); normCode itself only returns complete codes. */
    var t = String(q || '').toUpperCase().trim()
      .replace(/^INS[\s-]*/, '').replace(/^E[\s-]+(?=\d)/, 'E')
      .replace(/[\s.,;:()]/g, '');
    var m = t.match(/^E?(\d{3,4})([A-F])?$/);
    return m ? 'E' + m[1] + (m[2] ? m[2].toLowerCase() : '') : '';
  }
  function search(q) {
    var raw = String(q || '').trim();
    if (!raw) return ITEMS.slice();
    /* Pasted label fragment with several codes ("E471/E472a",
       "INS 471, E1441"): return the union of each code's exact/
       family matches. A code with no entry contributes nothing —
       absence stays absence, it never borrows a neighbour's ruling
       (single-code path below keeps the E144 != E1441 rule). */
    var codeHits = raw.toUpperCase().match(/\b(?:INS[\s-]?|E[\s-]?)(\d{3,4})([A-F])?\b/g);
    /* Bare-code paste ("471, 472a"): only when the whole string is
       codes + separators, so a stray number in prose is not a code. */
    if ((!codeHits || !codeHits.length) &&
        /^[\dA-Fa-f\s,;/+&()-]+$/.test(raw) && /\d{3,4}/.test(raw))
      codeHits = raw.toUpperCase().match(/\b(\d{3,4})([A-F])?\b/g);
    if (codeHits && codeHits.length) {
      /* Union of code hits plus any name words in the same paste
         ("E471, glycerin"): before, one code + a name returned []
         because the whole string was neither a code nor all-words. */
      var rest = raw.toUpperCase();
      codeHits.forEach(function (hit) { rest = rest.replace(hit, ' '); });
      var hasWords = /[A-Z]{3,}/.test(rest.replace(/\bINS\b/g, ' '));
      if (codeHits.length > 1 || hasWords) {
        var seen = {}, out = [];
        var add = function (i) {
          if (!seen[i.code]) { seen[i.code] = 1; out.push(i); } };
        codeHits.forEach(function (hit) { search(hit).forEach(add); });
        if (hasWords) search(rest.toLowerCase()).forEach(add);
        return out;
      }
    }
    var code = normCode(raw) || (codeHits && codeHits.length ? normCode(codeHits[0]) : '');
    if (code) {
      var exact = ITEMS.filter(function (i) { return i.code === code; });
      /* Exact code plus its letter variants (E470 -> E470/E470a/E470b;
         E472 has no bare entry, so the letter family shows). */
      var fam = ITEMS.filter(function (i) {
        return i.code.indexOf(code) === 0 && /^[a-f]?$/.test(i.code.slice(code.length));
      });
      if (exact.length || fam.length) return fam.length ? fam : exact;
      /* A complete 3/4-digit code with no entry (E144, E322, E407)
         must NOT prefix-match a longer code: E144 is not E1441 and
         is explicitly not listed as problematic. Absence is shown
         as absence, never as a neighbouring code's ruling. */
      return [];
    }
    /* Incomplete fragment (E4, E47): family browse only. */
    var frag = raw.toUpperCase().replace(/^INS[\s-]*/, '').replace(/[\s-]/g, '');
    if (/^E?\d{1,2}$/.test(frag)) {
      var prefix = 'E' + frag.replace(/^E/, '');
      return ITEMS.filter(function (i) { return i.code.indexOf(prefix) === 0; });
    }
    /* FD&C dyes are synthetic; none is in the guide. */
    if (/\bF?D\s*(?:&|and)\s*C\b/i.test(raw)) return [];
    /* A word with a digit is a dye or type number and must match whole:
       "red 40" is not "natural red 4". */
    var words = raw.toLowerCase().split(/[^a-z0-9]+/).filter(function (w) {
      return /\d/.test(w) || w.length > 2 && ['the','and','for','kosher','is','it'].indexOf(w) < 0;
    });
    if (!words.length) return [];
    /* Token-prefix, not substring: partial typing still works
       ("glycer" -> glycerides, "polysor" -> polysorbate) but a
       different additive whose name merely contains the query
       must not answer for it — "sorbate" returned the
       polysorbates (E432-E436, not sorbates) and "ins" returned
       E163 via "anthocyanins". */
    return ITEMS.filter(function (i) {
      var toks = (i.code + ' ' + i.name + ' ' + (i.aliases || ''))
        .toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
      return words.every(function (w) {
        return toks.some(function (tok) { return /\d/.test(w) ? tok === w : tok.indexOf(w) === 0; });
      });
    });
  }
  /* Codes explicitly typed that have NO guide entry. A pasted
     fragment ("E471, E322") returns the E471 match; without this
     the E322 absence is silent and the paste reads as fully
     checked. Family codes with entries (E472 -> E472a-f) are not
     missing; absence is still not a ruling either way. */
  function missingCodes(q) {
    var raw = String(q || '').trim();
    if (!raw) return [];
    var hits = raw.toUpperCase().match(/\b(?:INS[\s-]?|E[\s-]?)(\d{3,4})([A-F])?\b/g);
    if ((!hits || !hits.length) &&
        /^[\dA-Fa-f\s,;/+&()-]+$/.test(raw) && /\d{3,4}/.test(raw))
      hits = raw.toUpperCase().match(/\b(\d{3,4})([A-F])?\b/g);
    if (!hits) return [];
    var seen = {}, out = [];
    hits.forEach(function (hit) {
      var code = normCode(hit);
      if (code && !seen[code] && !search(hit).length) {
        seen[code] = 1; out.push(code);
      }
    });
    return out;
  }
  root.KosherENumbers = { sources: SOURCES, items: ITEMS, search: search,
    normCode: normCode, missingCodes: missingCodes };
})(typeof window !== 'undefined' ? window : globalThis);
