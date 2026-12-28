/* Each seal goes to its own agency.   node tests/test-seal-agency.mjs */
import fs from 'node:fs';
import vm from 'node:vm';
import { processScanOut } from '../site/netlify/functions/verdict.mjs';

let p = 0, f = 0;
const ok = (c, m) => c ? p++ : (f++, console.log('FAIL', m));
const site = new URL('../site/', import.meta.url);
const text = fs.readFileSync(new URL('data/agencies.json', site), 'utf8'), file = JSON.parse(text);

/* The app's own code, with a page that does nothing. */
const nothing = () => new Proxy(function () {}, { set: () => true, apply: nothing, construct: nothing,
  get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : k === 'length' ? 0 : nothing() });
const store = { getItem: () => null, setItem() {}, removeItem() {} };
const page = { console, URL, URLSearchParams, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  fetch: () => new Promise(() => {}), addEventListener() {}, matchMedia: nothing, document: nothing(), navigator: { userAgent: '' }, history: nothing(),
  location: { search: '', hash: '', pathname: '/', href: 'http://localhost/', origin: 'http://localhost' }, localStorage: store, sessionStorage: store };
page.window = page.self = page;
vm.createContext(page);
vm.runInContext(fs.readFileSync(new URL('app.js', site), 'utf8'), page);
page.rows = file;
const { agencies, notOnCrcList } = vm.runInContext('rows = joinDoubles(rows); AGENCIES = rows.agencies; NOT_ON_LIST = rows.notOnCrcList; rows', page);

const nameOf = r => r.name || r.symbol;
const row = (name, alias) => [...agencies, ...notOnCrcList].find(r => nameOf(r) === name && (!alias || r.aliases.includes(alias))) || ok(false, 'no such agency: ' + name) || {};
function ask(seal) {
  const [d] = processScanOut({ symbols: [seal], sealCount: 1, labelText: '' }, { mode: 'read' }).symbols;
  page.seal = d;
  const r = vm.runInContext('classifySymbol(seal)', page);
  return { type: r.type, names: (r.cands || []).map(c => c.name || c.symbol) };
}
const seal = (letters, shape, printedText = '', hebrewText = '', marks = '', starPoints = 0) => ({ letters, shape, printedText, hebrewText, marks, starPoints });
const O = 'circle-single-ring';
function is(s, name) { const r = ask(s); ok(r.type !== 'picker' && r.names[0] === name, `${JSON.stringify(s)} is ${name}, not ${r.type} ${r.names}`); }
function only(s, name) { const r = ask(s); ok(r.names.length === 1 && r.names[0] === name, `${JSON.stringify(s)} is only ${name}, not ${r.names}`); }
function asks(s, ...names) { const r = ask(s); ok(r.type === 'picker' && names.every(n => r.names.includes(n)), `${JSON.stringify(s)} asks between ${names}, not ${r.type} ${r.names}`); }

// the seal's words decide, not its letter
is(seal('K', O, 'CARIBBEAN KOSHER'), 'Caribbean Kosher');
is(seal('', O, '', 'הרבנות ירושלים מהדרין'), 'Rabanut Yerushalayim Mehadrin');
is(seal('', O, '', 'הרבנות ירושלים'), 'Rabbanut Jerusalem');

// the big seals are what they were
is(seal('U', O), 'Orthodox Union');
is(seal('K', O), 'OK Kosher Certification');
is(seal('K', 'star', '', '', '', 5), 'Star-K Kosher Certification');
is(seal('K', 'triangle'), 'Triangle K');

is(seal('K', 'other', '', '', 'stylized Hebrew letter outline'), 'KOF-K Kosher Supervision');
is(seal('K', 'other', '', '', 'inside a Hebrew letter kaf'), 'KOF-K Kosher Supervision');
asks(seal('K', 'other', '', '', 'under a solid Hebrew letter ches with two legs'), 'Ches Kosher');

