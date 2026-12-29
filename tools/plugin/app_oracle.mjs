/* Runs the v249 web app headless and asks its own classifier about seal readings.
   The app is the reference the plugin is built from and compared with.

     node app_oracle.mjs ask <readings.jsonl> <answers.jsonl> [--jobs N]
     node app_oracle.mjs export <out.json>       every agency's status and the words on its card, the
                                           answer sentences, and the words that name nobody

   A reading uses the app's transcription fields (letters, shape, marks, printedText,
   hebrewText, adjacent, modifierText, modifier, starPoints, bbox), plus optional
   "labelText", "product" and "productType". An answer is
   {type: agency|not|picker|unknown, cands: [{ref: "a12"|"n345", green: bool}]},
   where ref is the row in site/data/agencies.json (a = agencies, n = notOnCrcList).
   The app is served with list-additions.json applied; site/ itself is never changed. */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, '../../site');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };

/* The plugin compares pictures to settle a seal, so the app answers here without settling one by its wording.
   Each entry keeps the place it has in the file, since joining an agency's entries moves the rest. */
const FOR_THE_PLUGIN = `
settleSealOwner = (d, r) => r;
{ const join = joinDoubles; joinDoubles = d => {
  window.__ref = new Map([...d.agencies.map((a, i) => [a, 'a' + i]), ...d.notOnCrcList.map((n, i) => [n, 'n' + i])]);
  return join(d); }; }
`;

function serve() {
  const agencies = execFileSync('python3', ['-B', path.join(here, 'appdata.py')], { maxBuffer: 1 << 27 });
  const server = http.createServer((q, s) => {
    let p = path.join(site, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (p === path.join(site, 'data/agencies.json')) { s.writeHead(200, { 'Content-Type': 'application/json' }).end(agencies); return; }
    if (!p.startsWith(site)) { s.writeHead(403).end(); return; }
    if (p === site || p.endsWith(path.sep)) p = path.join(p, 'index.html');
    if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { s.writeHead(404).end(); return; }
    s.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    if (p === path.join(site, 'app.js')) { s.end(fs.readFileSync(p, 'utf8') + FOR_THE_PLUGIN); return; }
    fs.createReadStream(p).pipe(s);
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server)));
}

