/* Answers drink questions with the app's own alcohol.js: node drinks_app.mjs <questions.jsonl> <answers.jsonl> */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const site = fileURLToPath(new URL('../../site/', import.meta.url));
const m = { exports: {} };
new Function('module', 'exports', 'require', fs.readFileSync(site + 'alcohol.js', 'utf8'))(m, m.exports, createRequire(import.meta.url));
const api = Object.keys(m.exports).length ? m.exports : globalThis.KosherAlcoholSlurpee;
const list = f => api.expandCompact(JSON.parse(fs.readFileSync(`${site}data/${f}.json`, 'utf8')));
const lists = { alcohol: ['alcohol', 'alcohol-stark'].flatMap(list), slurpee: ['slurpee', 'slurpee-stark', 'slurpee-cor'].flatMap(list) };
const brief = v => [v.entry ? `${v.entry.sourceOrg}|${v.entry.brand}|${v.entry.version}` : '', v.kind, v.headline, v.detail, !!v.dairy];
const out = fs.readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map(l => {
  const { kind, ...q } = JSON.parse(l);
  const r = api.matchList(lists[kind], q);
  return JSON.stringify([r.kind, r.headline, r.detail, !!r.dairy, (r.matches || []).map(brief)]);
});
fs.writeFileSync(process.argv[3], out.join('\n') + '\n');
