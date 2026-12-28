/* Prints the app's plain-food, produce and E-number lists as JSON: node export_lists.mjs <site folder> */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const site = process.argv[2];
const box = vm.createContext({});
vm.runInContext('var window = globalThis;', box);
for (const f of ['no-hechsher.js', 'produce.js', 'e-numbers.js']) {
  /* Only the list part of each file: the page wiring below it needs a browser. */
  const text = fs.readFileSync(path.join(site, f), 'utf8');
  try { vm.runInContext(text, box, { filename: f }); } catch (e) { if (!/document/.test(e.message)) throw e; }
}
const pick = vm.runInContext(`(() => {
  const n = window.KosherNoHechsher, e = window.KosherENumbers;
  const p = Object.keys(window).filter(k => /produce/i.test(k)).map(k => window[k]).find(x => x && x.items);
  return JSON.stringify({ plain: { sources: n.sources, items: n.items }, enumbers: { sources: e.sources, items: e.items },
    produce: { sources: p.sources, methods: p.methods, catLabel: p.catLabel, israelNote: p.israelNote, items: p.items,
      lookalikes: p.items.map(i => [i.id, (p.lookalikesOf ? p.lookalikesOf(i.id) : []).map(x => x.name)]) } });
})()`, box);
console.log(pick);
