/* verdict.mjs — single pure derivation + gate logic for Is It Kosher?
   (v126). The vision model only TRANSCRIBES a seal (letters, shape,
   marks, printed/Hebrew wording, bbox); everything that decides what
   that transcription means lives here or in the client's classifier,
   never in the prompt. No agency directory is sent to the model and
   no self-reported model confidence exists in the schema, so no gate
   can read one. Imported by scan.mjs (server) and by the unit tests;
   the client mirrors the gate flags (agreement / reference /
   hebrewDominant) that the server stamps on each symbol and renders
   the decision those flags allow — a green requires agreement. */
export const capStr = (v, n) => typeof v === 'string'
  ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, n) : '';

/* Seal vs modifier separation (Sholom Dec 20): the seal is ONLY the
   emblem + agency wording inside it. Extra product-status info
   printed under/around it — Kosher for Passover / כשר לפסח, dairy /
   חלבי, meat / בשרי, pareve / פרווה, mevushal, cholov/pas/bishul
   Yisroel, a lone P/D/M beside it — is NOT part of the seal and must
   never be read as a different seal/agency. Split identity wording
   from modifier wording once, here; identity derivation reads only
   the seal part, designation logic reads the modifier part. */
const MODIFIER_PHRASES = [
  /not\s+(?:kosher\s+)?for\s+(?:passover|pesach)/gi,
  /kosher\s+for\s+(?:passover|pesach)/gi,
  /kosher\s+l'?pesach/gi, /\bfor\s+(?:passover|pesach)\b/gi,
  /\b(?:passover|pesach)\b/gi,
  /\bnot\s+mevushal\b/gi, /\bmevushal\b/gi,
  /\b(?:cholov|chalav|chalev)\s+(?:yisroel|yisrael)\b/gi,
  /\b(?:pas|pat)[\s-]+(?:yisroel|yisrael)\b/gi,
  /\bbishul\s+(?:yisroel|yisrael)\b/gi,
  /\b(?:pareve|parve|parev)\b/gi, /\bdairy(?:\s+equipment)?\b/gi,
  /\bglatt(?:\s+kosher)?\b/gi, /\bmeat\b/gi, /\bchometz\b/gi,
  /\bkitniyot\b/gi, /\byoshon\b/gi,
  /לא\s+כולל\s+פסח/g, /אינו\s+(?:כשר\s+)?לפסח/g, /לא\s+כשר\s+לפסח/g,
  /לא\s+לפסח/g, /כשר\s+לפסח/g, /לפסח/g,
  /לא\s+מבושל/g, /מבושל/g,
  /חלב\s+ישראל/g, /פת\s+ישראל/g, /בישול\s+ישראל/g,
  /חלבי/g, /בשרי/g, /פרווה/g, /חמץ/g,
  /* v174 ws3: kitniyot + Yiddish designation = modifier (client mirror). */
  /מכיל\s+קטניות/g, /לאוכלי\s+קטניות/g, /קטניות/g,
  /פארווע|פארעווע/g, /מילכיג/g, /פליישיג/g,
  /* v144 Mendoza wine label: כשר למהדרין לכל ימות השנה כולל פסח —
     mehadrin/Pesach wording is designation, not agency identity.
     Hebrew למהדרין only: English "Mehadrin" is part of agency names
     (United Mehadrin) and must stay in seal wording. */
  /כשר\s+למהדרין/g, /למהדרין/g, /כולל\s+פסח/g, /לכל\s+ימות\s+השנה/g,
];
export function splitSealModifierText(value) {
  let seal = String(value || '').replace(/[\u0591-\u05c7]/g, '');
  const found = [];
  for (const re of MODIFIER_PHRASES) {
    seal = seal.replace(re, m => { found.push(m.trim()); return ' '; });
  }
  /* A standalone designation letter token in wording ("OU P",
     "K D") is the suffix beside the seal, not agency letters.
     Only when other identity wording remains — a lone "P" stays
     for the lone-suffix picker path. */
  const toks = seal.split(/\s+/).filter(Boolean);
  if (toks.length > 1) {
    const kept = toks.filter(t => {
      if (/^(P|D|DE|DP|D-P|M)$/i.test(t)) { found.push(t.toUpperCase()); return false; }
      return true;
    });
    if (kept.length) seal = kept.join(' ');
  }
  seal = seal.replace(/\s*[-–—,;:|/]\s*(?=$|\s)/g, ' ')
    .replace(/\s+/g, ' ').replace(/^[-–—,;:|/ ]+|[-–—,;:|/ ]+$/g, '').trim();
  const modifierText = [...new Set(found.map(x => x.replace(/\s+/g, ' ')))].join(' · ');
  return { sealText: seal, modifierText };
}
export function separateSealModifier(sym) {
  if (!sym || typeof sym !== 'object') return sym;
  const pr = splitSealModifierText(sym.printedAgencyText || '');
  const he = splitSealModifierText(sym.hebrewRaw || '');
  sym.sealPrintedText = pr.sealText;
  sym.sealHebrewText = he.sealText;
  const mods = [sym.modifierText, pr.modifierText, he.modifierText]
    .filter(Boolean).join(' · ');
  sym.modifierText = [...new Set(mods.split(/\s*·\s*/).filter(Boolean))].join(' · ').slice(0, 200);
  return sym;
}
/* v227 explicit kitniyot wording (client mirror): לאוכלי קטניות /
   מכיל קטניות and clear English equivalents only — bare קטניות
   and negated ללא/בלי/אין קטניות never trigger. */
export function explicitKitniyotText(text) {
  const s = String(text || '').replace(/[\u0591-\u05c7]/g, '');
  if (/ללא\s+קטניות|בלי\s+קטניות|אין\s+(?:בו\s+|בה\s+)?קטניות|ללא\s+חשש\s+קטניות/.test(s)
      && !/לאוכלי\s+קטניות|מכיל(?:ה)?\s+קטניות/.test(s)) return false;
  return /לאוכלי\s+קטניות|לאוכלי\s+קטנית|מכיל(?:ה)?\s+קטניות/.test(s)
    || /\bfor kitniyot eaters\b|\bkitniyot eaters only\b|\bcontains kitniyot\b/i.test(s);
}
export function sanitizeSymbol(sym) {
  if (!sym || typeof sym !== 'object' || Array.isArray(sym)) return null;
  /* Lean transcription schema (v126): the model reports only what it
     sees — letters, shape, marks, printed wording, Hebrew wording,
     adjacent designation, star points, bbox. No agency name, no
     candidates, no self-reported confidence: code derives identity
     below and gates never read a confidence field. Legacy field
     spellings are accepted so salvaged/older payloads still parse. */
  const printed = capStr(sym.printedText ?? sym.printedAgencyText, 300);
  const hebrew = capStr(sym.hebrewText ?? sym.hebrewRaw, 300);
  const out = {
    letters: capStr(sym.letters, 40),
    shape: /^[a-z-]{1,40}$/i.test(String(sym.shape || '')) ? String(sym.shape) : 'other',
    marks: capStr(sym.marks, 200),
    printedAgencyText: printed,
    adjacentText: capStr(sym.adjacent ?? sym.adjacentText, 80),
    modifierText: capStr(sym.modifierText ?? sym.modifierWording, 200),
    hebrewRaw: hebrew,
    description: capStr(sym.description, 200),
  };
  if (Array.isArray(sym.characters))
    out.characters = sym.characters.filter(c => typeof c === 'string')
      .slice(0, 12).map(c => capStr(c, 2));
  if (sym.hasHebrewText === true || /[\u0590-\u05FF]/.test(printed + ' ' + hebrew))
    out.hasHebrewText = true;
  const sp = sym.starPoints === 'other' ? 'other' : Number(sym.starPoints);
  if (sp === 'other' || sp === 0 || sp === 5 || sp === 6) out.starPoints = sp;
  const km = ['D', 'DE', 'M', 'P', 'CY', 'PY', 'BY', 'Yoshon', 'Mevushal', 'none']
    .find(k => k.toLowerCase() === String(sym.modifier ?? sym.kashrusModifier ?? '').toLowerCase());
  if (km) out.kashrusModifier = km;
  const bbox = validateBbox(sym.bbox);
  if (bbox) { out.bbox = bbox; if (bboxIsLarge(bbox)) out.bboxLarge = true; }
  else if (Array.isArray(sym.bbox) && sym.bbox.length === 4) out.bboxRejected = true;
  return separateSealModifier(out);
}
/* Bbox is native Gemini order [ymin,xmin,ymax,xmax], 0-1000.
   >25% area is usually failed localization (whole bottle) — reject,
   EXCEPT a legitimate close-up: a seal-shaped box (aspect 0.5-2.0,
   area <=64%) is kept and flagged bboxLarge. A tall/wide box
   (bottle/label shape) or >64% is still rejected. Large alone is
   never proof: agreement/reference gates still apply. */
