/* DORMANT/FLAG-OFF in v158 candidate: NOT loaded, training consent behavior unchanged from v157 (sole-user beta). Do not wire default-off silently; see REPORT-v158. */
/* Training-consent design prototype for public launch (workstream D).
   Pure state machine; NOT wired into candidate v157 (which is beta
   default-on, consent v2). Public rules:
   - Default OFF. No record = never asked = no upload, ever.
   - Explicit OFF (any version) is permanent until the user turns it on.
   - Explicit ON under beta v2 wording is PAUSED as needs-reconfirm:
     the beta notice did not describe retention/deletion/face-blur
     limits, so it is not public-launch consent. One tap re-enables.
   - Queued-but-unsent photos do not upload after the upgrade until
     v3 opt-in, whatever state they were scanned under. They stay on
     the device; nothing is deleted by the upgrade.
   - Corrupted/unreadable record fails closed (off), as today.
   Sole-user beta impact: Sholom's training uploads pause after this
   ships until he taps Share once on his device. The twice-daily
   submissions review depends on that tap — flag at publish time,
   do not silently break it. */
(function (root) {
  'use strict';
  var CONSENT_VERSION_PUBLIC = 3;
  var REASK_AFTER_DAYS = 180; // after an explicit "don't share"

  /* stored: parsed localStorage record or null; readError: storage threw */
  function resolveConsent(stored, readError) {
    if (readError) return { state: 'off', on: false, unavailable: true, ask: false };
    if (stored == null)
      return { state: 'never-asked', on: false, ask: true };
    if (typeof stored !== 'object' || typeof stored.on !== 'boolean')
      return { state: 'off', on: false, corrupted: true, ask: false };
    if (stored.on === false)
      return { state: 'off', on: false, explicit: true,
        ask: reaskDue(stored.at) };
    if (stored.version >= CONSENT_VERSION_PUBLIC)
      return { state: 'on', on: true, explicit: true, ask: false };
    /* Explicit ON, older wording: pause, re-confirm once. */
    return { state: 'needs-reconfirm', on: false, explicit: true, ask: true,
      note: 'Sharing was on under the beta notice. Confirm under the '
        + 'public privacy wording to keep sharing.' };
  }
  function reaskDue(atIso, nowMs) {
    var t = Date.parse(atIso || '');
    if (!Number.isFinite(t)) return false;
    return ((nowMs || Date.now()) - t) / 86400000 >= REASK_AFTER_DAYS;
  }
  function recordChoice(on, nowIso) {
    return { on: !!on, version: CONSENT_VERSION_PUBLIC,
      at: nowIso || new Date().toISOString() };
  }
  /* May this entry upload now? Entry scanned under any older state
     still needs current v3 opt-in. 'not-consented' entries (scanned
     while explicitly off) never retroactively queue, as today. */
  function mayUpload(consent, entry) {
    if (!consent || consent.on !== true) return false;
    if (!entry || entry.uploadState === 'uploaded'
        || entry.uploadState === 'not-consented') return false;
    return true;
  }
  /* Server gate at public launch: reject consentVersion < 3 so a stale
     default-on client cannot upload. Deploy order: ship v3 client
     first, raise the server minimum after (see REPORT.md). */
  function serverAcceptsConsent(body) {
    return !!(body && body.consent === true
      && Number.isInteger(body.consentVersion)
      && body.consentVersion >= CONSENT_VERSION_PUBLIC
      && body.consentVersion <= 10);
  }
  var api = { CONSENT_VERSION_PUBLIC: CONSENT_VERSION_PUBLIC,
    REASK_AFTER_DAYS: REASK_AFTER_DAYS, resolveConsent: resolveConsent,
    recordChoice: recordChoice, mayUpload: mayUpload,
    serverAcceptsConsent: serverAcceptsConsent };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KosherConsentDesign = api;
})(typeof window !== 'undefined' ? window : globalThis);