// a name that fits two agencies is never settled by the app
asks(seal('KDM', 'oval', 'KOSHER DAIRY MIAMI'), 'Miami Kosher (non-cholov Yisroel division)', 'Kosher Miami Dade Vaad');
asks(seal('', O, 'OU KITNIYOT'), 'OU Kitniyot', 'Orthodox Union');
asks(seal('K', 'other', '', '', 'hebrew letter shape'), 'KOF-K Kosher Supervision', 'Ches Kosher');
asks(seal('K', 'other', '', '', 'stylized Hebrew letter shin'), 'KOF-K Kosher Supervision', 'Shin K');
is(seal('', O, 'K-ALEPH'), 'K-Aleph');
is(seal('', O, 'ALEPH KOSHER'), 'Aleph Kosher');
asks(seal('EKB', 'oval', 'KOSHER'), 'Vaad Hakashrus Belz USA');          // whose letters these are is not proven
asks(seal('VH', 'other'), 'Ottawa Vaad Hakashrut');
asks(seal('CK', 'oval'), 'Coordinated Kosher Supervision');

// two entries that are one agency are one answer
only(seal('', O, 'RABBI SOLOVEICHIK'), 'Organization of Orthodox Kashruth Supervision');
only(seal('', O, 'CHABAD OF PUERTO RICO'), 'Caribbean Kosher');
is(seal('', O, 'CHABAD LUBAVITCH OF PUERTO RICO'), 'Caribbean Kosher');
is(seal('', O, 'KOSHER ECUADOR'), 'Aleph Kosher');
only(seal('K', 'triangle', '', 'משולש'), 'Triangle K');
asks(seal('BUOSSA', 'diamond', 'KASHRUT', 'בית דין צדק דק"ק קייפטאון והמדינה'), 'BD (Cape Town)');
is(seal('BD', 'diamond', 'UOS SA KASHRUT', 'בית דין צדק דק"ק קייפטאון והמדינה'), 'BD (Cape Town)');
asks(seal('K', 'map-outline'), 'Texas K', 'Florida-K Kashrus Service', 'Michigan Kosher Supervisors', 'Ohio-K');
only(seal('KLK', 'other'), 'Rabbi Eliezer Gurary (Krakow)');
{
  const asFiled = JSON.parse(text), all = [...asFiled.agencies, ...asFiled.notOnCrcList], shown = [...agencies, ...notOnCrcList];
  for (const r of all.filter(r => r.sameSealAs)) {
    const main = all.filter(m => !m.sameSealAs && (nameOf(m) === r.sameSealAs || m.agency === r.sameSealAs));
    ok(main.length === 1, `${nameOf(r)} belongs to one other entry, ${r.sameSealAs}`);
    ok(r.sameSealProof && r.sameSealProof.reason && /^https?:/.test(r.sameSealProof.url), `${nameOf(r)}: what shows it`);
    ok(shown.filter(x => nameOf(x) === nameOf(r) && x.agency === r.agency).length <= (nameOf(r) === nameOf(main[0] || {}) ? 1 : 0), `${nameOf(r)} is shown once`);
    ok(!main[0] || !main[0].name || r.groupVerdict !== 'not-recommended', `${nameOf(r)}: a warning is not lost under ${r.sameSealAs}`);
  }
}

// two bodies in one city are two agencies, whatever their names share
is(seal('VKR', 'oval'), 'VKR');
is(seal('RKK', O, 'ROCHESTER KEHILLAH KOSHER'), 'Rochester Kehillah Kosher RKK');
is(seal('', O, 'VAAD HAKASHRUS OF ROCHESTER'), 'VKR');
is(seal('', O, 'VAAD HAKASHRUS OF LANCASTER'), 'Vaad of Lancaster');
is(seal('K', O, 'KOSHER ORTHODOX SUPERVISION'), 'Rabbi Yitzchok M. Leizerowski');
is(seal('LK', O, 'LAKEWOOD KASHRUS ORGANIZATION'), 'Lakewood Kashrus Organization (LKO)');
is(seal('K', O, 'CHARLESTON KOSHER CHABAD'), 'Chabad of Charleston (Rabbi Yossi Refson)');
is(seal('KCC', O, 'KOSHER COMMISSION OF CHARLESTON SOUTH CAROLINA', 'ועד הכשרות דטשארלסטאן'), 'Vaad Hakashrus of Charleston');
is(seal('MK', 'globe', 'MERCO KOSHER'), 'Merco Kosher MK');
is(seal('MK', O, 'MONTERREY KOSHER'), 'MK');
is(seal('AUO', 'map-outline', 'KOSHER'), 'Kosher de Uruguay al Mundo (AUO)');
is(seal('K', O, 'URUGUAY KOSHER'), 'Uruguay Kosher');

