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

const green = new Set(agencies.map(nameOf));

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

// a name or letters that found an entry still find it once the entry is joined to another
{
  const all = [...file.agencies, ...file.notOnCrcList];
  for (const r of all.filter(r => r.sameSealAs)) {
    const main = nameOf(all.find(m => !m.sameSealAs && [nameOf(m), m.agency].includes(r.sameSealAs)));
    const [code] = /^[A-Z][A-Z0-9]{1,4}(?=[\s(]|$)/.exec(nameOf(r)) || [];
    if (code && code !== 'CHES') { const got = ask(seal(code, 'oval')); ok(got.names.includes(main), `${code}, of ${nameOf(r)}, leads to ${main}, not ${got.names}`); }
    const he = /[\u0590-\u05ff]/.test(nameOf(r)), got = ask(seal('', O, he ? '' : nameOf(r), he ? nameOf(r) : ''));
    ok(got.type === 'unknown' ? !/[\u0400-\u04ff]/.test(nameOf(r)) : got.names.includes(main), `${nameOf(r)} leads to ${main}, not ${got.names}`);
  }
}

// not one agency, or not proven to be: each has its own entry, and no ruling is passed on
for (const [name, other] of [['Yeshiva Kashrut (Sydney)', 'Kosher Authority of Australia and NZ'], ['Sydney Beth Din (kashrut)', 'Kosher Authority of Australia and NZ'],
  ['Mizrachi Kashrut', 'Kosher Australia Pty Inc - Melbourne Kosher'], ['Badatz Rabbinical Centre of Europe – EK', 'EK'], ['Congregation Kesser Israel (Portland)', 'Oregon Kosher'],
  ['KR (kR Kosher)', 'KR'], ['KJ', 'KJ'], ['Chabad Thessaloniki', 'BK Kosher (Balkan Kosher)'], ['Rabbi Avraham Binyamin (Bombay)', 'Kosher Inspection Service'],
  ['Rabbinat Hamburg', 'SHK'], ['SKA (Sephardi Kashrut Authority)', 'SKA'], ['Rabbi Mordechai Kaplinsky', 'Rabbi Benjamin Kaplinsky'], ["Vaad Ha'ir of Winnepeg", 'WK'],
  ['Vaad Hoeir of Columbus', 'Buckeye Kosher'], ['Rabbi Asher Hachuel', 'SBD (Sephardic Bet Din)'], ['Vaad Harabonim Lemeshmeret Hakashruth', 'CupK (Cup-K)'],
  ['Chabad Marbella', 'Rabbi Mendy Attal (Chabad Marbella)'], ['Департамент Кашрута г. Одесса', 'Chabad of Odesa']]) {
  const own = notOnCrcList.filter(r => nameOf(r) === name);
  ok(own.some(r => r.groupVerdict === 'unknown') && own.length === (name === other ? 2 : 1), `${name} has its own entry, with no ruling`);
  ok([...agencies, ...notOnCrcList].some(r => nameOf(r) === other && !own.every(o => o === r)), `${other} has its own entry`);
  if (name !== other) { const got = ask(seal('', O, name.replace(/\s*\(.*\)$/, ''))); ok(!green.has(got.names[0]) || got.type === 'picker', `${name} is not ${got.names}`); }
}
// linked to another agency: the card and the answer say how, with that agency's own ruling, and nothing is lent
const shown = html => html.replace(/<[^>]+>/g, '').replace(/&#39;|&#039;/g, "'").replace(/\s+/g, ' ');
const LINKED = { 'Rabbinat Hamburg': ['SHK', 'There are conflicting rulings on SHK.'], 'Chabad Thessaloniki': ['BK Kosher (Balkan Kosher)', 'is not recommended.'],
  'Rabbi Avraham Binyamin (Bombay)': ['Kosher Inspection Service', 'is not recommended.'], 'Sefer Torah-Kasher': ['Vaad Harabanim of Flatbush', 'is recommended (on the cRc acceptable list).'],
  'Congregation Kesser Israel (Portland)': ['Oregon Kosher', 'is recommended (on the cRc acceptable list).'],
  'Chabad Kraków': ['Rabbi Eliezer Gurary (Krakow)', 'is recommended (approved/recognized for import by the Chief Rabbinate of Israel'],
  'Rabbi Moshe Dahan': ['Kosher Madrid'], 'Vaad Hoeir of Columbus': ['Buckeye Kosher'],
  "Vaad Ha'ir of Winnepeg": ['Western Kosher (WK)'], 'Chabad Marbella': ['Rabbi Mendy Attal (Chabad Marbella)'], 'Департамент Кашрута г. Одесса': ['Chabad of Odesa'],
  'Rabbi Mordechai Kaplinsky': ['Rabbi Benjamin Kaplinsky'], 'Vaad Harabonim Lemeshmeret Hakashruth': ['CupK (Cup-K)'], 'Rabbi Asher Hachuel': ['SBD (Sephardic Bet Din)'],
  'Kosher Supervision Associates of America': ['Kosher Supervision of America', 'is recommended (on the cRc acceptable list).'],
  'EMIH Kehal Adas Shomrei Torah': ['Beth Din Tzedek of Budapest'], 'Tri-County Vaad Hakashruth': ['Cherry-K / Cherry K'] };
ok([...agencies, ...notOnCrcList].filter(r => r.connectedTo).map(nameOf).sort().join() === Object.keys(LINKED).sort().join(), 'the linked entries are these seventeen');
for (const [name, [other, ruling]] of Object.entries(LINKED)) {
  const own = notOnCrcList.find(r => nameOf(r) === name), to = own.connectedTo;
  const fits = [...agencies, ...notOnCrcList].filter(r => !r.sameSealAs && [nameOf(r), r.agency].includes(to.entry || to.name));
  ok(fits.length === 1 && !fits[0].connectedTo && /^https?:/.test(to.source), `${name} leads to one entry, with a page`);
  page.linked = own;
  const card = shown(vm.runInContext('notOnCrcCard(NOT_ON_LIST.find(n => n.symbol === linked.symbol && n.connectedTo), {})', page));
  ok(card.includes(`onnected with ${other}. ${to.how} `) && card.includes(ruling ? ruling : `${other} has no ruling on record either.`), `${name} names ${other} and its ruling`);
  ok(card.includes('That is not a ruling on this symbol.') === !!ruling && /No ruling yet/.test(card), `${name} itself has no ruling`);
}
ok(!vm.runInContext('NOT_ON_LIST.some(n => !n.connectedTo && /connected-to/.test(notOnCrcCard(n, {})))', page), 'no other card names a linked agency');

asks(seal('KJ', 'oval', 'RABBI BINYOMIN Y. EDERY KOSHER JAPAN', 'כשר'), 'KJ');
asks(seal('KR', O), 'KR', 'KR (kR Kosher)', 'Chief Rabbinate of Russia');
asks(seal('SKA', 'oval'), 'SKA', 'SKA (Sephardi Kashrut Authority)');
is(seal('HK', 'circle-double-wall', 'UNDER THE SUPERVISION OF THE RABBINATE HAMBURG', 'בהשגחת הרב דב לוי ברזילי - ראב"ד דק"ק המבורג כשר', 'star'), 'Rabbinat Hamburg');

// "Ches-K" is a name of two agencies; the seal with the rabbi's name is of one
for (const w of ['CHES-K', 'CHES K']) asks(seal('', O, w), 'Ches Kosher', 'Chelkas Hakashrus of Zichron Yaakov');
is(seal('', O, 'CHES KOSHER'), 'Ches Kosher');
is(seal('', O, 'CHELKAS HAKASHRUS OF ZICHRON YAAKOV'), 'Chelkas Hakashrus of Zichron Yaakov');

// one agency that fits, but is not certain, is shown as a question, never as "No match"
{
  const html = shown(screen(seal('HK', 'circle-double-wall', 'UNDER THE SUPERVISION OF THE RABBINATE HAMBURG', 'בהשגחת הרב דב לוי ברזילי - ראב"ד דק"ק המבורג כשר', 'star')).html);
  ok(/⚠️ Check needed — Rabbinat Hamburg/.test(html) && html.includes('There are conflicting rulings on SHK. That is not a ruling on this symbol.'), 'the answer for the Hamburg seal names SHK');
}
function screen(s) {
  [page.seal] = processScanOut({ symbols: [s], sealCount: 1, labelText: '' }, { mode: 'read' }).symbols;
  return vm.runInContext('window._detectedSymbols = [seal]; window._labelText = ""; window._productInfo = {}; buildScanResult([], [])', page);
}
for (const [s, name] of [[seal('MSP', 'other'), 'MSP Kosher'], [seal('KVH', 'other'), 'Vaad Harabonim of New England']]) {
  const r = screen(s); ok(r.unsure && r.cands.some(c => (c.name || c.symbol) === name) && !/No match/.test(r.html), `${s.letters} is asked about, not left unanswered`);
}
ok(/Is this your symbol\?/.test(screen(seal('MSP', 'other')).html), 'a single agency is a yes-or-no question');

// a city, or being the vaad, rabbinate or Chabad of one, names no agency: nothing here may come back as one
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

/* A warning, a limit and an approval stay with an agency when its two entries are joined; two rulings that disagree are both told. */
const joinedRow = (a, b) => { page.pair = { agencies: [], notOnCrcList: [{ symbol: 'ONE', agency: 'One, Rome', groupVerdict: 'unknown', ...a },
  { symbol: 'TWO', agency: 'Two, Rome', groupVerdict: 'unknown', sameSealAs: 'ONE', sameSealProof: {}, ...b }] };
  return vm.runInContext('(o => { JOINED.delete("TWO"); return o; })(joinDoubles(pair))', page).notOnCrcList; };
const list = [{ source: 'KA Australia', label: 'Approved by KA Australia' }];
for (const [what, a, b, holds] of [
  ['a recall', {}, { agency: 'Two, Rome — on wine; a 2024 recall notice' }, r => /; on wine; a 2024 recall notice$/.test(r.agency)],
  ['a limited approval', {}, { agency: 'Two, Rome — a rabbi; approved only for Austria; opened 1999', sourceApprovals: list }, r => r.sourceApprovals.length === 1 && r.agency === 'One, Rome; approved only for Austria'],
  ['a limit without an approval', {}, { agency: 'Two, Rome — approved only for Austria' }, r => r.agency === 'One, Rome'],
  ['an approval', {}, { sourceApprovals: list }, r => r.sourceApprovals[0].source === 'KA Australia' && r.groupVerdict === 'unknown'],
  ['an approval beside "not recommended"', { groupVerdict: 'not-recommended' }, { sourceApprovals: list }, r => r.groupVerdict === 'conflicting'],
  ['"not recommended"', { sourceApprovals: list }, { groupVerdict: 'not-recommended' }, r => r.groupVerdict === 'conflicting'],
  ['"not recommended" for one without a ruling', {}, { groupVerdict: 'not-recommended' }, r => r.groupVerdict === 'not-recommended']]) {
  const got = joinedRow(a, b); ok(got.length === 1 && holds(got[0]), `${what} stays when two entries are joined: ${JSON.stringify(got)}`);
}
ok(/recall/.test(row('Chug Chasam Sofer').agency) && /only for Austria/.test(row('Komitee Kosher Wien').agency), 'the recall and the limit are on the cards');

/* A mark nobody has identified is shown beside the named agency that prints the same seal, however the seal was read. */
for (const [s, name] of [[seal('', 'oval', 'SEPHARDI KASHRUT AUTHORITY'), 'SKA (Sephardi Kashrut Authority)'], [seal('K', 'other', 'SEPHARDI KASHRUT AUTHORITY'), 'SKA (Sephardi Kashrut Authority)'],
  [seal('', 'oval', 'KOSHER JAPAN K.K.'), 'KJ'], [seal('', O, 'KR KOSHER CERTIFICATION'), 'KR (kR Kosher)']]) {
  const r = screen(s); ok(r.unsure && r.cands.length === 2 && r.cands.some(c => nameOf(c) === name) && /not recommended|conflicting|disagree/i.test(r.html), `${name} is shown beside the mark nobody has identified`);
}
ok(ask(seal('', O, 'CHIEF RABBINATE OF RUSSIA')).type === 'not', 'its own words tell the Chief Rabbinate of Russia from another KR');
const kr = ask(seal('KR', 'other')); ok(['KR', 'KR (kR Kosher)', 'Council of Orthodox Rabbis of Greater Detroit', 'Chief Rabbinate of Russia'].every(n => kr.names.includes(n)), `KR in an unclear outline shows all four, not ${kr.names}`);
for (const s of [O, 'square', 'other']) { const r = ask(seal('K', s, '', "חי'ת - קיי")); ok(['Ches Kosher', 'Chelkas Hakashrus of Zichron Yaakov'].every((n, i) => r.names.slice(0, 2).includes(n)), `חי'ת - קיי in ${s} shows both, not ${r.names}`); }

/* Russian wording: a whole recorded name is that agency, with a K beside it too. Another Russian name is not OK's. */
for (const k of ['', 'K']) { const r = ask(seal(k, O, 'Департамент Кашрута г. Одесса')); ok(r.type === 'not' && r.names[0] === 'Департамент Кашрута г. Одесса', `Odessa in Russian is not ${r.names}`); }
ok(ask(seal('K', O, 'КАШРУТ БЕТ ДИН УКРАИНЫ')).type === 'picker', 'a K with a Russian name around it is asked about');
for (const w of ['КОШЕР', 'КОШЕР ПАРВЕ', 'КОШЕР ПАРВЭ', 'КОШЕР МЕХАДРИН', 'КОШЕРНЫЕ ПРОДУКТЫ']) is(seal('K', O, w), 'OK Kosher Certification');   // Russian words for kosher change nothing
for (const s of [seal('', O, 'Знак Кошер России'), seal('', O, 'CERTIFIED BY', 'ועד כשרות דניהרפטרובסק')]) ok(ask(s).type === 'picker', 'an approval still needs the picture');

/* An agency with no picture on file cannot be tapped, so the answer names it: when its whole name was read, and not when
   the words are only its city, or belong to several people. An approval still needs the picture. */
for (const [w, n] of [['BADATZ RABBINICAL CENTRE OF EUROPE', 'Badatz Rabbinical Centre of Europe – EK'], ['RABBI ASHER HACHUEL', 'Rabbi Asher Hachuel'], ['CHABAD KRAKOW', 'Chabad Kraków'], ['RABBI MOSHE DAHAN', 'Rabbi Moshe Dahan']]) ok(screen(seal('', O, w)).html.includes(n), `${w} is answered with its name`);
for (const w of ['VAAD HARABONIM OF NEW ORLEANS', 'NEW ORLEANS KOSHER', 'VAAD HARABONIM OF WARSAW POLAND', 'VAAD HARABONIM OF SANTA FE', 'VAAD HAKASHRUS OF SOUTH CAROLINA', 'VAAD HAKASHRUS OF PALM BEACH',
  'RABBI YITZCHOK LEVY', 'RABBI MENDY COHEN', 'CONGREGATION OR CHAIM', 'BEIS YAAKOV SYNAGOGUE', 'RABBI MOSHE KLEIN', 'RABBI AVRAHAM KATZ', 'CERTIFIED BY FERRARA RABBINATE PRODUCT OF USA', 'CERTIFIED BY RIGA RABBINATE PRODUCT OF USA'])
  ok(ask(seal('', O, w)).type === 'picker', `${w} alone is no agency's name`);
for (const w of ['בד"ץ קרית גת', 'קהילת נס ציונה']) ok(ask(seal('', O, '', w)).type === 'picker', `${w} alone is no agency's name`);

/* The agency directory: a name in Russian letters, in any order, and words that are printed on a seal. */
const search = q => { const box = {}; page.document = { querySelector: s => s === '#agencySearch' ? { value: q } : s === '#agencyResults' ? box : nothing(), querySelectorAll: () => [] };
  vm.runInContext('renderAgencies()', page); return [...box.innerHTML.matchAll(/data-name="([^"]*)"/g)].map(m => m[1]); };
for (const q of ['одесса', 'Одесса кашрут', 'Кашрута Департамент']) ok(search(q)[0] === 'Департамент Кашрута г. Одесса', `${q} finds Odessa, not ${search(q)}`);
ok(!search('пицца').length, 'a Russian word that is in no name finds nobody');
ok(search('Binyomin Edery').includes('KJ'), 'a name printed on a seal finds its agency');

/* A picture is filed under the agency it belongs to. */
const prints = JSON.parse(fs.readFileSync(new URL('data/seal-hashes.json', site), 'utf8')).entries;
for (const [part, name] of [['mordechai-kaplinsky', 'Rabbi Mordechai Kaplinsky'], ['winnepeg', "Vaad Ha'ir of Winnepeg"], ['lemeshmeret', 'Vaad Harabonim Lemeshmeret Hakashruth'], ['vaad-ho-ir-of-columbus__', 'Vaad Hoeir of Columbus'], ['rabbinat-hamburg', 'Rabbinat Hamburg']])
  ok(prints.filter(e => e.id.includes(part)).every(e => e.name === name) && row(name), `${part} is filed under ${name}`);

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
