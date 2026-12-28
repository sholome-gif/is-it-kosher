'use strict';
/* Bulk test upload (Dec 16, 2026; limit cut to 5 on Dec 19, back
   to 20 on Dec 20 with progressive rows + watchdog + memory rules):
   select up to 20 photos at once, check them
   one after the next, and show a results list — thumbnail, verdict/agency
   per photo, tap a row to expand the full result. Reuses handlePhoto()
   sequentially so every photo gets the exact single-scan treatment:
   saved to Past searches and auto-submitted for training (beta default).
   A failed photo shows its failure in its row and never stops the batch.
   Kept in its own file so it does not collide with scan-logic edits.

   Parallelism (Dec 19, 2026): handlePhoto() itself is NEVER parallelized —
   it reads/writes shared scan globals (window._picker, _productInfo,
   _currentHistoryId, …) and renders into the single #ocrResults node, so
   two concurrent calls would cross-contaminate verdicts, history and
   training records. The verdict section therefore stays strictly
   serialized (one handlePhoto at a time, in order). What runs in
   parallel, pool=2, is only per-photo prep that touches no shared state:
   (a) upfront validation of every file (invalid rows fail immediately,
       before their turn), (b) thumbnail prefetch for at most the next
       2 photos while the current verdict is being read (bounded
       lookahead: at most 2 small decodes in flight, bitmaps closed as
       soon as the 112px thumb is made, nothing retained but the thumb),
       and (c) paste/drop downscale prep (intakeFiles), 2 at a time,
       retaining only the same compressed working copies as before.
   Every row carries a progressive status badge (Waiting / Preparing /
   Ready / Scanning / Done / Failed / Skipped) updated as its own prep
   and verdict land, so progress is visible per photo, not just overall. */