export function validateBbox(bbox) {
  if (!Array.isArray(bbox) || bbox.length !== 4
      || !bbox.every(v => Number.isFinite(Number(v)))) return null;
  let [ymin, xmin, ymax, xmax] = bbox.map(v => Math.max(0, Math.min(1000, Number(v))));
  if (ymin > ymax) [ymin, ymax] = [ymax, ymin];
  if (xmin > xmax) [xmin, xmax] = [xmax, xmin];
  const h = ymax - ymin, w = xmax - xmin;
  if (h < 8 || w < 8) return null;
  if (h * w > 250000) {
    const aspect = w / h;
    if (h * w > 640000 || aspect < 0.5 || aspect > 2.0) return null;
  }
  return [ymin, xmin, ymax, xmax];
}
export function bboxIsLarge(bbox) {
  return Array.isArray(bbox) && bbox.length === 4
    && (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]) > 250000;
}
export function sanitizeScanOut(raw) {
  const o = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const symbols = (Array.isArray(o.symbols) ? o.symbols : [])
    .slice(0, 24).map(sanitizeSymbol).filter(Boolean);
  return {
    symbols,
    sealCount: Number.isFinite(Number(o.sealCount))
      ? Math.max(0, Math.min(24, Math.round(Number(o.sealCount)))) : symbols.length,
    product: typeof o.product === 'string' ? capStr(o.product, 200) : null,
    productType: capStr(o.productType, 200),
    hechsherRequirement: ['required', 'generally-not-required', 'depends', 'not-food']
      .includes(o.hechsherRequirement) ? o.hechsherRequirement
      : (o.hechsherRequirement == null ? undefined : 'depends'),
    requirementNote: capStr(o.requirementNote, 600),
    nonKosherSymbols: (Array.isArray(o.nonKosherSymbols) ? o.nonKosherSymbols : [])
      .slice(0, 12).filter(x => x && typeof x === 'object' && !Array.isArray(x))
      .map(x => ({ name: capStr(x.name, 120), meaning: capStr(x.meaning, 200) }))
      .filter(x => x.name),
    labelText: capStr(o.labelText, 4000),
    ingredients: capStr(o.ingredients, 4000),
    barcode: String(o.barcode == null ? '' : o.barcode).replace(/\D/g, '').slice(0, 20),
    manufacturer: capStr(o.manufacturer, 300),
  };
}
export function deriveScanOut(out, opts) {
  const mode = (opts && opts.mode) || '';
  const norm = v => String(v || '').toUpperCase().replace(/[^A-Z]/g, '');
  // Hebrew normalization: strip nikud, geresh/gershayim/quotes, punctuation.
  /* v173 Hebrew garble folds (cached-photo classes, general):
     בדיץ/בדוצ are reader garbles of בד״ץ; standalone שגחת is
     truncated בהשגחת. Folding lets named-body rules see the
     canonical token; generic בדץ alone still names nobody. */
  const normHe = v => String(v || '').replace(/[\u0591-\u05C7]/g, '').replace(/["״׳'’]/g, '').replace(/[^\u0590-\u05FFa-zA-Z ]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/בדיץ|בדוצ|בדצ/g, 'בדץ').replace(/(^| )שגחת(?= |$)/g, '$1השגחת');
  // Eda ONLY on explicit העדה החרדית in the seal itself. בד"ץ is generic;
  // בד"ץ+ירושלים greened Recanati wine (no Eda) in v85 — never again.
  const isEda = v => /העדה החרדית/.test(normHe(v)) && !/העדה החרדית הספרדית/.test(normHe(v));
  const hebrewAgency = v => { const t = normHe(v);
    if (/badatz\s+ig+ud\s+rabb[oa]nim|badatz\s+igoud\s+rabb[oa]nim|ig+ud\s+rabb[oa]nim/i.test(String(v || ''))
        || (/איגוד הרבנים/.test(t) && /ו+ע?סטהי+ם|מנצסטר|westheim|manchester/i.test(t + ' ' + String(v || ''))))
      return 'BIR Badatz Iggud Rabbonim';
    if (/מטה אשר/.test(t) || /mateh asher/i.test(String(v || ''))) return 'Rabbanut Mateh Asher';
    if (/ווייסמאנדל|וייסמנדל|וויסמנדל|נייטרא|ניוטרא/.test(t) || (/ניטרא/.test(t) && /מאנסי|מונסי|מנחם/.test(t)) || /weissmand|nitra[ -]?monsey/i.test(String(v || ''))) return 'Rabbi Menachem Meir Weissmandel';
    if (/אלמשעלי/.test(t) || (/מרום הגליל/.test(t) && /יוסף|מועצה/.test(t))) return 'Rabbi Yosef Almashali — Rabbanut Marom HaGalil (הרב יוסף אלמשעלי)';
    if (/מרום הגליל/.test(t)) return 'Rabbanut Marom HaGalil';
    if (/חוג חתם סופר/.test(t)) return 'Chug Chasam Sofer';
    if (/חתם סופר/.test(t) && /בני ברק|בב|מהדרין|בדץ/.test(t)) return 'Badatz Chatam Sofer Bnei Brak';
    if (/בית יוסף/.test(t) || (/(?:^| )ה?בדץ(?: |$)/.test(t) && /יוסף/.test(t))) return 'Badatz Beit Yosef';
    if (/ה?עדה ה?חרדית ה?ספרדית/.test(t)) return 'HaedaHacharedit Hasfaradit';
    /* Seal-local עדה חרדית with the article ה dropped in transcription
       (#65 recheck: 'עדה חרדית חלבי' asserted as DAIRY) is still the
       Eda's distinctive name; Sephardic/NY variants above win first.
       Label-text rescue (isEda) stays strict — this is seal wording. */
    if (/ה?עדה ה?חרדית/.test(t) && /נו יארק|ניו יורק/.test(t)) return 'Badatz Hachareidis of New York';
    if (/ה?עדה ה?חרדית/.test(t)) return 'Eda HaCharedith';
    /* v130 batch-60: Hebrew wording transcribed correctly but resolver
       had no alias, so named seals landed 'Hebrew seal (unconfirmed)'.
       Exact distinctive phrases only; generic בד"ץ/כשר never names. */
    if (/סקווירא/.test(t)) return 'NSK';
    if (/נירבאטור|נידבאטור/.test(t)) return 'Nirbator Beth Din / Khal Yismach Moshe Nirbator';
    /* Hisachdus Hebrew ribbon seal (Dec 21): ב"ד המיוחד לעניני כשרות /
       התאחדות הרבנים = Beth Din Hameyuchud, CRC Brooklyn — same body
       as the CRC-in-a-circle English seal beside it. המיוחד required;
       Grober's התאחדות wording below is a different entry. */
    if (/המיוחד/.test(t) && /כשרות|התאחדות|בד/.test(t))
      return "Beth Din Hameyuchud L'inyonei Kashrus";
    /* v173: התאחדות wording is Grober-for-Hisachdus (unknown),
       never Monsey Gruber (source-approved) — server previously
       routed both to Monsey. Monsey/מאנסי context = Gruber. */
    if (/גרובער|גרובר/.test(t) && /התאחדות/.test(t))
      return 'Binyamin Halevi Grober — Hisachdus HaRabbanim (בנימין הלוי גרובער)';
    if (/גרובער|גרובר/.test(t) && /מאנסי|מונסי|monsey/i.test(t + ' ' + String(v || '')))
      return 'Rabbi Binyamin Gruber (Monsey)';
    /* v193 mirror: reader garbles בנימין as בינימין (extra yud,
       cached כשר לפסח ... הרב בינימין גרובער unknown/no-tile).
       Name+גרובער without הלוי/התאחדות names Monsey Gruber
       (unknown/Check), matching client; הלוי stays picker. */
    if (/בי?נימין/.test(t) && /גרובער|גרובר/.test(t)
        && !/הלוי|התאחדות/.test(t))
      return 'Rabbi Binyamin Gruber';
    if (/אודווארי|אודוארי/.test(t) || (/קרויז/.test(t) && /שמואל|אודווארי|אודוארי/.test(t)))
      return 'Udvari Kashrut';
    /* v216: Westheim surname spelling variants (ווסטהים /
       וועסטהים / ווסטהיים beside catalog וועסטהיים) — cached
       idx 44/106/506 client asserts BIR, server picker'd.
       Surname + אשר יעקב (catalog alias הרב אשר יעקב וועסטהיים)
       or לנדאו/מיסודו/איגוד context names BIR; surname alone
       still names nobody. Naming parity only, gates ceiling. */
    if (/ו+ע?סטהי+ם/.test(t) && /אשר יעקב|לנדאו|לאנדאו|מיסודו|איגוד/.test(t)) return 'BIR Badatz Iggud Rabbonim';
    if (/מנחת חינוך|טארטיקוב|טארטיקאב|טארטיקאוו|טארטיקאו/.test(t)) return 'Beth Din Minchas Chinuch';
    if (/וויינבערג|ויינבערג|וויינברגר|ווינבערג|ווינברגר/.test(t)) return 'Rabbi Hilllel Weinberger';
    /* v199: קהלה כשר spelling variant joins קהילה (cached idx
       572 השגחה קהלה כשר was unnamed/unknown; 8 קהילה reads
       name here). כשרות excluded so Flatbush קהלה כשרות למען
       הכשרות never names Kehilla LA. Client mirror is a late
       picker-only branch for unnamed wording. */
    if (/(איגוד|אישור|איזור) הכשרות/.test(t) && /קהילה|קהלה כשר(?!ות)|לאס אנ|לוס אנ|אנדזשעלעס|אנטווערפן/.test(t)) return 'Kehilla Kosher Heart K Igud Hakashrus of Los Angeles';
    if (/מילאן|מילאנו/.test(t) && /מהדרין|גרליק|חזן|בדץ/.test(t)) return 'EU-K EuroKosher / Badatz Mehadrin Milan';
    if (/מאור הכשרות/.test(t)) return 'K-Maor / Maor Hakashrut';
    /* Local rabbinate seal wording (v160): רבנות + place is that
       city's rabbinate (unknown ruling = check, never green).
       הרבנות הראשית ירושלים is the Jerusalem rabbinate, distinct
       from הרבנות הראשית לישראל (Chief Rabbinate of Israel). */
    if (/רבנות הראשית ירושלים|הרבנות ירושלים|מועצה דתית ירושלים/.test(t)) return 'Rabbanut Jerusalem';
    if (/ה?רבנות נהריה|מועצה דתית נהריה/.test(t)) return 'Rabbanut Nahariya';
    if (/פתח[ -]?תקוה|פתח[ -]?תקווה/.test(t) && /רבנות|מועצה דתית/.test(t)) return 'Local rabbinate / religious council of Petach Tikva';
    if (/חיפה/.test(t) && /רבנות|מועצה דתית/.test(t)) return 'Local rabbinate / religious council of Haifa';
    /* v216 letterless-Hebrew parity (client asserts, server
       picker'd; naming only, all unknown/Check, gates ceiling):
       - Tel Aviv-Yafo (cached idx 549/578/609/610/637): רבנות
         wording + תל אביב + יפו; place-only תל אביב-יפו and the
         מהדרין tier wording stay unnamed here.
       - Badatz Kehilot (idx 250): exact catalog alias בדץ
         קהילות; אשדוד is the separate Ashdod entry, הקהילות
         החרדיות a different body — neither matches.
       - Chief Rabbinate import-approval marking (idx 520):
         exact באישור הרבנות הראשית לישראל alias; beside a
         named badatz the foreign certifier is the supervisor,
         so a badatz token blocks this naming.
       - Chief Rabbinate of Israel (idx 624): exact alias
         הרבנות הראשית לישראל without באישור (import marking
         above), חלק (chalak sticker) or שחיטת (overseas
         shechita) and without a named badatz (idx 639 מאושר
         beside בדץ בית יוסף stays Badatz Beit Yosef). */
    if (/תל אביב/.test(t) && /יפו/.test(t) && /רבנות/.test(t)
        && !/מהדרין/.test(t)) return 'Rabbanut Tel Aviv-Yafo';
    if (/בדץ קהילות/.test(t) && !/אשדוד/.test(t)) return 'Badatz Kehilot';
    if (/באישור הרבנות הראשית לישראל/.test(t)
        && !/בדץ|בית יוסף|חתם סופר|עדה חרדית/.test(t))
      return 'Chief Rabbinate Import Approval marking (באישור הרבנות הראשית לישראל)';
    if (/הרבנות הראשית לישראל/.test(t)
        && !/באישור|חלק|שחיטת|בדץ|בית יוסף|חתם סופר|עדה חרדית/.test(t))
      return 'Chief Rabbinate of Israel';
    /* Machzikei Hadas Edgware (Dec 21 marshmallows): circular Hebrew
       seal קהילת מחזיקי הדת עדזשווער ringed by אליעזר ליבר שנעעבאלאג.
       עדזשווער/אדג'וור (Edgware) or שנעעבאלאג (Schneebalg) is the
       distinctive token — מחזיקי הדת alone is generic (Manchester/
       Antwerp/Belz/Brussels/Vienna/Geneva all use it) and never names
       Edgware. כשר למהדרין/פרווה are modifiers, separated elsewhere. */
    /* v157 legible-unknown: distinctive surnames/places only. Eckstein
       עקשטיין spelling variant; Spiegel משולם נתן שפיגל is NOT
       Weissmandel and NOT the DB's Yaakov Yitzchok Spiegel; Holland
       printed name / לענדרלאנד is the Netherlands chief rabbinate. */
    if (/עקשטיין|אקשטיין/.test(t) && /אשר|הרב|בהשגחת/.test(t))
      return 'EKB — Rabbi Usher Anshel Eckstein (Belz)';
    if (/שפיגל|שופיגל/.test(t) && /משולם|נתן|מהדרין|בהשגחת/.test(t))
      return 'Rabbi Meshulam Natan Spiegel';
    if (/chief rabbinate of holland/i.test(String(v || ''))
        || /לענדרלאנד/.test(t)
        || (/רבנות הראשית/.test(t) && /הולנד/.test(t)))
      return 'Chief Rabbinate of the Netherlands (NIK)';
    /* v169 small-seal garbles (Shneider spread Dec 21): live reader
       transcribed the small white-on-blue seal as עדושווער, missing
       every exact spelling. Edgware's Hebrew place token garbles
       across עדזשווער/עדושווער/אדושווער/אדזשווער/עדזשוער — the
       [אע]ד[זש]…ווער skeleton with מחזיקי/קהילת context, the
       Schneebalg surname garbles, or אליעזר ליבר + מחזיקי הדת
       identify outright unknown/Check. מחזיקי הדת alone still
       never names Edgware. */
    if (/עדזשווער|עדושווער|אדושווער|אדזשווער|עדזשוער|אדגוור|אדג'וור/.test(t)
        || (/[אע]ד[זש]ו?ש?ווער/.test(t) && /מחזיקי|קהילת/.test(t))
        || (/שנעעבאלאג|שנעבאלאג|שניבלג|שנעבלג|שנעעבלג/.test(t) && /מחזיקי|אליעזר|ליבר|עדזש|עדוש|אדג/.test(t))
        || (/אליעזר/.test(t) && /ליבר|ליבער/.test(t) && /מחזיקי/.test(t))
        || /machzikei hadas edge?ware|schneebalg/i.test(String(v || '')))
      return 'Machzikei Hadas Edgware';
    /* v161 Hebrew wording aliases (mirror of app.js): check bodies
       identified; Amsterdam/Manchester handled as pickers below. */
    if (/מחזיקי הדת/.test(t) && /גנף|גענף|גנבה|זנבה/.test(t)) return 'Machsikei Hadass Geneva';
    /* ws1 Dec 21/22 mirror: named local/regional rabbinate Hebrew
       identifies outright unknown/Check, mehadrin tier split. */
    if (/מטה יהודה/.test(t) && /רבנות|מועצה דתית|מחלקת דת/.test(t))
      return /מהדרין/.test(t) ? 'Rabbanut Mateh Yehuda Mehadrin' : 'Rabbanut Mateh Yehuda';
    if (/צפון הגליל/.test(t) && /רבנות|מועצה דתית/.test(t))
      return /מהדרין/.test(t) ? 'Rabbanut Tzafon HaGalil Mehadrin' : 'Rabbanut Tzafon HaGalil';
    if (/בקעת הירדן/.test(t) && /רבנות|מועצה דתית/.test(t))
      return "Rabbanut Bik'at HaYarden (Jordan Valley settlements)";
    /* v172 Hebrew named-rabbi seal: בהשגחת הרב <name> identifies
       that rabbi outright unknown/Check (never green), the Hebrew
       analogue of the named local-rabbinate rule. Generic wording
       (בהשגחת כשרות למהדרין, בהשגחת הרבנות...) names nobody:
       supervision context + at least two non-generic name tokens
       required; titles are skipped, not counted. Known bodies
       above win first; exact known letters win in the caller. */
    { const m = t.match(/בהשגחת (?:הרבנג|הרהג|הרב|ר) (.+)$/);
      /* A Badatz/known-body token in the same seal means the body,
         not the named rabbi alone, is the identity (Milan garble
         מילט, Minchas Chinuch): let those rules/resolver decide. */
      if (m && !/בדץ|מנחת חינוך|טארטיק|בית יוסף|חתם סופר|עדה חרדית|איגוד|מחזיקי|מילאן|מילט/.test(t)) {
        const stop = new Set('הרבנות רבנות בדץ מהדרין כשר כשרות מועצה דתית הראשית ישראל ירושלים קהל קהילת ועד הכשרות בית דין צדק מחזיקי הדת איגוד הרבנים שליטא זצל הרב רב דומץ אבדק רבה של דביהמיד דקהימד דביהמד דביהמי דקהימ צעירי דת ודעת שוחטת ליובאוויטש במאנסי מאנסי מונסי דומ תובבא תונכבא שעטנז'.split(' '));
        /* v174 ws3: contiguous name, truncate at title/place (client mirror). */
        const toks = []; for (const x of m[1].split(' ')) {
          if (stop.has(x) || /^אבדק/.test(x) || /^דביהמ/.test(x)
              || /^דקה/.test(x) || x === 'אי' || /^מאנטר/.test(x)
              || /^מונטר/.test(x) || /^שליט/.test(x)) break;
          if (x.length >= 2 && toks.length < 3) toks.push(x);
        }
        if (toks.length >= 2)
          return 'Rabbi ' + toks.slice(0, 3).join(' ') + ' (Hebrew seal)';
      } }
    return ''; };
  for (const sym of out.symbols || []) {
    const letters = norm(sym.letters || (sym.characters || []).join(''));
    sym.letters = sym.letters || letters;
    sym.letterCount = Array.isArray(sym.characters) && sym.characters.length ? sym.characters.length : letters.length;
    sym.enclosingShape = sym.enclosingShape || String(sym.shape || 'other').replace(/-single-ring|-double-wall/, '');
    sym.extraMarks = sym.extraMarks || sym.marks || '';
    const shape = String(sym.shape || sym.enclosingShape || '').toLowerCase();
    separateSealModifier(sym);
    const printed = String(sym.sealPrintedText ?? sym.printedAgencyText ?? '').trim();
    const sealHebrew = String(sym.sealHebrewText ?? sym.hebrewRaw ?? '').trim();
    sym.candidates = []; sym.needsPicker = false;
    const KNOWN = { BIR:'BIR Badatz Iggud Rabbonim', MK:'MK', KM:'KM', NKC:'NKC', KAJ:'KAJ', CRC:'CRC', COR:'COR', KLBD:'KLBD', KMD:'KMD', BDK:'BDK', TK:'TK', NK:'NK', KN:'KN', KA:'KA', BD:'BD', KF:'KF', KSA:'KSA', EKB:'EKB — Rabbi Usher Anshel Eckstein (Belz)', ORC:'ORC', RCC:'RCC', KRCC:'RCC', BVK:'BVK', OVK:'OVK', VHC:'VHC', VHQ:'VHQ', DK:'DK', OVO:'OVO', VK:'VK', NSK:'NSK', AK:'AK', IKC:'IKC', EK:'EK', CK:'CK', HK:'HK', CCK:'CCK', RCF:'RCF', CIOP:'CIOP',
      /* v172: exact letters unique in the catalog (SHK conflicting,
         VKM/HKC unknown, KB Bulgaria, UMK United Mehadrin) — a
         Hebrew ring around them previously fell to the Hebrew-seal
         picker tail and lost the identification the client had.
         Naming is not greening: gates still ceiling. */
      SHK:'SHK', VKM:'VKM', KB:'KB', HKC:'HKC',
      UMK:'United Mehadrin Kosher',
      /* v213: exact letter codes unique in the catalog (BDMC/HKA/
         BCK/VH each alias exactly one recommended agency, and the
         client asserts that body on the bare letters) that this
         map missed, so the server generic-picked BDMC/HKA/BCK
         (cached idx 735/755/832) and named raw printed phrases
         for BDMC/VH (idx 733 MINCHAS CHINUCH...KOSHER, idx 923
         KOSHER NON after modifier separation). Naming parity
         only: exact printed agency wording (printedName above)
         still wins over the letters, lookalike codes and
         place-only wording unchanged, gates still ceiling. */
      BDMC:'Beth Din Minchas Chinuch',
      HKA:'Houston Kashruth Association',
      BCK:'Orthodox Rabbinical Council of British Columbia',
      VH:'Ottawa Vaad Hakashrut',
      /* v214: same parity class, remaining unique exact-letter
         codes in the cached sweep. KLF/KTR/IKM/KJK each match
         exactly one catalogued body (symbol or first-token
         symbol, no other entry names the code) and the client
         asserts that single tile on the bare letters, but this
         map missed them: server generic-picked KLF/KTR (cached
         idx 796/897) and named raw printed phrases for IKM/KJK
         (idx 281/352 INTERNATIONAL KOSHER MEHADRIN, idx 932
         Kiryas Joel Kashrus Division). Values are the client's
         exact tile names. KCA/SKS skipped: each code is named
         by a second catalogued body, so not unique. NWK bare
         letters picker on the client too, so NWK is handled by
         exact printed wording in printedName below, not here.
         Naming parity only: printedName still wins over the
         letters, lookalikes unchanged, gates still ceiling. */
      KLF:'KLF', KTR:'KTR', IKM:'IKM',
      KJK:'KJK Kiryas Joel' };
    if (/^empty$/i.test(String(sym.hebrewRaw || '').trim())) { sym.hebrewRaw = ''; sym.sealHebrewText = ''; }
    if (/^empty$/i.test(printed)) sym.printedAgencyText = '';
    /* Exact geometry identity wins over Hebrew wording bleed from a
       neighbouring seal (#26 Star-K symbol carried Weinberger text). */
    /* v157 regression guards (general). Exact printed agency wording
       resolves BEFORE letter/shape collisions; flanking/ring letters
       in marks are identity evidence; a circled K/U asserts only as a
       bare single ring with no extra marks and no other printed
       wording. Anything else pickers/checks — never a silent green. */
    const marksText = [sym.marks, sym.description].filter(Boolean).join(' ');
    const benignMarks = !marksText.replace(/\b(empty|none|no marks?|plain|simple|circle|single|ring|outline)\b/gi, '').trim();
    const genericPrinted = /^(|kosher|pareve|parve|dairy|meat|glatt( kosher)?)$/i.test(printed.trim());
    const pickerK = cands => { sym.name = 'K symbol (unconfirmed)';
      sym.needsPicker = true; sym.candidates = cands; };
    const flank = (marksText + ' ' + printed).toUpperCase()
      .match(/\b(NKC|KRCC|RCC|KLBD|EKB|ORC)\b/);
    /* v257 mirror: digits are part of a mark (1K != plain K);
       KC+Cremisi/Kurson identifies KC (Kurson) Check; bare K
       naming is generic, never Schlesinger without his wording. */
    {
      const rawLetters = String(sym.letters || (sym.characters || []).join(''))
        .toUpperCase().replace(/[^A-Z0-9]/g, '');
      const wording257 = [sym.name, printed, marksText].filter(Boolean).join(' ');
      if ((rawLetters === '1K' || /^1k$/i.test(String(sym.name || '').trim())
          || /\bone ?kosher\b/i.test(wording257))
          && !/european kashruth|\bek\b/i.test(wording257)) {
        sym.name = '1K'; sym.candidates = ['1K']; sym.needsPicker = false; sym._exact257 = '1K';
      } else if ((letters === 'KC' || /^kc\b/i.test(String(sym.name || '').trim()))
          && (/cremisi|kurson/i.test(wording257)
            || (/beth yosef/i.test(wording257) && letters === 'KC'))) {
        sym.name = 'KC (Kurson)'; sym.candidates = ['KC (Kurson)'];
        sym.needsPicker = false; sym._exact257 = 'KC (Kurson)';
      }
    }
    let v157 = true;
    /* v162 printed agency name/alias BEFORE letter collisions
       (mirror of client classifySymbolRaw; Dec 21 live KS retest:
       transcription exact KS circle + UNDER SOLOVEICHIK RABBINIC
       SUPERVISION, client identified KS Soloveichik outright, but
       this server chain had no Soloveichik rule and the bare-KS
       branch below pickered KSA/KS — server decision is the
       ceiling, so the picker won). Generally: an exact distinctive
       printed agency name in seal-local wording (printed field, or
       marks/description where the reader transcribes ring wording)
       identifies the body outright, whatever the collision letters;
       bare letters still picker below. Distinctive names only —
       generic kosher/supervision wording never matches, and naming
       is not greening (agreement/crop gates in decide still apply).
       CRC excluded: shape veto below governs Chicago vs Brooklyn. */
    const printedName = (() => {
      const w = printed + ' ' + marksText + ' ' + sealHebrew;
      const rules = [
        [/soloveichik/i, 'KS — Soloveichik Rabbinic Supervision'],
        /* v167: round menorah seal ringed CHIEF RABBINAT PETAH-TIQVA
           AND DISTRICT / הרבנות הראשית לפתח תקוה והמחוז identifies
           Rabbanut Petach Tikva outright (unknown/Check); מהדרין
           wording is the separate mehadrin tier, never assumed. */
        [/(petah[- ]tiqva|petach[- ]tikva)/i, /rabbinat|rabbanut/i.test(w) && !/badatz|chatam|chasam/i.test(w)
          ? (/mehadrin|מהדרין/i.test(w) ? 'Rabbanut Petach Tikva Mehadrin' : 'Rabbanut Petach Tikva') : ''],
        [/פתח תקו(ה|וה)/, /רבנות|הרבנות/.test(w) && !/בדץ|בד״ץ|חתם סופר/.test(w)
          ? (/מהדרין/.test(w) ? 'Rabbanut Petach Tikva Mehadrin' : 'Rabbanut Petach Tikva') : ''],
        [/beit yos+ef/i, 'Badatz Beit Yosef'],
        [/shmuel weiner|zichron nosson tzvi/i, 'ZNT Kosher'],
        [/kosher mendoza|\bmendoza\b|lapidus/i, 'Kosher Mendoza'],
        [/kosher miami|vaad ha?kashrus of miami|miami-dade vaad/i, 'Kosher Miami Dade Vaad'],
        [/manchester (beth|beis) din/i, 'Manchester Beis Din'],
        /* v253 mirror: MK + lowercase "osher" extending from K
           (K of Kosher, כשר above) is Monterrey, never Montreal. */
        [/\bosher\b/, letters === 'MK' ? 'MK' : ''],
        [/מונטריאל|מאנטריאל|est\.?\s*1922|the mark of kosher certification/i,
          letters === 'MK' ? 'Vaad Hair of Montreal' : ''],
        [/vaad ha?ir of montreal|\bmontreal\b/i, letters === 'MK' ? 'Vaad Hair of Montreal' : ''],
        /* v247 mirror: MK + "Certificado Kosher" is Monterrey MK
           (unknown/Check), never Montreal recommended. */
        [/certificado kosher|certificaci[oó]n kosher|monterrey/i,
          letters === 'MK' ? 'MK' : ''],
        [/united mehadrin|umkosher/i, 'United Mehadrin Kosher'],
        [/vaad hakashrus of charleston|\bcharleston\b/i, /^(KC|CKC|KCC)$/.test(letters) ? 'Vaad Hakashrus of Charleston' : ''],
        [/home ?kosher/i, letters === 'HK' ? 'Home Kosher (HK)' : ''],
        [/halifax|nova scotia/i, letters === 'HK' ? 'HK (Halifax Kosher)' : ''],
        [/crown heights/i, letters === 'HK' ? 'Vaad Hakashrus Crown Heights Inc' : ''],
        [/cape town/i, letters === 'BD' ? 'BD (Cape Town)' : ''],
        [/\bmichigan\b/i, letters === 'KM' ? 'KM' : ''],
        [/teichman/i, letters === 'KRCC' ? 'KRCC' : ''],
        /* v172 exact printed names (mirror of client): distinctive
           printed agency wording identifies outright unknown/Check
           before letter/shape collisions. Gruber needs supervision
           context (a bare surname could be a brand). */
        [/kosher kiwi/i, 'Kosher Kiwi'],
        [/udvari|udvary|krausz/i, 'Udvari Kashrut'],
        [/(gruber|grober)/i, /rabbi|supervision|בהשגחת|גרובער|גרובר/i.test(w)
          && !/התאחדות|hisachdus/i.test(w)
          ? 'Rabbi Binyamin Gruber (Monsey)' : ''],
        /* v231 wsC: KS + Strasbourg is the KS Strasbourg body,
           not Schlesinger's plain K (place alone below). */
        [/\bks\b[^.]*\bstrasbourg\b|ks kosher|רבנות שטרסבורג/i, 'KS'],
        [/schlesinger|strasbourg|strasburg/i, 'K (Rabbi Schlesinger)'],
        /* v189 mirror: exact printed service names before letter
           collisions. MK + "MK KASHRUS SUPERVISION SERVICE" is the
           Czech MK body (unknown/Check), not the MK picker; a seal
           printed exactly "KOSHER CERTIFICATION SERVICE" is that
           named body (unknown/Check), never OU on U geometry.
           Exact-phrase only — the phrase as a generic description
           beside another name does not match. */
        [/\bmk kashrus supervision service\b|\bmk kashrut\b/i,
          letters === 'MK' ? 'MK (Czech)' : ''],
        [/^kosher certification service$/i.test(printed.trim())
          ? /kosher certification service/i : /$^/,
          'Kosher Certification Service'],
        /* v212: exact printed names the client already resolves
           from the catalog (resolveSealWording) but this hand list
           missed, so the server asserted a different body over the
           seal's own wording (cached idx 828 circled K printed
           VAAD OF NORTHERN CALIFORNIA asserted OK; idx 134 MK
           printed GLOBAL KOSHER CERTIFICATION asserted MK; idx 105
           letterless SOUS LE CONTROLE DU GRAND RABBINAT DE PARIS
           named the raw phrase). Each phrase is that body's
           catalogued alias; naming is not greening (agreement/crop
           gates still ceiling, Global Kosher stays unknown/Check).
           Place alone (Northern California / Paris) and Kehal
           Yereim Paris wording do not match. Client unchanged.
           Paris phrases allow the DE token to be missing:
           separateSealModifier strips standalone DE as a
           designation suffix before printedName runs. */
        [/vaad of northern california|sunrise kosher/i,
          'Vaad of Northern California/Sunrise Kosher'],
        [/global[- ]k\b|global kosher/i, 'Global-K / Global Kosher'],
        [/grand rabbinat (de )?paris|beth din ((de|of) )?paris|consistoire (de )?paris/i,
          'Beth Din de Paris (KBDP)'],
        /* v214: exact printed alias NORTH WEST KOSHER (cached
           idx 747, letters NWK) — the client asserts the single
           NWK North West Kosher tile on that wording, but this
           list missed it and the server named the raw phrase.
           Bare NWK letters picker on the client, so no KNOWN
           entry: wording-only parity, naming the not-recommended
           body is not greening, gates still ceiling. Place
           wording alone (NORTH WEST) does not match. */
        [/north west kosher/i, 'NWK North West Kosher'],
        /* v231 wsC: exact distinctive printed names of
           not-recommended/conflicting bodies the client already
           asserts but this list missed, so the server picker-
           ceilinged the seal's own wording (exact-phrase audit:
           server named 17/41, picker 24/41). Naming is not
           greening and not a negative assertion by itself: the
           client's dated-citation negative gate still decides
           assertion vs picker. Generic/place wording alone
           (Strasbourg, Peru, Belz, Mekor) does not match. */
        [/chug (chasam|chatam) sofer/i, 'Chug Chasam Sofer'],
        [/tablet-?k\b/i, 'Tablet-K'],
        [/square-?k kosher services|square-?k[^.]*seattle/i,
          'Square K / NSK'],
        [/triangle k( and associates)?\b/i,
          /chicago|crc/i.test(w) ? '' : 'Triangle K'],
        [/benhamu/i, 'K in Peru outline (Benhamu)'],
        [/united states k\b/i, 'United States K'],
        [/bdk[^.]*(brazil|brasil|sao paulo|são paulo)|beit din kashrut[^.]*(brazil|brasil|sao paulo|são paulo)/i,
          'BDK (Brazil)'],
        [/badatz belz|belz[^.]*machzikei|machzikei[^.]*belz/i,
          'Badatz Belz Israel'],
        [/badatz mekor (chaim|haim)|mekor (chaim|haim)[^.]*queens/i,
          'Badatz Mekor Chaim'],
        [/igud harabbanim[^.]*pikuch|pikuch mazon/i,
          "Igud HaRabbanim B'Yisrael Pikuch Mazon"],
        [/hakehilot hacharediyot|הקהילות החרדיות/i,
          'HaKehilot HaCharediyot'],
        [/vaadat chug harabbanim|ועדת חוג הרבנים|ועד חוג הרבנים/i,
          'Badatz Vaadat Chug HaRabbanim'],
        [/igud oz vehadar|איגוד עוז והדר/i, 'Igud Oz VeHadar'],
        [/yaakov yisrael landau|יעקב ישראל לנדאו/i,
          'Rav Yaakov Yisrael Landau – Kahal Yereim Beersheba'],
        [/meir elul|מאיר אלול/i, 'Rav Meir Elul'],
        [/chananel hakohen|חננאל הכהן/i,
          'Rav Chananel HaKohen Kfar Truman'],
        [/רבני מזרח אירופה/i, 'EEK'],
        [/רבנות ראשית לקרואטיה|הרב כותל דא-דון/i, 'Croatia Kosher'],
        [/בית דין צדק[^.]*קהל מחזיקי הדת/i, 'Badatz Belz Israel'],
        /* v215: letterless printedName parity — exact printed
           wording the client already resolves to one catalogued
           tile but this list missed, so the server named the raw
           phrase (cached idx 286/390 BERLIN RABBINER, idx 925
           RABBINATE OF ROME, idx 205 Rabbi Chayim Marchowitz,
           idx 306 KOSHERMEX). Berlin/Marchowitz printed wording
           alone does not resolve on the client either, so those
           rules also require the Hebrew ring token the client
           resolves on (ברלין / חיים מרקוביץ); the exact catalog
           spellings RABBINATE OF BERLIN and Chaim Markovitz
           resolve alone. RABBINAT BERLIN was a separate catalog
           tile until the v220 duplicate merge into Berlin
           Rabbinate (same body, Rabbi Yitshak Ehrenberg); it now
           names that tile. Rome phrase is
           unique (other Rome bodies are not the Rabbinate of
           Rome); Koshermex is the exact alias of one cRc agency.
           Berlin/Rome/Markovitz tiles are unknown/Check; naming
           parity only, gates still ceiling, place-only wording
           (BERLIN / ROME / MEXICO) and lookalikes (Yonatan
           Markovitch, KOSHERMEXICO) unchanged. */
        [/berlin rabbiner/i, /ברלין/.test(w) ? 'Berlin Rabbinate' : ''],
        [/rabbinate of berlin|rabbinat berlin/i, 'Berlin Rabbinate'],
        /* v220: duplicate unknown row 'Nirbator Kashrus' merged
           into the cRc Nirbater Rav row (same Rabbi Aaron
           Teitelbaum, Brooklyn; cached idx 170/530 unknown vs
           idx 552 recommended on the same seal wording). Printed
           Nirbator Kashrus / Beth Din wording names that alias;
           bare Nirbator alone does not match. */
        [/nirbator (kashrus|beth din)/i,
          'Nirbator Beth Din / Khal Yismach Moshe Nirbator'],
        /* v221: duplicate unknown row 'K-COR' merged into the cRc
           Council of Orthodox Rabbis of Greater Detroit row (its
           seal letters/wording are 'K-COR, Mercaz', Southfield,
           Michigan; the removed row was KosherQuest's Michigan-
           section Division-K-COR gallery image, expansion not
           stated). Printed K-COR/KCOR names that agency; bare COR
           or DETROIT alone does not match. Naming parity only,
           gates still ceiling. */
        [/\bk-?cor\b/i,
          'Council of Orthodox Rabbis of Greater Detroit'],
        [/(chief )?rabbinate of rome/i, 'Rome Rabbinate'],
        [/(chayim|chaim) (marchowitz|markovitz)\b/i,
          /חיים מרקוביץ|chaim markovitz/i.test(w)
            ? 'Rabbi Chaim Markovitz — Gush Etzion Kashrut Department (הרב חיים מרקוביץ)' : ''],
        [/\bkoshermex\b/i, 'Hashgacha Charedis of Mexico "Koshermex"'],
        /* v225: 21-body identity audit. Kosher Check is renamed
           BC Kosher (cRc council row); Ohr Yechezkel wording is
           the cRc Horowitz row. Others catalogued unknown/Check
           only; bare TH/Q/RCG/FS/KIP/KCK letters stay unknown. */
        [/kosher check/i, 'Orthodox Rabbinical Council of British Columbia'],
        [/ohr yechezkel|אור יחזקאל/i, 'Rabbi Nussen Naftali Horowitz'],
        [/(chabad|cincinnati) tri[- ]state kehilah kosher/i, 'Chabad Tri-State Kehilah Kosher'],
        [/kosher in greece|shitrit eliahu/i, 'Kosher in Greece — Rabbi Shitrit Eliahu'],
        [/חיים מרדכי קאהן|הרב חיים מרדכי/, 'Rabbi Chaim Mordechai Kahn'],
        [/פינחס אברהם כץ|פנחס אברהם כץ/, 'Pinchas Avraham Katz'],
        [/בית השחיטה.*תפארת לדוד|תפארת לדוד מאנסי/, "Beit Shechita Tiferes L'Dovid Monsey"],
        [/רבנות הגליל/, 'Rabbanut HaGalil'],
        /* v236: certificate seal Kosher Lemehadrin / ועד הכשרות
           בולגריה / Chief Rabbi Yosef Salamon is the KB (Bulgaria)
           body (Vaad Hakashrut Bulgaria, Sofia), distinct from
           Chief Rabbinate of Bulgaria (Rabbi Yoel Yifrach).
           Exact distinctive wording only; Bulgaria alone and
           Kosher Lemehadrin alone name nobody. Naming only. */
        [/vaad ha?kashru[st]h? bulgaria|ועד הכשרות בולגריה|yosef salamon|יוסף סלמון/i, 'KB (Bulgaria)'],
        /* v251: eye/almond oval כשר seal printed UNDER SUPERVISION
           OF RABBI YITZCHAK SHAKED / RABBI OF THE JEWISH ORTHODOX
           COMMUNITY OF CHILE (user photo Dec 28) is Rabbi Shaked
           (unknown/Check), distinct from Chile Kosher (Aish Chile,
           Rabbi Eliahu Tamim). Exact distinctive name/community
           wording only; Chile or Kosher alone names nobody, and
           naming is never greening. */
        [/(yitzchak|yitzchok|itzhak|isack) shaked|jewish orthodox community of chile|הרב יצחק שקד/i,
          'Rabbi Shaked'],
        /* v255: CMS Kashrus under Rabbi Netanel Reed of
           Congregation Mount Sinai of Jersey City Heights
           (Babka Bailout certificate, reported Dec 2026) is
           CMS Kashrus (unknown/Check). Exact distinctive
           wording only; bare CMS or Mount Sinai alone names
           nobody (Brooklyn Mount Sinai is a different body),
           and naming is never greening. */
        [/\bcms kashru[st]h?\b|netanel reed|congregation mount sinai of jersey city/i,
          'CMS Kashrus'],
        /* v259 mirrors: exact distinctive wording identifies the
           Check-needed body outright; naming never greens. */
        [/\balmashali\b/i,
          'Rabbi Yosef Almashali — Rabbanut Marom HaGalil (הרב יוסף אלמשעלי)'],
        [/rabbinat loubavitch de france|ועד רבני ליובאוויטש צרפת/i, 'KLF'],
        [/ehrenberg|אב״ד דק״ק ברלין/i, 'Berlin Rabbinate'],
        [/רבנות מעלה אדומים|מועצה דתית מעלה אדומים/i, 'Rabbanut Maale Adumim'],
      ];
      for (const [re, name] of rules) if (name && re.test(w)) return name;
      return '';
    })();
    /* v196 mirror: Hebrew שלזינגר surname (cached רבי שושלזינגר)
       had no Hebrew path and fell to the generic K picker. Two
       unknown/Check bodies share it: plain-K Rabbi Schlesinger
       (Strasbourg) and Machsikei Hadass Geneva. Place wording
       decides; surname alone pickers both, never asserted.
       Triangle-K geometry contradicts: picker both. Latin
       Schlesinger/Strasbourg naming below is unchanged. */
    if (/שלזינגר/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))
        && !/schlesinger|strasbourg|strasburg/i.test(printed + ' ' + marksText)) {
      const he196 = normHe(sealHebrew + ' ' + printed + ' ' + marksText);
      if (letters === 'K' && shape.includes('triangle')) {
        sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ['Triangle K', 'K (Rabbi Schlesinger)'];
      } else if (/גנף|גענף|גנבה|זנבה/.test(he196)) {
        sym.name = 'Machsikei Hadass Geneva';
      } else if (/שטרסבורג|שטראסבורג/.test(he196)) {
        sym.name = 'K (Rabbi Schlesinger)';
      } else {
        sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ['K (Rabbi Schlesinger)', 'Machsikei Hadass Geneva'];
      }
    }
    else if (!letters
        && /מחזיקי הדת/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))
        && !/עדזשווער|עדושווער|אדושווער|אדזשווער|עדזשוער|אדגוור|גנף|גענף|בריסל|מונטריאל|שנעעבאלאג|שנעבאלאג/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))
        && (() => {
          /* v232 wsB mirror: מחזיקי הדת + exactly one catalogued
             place family (אנטווערפן Antwerp / Manchester garbles /
             וינה Wien / short בעלז) is picker-only, never named
             or greened; מחזיקי הדת alone names nobody, generic
             wording never an agency, exact long Belz/Eckstein
             forms keep their naming paths. See app.js. */
          const he232 = normHe(sealHebrew + ' ' + printed + ' ' + marksText);
          const places = [
            [/אנטווערפן/, ['Israelitische Orthodoxe Gemeente Machzikei Hadass']],
            [/מנסטר|מנצסטר|מנוסר|מנטסור|מאנשעסטער|מנשסטר/,
              ['Machzichei Hadass Communities (Manchester)']],
            [/(^| )(וינה|ווינה|ויען|ווין)( |$)/, ['Machsike Hadass Wien']],
            [/בעלזא?/, (/בית דין צדק|עקשטיין|אקשטיין/.test(he232)
                || (/ועד הכשרות/.test(he232) && /ארה ?ב|אמריקה/.test(he232))
                || (/אשר/.test(he232) && /הרב|בהשגחת/.test(he232)))
              ? null
              : ['Badatz Belz Israel', 'Kehal Machzikei Hadas of Belz',
                  'EKB — Rabbi Usher Anshel Eckstein (Belz)']],
          ].filter(([re]) => re.test(he232));
          if (places.length !== 1 || !places[0][1]) return false;
          sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
          sym.candidates = places[0][1];
          return true;
        })()) {
      /* picker set in the condition above */
    }
    else if (!letters
        && /קהלה כשרות|קהילה כשרות|קהילת כשרות/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))
        && /למען הכשרות|המאוחדות/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))
        && !/איגוד/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))) {
      /* v197 mirror: letterless קהלה כשרות למען הכשרות fragment of
         the Kehilah Kashrus (Flatbush) alias; both phrases
         required, picker-only single tile, never asserted. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Kehilah Kashrus- Flatbush Community Kashrus'];
    }
    else if (!letters
        && /לעניני כשרות|לענייני כשרות/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))
        && /trapezoid|corner/i.test(marksText)
        && !/המיוחד|התאחדות/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))) {
      /* v198 mirror: letterless לעניני כשרות + trapezoid/corner
         geometry -- phrase shared by exactly two catalogued
         aliases (New Square, Hameyuchud), neither read verbatim.
         Picker both, New Square first, never asserted. המיוחד/
         התאחדות wording keeps its own naming path. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['New Square Beth Din of Kashrus',
        "Beth Din Hameyuchud L'inyonei Kashrus"];
    }
    else if (/חפץ חיים/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))
        && /בהשגחת|השגחת|בדץ|קהילת|קהלת/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))
        && !/ok kosher|orthodox union|star-?k|kof-?k/i.test(printed)) {
      /* v210 mirror: Hebrew ring בהשגחת הבד"צ חפץ-חיים names a
         different body than the letter read (cached idx 465 read
         OK and this server asserted OK outright). חפץ חיים is in
         exactly one catalogued Hebrew alias (קהילת חפץ חיים,
         Rabbi Shaked, unknown/Check): picker-only single tile,
         never asserted. Phrase/word alone and exact printed
         OK/OU/Star-K/Kof-K wording keep existing paths. Placed
         before printedName so printed 'OK' cannot assert first. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Rabbi Shaked'];
    }
    else if (!letters
        && /מאגרוב/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))
        && /השגח[הת]|קהילת|קהלת|קהילה/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))
        && !/קבוצת/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))) {
      /* v200 mirror: letterless מאגרוב + supervision/community
         context -- token in exactly one catalogued Hebrew alias
         (קהילת מאגרוב - הרב יהושע כ"ץ), picker-only single tile,
         never asserted. Bare place/brand/lettered unchanged. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Rabbi Yehoshua Katz'];
    }
    else if (/\bchai[- ]k\b|\bvaad ha?kashr(us|uth) chai\b|\bchai kosher\b/i
        .test(printed + ' ' + marksText)
        || /ועד הכשרות חי/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))) {
      /* v222 mirror: Chai K collision -- Miami vs Iowa vs Vaad
         HaKashrus Chai, all unknown/Check. This chain had no Chai
         rule, so a circled K printed CHAI K (bare, Miami- or
         Iowa-qualified) asserted OK outright. Bare wording pickers
         all three catalogued bodies; place-qualified wording names
         that body; exact Vaad/Chai Kosher aliases name their row;
         Hebrew ועד הכשרות חי alone pickers Iowa vs Vaad (shared
         wording, Vaad not merged on conflicting catalog hints).
         Naming is not greening; gates still ceiling. */
      const chaiW = printed + ' ' + marksText;
      const chaiBare = /\bchai[- ]k\b/i.test(chaiW);
      const miami = /\bmiami\b/i.test(chaiW);
      const iowa = /\biowa\b/i.test(chaiW);
      if (miami && !iowa) sym.name = 'Chai K (Miami)';
      else if (iowa && !miami) sym.name = 'Chai K Vaad Hakashrut (Iowa)';
      else if (miami && iowa) {
        sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ['Chai K (Miami)', 'Chai K Vaad Hakashrut (Iowa)'];
      } else if (/\bvaad ha?kashrus chai\b/i.test(chaiW) && !chaiBare)
        sym.name = 'Vaad HaKashrus Chai (K)';
      else if (/\bvaad hakashrut chai\b/i.test(chaiW) && !chaiBare)
        sym.name = 'Chai K Vaad Hakashrut (Iowa)';
      else if (/\bchai kosher\b/i.test(chaiW) && !chaiBare)
        sym.name = 'Chai K Vaad Hakashrut (Iowa)';
      else if (!chaiBare) {
        sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ['Chai K Vaad Hakashrut (Iowa)',
          'Vaad HaKashrus Chai (K)'];
      } else {
        sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ['Chai K (Miami)',
          'Chai K Vaad Hakashrut (Iowa)', 'Vaad HaKashrus Chai (K)'];
      }
    }
    else if (/\buk ukraine\b|\buk kosher argentina\b/i
        .test(printed + ' ' + marksText)
        || /vaad ha?kashr(us|uth) of ukraine/i.test(printed + ' ' + marksText)
        || /kashruth council of ukraine/i.test(printed + ' ' + marksText)
        || (letters === 'UK'
          && (/\bukraine\b|\bargentina\b|universal kashrus/i
              .test(printed + ' ' + marksText)
            || /אוקראינה|ארגנטינה/
              .test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))
            || !(printed + ' ' + marksText).toLowerCase()
              .replace(/\b(uk|kosher|symbol|unconfirmed|seal)\b/g, '')
              .replace(/[^a-z]+/g, ' ').trim()))) {
      /* v223 mirror: UK letter collision -- Vaad Hakashrus of
         Ukraine - UK (cRc agency, alias "UK Ukraine"), Kashruth
         Council of Ukraine (Donetsk) (unknown, alias "UK
         Ukraine"), UK Kosher Argentina (unknown). Bare UK letters
         picker all three (this chain previously left bare UK as a
         generic unconfirmed symbol and the client asserted
         Argentina alone); Ukraine wording pickers the two Ukraine
         bodies; Donetsk/Kashruth Council, Vaad-of-Ukraine, and
         Argentina/Universal wording name that body; both places
         together picker all three. Naming is not greening. */
      const ukW = printed + ' ' + marksText;
      const ukraine = /\bukraine\b/i.test(ukW)
        || /אוקראינה/.test(normHe(sealHebrew + ' ' + ukW));
      const argentina = /\bargentina\b|universal kashrus/i.test(ukW)
        || /ארגנטינה/.test(normHe(sealHebrew + ' ' + ukW));
      const ukAll = ['Vaad Hakashrus of Ukraine - UK',
        'Kashruth Council of Ukraine (Donetsk)', 'UK Kosher Argentina'];
      if (ukraine && argentina) {
        sym.name = 'UK symbol (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ukAll;
      } else if (/donetsk|kashruth council of ukraine/i.test(ukW)
          || /ועד הכשרות אוקראינה/.test(normHe(sealHebrew + ' ' + ukW)))
        sym.name = 'Kashruth Council of Ukraine (Donetsk)';
      else if (/vaad ha?kashr(us|uth) of ukraine/i.test(ukW))
        sym.name = 'Vaad Hakashrus of Ukraine - UK';
      else if (argentina) sym.name = 'UK Kosher Argentina';
      else if (ukraine) {
        sym.name = 'UK symbol (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ukAll.slice(0, 2);
      } else {
        sym.name = 'UK symbol (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ukAll;
      }
    }
    else if (/central california kosher|commission for community kashrut|kashru(th|t) commission of ireland|kosher certification india|japan kosher service|jewish association of the philippines|congregation nachal yisrael|congregation midrash david|sephardi kashrut authority|vaad hakashru(th|t) of san antonio/i
          .test(printed + ' ' + marksText)
        || (['CCK', 'KCI', 'JKS', 'CMD', 'SKA'].includes(letters)
          && (!(printed + ' ' + marksText).toLowerCase()
              .replace(/\b(cck|kci|jks|cmd|ska|kosher|symbol|unconfirmed|seal)\b/g, '')
              .replace(/[^a-z]+/g, ' ').trim()
            || (letters === 'CCK' && /central california|\bfresno\b|\bcalifornia\b|switzerland|swiss|\bsig\b|zurich|basel|geneva|bern|lausanne|baden|neuchatel|st\.? gallen/i.test(printed + ' ' + marksText))
            || (letters === 'KCI' && /ireland|dublin|india/i.test(printed + ' ' + marksText))
            || (letters === 'JKS' && /japan|tokyo|philippines/i.test(printed + ' ' + marksText))
            || (letters === 'CMD' && (/nachal yisrael|toronto|midrash david|staten island/i.test(printed + ' ' + marksText)
              || /נחל ישראל|מדרש דוד/.test(normHe(sealHebrew + ' ' + printed + ' ' + marksText))))
            || (letters === 'SKA' && /sephardi|london|san antonio/i.test(printed + ' ' + marksText))))) {
      /* v224 mirror: qualified-wording narrowing for the
         CCK/KCI/JKS/CMD/SKA letter collisions. Bare letters
         picker all colliding catalogued bodies (this chain
         previously asserted generic "CCK" via KNOWN even on
         Switzerland wording, named raw printed phrases for
         exact KCI/JKS/SKA names, and dropped place wording to
         a generic unreadable picker); qualified wording names
         its body, place-only California/Fresno wording
         picker-single the agency tile, both sides picker all,
         other distinctive wording falls through to printedName
         below by leaving v224Handled false. Naming is not
         greening; gates still ceiling. */
      const collW = printed + ' ' + marksText;
      const collHe = normHe(sealHebrew + ' ' + collW);
      const collKeys = [
        { key: 'CCK',
          exact: /central california kosher|commission for community kashrut/i,
          sides: [
            { q: /central california|\bfresno\b|\bcalifornia\b/i,
              exactQ: /central california kosher/i, placePicker: true,
              name: 'Central California Kosher' },
            { q: /switzerland|swiss|commission for community kashrut|\bsig\b|zurich|basel|geneva|bern|lausanne|baden|neuchatel|st\.? gallen/i,
              name: 'CCK (Switzerland)' } ] },
        { key: 'KCI',
          exact: /kashru(th|t) commission of ireland|kosher certification india/i,
          sides: [
            { q: /ireland|dublin/i, name: 'KCI (Ireland)' },
            { q: /india/i, name: 'KCI (India)' } ] },
        { key: 'JKS',
          exact: /japan kosher service|jewish association of the philippines/i,
          sides: [
            { q: /japan|tokyo/i, name: 'JKS' },
            { q: /philippines/i, name: 'JKS (Philippines)' } ] },
        { key: 'CMD',
          exact: /congregation nachal yisrael|congregation midrash david/i,
          sides: [
            { q: /nachal yisrael|toronto/i, he: /נחל ישראל/,
              name: 'CMD - Congregation Nachal Yisrael' },
            { q: /midrash david|staten island/i, he: /מדרש דוד/,
              name: 'Congregation Midrash David' } ] },
        { key: 'SKA',
          exact: /sephardi kashrut authority|vaad hakashru(th|t) of san antonio/i,
          all: ['SKA', 'sKa (San Antonio Vaad)',
            'SKA (Sephardi Kashrut Authority)'],
          sides: [
            { q: /sephardi|london/i,
              name: 'SKA (Sephardi Kashrut Authority)' },
            { q: /san antonio/i, name: 'sKa (San Antonio Vaad)' } ] } ];
      let v224Handled = false;
      for (const c of collKeys) {
        const hit = c.sides.filter(s => s.q.test(collW)
          || (s.he && s.he.test(collHe)));
        const benign = !collW.toLowerCase()
          .replace(new RegExp('\\b(' + c.key.toLowerCase()
            + '|kosher|symbol|unconfirmed|seal)\\b', 'g'), '')
          .replace(/[^a-z]+/g, ' ').trim();
        if (!(c.exact.test(collW)
            || (letters === c.key && (benign || hit.length))))
          continue;
        v224Handled = true;
        if (hit.length === 1) {
          const s = hit[0];
          if (s.placePicker && !(s.exactQ && s.exactQ.test(collW))) {
            sym.name = c.key + ' symbol (unconfirmed)';
            sym.needsPicker = true; sym.candidates = [s.name];
          } else sym.name = s.name;
        } else {
          sym.name = c.key + ' symbol (unconfirmed)';
          sym.needsPicker = true;
          sym.candidates = c.all || c.sides.map(s => s.name);
        }
        break;
      }
      if (!v224Handled && printedName && letters !== 'CRC')
        sym.name = printedName;
    }
    else if (printedName && letters !== 'CRC') sym.name = printedName;
    else if (letters.length >= 2 && /manchester (beth|beis) din/i.test(String(out.labelText || ''))
        && letters === 'MBD') {
      /* v171: exact agency name in label text + matching initials
         (MBD + "Manchester Beth Din & Kashrush Authority") —
         correct tile in picker, never asserted from label text
         alone (a mention is not certification). */
      sym.name = 'MBD symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Manchester Beis Din'];
    }
    else if (/חתם סופר/.test(normHe(sealHebrew + ' ' + printed))
        && !/חוג/.test(normHe(sealHebrew + ' ' + printed))
        && !/שטרן|אונגר|stern|ungar/i.test(sealHebrew + ' ' + printed)
        && (/בני ברק/.test(normHe(sealHebrew + ' ' + printed))
            || /חוג חתם סופר/.test(normHe(out.labelText || '')))) {
      /* P2 shared-stem: Chug (not-recommended) vs Badatz Bnei Brak;
         distinguishing חוג dropped in seal, present in label. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Chug Chasam Sofer', 'Badatz Chatam Sofer Bnei Brak'];
    }
    else if (!letters && /חתם סופר/.test(normHe(sealHebrew + ' ' + printed))
        && !/חוג|בני ברק|פתח תקו/.test(normHe(sealHebrew + ' ' + printed))
        && !/שטרן|אונגר|stern|ungar/i.test(sealHebrew + ' ' + printed)) {
      /* v194 mirror: bare חתם סופר, no distinguishing token —
         picker the three catalogued Chatam Sofer bodies. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Chug Chasam Sofer',
        'Badatz Chatam Sofer Bnei Brak',
        'Badatz Chug Chatam Sofer Petach Tikva'];
    }
    else if (/דודקביץ|דודקוביץ/.test(normHe(sealHebrew + ' ' + printed))) {
      /* v173: Dudkevitz variants = Rabbanut Shomron Mehadrin;
         Kosharot scope mehadrin-only: name alone pickers,
         מהדרין read asserts (mirror client). */
      if (/מהדרין/.test(normHe(sealHebrew + ' ' + printed) + ' ' + String(sym.modifierText || '')))
        sym.name = 'Rabbanut Shomron Mehadrin';
      else { sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ['Rabbanut Shomron Mehadrin']; }
    }
    else if (/צפת/.test(normHe(sealHebrew + ' ' + printed))
        && /רבנות|מועצה דתית|בדץ/.test(normHe(sealHebrew + ' ' + printed))) {
      /* Tzfat rabbinate, Kosharot mehadrin scope: picker without
         מהדרין wording, assert with it. */
      if (/מהדרין/.test(normHe(sealHebrew + ' ' + printed) + ' ' + String(sym.modifierText || '')))
        sym.name = 'Rabbanut Tzfat';
      else { sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ['Rabbanut Tzfat']; }
    }
    else if (/בי?נימין הלוי (גרובער|גרובר)/.test(normHe(sealHebrew + ' ' + printed))
        && !/מאנסי|מונסי|התאחדות/.test(normHe(sealHebrew + ' ' + printed))) {
      /* Name alone shared Grober (unknown) vs Gruber Monsey
         (source-approved): picker both, never assert either. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Binyamin Halevi Grober — Hisachdus HaRabbanim (בנימין הלוי גרובער)',
        'Rabbi Binyamin Gruber'];
    }
    else if (/(^| )עה( |$)/.test(normHe(sealHebrew + ' ' + printed))
        && /בדץ/.test(normHe(sealHebrew + ' ' + printed))
        && /ירושלים/.test(normHe(sealHebrew + ' ' + printed))
        && !/בית יוסף|חתם סופר|ספרדית/.test(normHe(sealHebrew + ' ' + printed))) {
      /* ע"ה abbreviation of העדה החרדית: Eda tile picker-only;
         abbreviation never asserts a green. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Beth Din Zedek of Eda HaCharedith of Jerusalem'];
    }
    /* v174 ws3: Hebrew tokens only — Latin printed wording must not
       break the bare-seal anchor (client mirror). */
    else if (/^(בהשגחת )?(ה?בדץ) ירושלים( ועדת הכשרות)?$/.test(
        normHe(sealHebrew + ' ' + printed).split(' ')
          .filter(t => /[\u0590-\u05FF]/.test(t)).join(' '))) {
      /* Bare הבדץ ירושלים, no other body named: Eda picker tile
         (Recanati guard intact — assertion needs העדה החרדית). */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Beth Din Zedek of Eda HaCharedith of Jerusalem'];
    }
    /* v177 ws2 mirror: T dropped (boxed K) / letters read as the
       printed word itself — same Tartikov picker, never boxed-K
       family tiles. Letterless Hebrew seals untouched. */
    /* v208 mirror: KD/KP/KM (K + designation letter) printed
       TARTIKOV -- cached idx 602 KD circle-double-wall printed
       TARTIKOV KASHRUS + Hebrew טארטיקאוו picker'd OK|Plain K
       here while the client named Beth Din Minchas Chinuch.
       Same Tartikov picker as K/TK, never OK/Plain K tiles. */
    else if (/^(K[PDM]?|TK)$/.test(letters) && /tartikov/i.test(printed)) {
      sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Beth Din Minchas Chinuch',
        'Rabbi Yechiel Babad (Tartikover Rav)'];
    }
    else if (!letters && /\bcrc\s+kashrus\b/i.test(printed)) {
      sym.name = 'CRC symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ["Beth Din Hameyuchud L'inyonei Kashrus",
        'cRc Chicago Rabbinical Council'];
    }
    else if (letters === 'BDK'
        && !/brazil|brasil|sao paulo|são paulo|ברזיל|פאולו/i.test(printed + ' ' + sealHebrew)) {
      /* P4: letters + generic בדץ is not exact evidence for the
         not-recommended BDK Brazil assertion — picker ceiling. */
      sym.name = 'BDK symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['BDK (Brazil)'];
    }
    else if ((/\bmaor\b/i.test(printed) && !/maor israel/i.test(printed))
        || /מאור הכשרות/.test(sealHebrew + ' ' + printed))
      sym.name = 'K-Maor / Maor Hakashrut';
    else if (/chief rabbinate of holland/i.test(printed))
      sym.name = 'Chief Rabbinate of the Netherlands (NIK)';
    else if (/rabbinical council of california/i.test(printed))
      sym.name = 'RCC';
    else if (/^minnesota kosher$/i.test(printed.trim()))
      sym.name = 'Minnesota Kosher (MNK)';
    else if (/^oregon kosher( certified)?$/i.test(printed.trim()) || /ועד הכשרות של אורגון|אורגון כשר/.test(sealHebrew + ' ' + printed))
      sym.name = 'Oregon Kosher';
    else if (!/kosher|kashr/i.test(printed + ' ' + marksText + ' ' + sealHebrew)
        && /certified (b )?corporation/i.test(printed.trim() + ' ' + marksText)) {
      /* v209 mirror: Certified (B) Corporation ring text is the
         B Corp mark itself (catalogued non-hechsher), for every
         letter read — read as U (cached idx 924) it picker'd
         OU|Plain K below; read as B (idx 743) it was already
         unknown. Kosher wording keeps the old paths. */
      sym.name = 'Seal (unreadable, unconfirmed)'; sym.needsPicker = true;
      sym.candidates = [sym.name];
    }
    else if (!/^(K|U|OK|OU)$/.test(letters)
        && !/kosher|kashr/i.test(printed + ' ' + marksText + ' ' + sealHebrew)
        && /inspected (and passed )?by (the )?(u\.?s\.? )?department of agriculture|^u\.?s\.? inspected|certified (b )?corporation|satisfaction|money back|guarantee|^quality assurance$|\bhalal\b|\borganic\b|\bvegan\b|gluten[- ]?free|recycl/i
        .test(printed.trim() + ' ' + marksText)) {
      /* Non-hechsher mark (USDA/B-Corp/badge): never a kosher body. */
      sym.name = 'Seal (unreadable, unconfirmed)'; sym.needsPicker = true;
      sym.candidates = [sym.name];
    }
    else if (/קבוצת/.test(sealHebrew + ' ' + printed)
        && !/רבנות|מועצה דתית|בהשגחת|בד/.test(sealHebrew + ' ' + printed)) {
      /* Brand/company shield (Kvuzat Yavne), not a rabbinate. */
      sym.name = 'Seal (unreadable, unconfirmed)'; sym.needsPicker = true;
      sym.candidates = [sym.name];
    }
    else if ((letters === 'KMD' || letters === 'KM')
        && (/magu[eé]n david|magen david/i.test(printed)
            || (/מגן דוד/.test(sealHebrew)
                && /מקסיקו|ועד הכשרות/.test(sealHebrew)))
        && !/miami|michigan|mendoza|madrid/i.test(printed)) {
      /* v226 mirror: exact agency-name wording names the
         unknown/Check body outright; place-only below still
         picker-singles. Naming is not greening. */
      sym.name = 'KMD'; sym.needsPicker = false;
      sym.candidates = ['KMD'];
    }
    else if (letters === 'KM'
        && (/kosher madrid|rabbinate of madrid/i.test(printed)
            || /רבנות מדריד/.test(sealHebrew))
        && !/miami|michigan|mendoza|magu[eé]n/i.test(printed)) {
      sym.name = 'Kosher Madrid'; sym.needsPicker = false;
      sym.candidates = ['Kosher Madrid'];
    }
    else if (((letters === 'KMD' || letters === 'KM')
          || /\bk\s*md\b/i.test(printed + ' ' + marksText + ' ' + (sym.description || '') + ' ' + (sym.modifierText || '')))
        && /m[eé]xico/i.test(printed + ' ' + marksText + ' ' + (sym.description || '') + ' ' + (sym.modifierText || ''))
        && /kosher|magu[eé]n david/i.test(printed + ' ' + marksText + ' ' + (sym.description || ''))
        && !/miami|michigan|mendoza|madrid/i.test(printed + ' ' + marksText)) {
      /* v247 mirror: KMD MEXICO KOSHER oval wording anywhere in
         the read identifies KMD outright unknown/Check. */
      sym.name = 'KMD'; sym.needsPicker = false;
      sym.candidates = ['KMD'];
    }
    else if ((letters === 'KMD' || letters === 'KM')
        && /m[eé]xico|magu[eé]n david/i.test(printed)) {
      sym.name = 'KMD symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['KMD'];
    }
    else if (letters === 'KM' && (/madrid/i.test(printed)
        || /מדריד/.test(sealHebrew))) {
      sym.name = 'KM symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Kosher Madrid'];
    }
    else if (letters === 'KM' && /hexagon/i.test(shape + ' ' + marksText)) {
      /* v178 ws2 mirror: KM hexagon geometry = Kosher Mendoza
         (unknown/Check), printed name unread or not. */
      sym.name = 'Kosher Mendoza'; sym.candidates = ['Kosher Mendoza'];
    }
    else if (letters === 'KM' && /^(box|square|circle)/.test(shape)) {
      /* v203 mirror: bare KM in a box/circle/square is not the
         Mendoza hexagon seal — picker Miami|Michigan only.
         Other/oval/unread shape keeps the client 3-tile picker. */
      sym.name = 'KM symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Kosher Miami Dade Vaad', 'KM (Kosher Michigan)'];
    }
    else if (letters === 'NSK' && (/oval/.test(shape)
        || /intersecting|conjoined|oval/i.test(marksText))
        && !/seattle|londinski|square[- ]?k/i.test(printed + ' ' + marksText)) {
      /* v178 ws2 mirror: NSK-in-oval = New Square geometry;
         Seattle Square-K is a lone K in a square. Gates ceiling. */
      sym.name = 'NSK'; sym.candidates = ['NSK']; sym.needsPicker = false;
    }
    else if (/^(HK|CHK)$/.test(letters) && /\bcrown\b/i.test(marksText)
        && !/home ?kosher|halifax|hamilton/i.test(printed + ' ' + marksText)) {
      /* v178 ws2 mirror: HK/CHK under a crown = Crown Heights
         seal geometry (open C arc + crown). Gates ceiling. */
      sym.name = 'Vaad Hakashrus Crown Heights Inc';
      sym.candidates = [sym.name]; sym.needsPicker = false;
    }
    else if ((letters === 'CK' || letters === 'K')
        && /croatia|kotel da-?don/i.test(printed + ' ' + marksText)) sym.name = 'Croatia Kosher';
    else if (/^(K|CK)$/.test(letters) && /denmark|copenhagen/i.test(printed)) {
      sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Chief Rabbinate of Denmark'];
    }
    else if (letters === 'K' && /heart/i.test(marksText + ' ' + shape)
        && !/kehilla|igud|los angeles/i.test(printed + ' ' + marksText)
        && !/איגוד הכשרות|קהילה כשר/.test(sealHebrew)) {
      /* v171: K in a heart outline = Kehilla Kosher (Heart K)
         identifies outright (gates still ceiling). No heart evidence,
         circled K = OK unchanged. Picker ceiling. */
      sym.name = 'Kehilla Kosher Heart K Igud Hakashrus of Los Angeles';
      sym.candidates = [sym.name];
    }
    else if (letters === 'K' && /\bperu\b/i.test(printed)) {
      sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['K in Peru outline (Benhamu)', 'Plain K'];
    }
    else if (letters === 'K'
        && /\bmap\b[^.]*\boutline\b|state outline|geographic outline|country outline/i
          .test(marksText + ' ' + shape)) {
      /* v178 ws2 mirror: map-outline marks in any enclosure
         (circle included) = Wisconsin/Peru picker, never the
         boxed-K family; USA wording drops Peru. */
      sym.name = 'K in map outline (unconfirmed)'; sym.needsPicker = true;
      /* v179 wsB mirror: map outline contradicts Plain K.
         v202 mirror: country outline = Peru seal leads (cached
         idx 479); state wording keeps Wisconsin first.
         v226 mirror: generic map wording also leads Peru. */
      sym.candidates = /\busa\b|united states/i.test(marksText)
        ? ['Kosher Supervisors of Wisconsin']
        : /\bstate\b/i.test(marksText)
          ? ['Kosher Supervisors of Wisconsin',
             'K in Peru outline (Benhamu)']
          : ['K in Peru outline (Benhamu)',
             'Kosher Supervisors of Wisconsin'];
    }
    else if (letters === 'C' && shape.includes('triangle')
        && /kosher/i.test(printed)) {
      /* v179 wsB mirror: C-in-triangle = Triangle K picker only
         (cRc letters may have dropped); K-in-triangle asserts
         Triangle K below even with KOSHER printed. */
      sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Triangle K'];
    }
    else if (letters === 'KA' && /california/i.test(printed)) {
      sym.name = 'KA symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['KA Kosher (Mexico)'];
    }
    else if (/^(SK|SHK)$/.test(letters) && /stockholm/i.test(printed)) {
      /* v185 mirror: Hebrew Stockholm wording = JFST tile only;
         printed STOCKHOLM alone keeps SHK+JFST. Picker-only. */
      sym.name = 'SK symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = /סטוקהולם|שטוקהולם/.test(normHe(sealHebrew + ' ' + printed))
          && /ועד הכשרות|רבנות|קהילת|עדת ישראל/.test(normHe(sealHebrew + ' ' + printed))
        ? ['JFST'] : ['SHK', 'JFST'];
    }
    else if (!letters && /סטוקהולם|שטוקהולם/.test(normHe(sealHebrew + ' ' + printed))
        && /ועד הכשרות|רבנות|קהילת|עדת ישראל/.test(normHe(sealHebrew + ' ' + printed))) {
      /* v185 mirror: letterless Hebrew Stockholm seal, JFST picker. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['JFST'];
    }
    else if (!letters && /כשרות/.test(normHe(sealHebrew + ' ' + printed))
        && /למהדרין/.test(normHe(sealHebrew + ' ' + printed)
            + ' ' + String(sym.modifierText || ''))
        && normHe(sealHebrew + ' ' + printed).split(' ')
             .filter(t => /[\u0590-\u05FF]/.test(t))
             .every(t => /^(בהשגחת|השגחת|כשרות|הכשרות|כשר|למהדרין|מהדרין)$/.test(t))) {
      /* v185 mirror: generic-only בהשגחת כשרות למהדרין = Spiegel
         tile picker-only (cached 11/11 Spiegel; never asserted). */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Rabbi Meshulam Natan Spiegel'];
    }
    else if (!letters && /^cor\s*\d+$/i.test(printed.trim())) {
      sym.name = 'COR symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['COR'];
    }
    else if (letters === 'K' && /\bSKS\b/.test(printed)) {
      sym.name = 'SKS symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['SKS', 'Badatz Shatz / SKS'];
    }
    else if (/בית יוסף/.test(sealHebrew + ' ' + printed)
        && /אמסטרדם|אמשטרדם/.test(sealHebrew + ' ' + printed)) {
      /* Beit Yosef + Amsterdam is not the Israeli green: picker. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Badatz Beit Yosef', 'Badatz Amsterdam'];
    }
    else if (/אמסטרדם|אמשטרדם/.test(sealHebrew + ' ' + printed)
        && /ועד הכשרות|אליעזר וולף|בית דין/.test(sealHebrew + ' ' + printed)) {
      /* Badatz Amsterdam is group-recommended: picker-only. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Badatz Amsterdam'];
    }
    else if (!letters && shape.includes('shield')
        && /westheim/i.test(String(out.labelText || ''))
        && /\blandau\b/i.test(String(out.labelText || ''))
        && !/westheim|ו+ע?סטהי+ם/i.test(printed + ' ' + sealHebrew + ' ' + marksText)) {
      /* v175 mirror of client 7053 fix: מהדרין מן המהדרין is level
         wording; Landau+Westheim supervision block in labelText
         names BIR. Gruber also named = two shields, assignment
         ambiguous -> picker both, assert neither. */
      if (/gruber/i.test(String(out.labelText || ''))) {
        sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ['BIR Badatz Iggud Rabbonim', 'Rabbi Binyamin Gruber'];
      } else sym.name = 'BIR Badatz Iggud Rabbonim';
    }
    /* v193 mirror: KAJ Hebrew seal דקהל וואשינגטאן הייטס —
       place+kahal wording only, picker tile, never asserted;
       exact עדת ישורון keeps its assertion path. */
    else if (/(וואשינגטאן|וושינגטון|וושינגטאן) הייטס/.test(sealHebrew + ' ' + printed)
        && /קהל/.test(sealHebrew + ' ' + printed)
        && !/עדת ישורון/.test(sealHebrew + ' ' + printed)) {
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ["Khal Adath Jeshurun (Breuer's)"];
    }
    /* v192 mirror: Arabic-script Manchester token (مانچيستير)
       script-substituted by the reader, same picker/gate. */
    else if (/מנסטר|מנצסטר|מנוסר|מנטסור|מאנשעסטער|מנשסטר|مانچيستير|مانشستر|مانچستر/.test(sealHebrew + ' ' + printed)
        && /בד|מהדרין|מחדרין/.test(sealHebrew + ' ' + printed)
        && !/איגוד/.test(sealHebrew + ' ' + printed)) {
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Manchester Beis Din',
        'Machzichei Hadass Communities (Manchester)'];
    }
    /* v231 wsC mirror: exact פיקוח מזון wording names the
       unauthorized Igud body, never the BIR/Thailand picker. */
    else if (/איגוד (ה)?רבנים/.test(sealHebrew + ' ' + printed)
        && /פיקוח מזון/.test(sealHebrew + ' ' + printed)) {
      sym.name = "Igud HaRabbanim B'Yisrael Pikuch Mazon";
      sym.candidates = [sym.name];
    }
    else if (/איגוד (ה)?רבנים/.test(sealHebrew + ' ' + printed)
        && !/ו+ע?סטהי+ם|מנצסטר|westheim|manchester/i.test(sealHebrew + ' ' + printed)) {
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['BIR Badatz Iggud Rabbonim', 'Igud Rabbanim (Thailand)'];
    }
    else if (/מחפוד/.test(sealHebrew + ' ' + printed)
        && /פיקוח|השגח|בד|יורה דעה/.test(sealHebrew + ' ' + printed)) {
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Badatz Yoreh Deah'];
    }
    else if (/קופנהגן|דנמרק/.test(sealHebrew + ' ' + printed)
        && /כשר|רבנות/.test(sealHebrew + ' ' + printed)) {
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Chief Rabbinate of Denmark'];
    }
    else if (!letters && shape.includes('triangle')
        && !/recycl|warning|yield|caution/i.test(marksText + ' ' + printed)) {
      /* v172: triangle outline, letters dropped in transcription
         (Triangle K / cRc Chicago family) — picker with both
         triangle bodies, never unreadable with no tile. Recycling/
         warning triangles are non-seals, excluded above. */
      sym.name = 'Triangle seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Triangle K', 'cRc Chicago Rabbinical Council'];
    }
    else if (letters === 'SK' && !/stockholm/i.test(printed)) {
      /* SK is not SHK: a dropped H is plausible, assertion is not.
         Picker tile only (client mirror). */
      sym.name = 'SK symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['SHK'];
    }
    else if (letters === 'K' && /\bleaf\b/i.test(marksText)
        && !/pot yisroel/i.test(printed)) {
      /* Leaf-K (K Pot Yisroel half-leaf mark) is not Plain K and
         not Schlesinger's plain K: picker both. */
      sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Plain K', 'K Pot Yisroel'];
    }
    else if (/earth\s?kosher/i.test(printed + ' ' + marksText)
        || (/globe|continents?/i.test(marksText) && /^K[PD]?$/.test(letters)))
      sym.name = 'Earth Kosher';
    else if (flank && letters !== flank[1] && /^K[PD]?$/.test(letters || 'K')) {
      /* v179 wsA mirror: vertical/stacked flank letters are side
         text, not seal identity — picker, never asserted. */
      if (/vertical|stacked/i.test(marksText))
        pickerK([...new Set([flank[1] === 'RCC' ? 'RCC' : flank[1],
          'KOF-K', 'OK', 'RCC', 'Star-K', 'Plain K'])]);
      else sym.name = flank[1] === 'RCC' ? 'RCC' : flank[1];
    }
    else if (/letters?\s+LBD\b|LBD\s+inside/i.test(marksText) && letters === 'K')
      sym.name = 'KLBD';
    else if (/letters?\s+R[CO]Q\b|RCQ\s+inside/i.test(marksText) && letters === 'K')
      pickerK(['KOF-K', 'OK', 'RCC', 'Plain K']);
    else if (letters !== 'EKB'
        && /\b(belz kosher supervision|vaad hakashr(us|uth) belz)\b/i.test(printed + ' ' + marksText))
      /* ws1 Dec 21/22 mirror: exact printed alias of cRc-listed Vaad
         Hakashrus Belz USA wins over the Eckstein surname rule. */
      sym.name = 'Vaad Hakashrus Belz USA';
    else if (letters === 'EKB' || /\beckstein\b/i.test(printed + ' ' + marksText)
        || (letters === 'EK' && /oval/i.test(shape + ' ' + marksText) && /kosher/i.test(printed + ' ' + marksText)))
      /* v168: EKB oval + Eckstein diamond = one certification,
         identified outright unknown/Check; EK from stylized-E oval
         is not Eastern Canada/Maine EK. */
      sym.name = 'EKB — Rabbi Usher Anshel Eckstein (Belz)';
    else if (!/ok kosher certification/i.test(printed)
        && (genericPrinted || /^ok kosher$/i.test(printed.trim()))
        && (((letters === 'OK' || letters === 'BK')
            && (shape.includes('circle-single-ring') || shape.includes('oval')))
          || (letters === 'K' && shape.includes('circle')
            && /\b(dots?|dotted|gallows|hanging stroke|oval)\b/i.test(marksText))))
      /* v227 K-geometry veto (client mirror): OK requires a single
         K in a circular ring, no dots/gallows, no second letter.
         Two letters (OK/BK) or dot/gallows/oval marks on a circled
         K picker among K-bodies, never asserted OK. Exact circled
         K and exact printed OK Kosher Certification naming keep
         their assertion paths; KD (circled K + dairy suffix) is
         handled below and is not a second seal letter. */
      pickerK(['OK', 'BK Kosher (Balkan Kosher)', 'Plain K']);
    else if (letters === 'KD' && shape.includes('circle')
        && (/^D(-P)?$/i.test(String(sym.kashrusModifier || '').trim())
            || /^D$/i.test(String(sym.adjacentText || '').trim()))
        && genericPrinted && benignMarks && !sym.hasHebrewText
        && !(Number(sym.starPoints) >= 5)) {
      /* v176 ws2 mirror of client: circled K + dairy designation
         merged into letters, D also carried as modifier/adjacent,
         no distinguishing marks = OK with D suffix. KP excluded
         (globe-KP is Earth Kosher, handled above). */
      sym.name = 'OK'; sym.candidates = ['OK'];
      sym.adjacentText = sym.adjacentText || 'D';
      sym.kashrusModifier = sym.kashrusModifier && sym.kashrusModifier !== 'none'
        ? sym.kashrusModifier : 'D';
    }
    else if (letters === 'KD' && shape.includes('circle'))
      pickerK(['OK', 'Plain K']);
    else if (letters === 'OK' && /^(box|square|other)$/.test(shape))
      pickerK(['OK', 'Plain K']);
    else if ((letters === 'K' || letters === 'OK')
        && shape.includes('double-wall')
        && (genericPrinted || /certified/i.test(printed)))
      /* K double-wall family (NKC/Croatia/ring-text bodies); a
         distinctive printed agency name resolves below instead.
         Bare U double-wall is an OU transcription variant — crop
         proof gates its green, identity stays OU. */
      pickerK(['OK', 'Star-K', 'KOF-K', 'RCC', 'NKC', 'MK', 'Plain K']);
    else if ((letters === 'K' || letters === 'U') && shape.includes('circle')
        && Array.isArray(sym.bbox)
        && ((sym.bbox[2]-sym.bbox[0]) / Math.max(1, sym.bbox[3]-sym.bbox[1]) < 0.4
            || (sym.bbox[2]-sym.bbox[0]) / Math.max(1, sym.bbox[3]-sym.bbox[1]) > 2.5)
        && genericPrinted) {
      /* A circled letter's box is roughly square; a very wide/tall box
         means another outline overlaps the circle (Dec 21 muffins:
         K-in-circle + pot outline, aspect 0.34, asserted OK). Picker. */
      if (letters === 'U') { sym.name = 'U symbol (unconfirmed)';
        sym.needsPicker = true; sym.candidates = ['OU', 'Plain K']; }
      else pickerK(['OK', 'KOF-K', 'RCC', 'Plain K']);
    }
    else if ((letters === 'K' || letters === 'U')
        && shape.includes('circle') && !shape.includes('double-wall')
        && /^((square |rectangular )?(box|border)( border)?( enclosing the circle)?\s*)+$/i
             .test(marksText.trim())
        && genericPrinted && !sym.hasHebrewText
        && !(Number(sym.starPoints) >= 5)
        && !/[\u0590-\u05FF]/.test(sealHebrew + printed)) {
      /* v177 ws2 mirror: circled K/U in a plain square/box frame
         is still OK/OU; frame wording only, no Hebrew/star. */
      sym.name = letters === 'K' ? 'OK' : 'OU';
      sym.candidates = [sym.name];
    }
    else if (letters === 'K' && /^(box|square)$/.test(shape)
        && /double[- ](lined|border|line)/i.test(marksText)
        && genericPrinted && !sym.hasHebrewText
        && !(Number(sym.starPoints) >= 5)
        && !/[\u0590-\u05FF]/.test(sealHebrew + printed)) {
      /* v177 ws2 mirror: double-border box K + KOSHER = TK seal
         with T dropped; single-border boxed K pickers below. */
      sym.name = 'TK'; sym.candidates = ['TK'];
    }
    else if ((letters === 'K' || letters === 'U') && shape.includes('circle')
        && (!benignMarks || !genericPrinted)
        && (genericPrinted || /certified/i.test(printed))
        && !(letters === 'K' && /five[- ]point|star|hebrew/i.test(marksText + ' ' + sealHebrew))) {
      /* Extra marks / other printed wording on a circled letter:
         crescent, map/partial outline, hologram, CERTIFIED KOSHER ring text, etc. Picker, never OK/OU.
         (Certified Corporation vetoed above, v209.)
         Star/Hebrew Pride evidence keeps its dedicated picker below. */
      if (letters === 'U') { sym.name = 'U symbol (unconfirmed)';
        sym.needsPicker = true; sym.candidates = ['OU', 'Plain K']; }
      else pickerK(['OK', 'KOF-K', 'RCC', 'Plain K']);
    }
    else if (!letters && shape.includes('star') && Number(sym.starPoints) === 6) {
      /* Counted six-point star (Magen David) is never Star-K
         (five-point): no Star-K candidate; unconfirmed seal. */
      sym.name = 'Seal (unreadable, unconfirmed)'; sym.needsPicker = true;
      sym.candidates = [sym.name];
    }
    else if (!letters && shape.includes('star')
        /* v206: named-Hebrew ring falls through to Hebrew
           naming / Pride guard — no Star-K tile (v191). */
        && !/הרב|הרה/.test(normHe(sealHebrew + ' ' + String(sym.hebrewRaw || '')))
        && normHe(sealHebrew + ' ' + String(sym.hebrewRaw || '')).split(/\s+/)
             .filter(t => t.length >= 3 && /[\u0590-\u05FF]/.test(t)
               && !/^(כשר|כשרות|הכשרות|ועד|בהשגחת|השגחת|למהדרין|מהדרין|פרווה|חלבי|בשרי|לפסח|בולטימא|דבולטימא|לטימא|דלטימא|שלטימא|דלטוטימא|רבנות|דכשרות)$/.test(t)).length < 2)
      /* Decorative star with no K transcribed inside is not Star-K. */
      pickerK(['Star-K', 'Plain K']);
    else if (letters === 'K' && /^(box|square)$/.test(shape)
        && /^kashrus$/i.test(printed.trim())
        && !sym.hasHebrewText && !/[\u0590-\u05FF]/.test(sealHebrew + printed)) {
      /* v179 wsB mirror: boxed K + bare KASHRUS = TK picker. */
      sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['TK'];
    }
    else if (letters === 'K' && /^(box|square)$/.test(shape)
        && /five[- ]point/i.test(marksText)
        && Number(sym.starPoints) !== 6
        && !/trapezoid|flag|scroll|rosette|ribbon|globe|heart|kof/i.test(marksText + ' ' + printed)
        && !/inspected|department of agriculture|organic|vegan|halal/i.test(printed)
        && !/הרב|הרה/.test(sealHebrew)
        && (!/[\u0590-\u05FF]/.test(sealHebrew)
            || /בית יוסף/.test(sealHebrew)
            || !normHe(sealHebrew).split(/\s+/).filter(t => t.length >= 3
                 && !/^(כשר|כשרות|הכשרות|ועד|בהשגחת|השגחת|למהדרין|מהדרין|פרווה|חלבי|בשרי|לפסח|בולטימא|דבולטימא|לטימא|דלטימא|שלטימא|דלטוטימא|רבנות|דכשרות)$/.test(t)).length))
      /* v194 mirror: boxed/square K + five-point star marks —
         Star-K tile first (generic boxed picker had none), בית
         יוסף wording its tile, cap 8, picker only. */
      pickerK(['Star-K',
        ...(/בית יוסף/.test(sealHebrew) ? ['Badatz Beit Yosef'] : []),
        'KOF-K', 'OK', 'RCC', 'TK', 'KSA', 'Plain K'].slice(0, 8));
    else if (letters === 'K' && /^(box|square)$/.test(shape)
        && !/trapezoid|flag|scroll|rosette|ribbon|globe|heart|kof/i.test(marksText + ' ' + printed))
      /* Boxed K is not a clear bare K: K-geometry picker. TK (boxed TK)
         and KSA (boxed KSA) lose their trailing letters in transcription
         (Dec 21 labeled set: Alani TK, bay-leaves KSA both read boxed K),
         so both belong in this picker family. */
      pickerK(['KOF-K', 'OK', 'RCC', 'TK', 'KSA', 'KN', 'Ko Kosher', 'Plain K']);
    else if (letters === 'KS') {
      /* v179 wsB mirror: boxed KS = KSA geometry, circular KS =
         Soloveichik ring geometry; KS (Strasbourg, Check) tile
         always present — conflict never forced onto a green. */
      sym.name = 'KS symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = /^(box|square)$/.test(shape) ? ['KSA', 'KS']
        : shape.includes('circle')
          ? ['KS — Soloveichik Rabbinic Supervision', 'KS']
          : ['KSA', 'KS — Soloveichik Rabbinic Supervision', 'KS'];
    }
    else if (letters === 'M' && /^(box|square|circle.*|oval)$/.test(shape) && genericPrinted) {
      /* M alone in any enclosure: MK Montreal/Manchester lose the K
         (Dec 21 tostadas: M in double-wall circle, Hebrew ring). */
      sym.name = 'M symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['MK', 'Plain K'];
    }
    else if (letters === 'K' && /^\s*LBD\s*$/i.test(printed)
        || (letters === 'K' && /\bLBD\b/.test((marksText + ' ' + printed).toUpperCase())
            && /house|roof/i.test(marksText))) {
      /* KLBD house-outline K with LBD subscript (Dec 21 Biscoff): the
         subscript read as printed text, not flanking letters. */
      sym.name = 'KLBD';
    }
    else if (letters === 'K' && /tower|building|space needle|state outline/i.test(marksText)
        && !/\busa\b|united states/i.test(marksText)
        && !/circle|star|heart|scroll/i.test(shape)) {
      /* K merged with a tower/building/state outline (Oregon Kosher,
         Seattle Vaad Space Needle): a logo geometry, never Plain K. */
      pickerK(['Oregon Kosher', 'Plain K']);
    }
    else if (!letters && /menorah/i.test(marksText)
        && /הרבנות הראשית/.test(sealHebrew) && /תא|תל אביב/.test(sealHebrew.replace(/[\"״׳']/g, ''))) {
      sym.name = 'Rabbanut Tel Aviv-Yafo';
    }
    else if (!letters && /crown/i.test(marksText) && /cloud|arch|heart/i.test(marksText)
        && /[\u0590-\u05FF]/.test(sealHebrew + marksText)
        && !hebrewAgency([printed, sealHebrew, sym.hebrewRaw].filter(Boolean).join(' '))) {
      /* Beit Yosef cloud/crown Hebrew seal, wording garbled: picker
         must carry Beit Yosef, not only Denver/Plain. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      /* v178: client narrows picker tiles to Beit Yosef only;
         server candidate set unchanged — narrowing it here made
         the client dedupe drop identified Spiegel secondaries
         in replay (4 rows). Server ceiling stays picker. */
      sym.candidates = ['Badatz Beit Yosef', 'Scroll K', 'Plain K'];
    }
    else if (!letters && /בהשגחת כשרות למהדרין/.test(sealHebrew + ' ' + String(sym.hebrewRaw || ''))
        && !/שפיגל|שופיגל/.test(normHe(sealHebrew + ' ' + printed))
        && /toothed|ribbon|banner|scrollwork/i.test(marksText)) {
      /* Spiegel toothed/ribbon seal wording בהשגחת כשרות למהדרין.
         v216: when the ring also names שפיגל (cached idx
         80/222/564/654/671 משולם נתן שפיגל) the client asserts
         Rabbi Meshulam Natan Spiegel outright — fall through
         to hebrewAgency naming instead of this picker. The
         generic phrase alone stays picker-only. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Rabbi Meshulam Natan Spiegel', 'Scroll K', 'Plain K'];
    }
    else if (!letters && shape === 'circle-double-wall'
        && /ribbons?\b/i.test(marksText)
        && /hebrew/i.test(marksText)
        && genericPrinted
        && /[\u0590-\u05FF]/.test(sealHebrew + ' ' + printed)
        && !/שפיגל|שופיגל|למהדרין|טארטיק|באבאד|ירושלים|יורושלים|בית יוסף|חתם|איגוד|מחזיקי|הרב|הרה|דומץ/.test(normHe(sealHebrew + ' ' + printed))) {
      /* v187 mirror: letterless double-wall ribbon seal with a
         garbled/generic Hebrew ring (cached 4/4 Hameyuchud among
         unknown/no-tile; Spiegel/Minchas/Blue Ribbon separated
         by wording above, named-rabbi/rosette-only excluded).
         Picker of the four ribbon-seal bodies, never asserted. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ["Beth Din Hameyuchud L'inyonei Kashrus",
        'Beth Din Minchas Chinuch', 'Rabbi Meshulam Natan Spiegel',
        'Blue Ribbon Kosher'];
    }
    else if (!letters && /star/i.test(marksText) && /hebrew/i.test(marksText)
        && !/five[- ]point/i.test(marksText) && genericPrinted
        && Number(sym.starPoints) !== 6
        && shape.includes('circle')
        /* v191 mirror: named-Hebrew ring (הרב... / בית השחיטה...מאנסי)
           is a different body with decorative stars, never a sole
           Star-K tile; generic/Baltimore-compatible Hebrew keeps it. */
        && normHe(sealHebrew + ' ' + String(sym.hebrewRaw || '')).split(/\s+/)
             .filter(t => t.length >= 3 && /[\u0590-\u05FF]/.test(t)
               && !/^(כשר|כשרות|הכשרות|ועד|בהשגחת|השגחת|למהדרין|מהדרין|פרווה|חלבי|בשרי|לפסח|בולטימא|דבולטימא|לטימא|דלטימא|שלטימא|דלטוטימא|רבנות|דכשרות)$/.test(t)).length < 2
        && !/הרב|הרה/.test(normHe(sealHebrew + ' ' + String(sym.hebrewRaw || '')))) {
      /* Star inside circle + Hebrew ring, letters dropped (Pride milk
         variant): Star-K picker, never unreadable-check only. */
      sym.name = 'K in star (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Star-K'];
    }
    else v157 = false;
    if (v157) {
      if (!sym.candidates.length) sym.candidates = [sym.name];
    } else {
    const exactGeom = (letters === 'U' && shape.includes('circle'))
      || (letters === 'K' && (shape.includes('star') || Number(sym.starPoints) === 5));
    const heAgency = exactGeom ? '' : hebrewAgency([printed, sealHebrew, sym.hebrewRaw, sym.modifierText].filter(Boolean).join(' ')); /* ws1: modifierText carries stripped מהדרין tier wording */
    if (heAgency && KNOWN[letters]
        && /^Rabbi .*\(Hebrew seal\)$/.test(heAgency)) sym.name = KNOWN[letters];
    else if (heAgency) { sym.name = heAgency; sym.needsPicker = false; if (!sym.hebrewRaw && /[\u0590-\u05FF]/.test(printed)) sym.hebrewRaw = printed; }
    else if (letters === 'U' && shape.includes('circle') && /registered|trademark|circled r|®/i.test([printed, sym.marks, sym.description].filter(Boolean).join(' '))) { sym.name='Seal (unreadable, unconfirmed)'; sym.needsPicker=true; }
    else if ((letters === 'U' || letters === 'OU') && shape.includes('circle')) sym.name = 'OU';
    else if (/^O?U(DP|PD|DE|D|P|M)$/.test(letters) && shape.includes('circle')) {
      /* Circled U with designation merged into letters, incl. two-letter
         suffixes (#53 recheck: letters 'UD-P' asserted agency 'D-P').
         UD/UD-P/OU-D-P are OU + designation, never a D-P agency. */
      const suf = letters.replace(/^O?U/, '');
      sym.name = 'OU';
      sym.adjacentText = /^(DP|PD)$/.test(suf) ? 'D-P' : (sym.adjacentText || suf);
      if (suf.includes('P')) sym.kashrusModifier = sym.kashrusModifier || 'P';
    }
    else if (letters === 'K' && /rosette|ribbon/i.test([printed, sym.marks, sym.description].filter(Boolean).join(' '))
        && !/quebec|rabbinat|chief rabbinate/i.test(printed)
        && !/\b(NKC|KRCC|RCC|KLBD|EKB|ORC|KSA|MK|KM|TK|KA)\b/i.test([sym.marks, sym.description].filter(Boolean).join(' '))) sym.name = 'Blue Ribbon Kosher';
    else if (letters === 'K' && /globe|continents?|earth kosher/i.test([printed, sym.marks].filter(Boolean).join(' '))) sym.name = 'Earth Kosher';
    else if (letters === 'K'
        && !(Number(sym.starPoints) >= 5 || shape.includes('star')
             || /\bstar\b|five[- ]point/i.test([sym.marks, sym.description].filter(Boolean).join(' ')))
        && (() => { const t = [printed, sym.adjacentText, sym.modifierText, sym.marks, sym.description].filter(Boolean).join(' ');
          /* Kof-K shape descriptions vary run to run (#20/#22 recheck:
             'stylized Hebrew letter shin' / 'rounded box outline' missed
             the v130 phrases and asserted Plain K). Strong shape wording
             names KOF-K as before; weaker box-outline wording needs the
             printed CHOMETZ/K OMETZ status line Kof-K seals carry;
             CHOMETZ wording alone is picker evidence, never Plain K.
             Star evidence is excluded above so Pride/Star-K branches
             below still win; bare K with none of this is unchanged. */
          /* v177 ws2 mirror: flag block(s) is Kof-K geometry
             (singular missed before); enclosed shape still
             pickers in the branch below. */
          const strong = /kof[- ]?k|trapezoid|offset flag|banner flag|flag blocks?\b|hebrew letter shaped|stylized hebrew letter|shin[- ]shaped|hebrew letter (?:shin|k[ao]f)/i.test(t);
          const weak = /stylized box outline|rounded box outline|box outline|stylized outline|barrel outline|flanking blocks/i.test(t);
          const chometz = /\bchometz\b|\bk\s*ometz\b|חמץ/i.test(t);
          /* CHOMETZ alone only counts on a plain/box K: a circled K is
             OK and a triangle/scroll K keeps its own identity below. */
          /* v186 mirror: trapezoid/flag marks PLUS wavy lines /
             lines / stripes is the K-with-lines (K pareve,
             no-ruling) transcription, not exact Kof-K geometry
             (true flag blocks carry no lines) — picker, never
             asserted KOF-K. Double-border-line is TK geometry. */
          const lined = /trapezoid|flag/i.test(t)
            && /wavy|\blines?\b|stripes/i.test(t)
            && !/double[- ](lined|border|line)/i.test(t);
          sym._kofkEvidence = lined ? 'lined'
            : strong ? 'shape'
            : ((weak || chometz) && /^(other|box|square|)$/.test(shape) ? 'chometz' : '');
          return !!sym._kofkEvidence; })()) {
      if (sym._kofkEvidence === 'chometz' || sym._kofkEvidence === 'lined' || /circle|square|oval|triangle|star|diamond/.test(shape)) {
        sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ['KOF-K', 'Plain K'];
      } else sym.name = 'KOF-K';
      delete sym._kofkEvidence;
    }
    else if (letters === 'K' && shape.includes('diamond')) { sym.name = 'Diamond K (unconfirmed)'; sym.needsPicker = true; sym.candidates = ['Diamond K']; }
    else if (letters === 'K' && (Number(sym.starPoints) === 6 || /magen|six[- ]point|kosher in |shitrit/i.test([printed, sym.marks, sym.description, out.labelText].filter(Boolean).join(' ')))) {
      // K in a Magen David (common-single-07 Metaxa: Kosher in Greece /
      // Rabbi Shitrit Eliahu) is NOT five-pointed Star-K. Wrong-agency
      // green live Dec 16; never derive Star-K from a six-pointed star
      // or from seal wording naming a different authority.
      sym.name = printed || 'K in Magen David (unconfirmed)';
      sym.needsPicker = false;
    }
    else if ((letters === 'K' || !letters)
        && (shape.includes('star') || Number(sym.starPoints) === 5
            || /\bstar\b|five[- ]point|hebrew[- ]ring/i.test([sym.marks, sym.description].filter(Boolean).join(' ')))
        && (sym.hasHebrewText || /[\u0590-\u05FF]/.test([printed, sym.hebrewRaw].filter(Boolean).join(' '))
            || /hebrew/i.test([sym.marks, sym.description].filter(Boolean).join(' ')))) {
      // Star + Hebrew ring variant (Pride of the Farm): five-point
      // star + K with Hebrew ringed around it, small in a corner.
      // Whatever shape was reported (star/circle/other — the ring of
      // Hebrew letters reads as a circle at label scale), Hebrew in
      // or around a star is never a bare circled K, so never OK and
      // never Plain K / no-symbol. Counted five points = Star-K;
      // points unconfirmed = picker (Star-K tile), confidence low.
      // Six-point/Magen and rosette/globe/kof-k branches above win
      // first, so this cannot swallow those lookalikes.
      /* v206: a NAMED Hebrew ring (הרב חיים מרדכי קאהן /
         בית השחיטה מאנסי — v191 guard tokens; generic/Baltimore
         wording exempt) contradicts Star-K identity however exact
         the five-point geometry: never asserted Star-K and no
         Star-K tile (v191/v194 precedent) — Hebrew wording
         naming / unknown-Check decides. */
      const namedHe206 = /הרב|הרה/.test(normHe(sealHebrew + ' ' + String(sym.hebrewRaw || '')))
        || normHe(sealHebrew + ' ' + String(sym.hebrewRaw || '')).split(/\s+/)
             .filter(t => t.length >= 3 && /[\u0590-\u05FF]/.test(t)
               && !/^(כשר|כשרות|הכשרות|ועד|בהשגחת|השגחת|למהדרין|מהדרין|פרווה|חלבי|בשרי|לפסח|בולטימא|דבולטימא|לטימא|דלטימא|שלטימא|דלטוטימא|רבנות|דכשרות)$/.test(t)).length >= 2;
      if (namedHe206) { const heNamed206 = hebrewAgency([printed, sealHebrew, sym.hebrewRaw, sym.modifierText].filter(Boolean).join(' '));
        if (heNamed206) { sym.name = heNamed206; sym.needsPicker = false; sym.candidates = [heNamed206]; }
        else { sym.name = 'K in star (unconfirmed)'; sym.needsPicker = true; sym.candidates = []; } }
      else if (Number(sym.starPoints) === 5) { sym.name = 'Star-K'; sym.candidates = ['Star-K']; }
      else { sym.name = 'K in star (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ['Star-K']; }
      sym.hasHebrewText = true;
    }
    else if (letters === 'K' && Number(sym.starPoints) === 5 && !shape.includes('circle')
        && Array.isArray(sym.bbox) && Math.min(sym.bbox[2]-sym.bbox[0], sym.bbox[3]-sym.bbox[1]) < 60
        && !/hebrew/i.test(marksText + ' ' + sealHebrew)) {
      /* Small K-in-star (bbox min dimension <60/1000): decorative and
         footnote stars hallucinate a K inside (Dec 21 labeled set:
         yams/garlic/salt stars, all min<=56; true Star-K seals on
         packages measured min>=68). Picker, never asserted Star-K;
         crop proof / picker tap decides. No-bbox close-ups unchanged. */
      sym.name = 'K in star (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Star-K', 'Plain K'];
    }
    else if (letters === 'K' && Number(sym.starPoints) === 5 && !shape.includes('circle')) sym.name = 'Star-K';
    else if ((letters === 'K' || !letters)
        && (shape.includes('star') || /\bstar\b|five[- ]point/i.test([sym.marks, sym.description].filter(Boolean).join(' ')))) {
      // Star point count unconfirmed (or K itself unreadable in a
      // star): a Magen David misread as a star greened as Star-K
      // live twice (common-single-07). Star-K requires an explicitly
      // counted FIVE-pointed star; otherwise picker, never Plain K
      // and never dropped as no-symbol.
      sym.name = 'K in star (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['Star-K'];
    }
    else if (/^K[PD]$/.test(letters) && shape.includes('triangle')) { sym.name = 'Triangle K'; sym.adjacentText = sym.adjacentText || letters[1]; }
    else if (letters === 'K' && shape.includes('triangle')) sym.name = 'Triangle K';
    else if (letters === 'K' && shape.includes('circle')
        && (Number(sym.starPoints) === 5 || sym.hasHebrewText || /[\u0590-\u05FF]/.test([printed, sym.hebrewRaw].filter(Boolean).join(' '))
            || /\bstar\b|five[- ]point|hebrew/i.test([sym.marks, sym.description].filter(Boolean).join(' ')))) {
      // Pride of the Farm milk Dec 19: Star-K variant (star outline,
      // Hebrew words ringed around it) read as shape=circle-single-ring
      // and derived OK with high confidence — wrong-agency green.
      // A bare circled K has no star and no Hebrew; either signal
      // contradicts OK. Picker OK vs Star-K, never assert either.
      sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
      /* v205 mirror: counted five-point star evidence leads
         Star-K (cached idx 551, Baltimore Hebrew garble);
         Hebrew-only/generic-star and named-Hebrew rings keep
         OK first. Same candidates, order only. */
      sym.candidates = (Number(sym.starPoints) === 5
          || /five[- ]point/i.test([sym.marks, sym.description].filter(Boolean).join(' ')))
        && Number(sym.starPoints) !== 6
        && !/six[- ]point/i.test([sym.marks, sym.description].filter(Boolean).join(' '))
        && !/הרב|הרה/.test(sealHebrew)
        && normHe(sealHebrew).split(/\s+/).filter(t => t.length >= 3
            && !/^(כשר|כשרות|הכשרות|ועד|בהשגחת|השגחת|למהדרין|מהדרין|פרווה|חלבי|בשרי|לפסח|בולטימא|דבולטימא|לטימא|דלטימא|שלטימא|דלטוטימא|רבנות|דכשרות)$/.test(t)).length < 2
        ? ['Star-K', 'OK'] : ['OK', 'Star-K'];
    }
    else if (letters === 'OK' || (letters === 'K' && shape.includes('circle')
        && !/heart|scroll|peru|map[- ]outline|klbd|subscript|st\.\s?k|tablet/i.test([printed, sym.marks, sym.description].filter(Boolean).join(' ')))) {
      // Circled K = OK, certain and recommended (Sholom Dec 17, ROTEL).
      // Only one Circle K exists; generic is Plain K (bare, no circle).
      // Kof-K flags / globe / rosette were derived above; KLBD needs
      // subscript LBD letters actually read (letters=KLBD).
      sym.name = 'OK'; sym.candidates = ['OK']; sym.needsPicker = false;
    }
    else if (letters === 'K' && /peru/i.test([printed, sym.marks, sym.description, shape].filter(Boolean).join(' '))) sym.name = 'K in Peru outline (Benhamu)';
    else if (letters === 'K' && /map[- ]outline|country outline|irregular outline/i.test([printed, sym.marks, sym.description, shape].filter(Boolean).join(' '))) {
      /* v177 ws2 mirror: USA/United States outline drops the
         Peru tile; bare map outline keeps both map bodies.
         v226 mirror: state wording leads Wisconsin, generic
         map wording leads Peru. */
      sym.name = 'K in map outline (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = /\busa\b|united states/i.test([printed, sym.marks, sym.description].filter(Boolean).join(' '))
        ? ['Kosher Supervisors of Wisconsin']
        : /\bstate\b/i.test([printed, sym.marks, sym.description].filter(Boolean).join(' '))
          ? ['Kosher Supervisors of Wisconsin', 'K in Peru outline (Benhamu)']
          : ['K in Peru outline (Benhamu)', 'Kosher Supervisors of Wisconsin'];
    }
    else if (letters === 'K' && /heart/i.test([printed, sym.marks, sym.description, shape].filter(Boolean).join(' '))) sym.name = 'Heart K';
    else if (letters === 'K' && /scroll/i.test([printed, sym.marks, sym.description, shape].filter(Boolean).join(' '))) { sym.name = 'Scroll K'; if (!/p\.?\s?y\.?|\bPY\b|denver|vaad/i.test([printed, sym.adjacentText, sym.kashrusModifier].filter(Boolean).join(' '))) { sym.needsPicker = true;
      /* v177 ws2 mirror: shape read as scroll narrows picker to
         Denver vs Plain K; box + scroll-ends keeps family. */
      if (shape.includes('scroll')) sym.candidates = ['Scroll K', 'Plain K']; } }
    else if (letters === 'K') {
      const sealText = [printed, sym.marks, sym.description].filter(Boolean).join(' ');
      if (/\b(lines?|stripes?|bars?)\b/i.test(sealText)) {
        sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ['Plain K'];
      } else if (/\b(kosher|dairy|meat|passover|pesach|cholov)\b/i.test(sealText)) {
        // K with KOSHER/DAIRY wording as part of the seal may be an org mark: picker first.
        sym.name = 'K symbol (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = /dairy/i.test(sealText) && /kosher/i.test(sealText) ? ['Plain K', 'Kosher Dairy Miami'] : ['Plain K'];
      } else sym.name = shape.includes('square') ? 'Boxed K' : 'Plain K';
    }
    else if (letters === 'EUK' || /^eu[- ]?k$/i.test(printed.trim()))
      sym.name = 'EU-K EuroKosher / Badatz Mehadrin Milan';
    else if (letters === 'KP' && shape.includes('circle')
        && !(/^P$/i.test(String(sym.adjacentText || '').trim())
          || /^P$/i.test(String(sym.kashrusModifier || '').trim())
          || /ok kosher/i.test(printed))) {
      /* v259 (Polar herring): KP both letters inside the circle is
         an unidentified KP mark, NOT circled-K/OK. Only a P
         evidenced outside the ring (adjacent/modifier) is the
         OK-P suffix below. KP alone never greens. */
      sym.name = 'KP'; sym.candidates = ['KP'];
    }
    else if (/^K[PD]$/.test(letters) && shape.includes('circle')
        && !sym.hasHebrewText && !(Number(sym.starPoints) >= 5)) {
      /* Circled K + designation suffix read as letters KP/KD (#48
         OK-P wine): same seal as bare circled K = OK, suffix kept.
         Hebrew/star evidence still routes to Pride picker above. */
      sym.name = 'OK'; sym.candidates = ['OK'];
      sym.adjacentText = sym.adjacentText || letters[1];
      if (letters[1] === 'P') sym.kashrusModifier = 'P';
    }
    else if (letters === 'KCC' || letters === 'KC' || letters === 'CKC') {
      /* Letter-collision family: KCC/KC/CKC are transcriptions of
         several distinct seals (Charleston KCC, rotated United
         Mehadrin UMK oval, KC bodies, circled-K OK) — picker with
         competing candidates whatever shape was reported; the
         client classifySymbol set carries the actual tiles. */
      sym.name = letters + ' symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = letters === 'KC' ? ['KC (Kurson)', 'KC', 'UMK', 'OK'] : ['KCC', 'CKC', 'OK', 'UMK'];
    }
    else if (/new square/i.test([printed, sym.marks, sym.description].filter(Boolean).join(' '))) {
      // Wording wins over a letter misread (Dec 19 tap close-up: clear
      // "NSK / New Square Kashrus" read letters=SHK and asserted the
      // not-recommended SHK). Printed agency wording is the evidence.
      sym.name = 'NSK'; sym.candidates = ['NSK'];
    }
    else if (/^(P|D|DE|DP|M)$/.test(letters) && !sym.hebrewRaw && !sym.hasHebrewText
        && !/[A-Za-z]{3,}/.test(printed.replace(/kosher|passover|pesach|dairy|meat|pareve/gi,''))) {
      /* v130 wine case: circled-U + P beside it read as a standalone
         seal letters='P' (circled letter missed), then asserted as
         unknown agency 'P' and the whole wine went Check-needed
         despite a clear OU-P primary + Hebrew secondaries. A lone
         designation letter is NEVER an agency: it is the suffix of
         a circled-letter seal whose letter was missed. Picker
         OU vs OK (symbol-only tiles), suffix preserved; never
         assert either, never display 'seal read as P'. */
      sym.name = 'Designation suffix (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['OU', 'OK'];
      sym.adjacentText = sym.adjacentText || (letters === 'DP' ? 'D-P' : letters);
      if (letters.includes('P')) sym.kashrusModifier = sym.kashrusModifier || 'P';
    }
    else if (letters === 'CRC') {
      /* CRC collision (Dec 21 screenshot): CRC in a CIRCLE was asserted
         as cRc Chicago (triangle seal). Shape is the identity —
         triangle = cRc Chicago, circle/oval = CRC Brooklyn/Hisachdus,
         bare CRC = picker, never an asserted body. Wording decides
         only with shape unread; contradiction pickers. */
      const wording = [printed, sym.marks, sym.description, sealHebrew].filter(Boolean).join(' ');
      const triangle = shape.includes('triangle');
      const round = /circle|oval|round|ring/.test(shape);
      const brooklynWords = /hisachdus|central rabbinical|brooklyn|התאחדות|המיוחד/i.test(wording);
      const chicagoWords = /chicago|crckosher/i.test(wording);
      if (triangle && !round && !(brooklynWords && !chicagoWords)) {
        sym.name = 'cRc Chicago Rabbinical Council'; sym.candidates = [sym.name];
      } else if (round && !triangle && !(chicagoWords && !brooklynWords)) {
        sym.name = "Beth Din Hameyuchud L'inyonei Kashrus"; sym.candidates = [sym.name];
      } else if (!triangle && !round && brooklynWords && !chicagoWords) {
        sym.name = "Beth Din Hameyuchud L'inyonei Kashrus"; sym.candidates = [sym.name];
      } else if (!triangle && !round && chicagoWords && !brooklynWords) {
        sym.name = 'cRc Chicago Rabbinical Council'; sym.candidates = [sym.name];
      } else {
        sym.name = 'CRC symbol (unconfirmed)'; sym.needsPicker = true;
        sym.candidates = ['cRc Chicago Rabbinical Council',
          "Beth Din Hameyuchud L'inyonei Kashrus"];
      }
    }
    else if (!letters && shape.includes('circle-single-ring')
        && benignMarks && genericPrinted && !sym.hasHebrewText
        && !/[\u0590-\u05FF]/.test(sealHebrew + printed + marksText)
        && (printed.trim()
            || /kosher|kashr|pareve|parve|dairy|passover|pesach|glatt|cholov|[\u0590-\u05FF]/i
              .test(String(out.labelText || '')))) {
      /* v179 wsA mirror: letterless single-ring circle, no marks/
         Hebrew/printed wording — symbols-only picker ceiling with
         the common circled-letter seals, never asserted. The
         screenshot guard below still demotes document logos. */
      sym.name = 'Seal (unreadable, unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['OU', 'OK', 'Star-K', 'KOF-K',
        'Kehilla Kosher Heart K Igud Hakashrus of Los Angeles',
        'Plain K'];
    }
    else if (!letters && shape.includes('oval') && genericPrinted
        && /double oval/i.test(marksText) && /\bdots?\b/i.test(marksText)
        && !/בדץ|רבנות|בהשגחת|בית יוסף|חתם|איגוד|העדה/
          .test(sealHebrew + printed)) {
      /* v179 wsA mirror: double-oval + dots + generic Hebrew only
         = UMK oval geometry family, picker-only. */
      sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = ['United Mehadrin Kosher',
        'Badatz Beit Yosef', 'Plain K'];
    }
    else if (KNOWN[letters]) sym.name = KNOWN[letters];
    else if (/national kosher supervision|makeitkosher|mehlman/i.test([printed, sym.marks, sym.description].filter(Boolean).join(' '))) sym.name = 'NKS (National Kosher Supervision)';
    else if (/tartikov/i.test(printed)) sym.name = 'Beth Din Minchas Chinuch';
    else if (/badatz mehadrin milan|eurokosher/i.test(printed)) sym.name = 'EU-K EuroKosher / Badatz Mehadrin Milan';
    else if (/[\u0590-\u05FF]/.test(printed)) { sym.name = printed; sym.hebrewRaw = sym.hebrewRaw || printed; }
    else if (printed
        && /kosher|kashr|rabbi|badatz|vaad|beth|beis|beit|\bdin\b|rabbin|certif|supervis|hashgacha|hechsher|kehilla|star-k|kof-k/i
          .test(printed + ' ' + marksText)) sym.name = printed;
    else if (printed && letters
        && printed.trim().toUpperCase().replace(/[^A-Z]/g, '') === letters) {
      /* Bare letters printed in the seal (KIP): unknown letters
         body, picker — not a brand line. */
      sym.name = letters + ' symbol (unconfirmed)'; sym.needsPicker = true;
      sym.candidates = [sym.name];
    }
    else if (printed) {
      /* v172: printed text with no agency context is a brand/badge/
         origin line (satisfaction badge, goût qualité, fabricado
         de origen, halal stamp) — never asserted as an agency.
         Unreadable picker; a real seal beside it still decides. */
      sym.name = 'Seal (unreadable, unconfirmed)'; sym.needsPicker = true;
      sym.candidates = [sym.name];
    }
    else if (sym.hebrewRaw || sym.hasHebrewText) { sym.name = 'Hebrew seal (unconfirmed)'; sym.needsPicker = true; }
    else if (letters) { sym.name = letters + ' symbol (unconfirmed)'; sym.needsPicker = true; }
    else { sym.name = 'Seal (unreadable, unconfirmed)'; sym.needsPicker = true; }
    } /* end v157 guard else */
    if (sym._exact257) { sym.name = sym._exact257;
      sym.candidates = [sym._exact257]; sym.needsPicker = false;
      delete sym._exact257; }
    // Parev/PARVE is pareve wording, never a Passover P (Emco BIR seal
    // "Kosher - Parev" and rotated OU PARVE both came back modifier P).
    if (/\b(parev|parve|pareve)\b|פרווה/i.test([printed, sym.hebrewRaw, out.labelText].filter(Boolean).join(' '))
        && !/passover|pesach|כשר\s+לפסח/i.test(String(out.labelText || ''))) {
      if (String(sym.kashrusModifier || '').toUpperCase() === 'P') sym.kashrusModifier = 'none';
      if (String(sym.adjacentText || '').trim().toUpperCase() === 'P' && /^(OU|BIR)/.test(sym.name || '')) sym.adjacentText = 'Pareve';
      if (sym.name === 'OU-P') sym.name = 'OU';
    }
    if (/parev\b/i.test(printed) && /^BIR/.test(sym.name || '')) sym.adjacentText = sym.adjacentText || 'Pareve';
    if (!sym.candidates.length) sym.candidates = [sym.name];
  }
  // Printed supervision line is seal evidence even if the hexagon itself
  // was unreadable (multi-seal-06 variance: labelText read 'Under
  // supervision of Badatz KF London' but seal came back unreadable).
  if (/badatz\s+KF\b|KF\s+London/i.test(String(out.labelText || '')) && !(out.symbols || []).some(x => x.name === 'KF')) {
    out.symbols = (out.symbols || []).filter(x => !/unreadable/i.test(x.name || ''));
    out.symbols.push({ letters:'KF', letterCount:2, characters:['K','F'], shape:'other', marks:'', printedAgencyText:'Badatz KF London', name:'KF', candidates:['KF'], needsPicker:false });
    out.sealCount = Math.max(Number(out.sealCount) || 0, out.symbols.length);
  }
  // Printed-name rescue: BIR / Mateh Asher wording read in labelText
  // while the seal itself came back unconfirmed (rotated packages).
  for (const [re, nm] of [[/badatz\s+ig+ud\s+rabb[oa]nim/i, 'BIR Badatz Iggud Rabbonim'],
                          [/מטה אשר|mateh asher/i, 'Rabbanut Mateh Asher'],
                          [/weissmand[el]+|rav of nitra/i, 'Rabbi Menachem Meir Weissmandel']]) {
    const host = (out.symbols || []).find(x => /unreadable|hebrew seal \(unconfirmed\)/i.test(x.name || '')
      || /^(kosher|pareve|parve|dairy|meat|glatt|mevushal)$/i.test(String(x.name || '').trim()));
    if (re.test(String(out.labelText || '')) && host && !(out.symbols || []).some(x => x.name === nm)) {
      host.name = nm; host.candidates = [nm]; host.needsPicker = false;
    }
  }
  // Eda Charedith rescue: ornamental Hebrew lines may land only in
  // labelText while the seal itself came back unreadable/Hebrew-unconfirmed
  // (Sholom screenshot Dec 16: חלבי כשר לפסח בהשגחת הבד"ץ ירושלים
  // העדה החרדית -> "No database symbol matched"). Eda is cRc-listed.
  // Rescue ONLY when העדה החרדית was literally read in labelText AND an
  // unreadable/Hebrew-unconfirmed seal exists to attach it to (keeping
  // that seal's bbox for the crop pair). Never invent a bbox-less Eda
  // beside already-named Hebrew agencies (Recanati: Beit Yosef / Chatam
  // Sofer / Almashali named — a labelText phrase must not add Eda).
  const edaHost = (out.symbols || []).find(x => /unreadable|hebrew seal \(unconfirmed\)/i.test(x.name || ''));
  const namedHebrew = (out.symbols || []).some(x => /Beit Yosef|Chatam Sofer|Chasam Sofer|Almashali|Marom HaGalil/.test(x.name || ''));
  if (isEda(out.labelText || '') && edaHost && !namedHebrew
      && !(out.symbols || []).some(x => x.name === 'Eda HaCharedith')) {
    edaHost.name = 'Eda HaCharedith'; edaHost.candidates = ['Eda HaCharedith'];
    edaHost.needsPicker = false;
    edaHost.printedAgencyText = edaHost.printedAgencyText || 'בהשגחת הבד״ץ ירושלים העדה החרדית';
    edaHost.hebrewRaw = edaHost.hebrewRaw || 'בהשגחת הבד״ץ ירושלים העדה החרדית';
    edaHost.hasHebrewText = true;
    out.sealCount = Math.max(Number(out.sealCount) || 0, out.symbols.length);
  }
  /* Local-rabbinate supervision line in labelText (v160): the seal
     itself read only as Hebrew/unreadable (modifier wording כשר
     חלבי) while the printed line names the certifier —
     בהשגחת הרבנות הראשית חיפה / "according to the Nahariya
     Rabbinate". Attach that named local rabbinate (unknown ruling
     = check, never green) to the unconfirmed seal, only when no
     seal is already named and a supervision context is present;
     a place name alone (address/manufacturer) never identifies. */
  { const label = String(out.labelText || '');
    const supervision = /בהשגחת|השגחת|under (the )?supervision|according to the|supervision of/i.test(label);
    const namedSeal = (out.symbols || []).some(x => !x.needsPicker
      && !/unconfirmed|unreadable/i.test(x.name || ''));
    const host = (out.symbols || []).find(x =>
      /unreadable|hebrew seal \(unconfirmed\)/i.test(x.name || ''));
    if (supervision && host && !namedSeal) {
      const places = [
        [/הרבנות הראשית חיפה|רבנות חיפה|מועצה דתית חיפה|haifa rabbinate|rabbinate of haifa/i, 'Rabbanut Haifa'],
        [/רבנות נהריה|מועצה דתית נהריה|nahariya rabbinate|rabbinate of nahariya/i, 'Rabbanut Nahariya'],
        [/הרבנות הראשית ירושלים|רבנות ירושלים|מועצה דתית ירושלים|jerusalem rabbinate|rabbinate of jerusalem/i, 'Rabbanut Jerusalem'],
        [/רבנות תל אביב|מועצה דתית תל אביב|tel aviv rabbinate|rabbinate of tel aviv/i, 'Rabbanut Tel Aviv-Yafo'],
        [/רבנות באר שבע|מועצה דתית באר שבע|beersheba rabbinate|rabbinate of beersheba/i, 'Rabbanut Beersheba'],
        [/רבנות נתניה|מועצה דתית נתניה|netanya rabbinate|rabbinate of netanya/i, 'Rabbanut Netanya'],
        [/רבנות אשדוד|מועצה דתית אשדוד|ashdod rabbinate|rabbinate of ashdod/i, 'Rabbanut Ashdod'],
        [/רבנות פתח תקו|מועצה דתית פתח תקו|petach tikva rabbinate|rabbinate of petach tikva/i, 'Rabbanut Petach Tikva'],
      ];
      const hit = places.find(([re]) => re.test(label));
      if (hit && !(out.symbols || []).some(x => x.name === hit[1])) {
        host.name = hit[1]; host.candidates = [hit[1]];
        host.needsPicker = false; host.hasHebrewText = true;
        out.sealCount = Math.max(Number(out.sealCount) || 0, out.symbols.length);
      }
    } }
  /* v130: lone designation suffix beside a named primary seal in the
     same scan is that seal's suffix read twice (training wine reads
     carried both 'P' and OU-P) — merge it into the primary and drop
     the phantom seal; Hebrew secondaries stay disclosed, not veto. */
  { const primary = (out.symbols || []).find(x => /^(OU|OU-P|OK|Star-K|KOF-K)$/.test(x.name || ''));
    if (primary) out.symbols = (out.symbols || []).filter(x => {
      if (x.name !== 'Designation suffix (unconfirmed)') return true;
      if (!primary.adjacentText && x.adjacentText) primary.adjacentText = x.adjacentText;
      if (x.kashrusModifier === 'P') primary.kashrusModifier = primary.kashrusModifier || 'P';
      return false; }); }
  /* v130 batch-60 spurious/fragment seals: designation text boxes
     (CHOMETZ / CHOLOV YISROEL / kosher-for-Passover wording), literal
     'empty', supervision-line fragments and gluten-free GL were
     asserted as agencies beside real seals. Drop beside a named seal;
     alone they become an unconfirmed picker, never an asserted name.
     Plain K beside a named primary is a fragment/lookalike read
     (Spring River box-K beside Tartikov/OU-P), not asserted generic:
     demote to picker. K-in-star duplicate beside named Star-K drops. */
  { const namedOther = x => (out.symbols || []).some(y => y !== x
      && !y.needsPicker && !/unconfirmed|unreadable/i.test(y.name || ''));
    out.symbols = (out.symbols || []).filter(x => {
      const nm = String(x.name || '').trim();
      if (/^empty$/i.test(nm) || /^empty$/i.test(String(x.letters || '').trim())) return false;
      if (/^(GL)$/.test(nm.replace(/ symbol \(unconfirmed\)/,'')) && /gluten/i.test(String(out.labelText || ''))) return false;
      /* Designation/status wording is never an agency name (#32/#35/#65
         recheck: 'לא מבושל', 'DAIRY' and stray 'G' asserted beside/alone).
         Exact-match only, so real names containing these words survive.
         Beside a named seal it drops (same class as the v130 CHOMETZ /
         CHOLOV YISROEL drops; a Hebrew agency wording that resolves is
         named by the Hebrew resolver before this filter ever sees it).
         Alone it becomes a picker, never asserted
         and never silently vanished (same rule as lone P/D/M suffixes;
         those are already Designation-suffix pickers above). A single
         stray letter is the same class; K/U keep their own branches. */
      const designation = (/^(chometz|(?:cholov|chalav|chalev)[\s-]+(?:yisroel|yisrael)|dairy|pareve|parve|parev|meat|glatt|mevushal|not mevushal|kosher|passover|pesach|kitniyot|yoshon|(?:pas|pat)[\s-]+(?:yisroel|yisrael)|bishul yisroel|kosher for passover.*|kosher l'?pesach.*|nic supervision|.*supervision since \d{4}|לא מבושל|מבושל|חלבי|פרווה|בשרי|חמץ|מהדרין|כשר|כשר למהדרין|כשר לפסח|לא לפסח|חלב[\s\u05be-]*ישראל|פת[\s\u05be-]*ישראל|בישול ישראל)$/i.test(nm)
        || (/unreadable|unconfirmed/i.test(nm) && !String(x.letters || '').trim()
          && (/^(dairy|pareve|parve|parev|meat|glatt|mevushal|not mevushal|passover|pesach|chometz|kitniyot|yoshon|kosher for passover.*|חלבי|בשרי|פרווה|חמץ|כשר לפסח|לא לפסח|לא מבושל|מבושל)$/i
            .test(String(x.modifierText || '').trim())
            /* v171: wording composed ONLY of modifier tokens
               (כשר פרווה, כשר למהדרין פרווה, kosher pareve) is a
               modifier, never a seal — enumerated as a Hebrew
               picker seal beside real seals. Any non-modifier
               token keeps the seal. */
            || (() => { const toks = String(x.modifierText || '')
                .replace(/["״׳']/g, '').split(/\s+/).filter(Boolean);
              const MOD = new Set(['כשר','פרווה','פארווע','חלבי','בשרי',
                'למהדרין','מהדרין','לפסח','פסח','מבושל','לא','חמץ',
                'kosher','pareve','parve','parev','dairy','meat',
                'glatt','mehadrin','passover','pesach','mevushal']);
              return toks.length > 0
                && toks.every(t => MOD.has(t.toLowerCase())); })())))
        && !/soloveichik/i.test(nm)
        /* v175: a picker already carrying real agency tiles (7053
           BIR/Gruber) is a seal with candidates, not designation
           wording — never reset its tiles to [name]. v185: ONE real
           tile counts too (Spiegel generic-phrase picker was reset
           to [name] because its modifierText is למהדרין alone). */
        && !(Array.isArray(x.candidates) && x.candidates.length >= 1
             && x.candidates.some(c => !/unconfirmed|unreadable/i.test(String(c))));
      const strayLetter = /^[A-Z]$/.test(nm) && !/^[KU]$/.test(nm);
      if (designation || strayLetter) {
        if (namedOther(x)) {
          /* Modifier wording read as its own "seal" beside a real
             seal: it belongs to that seal as extra info, not a
             second agency — merge, don't just drop the facts. */
          const host = (out.symbols || []).find(y => y !== x && !y.needsPicker
            && !/unconfirmed|unreadable/i.test(y.name || ''));
          if (host && designation) {
            const extra = [x.modifierText, nm].filter(Boolean).join(' · ');
            host.modifierText = [...new Set([host.modifierText, extra]
              .filter(Boolean).join(' · ').split(/\s*·\s*/).filter(Boolean))].join(' · ').slice(0, 200);
          }
          return false;
        }
        x.name = strayLetter ? nm + ' symbol (unconfirmed)'
          : (x.hebrewRaw || x.hasHebrewText ? 'Hebrew seal (unconfirmed)'
             : 'Seal (unreadable, unconfirmed)');
        x.needsPicker = true; x.candidates = [x.name]; return true;
      }
      if (nm === 'K in star (unconfirmed)' && (out.symbols || []).some(y => y !== x && y.name === 'Star-K')) return false;
      if (nm === 'Plain K' && namedOther(x)) {
        x.name = 'K symbol (unconfirmed)'; x.needsPicker = true;
        x.candidates = ['KOF-K', 'Plain K'];
      }
      return true;
    });
    out.sealCount = Math.max(Number(out.sealCount) || 0, out.symbols.length); }
  // Printed OU supervision line, zero seals located (#44 Kedem:
  // 'Under the supervision of the Union of Orthodox Jewish
  // Congregations of America' read in labelText, no seal boxed).
  if (/union of orthodox jewish congregations/i.test(String(out.labelText || ''))
      && !(out.symbols || []).some(x => /^OU/.test(x.name || ''))) {
    const host = (out.symbols || []).find(x => /unreadable|hebrew seal \(unconfirmed\)/i.test(x.name || ''));
    if (host) { host.name = 'OU'; host.candidates = ['OU']; host.needsPicker = false; }
    else if (!(out.symbols || []).length) {
      out.symbols = [{ letters:'U', letterCount:1, shape:'circle-single-ring', marks:'',
        printedAgencyText:'Union of Orthodox Jewish Congregations of America',
        name:'OU', candidates:['OU'], needsPicker:false }];
      out.sealCount = Math.max(Number(out.sealCount) || 0, 1);
    }
  }
  /* Screenshot/document guard (Dec 21 labeled set): a webpage, advisory
     letter or printed list carries agency logos that are not package
     seals (cRc tequila page, OU advisory letterhead, Seattle Vaad
     passover page all asserted recommended). URL / advisory / page
     wording in labelText demotes every seal to check — photograph the
     package. Seal close-ups and package photos carry none of these
     cues and are untouched. */
  if (/kashruth advisory|passover page|click here|without hashgacha|list as acceptable|(?:https?:\/\/|www\.)[^\s]*\/(?:passover|kosher|kashrut|certif)/i
        .test(String(out.labelText || ''))) {
    for (const x of out.symbols || []) {
      x.name = 'Seal (unreadable, unconfirmed)'; x.needsPicker = true;
      x.candidates = [x.name]; x._screenshotDocument = true;
    }
    out.screenshotDocument = true;
  }
  // Dedupe same agency read from multiple tiles (Recanati: Almashali x2,
  // Beit Yosef + Chatam Sofer dropped). Canonical identity wins; keep
  // the better reading (confidence, longer Hebrew, bbox present).
  { const canon = x => { const n = String(x.name || '').toLowerCase(); const he = String(x.hebrewRaw || x.printedAgencyText || '');
      if (/orthodox union|^ou\b/.test(n)) return 'ou';
      if (/^ok( kosher certification)?$/.test(n) || /^circled k/.test(n)) return 'ok';
      if (/almashali|אלמשעלי/.test(n + he)) return 'almashali';
      if (/beit yosef|בית יוסף/.test(n + he)) return 'beit-yosef';
      if (/chatam sofer|chasam sofer|חתם סופר/.test(n + he)) return 'chatam-sofer';
      if (/eda hacharedith|העדה החרדית/.test(n + he)) return 'eda';
      if (/weissmand|nitra monsey|ווייסמאנדל|וייסמנדל|וויסמנדל/.test(n + he)) return 'weissmandl';
      if (/^bir\b|badatz ig+ud rabbonim|איגוד הרבנים/.test(n + ' ' + he)) return 'bir';
      if (/mateh asher|מטה אשר/.test(n + ' ' + he)) return 'mateh-asher';
      if (!n || /unreadable|unconfirmed|hebrew seal|^seal$/.test(n)) return '';
      return 'name:' + n; };
    const hasP = x => /^ou-?p$/i.test(String(x.name || '').trim()) || /^up$/i.test(x.letters || '')
      || String(x.adjacentText || '').trim().toUpperCase() === 'P'
      || String(x.kashrusModifier || '').trim().toUpperCase() === 'P';
    const quality = x => Math.min(20, String(x.hebrewRaw || '').length / 3)
        + Math.min(10, String(x.printedAgencyText || '').length / 6)
        + (Array.isArray(x.bbox) ? 5 : 0)
      + (x.needsPicker ? -15 : 0) + (hasP(x) ? 6 : 0)
      + (/badatz chatam/.test(String(x.name || '').toLowerCase()) ? 8 : 0);
    // Generic בד״ץ-only reading = fragment of a named Hebrew seal,
    // not an extra seal (Recanati retest). Keep only if none named.
    const fragment = x => { const t = [x.name, x.hebrewRaw, x.printedAgencyText].filter(Boolean).join(' ');
      return /בד[״"]?ץ|בדץ/.test(t)
        && t.replace(/בהשגחת|הבד[״"]?ץ|בד[״"]?ץ|בדץ|כשר|למהדרין|מהדרין|ירושלים/g, '')
            .replace(/[\s״"'׳.,:;()\-–—]/g, '').length === 0; };
    const namedHeb = (out.symbols || []).some(x =>
      ['beit-yosef','chatam-sofer','almashali','eda'].includes(canon(x)));
    const nonSeal = x => (/\blogo\b|palm bay|sole (u\.?s\.? )?agent|importer|distributor|winery logo|brand logo/i.test([x.name,x.printedAgencyText,x.description].filter(Boolean).join(' ')) && !x.hebrewRaw)
      || (/non[- ]?gmo|\brspo\b|sustainable palm|\bhalal\b|gluten[- ]?free|usda organic|eu organic|\bvegan\b|fair ?trade|rainforest alliance|satisfaction|money back/i.test([x.name,x.printedAgencyText,x.marks,x.description].filter(Boolean).join(' '))
          && !/kosher|badatz|hechsher/i.test([x.name,x.printedAgencyText,x.hebrewRaw].filter(Boolean).join(' ')));
    const iou = (a,b) => { if (!Array.isArray(a)||!Array.isArray(b)) return 0;
      const y0=Math.max(a[0],b[0]),x0=Math.max(a[1],b[1]),y1=Math.min(a[2],b[2]),x1=Math.min(a[3],b[3]);
      if (y1<=y0||x1<=x0) return 0; const inter=(y1-y0)*(x1-x0);
      const area=v=>Math.max(0,v[2]-v[0])*Math.max(0,v[3]-v[1]);
      return inter/Math.max(1,Math.min(area(a),area(b))); };
    const seen = new Map(); const deduped = [];
    for (const x of out.symbols || []) { if (nonSeal(x)) continue; if (namedHeb && fragment(x)) continue;
      if (hasP(x) && /^ou$/i.test(String(x.name||'').trim())) { x.name='OU-P'; x.adjacentText=x.adjacentText||'P'; x.kashrusModifier='P'; } const k = canon(x);
      if (!k) { const di = deduped.findIndex(y => !canon(y) && String(y.name||'')===String(x.name||'')
          && iou(x.bbox,y.bbox) >= 0.25);
        if (di >= 0) { if (quality(x) > quality(deduped[di])) deduped[di] = x; continue; }
        deduped.push(x); continue; }
      if (!seen.has(k)) { seen.set(k, deduped.length); deduped.push(x); continue; }
      const i = seen.get(k); const keep = quality(x) > quality(deduped[i]) ? x : deduped[i];
      const other = keep === x ? deduped[i] : x;
      for (const f of ['bbox','hebrewRaw','printedAgencyText','adjacentText','description','shape','letters','kashrusModifier'])
        if (!keep[f] && other[f]) keep[f] = other[f];
      if (hasP(other)) { // never lose a read OU-P suffix
        keep.adjacentText = keep.adjacentText || 'P'; keep.kashrusModifier = 'P';
        if (/^ou$/i.test(String(keep.name || '').trim())) keep.name = 'OU-P'; }
      /* Stricter designation governs a duplicate-read merge (mirror
         of client dedupeSymbols): quality-only keep dropped an
         OU-D read behind a higher-quality OU-PAREVE read before
         the client ever saw it. Meat vs dairy/DE/fish reads flag
         a designationConflict instead of silently dropping one. */
      { const ka = String(keep.adjacentText || '').trim().toUpperCase();
        const oa = String(other.adjacentText || '').trim().toUpperCase();
        if (oa && ka && oa !== ka) {
          if (/^(PAREVE|PARVE|PAREV)$/.test(ka) && /^(D|DE|D-P|DP|MEAT|GLATT)$/.test(oa))
            keep.adjacentText = oa;
          else if ((ka === 'D' && oa === 'P') || (ka === 'P' && oa === 'D')
              || (ka === 'D' && oa === 'D-P') || (ka === 'D-P' && oa === 'D'))
            keep.adjacentText = 'D-P';
          else if (ka === 'DE' && /^(D|D-P)$/.test(oa)) keep.adjacentText = oa;
          else if (/^(PAREVE|PARVE|PAREV)$/.test(ka) && oa === 'FISH') keep.adjacentText = oa;
          const cat = t => /^(D|D-P|DP)$/.test(t) ? 'dairy' : /^(MEAT|GLATT|M)$/.test(t) ? 'meat'
            : t === 'DE' ? 'dairy-equipment' : t === 'FISH' ? 'fish' : '';
          const kc = cat(ka), oc = cat(oa);
          if (kc && oc && kc !== oc && (kc === 'meat' || oc === 'meat')) {
            keep._designationConflict = kc + ' vs ' + oc + ' reads';
            if (oc === 'meat') keep.adjacentText = oa;
          }
        } }
      deduped[i] = keep; }
    out.symbols = deduped; out.sealCount = Math.max(Number(out.sealCount) || 0, deduped.length); }
  // Certification wording read but no seal located (cholov yisroel
  // wording on a full label whose small corner seal was missed):
  // a certifying seal exists somewhere on the package, so this must
  // not present as a plain no-symbol result. Keep sealCount >= 1
  // (count mismatch escalates approved/fast to the tile pass), and
  // on the full pass attach an unreadable picker placeholder so the
  // verdict is Check-needed / close-up, never no-symbol. Wording
  // alone never names an agency; negated wording does not count.
  { const certText = String(out.labelText || '')
      .replace(/\b(not|non)[- ]?(cholov|chalav|chalev)\s*(yisroel|yisrael)?\b/gi, ' ');
    const certTextClean = certText
      .replace(/\bkosher\s+(salt|style|dill)\b/gi, ' ')
      .replace(/\b(not|non)[- ]kosher\b/gi, ' ');
    const certWording = /cholov\s*yisroel|chalav\s*yisrael|chalev\s*yisroel|חלב ישראל|pas\s*yisroel|פת ישראל|bishul\s*yisroel|בישול ישראל|בהשגחת|כשר למהדרין|מהדרין|כשרות|certified\s+kosher|kosher\s+certified|kosher\s+certification|glatt\s+kosher|rabbinically\s+supervised|under\s+(the\s+)?(rabbinical\s+|kosher\s+)?supervision\s+of|\bou[- ](d|p|pareve|dairy)\b|\bkosher\b|כשר/i
      .test(certTextClean);
    /* Missed-seal guard (v173 ws2): certification wording with no
       located seal means a seal exists somewhere — the reader's
       generally-not-required class must not stand as an affirmative
       no-hechsher answer. Demote to depends (Check / close-up);
       wording alone still never names an agency or greens. */
    if (certWording && !(out.symbols || []).length
        && out.hechsherRequirement === 'generally-not-required') {
      out.hechsherRequirement = 'depends';
      out.requirementNote = 'Certification wording was read on this label but no seal was located, so this is not treated as a no-hechsher-needed product. Check the corners/edges or a symbol close-up, or ask a rabbi.';
    }
    /* Reader counted seal(s) it could not locate: same guard. A
       counted-but-unlocated seal is missed-seal evidence, never
       evidence that no hechsher is needed. */
    if (!(out.symbols || []).length && (Number(out.sealCount) || 0) > 0
        && out.hechsherRequirement === 'generally-not-required') {
      out.hechsherRequirement = 'depends';
      out.requirementNote = 'The reader counted a seal on this package but could not locate it, so this is not treated as a no-hechsher-needed product. Try a symbol close-up, or ask a rabbi.';
    }
    if (certWording && !(out.symbols || []).length) {
      out.sealCount = Math.max(Number(out.sealCount) || 0, 1);
      if (mode === 'full') {
        out.symbols = [{ letters: '', letterCount: 0, characters: [], shape: 'other',
          marks: 'certification wording on label; seal not located',
          printedAgencyText: '', adjacentText: '', hebrewRaw: '',
          description: 'Certification wording (e.g. cholov yisroel) was read on the label but the seal was not located — check the corners/edges or a close-up.',
          name: 'Seal (unreadable, unconfirmed)',
          candidates: ['Seal (unreadable, unconfirmed)'],
          needsPicker: true }];
        out.sealCount = Math.max(Number(out.sealCount) || 0, out.symbols.length);
      }
    } }
  return out;
}

/* ---------- v126 gates (pure; shared by server, client mirror, tests) ---------- */
const hebrewChars = v => (String(v || '').match(/[\u0590-\u05FF]/g) || []).length;
const latinChars = v => (String(v || '').match(/[A-Za-z]/g) || []).length;
/* A seal whose wording is mostly Hebrew: identity rests on Hebrew
   wording that Latin-letter derivation cannot corroborate, so it gets
   the strictest gate (reference-image match + wording agreement). */
export function hebrewDominant(sym) {
  if (!sym) return false;
  const latinKey = identityKey(sym);
  /* Star-K excluded: its Hebrew-ring variant's identity partly
     rests on Hebrew, so it keeps the reference+wording gate. */
  if (['ou', 'ok', 'name:kof-k'].includes(latinKey)
      && String(sym.letters || '').trim()) return false;
  const he = hebrewChars([sym.hebrewRaw, sym.printedAgencyText].filter(Boolean).join(' '));
  const la = latinChars([sym.printedAgencyText, sym.letters].filter(Boolean).join(' '))
    - latinChars(sym.hebrewRaw || '');
  if (he >= 4 && he >= Math.max(la, 0)) return true;
  return !!sym.hasHebrewText && he >= 2 && !(sym.letters || '').trim();
}
/* Canonical identity key for agreement comparison between two
   independent reads. Unconfirmed/unreadable identities never agree. */
export function identityKey(sym) {
  const name = String((sym && sym.name) || '').trim().toLowerCase();
  if (!name || /unreadable|unconfirmed|hebrew seal|^seal$/.test(name)) return '';
  const he = String((sym && (sym.hebrewRaw || sym.printedAgencyText)) || '');
  if (/orthodox union|^ou\b/.test(name)) return 'ou';
  if (/^ok( kosher certification)?$/.test(name) || /^circled k/.test(name)) return 'ok';
  if (/almashali|אלמשעלי/.test(name + he)) return 'almashali';
  if (/beit yosef|בית יוסף/.test(name + he)) return 'beit-yosef';
  if (/chatam sofer|chasam sofer|חתם סופר/.test(name + he)) return 'chatam-sofer';
  if (/eda hacharedith|העדה החרדית/.test(name + he)) return 'eda';
  if (/weissmand|nitra monsey|ווייסמאנדל|וייסמנדל|וויסמנדל/.test(name + he)) return 'weissmandl';
  if (/^bir\b|badatz ig+ud rabbonim|איגוד הרבנים/.test(name + ' ' + he)) return 'bir';
  /* CRC bodies never share an identity key (Dec 21): agreement between
     a triangle read and a circle read is disagreement, not proof. */
  if (/chicago/.test(name)) return 'crc-chicago';
  if (/hameyuchud|hisachdus|central rabbinical/.test(name + ' ' + he)
      || /המיוחד/.test(he)) return 'crc-brooklyn';
  if (/^crc$/.test(name)) {
    const sh = String((sym && (sym.shape || sym.enclosingShape)) || '').toLowerCase();
    if (/triangle/.test(sh)) return 'crc-chicago';
    if (/circle|oval|round|ring/.test(sh)) return 'crc-brooklyn';
    return '';
  }
  if (/mateh asher|מטה אשר/.test(name + he)) return 'mateh-asher';
  return 'name:' + name;
}
const normWording = v => String(v || '').replace(/[\u0591-\u05C7]/g, '')
  .replace(/["״׳'’]/g, '').replace(/[^\u0590-\u05FFa-zA-Z ]/g, ' ')
  .replace(/\s+/g, ' ').trim().toLowerCase();
/* Two reads agree when both derive the same identity; for
   Hebrew-dominant seals the Hebrew wording itself must also match
   (same derived name from different wording is not agreement). */
export function readsAgree(a, b) {
  const ka = identityKey(a), kb = identityKey(b);
  if (!ka || ka !== kb) return false;
  if (hebrewDominant(a) || hebrewDominant(b)) {
    const wa = normWording(a.hebrewRaw || a.printedAgencyText);
    const wb = normWording(b.hebrewRaw || b.printedAgencyText);
    if (!wa || !wb) return false;
    if (wa === wb) return true;
    const ta = new Set(wa.split(' ')), tb = new Set(wb.split(' '));
    const shared = [...ta].filter(t => tb.has(t) && t.length >= 3);
    return shared.length >= 2;
  }
  return true;
}
/* The green gate. Evidence is code-stamped, never model-reported:
   agreement 'agree'|'disagree'|'single'|'' and reference
   'match'|'none'|'unavailable'|'' + referenceKey. A green needs
   agreement; a Hebrew-dominant green additionally needs a reference
   match to the same identity. Anything else is picker/check. */
export function greenGate(sym, evidence) {
  const ev = evidence || {};
  if (!sym || sym.needsPicker) return { allowed: false, reason: 'needs-picker' };
  if (!identityKey(sym)) return { allowed: false, reason: 'unconfirmed-identity' };
  if (ev.agreement !== 'agree') {
    /* v127 conditional escalation: a SINGLE read may green only for
       an exact trusted seal (OU / Star-K / Kof-K) with objective
       geometry, adequate size/quality, no competing candidate, no
       Hebrew, and not on wine/meat (stricter evidence there).
       Model confidence does not exist in the schema and is never
       the threshold — geometry + no-competition is. Pride (star +
       Hebrew ring read as circle) fails every trusted test. */
    if (ev.agreement === 'single' && !sensitiveCategory(ev)
        && ev.cropProof === true
        && trustedExactSeal(sym, ev).trusted
        && !(ev.cachedIdentification && ev.currentPhotoVerified !== true)
        && !hebrewDominant(sym))
      return { allowed: true, reason: 'single-trusted-exact' };
    return { allowed: false, reason: 'no-agreement-' + (ev.agreement || 'unchecked') };
  }
  /* Fingerprint cache can never independently authorize green:
     cached identification must be revalidated against the CURRENT
     photo's seal (fresh read agreeing) before any green. */
  if (ev.cachedIdentification && ev.currentPhotoVerified !== true)
    return { allowed: false, reason: 'cached-not-revalidated' };
  if (hebrewDominant(sym)) {
    if (ev.reference !== 'match')
      return { allowed: false, reason: 'hebrew-no-reference-' + (ev.reference || 'unchecked') };
    if (ev.referenceKey && ev.referenceKey !== identityKey(sym))
      return { allowed: false, reason: 'hebrew-reference-mismatch' };
  }
  return { allowed: true, reason: 'agreement' + (hebrewDominant(sym) ? '+reference' : '') };
}
export function stampGateInputs(out) {
  for (const sym of (out && out.symbols) || [])
    sym.hebrewDominant = hebrewDominant(sym);
  return out;
}
export function processScanOut(raw, opts) {
  const out = stampGateInputs(deriveScanOut(sanitizeScanOut(raw), opts));
  /* Every scan response carries the authoritative decision ceiling
     (no agreement evidence yet at read time, so nothing here can
     green until the client's parallel reads + /decide confirm it). */
  out.decisionVersion = DECISION_VERSION;
  out.dataAsOf = DATA_AS_OF;
  for (const sym of out.symbols || []) sym.decision = buildDecision(sym, {});
  return out;
}

/* ---------- server-authoritative decision schema (v126b) ----------
   The server is the ceiling on every verdict: it re-derives identity
   from the transcription (never trusting a client-supplied name),
   applies contradiction vetoes, the agreement/Hebrew/reference gate
   and the image-quality gate, and stamps a structured decision.
   The client renders within that ceiling — it may apply its local
   recommendation policy (cRc/Kosharot tiers) to an
   'eligible-recommended' identification, but it can never upgrade
   a server 'picker'/'check-needed' decision to a green. A picker
   tap is the user's own identification evidence and is labelled as
   such; it is not an app-asserted green. */
export const DECISION_VERSION = 131;
export const DATA_AS_OF = Object.freeze({
  crcAgencies: '2026-12-13',
  kosharot: '2026-12-16',
  chiefRabbinateImport: '2017',
  crcAlcoholAccurateUntil: '2026-12-31',
  crcSlurpeeAccurateUntil: '2026-12-31',
  starkAlcoholExtracted: '2026-12-18',
  starkSlurpeeExtracted: '2026-12-18',
  corSlurpeeUpdated: '2026-05-27',
});
/* Contradictions are hard vetoes, not confidence discounts: evidence
   that contradicts the derived identity blocks any green and routes
   to the symbol-only picker. Table-tested in work/test-v126.mjs. */
export function contradictionVeto(sym) {
  const reasons = [];
  if (!sym) return ['no-symbol'];
  const letters = String(sym.letters || '').toUpperCase().replace(/[^A-Z]/g, '');
  const shape = String(sym.shape || sym.enclosingShape || '').toLowerCase();
  const text = [sym.printedAgencyText, sym.marks, sym.description, sym.hebrewRaw]
    .filter(Boolean).join(' ');
  const hebrew = !!sym.hasHebrewText || /[\u0590-\u05FF]/.test(text);
  const starEvidence = Number(sym.starPoints) === 5
    || /\bstar\b|five[- ]point|hebrew[- ]ring/i.test(text);
  if (letters === 'K' && shape.includes('circle') && (starEvidence || hebrew)
      && identityKey(sym) === 'ok')
    reasons.push('circled-k-contradicted-by-star-or-hebrew');
  if (Number(sym.starPoints) === 6
      && /star-k/i.test(String(sym.name || '')))
    reasons.push('six-point-star-is-not-star-k');
  if (letters === 'U' && shape.includes('circle')
      && /registered|trademark|circled r|®/i.test(text))
    reasons.push('circled-r-is-not-ou');
  if (letters === 'K' && shape.includes('triangle')
      && /ok kosher|circled k/i.test(String(sym.name || '')))
    reasons.push('triangle-k-is-not-ok');
  if (/beit yosef/i.test(String(sym.name || ''))
      && /חתם סופר/.test(String(sym.hebrewRaw || '')))
    reasons.push('hebrew-wording-names-different-agency');
  if (/chatam sofer|chasam sofer/i.test(String(sym.name || ''))
      && /בית יוסף/.test(String(sym.hebrewRaw || ''))
      && !/חתם סופר/.test(String(sym.hebrewRaw || '')))
    reasons.push('hebrew-wording-names-different-agency');
  /* CRC shape contradiction (Dec 21): circle CRC asserted as Chicago
     (or triangle as Brooklyn) is a hard veto, Pride-style. */
  if (letters === 'CRC' && /circle|oval|round|ring/.test(shape)
      && identityKey(sym) === 'crc-chicago')
    reasons.push('crc-circle-is-not-chicago-triangle');
  if (letters === 'CRC' && shape.includes('triangle')
      && identityKey(sym) === 'crc-brooklyn')
    reasons.push('crc-triangle-is-not-brooklyn-circle');
  if ((letters === 'K' || letters === 'U') && shape.includes('double-wall')
      && /^(ok|ou)/.test(identityKey(sym)))
    reasons.push('double-wall-circled-letter-is-not-bare-ok-ou');
  if (!letters && shape.includes('star') && /star-k/i.test(String(sym.name || '')))
    reasons.push('decorative-star-without-k-is-not-star-k');
  /* v227: explicit kitniyot wording ceilings any green to Check
     (product scope, not identity); K-geometry contradictions
     veto an OK identity derived by any other path. */
  if (explicitKitniyotText([sym.hebrewRaw, sym.modifierText,
      sym.printedAgencyText, sym.marks, sym.description]
      .filter(Boolean).join(' ')))
    reasons.push('explicit-kitniyot-wording');
  if (identityKey(sym) === 'ok'
      && !/ok kosher certification/i.test(text)
      && ((letters === 'OK' || letters === 'BK')
        || shape.includes('oval')
        || /\b(dots?|dotted|gallows|hanging stroke)\b/i.test(text)))
    reasons.push('k-geometry-is-not-circled-k-ok');
  if (sym.needsPicker) reasons.push('needs-picker');
  return reasons;
}
/* Image-quality gate: a tiny seal or a poor (blurry/glare) photo
   cannot green on agreement alone — it needs a reference-image
   match, else picker/check with a retake prompt. sealPx is the
   seal's smaller dimension in the 1600px working photo. */
export function faintClosestMatch(sym, evidence) {
  const ev = evidence || {};
  if (ev.reference === 'match') return true;
  const pc = ev.phashCandidates;
  if (!pc || !pc.strongUnique || !sym) return false;
  const cand = String(pc.strongUnique.name || pc.strongUnique.id || '').toLowerCase();
  const idKey = identityKey(sym) || '';
  const name = idKey.replace('name:', '');
  const full = String(sym.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return [name, full].filter(Boolean).some(n => cand === n || cand.includes(n)
    || n.split('-').filter(Boolean).every(w => cand.includes(w)));
}
export function qualityGate(evidence, sym) {
  const ev = evidence || {};
  const sealPx = Number(ev.sealPx);
  const quality = ['poor', 'fair', 'good'].includes(ev.quality) ? ev.quality : '';
  const small = Number.isFinite(sealPx) && sealPx > 0 && sealPx < 48;
  const tiny = Number.isFinite(sealPx) && sealPx > 0 && sealPx < 80;
  /* v180: a hash match may waive small size, never poor quality --
     blur/glare is exactly when pHash/dHash collide across bodies.
     Poor quality needs a reference-image match or a retake. */
  if (quality === 'poor' && ev.reference !== 'match')
    return { allowed: false, reason: 'photo-quality-poor', retake: true };
  if (small && !faintClosestMatch(sym, ev))
    return { allowed: false, reason: 'seal-too-small', retake: true };
  return { allowed: true, reason: tiny ? 'seal-small' : 'quality-ok', retake: false };
}
export function buildDecision(sym, evidence) {
  const ev = evidence || {};
  const vetoes = contradictionVeto(sym);
  const gate = greenGate(sym, ev);
  const quality = qualityGate(ev, sym);
  const evidenceList = [];
  if (ev.agreement) evidenceList.push('agreement:' + ev.agreement);
  const trusted = trustedExactSeal(sym, ev);
  /* Trusted-gate logging (Dec 19): every decision records WHY the
     trusted single-read gate did or did not fire, so a batch review
     never has to guess which veto blocked a clear seal. */
  evidenceList.push(trusted.trusted
    ? 'trusted-exact:' + trusted.agency
    : 'trusted-gate:' + trusted.reason);
  if (sensitiveCategory(ev)) evidenceList.push('sensitive-category');
  if (ev.reference) evidenceList.push('reference:' + ev.reference);
  if (ev.cachedIdentification) evidenceList.push('cached-identification'
    + (ev.currentPhotoVerified === true ? '+current-photo-verified' : '-unverified'));
  if (ev.quality) evidenceList.push('quality:' + ev.quality);
  if (Number.isFinite(Number(ev.sealPx)) && Number(ev.sealPx) > 0)
    evidenceList.push('sealPx:' + Math.round(Number(ev.sealPx)));
  const warnings = [...vetoes];
  if (!gate.allowed) warnings.push(gate.reason);
  if (!quality.allowed) warnings.push(quality.reason);
  /* Gemini elements, fail-closed: OCR generic-only wording never
     identifies; an unconfirmed-zone modifier (esp. Passover P) is
     never asserted; a strong-unique pHash candidate contradicting
     the derived identity vetoes green to picker. None of these can
     create a green. */
  const ocr = ocrTokenEvidence(sym);
  if (ocr.genericOnly) evidenceList.push('ocr:generic-only');
  else if (ocr.distinctive.length) evidenceList.push('ocr:distinctive-tokens');
  if (ocr.confusable && hebrewDominant(sym)) evidenceList.push('ocr:confusable-hebrew');
  const mz = modifierZone(sym);
  if (mz.status !== 'none') evidenceList.push('modifier-zone:' + mz.status);
  const modifierBlocks = mz.status === 'unconfirmed'
    && (/^P$/i.test(mz.modifier) || sensitiveCategory(ev));
  if (modifierBlocks) warnings.push('modifier-zone-unconfirmed');
  let phashBlocks = false;
  const pc = (ev.phashCandidates && typeof ev.phashCandidates === 'object')
    ? ev.phashCandidates : null;
  if (pc && pc.strongUnique) {
    evidenceList.push('phash:strong-candidate');
    const candKey = String(pc.strongUnique.id || '').toLowerCase();
    const idKey = identityKey(sym);
    const agree = idKey && (candKey.includes(idKey.replace('name:', ''))
      || idKey.replace('name:', '').split('-').every(w => candKey.includes(w)));
    if (idKey && !agree) { phashBlocks = true; warnings.push('phash-candidate-contradicts'); }
  } else if (pc && Array.isArray(pc.candidates) && pc.candidates.length)
    evidenceList.push('phash:weak-candidates:' + Math.min(5, pc.candidates.length));
  const verified = !vetoes.length && gate.allowed && quality.allowed
    && !modifierBlocks && !phashBlocks;
  /* v227: explicit-kitniyot veto alone is Check, not a picker —
     identity is settled, product scope is the question. */
  const pickerVetoes = vetoes.filter(v => v !== 'explicit-kitniyot-wording');
  const picker = !verified && (pickerVetoes.length > 0 || phashBlocks || modifierBlocks
    || ev.agreement === 'disagree' || gate.reason === 'needs-picker');
  return {
    agencyId: identityKey(sym) || null,
    identificationStatus: verified ? 'verified' : (picker ? 'picker' : 'unresolved'),
    recommendationStatus: verified ? 'eligible-recommended'
      : (picker ? 'picker' : 'check-needed'),
    decisionVersion: DECISION_VERSION,
    dataAsOf: DATA_AS_OF,
    trustedGate: trusted.trusted ? 'trusted:' + trusted.agency : trusted.reason,
    evidence: evidenceList,
    warnings: [...new Set(warnings)],
    retakeSuggested: !!quality.retake,
  };
}
export function buildDecisions(symbols, evidences) {
  return (symbols || []).map((s, i) => buildDecision(s, (evidences || [])[i] || {}));
}

/* ---------- v127 primary-seal decision layer ----------
   One certain recommended primary seal greens despite unknown
   secondary seals. Secondary evidence is categorised:
   contradiction (blocks), limitation (green + disclosure, e.g.
   לא לפסח), additional (unknown/other agency — disclosure only).
   Unknown is never a veto; only specific contradictory evidence is. */
export function sensitiveCategory(ev) {
  const c = String((ev && (ev.productCategory || ev.category)) || '').toLowerCase();
  return c === 'wine' || c === 'meat' || c === 'grape';
}
export function productCategoryOf(text) {
  const t = String(text || '').toLowerCase().replace(/chicken of the sea/g, ' ');
  if (/\b(wine|grape juice|mevushal)\b|מבושל|יין/.test(t)) return 'wine';
  if (/\b(meat|beef|chicken|poultry|lamb|veal|turkey|duck|sausage|salami|deli|glatt)\b/.test(t)) return 'meat';
  return 'ordinary';
}
export function trustedExactSeal(sym, ev) {
  const e = ev || {};
  const no = reason => ({ trusted: false, agency: null, reason });
  if (!sym || sym.needsPicker) return no('needs-picker');
  if (e.competing === true) return no('competing-candidate');
  if (Array.isArray(sym.candidates) && sym.candidates.length > 1)
    return no('competing-candidate');
  if (!Array.isArray(sym.bbox) || sym.bbox.length !== 4) return no('no-bbox');
  const sealPx = Number(e.sealPx);
  /* v180 single-read strictness: one read greens only on a seal
     at least 80px (the quality gate's tiny line) with explicitly
     fair/good quality -- unknown quality is unproven, not ok. */
  if (!(sealPx >= 80)) return no('seal-size-unproven');
  if (!['fair', 'good'].includes(e.quality)) return no('photo-quality-unproven');
  const letters = String(sym.letters || '').toUpperCase().replace(/[^A-Z]/g, '');
  const shape = String(sym.shape || sym.enclosingShape || '').toLowerCase();
  const text = [sym.printedAgencyText, sym.marks, sym.description]
    .filter(Boolean).join(' ');
  /* Hebrew wording on/around the seal no longer vetoes exact
     geometry (Dec 19 multi-seal batch: trusted OU/Star-K/Kof-K never
     fired beside a Hebrew secondary seal whose wording bled into
     this seal's fields). Exact geometry is the evidence: U-in-circle
     is OU, counted 5-point star + K is Star-K (its Hebrew-ring
     variant included), flag + K is Kof-K. Pride protection stands:
     circled-K/OK is not trusted, and a star/Hebrew seal misread as
     circle derives picker, never a trusted identity. Hebrew seals
     whose identity rests on Hebrew wording still take the strict
     reference+wording gate via hebrewDominant. */
  const key = identityKey(sym);
  if (key === 'ou' && /^O?U(DP|PD|DE|D|P|M)?$/.test(letters) && shape.includes('circle')
      && !Number(sym.starPoints)
      && !/registered|trademark|circled r|®|\bstar\b/i.test(text))
    return { trusted: true, agency: 'ou', reason: 'exact-ou-geometry' };
  if (key === 'name:star-k' && /^(K|SK)$/.test(letters)
      && Number(sym.starPoints) === 5
      && (shape.includes('star') || shape === 'other')
      && !shape.includes('circle'))
    return { trusted: true, agency: 'star-k', reason: 'exact-star-k-geometry' };
  if (key === 'name:kof-k' && /^(K|KOFK)$/.test(letters)
      && /kof[- ]?k|trapezoid|offset flag|banner flag|hebrew letter shaped|stylized hebrew letter|shin[- ]shaped|hebrew letter (?:shin|k[ao]f)|stylized box outline|rounded box outline/i.test(text)
      && !/circle|square|oval|triangle|star|diamond/.test(shape)
      && !Number(sym.starPoints))
    return { trusted: true, agency: 'kof-k', reason: 'exact-kof-k-geometry' };
  return no('not-exact-trusted');
}
/* What label wording says about dairy, meat, pareve and Passover. These rules are the
   same in app.js, verdict.mjs and the plugin's seals.py. \b does not know Hebrew
   letters, so text and rules are matched with each Hebrew letter as a capital. */
const LABEL_RULES = {
  NO_EVIDENCE: [
    "\\b(?:may|might|could|can) (?:also )?contain\\b(?:(?!\\b(?:contains?|contient|allergens?|allergenes?|ingredients?|ingr|רכיבים|אלרגנים|מכיל)\\b)[^.;·)])*",
    "\\bpeut contenir\\b(?:(?!\\b(?:contains?|contient|allergens?|allergenes?|ingredients?|ingr|רכיבים|אלרגנים|מכיל)\\b)[^.;·)])*",
    "\\b(?:traces|trace amounts) (?:of|de)\\b(?:(?!\\b(?:contains?|contient|allergens?|allergenes?|ingredients?|ingr|רכיבים|אלרגנים|מכיל)\\b)[^.;·)])*",
    "\\b(?:made|manufactured|processed|produced|packed|packaged|prepared)\\b[^.;·]{0,60}?\\b(?:facility|equipment|plant|lines?|machinery|factory)\\b(?:(?!\\b(?:contains?|contient|allergens?|allergenes?|ingredients?|ingr|רכיבים|אלרגנים|מכיל)\\b)[^.;·)])*",
    "\\b(?:shared|same|common|dairy|meat) (?:equipment|facility|machinery|lines?)\\b(?:(?!\\b(?:contains?|contient|allergens?|allergenes?|ingredients?|ingr|רכיבים|אלרגנים|מכיל)\\b)[^.;·)])*",
    "\\b(?:עלול|עלולה|עלולים|עשוי|עשויה|יתכן|ייתכן) (?:להכיל|ומכיל|שמכיל)(?:(?!\\b(?:contains?|contient|allergens?|allergenes?|ingredients?|ingr|רכיבים|אלרגנים|מכיל)\\b)[^.;·)])*",
    "\\b(?:עקבות|שאריות)\\b(?:(?!\\b(?:contains?|contient|allergens?|allergenes?|ingredients?|ingr|רכיבים|אלרגנים|מכיל)\\b)[^.;·)])*",
    "\\b(?:מיוצר|מיוצרת|יוצר|נארז|נארזת)\\b[^.;·]{0,60}?\\b[בהל]?(?:מפעל|קו|ציוד|מתקן)\\b(?:(?!\\b(?:contains?|contient|allergens?|allergenes?|ingredients?|ingr|רכיבים|אלרגנים|מכיל)\\b)[^.;·)])*",
    "\\b[בהלמ]?(?:קו|ייצור|יצור)(?: (?:ייצור|יצור|אריזה))? חלבי(?:ת)?\\b",
    "[,(:] ?ו?פיסטוק חלבי\\b|\\b(?:שקדים|אגוזים|בוטנים|קשיו|לוז) ופיסטוק חלבי\\b|\\bפיסטוק חלבי(?= ?[,)])",
    "\\b(?:fabrique|produit|emballe|conditionne|elabore)e?s?\\b[^.;·]{0,60}?\\b(?:environnement|atelier|usine|lignes?|site|equipements?)\\b(?:(?!\\b(?:contains?|contient|allergens?|allergenes?|ingredients?|ingr|רכיבים|אלרגנים|מכיל)\\b)[^.;·)])*",
    "\\b(?:redefine|beyond|impossible) meat\\b|\\bnew meat(?= ?(?:[*™]|redefine))|\\b(?:seasoning|marinating|grilling|coating|frying) (?:of )?meats?\\b",
    "\\b(?:directions?|instructions?|preparation|to prepare|serving suggestions?)\\b(?:(?!\\b(?:contains?|contient|allergens?|allergenes?|ingredients?|ingr|רכיבים|אלרגנים|מכיל)\\b)[^.;·)])*",
    "\\b(?:serve|served|enjoy|goes|great|perfect|delicious|ideal|adds flavou?r)(?: \\w+){0,3}? (?:with|after|before|in|on|over|to)\\b(?:(?!\\b(?:contains?|contient|allergens?|allergenes?|ingredients?|ingr|רכיבים|אלרגנים|מכיל)\\b)[^.;·)])*",
    "\\b(?:stir|mix|add|pour|whisk|blend|combine|dissolve)\\b[^.;·,]{0,40}?\\b(?:(?:(?:whipped|whipping|sour|mozzarella|cheddar|parmesan) )?(?:milk|butter|cream cheese|cream|cheese|yogh?urt|dairy)|(?:ground |minced |cooked )?meat)\\b",
    "\\bmeats?[ -]*(?:made )?from (?:plants|vegetables|soya?|peas?)\\b|\\bplant[ -]based (?:\\w+ ){0,2}meats?\\b",
    "\\b(?:not|never)(?: \\w+)? from (?:dairy|meat|milk|whey|casein(?:ate)?|lactose|cheese|cream|butter|eggs?|(?:tree )?nuts?|peanuts?|soy|gluten|wheat|fish|sesame|sugar|animal)(?: (?:products?|ingredients?|powder|solids|proteins?|derivatives))?\\b(?:(?:, ?| )(?:(?:or|and|nor) )?(?:dairy|meat|milk|whey|casein(?:ate)?|lactose|cheese|cream|butter|eggs?|(?:tree )?nuts?|peanuts?|soy|gluten|wheat|fish|sesame|sugar|animal)(?: (?:products?|ingredients?|powder|solids|proteins?|derivatives))?\\b)*",
    "\\b(?:non[ -]*dairy|(?:dairy|milk)[ -]*free|vegan|plant[ -]based|coconut) (?:\\w+ )?(?:(?:whipped|whipping|sour|mozzarella|cheddar|parmesan) )?(?:milk|butter|cream cheese|cream|cheese|yogh?urt|dairy)\\b(?: (?:(?:whipped|whipping|sour|mozzarella|cheddar|parmesan) )?(?:milk|butter|cream cheese|cream|cheese|yogh?urt|dairy)\\b)?",
    "\\bnon[ -]*(?:dairy|meat)\\b",
    "\\bdairy (?:and|&) \\w+[ -]free\\b",
    "\\b(?:dairy|milk|lactose|casein|whey|cheese|cream|butter|meat)[ -]*(?:free\\b|less\\b)",
    "\\b(?:contains? no|(?:not|[a-z]+n't) contain(?:ing)?|without|free of|free from):?(?: (?:any|added|real|a))* (?:dairy|meat|milk|whey|casein(?:ate)?|lactose|cheese|cream|butter|eggs?|(?:tree )?nuts?|peanuts?|soy|gluten|wheat|fish|sesame|sugar|animal)(?: (?:products?|ingredients?|powder|solids|proteins?|derivatives))?\\b(?:(?:, ?| )(?:(?:or|and|nor) )?(?:dairy|meat|milk|whey|casein(?:ate)?|lactose|cheese|cream|butter|eggs?|(?:tree )?nuts?|peanuts?|soy|gluten|wheat|fish|sesame|sugar|animal)(?: (?:products?|ingredients?|powder|solids|proteins?|derivatives))?\\b)*",
    "\\b(?:no|not|zero|neither)(?: (?:any|added|real|a|containing))* (?:dairy|meat|milk|whey|casein(?:ate)?|lactose|cheese|cream|butter|eggs?|(?:tree )?nuts?|peanuts?|soy|gluten|wheat|fish|sesame|sugar|animal)(?: (?:products?|ingredients?|powder|solids|proteins?|derivatives))?\\b(?: (?:or|and|nor) (?:dairy|meat|milk|whey|casein(?:ate)?|lactose|cheese|cream|butter|eggs?|(?:tree )?nuts?|peanuts?|soy|gluten|wheat|fish|sesame|sugar|animal)(?: (?:products?|ingredients?|powder|solids|proteins?|derivatives))?\\b)*",
    "\\b(?:ללא|לא|אינו|אינה|נטול|נטולת|בלי|אין)(?: (?:מכיל|מכילה|תוספת|בו|בה))* (?:(?:אבקת|מוצרי|רכיבי|חלבוני?) )?ו?(?:חלבי?|בשרי?|לקטוז|ביצים|גלוטן|סויה|אגוזים|בוטנים|סוכר|חמאה|גבינה|שמנת)\\b(?:(?:, ?| )(?:(?:אבקת|מוצרי|רכיבי|חלבוני?) )?ו?(?:חלבי?|בשרי?|לקטוז|ביצים|גלוטן|סויה|אגוזים|בוטנים|סוכר|חמאה|גבינה|שמנת)\\b)*",
    "\\b(?:sans|pas de) (?:lait|lactose|produits laitiers)\\b|\\blaits? (?:de |d')?(?:coco|soja|soya|riz|avoine|amandes?|cajou)\\b|\\bbeurre (?:de |d')?(?:cacao|arachides?|karite|amandes?)\\b",
    "\\b(?:coconut|almond|soya?|oat|rice|cashew|hazelnut|hemp|pea|macadamia|walnut|pistachio|flax|peanut|cocoa|cacao|shea|apple|nut|nougat|seed|sunflower|sesame|pumpkin|mango|banana|quinoa|pecan|chickpea|cookie|vegan|vegetable|plant(?:[ -]based)?|imitation)[ -]*(?:seed )?(?:(?:(?:whipped|whipping|sour|mozzarella|cheddar|parmesan) )?(?:milk|butter|cream cheese|cream|cheese|yogh?urt|dairy)|meat)s?\\b(?: powder)?",
    "\\b(?:vegetarian|veggie|mock|faux|fake) meats?\\b",
    "\\bmeat(?:,? ?(?:and|or|&|,) ?\\w+)*[ -]*(?:substitutes?|alternatives?|analogues?|replacements?|replacers?|tenderi[sz]ers?|seasonings?|rubs?|marinades?)\\b",
    "\\bfor (?:(?:both|all|your|any|use|with|on|red|grilling|\\w+ (?:and|or|&)|\\w+,) )*(?:meats?|dairy)\\b(?:,? (?:and |or |& )?(?:meats?|dairy|poultry|fish)\\b)*",
    "\\b(?:meat|dairy) (?:and|or|&) (?:dairy|meat) (?:meals?|dishes|foods?)\\b|\\bלארוח(?:ה|ות)(?: \\w+){1,2}",
    "\\b(?:(?:eat|eaten|consumed?)(?: \\w+){0,2}? with|(?:sprinkle|rub|brush)(?: \\w+){0,2}? (?:on|over|onto)|(?:looks|tastes) like|tenderi[sz]es|alternative to|replaces|instead of|than|as much \\w+ as)(?: dairy)? (?:meats?|dairy|milk|butter)\\b(?: (?:or|and) (?:meat|dairy|milk)\\b)?",
    "\\b(?:(?:whipped|whipping|sour|mozzarella|cheddar|parmesan) )?(?:milk|butter|cream cheese|cream|cheese|yogh?urt|dairy)[ -]*(?:substitutes?|alternatives?|replacements?|replacers?)\\b",
    "\\bcream of (?:tartar|coconut|wheat|rice)\\b|\\bcream[ -](?:soda|crackers?|fillings?|style)\\b|\\bbutter (?:beans?|lettuce)\\b|\\bmilk thistle\\b",
    "\\b(?:milk|butter|cream|cheese)(?: (?:and|&) \\w+)? flavou?r(?:s|ed|ing)?\\b",
    "\\bתחלי(?:ף|פי) חלב\\b|\\bחמאת (?:מוצקי )?ה?קקאו|\\b(?:חלב|חמאת|קרם|שמנת|משקה) (?:קוקוס|שקדים|סויה|שיבולת שועל|אורז|קשיו|אגוזים|בוטנים|קקאו|שומשום|צמחית?)\\b"],
  NOT_PAREVE: "\\b(?:non|not|no)[ -]*(?:pareve|parve|parev)\\b|\\b(?:לא|אינו|אינה) פרווה",
  PAREVE: "\\b(?:pareve|parve|parev)\\b|פרווה",
  DAIRY_SAID: "\\b(?:dairy|chalav|cholov)\\b|\\b[ובהל]?חלבי(?:ת|ים|ות)?\\b|\\b(?:ou|ok|crc|cor|kof-k|star-k|kosher)-d\\b|\\bkosher d\\b",
  MEAT_SAID: "\\b(?:meat|glatt|fleishig)\\b|\\b[ובהל]?בשרי(?:ת|ים|ות)?\\b",
  LISTED: "\\b(?:contains?|contient|allergens?|allergenes?|allergy (?:advice|information)|ingredients?|ingr|made with|ה?מ?רכיבים|אלרגנים|מכיל(?:ה|ים)?)\\b((?:(?!\\.(?: |$))[^·])*)",
  DAIRY: "\\b(?:milk|milkfat|whey|casein|caseinates?|lactose|buttermilk|butterfat|butter ?oil|cheeses?|cream|butter|yogh?urt|ghee|parmesan|romano|mozzarella|cheddar|ricotta|lactalbumin|lait|lactoserum|caseine|beurre|fromages?|creme fraiche)\\b|\\b[וה]?(?:חלב|לקטוז|קזאין|קזאינט|קזאינאט|חמאה|חמאת|יוגורט|שמנת|גבינה|גבינות)\\b",
  NO_KITNIYOT: "\\b(?:no|non|not|without|free of|free from|not contain|n't contain)(?:,?[ -](?:any|added|contain|containing|consume|eat|use|cha?o?metz|gebrokts|or|and|nor))*[ -]kitniy?o[ts]\\b|\\bkitniy?o[ts]\\b[ -]*free\\b|\\bו?(?:לא|ללא|בלי|אין|אינו|אינה|נטול|נטולת)(?: ו?(?:מכיל|מכילה|בו|בה|חשש|תוספת|שרויה|חמץ))* ו?קי?טניו?ת",
  NOT_PASSOVER: [
    "\\b(?:(?:not(?! only\\b)|n0t|n o t|no|non|pas|never|without|cannot|can'?t|(?:is|are|was|were|does|do|has|have|should|must)n'?t|unsuitable|unfit|forbidden|prohibited|avoid)(?:,[^,.;·]{1,40},)?(?:[ -]+(?:(?:certified|approved|endorsed|supervised|considered|verified|confirmed|deemed|guaranteed|warranted|regarded|held|judged|ruled|labell?ed|marked|declared|described|represented|authori[sz]ed|cleared|designated|sanctioned|validated|proven|shown|registered|recogni[sz]ed|accepted|classed|classified|(?!(?:only|separately|individually|family|jelly|july|assembly|supply|barley|parsley)\\b)[a-z]+ly)|longer|yet|suitable|intended|meant|valid|acceptable|appropriate|recommended|permitted|allowed|certify|approve|endorse|supervise|recommend|us|kosher(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))*|mehadrin|cacher|cachere|kascher|casher|for|pour|as|use|used|using|eat|eaten|consume|consumed|consumption|only|or|at|over|kasher|a|an|the|la|to|be|been|it|is|this|product|on|during|in|by|under|holiday|week|of|include|includes|otherwise|always|also|even|now|present|time|moment|any|circumstances|fact|way|means|actuellement|certifie|certifiee|approuve|adapte|convient|including|cover|supervision|certification|ou|ok|cor|crc|star|kof|k|orthodox|union|rabbinate))*|(?:except|excluding|excludes|excl\\.?|other than|apart from|sauf|excepte|with the exception of)(?: (?:for|on|during|the|use|pour|à|la))*)[ -]+(?:passover|pesach|paques?)\\b|\\b(?:not(?! only\\b)|never|cannot|no longer|none|[a-z]+n't)\\b(?:(?:that|whether|guarantee|claim|say) this|(?!\\b(?:and|but|all|every|contains?|made|just|this|these)\\b)[^.;·,!?]){0,80}?\\b(?:as|be|is|are) (?:(?:certified|approved|endorsed|supervised|considered|verified|confirmed|deemed|guaranteed|warranted|regarded|held|judged|ruled|labell?ed|marked|declared|described|represented|authori[sz]ed|cleared|designated|sanctioned|validated|proven|shown|registered|recogni[sz]ed|accepted|classed|classified|(?!(?:only|separately|individually|family|jelly|july|assembly|supply|barley|parsley)\\b)[a-z]+ly) )?(?:kosher|certified|approved|suitable|acceptable|fit)[ -]for[ -](?:use (?:on|during) )?(?:the )?(?:passover|pesach|paques?)\\b|\\b(?:passover|pesach) (?:(?:use|consumption) (?:is )?|is )(?:strictly )?(?:not (?:permitted|allowed|recommended|approved|advised)|prohibited|forbidden)\\b|\\b(?:passover|pesach) (?:use )?(?:is )?(?:not included|excluded)\\b|\\bfor (?:passover|pesach) ?[:?-] ?not?(?= ?(?:[.,;·]|$))",
    "(?:\\b[וש]?(?:לא|בלתי|אינו|אינה|אינם|איננו|איננה|ללא|אין|בלי|אסור|אסורה)(?: (?:(?:מיועד|מיועדת|הוכשר|הוכשרה|אישור|ברמת|ברמה|נחשב|נחשבת|מוגדר|מוגדרת|מסומן|מסומנת|מאושר|מאושרת|מתאים|מתאימה|ראוי|מומלץ|להיחשב|תחת|בהשגחת|השגחת|תעודת|כרגע|כיום|כעת|עדיין|עוד|יותר)|מדובר|ככשר|כשר|כשרה|כשרים|כשרות|בכשרות|בחזקת|המוצר|מוצר|במוצר|זה|כולל|כוללת|לשימוש|בשימוש|להשתמש|לאכילה|באכילה|לאכול|לצריכה|גם|בימי|לימי|ימי|בחג|לחג|חג|בשום|אופן|מקרה|בהכרח))* ?|\\b(?:חוץ מ|למעט |פרט ל|מלבד |להוציא )-?(?:ימי |חג )?)[לב]?ה?פסח"],
  YEAR_ONLY: "\\bfor year[- ]round use only\\b|\\byear[- ]round (?:use )?only\\b|לימות השנה בלבד|\\bcontains cha?o?metz\\b|\\b(?:product|item) is cha?o?metz\\b(?![ -]free)|\\bמכיל(?:ה)? חמץ\\b",
  NO_CHAMETZ: "\\b(?:לא|אינו|אינה) מכיל(?:ה)? חמץ\\b",
  OTHER_GOODS: "(?:^|[.;·!?]|\\b(?:as|while|because|since|although|but)\\b) ?(?:(?:our|all|the|some|many|most|of) )*other (?:flavou?rs?|varieties|products?|items?|sizes?|packages?|versions?)(?: in (?:this|the|our) \\w+)? (?:are|is|do|does|may|might)(?:n't| not)(?: \\w+){0,2}? (?:kosher|certified)(?:[ -]for[ -](?:passover|pesach))?\\b",
  PASSOVER_NOTE: "(?:\\bלמעט |\\bפרט ל|\\bחוץ מ|\\bמלבד )(?:[^ ()]+ ){0,3}?ב?(?:ה?מוצר(?:ים)?|גרסה|כשרות)(?: ה?כשר(?:ה|ים)?)? ל?פסח|[(*\\\"“:] ?ב(?:מוצר(?:ים)?|גרסה|כשרות)(?: ה?כשר(?:ה|ים)?)? ל?פסח|\\bבמוצר(?:ים)? ה?כשר(?:ים)? לפסח ?[:–—-]|\\bבכשרות ל?פסח ?[:.–—-]* ?(?:e ?-? ?)?\\d|\\b(?:(?:לא|אינו|אינה|אינם|אינן) )?כלול(?:ה|ים|ות)? ב(?:מוצר|גרסה|כשרות)(?: ה?כשר(?:ה)?)? ל?פסח|\\bמוצר(?:ים)? ה?כשר(?:ים)? לפסח (?:לא|אינו|אינם) מכיל(?:ים)?|\\( ?לא בפסח ?\\)?(?= ?,)|\\d{3}[a-z]?(?: ?- ?e| e)? ?\\( ?לא בפסח ?\\)|[–—-] ?לא בפסח ?\\)|\\b(?:מכילה?|אלרגנים)\\b[^.;·]{0,120}?\\( ?לא בפסח ?\\)|\\b(?:לא|אינו|אינה|אינם|אינן) (?:נוגד(?:ת|ים|ות)?|סותר(?:ת|ים|ות)?) (?:את )?ה?כשרות(?: ה?מוצר)?(?: ל| ב| )?פסח|\\b(?:do|does)(?: not|n't) (?:contradict|affect|change|negate) (?:the |its )?(?:kashrut\\w*|kashrus|kosher status|kosher certification)(?: of (?:the|this) product)? (?:for|on|during) (?:passover|pesach)\\b|\\bn'influe(?:nt)? pas sur (?:la |le )?(?:cach|cash|kash)e?r[a-z]+ (?:(?:du produit|de|a|for) )*pesach\\b|\\b(?:except|excluding|other than|but not)(?: (?:in|for|the|products?|items?|versions?))* kosher for (?:passover|pesach) (?:products?|items?|versions?|editions?|production)\\b|\\([^().]{0,20}\\b(?:in|during|on) (?:the )?(?:kosher for |jewish )?(?:passover|pesach)(?: (?:products?|versions?|season|production))? ?[:=–—-][^()]{0,60}|(?:\\)|\\d%?|\\bsoy|\\bgluten|\\bwheat|\\bmustard|\\bstarch|\\bgum) ?-? ?\\( ?not (?:in|during) (?:passover|pesach) ?\\)",
  ONLY_WHEN: "\\bfor (?:passover|pesach)(?: use)?[ :,(–—-]+(?:(?:(?:but |only )*(?:when|if(?! you(?:'re| are)\\b)|unless|until|where)|only (?:with|in|as|by)|as (?:marked|indicated|labell?ed|stamped|noted)|with (?:a |the )?(?:special|sticker|stamp|label|seal)|(?:is )?(?:subject to|pending|provided|depending))\\b|(?:see|check|(?:please )?(?:consult|ask|contact))\\b)(?:[^.;·]{0,60}?\\bkosher[ -]for[ -](?:passover|pesach)\\b)?|\\bfor (?:passover|pesach)(?:[ ,(–—:-]+(?:certification|supervision|status|approval|use))?(?:[ ,(–—:-]+(?:is|has|was|been|still|now|currently))*[ ,(–—:-]+(?:(?:pending|awaited|expired|lapsed|revoked|suspended|withdrawn|terminated|cancell?ed|discontinued|rescinded|refused|denied)|unknown|unconfirmed|unverified|uncertain|under review)\\b|\\bfor (?:passover|pesach) (?:certification|supervision|status|approval|claim) (?:(?:is|has|was|been) )*(?:not|never|invalid)\\b|\\bfor (?:passover|pesach) (?:in |for )?\\d{4} only\\b|\\b(?:kosher|certified|approved|suitable|mehadrin)(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))*[ -]for[ -](?:use (?:on|during) )?(?:passover|pesach)\\b(?: use)? ?[?]|\\b(?:look for|try|ask for|see|visit|for|also available:?)(?: (?:our|the|all|other|in))* kosher[ -]for[ -](?:passover|pesach)\\b|\\b(?:look for|also try|try our|ask for|also available|coming soon|other|our(?! (?:products?|items?|foods?)\\b))\\b[^.;·]{0,40}?\\b(?:kosher|certified|approved|suitable|mehadrin)(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))*[ -]for[ -](?:use (?:on|during) )?(?:passover|pesach)\\b|\\bour (?:products|items|foods) \\b(?:kosher|certified|approved|suitable|mehadrin)(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))*[ -]for[ -](?:use (?:on|during) )?(?:passover|pesach)\\b|\\b(?:only|some|select(?:ed)?|certain|specific|seasonal|most|marked|labell?ed|stamped|bearing|carrying)\\b(?:(?!\\b(?:and|but|this|these)\\b)[^.;·,!?]){0,60}?\\b(?:is|are|be) (?:also |now )?\\b(?:kosher|certified|approved|suitable|mehadrin)(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))*[ -]for[ -](?:use (?:on|during) )?(?:passover|pesach)\\b|\\bnot (?:all|every)\\b[^.;·,!?]{0,40}?\\b(?:kosher|certified|approved|suitable|mehadrin)(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))*[ -]for[ -](?:use (?:on|during) )?(?:passover|pesach)\\b|\\b(?:if|when|unless|only)\\b[^.;·!?]{0,30}?\\b(?:marked|labell?ed|stamped|bearing|bears|indicated|stated|noted|shown)\\b[^.;·!?]{0,40}?\\b(?:kosher|certified|approved|suitable|mehadrin)(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))*[ -]for[ -](?:use (?:on|during) )?(?:passover|pesach)\\b|\\b(?:may|might|could|should|would|will|to) (?:also |soon )?be (?:certified |considered )?\\b(?:kosher|certified|approved|suitable|mehadrin)(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))*[ -]for[ -](?:use (?:on|during) )?(?:passover|pesach)\\b|\\b(?:previously|formerly|once|awaiting|maybe|perhaps|possibly) \\b(?:kosher|certified|approved|suitable|mehadrin)(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))*[ -]for[ -](?:use (?:on|during) )?(?:passover|pesach)\\b|\\bkosher[ -]for[ -](?:passover|pesach) (?:(?:products?|items?) )?(?:varieties|versions?|are|available|information|status|seasonal)\\b|\\bfor pesach (?:uniquement|seulement|si)\\b|להשיג (?:גם )?ב?כשר(?:ות)? לפסח|שלנו הכשר(?:ה|ים|ות)? לפסח|(?:\\bהאם\\b|\\bבעבר\\b|\\bאולי\\b|\\bבקרוב\\b)[^.;·!?]{0,40}לפסח|לפסח[^.;·!?]{0,30}(?:(?:בהליכי|בתהליך) (?:אישור|קבלה|קבלת|חידוש|רישוי)|ממתי(?:ן|נה) לאישור|בוטלה?\\b|הושעתה\\b)|לפסח[ ,(–—-]+(?:(?:רק|אך ורק) (?!ל)|(?:בצירוף|בתנאי|כאשר|אם)\\b|כש(?!ר))(?:[^.;·]{0,60}?כשר(?:ה|ים|ות)? לפסח)?",
  YES_PASSOVER: "\\b(?:kosher|certified|approved|suitable|acceptable|mehadrin)(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))*[ -]for[ -](?:use (?:on|during) )?(?:the )?(?:passover|pesach)\\b|\\b(?:passover|pesach) use\\b|\\b(?:including|incl\\.?|includes) (?:passover|pesach)\\b|כשר(?:ה|ים|ות)?(?: (?:למהדרין|מהדרין|פרווה|חלבי|בשרי))* לפסח|\\bמאושר(?:ת|ים|ות)?(?: לשימוש)? לפסח\\b|\\bייצור מיוחד לפסח\\b|כולל(?:ת)? פסח|כשר(?:ה)? לכל (?:ימות )?השנה (?:וגם |ו)ל?פסח|\\b(?:cacher|cachere|kascher|casher|kasher) pour (?:la )?paques?\\b",
};
const ONE_LANGUAGE = [
  ["\\bכשל(?: ?[\\\"'״׳]{1,2} ?)?פ\\b", "כשר לפסח"],
  ["\\b(l[aei]?)?(?:pes(?:ah|akh|sach|sah|sa'h|sa'ch|aj)|pe[iy]sa(?:h|ch|kh)|pass?ah|paysach)\\b", "pesach"],
  ["\\b(?:pour (?:la |le )?|fur |fuer )pesach\\b|\\bl[aei]?pesach\\b|\\bl[ei]?[-' ]+pesach\\b|\\b(?:pesach|passover)di(?:k|g|ck|ge|ke)\\b", "for pesach"],
  ["\\bkasher\\b", "kosher"],
  ["\\b(l[ae]|l')?m[ae]h[ae]drine?\\b", "mehadrin"],
  ["\\b(?:cacher|cachere|kascher|casher|koscher)(?=(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))* (?:for (?:passover|pesach)|(?:for ל?|ל)פסח|pesach)\\b)", "kosher"],
  ["(\\b(?:not|non|never|isn't) kosher )(?=(?:passover|pesach)\\b)", "for "],
  ["(\\bkosher(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))* )(?=(?:passover|pesach)\\b(?! (?:recipes?|foods?|products?|items?|meals?|guides?|information|info|lists?|stores?|catering|hotels?|vacations?|holidays?|season|seder|\\d)))", "for "],
  ["\\bכשר(?:ה|ים|ות)?(?=(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))* for (?:passover|pesach)\\b)", "kosher"],
  ["(\\b(?:kosher|certified|approved|suitable)(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))* )(?:for ל?|ל)פסח\\b", "for passover"],
  ["(\\b(?:except|excluding|including|other than|apart from|for|on|during)(?: for)?[ -]+)[לב]?ה?פסח\\b", "passover"],
  ["\\bכשר(?:ה|ים|ות)? לפסח(?= ?[?]|[ ,(–—-]+(?:(?:(?:but |only )*(?:when|if(?! you(?:'re| are)\\b)|unless|until|where)|only (?:with|in|as|by)|as (?:marked|indicated|labell?ed|stamped|noted)|with (?:a |the )?(?:special|sticker|stamp|label|seal)|(?:is )?(?:subject to|pending|provided|depending))\\b|(?:certification|supervision|status|approval|claim)\\b|(?:is |now )*(?:pending|awaited|expired|lapsed|revoked|suspended|withdrawn|terminated|cancell?ed|discontinued|rescinded|refused|denied)\\b))", "kosher for passover"],
  ["(\\b(?:look for|ask for|see|try|our|other|marked|labell?ed|stamped|bearing|bears|says|shows|with|if|when|unless|only|is|are|be)(?: (?:as|the|words?))*[ :(\\\"“']+|\\b(?:look for|also try|try our|ask for|also available|coming soon)\\b[^.;·]{0,40}?)כשר(?:ה|ים|ות)? לפסח\\b", "kosher for passover"],
  ["(\\bfor (?:passover|pesach)[ ,(–—-]+)(?:(?:רק|אך ורק) (?!ל)|(?:בצירוף|בתנאי|כאשר|אם)\\b|כש(?!ר))", "only when "],
  ["(\\bfor (?:passover|pesach) )(?:[(–—-]+ ?)?(?:(?:בהליכי|בתהליך) (?:אישור|קבלה|קבלת|חידוש|רישוי)|ממתי(?:ן|נה) לאישור|בוטלה?\\b|הושעתה\\b)", "pending"],
  ["\\b(?:בעבר|לשעבר) (?=(?:kosher|certified)(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))* for (?:passover|pesach)\\b)", "formerly "],
  ["\\b(?:חוץ מ|פרט ל|למעט|מלבד|להוציא|chutz mi?)[ '-]*(?=(?:for |the )*(?:passover|pesach)\\b)", "except "],
  ["\\b(?:eino|eina|lo)[ -](?=(?:(?:certified )?kosher|for pesach|(?:le|la|l')?[ -]?mehadrin|כשר(?:ה|ים|ות)?|ל?פסח|ל?מהדרין)\\b)", "not "],
  ["\\b[וש]?(?:לא|אינו|אינה|איננו|איננה|אינם|אינן|טרם|אין)(?: (?:מוצר|(?:מיועד|מיועדת|הוכשר|הוכשרה|אישור|ברמת|ברמה|נחשב|נחשבת|מוגדר|מוגדרת|מסומן|מסומנת|מאושר|מאושרת|מתאים|מתאימה|ראוי|מומלץ|להיחשב|תחת|בהשגחת|השגחת|תעודת|כרגע|כיום|כעת|עדיין|עוד|יותר)))*[ -]+(?=(?:(?:a|an|as|be|been|to|yet|(?:certified|approved|endorsed|supervised|considered|verified|confirmed|deemed|guaranteed|warranted|regarded|held|judged|ruled|labell?ed|marked|declared|described|represented|authori[sz]ed|cleared|designated|sanctioned|validated|proven|shown|registered|recogni[sz]ed|accepted|classed|classified|(?!(?:only|separately|individually|family|jelly|july|assembly|supply|barley|parsley)\\b)[a-z]+ly)) )*(?:kosher|certified|approved|suitable|for (?:passover|pesach)|(?:le|la|l')?[ -]?mehadrin|pareve|parve)\\b)", "not "],
  ["\\b(?:not(?! only\\b)|no longer|never|non|cannot|[a-z]+n't)(?:[ -]+(?:a|an|as|be|been|by|for|to|yet|kosher(?= ל?מהדרין)|(?:certified|approved|endorsed|supervised|considered|verified|confirmed|deemed|guaranteed|warranted|regarded|held|judged|ruled|labell?ed|marked|declared|described|represented|authori[sz]ed|cleared|designated|sanctioned|validated|proven|shown|registered|recogni[sz]ed|accepted|classed|classified|(?!(?:only|separately|individually|family|jelly|july|assembly|supply|barley|parsley)\\b)[a-z]+ly)))*[ -]+(?=[בכ]?כשר(?:ה|ים|ות)?\\b|[בלכ]?ה?מהדרין\\b|[לב]?ה?פסח\\b)", "לא "],
  ["\\b(?:no|without|lacks)(?: (?:any|a|valid))* (?=(?:תעודת כשרות|השגחת|כשרות|הכשר|השגחה)\\b)", "ללא "],
  ["\\b(?:ללא|בלי|אין)(?: (?:כל|שום))* (?=(?:(?:any|a|valid) )*(?:kosher (?:certification|supervision|status|approval|claim)|hechsher|hashgacha)\\b)", "no "],
  ["\\b(?:לא|אינו|אינה) מכילה? (?=cha?o?metz\\b)", "no "],
  ["\\bמכילה? (?=cha?o?metz\\b)", "contains "],
  ["\\b(?:contains|(?:product|item) is) (?=חמץ\\b)", "מכיל "],
  ["(\\b[a-z]+ )(?:(?:הודפסה?|מודפסת?) )?בטעות\\b", "in error"],
];
const hebAsCaps = s => s.replace(/[\u05d0-\u05ea]/g, c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ_'[c.charCodeAt(0) - 0x5d0]);
const labelRule = {};
for (const [k, v] of Object.entries(LABEL_RULES)) labelRule[k] = [].concat(v).map(p => new RegExp(hebAsCaps(p), 'g'));
const oneLanguage = ONE_LANGUAGE.map(([p, words]) => [new RegExp(hebAsCaps(p), 'g'), hebAsCaps(words)]);
function plainLabelText(text) {
  const plain = hebAsCaps(String(text || '').normalize('NFD').replace(/[\u0300-\u036f\u0591-\u05bd\u05bf-\u05c7]/g, '')
    .replace(/’/g, "'").replace(/\u05be/g, ' ').toLowerCase())
    .replace(/\s+/g, ' ').replace(/\bno\.? ?(?=\d)/g, 'number ').replace(/\b(vit|st|fl|oz|incl|approx|min|max)\. /g, '$1 ')
    .replace(/\bnot ?[:(/|"“—–]+ ?/g, 'not ')
    .replace(/\b(that|which|qui) (?:also )?(?:contains?|contien(?:t|nent))\b/g, '$1 has');
  /* A phrase that mixes Hebrew and English, in one of the two. */
  return oneLanguage.reduce((t, [rx, words]) => t.replace(rx, (m, kept) => (typeof kept === 'string' ? kept : '') + words), plain);
}
const saysRule = (k, text) => labelRule[k].some(rx => text.search(rx) >= 0);
const withoutRule = (k, text, by) => labelRule[k].reduce((t, rx) => t.replace(rx, by), text);
/* Dairy, meat and pareve as claimed; milk: named in an ingredient list or an allergen line. */
function dairyAndMeat(label) {
  let text = plainLabelText(label);
  const pareve = saysRule('PAREVE', withoutRule('NOT_PAREVE', text, ' '));
  text = withoutRule('NO_EVIDENCE', text, ' , ');
  return { dairy: saysRule('DAIRY_SAID', text), meat: saysRule('MEAT_SAID', text), pareve,
    milk: text.includes(hebAsCaps('אבקת חלב')) || [...text.matchAll(labelRule.LISTED[0])].some(m => saysRule('DAIRY', m[1])) };
}
function passoverWording(label) {
  let text = withoutRule('PASSOVER_NOTE', withoutRule('OTHER_GOODS', plainLabelText(label), ' . '), ' , ');
  const not = saysRule('NOT_PASSOVER', text) || saysRule('YEAR_ONLY', withoutRule('NO_CHAMETZ', text, ' '));
  const kitniyot = /kitniyo[ts]/.test(withoutRule('NO_KITNIYOT', text, ' ')) || withoutRule('NO_KITNIYOT', text, ' ').includes(hebAsCaps('קטניות'));
  text = withoutRule('ONLY_WHEN', withoutRule('NOT_PASSOVER', text, ' , '), ' , ');
  return { not, positive: saysRule('YES_PASSOVER', text), kitniyot };
}
export function classifySecondaryEvidence(primary, secondaries, context) {
  const ctx = context || {};
  const secs = (Array.isArray(secondaries) ? secondaries : []).filter(Boolean);
  const label = String(ctx.labelText || '');
  const secText = secs.map(x => [x.name, x.printedAgencyText, x.hebrewRaw,
    x.marks, x.adjacentText, x.kashrusModifier].filter(Boolean).join(' '))
    .join(' · ');
  const all = label + ' · ' + secText;
  const contradictions = [], limitations = [];
  if (/לא\s*כשר(?!\s*לפסח)|\bnot kosher\b|\bnon[- ]kosher\b/i.test(all))
    contradictions.push('explicit-not-kosher');
  const claims = dairyAndMeat(all);
  const dairy = claims.dairy || secs.some(x => /^(D|D-P|DP)$/i.test(String(x.adjacentText || '').trim()));
  const meat = claims.meat || secs.some(x => /^(MEAT|GLATT|M)$/i.test(String(x.adjacentText || '').trim()));
  if (dairy && meat) contradictions.push('dairy-and-meat-designations');
  if (claims.pareve && (dairy || meat))
    contradictions.push('pareve-claim-with-dairy-or-meat');
  if (/\bmevushal\b|מבושל/i.test(all)
      && /\b(non[- ]?mevushal|not mevushal)\b|לא\s*מבושל/i.test(all))
    contradictions.push('mevushal-and-non-mevushal');
  if (passoverWording(all).not) {
    if (ctx.passoverMode) contradictions.push('not-for-passover-in-passover-mode');
    else limitations.push('not-for-passover');
  }
  if ((/\b(?:cholov|chalav|chalev)[\s-]+(?:yisroel|yisrael)\b|חלב[\s\u05be-]*ישראל/i.test(all))
      && (/\b(?:cholov|chalav|chalev)[\s-]+stam\b|\b(?:not|non|no)[- ]?(?:cholov|chalav|chalev)[\s-]+(?:yisroel|yisrael)\b|(?:לא|אינו|אינה)\s+חלב[\s\u05be-]*ישראל/i.test(all)))
    limitations.push('cholov-yisroel-vs-stam');
  else if (/\b(?:cholov|chalav|chalev)[\s-]+stam\b/i.test(all))
    limitations.push('cholov-stam');
  const additional = secs.filter(x => {
    const k = identityKey(x);
    return !k || k !== identityKey(primary || {});
  }).length;
  return {
    category: contradictions.length ? 'contradiction'
      : limitations.length ? 'limitation'
      : additional ? 'additional' : 'none',
    contradictions: [...new Set(contradictions)],
    limitations: [...new Set(limitations)],
    additionalCount: additional,
  };
}
/* Deterministic aggregate: same evidence -> same primary, regardless
   of symbol order. Sort: agreement before single-trusted, larger
   bbox first, then identity key lexicographically. */
export function primaryDecision(symbols, evidences, context) {
  const syms = Array.isArray(symbols) ? symbols : [];
  const evs = Array.isArray(evidences) ? evidences : [];
  const ctx = context || {};
  const decisions = syms.map((s, i) => buildDecision(s, evs[i] || {}));
  const area = s => Array.isArray(s && s.bbox)
    ? Math.max(0, s.bbox[2] - s.bbox[0]) * Math.max(0, s.bbox[3] - s.bbox[1]) : 0;
  const eligible = syms.map((s, i) => i)
    .filter(i => decisions[i].recommendationStatus === 'eligible-recommended')
    .sort((a, b) => {
      const rank = i => (evs[i] && evs[i].agreement === 'agree' ? 0 : 1);
      return rank(a) - rank(b) || area(syms[b]) - area(syms[a])
        || String(identityKey(syms[a])).localeCompare(String(identityKey(syms[b])))
        || a - b;
    });
  if (!eligible.length) {
    const picker = decisions.some(d => d.recommendationStatus === 'picker');
    return { status: picker ? 'picker' : 'check-needed', primaryIndex: -1,
      decisions, secondary: classifySecondaryEvidence(null, syms, ctx),
      decisionVersion: DECISION_VERSION };
  }
  const primaryIndex = eligible[0];
  const secondaries = syms.filter((_, i) => i !== primaryIndex);
  const secondary = classifySecondaryEvidence(syms[primaryIndex], secondaries, ctx);
  if (secondary.category === 'contradiction')
    return { status: 'check-needed', primaryIndex, decisions, secondary,
      decisionVersion: DECISION_VERSION };
  return { status: 'green-eligible', primaryIndex, decisions, secondary,
    decisionVersion: DECISION_VERSION };
}
/* Conditional escalation: unknown secondary seals never trigger more
   model calls once a primary is eligible. Escalate only for a
   decision-relevant reason. */
export function escalationPlan(symbols, evidences, context) {
  const syms = Array.isArray(symbols) ? symbols : [];
  const evs = Array.isArray(evidences) ? evidences : [];
  const ctx = context || {};
  const primary = primaryDecision(syms, evs, ctx);
  if (primary.status === 'green-eligible')
    return { escalate: false, reasons: [], primary };
  const reasons = [];
  if (!syms.length) reasons.push('zero-symbols');
  if (primary.secondary.category === 'contradiction')
    reasons.push('contradiction');
  syms.forEach((s, i) => {
    const ev = evs[i] || {};
    if (ev.agreement === 'disagree') reasons.push('reads-disagree');
    if (s && s.needsPicker) reasons.push('picker-bound');
    if (hebrewDominant(s)) reasons.push('hebrew-seal');
    if (Number(ev.sealPx) > 0 && Number(ev.sealPx) < 48)
      reasons.push('seal-too-small');
    if (ev.agreement === 'single' && sensitiveCategory(ev))
      reasons.push('wine-meat-single-read');
    else if (ev.agreement === 'single'
        && identityKey(s) && !trustedExactSeal(s, ev).trusted)
      reasons.push('single-untrusted');
  });
  if (!reasons.length) reasons.push('no-eligible-primary');
  return { escalate: true, reasons: [...new Set(reasons)], primary };
}
/* Exact-photo cache: full result reuse ONLY for the identical file
   bytes (SHA-256) under the same decision + data versions. A similar
   label / different photo never reuses a verdict. */
export function exactCacheValid(entry, sha256, versions) {
  if (!entry || typeof entry !== 'object') return false;
  const v = versions || {};
  return typeof sha256 === 'string' && /^[0-9a-f]{64}$/.test(sha256)
    && entry.sha256 === sha256
    && entry.decisionVersion === (v.decisionVersion ?? DECISION_VERSION)
    && entry.dataAsOfCrc === (v.dataAsOfCrc ?? DATA_AS_OF.crcAgencies)
    && Array.isArray(entry.symbols) && entry.symbols.length > 0;
}

/* ---------- Gemini 3-stage elements (v130 batch) ----------
   Stage 1 exact SHA-256 cache already exists (exactCacheValid).
   Added here, fail-closed and candidate-only:
   Stage 2 perceptual-hash candidate retrieval (never a verdict),
   Stage 3 bilingual OCR-token normalization + modifier-zone check.
   A hash match can only ADD a picker candidate or, when a strong
   unique candidate contradicts the derived identity, VETO a green
   to picker. It can never create/upgrade a green. */
export function normalizeOcrText(v) {
  return String(v || '').normalize('NFKC')
    .replace(/[\u0591-\u05C7]/g, '')               /* nikud */
    .replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ')
    .replace(/ף/g, 'פ').replace(/ץ/g, 'צ')          /* final -> medial */
    .replace(/["״׳'’`]/g, '')
    .replace(/[^\u0590-\u05FFa-zA-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}
const GENERIC_OCR = new Set(['kosher','kashrut','kashrus','certified','supervision',
  'supervised','under','the','of','and','for','passover','pesach','dairy','meat',
  'pareve','parve','parev','glatt','mevushal','chometz','cholov','yisroel','yisrael',
  'chalav','chalev','pas','bishul','kitniyot','yoshon','כשר','למהדרינ','מהדרינ','בדץ','הבדץ','בהשגחת','חלבי','בשרי','פרווה','לפסח','מבושל','חמץ','חלב','ישראל','פת','בישול']);
export function ocrTokenEvidence(sym) {
  const raw = [sym && (sym.sealPrintedText ?? sym.printedAgencyText), sym && (sym.sealHebrewText ?? sym.hebrewRaw)]
    .filter(Boolean).join(' ');
  const tokens = normalizeOcrText(raw).split(' ').filter(Boolean);
  const distinctive = tokens.filter(t => !GENERIC_OCR.has(t) && t.length >= 3);
  /* Visually confusable pairs present = transcription could name a
     different agency (ד/ר, כ/ב, ק/ר, 0/O, 1/I): flag, never resolve. */
  const confusable = /[דרכבקר]/.test(raw) && /[\u0590-\u05FF]/.test(raw)
    || /\b[0-9]*[OI][0-9]+\b/.test(raw);
  return { tokens, distinctive,
    genericOnly: tokens.length > 0 && distinctive.length === 0,
    confusable: !!confusable };
}
/* Modifier-zone: a designation (P/D/DE/M/…) is confirmed only when
   it sits in the expected zone relative to the emblem — merged into
   the letters (OU-P/KP/UD), in adjacentText beside the seal, in the
   derived name suffix, or as printed designation wording. A bare
   modifier claim with none of those is unconfirmed: the designation
   must not be asserted (fail-closed), especially Passover P. */
export function modifierZone(sym) {
  const mod = String((sym && sym.kashrusModifier) || '').trim();
  if (!mod || /^none$/i.test(mod)) return { status: 'none', modifier: '' };
  const letters = String(sym.letters || '').toUpperCase().replace(/[^A-Z-]/g, '');
  const adj = String(sym.adjacentText || '').trim().toUpperCase();
  const name = String(sym.name || '');
  const printed = [sym.modifierText, sym.adjacentText, sym.printedAgencyText, sym.hebrewRaw].filter(Boolean).join(' ');
  const words = { P: /passover|pesach|לפסח/i, D: /dairy|חלבי/i,
    DE: /dairy equipment/i, M: /meat|בשרי/i, Mevushal: /mevushal|מבושל/i,
    CY: /\b(?:cholov|chalav|chalev)[\s-]+(?:yisroel|yisrael)\b|חלב[\s\u05be-]*ישראל/i, PY: /(?:pas|pat)[\s-]+(?:yisroel|yisrael)|פת[\s-]*ישראל/i,
    BY: /bishul yisroel|בישול ישראל/i, Yoshon: /yoshon/i };
  const m = mod.toUpperCase();
  if (adj === m || adj === m.replace('DP', 'D-P') || adj.split('-').includes(m))
    return { status: 'confirmed', modifier: mod, zone: 'adjacent' };
  if (new RegExp('^[A-Z]{1,3}-?' + m + '$').test(letters) && letters.length > m.length)
    return { status: 'confirmed', modifier: mod, zone: 'merged-letters' };
  if (new RegExp('-' + m + '$', 'i').test(name.trim()))
    return { status: 'confirmed', modifier: mod, zone: 'name-suffix' };
  if (words[mod] && words[mod].test(printed))
    return { status: 'confirmed', modifier: mod, zone: 'printed-wording' };
  return { status: 'unconfirmed', modifier: mod, zone: 'none' };
}
export function hamming64(a, b) {
  if (!/^[0-9a-f]{16}$/i.test(String(a || '')) || !/^[0-9a-f]{16}$/i.test(String(b || '')))
    return null;
  let x = BigInt('0x' + a) ^ BigInt('0x' + b), n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}
/* Candidate retrieval only. entries: [{id,name,phash,dhash}].
   Strong-unique requires BOTH hashes close and a margin over the
   runner-up; anything else is a weak candidate list for the picker.
   Blank/near-blank hashes (popcount guard) never match. */
export function phashCandidates(hash, entries, opts) {
  const o = opts || {};
  const maxDist = Number.isFinite(o.maxDist) ? o.maxDist : 10;
  const topK = Number.isFinite(o.topK) ? o.topK : 5;
  const pop = h => { let x = BigInt('0x' + h), n = 0;
    while (x) { n += Number(x & 1n); x >>= 1n; } return n; };
  if (!hash || !/^[0-9a-f]{16}$/i.test(String(hash.phash || ''))
      || !/^[0-9a-f]{16}$/i.test(String(hash.dhash || '')))
    return { candidates: [], strongUnique: null, reason: 'no-hash' };
  const pp = pop(hash.phash);
  if (pp <= 4 || pp >= 60)
    return { candidates: [], strongUnique: null, reason: 'blank-hash' };
  const scored = (Array.isArray(entries) ? entries : [])
    .map(e => ({ id: e.id || '', name: e.name || '',
      pDist: hamming64(hash.phash, e.phash), dDist: hamming64(hash.dhash, e.dhash) }))
    .filter(c => c.name && !/agency identity not verified|unidentified seal/i.test(c.name))
    .filter(c => c.pDist !== null && c.dDist !== null
      && c.pDist <= maxDist && c.dDist <= maxDist + 4)
    .sort((a, b) => (a.pDist + a.dDist) - (b.pDist + b.dDist)
      || String(a.id).localeCompare(String(b.id)));
  /* One entry per cropped seal variant: keep only the best variant
     per agency so sibling variants never crowd out / block each other. */
  const seenNames = new Set();
  const deduped = scored.filter(c => {
    const k = String(c.name || c.id).toLowerCase();
    if (seenNames.has(k)) return false;
    seenNames.add(k); return true;
  }).slice(0, topK);
  let strongUnique = null;
  /* v180 strict: p<=6, d<=8, margin>=8 (was 8/10/6). Registry
     audit: 15 entry pairs sat inside 8/10, 11 of them different
     bodies -- strong-unique is veto/quality evidence only and
     must clear a tighter bar before it can move any decision. */
  if (deduped.length && deduped[0].pDist <= 6 && deduped[0].dDist <= 8) {
    const margin = deduped.length > 1
      ? (deduped[1].pDist + deduped[1].dDist) - (deduped[0].pDist + deduped[0].dDist)
      : 99;
    /* v182 mirror of client: a different-body rival itself inside
       the strong distance (p<=6/d<=8, e.g. EK vs Machzikei Hadas
       Brussels templates p5/d4 apart) blocks strongUnique however
       large the margin — near-duplicate templates are picker
       territory, not hash uniqueness. */
    const rivalStrong = deduped.length > 1
      && deduped[1].pDist <= 6 && deduped[1].dDist <= 8;
    if (margin >= 8 && !rivalStrong) strongUnique = { ...deduped[0], margin };
  }
  return { candidates: deduped, strongUnique,
    reason: strongUnique ? 'strong-unique' : (deduped.length ? 'weak-candidates' : 'no-candidate') };
}

/* ---------- v180 ws2 pure gates (mirror of client rules) ---------- */
/* Hebrew confusable skeleton: RANK-ONLY. Exported for picker
   narrowing/tests; deliberately NOT used by readsAgree/greenGate --
   garbled-wording agreement is not agreement, and a skeleton match
   never greens, asserts a negative, or waives any gate. */
const HE_SKELETON_MAP = { 'ד':'ד','ר':'ד','ך':'ד','ו':'ו','י':'ו','ז':'ו','ן':'ו',
  'ב':'ב','כ':'ב','פ':'ב','ף':'ב','ה':'ה','ח':'ה','ת':'ה','מ':'מ','ס':'מ','ם':'מ','ץ':'צ' };
const HE_GENERIC = new Set('בדץ הבדץ בהשגחת השגחת כשר למהדרין מהדרין רבנות הרבנות הרב רב כשרות הכשרות מועצה דתית בית דין צדק לפסח פרווה חלבי בשרי ירושלים קהל קהילת מחזיקי הדת ועד למען'.split(' '));
export function hebrewSkeletonToken(tok) {
  let t = String(tok || '').normalize('NFKC').replace(/\u05BE/g, ' ')
    .replace(/[\u0591-\u05C7\u05F3\u05F4"'’`]/g, '').replace(/[^\u05D0-\u05EA]/g, '');
  const folded = t.replace(/[ךםןףץ]/g, c => 'כמנפצ'['ךםןףץ'.indexOf(c)]);
  if (!t || HE_GENERIC.has(t) || HE_GENERIC.has(folded)) return '';
  t = t.replace(/^(בהשגחת|השגחת|הבדץ|בדץ|הבדצ|בדצ)(?=.{3,})/, '');
  if (t.length >= 5 && t.startsWith('ה')) t = t.slice(1);
  const folded2 = t.replace(/[ךםןףץ]/g, c => 'כמנפצ'['ךםןףץ'.indexOf(c)]);
  if (!t || HE_GENERIC.has(t) || HE_GENERIC.has(folded2)) return '';
  return [...t].map(c => HE_SKELETON_MAP[c] || c).join('');
}
export function hebrewSignatureTokens(text) {
  const seen = new Set(), out = [];
  String(text || '').normalize('NFKC').replace(/\u05BE/g, ' ')
    .split(/[^\u0590-\u05FF]+/).forEach(raw => {
      const sk = hebrewSkeletonToken(raw);
      if (sk.length >= 3 && !seen.has(sk)) { seen.add(sk); out.push(sk); }
    });
  return out;
}
/* Negative-match gate: asserting not-recommended requires a dated
   citation AND (exact distinctive wording OR geometry/key letter)
   AND no contradicting printed name. Else picker/Check. The
   client renders the assertion; this pure form is the contract
   both sides test against. */
export function negativeMatchGate(evidence) {
  const ev = evidence || {};
  /* v231 wsC: geometry designation (Plain/Boxed/Square/Triangle K)
     waives the dated citation only, never a contradicting name. */
  if (ev.contradictingName) return { assert: false, basis: 'negative-contradicting-name' };
  if (ev.geometryDesignation) return { assert: true, basis: 'distinctive-geometry-designation' };
  if (!ev.datedCitation) return { assert: false, basis: 'negative-no-dated-citation' };
  if (ev.exactDistinctiveWording) return { assert: true, basis: 'dated-citation+distinctive-wording' };
  if ((ev.keyLetter || ev.geometry) && ev.distinctiveWording)
    return { assert: true, basis: 'dated-citation+key-letter-or-geometry' };
  return { assert: false, basis: 'negative-letters-or-generic-only' };
}
