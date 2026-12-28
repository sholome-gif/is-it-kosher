/* Answers food-list questions with the app's own files: node foods_app.mjs <questions.jsonl> <answers.jsonl> */
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const site = fileURLToPath(new URL('../../site/', import.meta.url));
const box = vm.createContext({});
vm.runInContext('var window = globalThis;', box);
for (const f of ['no-hechsher.js', 'produce.js', 'e-numbers.js'])
  try { vm.runInContext(fs.readFileSync(site + f, 'utf8'), box); } catch (e) { if (!/document/.test(e.message)) throw e; }
/* kofkPasFact as it stands in app.js, with the seal check answered yes. */
const app = fs.readFileSync(site + 'app.js', 'utf8');
const from = app.indexOf('const normCompanyText'), to = app.indexOf('const DAIRY_PRODUCT_RE');
box.KOFK_PAS = JSON.parse(fs.readFileSync(site + 'data/kofk-pas-yisroel.json', 'utf8'));
box.classifySymbol = () => ({ type: 'agency', cands: [{ name: 'KOF-K' }] });
vm.runInContext(app.slice(from, to), box);
const ask = vm.runInContext(`(q => {
  const t = q.text;
  if (q.kind === 'plain') return window.KosherNoHechsher.search(t).map(i => i.name);
  if (q.kind === 'produce') return window.KosherProduce.search(t).map(i => i.id);
  if (q.kind === 'enumber') return [window.KosherENumbers.search(t).map(i => i.code), window.KosherENumbers.missingCodes(t)];
  window._manufacturer = q.maker || ''; window._labelText = '';
  return kofkPasFact([{}], { product: t });
})`, box);
fs.writeFileSync(process.argv[3], fs.readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean)
  .map(l => JSON.stringify(ask(JSON.parse(l)))).join('\n') + '\n');