(function () {
  const MAX_BULK = 20; // Dec 20: 20 again — progressive, watchdog, memory-safe
  /* Per-photo: hung scan fails its row, batch continues. v139: 35s,
     because a slow-connection scan now legitimately runs first read
     (10s) + smaller-upload retry (12s) + second read/record — the
     old 25s watchdog would abandon it mid-recovery. */
  const BULK_WATCHDOG_MS = 35000;
  const PREP_POOL = 2;       // max concurrent prep jobs (thumbs / downscale)
  const PREP_LOOKAHEAD = 2;  // thumb prefetch at most this many rows ahead
  const MAX_FILE_BYTES = 25 * 1024 * 1024; // same cap as share-in
  /* Ingest audit Dec 19, same rule as app.js validatePhotoFile: SVG is
     a drawing file, not a photo; an unknown claimed type (empty /
     octet-stream on real JPEG/HEIC bytes) lets the decoder decide. */
  const bulkType = f => String((f && f.type) || '').split(';')[0].trim().toLowerCase();
  const bulkBadType = f => { const t = bulkType(f);
    return t === 'image/svg+xml'
      || (!!t && t !== 'application/octet-stream' && t !== 'binary/octet-stream'
          && !/^image\//.test(t)); };
  /* One validation rule/message for every intake path. Returns '' when
     the file may be scanned, else the row's failure message. Pure and
     synchronous, so a whole batch can be validated upfront. */
  function bulkFileProblem(file) {
    if (!file || !file.size) return 'Empty file — nothing to check.';
    if (file.size > MAX_FILE_BYTES)
      return 'Photo over 25 MB — too large to check here. Resize or retake it smaller.';
    if (bulkBadType(file))
      return bulkType(file) === 'image/svg+xml'
        ? 'SVG drawing file — not a photo, skipped. Export it as JPG/PNG.'
        : 'Not an image file — skipped.';
    return '';
  }
  /* Small local thumbnail for progressive rows. Touches no scan globals.
     Only the scaled-decode form is used: if createImageBitmap with
     resize options is unavailable/fails (older Safari, HEIC), return ''
     and let handlePhoto's own thumb fill the row later — never fall
     back to a full-resolution decode just for a thumbnail. */
  async function makeBulkThumb(file) {
    if (!file || typeof window === 'undefined'
        || typeof window.createImageBitmap !== 'function') return '';
    let bmp = null, canvas = null;
    try {
      bmp = await window.createImageBitmap(file,
        { resizeWidth: 112, resizeQuality: 'low' });
      if (!bmp || !bmp.width || !bmp.height) return '';
      const scale = Math.min(1, 112 / Math.max(bmp.width, bmp.height));
      canvas = document.createElement('canvas');
      if (!canvas || typeof canvas.getContext !== 'function') return '';
      canvas.width = Math.max(1, Math.round(bmp.width * scale));
      canvas.height = Math.max(1, Math.round(bmp.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof canvas.toDataURL !== 'function') return '';
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.7) || '';
    } catch (e) { return ''; }
    finally {
      if (bmp && typeof bmp.close === 'function') { try { bmp.close(); } catch (e) {} }
      if (canvas) { canvas.width = 0; canvas.height = 0; }
    }
  }
  /* Bounded worker pool: at most `limit` workers run at once, results
     stay in input order. Used for paste/drop prep; the in-batch thumb
     prefetch uses its own lookahead scheduler in runBulk. */
  async function runPool(items, limit, worker) {
    const out = new Array(items.length);
    let next = 0;
    async function lane() {
      while (next < items.length) {
        const i = next++;
        out[i] = await worker(items[i], i);
      }
    }
    const lanes = [];
    for (let k = 0; k < Math.min(limit, items.length); k++) lanes.push(lane());
    await Promise.all(lanes);
    return out;
  }
  /* Row badge for a finished kind (progressive per-row status). */
  function badgeForKind(kind) {
    switch (kind) {
      case 'recommended': case 'no-hechsher-needed': case 'non-food':
        return { badge: 'Done ✓', badgeState: 'done' };
      case 'picker': return { badge: 'Needs tap', badgeState: 'picker' };
      case 'check': return { badge: 'Check needed', badgeState: 'check' };
      case 'not-recommended': return { badge: 'Done', badgeState: 'done' };
      case 'skipped': return { badge: 'Skipped', badgeState: 'skipped' };
      default: return { badge: 'Failed', badgeState: 'failed' };
    }
  }
  let bulkRunning = false, bulkCancel = false, bulkPreparing = false, bulkBlockReason = '';
  /* Watchdog (Dec 19 batch stalls: only 6-10 of 20 arrived, rest
     blocked behind one hung photo): race each handlePhoto against
     BULK_WATCHDOG_MS. On timeout the row fails and the batch moves
     on; bumping _scanSeq invalidates the hung scan so when it
     finally returns it writes nothing shared (stale-scan checks in
     app.js) and cannot overwrite the next photo's verdict/history.
     handlePhoto is still never run in parallel on purpose — the
     hung call is abandoned, not joined. */
  async function bulkScanWithWatchdog(file, opts) {
    let timer = null;
    const scan = (async () => {
      window._bulkInternalScan = true;
      try { await handlePhoto(file, opts); }
      finally { window._bulkInternalScan = false; }
    })();
    scan.catch(() => {}); // abandoned scan must not surface as unhandled
    const timeout = new Promise(resolve => {
      timer = setTimeout(() => resolve('watchdog'), BULK_WATCHDOG_MS);
    });
    const winner = await Promise.race([scan.then(() => 'done'), timeout]);
    if (timer) clearTimeout(timer);
    if (winner === 'watchdog') {
      window._scanSeq = (window._scanSeq || 0) + 1; // invalidate hung scan
      window._bulkInternalScan = false;
      return false;
    }
    return true;
  }
  let bulkGeneration = 0; // bumped per batch: stale row results cannot adopt into a new batch
  const bulkItems = []; // per-photo state snapshots (picker restore)
  let bulkResults = [], bulkDone = 0, bulkTotal = 0, bulkStopped = false, bulkUnstored = 0;
  /* Memory (20-photo batches): full result HTML is kept as a string
     here and injected into the DOM only while its row is expanded —
     20 hidden detail blocks would decode 20 full-size label images
     at once. Collapsing a row clears its DOM again. */
  let bulkDetailHtml = [];

  function stripTags(html) {
    return String(html || '').replace(/[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  /* Bidi controls must not reorder row verdict text (RTL audit). */
  function stripBidiText(v) {
    return String(v == null ? '' : v).replace(/[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g, '');
  }
  /* Headline verdict from a scan-result HTML blob. ONLY the verdict /
     picker section heading counts: product, agency and detail headings
     are label/model text (a product called "✅ Recommended Snacks" in
     the details of a picker result must never green the row or the
     summary). Picker beats any verdict heading (uncertain never
     greens); a bare legacy verdict heading is accepted only in the
     app's exact verdict wording, never a bare emoji product name. */
  function bulkVerdictFromHtml(html) {
    const text = stripTags(html);
    /* Section head bounded to its own section, class TOKEN exact
       (verdict-invariant audit Dec 19): the old regex crossed section
       boundaries (a picker section with no h3 borrowed a later green
       heading) and \\bverdict\\b also matched verdict-unknown cards. */
    const sectionInner = cls => {
      const src = String(html || '');
      const open = src.match(new RegExp(
        '<(?:section|article)[^>]*class="(?:[^"]*\\s)?' + cls + '(?=[\\s"])[^"]*"[^>]*>', 'i'));
      if (!open) return null;
      const rest = src.slice(open.index + open[0].length);
      const close = rest.search(/<\/(?:section|article)>/i);
      return close >= 0 ? rest.slice(0, close) : rest;
    };
    const sectionHead = cls => {
      const inner = sectionInner(cls);
      if (inner == null) return '';
      const m = inner.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
      return m ? stripTags(m[1]) : '';
    };
    const hasPickerSection = sectionInner('picker-card') != null;
    const heads = [...String(html || '').matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gi)]
      .map(m => stripTags(m[1])).filter(Boolean);
    let verdict = sectionHead('picker-card')
      || (hasPickerSection ? 'Which symbol matches yours?' : '')
      || heads.find(h => /which symbol matches|probably one of these|is this your symbol/i.test(h))
      || sectionHead('verdict')
      || heads.find(h => /^(✅ Recommended(?:\s+[—–-]\s|\s+\(|\s+hechsher\b|$)|❌ (No reliable hechsher|No hechsher|Not recommended|Requires a reliable)|⚠️ Check needed|ℹ️ (Usually no hechsher|Not a food))/.test(h))
      || heads.find(h => /photo not (?:scanned|checked)/i.test(h))
      || (/photo reader unavailable/i.test(text) ? 'Photo reader unavailable — try this photo again' : '')
      || '⚠️ Check needed — see the full result';
    let kind = 'check';
    if (/which symbol matches|probably one of these|is this your symbol/i.test(verdict)) kind = 'picker';
    else if (/^✅ Recommended(?:\s+[—–-]\s|\s+\(|\s+hechsher\b|$)/.test(verdict)) kind = 'recommended';
    else if (/^❌/.test(verdict)) kind = 'not-recommended';
    else if (/^ℹ️ Not a food/.test(verdict)) kind = 'non-food';
    else if (/^ℹ️/.test(verdict)) kind = 'no-hechsher-needed';
    else if (/photo not (?:scanned|checked)|photo reader unavailable/i.test(verdict)) kind = 'failed';
    /* Collapsed row must not drop the designation: a bare
       "✅ Recommended — OU" row hides Dairy/Pareve/meat status the
       expanded result shows (designation audit). The facts line is
       the verdict section's strong-only paragraph; picker rows have
       none pre-tap, so nothing leaks before a tap. */
    if (kind !== 'picker' && kind !== 'failed') {
      const secInner = sectionInner('verdict');
      const factsM = secInner && [...secInner.matchAll(/<p><strong>([^<]{1,160})<\/strong><\/p>/gi)]
        .map(m => stripTags(m[1]))
        .find(s => /\b(dairy|pareve|parve|meat|glatt|cholov|chalav|chalev|(?:pas|pat)[\s-]+(?:yisroel|yisrael)|bishul|mevushal|fish)\b|חלבי|פרווה|בשרי/i.test(s));
      if (factsM && !verdict.includes(factsM)) verdict += ' · ' + factsM.slice(0, 90);
    }
    /* Collapsed row is a verdict surface too: in Passover mode a
       Recommended / no-hechsher / non-food headline must not stand
       without its Pesach qualifier (full line is in the expanded row;
       non-food cosmetics/soaps Pesach custom varies). */
    /* Multi-seal parity: a green row must carry the also-on-package
       qualifier from the verdict paragraph (not-recommended / unknown
       / missing-seal note), not stand as a bare Recommended. */
    /* Correction audit Dec 19: collapsed row must not present a
       user-selected symbol as a bare app verdict. */
    if (/You selected this symbol/.test(text) && kind !== 'picker' && kind !== 'failed')
      verdict += ' · you selected the symbol';
    const also = text.match(/Also on this package: ([^.]+)\./);
    if (also && (kind === 'recommended' || kind === 'no-hechsher-needed'))
      verdict += ' · Also on this package: ' + also[1].slice(0, 90);
    else if (/Other seal\(s\) on this package/.test(text) && kind === 'recommended')
      verdict += ' · other seal(s) not confirmed';
    if (window._passoverMode && (kind === 'recommended' || kind === 'no-hechsher-needed' || kind === 'non-food')) {
      verdict += /label says NOT Kosher for Passover/.test(text) ? ' · NOT Kosher for Passover'
        : /Kosher for Passover wording read/.test(text) ? ' · Kosher for Passover wording read'
        : ' · Pesach not confirmed';
    }
    return { verdict, kind };
  }

  /* Snapshot the scan globals a picker tap depends on, so tapping a
     picker in an earlier bulk row still acts on THAT photo (the next
     photo overwrites window._picker etc. during the batch). */
  const clone = v => { try { return JSON.parse(JSON.stringify(v == null ? null : v)); } catch (e) { return v; } };
  function snapshotState() {
    // Deep copies: rows must not share arrays/objects with the live
    // globals or each other — a later photo/tap mutating one must never
    // rewrite an earlier row's picker, product or training state.
    return {
      detectedSymbols: clone(window._detectedSymbols || []), labelText: window._labelText || '',
      ingredients: window._ingredients || '', nonKosherSymbols: clone(window._nonKosherSymbols || []),
      productInfo: clone(window._productInfo || {}), barcode: window._barcode || '',
      manufacturer: window._manufacturer || '', picker: clone(window._picker || []),
      pickerChoice: clone(window._pickerChoice || null),
      pickerTelemetry: clone(window._pickerTelemetry || null),
      lastPickerCands: clone(window._lastPickerCands || []),
      // Crop srcs are immutable data-URL strings: shallow-copy the
      // objects so rows share the strings instead of JSON-cloning
      // megabytes of base64 per row (bulk OOM audit Dec 19).
      symbolCrops: (window._symbolCrops || []).map(c =>
        (c && typeof c === 'object') ? { ...c } : c),
      pickerCrop: window._pickerCrop || '', photoUrl: window._photoUrl || '',
      unsure: !!window._unsure, historyId: window._currentHistoryId || '',
      pickerOwnerId: window._pickerOwnerId || '', scanHistoryId: window._scanHistoryId || '',
      cropSources: { ...(window._cropSources || {}) },
      sharedQuestion: window._sharedQuestion || '',
      sharedWarnings: clone(window._sharedWarnings || []),
      sealCountMismatch: clone(window._sealCountMismatch || null),
    };
  }
  /* Lower bulk retention (low-memory fix): a finished batch keeps only
     what row taps need (verdict HTML in the DOM, picker state, the
     working-copy blob URL). Starting a new batch revokes the previous
     batch's photo URLs and drops its snapshots instead of leaking a
     decoded preview per photo forever. */
  function cleanupBulkRetention() {
    for (const item of bulkItems) {
      if (item && item.photoUrl && String(item.photoUrl).startsWith('blob:')) {
        try { URL.revokeObjectURL(item.photoUrl); } catch (e) {}
      }
    }
    bulkItems.length = 0; bulkResults = []; bulkDetailHtml = []; bulkDone = 0; bulkTotal = 0; bulkUnstored = 0;
  }
  /* Memory: data-URL seal crops are only needed to restore a picker
     row. For settled rows drop them (the working-copy blob in
     cropSources stays for retry/crop; it is browser-managed). */
  function pruneSnapshot(i, kind) {
    const s = bulkItems[i];
    if (!s || kind === 'picker') return;
    s.symbolCrops = []; s.pickerCrop = '';
  }
  function restoreState(s) {
    if (!s) return;
    window._detectedSymbols = clone(s.detectedSymbols || []); window._labelText = s.labelText;
    window._ingredients = s.ingredients; window._nonKosherSymbols = clone(s.nonKosherSymbols || []);
    window._productInfo = clone(s.productInfo || {}); window._barcode = s.barcode;
    window._manufacturer = s.manufacturer; window._picker = clone(s.picker || []);
    window._pickerChoice = clone(s.pickerChoice || null);
    window._pickerTelemetry = clone(s.pickerTelemetry || null);
    window._lastPickerCands = clone(s.lastPickerCands || s.picker || []);
    window._symbolCrops = clone(s.symbolCrops || []);
    window._pickerCrop = s.pickerCrop; window._photoUrl = s.photoUrl;
    window._photoUrlBorrowed = true; // bulk row owns it; clearScanState must not revoke
    window._unsure = s.unsure; window._currentHistoryId = s.historyId;
    window._pickerOwnerId = s.pickerOwnerId || s.historyId || '';
    window._scanHistoryId = s.scanHistoryId || s.historyId || '';
    window._cropSources = { ...(s.cropSources || {}) };
    window._sharedQuestion = s.sharedQuestion || '';
    window._sharedWarnings = clone(s.sharedWarnings || []);
    window._sealCountMismatch = clone(s.sealCountMismatch || null);
  }

  function rowHtml(i, file) {
    return `<div class="bulk-item" data-bulk="${i}">
      <button class="bulk-head" type="button" aria-expanded="false" aria-controls="bulk-detail-${i}">
        <span class="bulk-thumb bulk-thumb-pending" aria-hidden="true">⏳</span>
        <span class="bulk-main"><strong>${i + 1}. ${esc(file.name || 'Photo ' + (i + 1))}</strong>
        <span class="bulk-verdict">Waiting…</span>
        <span class="bulk-badge" data-state="waiting">Waiting</span></span>
        <span class="bulk-chevron" aria-hidden="true">▸</span>
      </button>
      <div class="bulk-detail" id="bulk-detail-${i}" hidden></div>
    </div>`;
  }

  function setRow(i, patch) {
    const row = document.querySelector(`.bulk-item[data-bulk="${i}"]`);
    if (!row) return;
    if (patch.verdict != null) row.querySelector('.bulk-verdict').textContent = stripBidiText(patch.verdict);
    if (patch.product) {
      const strong = row.querySelector('.bulk-main strong');
      if (strong) strong.textContent = `${i + 1}. ${stripBidiText(patch.product)}`;
    }
    if (patch.thumb) {
      const t = row.querySelector('.bulk-thumb');
      const img = document.createElement('img');
      img.className = 'bulk-thumb'; img.alt = ''; img.src = patch.thumb;
      img.onerror = () => { img.replaceWith(t); };
      t.replaceWith(img);
    }
    if (patch.detailHtml != null) {
      bulkDetailHtml[i] = patch.detailHtml;
      const d = row.querySelector('.bulk-detail');
      if (d && !d.hidden) d.innerHTML = patch.detailHtml; // expanded only
    }
    if (patch.kind) row.dataset.kind = patch.kind;
    if (patch.badge != null) {
      const b = row.querySelector('.bulk-badge');
      if (b) {
        b.textContent = patch.badge;
        if (b.dataset) b.dataset.state = patch.badgeState || 'waiting';
      }
    }
  }

  function bulkSummaryText(items) {
    const count = k => items.filter(x => x && x.kind === k).length;
    const parts = [];
    if (count('recommended')) parts.push(`✅ ${count('recommended')} recommended`);
    if (count('not-recommended')) parts.push(`❌ ${count('not-recommended')} not recommended / no reliable hechsher`);
    if (count('picker')) parts.push(`❓ ${count('picker')} need a symbol tap`);
    if (count('check')) parts.push(`⚠️ ${count('check')} check needed`);
    if (count('no-hechsher-needed')) parts.push(`ℹ️ ${count('no-hechsher-needed')} usually no hechsher needed`);
    if (count('non-food')) parts.push(`ℹ️ ${count('non-food')} not food`);
    if (count('failed')) parts.push(`✕ ${count('failed')} failed`);
    if (count('skipped')) parts.push(`${count('skipped')} skipped`);
    if (window._passoverMode && (count('recommended') || count('no-hechsher-needed') || count('non-food')))
      parts.push('Passover mode: year-round verdicts — Pesach not confirmed unless a row says so');
    return parts.join(' · ');
  }

  /* The progress summary is an aggregation surface: after a picker tap,
     retry or crop rescan changes a row, recount from the row results —
     a resolved picker must not keep counting as "need a symbol tap",
     and a re-opened picker must not keep counting as recommended. */
  function refreshBulkSummary() {
    if (!bulkTotal) return;
    const progressEl = document.getElementById('bulkProgress');
    if (!progressEl) return;
    /* Progressive results: completed rows + live counts are visible
       while the batch continues; nobody waits for the whole batch. */
    if (bulkRunning) {
      const live = bulkSummaryText(bulkResults.filter(Boolean));
      progressEl.textContent = `${bulkDone} of ${bulkTotal} done`
        + (live ? ' — ' + live : '') + ' · checking… Tap any finished row for its full result.';
      return;
    }
    const summary = bulkSummaryText(bulkResults);
    progressEl.textContent =
      `${bulkStopped ? 'Stopped. ' : 'Done. '}${bulkDone} of ${bulkTotal} photos checked${summary ? ' — ' + summary : ''}. Tap any row for the full result.` +
      (bulkUnstored ? ` ${bulkUnstored} could not be saved on this device (storage full) — the rows above still show their results.` : bulkStopped ? ' Skipped photos were not checked or saved.' : ' Every photo was saved on this device.');
  }
  function adoptExternalResult(i, html, expect) {
    if (!Number.isInteger(i) || !html) return false;
    /* A crop rescan from a previous batch (same row index) must never
       land in the current batch's row, and the globals snapshot must
       be the crop scan's own — not a newer scan's. */
    if (expect && expect.generation != null && expect.generation !== bulkGeneration)
      return false;
    if (expect && expect.historyId && window._currentHistoryId
        && expect.historyId !== window._currentHistoryId) return false;
    const { verdict, kind } = bulkVerdictFromHtml(html);
    bulkResults[i] = { ...(bulkResults[i] || {}), kind, verdict,
      historyId: window._currentHistoryId || (bulkResults[i] || {}).historyId || '' };
    setRow(i, { verdict, kind, detailHtml: html, ...badgeForKind(kind) });
    if (!expect || !expect.historyId || window._currentHistoryId === expect.historyId) {
      bulkItems[i] = snapshotState(); pruneSnapshot(i, kind);
    }
    const row = document.querySelector(`.bulk-item[data-bulk="${i}"]`);
    const detail = row && row.querySelector('.bulk-detail');
    if (detail) { detail.innerHTML = bulkDetailHtml[i] || html; detail.hidden = false; }
    refreshBulkSummary();
  }

  async function runBulk(fileList, opts) {
    const panel = document.getElementById('bulkPanel');
    const listEl = document.getElementById('bulkResults');
    const progressEl = document.getElementById('bulkProgress');
    const barEl = document.getElementById('bulkBarFill');
    const cancelBtn = document.getElementById('bulkCancel');
    const input = document.getElementById('bulkInput');
    if (!panel || !listEl) return { done: 0, total: 0 };
    if (bulkRunning || bulkPreparing) {
      if (typeof setCaptureStatus === 'function')
        setCaptureStatus('A batch is already checking — wait for it to finish, then add more photos.');
      return { done: 0, total: 0, busy: true };
    }
    let files = [...(fileList || [])];
    if (!files.length) return { done: 0, total: 0 };
    const pickedCount = Math.max(files.length, (opts && opts.trimmedFrom) || 0);
    const trimmed = pickedCount > MAX_BULK;
    files = files.slice(0, MAX_BULK);
    /* v129 loud trim notice: Dec 19 six picked, five scanned, sixth
       silently dropped behind a small progress suffix. Say it big,
       before scanning, and keep it up for the whole batch. */
    const trimEl = document.getElementById('bulkTrimNotice');
    if (trimEl) {
      trimEl.hidden = !trimmed;
      if (trimmed) trimEl.textContent = '⚠️ You picked ' + pickedCount
        + ' photos — only the first ' + MAX_BULK + ' will be checked. '
        + 'The other ' + (pickedCount - MAX_BULK) + ' will NOT be checked; add them in the next batch.';
    }
    if (trimmed && typeof setCaptureStatus === 'function')
      setCaptureStatus('Only the first ' + MAX_BULK + ' of ' + pickedCount + ' photos will be checked.');

    bulkRunning = true; bulkCancel = false; bulkStopped = false; bulkBlockReason = '';
    /* Defer background memory work (training upload decode/base64,
       Past-searches list re-render) until the batch ends: running it
       alongside the next photo's decode stacked peaks and blanked
       the tab mid-batch (Dec 19). Entries stay queued in storage;
       the finally below kicks the queue + render once. */
    window._bulkDeferBackground = true;
    bulkGeneration++;
    if (document.body && document.body.classList) document.body.classList.add('bulk-running');
    cleanupBulkRetention();
    panel.hidden = false;
    listEl.innerHTML = files.map((f, i) => rowHtml(i, f)).join('');
    if (input) input.disabled = true;
    if (cancelBtn) cancelBtn.hidden = false;
    panel.scrollIntoView({ behavior: typeof scrollBehavior === 'function' ? scrollBehavior() : 'smooth', block: 'start' });

    // handlePhoto scrolls to each verdict; in bulk that would yank the
    // list around per photo. Suppress during the batch only.
    const origScroll = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () {};
    const results = bulkResults = [];
    const deferredRetries = []; // reader-down rows, retried after batch + wait
    bulkTotal = files.length; bulkDone = 0; bulkUnstored = 0;
    let done = 0;
    const gen = bulkGeneration;
    /* Upfront validation (parallel-safe: pure, no shared state): every
       invalid file fails in its row immediately, counted once here —
       the loop below skips rows that already have a result, and a later
       cancel never rewrites a known-invalid row as merely skipped. */
    const problems = files.map(f => bulkFileProblem(f));
    problems.forEach((msg, i) => {
      if (!msg) return;
      results[i] = { kind: 'failed', verdict: '✕ ' + msg };
      setRow(i, { verdict: '✕ ' + msg, kind: 'failed', ...badgeForKind('failed'),
        detailHtml: `<article class="card"><h3>Photo not checked</h3><p>${esc(msg)}</p></article>` });
      files[i] = null; done++;
    });
    bulkDone = done;
    if (opts && opts.readyBadges) {
      // Paste/drop prep already finished these rows (intakeFiles pool).
      problems.forEach((msg, i) => {
        if (!msg) setRow(i, { badge: 'Ready', badgeState: 'ready' });
      });
    }
    const setBar = () => {
      if (!barEl || !files.length) return;
      const pct = Math.round((done / files.length) * 100);
      barEl.style.width = pct + '%';
      if (barEl.setAttribute) barEl.setAttribute('aria-valuenow', String(pct));
    };
    setBar();
    if (done) refreshBulkSummary();
    /* Thumbnail prefetch scheduler: pool=PREP_POOL, at most
       PREP_LOOKAHEAD rows ahead of the serialized verdict loop, never
       the row currently scanning (handlePhoto decodes that one itself).
       A prefetched thumb/badge lands only if its row is still waiting —
       a late thumb must never overwrite Scanning/Done/Skipped — and
       only within this batch generation. */
    const prep = { next: 0, active: 0, scanIndex: -1 };
    const pumpPrep = () => {
      while (!bulkCancel && gen === bulkGeneration
          && prep.active < PREP_POOL
          && prep.next < files.length
          && prep.next <= prep.scanIndex + PREP_LOOKAHEAD) {
        const j = prep.next++;
        if (j <= prep.scanIndex || problems[j] || !files[j]) continue;
        prep.active++;
        setRow(j, { badge: 'Preparing…', badgeState: 'preparing' });
        makeBulkThumb(files[j]).then(thumb => {
          prep.active--;
          if (gen !== bulkGeneration) return; // stale batch: drop silently
          if (j > prep.scanIndex && !results[j]) {
            setRow(j, thumb
              ? { badge: 'Ready', badgeState: 'ready', thumb }
              : { badge: 'Waiting', badgeState: 'waiting' });
          }
          pumpPrep();
        }, () => { prep.active--; if (gen === bulkGeneration) pumpPrep(); });
      }
    };
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        prep.scanIndex = i;
        pumpPrep(); // prep the next rows while this verdict is read
        if (results[i]) continue; // invalid, already failed + counted above
        if (bulkCancel) {
          const why = bulkBlockReason ? 'Skipped — ' + bulkBlockReason : 'Skipped — batch stopped';
          results[i] = { kind: 'skipped', verdict: why };
          setRow(i, { verdict: why, kind: 'skipped', ...badgeForKind('skipped') });
          files[i] = null; done++; bulkDone = done; setBar();
          continue;
        }
        if (progressEl) progressEl.textContent =
          `Checking photo ${i + 1} of ${files.length}${file.name ? ' — ' + file.name : ''}…` +
          (trimmed ? ` (first ${MAX_BULK} photos)` : '');
        setBar();
        setRow(i, { verdict: 'Checking…', badge: 'Checking…', badgeState: 'scanning' });
        /* Heartbeat: a long read must visibly tick, never look like a
           frozen/blank stall. Cleared when this photo finishes. */
        const scanStarted = Date.now();
        const heartbeat = typeof setInterval === 'function' ? setInterval(() => {
          const secs = Math.round((Date.now() - scanStarted) / 1000);
          if (progressEl && !bulkCancel) progressEl.textContent =
            `Checking photo ${i + 1} of ${files.length}${file.name ? ' — ' + file.name : ''}… ${secs}s` +
            (trimmed ? ` (first ${MAX_BULK} photos)` : '');
          setRow(i, { verdict: `Checking… ${secs}s` });
        }, 1000) : null;
        const stopHeartbeat = () => { if (heartbeat) clearInterval(heartbeat); };

        /* Invalid files never reach here: upfront validation above
           already failed + counted them. This loop is the serialized
           verdict section — one handlePhoto at a time, in order. */
        let html = '', watchdogFired = false;
        const ocrEl = document.getElementById('ocrResults');
        if (ocrEl) ocrEl.innerHTML = ''; // never harvest a previous photo's result
        try {
          const finished = await bulkScanWithWatchdog(file);
          if (!finished) {
            watchdogFired = true;
            window._lastPhotoError = 'bulk watchdog: scan exceeded '
              + Math.round(BULK_WATCHDOG_MS / 1000) + 's and was abandoned';
            html = `<article class="card"><h3>Photo not checked</h3><p>This photo took too long and was skipped so the rest of the batch could continue. Try this one again on its own.</p></article>`;
          } else {
            html = (document.getElementById('ocrResults') || {}).innerHTML || '';
          }
        } catch (e) { html = ''; }
        /* Rate-limited / update-required (app.js flag): retrying this
           photo — and scanning the remaining 19 into the same limit —
           only hammers it. Stop the batch; rows left are skipped with
           the reason, user retries the batch later (network audit). */
        if (window._photoRetryBlocked) {
          bulkBlockReason = /out of date/.test(html)
            ? 'app is out of date — reopen the app, then check again'
            : 'too many photo checks in a short time — wait a minute, then check again';
          bulkCancel = true;
        }
        /* v129 delayed retry: a reader-unavailable failure retries at
           the END of the batch after a real wait — immediate retry
           (old 1.5s) hits the same outage (Dec 19: both retries died).
           Other failures keep the quick in-place retry. */
        if (/Photo not (?:scanned|checked)/.test(html) && !watchdogFired && !bulkCancel
            && !window._photoRetryBlocked && window._lastReaderError) {
          deferredRetries.push({ i, file });
          setRow(i, { verdict: 'Reader unavailable — will retry at the end of the batch…' });
        } else if (/Photo not (?:scanned|checked)/.test(html) && !watchdogFired && !bulkCancel && !window._photoRetryBlocked) {
          setRow(i, { verdict: 'Retrying…', badge: 'Retrying…', badgeState: 'scanning' });
          await new Promise(r => setTimeout(r, 1500));
          if (!bulkCancel) {
          if (ocrEl) ocrEl.innerHTML = '';
          try {
            const retryFinished = await bulkScanWithWatchdog(file);
            const retryHtml = retryFinished
              ? ((document.getElementById('ocrResults') || {}).innerHTML || '') : '';
            if (retryHtml.trim() && !/Photo not (?:scanned|checked)/.test(retryHtml)) html = retryHtml;
            else if (window._lastPhotoError)
              html = html.replace('</article>', `<p class="meta">Reason: ${esc(window._lastPhotoError)}</p></article>`);
          } catch (e) { /* keep first failure html */ }
          }
        }
        if (!html.trim()) {
          html = `<article class="card"><h3>Photo not checked</h3><p>Something went wrong reading this photo. The rest of the batch continued — try this one again on its own.</p></article>`;
        }
        const { verdict, kind } = bulkVerdictFromHtml(html);
        // Decode-failure path in handlePhoto shows an error but records
        // nothing; record it here so every bulk photo is in Past
        // searches + training like the rest.
        if (!window._currentHistoryId && typeof recordHistory === 'function') {
          try {
            const entry = await recordHistory({ kind: 'package', file, responseHtml: html, summary: verdict,
              photoError: String(window._lastPhotoError || '').slice(0, 200) });
            // Failure row reads the persisted reason (survives reload),
            // not only the transient window._lastPhotoError.
            if (entry && entry.photoError && /Photo not (?:scanned|checked)/.test(html) && !/Reason:/.test(html))
              html = html.replace('</article>', `<p class="meta">Reason: ${esc(entry.photoError)}</p></article>`);
          } catch (e) { /* history must never break the batch */ }
        }
        if (window._lastHistoryStored === false) bulkUnstored++;
        bulkItems[i] = snapshotState(); pruneSnapshot(i, kind);
        const product = (window._productInfo && window._productInfo.product) || '';
        results[i] = { kind, verdict, product, historyId: window._currentHistoryId || '' };
        setRow(i, { verdict, kind, detailHtml: html, ...badgeForKind(kind),
          product: product && file.name && product !== file.name ? `${product} (${file.name})` : (product || ''),
          // 200px thumb dataURL, NOT the 2560px working photo: full
          // previews decoded at once is a low-memory kill on Android.
          thumb: window._photoThumb || window._pickerCrop || '' });
        // Row detail HTML references this blob URL: ownership transfers
        // to the bulk snapshot so the next photo's clearScanState does
        // not revoke it; cleanupBulkRetention revokes at the next batch.
        window._photoUrl = ''; window._photoUrlBorrowed = false; window._photoThumb = '';
        html = '';
        done++; bulkDone = done; setBar();
        stopHeartbeat();
        refreshBulkSummary(); // progressive: row + counts visible now
        if (deferredRetries.some(d => d.i === i))
          setRow(i, { verdict: 'Reader unavailable — will retry at the end of the batch…',
            badge: 'Retrying later', badgeState: 'scanning' });
        files[i] = null; // drop the original File reference promptly
        // Real pause between photos so decoded bitmaps/canvases from
        // this scan can be reclaimed before the next decode starts.
        await new Promise(r => setTimeout(r, (done % 5 === 0) ? 300 : 60));
      }
      /* Delayed end-of-batch retry for reader-unavailable rows. */
      if (deferredRetries.length && !bulkCancel) {
        if (progressEl) progressEl.textContent = 'Reader was unavailable for '
          + deferredRetries.length + ' photo(s) — waiting 10 seconds, then retrying them…';
        await new Promise(r => setTimeout(r, 10000));
        for (const d of deferredRetries) {
          if (bulkCancel) break;
          setRow(d.i, { verdict: 'Retrying…', badge: 'Retrying…', badgeState: 'scanning' });
          const ocrD = document.getElementById('ocrResults');
          if (ocrD) ocrD.innerHTML = '';
          let html2 = '';
          try {
            const fin = await bulkScanWithWatchdog(d.file);
            html2 = fin ? ((document.getElementById('ocrResults') || {}).innerHTML || '') : '';
          } catch (e) { html2 = ''; }
          if (html2.trim() && !/Photo not (?:scanned|checked)/.test(html2)) {
            const v2 = bulkVerdictFromHtml(html2);
            results[d.i] = { kind: v2.kind, verdict: v2.verdict,
              product: (window._productInfo && window._productInfo.product) || '',
              historyId: window._currentHistoryId || '' };
            bulkItems[d.i] = snapshotState(); pruneSnapshot(d.i, v2.kind);
            setRow(d.i, { verdict: v2.verdict, kind: v2.kind, detailHtml: html2,
              ...badgeForKind(v2.kind), thumb: window._photoThumb || window._pickerCrop || '' });
            window._photoUrl = ''; window._photoUrlBorrowed = false; window._photoThumb = '';
          } else {
            setRow(d.i, { verdict: '✕ Photo not checked — reader still unavailable'
              + (window._lastReaderError ? ' (' + window._lastReaderError + ')' : '')
              + '. Try this one again on its own.', badge: 'Failed', badgeState: 'failed' });
          }
          refreshBulkSummary();
        }
      }
    } finally {
      Element.prototype.scrollIntoView = origScroll;
      bulkRunning = false; bulkStopped = bulkCancel; bulkDone = done;
      if (document.body && document.body.classList) document.body.classList.remove('bulk-running');
      if (input) input.disabled = false;
      if (cancelBtn) cancelBtn.hidden = true;
      // Leave the bulk list as the result; restore capture buttons and
      // clear the single-scan area the batch borrowed.
      ['captureMethods', 'captureHint'].forEach(id => {
        const e = document.getElementById(id); if (e) e.classList.remove('capture-collapsed');
      });
      const wrap = document.getElementById('photoWrap'); if (wrap) wrap.hidden = true;
      const pv = document.getElementById('photoPreview');
      if (pv && pv.removeAttribute) pv.removeAttribute('src'); // drop decoded working preview
      const ocr = document.getElementById('ocrResults'); if (ocr) ocr.innerHTML = '';
      const another = document.getElementById('scanAnother'); if (another) another.hidden = true;
      refreshBulkSummary();
      if (typeof setCaptureStatus === 'function') setCaptureStatus('');
      /* Input is cleared only NOW (see intakeFiles): its File handles
         stayed valid for the whole batch without copying any bytes. */
      if (opts && typeof opts.onDone === 'function') {
        try { opts.onDone(); } catch (e) {}
      }
      window._bulkDeferBackground = false;
      if (window.KosherHistory) {
        try { if (window.KosherHistory.render) window.KosherHistory.render(); } catch (e) {}
        try { if (window.KosherHistory.processTrainingQueue)
          window.KosherHistory.processTrainingQueue(); } catch (e) {}
      } else if (window.__ensureHistory) window.__ensureHistory();
    }
    return { done, total: files.length, results };
  }

  /* Retry inside a bulk row: retryLastPhoto() in app.js retries the
     LAST photo scanned anywhere, not this row's — intercept and rescan
     this row's own working photo under its own history id, then put
     the new result back into the row and recount the summary. */
  async function retryBulkRow(i) {
    const snap = bulkItems[i];
    const file = snap && snap.cropSources && (snap.cropSources.package || snap.cropSources.symbol);
    if (!file || bulkRunning) {
      if (typeof setCaptureStatus === 'function')
        setCaptureStatus('That photo is no longer available to retry — check it again on its own.');
      return;
    }
    bulkRunning = true;
    if (document.body && document.body.classList) document.body.classList.add('bulk-running');
    setRow(i, { verdict: 'Retrying…', badge: 'Retrying…', badgeState: 'scanning' });
    const ocrEl = document.getElementById('ocrResults');
    if (ocrEl) ocrEl.innerHTML = '';
    try {
      const finished = await bulkScanWithWatchdog(file,
        snap.historyId ? { historyId: snap.historyId, recheck: true } : undefined);
      let html = finished
        ? ((document.getElementById('ocrResults') || {}).innerHTML || '')
        : `<article class="card"><h3>Photo not checked</h3><p>This photo took too long and was skipped. Try it again on its own.</p></article>`;
      if (!html.trim())
        html = `<article class="card"><h3>Photo not checked</h3><p>Something went wrong reading this photo — try it again on its own.</p></article>`;
      const { verdict, kind } = bulkVerdictFromHtml(html);
      bulkResults[i] = { ...(bulkResults[i] || {}), kind, verdict,
        historyId: window._currentHistoryId || snap.historyId || '' };
      setRow(i, { verdict, kind, detailHtml: html, ...badgeForKind(kind),
        thumb: window._photoThumb || window._pickerCrop || '' });
      bulkItems[i] = snapshotState(); pruneSnapshot(i, kind);
      window._photoUrl = ''; window._photoUrlBorrowed = false; window._photoThumb = '';
    } catch (e) {
      setRow(i, { verdict: '✕ Photo not checked — try this photo again on its own.', kind: 'failed', ...badgeForKind('failed') });
      bulkResults[i] = { ...(bulkResults[i] || {}), kind: 'failed' };
    } finally {
      bulkRunning = false;
      if (document.body && document.body.classList) document.body.classList.remove('bulk-running');
      ['captureMethods', 'captureHint'].forEach(id => {
        const el = document.getElementById(id); if (el) el.classList.remove('capture-collapsed');
      });
      const wrap = document.getElementById('photoWrap'); if (wrap) wrap.hidden = true;
      const ocr = document.getElementById('ocrResults'); if (ocr) ocr.innerHTML = '';
      const another = document.getElementById('scanAnother'); if (another) another.hidden = true;
      refreshBulkSummary();
    }
  }

  /* Shared multi-photo intake. MEMORY RULE (Dec 19 blank-screen bulk
     crash, 10-15 photos): NEVER copy every original's bytes into the
     JS heap up front. The old intake arrayBuffer()-copied all picked
     photos before scanning any of them -- Blob([arrayBuffer]) is
     heap-backed, not disk-backed -- so 15 camera photos held
     ~60-120 MB of raw bytes (plus the copy transient) before the
     first scan, with no progress UI: the tab blanked/OOM-killed and
     at most 1-2 photos ever reached training.
     - Bulk file input (opts.keepInputAlive): scan the picker's own
       File handles one at a time and clear the input only when the
       batch ends (runBulk opts.onDone). Handles stayed valid while
       the input held them; clearing it first was the Dec 17 stale-
       handle cause. Zero bytes copied; peak = one verdict pipeline
       plus at most 2 bounded 112px thumbnail decodes ahead of it.
       If a handle still goes stale, that row fails gracefully with
       its reason and the batch continues -- never a blank screen.
     - Paste/drop (no input to keep alive; DataTransfer handles are
       only guaranteed during the event): downscale each photo to the
       same working JPEG handlePhoto would make, pool=2 (at most two
       decodes in flight; each original is dropped as its own prep
       finishes), rows + badges visible from the start. Retained total
       is small compressed copies, never raw originals. Prepare failure
       keeps that one original so handlePhoto's own retry/error path
       still decides. Verdicts afterwards are serialized as always. */
  async function intakeFiles(fileList, opts) {
    const input = document.getElementById('bulkInput');
    const clearInput = opts && typeof opts.clearInput === 'function'
      ? opts.clearInput : null;
    if (bulkRunning || bulkPreparing) {
      if (clearInput) clearInput();
      if (typeof setCaptureStatus === 'function')
        setCaptureStatus('A batch is already checking — wait for it to finish, then add more photos.');
      return { done: 0, total: 0, busy: true };
    }
    const allPicked = [...(fileList || [])];
    const picked = allPicked.slice(0, MAX_BULK);
    if (allPicked.length > MAX_BULK && typeof setCaptureStatus === 'function')
      setCaptureStatus('⚠️ You picked ' + allPicked.length + ' photos — only the first '
        + MAX_BULK + ' will be checked.');
    if (!picked.length) {
      if (clearInput) clearInput();
      if (typeof setCaptureStatus === 'function')
        setCaptureStatus('No photos were selected, so nothing was checked.');
      return { done: 0, total: 0 };
    }
    if (opts && opts.keepInputAlive) {
      return runBulk(picked, { trimmedFrom: allPicked.length,
        onDone: clearInput || undefined });
    }
    bulkPreparing = true; if (input) input.disabled = true;
    const panel = document.getElementById('bulkPanel');
    const listEl = document.getElementById('bulkResults');
    const progressEl = document.getElementById('bulkProgress');
    const barEl = document.getElementById('bulkBarFill');
    if (panel) panel.hidden = false;
    /* Rows up front so each photo's badge progresses during prep
       (runBulk re-renders the same rows and restores Ready badges via
       opts.readyBadges; invalid rows fail there and here identically). */
    if (listEl) listEl.innerHTML = picked.map((f, i) => rowHtml(i, f)).join('');
    let prepared = 0;
    const prepProgress = () => {
      if (progressEl) progressEl.textContent =
        `Preparing photos… ${prepared} of ${picked.length} ready (2 at a time)`;
      if (barEl) {
        const pct = Math.round((prepared / picked.length) * 100);
        barEl.style.width = pct + '%';
        if (barEl.setAttribute) barEl.setAttribute('aria-valuenow', String(pct));
      }
    };
    prepProgress();
    let files = [];
    try {
      files = await runPool(picked, PREP_POOL, async (f, i) => {
        const problem = bulkFileProblem(f);
        if (problem) {
          setRow(i, { verdict: '✕ ' + problem, kind: 'failed', ...badgeForKind('failed') });
          prepared++; prepProgress();
          return f; // runBulk's upfront validation fails + counts it
        }
        if (typeof window.prepareBulkWorkingPhoto !== 'function') {
          setRow(i, { badge: 'Ready', badgeState: 'ready' });
          prepared++; prepProgress();
          return f;
        }
        setRow(i, { verdict: 'Preparing…', badge: 'Preparing…', badgeState: 'preparing' });
        let out = f;
        try {
          const blob = await Promise.race([
            window.prepareBulkWorkingPhoto(f),
            new Promise(r => setTimeout(() => r(null), 15000))]);
          if (blob) { try { blob.name = f.name; } catch (e) {} out = blob; }
        } catch (err) { out = f; /* keep original; handlePhoto decides */ }
        picked[i] = null; // drop this original as soon as its prep ends
        setRow(i, { verdict: 'Waiting…', badge: 'Ready', badgeState: 'ready' });
        prepared++; prepProgress();
        return out;
      });
    } finally { bulkPreparing = false; }
    if (clearInput) clearInput();
    if (files.length) return runBulk(files,
      { trimmedFrom: allPicked.length, readyBadges: true });
    if (input) input.disabled = false;
    return { done: 0, total: 0 };
  }

  function wireBulk() {
    const input = document.getElementById('bulkInput');
    if (!input) return;
    // Same Android-safe wiring as single inputs: clear before picking so
    // re-selecting the same photos fires change again.
    input.addEventListener('click', () => {
      input.value = '';
      /* Dec 21: bulk picks register too — a low-memory kill in the
         gallery picker used to lose the whole selection silently. */
      if (window.KosherPendingPick)
        window.KosherPendingPick.begin('bulkInput', 'Choose photos from gallery');
    });
    input.addEventListener('change', e => {
      const files = [...(e.target.files || [])];
      if (window.KosherPendingPick) {
        window.KosherPendingPick.finish('bulkInput', files.length > 0);
        if (files.length) window.KosherPendingPick.hideRecovery();
      }
      if (files.length && typeof window.kickScanData === 'function')
        window.kickScanData(); // agencies overlap bulk prep (Dec 21)
      intakeFiles(files,
        { keepInputAlive: true,
          clearInput: () => { e.target.value = ''; } });
      if (!files.length && window.KosherPendingPick)
        window.KosherPendingPick.showRecovery({ id: 'bulkInput' });
    });
    input.addEventListener('cancel', () => {
      if (window.KosherPendingPick) {
        window.KosherPendingPick.finish('bulkInput', false);
        window.KosherPendingPick.hideRecovery();
      }
      if (typeof setCaptureStatus === 'function')
        setCaptureStatus('No photos were selected, so nothing was checked.');
    });
    const cancelBtn = document.getElementById('bulkCancel');
    if (cancelBtn) cancelBtn.addEventListener('click', () => {
      bulkCancel = true;
      const p = document.getElementById('bulkProgress');
      if (p) p.textContent = 'Stopping after the current photo…';
    });
    const listEl = document.getElementById('bulkResults');
    if (!listEl) return;
    // Tap row head to expand/collapse the full result.
    listEl.addEventListener('click', e => {
      const head = e.target.closest ? e.target.closest('.bulk-head') : null;
      if (head) {
        const detail = head.parentElement.querySelector('.bulk-detail');
        const open = detail.hidden;
        const rowEl = head.closest ? head.closest('.bulk-item') : head.parentElement;
        const ri = rowEl ? Number(rowEl.dataset.bulk) : NaN;
        if (open && Number.isInteger(ri) && bulkDetailHtml[ri] != null)
          detail.innerHTML = bulkDetailHtml[ri]; // lazy: decode on expand
        detail.hidden = !open;
        if (!open) { // collapse: keep latest HTML (picker taps edit it), free decoded images
          if (Number.isInteger(ri) && detail.innerHTML) bulkDetailHtml[ri] = detail.innerHTML;
          detail.innerHTML = '';
        }
        head.setAttribute('aria-expanded', open ? 'true' : 'false');
        const chev = head.querySelector('.bulk-chevron');
        if (chev) chev.textContent = open ? '▾' : '▸';
      }
    });
    // Picker / retry taps inside an expanded row must act on that row's
    // photo, not the last one scanned: restore its state in the capture
    // phase, before the button's inline onclick runs.
    listEl.addEventListener('click', e => {
      const btn = e.target.closest ? e.target.closest('button') : null;
      if (!btn || btn.classList.contains('bulk-head')) return;
      const oc = btn.getAttribute('onclick') || '';
      /* ws5 v177: shareResearchPrompt/Unclear were missing here — Share
      with AI in a bulk row read the globals (product/seals/photo) of
      whichever row scanned last, attaching the WRONG photo. */
      if (!/pickSymbol|pickerNone|pickerUnclear|showPickerAgain|submitPicker|retryLastPhoto|openCropSelector|shareResult|copyResultText|shareRabbiCard|shareResearchPrompt|shareResearchUnclear/.test(oc)) return;
      // Race guard (Dec 16 batch): tapping a picker mid-batch restored the
      // tapped row's product/picker state over the photo currently scanning,
      // contaminating its history/training record. Picker taps wait until
      // the batch finishes.
      if (bulkRunning || bulkPreparing) {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        if (typeof setCaptureStatus === 'function')
          setCaptureStatus('Batch still checking — tap again once it finishes.');
        return;
      }
      /* Restoring this row's state over a single scan still in flight
         would make that scan build/record its verdict from the row's
         product/picker/photo. Wait for the scan to finish. */
      if (window._scanInFlight > 0) {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        if (typeof setCaptureStatus === 'function')
          setCaptureStatus('A check is still finishing — tap again once it completes.');
        return;
      }
      const row = btn.closest('.bulk-item');
      const i = row ? Number(row.dataset.bulk) : NaN;
      if (/retryLastPhoto/.test(oc)) {
        // app.js retryLastPhoto would rescan the last photo scanned
        // anywhere; bulk rows retry their own photo (see retryBulkRow).
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        if (Number.isInteger(i)) retryBulkRow(i);
        return;
      }
      if (Number.isInteger(i) && bulkItems[i]) restoreState(bulkItems[i]);
      // Crop rescan result belongs back in this row (app.js hands it to
      // adoptExternalResult); remember which row opened the cropper.
      if (/openCropSelector/.test(oc) && Number.isInteger(i)) {
        window._bulkCropRow = i; window._bulkCropGen = bulkGeneration;
      }
      // After the tap, refresh the row headline + summary with the new
      // verdict — including back to picker (correction re-show), which
      // must stop counting/displaying as the previous verdict.
      const tapGen = bulkGeneration;
      const tapHistoryId = (bulkResults[i] || {}).historyId || '';
      /* Correction trust (Dec 19): snapshot on the next task, not
         after 400ms — a fast second tap (correction re-show then a
         tile/None) restored the PRE-correction snapshot and lost
         telemetry.changedFrom, mislabeling a changed mind as a
         first tap. Headline/summary refresh stays at 400ms below. */
      setTimeout(() => {
        if (!row || bulkRunning || tapGen !== bulkGeneration) return;
        if (Number.isInteger(i)
            && (!tapHistoryId || window._currentHistoryId === tapHistoryId))
          bulkItems[i] = snapshotState();
      }, 0);
      setTimeout(() => {
        if (!row || bulkRunning || tapGen !== bulkGeneration) return;
        const detail = row.querySelector('.bulk-detail');
        const { verdict, kind } = bulkVerdictFromHtml((detail && detail.innerHTML) || bulkDetailHtml[i] || '');
        setRow(i, { verdict, kind, ...badgeForKind(kind) });
        if (Number.isInteger(i)) {
          bulkResults[i] = { ...(bulkResults[i] || {}), kind, verdict };
          /* Snapshot only if the globals still belong to this row —
             a scan started within the 400ms must not be snapshotted
             as this row's picker/product state. */
          if (!tapHistoryId || window._currentHistoryId === tapHistoryId)
            bulkItems[i] = snapshotState();
        }
        refreshBulkSummary();
      }, 400);
    }, true);
  }

  if (document.getElementById && document.getElementById('bulkInput')) wireBulk();
  window.KosherBulk = { runBulk, intakeFiles, bulkVerdictFromHtml, bulkSummaryText, MAX_BULK, BULK_WATCHDOG_MS, MAX_FILE_BYTES,
    PREP_POOL, PREP_LOOKAHEAD, bulkFileProblem, runPool, badgeForKind,
    cleanupBulkRetention, adoptExternalResult, refreshBulkSummary, retryBulkRow,
    generation: () => bulkGeneration,
    isRunning: () => bulkRunning || bulkPreparing };
})();