// the same letters, or nearly the same name, in another place are another agency's
is(seal('', 'circle-double-wall', '', 'בהשגחת הרבנות ובית הדין לקהילת מחזיקי הדת בריסל כשר'), 'Machzikei Hadas Brussels');
is(seal('KKY', 'oval', 'KOSHER'), 'Kentucky Kosher International');
only(seal('LVH', 'oval', 'KOSHER'), 'Louisville Vaad Hakashrut');
asks(seal('K', 'shield'), 'Metropolitan Kashruth Council of Michigan');
asks(seal('OKS', 'other'), 'Orthodox Kashruth Supervision Services (OKS)');
asks(seal('NSK', 'square'), 'Nova Scotia Kosher (NSK)', 'New Square Beth Din of Kashrus');
asks(seal('', 'oval', '', 'משמרת הכשרות דק"ק לונדון הרב עקיבא אשר פדווא'), 'MKL — Mishmeres HaKashrus');
is(seal('', O, '', 'הלל וויינבערגער מאונט קיסקא'), 'Rabbi H. Weinberger');
is(seal('', O, '', 'איגוד הכשרות לאס אנדזשעלעס השגחת קהילה כשר'), 'Kehilla Kosher Heart K Igud Hakashrus of Los Angeles');
asks(seal('K', O, '', '', 'palm tree'), 'Caribbean Kosher', 'KoLA');
is(seal('K', O, 'CARIBBEAN KOSHER', '', 'palm tree'), 'Caribbean Kosher');
asks(seal('K', 'other', '', '', 'palm tree'), 'Irvine Vaad Hakashrus', 'Palm-K');
asks(seal('K', 'square', '', 'א'), 'KN', 'K-Aleph');
asks(seal('SK', O), 'Sepharadic Rabbinical Council of America', "L'mehadrin Kashrut A La Sepharad Laboratory");
asks(seal('1K', 'square'), 'EK', 'Maayan Chai');
asks(seal('1K', 'other'), 'Rabbi Benjamin Weinbach - Plaza Torah Center', '1K');
asks(seal('', O, 'MONSEY KOSHER'), 'Badatz of Kehilat Eitz Chaim of Monsey', 'Badatz Harav Sholom Rokeach');

// one agency that fits, but is not certain, is shown as a question, never as "No match"
function screen(s) {
  [page.seal] = processScanOut({ symbols: [s], sealCount: 1, labelText: '' }, { mode: 'read' }).symbols;
  return vm.runInContext('window._detectedSymbols = [seal]; window._labelText = ""; window._productInfo = {}; buildScanResult([], [])', page);
}
for (const [s, name] of [[seal('MSP', 'other'), 'MSP Kosher'], [seal('KVH', 'other'), 'Vaad Harabonim of New England']]) {
  const r = screen(s); ok(r.unsure && r.cands.some(c => (c.name || c.symbol) === name) && !/No match/.test(r.html), `${s.letters} is asked about, not left unanswered`);
}
ok(/Is this your symbol\?/.test(screen(seal('MSP', 'other')).html), 'a single agency is a yes-or-no question');

