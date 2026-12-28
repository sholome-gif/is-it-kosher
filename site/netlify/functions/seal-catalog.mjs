/* QC (v180 ws3): promotion to an asserted identified entry requires
   2+ INDEPENDENT occurrences (distinct crop hash AND distinct upload)
   with at least one non-weak basis, or explicit owner approval.
   A picker tap is a WEAK label: weak-only sightings never promote.
   Pending entries assert no agency, expose no aliases/transcription
   in the public overlay, and their user-photo crop hashes are
   excluded from verify/reference use until owner-reviewed.
   Auto-catalog rule (Sholom, Dec 21 2026 6:05 PM PT): by default, a seal
   found that does not match the catalog is added to the catalog of
   recognized seals and saved for future runs.
   Safety design:
   - Identified seal (exact printed agency name, research, or a
     user-confirmed picker tap): auto-added as an agency/variant entry
     with provenance, status unknown/Check. Addition alone NEVER greens:
     recommendation requires a sourced approval list, which this module
     cannot create.
   - Unidentified seal: saved to the candidate queue with crop +
     transcription as a picker-only template. No agency is asserted
     until it is identified/confirmed.
   - Dedupe by crop SHA-256, then by template hash proximity.
   - Crops arrive only inside the consent-gated training payload
     (training.mjs requires consent:true); the public overlay never
     serves crop bytes — owner review promotes a crop into the static
     gallery with its provenance label. Face/metadata handling is the
     training pipeline's (canvas re-encode + server EXIF strip). */
import { createHash } from 'node:crypto';

export const CATALOG_PREFIX = 'catalog/';
export const CATALOG_INDEX_KEY = 'catalog/index.json';
export const MAX_CATALOG_CANDIDATES = 4;
export const MAX_CROP_B64 = 200_000;

const clean = (v, n) => String(v == null ? '' : v)
  .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, n);
/* v174 ws3: fold Hebrew final letters + בדיץ garble so the same
   seal under transcription variants dedupes/conflicts as one name. */
const normName = v => clean(v, 200).toLowerCase()
  .replace(/[^a-z0-9\u0590-\u05ff]+/g, ' ').trim()
  .replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ')
  .replace(/ף/g, 'פ').replace(/ץ/g, 'צ')
  .replace(/בדיצ|בדוצ/g, 'בדצ');
