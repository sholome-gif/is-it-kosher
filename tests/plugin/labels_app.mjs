/* Reads label wordings with the real app, headless: node labels_app.mjs <wordings.jsonl> <answers.jsonl> */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const site = fileURLToPath(new URL('../../site/', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

const server = http.createServer((q, s) => {
  let p = path.join(site, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (p.endsWith(path.sep)) p = path.join(p, 'index.html');
  if (!p.startsWith(site) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { s.writeHead(404).end(); return; }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' });
  const rows = fs.readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const answers = await page.evaluate(async rows => {
    await ensureData();
    const text = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content.textContent; };
    return rows.map(r => {
      const seal = { name: 'Orthodox Union', letters: 'U', shape: 'circle', adjacentText: r.beside,
        _agreement: 'second' in r ? 'single' : 'agree' };
      Object.assign(window, { _labelText: r.label, _ingredients: '', _detectedSymbols: [seal],
        _productInfo: { product: 'Cookies', productType: 'cookies' }, _passoverMode: true });
      const line = text(passoverLineHtml());
      const passover = /label says NOT/.test(line) ? 'no' : /wording read on the label/.test(line) ? 'yes'
        : /not confirmed/.test(line) ? 'unknown' : 'no line: ' + line;
      window._passoverMode = false;
      const pareve_conflict = secondaryCategory127(null).contradictions.includes('pareve-claim-with-dairy-or-meat')
        || text(consistencyCard()).includes('“Pareve” printed alongside a dairy allergen line');
      return { passover, pareve_conflict };
    });
  }, rows);
  fs.writeFileSync(process.argv[3], answers.map(a => JSON.stringify(a)).join('\n') + '\n');
} finally { if (browser) await browser.close(); server.close(); server.closeAllConnections(); }