// a city, or being the vaad, rabbinate or Chabad of one, names no agency: nothing here may come back as one
const green = new Set(agencies.map(nameOf));
for (const [k, w] of [['K', 'LA JOLLA KOSHER'], ['', 'GEORGIA KOSHER'], ['', 'RABBINICAL COUNCIL OF WISCONSIN'], ['K', 'VAAD HARABONIM OF PHILADELPHIA']]) {
  const got = ask(seal(k, O, w)); ok(got.type === 'unknown' || got.type === 'picker', `${w} is not ${got.names}`);
}
const places = ['Memphis', 'Boise', 'Tulsa', 'Reno', 'Albany', 'Trenton', 'Nashua', 'Spokane', 'Geneva', 'Leipzig'];
for (const c of places) for (const w of ['VAAD HAIR OF *', 'VAAD HARABONIM OF *', 'VAAD HAKASHRUS OF *', 'BETH DIN OF *', 'CHABAD OF *', '* KOSHER', '*'])
  for (const k of ['', 'K']) {
    const wording = w.replace('*', c.toUpperCase()), got = ask(seal(k, O, wording));
    const own = got.names.length === 1 && [...agencies, ...notOnCrcList].some(r => nameOf(r) === got.names[0] && JSON.stringify(r).toLowerCase().includes(c.toLowerCase()));
    ok(got.type === 'unknown' || got.type === 'picker' || own, `${k || 'no letter'}, ${wording} is not ${got.names}`);
  }
for (const [k, w] of [['', 'CHABAD OF MONSEY'], ['', 'BETH DIN OF FAR ROCKAWAY'], ['', 'VAAD HARABONIM OF MONSEY'], ['K', 'BROOKLYN'], ['K', 'JERUSALEM'], ['', 'RABBINATE OF ANTWERP'],
  ['', 'MIAMI BEACH KOSHER'], ['K', 'MIAMI BEACH KOSHER'], ['', 'LONG BEACH KOSHER'], ['K', 'LONG BEACH KOSHER'], ['', 'CHARLESTON KOSHER'], ['K', 'CHARLESTON KOSHER'], ['', 'CENTRAL FLORIDA'], ['K', 'CENTRAL FLORIDA KOSHER'], ['', 'CHABAD OF BRITISH COLUMBIA'], ['', 'KIRYAS JOEL KEHILLAH KOSHER']]) {
  const got = ask(seal(k, O, w)); ok(!(got.names.length === 1 && green.has(got.names[0]) && got.type === 'agency'), `${w} is not ${got.names}`);
}

// no agency's real seal is given to another one
for (const r of [...agencies, ...notOnCrcList]) for (const s of r.printedSeals || []) {
  const got = ask(seal(s.letters || '', s.shape, s.printed, s.hebrew, (s.marks || []).join(', '), s.starPoints || 0));
  /* Two are told apart by more than these words: a K with no outline is Plain K, and Ches Kosher's letter is a ches. */
  const known = s.letters === 'K' && s.shape === 'other' && (got.names[0] === 'Plain K' || nameOf(r) === 'Ches Kosher');
  ok(got.type === 'unknown' || got.names.includes(nameOf(r)) || known || s.unproven && got.type === 'picker',
    `${nameOf(r)}: ${JSON.stringify(s)} went to ${got.names}`);
}

/* Lists that show only letters: who the letters belong to.
   COR's symbol card: AK in a circle is Ajdut (Atlanta's seal is a peach with AKC); a big C with a small K is Kehilla
   (Calgary's is a cowboy hat); the tall narrow Diamond K is Massachusetts (the ORB's is wide).
   Chief Rabbinate import list, 2017: EK is the Rabbinical Centre of Europe (ekosher.eu), not Edmonton; MK is under
   Canada (mk.ca), which is Montreal, not Monterrey. */
const cor = r => (r.sourceApprovals || []).some(a => a.source === 'COR'), rabbinate = r => r.chiefRabbinateImport === true;
for (const [list, on, off] of [
  [cor, [['Ajdut Israel Kosher Asociacion Religiosa Educative'], ['Kehilla Kosher Heart K Igud Hakashrus of Los Angeles'], ['Diamond K']],
    [['Vaad Hakashrus of Atlanta'], ['CK'], ['Diamond-K Industrial Division of the ORB']]],
  [rabbinate, [['EK', 'European Kashruth'], ['Vaad Hair of Montreal']], [['EK', 'Edmonton Kollel'], ['MK']]]]) {
  on.forEach(n => ok(list(row(...n)), n + ' is on the list'));
  off.forEach(n => ok(!list(row(...n)), n + ' is not on the list'));
}
console.log(`test-seal-agency: ${p} pass ${f} fail`);
process.exit(f ? 1 : 0);