const GENERIC_PRINTED = new Set(['kosher', 'kashrut', 'kashrus', 'certified kosher',
  'kosher certified', 'under supervision', 'rabbinic supervision', 'supervision',
  'כשר', 'בהשגחת', 'השגחת', 'כשרות',
  /* v173: generic Hebrew seal words identify nobody — בהשגחת
     הרבנות previously counted distinctive via הרבנות. */
  'הרבנות', 'רבנות', 'הרב', 'רב', 'מהדרין', 'למהדרין', 'פרווה', 'חלבי',
  'בשרי', 'לפסח', 'בדץ', 'מועצה', 'דתית', 'ועד', 'הכשרות', 'בית', 'דין',
  'צדק', 'קהילת', 'מחזיקי', 'הדת', 'איגוד', 'הרבנים', 'הראשית',
  /* v174 ws3: designation/modifier words identify nobody — a
     modifier-only name (Kosher for Passover / חלבי כשר לפסח /
     לא כולל פסח) queues picker-only, never an identified entry. */
  'passover', 'pesach', 'dairy', 'pareve', 'parve', 'meat', 'mevushal',
  /* v177 ws4: English designation words identify nobody either
     (Mehadrin alone filed a seal under a level, not a body). */
  'mehadrin', 'lemehadrin', 'rabbanut',
  /* v178 ws3: org-form words identify nobody either — "Kosher
     Certification", "Rabbinical Council", "Kashrut Authority" name
     a kind of body, not a body, and previously filed as identified
     dynamic entries. Narrow set: service/services/agency stay
     distinctive so real generic-named bodies (Kosher Certification
     Service, Kashruth Supervision Service) still identify; only
     Mehadrin Commission / Kashruth Certification among catalog
     names become designation-only here, queueing picker-only in
     auto-catalog instead of asserting a generic name. */
  'certification', 'certifying', 'authority', 'council', 'committee',
  'commission', 'board', 'rabbinical', 'kashruth',
  'cholov', 'chalav', 'chalev', 'pas', 'pat', 'bishul', 'yisroel',
  'yisrael', 'glatt', 'kitniyot', 'chometz', 'yoshon',
  'פסח', 'כולל', 'לא', 'אינו', 'קטניות', 'מבושל', 'חלב', 'ישראל',
  'פת', 'בישול', 'פארווע', 'מילכיג', 'פליישיג', 'חמץ', 'מכיל',
  'kosher', 'kashrut', 'kashrus', 'certified', 'supervision',
  'rabbinic', 'כשר'].map(w => w.replace(/ך/g, 'כ').replace(/ם/g, 'מ')
    .replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ')));
export const IDENTIFICATION_BASES = ['printed-name', 'picker-confirmed', 'research', 'catalog-exact'];

export function isDistinctivePrintedName(v) {
  const n = normName(v);
  if (n.length < 4 || GENERIC_PRINTED.has(n)) return false;
  /* A name made only of generic words identifies nobody. */
  const words = n.split(' ').filter(w => !GENERIC_PRINTED.has(w)
    && !['the', 'of', 'and', 'for', 'under', 'by', 'chief', 'rabbinate', 'rabbinat'].includes(w));
  return words.join('').length >= 3;
}

/* v177 ws4: a designation/modifier-only name (Kosher for Passover,
   Mehadrin, Dairy, כשר למהדרין, חלבי) identifies nobody whatever
   the basis — a picker tap or catalog-exact claim carrying only
   designation wording queues picker-only, never an identified
   dynamic entry named by a product status. Short letter codes
   (OU, MK, KS, BKA) are real seal names and are not designation
   wording, so they pass. */
export function isDesignationOnlyName(v) {
  const n = normName(v);
  if (!n) return true;
  if (/^[a-z0-9]{1,4}$/.test(n)) return false;
  const stop = ['the', 'of', 'and', 'for', 'under', 'by', 'chief',
    'rabbinate', 'rabbinat', 'a', 'an'];
  return n.split(' ').every(w => GENERIC_PRINTED.has(w)
    || stop.includes(w));
}

export function sanitizeCatalogCandidate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const crop = typeof raw.crop === 'string' ? raw.crop : '';
  if (!crop || crop.length > MAX_CROP_B64 || !/^[A-Za-z0-9+/=]+$/.test(crop)) return null;
  /* v177 ws4: the crop must actually be a JPEG of plausible seal-crop
     size, not any base64 blob (a 1-byte or non-image payload would
     otherwise be stored as a catalog template). Canvas re-encode
     crops are padded base64 JPEGs well over this floor; the training
     endpoint's metadata stripper remains the second check. */
  if (crop.length % 4 !== 0 || crop.length < 400) return null;
  const head = Buffer.from(crop.slice(0, 16), 'base64');
  if (head.length < 3 || head[0] !== 0xff || head[1] !== 0xd8
      || head[2] !== 0xff) return null;
  /* v176 ws3: 'research' is an owner-side basis — a client payload
     claiming it has earned nothing, so it queues unidentified.
     Only bases a scan can actually earn are accepted here. */
  const basis = ['printed-name', 'picker-confirmed', 'catalog-exact']
    .includes(raw.identificationBasis) ? raw.identificationBasis : 'none';
  let identifiedName = clean(raw.identifiedName, 160);
  /* Identification must be earned: a basis is required, and a
     printed-name identification must actually be distinctive. */
  if (basis === 'none') identifiedName = '';
  /* v176 ws3: catalog-exact means the seal matched a recorded body
     under that exact name. A catalog-exact claim with no catalog
     match, or a different name than the match, is unearned — queue
     unidentified instead of asserting a dynamic duplicate. */
  if (basis === 'catalog-exact' && identifiedName
      && !(raw.catalogMatched === true
        && normName(identifiedName) === normName(raw.catalogName)))
    identifiedName = '';
  /* v172: generic/template names identify nobody whatever the
     basis (Plain K picker tap, unidentified template name):
     queue picker-only, never an identified generic duplicate. */
  if (/^(plain k|boxed k|square k|kosher|kashrut|kashrus|unidentified seal candidate)$/i
      .test(identifiedName) || /\(unconfirmed\)$/i.test(identifiedName))
    identifiedName = '';
  /* v177 ws4: designation-only names queue unidentified for every
     basis, picker-confirmed and catalog-exact included. */
  if (identifiedName && isDesignationOnlyName(identifiedName))
    identifiedName = '';
  /* v173: whole raw Hebrew sentence as identified name duplicates
     one seal under every transcription variant. Canonicalize
     בהשגחת הרב <name>; long Hebrew with no name queues. */
  if (basis === 'printed-name' && identifiedName
      && /[\u0590-\u05FF]/.test(identifiedName)) {
    const m = identifiedName.replace(/["״׳']/g, '')
      .match(/בהשגחת (?:הרבנג|הרהג|הרב|ר) (.+)$/);
    const stop = new Set('הרבנות רבנות בדץ מהדרין כשר כשרות מועצה דתית הראשית ישראל ירושלים קהל קהילת ועד הכשרות בית דין צדק מחזיקי הדת איגוד הרבנים שליטא זצל הרב רב דומץ דומ אבדק רבה של דביהמד דקהימד צעירי דת ודעת במאנסי מאנסי מונסי תובבא תונכבא שעטנז'.split(' '));
    /* v174 ws3: contiguous name, truncate at title/place. */
    const toks = []; if (m) for (const x of m[1].split(/\s+/)) {
      if (stop.has(x) || /^אבדק/.test(x) || /^דביהמ/.test(x)
          || /^דקה/.test(x) || x === 'אי' || /^מאנטר/.test(x)
          || /^מונטר/.test(x) || /^שליט/.test(x)) break;
      if (x.length >= 2 && toks.length < 3) toks.push(x);
    }
    if (toks.length >= 2)
      identifiedName = 'Rabbi ' + toks.slice(0, 3).join(' ') + ' (Hebrew seal)';
    else if (identifiedName.split(/\s+/).length > 6) identifiedName = '';
  }
  /* v177 ws4: the identified name itself must be distinctive. The
     old fallback kept a generic identifiedName (e.g. "Mehadrin")
     whenever the printed text was distinctive, filing the seal
     under a designation instead of the agency the text named. */
  if (basis === 'printed-name' && identifiedName
      && !isDistinctivePrintedName(identifiedName)) identifiedName = '';
  /* v171: printed text alone identifies nobody — a brand/importer
     line is distinctive but is not an agency. Printed-name basis
     requires agency-context wording in the printed/Hebrew text;
     otherwise the seal queues unidentified, picker-only.
     catalog-exact (matched a recorded body) and picker-confirmed
     are earned identifications and unaffected. */
  if (basis === 'printed-name' && identifiedName) {
    const ctx = String(raw.printedAgencyText || '') + ' '
      + String(raw.hebrewRaw || '') + ' ' + identifiedName;
    const agencyContext =
      /\b(rabbi|badatz|vaad|beth din|beis din|kashrut|kashrus|kosher certification|certified by|under (the )?supervision of|rabbinical council|chief rabbinate|rabbanut|rabbinat|rabbinate|hashgacha|hechsher)\b/i.test(ctx)
      || /בהשגחת|בדץ|רבנות|ועד הכשרות|בית דין|התאחדות הרבנים/.test(ctx);
    if (!agencyContext) identifiedName = '';
  }
  const hex16 = v => /^[0-9a-f]{16}$/i.test(String(v || '')) ? String(v).toLowerCase() : '';
  return {
    crop,
    identifiedName,
    identificationBasis: identifiedName ? basis : 'none',
    catalogMatched: raw.catalogMatched === true,
    catalogName: clean(raw.catalogName, 160),
    hasVariantImage: raw.hasVariantImage === true,
    letters: clean(raw.letters, 20),
    shape: clean(raw.shape, 40),
    printedAgencyText: clean(raw.printedAgencyText, 200),
    hebrewRaw: clean(raw.hebrewRaw, 200),
    marks: clean(raw.marks, 300),
    phash: hex16(raw.phash), dhash: hex16(raw.dhash),
    nearestStaticName: clean(raw.nearestStaticName, 160),
    nearestStaticDist: Number.isInteger(raw.nearestStaticDist)
      ? Math.max(0, Math.min(128, raw.nearestStaticDist)) : null,
  };
}

export function cropSha256(cropB64) {
  return createHash('sha256').update(Buffer.from(cropB64, 'base64')).digest('hex');
}
export function hamming64(a, b) {
  if (!/^[0-9a-f]{16}$/i.test(a || '') || !/^[0-9a-f]{16}$/i.test(b || '')) return 99;
  let x = BigInt('0x' + a) ^ BigInt('0x' + b), n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}
/* Near-duplicate template: same seal photographed again. Tight enough
   that lookalike agencies (the Pride/Star-K class) are not merged —
   those differ in wording/shape and hash farther apart; anything
   borderline stays a separate candidate for owner review. */
export function templateDistance(a, b) {
  if (!a || !b || !a.phash || !b.phash) return 99;
  return hamming64(a.phash, b.phash) + hamming64(a.dhash, b.dhash);
}
export const TEMPLATE_DUPE_MAX = 10;


export const WEAK_BASES = new Set(['picker-confirmed']);
export function labelStrength(basis) {
  return WEAK_BASES.has(basis) ? 'weak' : 'standard';
}
/* Independent occurrences recorded on an entry. Legacy entries (no
   occurrences list) count as ONE, however high seenCount is: repeat
   sightings of the same crop/upload were never distinguished. */
export function independentOccurrences(e) {
  const occ = (e && Array.isArray(e.occurrences)) ? e.occurrences : [];
  const seen = new Set(), out = [];
  for (const o of occ) {
    if (!o || typeof o !== 'object') continue;
    const sha = String(o.sha256 || ''), up = String(o.uploadKey || '');
    if (!sha) continue;
    const key = sha + '|' + up;
    if (seen.has(key)) continue;
    /* Same crop hash again, or same upload again, is not a new
       independent occurrence of the seal. */
    if (out.some(x => x.sha256 === sha || (up && x.uploadKey === up)))
      continue;
    seen.add(key);
    out.push({ sha256: sha, uploadKey: up,
      basis: String(o.basis || 'none'), at: String(o.at || '') });
  }
  return out;
}
export function isPromoted(e) {
  if (!e || e.status === 'rejected' || e.mergedInto) return false;
  if (e.ownerApproved === true) return !!(e.identifiedName);
  const occ = independentOccurrences(e);
  return occ.length >= 2
    && occ.some(o => labelStrength(o.basis) !== 'weak')
    && !!(e.identifiedName);
}
export function isReviewed(e) {
  return !!(e && e.ownerApproved === true && e.status !== 'rejected'
    && !e.mergedInto);
}
function promotionFields(e) {
  const promoted = isPromoted(e);
  return { promoted,
    promotionState: promoted ? 'promoted' : 'pending',
    independentCount: independentOccurrences(e).length,
    reviewed: isReviewed(e) };
}
/* Owner review (server-side only; never a client claim). Approve =
   promotion + reviewed (crop may join verify references). Reject =
   withdrawn from overlay entirely. */
export function applyOwnerReview(entry, action, nowIso) {
  if (!entry || typeof entry !== 'object') return null;
  const e = { ...entry };
  if (action === 'approve') {
    if (!e.identifiedName) return null; // nothing asserted to approve
    e.ownerApproved = true; e.ownerReview = 'approved';
    e.status = 'identified'; e.pickerOnly = false;
    e.assertedAgency = e.identifiedName;
    e.recommendationStatus = 'unknown-check'; // approval != green
    e.reviewedAt = nowIso;
  } else if (action === 'reject') {
    e.ownerApproved = false; e.ownerReview = 'rejected';
    e.status = 'rejected'; e.pickerOnly = true;
    e.assertedAgency = null; e.reviewedAt = nowIso;
  } else return null;
  return { ...e, ...promotionFields(e) };
}
/* Dedupe hash sweep over the whole index: exact crop hash, then near
   template with compatible names, merge into the earliest entry
   (occurrences union). Near templates with DIFFERENT identified
   names are lookalikes: flagged as conflicts, never merged. */
export function sweepCatalogDuplicates(entries) {
  const list = (Array.isArray(entries) ? entries : [])
    .filter(e => e && e.id && !e.mergedInto && e.status !== 'rejected');
  const merges = [], conflicts = [], mergedIds = new Set();
  const byId = new Map(list.map(e => [e.id, e]));
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (mergedIds.has(a.id)) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (mergedIds.has(b.id)) continue;
      const exact = a.sha256 && a.sha256 === b.sha256;
      const near = !exact && templateDistance(a, b) <= TEMPLATE_DUPE_MAX;
      if (!exact && !near) continue;
      const nameConflict = a.identifiedName && b.identifiedName
        && normName(a.identifiedName) !== normName(b.identifiedName);
      if (nameConflict && !exact) {
        conflicts.push({ ids: [a.id, b.id],
          names: [a.identifiedName, b.identifiedName],
          reason: 'near-template lookalike, different names' });
        continue;
      }
      merges.push({ from: b.id, into: a.id,
        reason: exact ? 'exact crop hash' : 'near template hash',
        ...(nameConflict ? { nameConflict: b.identifiedName } : {}) });
      mergedIds.add(b.id);
      /* Union occurrences so merged sightings can earn promotion. */
      a.occurrences = [...(Array.isArray(a.occurrences) ? a.occurrences : []),
        ...(Array.isArray(b.occurrences) ? b.occurrences : [])].slice(0, 24);
      a.seenCount = (a.seenCount || 1) + (b.seenCount || 1);
      if (!a.identifiedName && b.identifiedName) {
        a.identifiedName = b.identifiedName;
        a.identificationBasis = b.identificationBasis;
      }
      if (nameConflict) { a.ownerReview = 'pending-conflict';
        a.conflictingName = b.identifiedName; }
      const keep = byId.get(a.id);
      Object.assign(keep, promotionFields(keep));
      if (keep.promoted && keep.status !== 'rejected') {
        keep.status = 'identified'; keep.pickerOnly = false;
        keep.assertedAgency = keep.identifiedName;
      }
    }
  }
  return { merges, conflicts,
    keep: list.filter(e => !mergedIds.has(e.id)) };
}


/* Record one sighting on an existing entry and recompute promotion.
   Same crop hash / same upload is recorded in seenCount by the caller
   but is NOT an independent occurrence. A conflicting identified
   name never overwrites: owner-review conflict, name unchanged. */
export function applyOccurrence(entry, cand, opts, nowIso) {
  const e = { ...entry };
  const sha = (opts && opts.sha256) || cropSha256(cand.crop);
  const occ = { sha256: sha,
    uploadKey: clean(opts && opts.uploadKey, 80),
    basis: cand.identificationBasis || 'none', at: nowIso };
  const prior = Array.isArray(e.occurrences) ? e.occurrences : [];
  /* Legacy entry: its original sighting is occurrence #1. */
  const seeded = prior.length ? prior
    : (e.sha256 ? [{ sha256: e.sha256, uploadKey: '',
        basis: e.identificationBasis || 'none',
        at: e.firstSeenAt || '' }] : []);
  e.occurrences = [...seeded, occ].slice(0, 24);
  let conflict = null;
  if (cand.identifiedName && e.identifiedName
      && normName(cand.identifiedName) !== normName(e.identifiedName)) {
    conflict = cand.identifiedName;
    e.ownerReview = 'pending-conflict';
    e.conflictingName = cand.identifiedName;
  } else if (cand.identifiedName && !e.identifiedName) {
    e.identifiedName = cand.identifiedName;
    e.identificationBasis = cand.identificationBasis;
  }
  Object.assign(e, promotionFields(e));
  if (e.status !== 'rejected') {
    if (e.promoted) { e.status = 'identified'; e.pickerOnly = false;
      e.assertedAgency = e.identifiedName; }
    else if (e.identifiedName) { e.status = 'identified-pending';
      e.pickerOnly = true; e.assertedAgency = null; }
    else { e.status = 'candidate-unidentified'; e.pickerOnly = true;
      e.assertedAgency = null; }
  }
  e.recommendationStatus = 'unknown-check';
  e.labelStrength = labelStrength(e.identificationBasis);
  return { entry: e, conflict,
    independent: independentOccurrences(e).length
      > independentOccurrences({ occurrences: seeded }).length };
}

/* Decide what a candidate becomes. existing = catalog index summaries.
   Returns {action, entry?|duplicateOf?} where action is one of
   already-catalogued | identified | candidate-unidentified | duplicate. */
export function decideCatalogAction(cand, existing, nowIso, opts) {
  const sha = cropSha256(cand.crop);
  const list = (Array.isArray(existing) ? existing : [])
    .filter(e => e && !e.mergedInto && e.status !== 'rejected');
  /* v171 queue promotion: an unidentified queue entry that later
     arrives identified (same crop or near template) is PROMOTED to
     identified unknown/Check — previously the identification was
     discarded as a duplicate and the queue entry stayed
     picker-only forever. Promotion never greens: status stays
     unknown-check, ownerReview stays pending. */
  /* v180 ws3: identification of a queue entry is recorded, but
     promotion to asserted status is QC-gated in applyOccurrence
     (2+ independent, non-weak present, or owner approval). */
  const promote = e => (e && e.status !== 'identified'
      && cand.identifiedName)
    ? { identifiedName: cand.identifiedName,
        identificationBasis: cand.identificationBasis } : null;
  const exact = list.find(e => e && e.sha256 === sha);
  if (exact) return { action: 'duplicate', duplicateOf: exact.id,
    sha256: sha, promote: promote(exact),
    /* Same crop, different identified name: owner-review conflict,
       never silently keep the first name as settled. */
    conflict: (exact.identifiedName && cand.identifiedName
      && normName(exact.identifiedName) !== normName(cand.identifiedName))
      ? cand.identifiedName : null };
  const near = list.find(e => e && templateDistance(cand, e) <= TEMPLATE_DUPE_MAX
    /* A near template with a DIFFERENT identified name is a lookalike,
       not a duplicate: keep both, owner review decides. */
    && (!cand.identifiedName || !e.identifiedName
      || normName(cand.identifiedName) === normName(e.identifiedName)));
  if (near) return { action: 'duplicate', duplicateOf: near.id,
    sha256: sha, promote: promote(near) };
  /* Already in the static catalog with a variant image and no new
     identification: nothing to add. Matched but name-only (the Petach
     Tikva case) still adds the variant crop. */
  /* A picker tap on an already-catalogued seal with a variant
     image adds nothing and must not create a dynamic duplicate
     of that body under its own name/alias. */
  if (cand.catalogMatched && cand.hasVariantImage
      && (!cand.identifiedName
        || normName(cand.identifiedName) === normName(cand.catalogName)))
    return { action: 'already-catalogued', sha256: sha };
  const identified = !!cand.identifiedName;
  /* v173: near-template lookalike kept separate — flag conflict
     for owner review instead of a plain pending entry. */
  const lookalike = identified && list.find(e => e
    && templateDistance(cand, e) <= TEMPLATE_DUPE_MAX
    && e.identifiedName
    && normName(e.identifiedName) !== normName(cand.identifiedName));
  /* v174 ws3: identified as a DIFFERENT body than the catalog match
     (picker tap / printed name contradicts the matched entry) —
     keep, but flag owner-review conflict, never plain pending. */
  const catalogConflict = identified && cand.catalogMatched
    && cand.catalogName
    && normName(cand.identifiedName) !== normName(cand.catalogName)
    ? cand.catalogName : null;
  const entry = {
    id: 'dyn-' + sha.slice(0, 16),
    sha256: sha,
    /* v180 ws3 QC: first sighting is always pending — asserted
       identified status requires 2+ independent occurrences (one
       non-weak) or owner approval. Picker-only until then. */
    status: identified ? 'identified-pending' : 'candidate-unidentified',
    promotionState: 'pending', promoted: false, reviewed: false,
    ownerApproved: false, independentCount: 1,
    occurrences: [{ sha256: sha,
      uploadKey: clean(opts && opts.uploadKey, 80),
      basis: cand.identificationBasis, at: nowIso }],
    labelStrength: labelStrength(cand.identificationBasis),
    /* Never green from addition alone. */
    recommendationStatus: 'unknown-check',
    pickerOnly: true,
    assertedAgency: null,
    identifiedName: identified ? cand.identifiedName : '',
    identificationBasis: cand.identificationBasis,
    catalogName: cand.catalogName || '',
    transcription: { letters: cand.letters, shape: cand.shape,
      printedAgencyText: cand.printedAgencyText, hebrewRaw: cand.hebrewRaw,
      marks: cand.marks },
    phash: cand.phash, dhash: cand.dhash,
    provenance: { source: 'user photo', cropOrigin: 'user-photo-crop',
      identificationBasis: cand.identificationBasis, addedAt: nowIso,
      note: 'Auto-added under the Dec 21, 2026 catalog rule; identification '
        + 'reference only — status unknown/Check, not an approval.' },
    seenCount: 1, firstSeenAt: nowIso, lastSeenAt: nowIso,
    ownerReview: (lookalike || catalogConflict) ? 'pending-conflict' : 'pending',
    ...(lookalike ? { conflictingName: lookalike.identifiedName }
      : catalogConflict ? { conflictingName: catalogConflict } : {}),
  };
  return { action: entry.status, entry, sha256: sha };
}

/* Public overlay: names/aliases/hashes for future exact + template
   matching. No crop bytes, no asserted agency for candidates. */
export function overlayEntry(e) {
  /* v180 ws3 QC gate, applied at the public boundary so legacy
     single-sighting 'identified' entries are demoted too: name and
     aliases only when promoted; crop hashes only when owner-
     reviewed; transcription withheld while pending. */
  const promoted = isPromoted(e);
  const reviewed = isReviewed(e);
  return { id: e.id,
    status: promoted ? 'identified'
      : e.identifiedName ? 'identified-pending' : 'candidate-unidentified',
    promoted, reviewed,
    promotionState: promoted ? 'promoted' : 'pending',
    independentCount: independentOccurrences(e).length,
    labelStrength: labelStrength(e.identificationBasis),
    recommendationStatus: 'unknown-check', pickerOnly: !promoted,
    name: promoted ? e.identifiedName : 'Unidentified seal candidate',
    assertedAgency: promoted ? e.identifiedName : null,
    /* Generic wording (כשר למהדרין / KOSHER) as an alias would
       match every generic seal and steal it from its real body:
       only distinctive transcription wording becomes an alias. */
    /* v174 ws3: strip designation wording from overlay aliases —
       the seal is the agency wording; לא כולל פסח / חלבי / dairy
       in an alias is product status, not identity. */
    aliases: !promoted ? [] : [e.transcription && e.transcription.printedAgencyText,
      e.transcription && e.transcription.hebrewRaw]
      .map(v => v && String(v)
        .replace(/לא\s+כולל\s+פסח|לא\s+לפסח|כשר\s+לפסח|כולל\s+פסח|לפסח|לא\s+מבושל|מבושל|חלב\s+ישראל|פת\s+ישראל|בישול\s+ישראל|חלבי|בשרי|פרווה|פארווע|מילכיג|פליישיג|מכיל\s+קטניות|קטניות|כשר\s+למהדרין|למהדרין/g, ' ')
        .replace(/\b(not\s+(kosher\s+)?for\s+(passover|pesach)|kosher\s+for\s+(passover|pesach)|passover|pesach|dairy|pareve|parve|meat|mevushal|not\s+mevushal|cholov\s+yisroel|chalav\s+yisrael|pas\s+yisroel|bishul\s+yisroel|kitniyot|glatt(\s+kosher)?)\b/gi, ' ')
        .replace(/\s+/g, ' ').trim())
      /* v172: a brand/importer printed line is distinctive but is
         not an agency alias — it would steal future seals from
         their real body. Printed aliases need agency context;
         Hebrew aliases keep the generic-wording filter below. */
      .filter(v => v && isDistinctivePrintedName(v)
        && ((/[\u0590-\u05FF]/.test(v)
          /* v173: Hebrew brand line is not an agency alias —
             Hebrew aliases need agency context or an
             identified entry behind them. */
          && (e.status === 'identified'
            || /בהשגחת|בדץ|רבנות|ועד הכשרות|בית דין|מחזיקי הדת|איגוד|קהילת/.test(v)))
          /* v178 ws3: bare "kosher" is not agency context for an
             alias — a brand line ("Kosher Kitchen") would steal
             future seals from their real body. Stronger wording
             (rabbi/vaad/supervision/…) still aliases; the
             identified name itself is unaffected. */
          || /\b(rabbi|badatz|vaad|beth din|beis din|kashrut|kashrus|kashruth|certified by|supervision|rabbinical|rabbanut|rabbinat|rabbinate|hashgacha|hechsher)\b/i.test(v))
        && !/^(כשר|למהדרין|מהדרין|פרווה|חלבי|בשרי|לפסח|בהשגחת|בדץ|רבנות|כשרות|השגחת|\s)+$/.test(
          String(v).replace(/["״׳']/g, ''))),
    transcription: promoted ? e.transcription : null,
    phash: reviewed ? e.phash : '', dhash: reviewed ? e.dhash : '',
    provenance: e.provenance, seenCount: e.seenCount || 1 };
}
export function indexSummary(e) {
  const { crop, ...rest } = e;
  return rest;
}