async function openApp(browser, port) {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/${process.env.ORACLE_NOCACHE ? "?nocache" : ""}`);
  await page.evaluate(async () => {
    await ensureData();
    if (typeof ensureVerdictModules === 'function') await ensureVerdictModules();
    if (!AGENCIES.length || !NOT_ON_LIST.length) throw new Error('the app did not load its data');
    const V = await import('/netlify/functions/verdict.mjs');
    const ref = e => window.__ref.get(e);
    const greenEntry = n => !!(generallyRecommended(n) || kosharotApplies(n) || sourceApprovedGeneral(n));
    window.__ask = r => {
      const out = V.processScanOut({ symbols: [r], sealCount: 1, labelText: r.labelText || '' }, { mode: 'read' });
      const d = out.symbols[0];
      if (!d) return { type: 'unknown', cands: [] };
      window._detectedSymbols = [d];
      window._labelText = r.labelText || '';
      window._productInfo = { product: r.product || '', productType: r.productType || '' };
      const c = classifySymbol(d);
      return { type: c.type, name: d.name, cands: (c.cands || []).map(x => {
        if (x.kind === 'agency') {
          const a = AGENCIES.find(y => y.name === x.name);
          return { ref: ref(a), green: x.verdictOverride !== 'check' };
        }
        const e = x.entry || NOT_ON_LIST.find(y => y.symbol === x.symbol);
        return { ref: ref(e) || 'x:' + x.symbol, green: x.verdictOverride !== 'check' && greenEntry(e) };
      }) };
    };
    /* The app cleans the same few thousand strings again for every reading. These are pure
       functions of one string, so remembering their results changes nothing but the time. */
    const remember = f => { const seen = new Map(); return t => {
      const k = String(t || ''); let v = seen.get(k);
      if (v === undefined) { v = f(k); if (seen.size < 200000) seen.set(k, v); }
      return v; }; };
    if (!/[?&]nocache/.test(location.search)) {
      window.sealNorm = remember(sealNorm); window.sealFold = remember(sealFold);
      const tokens = remember(sealTokens); window.sealTokens = t => tokens(t).slice();
    }
    /* Word for word what the app shows people. The stored notes behind it are never exported. */
    window.__cards = () => {
      window._detectedSymbols = []; window._labelText = ''; window._productInfo = {};
      const parse = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content; };
      const text = el => el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
      const out = {};
      AGENCIES.forEach(a => {
        const c = parse(agencyCardHtml(a, { ask: false }));
        out[ref(a)] = { notes: [...c.querySelectorAll('article > p')].map(text)
          .filter(t => t && !/product notes mention|notes could not be loaded|seal variants — any one/i.test(t)) };
      });
      NOT_ON_LIST.forEach(n => {
        const c = parse(notOnCrcCard(n, { ask: false }));
        const badges = [...c.querySelectorAll('h3 .badge')].map(text);
        const after = l => { const p = [...c.querySelectorAll('p.meta')].find(x => text(x).startsWith(l)); return p ? text(p).slice(l.length).trim() : ''; };
        out[ref(n)] = { badge: badges[badges.length - 1] || '', alert: text(c.querySelector('p.caveat')),
          symbol: after('Symbol:'), agency: after('Agency behind it:'),
          note: text([...c.querySelectorAll('article > p')].find(p => !p.className)) };
      });
      return out;
    };
    /* The app keeps its plain-language answers in one function; read the keys out of it. */
    window.__answers = () => {
    /* The app's own answer when this one seal is found: headline, plain sentence, reason, source line. */
    const box = document.createElement('div');
    const say = (dec, label) => {
      Object.assign(window, { _detectedSymbols: [{ name: 'x' }], _productInfo: {}, _labelText: label, _unsure: false,
        _passoverMode: false, _readerIncomplete: false, _sealCloseupZero: false, _sealCountMismatch: null });
      box.innerHTML = verdictCard([], [], { unsure: false, agencies: [], nots: [], pickers: [], unknowns: [], cands: [], classified: [], ...dec });
      const plain = box.querySelector('.plain-verdict');
      return { head: box.querySelector('h3').textContent, plain: plain.textContent, why: plain.dataset.shareWhy,
        source: (box.querySelector('.result-source') || {}).textContent || '', close: box.querySelector('.ask-rav-line').textContent };
    };
    const picked = (c, e) => { const o = pickerOutcome(c, e); return { head: o.head, plain: o.plain, why: o.why, source: o.stamp }; };
    const out = {};
    AGENCIES.forEach(a => { const c = { kind: 'agency', name: a.name }; out[ref(a)] = { found: say({ agencies: [c] }, ''), picked: picked(c, a) }; });
    NOT_ON_LIST.forEach(n => { const c = { kind: 'not', symbol: n.symbol, agency: n.agency, entry: n };
      out[ref(n)] = { found: say({ nots: [c] }, ''), picked: picked(c, n) };
      /* A Kosharot listing answers differently when the package is, or is not, within its scope. */
      if (kosharotTier(n) && !generallyRecommended(n) && !sourceApprovedGeneral(n)) {
        out[ref(n)].within = say({ nots: [c] }, 'mehadrin');
        out[ref(n)].beyond = say({ nots: [c] }, 'lettuce, date spread'); } });
    return out;
  };
  window.__sentences = () => Object.fromEntries([...plainVerdictText.toString().matchAll(/^\s*'([a-z-]+)':/gm)]
      .map(m => [m[1], plainVerdictText(m[1])]));
    /* The app's lists: what each is called and says about itself, and who is on it, by the app's own rules. */
    window.__lists = () => {
      const words = {}, on = {};
      for (const chip of document.querySelectorAll('[data-gallery]')) {
        galleryKind = chip.dataset.gallery; galleryQuery = ''; renderGallery();
        words[galleryKind] = { name: chip.textContent.trim(), what: (window._galleryMeta || {}).describe || '' };
      }
      for (const [k, e] of [['chief2026', { chiefRabbinateImport2026: true }], ['chief2017', { chiefRabbinateImport: true }]])
        words[k] = { name: CHIEF_LABEL, what: sourceApprovalNote(e).replace(/^[^(]*\(|\)$/g, '') };
      const note = (e, green) => { const lists = Object.fromEntries(sourceApprovalsOf(e).map(x => [x.source, '']));
        for (const x of sourceApprovalsOf(e)) if (!words[x.source]) words[x.source] = { name: x.label, what: x.scope, date: x.date, link: x.url };
        if (e.chiefRabbinateImport2026 === true) lists.chief2026 = '';
        if (e.chiefRabbinateImport === true) lists.chief2017 = '';
        if (e.akoMember === true) lists.ako = '';
        if (green) lists.kosharot = kosharotScopeLabel(e);
        return lists; };
      AGENCIES.forEach(a => { on[ref(a)] = { crc: '', ...note(a, a.kosharotRecommended === true) }; });
      NOT_ON_LIST.forEach(n => { on[ref(n)] = { ...note(n, kosharotTier(n)), ...(generallyRecommended(n) ? { group: '' } : {}) }; });
      return { words, on };
    };
    window.__statuses = () => {
      window._detectedSymbols = []; window._labelText = ''; window._productInfo = {};
      const out = {};
      AGENCIES.forEach(a => { out[ref(a)] = 'recommended'; });
      NOT_ON_LIST.forEach(n => {
        out[ref(n)] = greenEntry(n) ? 'recommended'
          : n.groupVerdict === 'recommended' ? 'one-product'
          : n.groupVerdict === 'unknown' && kosharotTier(n) ? 'limited'
          : n.groupVerdict;
      });
      return out;
    };
  });
  return page;
}

async function main() {
  const [cmd, a, b] = process.argv.slice(2);
  const jobsAt = process.argv.indexOf('--jobs');
  const jobs = jobsAt > 0 ? Number(process.argv[jobsAt + 1]) : 4;
  const { chromium } = require('playwright');
  const server = await serve();
  const browser = await chromium.launch();
  try {
    if (cmd === 'export') {
      const page = await openApp(browser, server.address().port);
      /* Leaving a source out: the app itself then works out each status and card without it. */
      await page.evaluate(out => {
        if (out.includes('kosharot')) for (const e of [...AGENCIES, ...NOT_ON_LIST])
          for (const k of Object.keys(e)) if (k.startsWith('kosharot')) delete e[k];
        if (out.includes('community')) for (const n of NOT_ON_LIST)
          if (/^Group/.test(n.groupNote || '')) { n.groupVerdict = 'unknown'; n.goodLabel = ''; n.groupNote = ''; }
      }, (process.env.ORACLE_WITHOUT || '').split(','));
      fs.writeFileSync(a, JSON.stringify(await page.evaluate(() => ({
        rows: Object.fromEntries([...new Set(JOINED.values())].map(e => [window.__ref.get(e), e])), cards: window.__cards(), lists: window.__lists(), statuses: window.__statuses(), sentences: window.__sentences(), answers: window.__answers(),
        generic: [...SEAL_GENERIC], genericHebrew: [...SEAL_GENERIC_HE] }))));
    } else if (cmd === 'ask') {
      const readings = fs.readFileSync(a, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
      const answers = new Array(readings.length);
      let next = 0;
      await Promise.all(Array.from({ length: jobs }, async () => {
        /* One browser context per worker keeps each on its own renderer process. */
        const page = await openApp(await browser.newContext(), server.address().port);
        while (next < readings.length) {
          const at = next; next += 200;
          const part = await page.evaluate(rs => rs.map(r => {
            try { return window.__ask(r); } catch (e) { return { type: 'error', error: e.message, cands: [] }; }
          }), readings.slice(at, at + 200));
          part.forEach((x, i) => { answers[at + i] = x; });
        }
      }));
      fs.writeFileSync(b, answers.map(x => JSON.stringify(x)).join('\n') + '\n');
    } else throw new Error('usage: app_oracle.mjs ask <readings> <answers> | export <out>');
  } finally { await browser.close(); server.close(); }
}
await main();
