import fs from 'node:fs';
let p=0,f=0;const ok=(c,m)=>c?p++:(f++,console.log('FAIL',m));
const app=fs.readFileSync('site/app.js','utf8'), css=fs.readFileSync('site/styles.css','utf8');
ok(JSON.parse(fs.readFileSync('site/version.json','utf8')).version===249,'v249');
ok(app.includes('const APP_VERSION = 249;'),'APP_VERSION');
// false P suppressed when explicit PARVE in any field
ok(app.includes('const explicitPareve'),'explicitPareve computed');
ok(app.includes("!(t === 'P' && explicitPareve && !pesachWording)"),'P suppressed w/ explicit pareve, kept w/ pesach wording');
ok(app.includes("designationTokens(d).has('PAREVE')"),'checks modifier tokens');
ok(app.includes("t !== 'PAREVE'"),'pareve-only card suppressed (pill already)');
// compact card, no boilerplate
ok(!app.includes('Extra info beside the seal'),'old long heading gone');
ok(app.includes('<h3>Beside the seal</h3>'),'short heading');
ok(!app.includes('Words/letters under or around it'),'intro boilerplate gone');
// buttons neatened, functions kept
ok(!app.includes('Not sure? Search with AI'),'research box heading gone');
// one Share button + sheet with all four options
ok(app.includes('onclick="openShareSheet(this)">Share</button>'),'one Share button');
for(const s of ['Share to a rabbi (photo + result)','Share with AI','Share result','Copy result text','Cancel'])
  ok(app.includes("'"+s+"'"),'sheet option: '+s);
ok(app.includes("shareBtnHtml('unclear')")&&app.includes("shareBtnHtml('typed', attrs)"),'unclear+typed share modes');
ok(app.includes("const shareOnlyBtns = '';"),'no stacked share/copy buttons');
ok(css.includes('.share-sheet-backdrop'),'sheet css');
ok(app.includes('<details class="modeb-next"><summary>Optional: add the barcode</summary>'),'barcode collapsed');
ok(app.includes('Take barcode picture')&&app.includes('Choose barcode from gallery'),'barcode actions kept');
console.log(`test-v249: ${p} pass ${f} fail`);process.exit(f?1:0);
