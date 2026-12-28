/* Produce insect-checking guidance (v143, Sholom Dec 20 2026).
   Source-backed per item; where agencies differ, the difference is
   shown with its source instead of flattened. Photo identification
   names the produce TYPE only — it never claims insects are present
   or absent, and never that produce has been checked. Guidance comes
   only from the entries below; an unlisted type gets no invented
   guidance. Fresh produce outside Israel generally needs no hechsher,
   but insect checking still applies by type; Israeli produce has
   separate terumot u'maasrot / orlah / shmitta issues (see note). */
(function (root) {
  'use strict';
  var SOURCES = {
    seattle: { label: 'Seattle Vaad produce checking requirements', date: 'revised Aug 4, 2010; printed May 31, 2011', scope: 'Establishment/mashgiach policy; list not all-inclusive — unlisted items: ask the Vaad', url: 'https://seattlevaad.org/wp-content/uploads/2012/12/Produce-Checking-Policy.pdf' },
    crc: { label: 'cRc fruit & vegetable bug checking guide / ASKcRc', date: 'Pesach guide 2026; ASKcRc checked Dec 20, 2026', scope: 'US produce; methods year-round, Pesach notes separate', url: 'https://consumer.crckosher.org/wp-content/uploads/2026/02/Pesach-Guide-2026-Fruit-and-Vegetables.pdf' },
    crcMethods: { label: 'cRc vegetable cleaning methods', date: 'checked Dec 20, 2026', scope: 'Thrip-cloth and alternate methods; cRc does not recommend salt water or vinegar', url: 'https://askcrc.org/item/Policies/536499' },
    ou: { label: 'OU summary of insect checking policies', date: 'Jul 11, 2022; updated Nov 4, 2026', scope: 'OU policy summary; checking required at 10%+ infestation rate', url: 'https://oukosher.org/blog/consumer-kosher/summary-ou-insect-checking-policies/' },
    stark: { label: 'STAR-K bug checking chart / checking index', date: 'Passover 2025 chart; index checked Dec 20, 2026', scope: 'Produce in the US and Canada; other countries may differ', url: 'https://www.star-k.org/checking?id=2FLSSNYA' },
    cor: { label: 'COR produce inspection guide', date: 'checked Dec 20, 2026 (guide undated)', scope: 'Canada; written for mashgichim in certified establishments', url: 'https://cor.ca/consumers/produce-cleaning-guide/?id=37' },
    mk: { label: "MK produce guide (Tu B'Shvat)", date: '2024', scope: 'Canada', url: 'https://mk.ca/wp-content/uploads/2024/01/Produce-Guide-2024-single.pdf' },
    klbd: { label: 'KLBD bug booklet/chart', date: 'Oct 2026', scope: 'Produce in the UK ONLY — do not apply as US guidance', url: 'https://kosher.org.uk/assets/uploads/2026/10/KLBD-Bug-Chart-Oct-2026.pdf' },
    kosherAustralia: { label: 'Kosher Australia insect infestation alert', date: 'Feb 7, 2020', scope: 'Australia; strawberry method during an infestation increase', url: 'https://kosher.org.au/post/202002070629-7-February-2020' },
    ouIsrael: { label: 'OU: Shemittah in the diaspora / Israeli produce', date: 'checked Dec 20, 2026', scope: 'Terumot u’maasrot, orlah, shmitta for Israeli-origin produce', url: 'https://oukosher.org/passover/articles/shemittah-diaspora/' }
  };
  var ISRAEL_NOTE = 'From Israel? Separate from insects: uncertified Israeli produce may need terumot u’maasrot separated, and orlah/shmitta can apply. Reliable certification covers this; otherwise ask a rabbi. (OU)';
  /* Shared methods, worded from the sources named. Item steps may add
     item-specific steps before/after the method. */
  var METHODS = {
    thrip: { label: 'Thrip-cloth method (cRc / STAR-K)', sourceKeys: ['crcMethods', 'stark'], steps: [
      'Separate the leaves/pieces. Soak in water with a little dish soap or kosher vegetable wash (water should feel slippery), agitate 1–2 minutes.',
      'Remove the produce; repeat in fresh soapy water (or wash each leaf under running water, both sides).',
      'Agitate once more in fresh soapy water, remove the produce, and pour that water through a thrip cloth (fine silk/filter cloth) between two strainers.',
      'Check the cloth on a light box or bright white surface. No insects: rinse the produce in plain water and use. Insects found: repeat the wash-and-cloth steps.',
      'Still finding insects after three rounds: do not use the batch (cRc/STAR-K).'] },
    leafAlt: { label: 'Leaf-by-leaf alternate (cRc, large flat leaves only)', sourceKeys: ['crc'], steps: [
      'Separate every leaf. Soak in soapy water, agitating about a minute.',
      'Rub both sides of each leaf gently (sponge/fingers), flattening curled edges; rinse each leaf front and back under running water.',
      'Repeat the soak and rinse once more, checking folds and the center rib as you go.'] },
    rinse: { label: 'Rinse only', steps: [
      'Wash/rinse well under running water before use. No further insect checking is generally required.'] },
    rinseInspect: { label: 'Rinse + look over', steps: [
      'Rinse well under running water, rubbing the surface.',
      'Look it over for obvious infestation, holes, webbing or rotten spots; cut away damaged parts and check the rest.'] },
    soapBerries: { label: 'Soap wash (STAR-K / cRc)', sourceKeys: ['stark', 'crc'], steps: [
      'Cut/pluck off the green tops (strawberries).',
      'Agitate in soapy water (about 1 tablespoon non-fragranced dish soap per 8 cups water) for about a minute; soak briefly.',
      'Move to plain water, swish 30 seconds to a minute; rinse each berry under a strong stream.',
      'Repeat the soapy + plain cycle once. Check the rinse water in a white bowl in good light.'] },
    visualOpen: { label: 'Open and inspect', steps: [
      'Open/cut each piece and inspect inside and out in good light for worms, beetles, holes or webbing.',
      'Discard any infested piece; if several are infested, check every piece or do not use the batch.'] },
    soakInspect: { label: 'Soak, agitate, inspect the water', steps: [
      'Soak in water with a little dish soap or vegetable wash; agitate well for about a minute.',
      'Remove the produce and inspect the water in a white bowl in bright light.',
      'Insects in the water: repeat with fresh water until a check comes up clean; if it never clears, do not use.'] }
  };
  function I(id, name, aka, cat, why, method, extra, variants, sources, diffs) {
    /* Entries with no shared method pass '' then the extra-steps array;
       normalize if that empty method was omitted in the data. */
    if (Array.isArray(method)) {
      diffs = sources; sources = variants; variants = extra;
      extra = method; method = '';
    }
    return { id: id, name: name, aka: aka || [], cat: cat, why: why || '',
      method: method || '', extra: extra || [], variants: variants || '',
      sources: sources || [], diffs: diffs || [] };
  }
  var ITEMS = [
  /* ---------- MUST CHECK ---------- */
  I('romaine-lettuce','Romaine lettuce',['romaine','romaine hearts'],'must',
    'Thrips and aphids hide in the folds and curled edges.','thrip',
    ['Remove outer leaves and root end first (Seattle Vaad).'],
    'Bagged/pre-washed romaine still needs checking unless it carries a reliable hechsher stating no further checking (cRc: “triple washed” without a hechsher has repeatedly been found infested). Certified insect-free romaine may be used as directed.',
    ['seattle','crc','stark','ou'],
    ['cRc alternate for non-organic romaine hearts: leaf-by-leaf sponge method (see leaf alternate) — not for whole heads when infestation is high.']),
  I('leaf-lettuce','Green / red leaf lettuce',['leaf lettuce','green leaf','red leaf','loose leaf lettuce'],'must',
    'Open leaves with folds; thrips/aphids common.','thrip',[],
    'Pre-washed/bagged leaf lettuce: check each leaf unless reliably certified insect-free (Seattle Vaad/cRc).',
    ['seattle','crc','stark','ou'],[]),
  I('butter-lettuce','Butter / Boston / Bibb lettuce',['butter lettuce','boston lettuce','bibb lettuce','butterhead'],'must',
    'Soft folded leaves harbor thrips and aphids.','thrip',[],
    'Pre-washed: check each leaf unless reliably certified insect-free.',
    ['crc','ou','stark'],[]),
  I('iceberg-lettuce','Iceberg lettuce',['iceberg','head lettuce'],'must',
    'Tighter head, lower infestation than leaf lettuces, but outer layers can carry insects.','leafAlt',
    ['Remove outer leaves, quarter the head, rinse and inspect (cRc/Seattle Vaad).'],
    'Bagged pre-washed shredded iceberg (and coleslaw mix of iceberg/cabbage/carrot only) may be used without further checking per Seattle Vaad; cRc allows pre-washed iceberg after a sample (chazaka) check.',
    ['seattle','crc','stark','ou'],
    ['Seattle Vaad classifies iceberg as susceptible but below the infestation level (regular cleaning + sampling); STAR-K lists lettuce under thrip-cloth.']),
  I('spring-mix','Spring mix / mesclun',['spring mix','mesclun','mixed greens','baby greens','salad mix'],'must',
    'Many small tender leaves; thrips and aphids throughout.','thrip',[],
    'Bagged “pre-washed” spring mix still needs checking leaf by leaf unless reliably certified insect-free (cRc/Seattle Vaad).',
    ['seattle','crc','stark'],[]),
  I('spinach','Spinach',['baby spinach'],'must',
    'Thrips, aphids and leaf miners on and in the leaves.','thrip',
    ['Check for leaf-miner trails in the leaves; discard trailed leaves.'],
    'Frozen spinach: Seattle Vaad — thaw a sample (about 10%), squeeze, check the water; any insects and the product may not be used; reliable symbol may be used without checking. cRc highly recommends reliable hashgacha for frozen; canned needs hashgacha. Pre-washed fresh: check each leaf / thrip-cloth (cRc).',
    ['seattle','crc','stark','ou'],[]),
  I('kale','Kale',['curly kale','lacinato kale','dino kale'],'must',
    'Aphids, spider mites, thrips and worms in folds, crevices and curls (COR).','thrip',[],
    'Pre-washed/bagged kale still needs the full check unless reliably certified insect-free.',
    ['seattle','stark','cor'],[]),
  I('arugula','Arugula',['rocket'],'must',
    'Thrips and leaf miners in leaf curls.','thrip',
    ['Discard leaves with leaf-miner trails.'],
    'Bagged arugula still needs checking unless reliably certified insect-free.',
    ['stark','cor','crc'],[]),
  I('chard','Swiss chard / beet greens',['swiss chard','chard','beet greens'],'must',
    'Leafy green with folds; thrips/aphids/leaf miners.','thrip',[],
    'Pre-washed still needs checking unless reliably certified insect-free.',
    ['seattle','stark'],[]),
  I('bok-choy','Bok choy',['bok choy','pak choi','baby bok choy'],'must',
    'Insects lodge between the stalks and in leaf folds.','thrip',
    ['Separate stalks and leaves before washing.'],
    'MK (Canada) does not recommend using bok choy; other agencies allow it after the full check.',
    ['seattle','stark','mk'],[]),
  I('napa-cabbage','Napa cabbage',['napa','chinese cabbage'],'must',
    'Crinkled leaves with many hiding places.','thrip',
    ['Separate the leaves before washing.'],'',
    ['seattle','stark'],[]),
  I('cabbage','Cabbage (green / red)',['cabbage','green cabbage','red cabbage','purple cabbage','coleslaw cabbage'],'must',
    'Thrips most often in the outer layers; can penetrate toward the core.','leafAlt',
    ['Remove and discard the outer leaves (cRc: 4 outer green leaves for green cabbage), quarter, then rinse remaining leaves thoroughly front and back under a stream of water; spot-check.'],
    'Bagged shredded cabbage/coleslaw mix (iceberg/cabbage/carrot only) may be used without further checking per Seattle Vaad. Frozen/canned cabbage needs reliable certification (MK/cRc practice for canned vegetables).',
    ['seattle','crc','stark','cor','mk'],
    ['Seattle Vaad: red/white cabbage is below the infestation level — regular cleaning + sampling. STAR-K: thrip-cloth for green/red cabbage. COR: heavy infestation possible, screen-check sample leaves; if bugs found, check all leaves. MK: freeze 48 hours then wash each leaf, or soak separated leaves in soapy water.']),
  I('parsley','Parsley',['flat leaf parsley','curly parsley','italian parsley'],'must',
    'Small leaves; thrips and aphids. Curly parsley is harder to clean.','thrip',
    ['Separate leaves from thick stems; check stems separately if using them.'],
    'Dried parsley flakes are a spice — store cool/dry, check if infestation is suspected. Frozen chopped parsley with reliable certification may be used as directed.',
    ['seattle','crc','stark','ou'],[]),
  I('cilantro','Cilantro / coriander leaf',['cilantro','coriander','coriander leaf','fresh coriander'],'must',
    'Small leaves; thrips and aphids.','thrip',
    ['COR: separate leaves from stems and discard stems/roots before washing.'],
    'Dried coriander seed is a spice, not this entry. Frozen with reliable certification as directed.',
    ['seattle','crc','stark','cor'],[]),
  I('dill','Dill',['fresh dill','dill weed'],'must',
    'Fine fronds trap thrips and aphids.','thrip',
    ['Soak and agitate well so water reaches all fronds (Seattle Vaad).'],
    'MK (Canada) does not recommend fresh dill; cRc/Seattle/STAR-K allow it after thrip-cloth checking. Dried dill weed is a spice.',
    ['seattle','crc','stark','mk'],[]),
  I('basil','Basil',['fresh basil','basil leaves'],'must',
    'Thrips and aphids on leaf undersides and folds.','thrip',[],
    'Frozen basil with reliable certification as directed; dried basil is a spice.',
    ['seattle','stark','ou'],[]),
  I('mint','Mint',['fresh mint','mint leaves'],'must',
    'Thrips/aphids in leaf folds and undersides.','thrip',[],
    'Dried mint is a spice; mint tea bags — see a rabbi/agency if unsure.',
    ['crc','stark'],[]),
  I('fresh-herbs','Other fresh herbs (rosemary, thyme, oregano, sage)',['rosemary','thyme','oregano','sage','tarragon','marjoram','fresh herbs'],'must',
    'Fresh herbs commonly carry thrips and aphids.','thrip',[],
    'OU/cRc: unchecked fresh herbs may be cooked in soup sealed in a filter/garnet bag (cRc: rinse first; organic herbs soak/swish in soapy water three times first). Dried herbs/spices: store cool and dry; do not use if infestation is seen (MK).',
    ['seattle','stark','ou','crc'],[]),
  I('scallions','Scallions / green onions',['scallion','scallions','green onion','green onions','spring onion','spring onions'],'must',
    'Insects inside the hollow tubes and leaf-miner trails on the stems.','soakInspect',
    ['Check tubes/stems for leaf-miner trails; remove the entire trail if found (cRc).',
     'Dice the whole scallion small, agitate in soapy water about 30 seconds, strain and rinse (cRc); or slice lengthwise and check inside carefully (Seattle Vaad/cRc).'],
    'Frozen chopped scallions need reliable certification.',
    ['seattle','crc','stark'],[]),
  I('leeks','Leeks',['leek'],'must',
    'Dirt and insects between the layers; leaf-miner trails.','visualOpen',
    ['Examine the outside for leaf-miner trails and between every layer (STAR-K).',
     'Split/chop, soak and agitate in soapy water, rinse well (Seattle Vaad).'],
    'Frozen leeks need reliable certification.',
    ['seattle','stark'],[]),
  I('chives','Chives',['chive'],'must',
    'Thin hollow stems can carry thrips.','thrip',[],
    'Dried chives are a spice.',
    ['seattle','stark'],
    ['Seattle Vaad classifies chives below the infestation level (regular cleaning + sampling); STAR-K lists chives for thrip-cloth.']),
  I('celery','Celery',['celery stalks','celery hearts'],'must',
    'Aphids, thrips and leaf miners on stalks and especially in the leaves.','rinseInspect',
    ['Remove all leaves/branches and a small piece from the bottom (COR/Seattle Vaad).',
     'Soak stalks in soapy water, then brush/scrub inside and outside under a strong stream (COR/STAR-K).',
     'Check green stalks for leaf-miner trails; a trailed stalk should not be used (COR). Leaves, if used, need the herb thrip-cloth check.'],
    'Frozen/canned celery needs reliable certification.',
    ['seattle','crc','cor','stark'],[]),
  I('broccoli','Broccoli (florets)',['broccoli','broccoli florets','broccoli crowns'],'must',
    'Aphids/thrips lodge deep in the florets; very hard to clean reliably.','thrip',
    ['Break into small florets, soak in warm soapy water 30 seconds before agitating vigorously (STAR-K); press florets open (Seattle Vaad).'],
    'cRc and MK do not recommend fresh broccoli (MK: stems only); Seattle Vaad/STAR-K allow it only with the full process. Frozen broccoli: use only with reliable certification stating no further checking, or Seattle Vaad sample-check (thaw ~10%, check water; insects = do not use). Broccoli stems/slaw (stems only) — see Broccoli stems entry.',
    ['seattle','crc','stark','mk'],
    ['Agencies differ: cRc/MK say avoid fresh florets; STAR-K/Seattle permit with thrip-cloth/sample process. Ask your rabbi which standard to follow.']),
  I('cauliflower','Cauliflower',['cauliflower florets'],'must',
    'Insects deep in the curd/florets.','thrip',
    ['Remove green leaves, cut head into pieces/florets, soak in warm water with vegetable wash, agitate, thrip-cloth the water (cRc/STAR-K).'],
    'Frozen cauliflower: reliable certification or Seattle Vaad sample-check as for broccoli. Canned/jarred needs hashgacha (cRc). MK does not recommend fresh cauliflower.',
    ['seattle','crc','stark','mk','ou'],
    ['cRc calls fresh cauliflower checking very impractical and highly recommends reliable hashgacha; STAR-K/Seattle permit with the full process.']),
  I('asparagus-green','Green asparagus',['asparagus','green asparagus','asparagus spears'],'must',
    'Thrips under the triangular side leaves and in the tips.','visualOpen',
    ['Cut off and discard the tips (cRc), or peel the stalk to the base of the tip (Seattle Vaad).',
     'Remove every triangular side leaf/brad so the stalk is smooth, then wash thoroughly (MK/STAR-K); STAR-K also thrip-cloths the tops.'],
    'Frozen/canned green asparagus: only with reliable hashgacha (cRc); Seattle Vaad allows frozen/canned only for pureed use. White asparagus is a different entry.',
    ['seattle','crc','stark','mk'],[]),
  I('artichoke','Artichoke (whole)',['artichoke','globe artichoke','artichoke hearts'],'must',
    'Aphids and thrips lodged deep between the leaves; checking is not practical.',
    ['Whole artichokes (fresh, frozen or canned) are not recommended / may not be used even with hashgacha per MK and cRc, except bottoms (see Artichoke bottoms). STAR-K: not recommended — checking is not practical.'],
    'Artichoke bottoms packed in water are the exception (cRc, except canned from China); see Artichoke bottoms entry.',
    ['crc','stark','mk'],[]),
  I('brussels-sprouts','Brussels sprouts',['brussels sprout','brussel sprouts'],'must',
    'Insects between the many tight layers; checking each sprout is difficult to impossible.',
    ['Fresh Brussels sprouts: cRc/MK/STAR-K do not recommend using them. Seattle Vaad allows fresh only if a mashgiach splits and inspects every sprout inside and out (or pureed use).'],
    'Frozen/canned: only with reliable hashgacha stating no further checking (cRc/MK/Seattle Vaad puree-only for frozen).',
    ['seattle','crc','stark','mk'],[]),
  I('strawberries','Strawberries',['strawberry'],'must',
    'Thrips, aphids and mites on the textured surface and under the cap; cRc reports high occurrence, including hydroponic.','soapBerries',
    ['Discard rotten berries; cut away deep creases that cannot be examined; cut in half and check the center if worm holes are seen (Kosher Australia).'],
    'Frozen strawberries: Seattle Vaad lists frozen as no special checking; cRc accepts frozen. Organic strawberries: cRc says very difficult to clean — avoid. Pre-washed still needs the soap wash.',
    ['seattle','crc','stark','kosherAustralia'],[]),
  I('raspberries','Raspberries',['raspberry'],'must',
    'Insects inside the hollow, clustered drupelets; checking is not practical.',
    ['Fresh raspberries: cRc/STAR-K do not recommend / not permitted fresh. Seattle Vaad allows fresh whole berries only if a mashgiach splits and inspects every berry, or pureed use.'],
    'Frozen raspberries: cRc accepts frozen; Seattle Vaad frozen only for purees. Canned needs hashgacha (cRc). Reliably certified insect-free product as directed.',
    ['seattle','crc','stark'],[]),
  I('blackberries','Blackberries',['blackberry','marionberries','marionberry'],'must',
    'Insects in the clustered drupelets; fragile and hard to wash/check.',
    ['Fresh blackberries: STAR-K/MK do not recommend (too difficult/fragile to check); cRc (older policy) allowed wash-and-check well; Seattle Vaad allows only mashgiach split-and-inspect every berry, or puree.'],
    'Frozen blackberries: cRc accepts frozen; Seattle Vaad frozen only for purees. Canned needs hashgacha (cRc).',
    ['seattle','crc','stark','mk'],
    ['Agencies differ on fresh blackberries — most current guides say do not use fresh; ask your rabbi.']),
  I('figs','Figs (fresh / dried)',['fig','figs','fresh figs','dried figs'],'must',
    'Worms/insects inside the fruit, not visible from outside.','visualOpen',
    ['Open each fig and check carefully inside (STAR-K). This applies even with a hechsher, because of storage (STAR-K).'],
    'MK: fresh figs should not be used. Dried figs: open and check each one.',
    ['stark','mk','crc'],
    ['cRc older policy: general inspection for dates/figs. STAR-K: open each fig. MK: do not use fresh figs.']),
  I('dates','Dates',['date','medjool dates','deglet dates'],'must',
    'Worms and beetles can be inside, including pitted dates.','visualOpen',
    ['Slice open and check inside for worms/beetles. Applies even with a hechsher, because of storage (STAR-K).'],
    'How many to open differs: cRc — slice open each date (all dates, domestic and/or pitted). STAR-K/Seattle Vaad — open a few / the middle of a handful per container; if none found the rest may be eaten; if insects found, check all and discard infested ones.',
    ['crc','stark','seattle'],[]),
  I('endive-escarole','Endive / escarole / frisée',['endive','escarole','frisee','frisée','curly endive','radicchio','chicory'],'must',
    'Curly/folded leaves trap thrips and aphids.','thrip',[],
    'Belgian endive is a separate, lighter entry. Pre-washed still needs checking unless reliably certified insect-free.',
    ['seattle','crc','stark'],
    ['Seattle Vaad: frisée is in the must-check category; radicchio is below the infestation level (regular cleaning + sampling).']),
  I('cooking-greens','Collard / mustard greens, watercress',['cooking greens','collard greens','mustard greens','watercress','turnip greens'],'must',
    'Leafy greens with folds; thrips/aphids.','thrip',[],
    'Frozen cooking greens need reliable certification or sample-check as for spinach.',
    ['stark'],[]),
  /* ---------- CHECK DEPENDS ---------- */
  I('mushrooms','Mushrooms',['mushroom','button mushrooms','portobello','portabella','shiitake','oyster mushrooms'],'depends',
    'Usually low, but gills/undersides can harbor insects; type matters.','rinseInspect',
    ['Button/portobello: rinse well (STAR-K). Portabella: remove the brown underside/gills (cRc).'],
    'Frozen mushrooms acceptable (cRc); canned needs hashgacha (cRc). Dried mushrooms: inspect; store cool/dry.',
    ['seattle','crc','stark'],
    ['Seattle Vaad classifies mushrooms as susceptible but below the infestation level (regular cleaning + sampling).']),
  I('corn','Corn on the cob',['corn','sweet corn','corn cob'],'depends',
    'Insects can be under the husk/between kernels; agencies differ on checking.','rinseInspect',
    ['Remove husk and silk, inspect the cob, rinse well.'],
    'Frozen corn kernels: plain frozen generally acceptable / certification per agency; canned corn needs hashgacha. KLBD (UK only) requires a hot salted-water check for fresh corn on the cob.',
    ['seattle','ou','crc','klbd'],
    ['Seattle Vaad/OU: no special checking after husk removal. cRc: general inspection. KLBD (UK produce only): water check.']),
  I('blueberries','Blueberries',['blueberry'],'depends',
    'Scale insects can embed in the skin; organic/wild higher risk.','soapBerries',
    ['Inspect a sample for scale insects embedded in the outer layer (STAR-K).'],
    'Organic, pick-your-own or wild blueberries: cRc requires thrip-cloth; STAR-K does not recommend them. Frozen plain blueberries generally acceptable; check if infestation suspected.',
    ['seattle','crc','stark','mk'],
    ['Seattle Vaad: no special checking. cRc/STAR-K/MK: soapy agitation/rinse; organic needs more.']),
  I('bell-peppers','Bell peppers',['bell pepper','peppers','sweet peppers','capsicum'],'depends',
    'Insects can lodge under the crown/stem and in grooves.','rinseInspect',
    ['Remove the crown/stem area; rinse and rub the outside, especially grooves, under running water (cRc/STAR-K).'],
    'Frozen/canned peppers need reliable certification. Hot peppers: rinse and inspect; cut open and check inside if damaged.',
    ['seattle','ou','crc','stark'],
    ['Seattle Vaad/OU: no additional checking after washing. cRc/STAR-K: remove crown and rinse/rub grooves.']),
  I('snow-peas','Snow peas / sugar snap peas',['snow peas','sugar snap peas','snap peas','pea pods'],'depends',
    'Thrips on the pod surface.','soakInspect',
    ['Cut ends off; if obvious thrips are seen, do not use (COR).'],
    'Frozen pea pods need reliable certification.',
    ['seattle','cor'],
    ['Seattle Vaad lists snow peas as no special checking; COR lists snow/sugar snap peas as regularly infested and requires a screen check — even one insect on the screen means do not use.']),
  I('fennel','Fennel',['fennel bulb'],'depends',
    'Insects between the bulb layers; fronds are an herb.','soakInspect',
    ['Cut off the top/fronds (fronds need herb checking if used); separate pieces, soak in soapy water, sponge each side, rinse (MK). STAR-K: visual check.'],
    '',['stark','mk'],[]),
  I('belgian-endive','Belgian endive',['belgian endive','witloof'],'depends',
    'Tight head; insects mainly between outer leaves.','leafAlt',
    ['Separate the leaves and wash each one individually under a stream of water (cRc); STAR-K: rinse well.'],
    '',['crc','stark'],[]),
  I('rice','Rice (white / brown)',['rice','white rice','brown rice','basmati','jasmine rice'],'depends',
    'Dry goods can become infested in storage; properly stored rice is generally free (OU).','visualOpen',
    ['Store cool, clean and airtight; long storage in freezer. Precautionary check recommended (OU).',
     'STAR-K brown rice: shake in a medium-mesh strainer over a light box/white surface and inspect what falls through.'],
    'Flavored/instant rice mixes need certification. Rice from Israel: terumot u’maasrot/shmitta issues — certified only.',
    ['ou','stark'],[]),
  I('quinoa','Quinoa',['quinoa'],'depends',
    'Small grains; storage infestation possible.','visualOpen',
    ['STAR-K: place in a fine-mesh strainer, shake vigorously 15–25 seconds over a light box/white surface, inspect. Store cool/dry/airtight.'],
    'Pre-washed quinoa still gets the strainer check per STAR-K chart.',['stark','ou'],[]),
  I('barley-grains','Barley / oats / other grains',['barley','oatmeal','oats','bulgur','couscous'],'depends',
    'Generally free when properly stored; infestation comes from storage (OU).','visualOpen',
    ['Store cool, clean, airtight; precautionary check: spread/inspect, or float barley in a white bowl of water — insects float to the top (STAR-K).'],
    'Processed/flavored grain products need certification.',['ou','stark'],[]),
  I('flour','Flour',['flour','wheat flour','all purpose flour'],'depends',
    'Modern milling removes insects/eggs; risk is warm/damp/long storage.',
    ['cRc: flour stored cool and dry stays bug-free 60+ days; sifting is not halachically required unless storage was damp/warm or prolonged. Those who sift use a 60–70 mesh sifter.'],
    'Whole-grain/organic flour and long-stored flour: sift/check or ask. Flour from Israel needs certification (terumot u’maasrot/shmitta).',
    ['crc','ou','stark'],[]),
  I('dry-beans','Dry beans / lentils / split peas',['beans','dry beans','lentils','split peas','chickpeas','black beans','kidney beans'],'depends',
    'Storage infestation (weevils) possible; properly stored generally free.','visualOpen',
    ['Visual check before use (MK); store airtight, cool and dry. OU: lentils/split peas need no additional checking after washing/rinsing.'],
    'Canned beans need reliable certification. Sprouted beans — see Sprouts entry.',
    ['seattle','ou','mk','stark'],[]),
  I('raisins-dried-fruit','Raisins / dried fruit',['raisins','raisin','dried apricots','dried cranberries','craisins','dried mango','prunes'],'depends',
    'Storage infestation possible; quality and storage matter.','rinseInspect',
    ['OU: raisins may be consumed without checking. STAR-K: rinse raisins well; buy good-quality brands, store sealed, cool and dry.'],
    'STAR-K does not recommend California golden raisins or dried goji berries (checking not practical). Dates/figs have their own stricter entries. Flavored/sweetened dried fruit needs certification.',
    ['ou','stark'],[]),
  I('nuts','Nuts / seeds',['nuts','almonds','walnuts','cashews','pistachios','peanuts','sunflower seeds','hazelnuts'],'depends',
    'Storage infestation possible; holes/webbing are warning signs.','visualOpen',
    ['Buy good quality, store sealed cool/dry (STAR-K: no additional checking). MK: if nuts look full of holes, spot-check; open a few raw nuts/seeds and check.'],
    'Roasted/flavored nuts and seeds need reliable certification (MK).',['stark','mk'],[]),
  I('frozen-produce','Frozen produce (general)',['frozen vegetables','frozen fruit','frozen produce'],'depends',
    'Freezing does not remove insects; what matters is the type and whether it was checked before freezing.',
    ['Plain frozen produce with no additives generally needs no hechsher for many items, but insect checking follows the fresh type: spinach/broccoli/cauliflower need checking or reliable certification (Seattle Vaad sample-check); berries/asparagus/Brussels sprouts frozen are puree-only or certification-only per Seattle Vaad/cRc.',
     'MK (Canada): all frozen vegetables require reliable certification; frozen fruit with no additives does not.'],
    'A reliable hechsher stating “no further checking required” may be relied on. When in doubt, check the specific produce entry and ask a rabbi.',
    ['seattle','crc','mk'],[]),
  I('prewashed-bagged','Pre-washed / bagged salads & greens',['pre-washed','prewashed','bagged salad','triple washed','washed and ready to eat'],'depends',
    '“Pre-washed” is a food-safety wash, not an insect check.',
    ['Leafy greens/spring mix/romaine/spinach: still check (thrip-cloth or leaf by leaf) unless the bag carries a reliable hechsher stating no further checking (cRc/Seattle Vaad).',
     'Bagged shredded iceberg, coleslaw mix and broccoli slaw (iceberg/cabbage/carrot stems only) may be used without further checking per Seattle Vaad; cRc allows pre-washed iceberg after a sample check.'],
    'For Pesach, bagged lettuce wash ingredients are an added concern (cRc) — use Pesach guidance.',
    ['seattle','crc'],[]),
  I('canned-produce','Canned / jarred produce (general)',['canned vegetables','canned fruit','jarred vegetables'],'depends',
    'Canning involves processing/equipment; insects are not the only issue.',
    ['Canned vegetables generally require reliable kosher certification (MK; cRc item by item). Do not rely on rinsing canned produce to fix certification or insect issues.'],
    'Artichoke bottoms in water are a specific cRc exception (not canned from China).',
    ['mk','crc'],[]),
  /* ---------- GENERALLY NO CHECK ---------- */
  I('apples','Apples',['apple'],'none','Smooth skin; no crevices for insects.','rinseInspect',
    ['MK general fresh-fruit practice: wash and slice down the middle before eating.'],'',
    ['seattle','ou','stark','mk'],[]),
  I('pears','Pears',['pear'],'none','Smooth skin.','rinseInspect',[],'',
    ['seattle','ou'],[]),
  I('citrus','Citrus (orange, lemon, lime, grapefruit)',['orange','oranges','lemon','lemons','lime','limes','grapefruit','clementine','tangerine','mandarin','etrog'],'none',
    'Thick peel protects the fruit.','rinse',
    ['If using the peel/zest, check it for black/brown scale-insect spots (KLBD).'],
    'Citrus from Israel is common — terumot u’maasrot/orlah/shmitta: certified or ask a rabbi.',
    ['seattle','ou','klbd'],[]),
  I('avocado','Avocado',['avocados','hass avocado'],'none','Thick skin; flesh protected.','rinse',
    ['Cut open and look at the flesh as you would any fruit; discard damaged parts.'],'',
    ['ou'],[]),
  I('mango','Mango',['mangoes'],'none','Smooth skin.','rinseInspect',[],'',
    ['seattle'],[]),
  I('pineapple','Pineapple',['pineapples'],'none','Insects can sit in the rough peel, not the flesh.','rinse',
    ['Peel until only yellow fruit is visible; rinse the fruit and the cutting board (STAR-K).'],'',
    ['seattle','ou','stark'],[]),
  I('melon','Melon (cantaloupe, honeydew, watermelon)',['melon','cantaloupe','honeydew','watermelon'],'none',
    'Thick rind.','rinse',
    ['Wash the rind before cutting so the knife does not carry surface dirt/insects into the flesh.'],'',
    ['seattle','ou'],[]),
  I('banana','Bananas',['banana'],'none','Peel protects the fruit.','rinse',[],'',
    ['seattle'],[]),
  I('stone-fruit','Peaches / plums / nectarines',['peach','peaches','plum','plums','nectarine','nectarines','apricot','apricots'],'none',
    'Smooth skin; check damaged spots.','rinseInspect',[],'',
    ['seattle'],[]),
  I('kiwi','Kiwi',['kiwis','kiwifruit'],'none','Skin is removed/protected flesh.','rinse',[],'',
    ['seattle'],[]),
  I('pomegranate','Pomegranate',['pomegranates','pomegranate seeds'],'none',
    'Hard rind; arils inside are protected.','rinse',
    ['Discard moldy/damaged arils as you open it.'],'',
    ['stark','crc'],[]),
  I('grapes','Grapes',['grape','table grapes'],'none',
    'Smooth skin; rinse removes surface insects/dirt.','rinse',
    ['Cut large bunches into 3–4 smaller bunches and rinse under cold water (cRc).'],
    'Raisins have their own entry. Grape juice/wine need certification.',
    ['seattle','ou','stark','crc'],[]),
  I('cherries','Cherries / cranberries',['cherry','cherries','cranberry','cranberries'],'none',
    'Smooth skin.','rinseInspect',[],'',
    ['mk'],[]),
  I('carrots','Carrots',['carrot','baby carrots'],'none','Root vegetable; smooth surface.','rinseInspect',
    ['Peel or scrub; cut away damaged spots.'],
    'Frozen/canned carrots: canned needs certification; plain frozen generally acceptable.',
    ['seattle','ou','crc','stark'],[]),
  I('cucumbers','Cucumbers',['cucumber','english cucumber','persian cucumber'],'none',
    'Smooth skin.','rinseInspect',[],
    'Pickles need certification.',
    ['seattle','ou','crc','stark'],[]),
  I('zucchini-squash','Zucchini / summer squash',['zucchini','squash','yellow squash','courgette'],'none',
    'Smooth skin.','rinseInspect',[],'',
    ['seattle','ou','crc','stark'],[]),
  I('eggplant','Eggplant',['eggplants','aubergine'],'none','Smooth skin.','rinseInspect',[],'',
    ['seattle','ou','stark'],[]),
  I('tomatoes','Tomatoes',['tomato','cherry tomatoes','grape tomatoes'],'none',
    'Smooth skin.','rinseInspect',
    ['Check the stem scar; cut away damaged spots.'],
    'Canned tomatoes/sauce need certification.',
    ['seattle','ou','crc','stark'],[]),
  I('potatoes','Potatoes / sweet potatoes',['potato','potatoes','sweet potato','sweet potatoes','yams'],'none',
    'Tuber; peel/scrub.','rinseInspect',
    ['Scrub or peel; cut away eyes/damaged spots.'],
    'Frozen fries/processed potato products need certification.',
    ['seattle','ou','stark'],[]),
  I('onions','Onions / shallots',['onion','onions','shallot','shallots','red onion','yellow onion'],'none',
    'Dry outer peel protects the layers.','rinse',
    ['Remove the outer peel (cRc). Check between layers if the onion is damaged/sprouting.'],
    'Frozen/fresh-cut onions need reliable hashgacha (cRc); pearl onions acceptable without; canned needs hashgacha. Scallions/leeks are different entries.',
    ['seattle','crc','stark'],[]),
  I('garlic','Garlic',['garlic bulb','garlic cloves'],'none','Dry peel protects cloves.','rinse',
    ['Remove peel and rinse (STAR-K/cRc).'],
    'Peeled/frozen garlic needs certification.',
    ['ou','crc','stark'],[]),
  I('root-veg','Beets / radishes / turnips / parsnips',['root vegetables','root veg','beets','beet','radish','radishes','turnips','parsnips','rutabaga','kohlrabi','jicama','horseradish'],'none',
    'Root/bulb vegetables; scrub and peel.','rinseInspect',
    ['Beet greens / kohlrabi leaves, if used, are leafy greens — thrip-cloth check.'],
    'Cooked/canned beets need certification (cRc).',
    ['ou','stark','crc'],[]),
  I('pumpkin-butternut','Pumpkin / butternut / winter squash',['pumpkin','butternut squash','acorn squash','winter squash','spaghetti squash'],'none',
    'Hard rind.','rinse',
    ['Wash rind before cutting; discard damaged flesh.'],
    'Canned pumpkin needs certification.',
    ['ou','stark','crc'],[]),
  I('green-beans','Green beans / string beans',['green beans','string beans','french beans','haricot verts'],'none',
    'Smooth pods.','rinseInspect',
    ['Snap a few open if pods look damaged/holed.'],
    'Frozen plain green beans generally acceptable; canned needs certification.',
    ['seattle','ou'],[]),
  I('peas','Peas (shelled) / edamame',['peas','green peas','edamame','sugar peas'],'none',
    'Shelled peas are protected in the pod.','rinse',
    ['Snow/sugar snap pods eaten whole are a different entry.'],
    'Frozen peas plain generally acceptable; canned needs certification.',
    ['ou','crc'],[]),
  I('sprouts','Bean / alfalfa sprouts',['bean sprouts','alfalfa sprouts','mung sprouts','sprouts'],'none',
    'Grown indoors; OU/Seattle list no additional checking after washing.','rinse',[],'',
    ['seattle','ou'],[]),
  I('white-asparagus','White asparagus',['white asparagus'],'none',
    'Grown covered; no exposed tips/side leaves like green.','rinse',[],
    'Canned/frozen white asparagus: certification per product.',
    ['seattle','crc','stark','mk'],[]),
  I('artichoke-bottoms','Artichoke bottoms',['artichoke bottoms','artichoke bottom'],'none',
    'Solid bottom with no leaves attached.','rinse',
    ['Make certain no leaves are attached (MK/OVH); rinse before use.'],
    'Bottoms packed in water acceptable per cRc (except canned from China); whole artichokes/hearts are not — see Artichoke entry.',
    ['crc','stark','mk'],[]),
  I('broccoli-stems','Broccoli stems / broccoli slaw (stems only)',['broccoli stems','broccoli slaw','broccoli stalk'],'none',
    'Stems have no florets to trap insects.','rinseInspect',
    ['Wash stems with a brush under running water (MK). If florets are mixed in, use the Broccoli entry.'],
    'Bagged broccoli slaw (stems/cabbage/carrot) may be used without further checking per Seattle Vaad.',
    ['seattle','crc','mk'],[])
  ];
  var CAT_LABEL = { must: 'Must check', depends: 'Check depends', none: 'Generally no check' };
  function norm(s) {
    return String(s || '').toLowerCase().replace(/[-_]/g, ' ')
      .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function singular(w) {
    if (/ies$/.test(w) && w.length > 3) return w.slice(0, -3) + 'y';
    if (/(s|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
    if (/s$/.test(w) && !/ss$/.test(w) && w.length > 2) return w.slice(0, -1);
    return w;
  }
  function wordsOf(s) { return norm(s).split(' ').filter(Boolean).map(singular); }
  var byId = {};
  ITEMS.forEach(function (it) { byId[it.id] = it; });
  /* Search: exact name/aka beats partial; synonyms and plurals handled
     by singularizing both sides. Returns ranked entries. */
  function search(q) {
    var qw = wordsOf(q).filter(function (w) {
      return ['the','a','an','fresh','how','to','check','for','bugs','insects','kosher','is','do','i','need'].indexOf(w) < 0;
    });
    if (!qw.length) return [];
    var qn = qw.join(' ');
    /* "berries" is a group, not a type: no single entry may answer
       for it (checking differs by berry). Show every berry-named
       entry so the user taps the one they have. */
    if (qn === 'berry')
      return ITEMS.filter(function (it) {
        return wordsOf(it.name).some(function (w) {
          return /berry$/.test(w); });
      }).sort(function (a, b) {
        return a.name.localeCompare(b.name); });
    var scored = ITEMS.map(function (it) {
      var names = [it.name].concat(it.aka);
      var best = 0;
      var bestHit = 0;
      names.forEach(function (nm) {
        var nw = wordsOf(nm), nn = nw.join(' ');
        var hit = qw.filter(function (w) { return nw.indexOf(w) >= 0; }).length;
        bestHit = Math.max(bestHit, hit);
        if (nn === qn) best = Math.max(best, 100);
        else if (nn.indexOf(qn) === 0 || qn.indexOf(nn) === 0) best = Math.max(best, 70);
        else if (hit) best = Math.max(best, 30 + 10 * hit - Math.abs(nw.length - qw.length));
      });
      return { item: it, score: best, hit: bestHit };
    }).filter(function (x) { return x.score > 0; });
    /* Multi-word: when an entry matches every word, one-word
       partials are noise ("green onion" returned 11 entries incl.
       cabbage and peas; "spring mix" also returned scallions). */
    if (qw.length > 1 && scored.some(function (x) {
          return x.hit === qw.length; }))
      scored = scored.filter(function (x) { return x.hit === qw.length; });
    /* A complete typed word that exactly names an entry must not
       pull in prefix cousins with no word hit ("peas" -> pears /
       peanuts / peaches via the partial-typing prefix score).
       Partial typing ("pars") has no exact match, so it still
       prefix-matches. Word-hit entries ("grape tomatoes" for
       "grapes") stay. */
    if (scored.some(function (x) { return x.score >= 100; }))
      scored = scored.filter(function (x) { return x.hit > 0; });
    scored.sort(function (a, b) { return b.score - a.score || a.item.name.localeCompare(b.item.name); });
    return scored.map(function (x) { return x.item; });
  }
  function exactMatch(name) {
    var qn = wordsOf(name).join(' ');
    if (!qn) return null;
    for (var i = 0; i < ITEMS.length; i++) {
      var names = [ITEMS[i].name].concat(ITEMS[i].aka);
      for (var j = 0; j < names.length; j++)
        if (wordsOf(names[j]).join(' ') === qn) return ITEMS[i];
    }
    return null;
  }
  /* Lookalike groups: a photo ID inside one of these always offers the
     other members as one-tap corrections, and close candidates inside
     a group go to tap-to-choose before guidance. Guidance within a
     group is similar, but the user confirms the type. */
  var LOOKALIKES = [
    ['parsley','cilantro','dill','fresh-herbs'],
    ['romaine-lettuce','leaf-lettuce','butter-lettuce','iceberg-lettuce','spring-mix'],
    ['raspberries','blackberries'],
    ['cabbage','napa-cabbage','iceberg-lettuce'],
    ['scallions','leeks','chives'],
    ['spinach','chard','kale','arugula','cooking-greens'],
    ['broccoli','cauliflower'],
    ['strawberries','raspberries','blackberries','blueberries','cherries','grapes'],
    ['onions','scallions','leeks','garlic']
  ];
  function lookalikesOf(id) {
    var out = [];
    LOOKALIKES.forEach(function (g) {
      if (g.indexOf(id) >= 0) g.forEach(function (x) {
        if (x !== id && out.indexOf(x) < 0) out.push(x);
      });
    });
    return out.map(function (x) { return byId[x]; }).filter(Boolean);
  }
  function sameLookalikeGroup(a, b) {
    return LOOKALIKES.some(function (g) { return g.indexOf(a) >= 0 && g.indexOf(b) >= 0; });
  }
  /* Map a model identification to app entries. Model output is
     untrusted: only names that exact-match a known entry/aka (or a
     unique top search hit) map; anything else is 'unlisted' and gets
     NO invented guidance. Routing:
       not-produce | unknown | choices | single | multiple
     Multiple produce types in one photo each get their own guidance. */
  function mapOneType(t) {
    var cands = (t && Array.isArray(t.candidates) ? t.candidates : [])
      .map(function (c) {
        var nm = typeof c === 'string' ? c : (c && c.name) || '';
        /* Prompt contract is exact list name or "unlisted: <name>".
           An unlisted name must stay unlisted (no invented guidance),
           and a non-exact name must not be search-mapped into an entry:
           "unlisted: dinosaur kale chips" previously mapped to Kale
           via the unique-search-hit fallback (workstream D, Dec 21). */
        var entry = /^\s*unlisted\s*:/i.test(nm) ? null : exactMatch(nm);
        return { name: String(nm).slice(0, 80), entry: entry || null,
          features: (c && typeof c.features === 'string') ? c.features.slice(0, 200) : '' };
      }).filter(function (c) { return c.name; });
    var mapped = [], seen = {};
    cands.forEach(function (c) {
      if (c.entry && !seen[c.entry.id]) { seen[c.entry.id] = 1; mapped.push(c); }
    });
    return { candidates: cands, mapped: mapped,
      certain: !!(t && t.certain === true),
      context: ['fresh','packaged','frozen','canned','prewashed','unknown']
        .indexOf(t && t.context) >= 0 ? t.context : 'unknown',
      symbolSeen: (t && typeof t.symbolSeen === 'string') ? t.symbolSeen.slice(0, 80) : '' };
  }
  function routeIdentification(modelOut) {
    var o = (modelOut && typeof modelOut === 'object' && !Array.isArray(modelOut)) ? modelOut : {};
    if (o.isProduce === false) return { kind: 'not-produce', types: [] };
    var rawTypes = Array.isArray(o.types) && o.types.length ? o.types : [o];
    var types = rawTypes.slice(0, 6).map(mapOneType);
    var usable = types.filter(function (t) { return t.mapped.length > 0; });
    if (!usable.length)
      return { kind: 'unknown', types: types,
        unlisted: types.reduce(function (a, t) {
          return a.concat(t.candidates.map(function (c) { return c.name; })); }, []) };
    if (usable.length > 1) {
      /* Several types: each resolved type gets guidance; a type with
         close candidates is presented as choices within the list. */
      return { kind: 'multiple', types: usable.map(function (t) {
        return { entry: t.mapped[0].entry, choices: t.mapped.map(function (c) { return c.entry; }),
          needsChoice: needsChoice(t), context: t.context, symbolSeen: t.symbolSeen,
          features: t.mapped[0].features };
      }) };
    }
    var t = usable[0];
    if (needsChoice(t))
      return { kind: 'choices', types: [{ choices: t.mapped.map(function (c) { return c.entry; }),
        context: t.context, symbolSeen: t.symbolSeen }] };
    return { kind: 'single', types: [{ entry: t.mapped[0].entry,
      corrections: lookalikesOf(t.mapped[0].entry.id),
      context: t.context, symbolSeen: t.symbolSeen, features: t.mapped[0].features }] };
  }
  function needsChoice(t) {
    if (t.mapped.length < 2) return false;
    if (!t.certain) return true;
    /* Even when the model says certain, a close lookalike second
       candidate means the user picks before guidance. */
    return sameLookalikeGroup(t.mapped[0].entry.id, t.mapped[1].entry.id);
  }
  function counts() {
    var c = { must: 0, depends: 0, none: 0, total: ITEMS.length };
    ITEMS.forEach(function (it) { c[it.cat]++; });
    return c;
  }
  root.KosherProduce = { sources: SOURCES, methods: METHODS, items: ITEMS,
    byId: byId, catLabel: CAT_LABEL, israelNote: ISRAEL_NOTE,
    search: search, exactMatch: exactMatch, lookalikesOf: lookalikesOf,
    routeIdentification: routeIdentification, counts: counts };
})(typeof window !== 'undefined' ? window : globalThis);

/* ---------- Produce gallery UI (browser only) ----------
   Primary UX is the searchable picture index (Sholom Dec 20 10:51 PM).
   No camera entry: identification reliability is unproven. */
(function () {
  if (typeof document === 'undefined' || !document.getElementById) return;
  var P = (typeof window !== 'undefined' ? window : globalThis).KosherProduce;
  if (!P) return;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var attribution = null;
  function loadAttribution() {
    if (attribution !== null) return;
    attribution = {};
    fetch('produce-img/attribution.json').then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (j) { attribution = j || {}; var el = document.getElementById('producePhotoCredit');
        if (el && el.dataset.pid) el.innerHTML = creditHtml(el.dataset.pid); })
      .catch(function () { attribution = {}; });
  }
  function creditHtml(pid) {
    var a = attribution && attribution[pid];
    if (!a) return '';
    return 'Photo: ' + esc(a.author || 'Wikimedia Commons') +
      (a.license ? ' · ' + esc(a.license) : '') +
      (/^https:\/\//.test(a.sourceUrl || '')
        ? ' · <a href="' + esc(a.sourceUrl) + '" target="_blank" rel="noopener noreferrer">source</a>' : '');
  }
  var catFilter = 'all';
  function visibleItems() {
    var q = (document.getElementById('produceSearch') || {}).value || '';
    var items = q.trim() ? P.search(q) : P.items.slice();
    if (catFilter !== 'all') items = items.filter(function (i) { return i.cat === catFilter; });
    if (!q.trim()) items.sort(function (a, b) {
      var order = { must: 0, depends: 1, none: 2 };
      return order[a.cat] - order[b.cat] || a.name.localeCompare(b.name); });
    return items;
  }
  function tileHtml(it) {
    return '<button type="button" class="produce-tile" data-produce-id="' + esc(it.id) + '">' +
      '<span class="produce-tile-img"><img src="produce-img/' + esc(it.id) + '.jpg" alt=""' +
      '" loading="lazy" decoding="async" onerror="this.parentNode.classList.add(\'no-photo\');this.remove()">' +
      '<span class="produce-tile-fallback" aria-hidden="true">' + esc(it.name) + '</span></span>' +
      '<span class="produce-tile-name">' + esc(it.name) + '</span>' +
      '<span class="produce-cat produce-cat-' + it.cat + '">' + esc(P.catLabel[it.cat]) + '</span></button>';
  }
  function renderGrid() {
    var grid = document.getElementById('produceGrid');
    var meta = document.getElementById('produceMeta');
    if (!grid) return;
    var items = visibleItems();
    grid.innerHTML = items.map(tileHtml).join('') ||
      '<p class="hint">No produce type matches that search. Try another name — e.g. scallion for green onion, cilantro for coriander leaf. Not listed does not mean no checking is needed; ask a rabbi.</p>';
    if (meta) {
      var c = P.counts();
      meta.textContent = items.length + ' shown · ' + c.total + ' types: ' + c.must +
        ' must check, ' + c.depends + ' depends, ' + c.none + ' generally no check.';
    }
  }
  function detailHtml(it) {
    var m = it.method ? P.methods[it.method] : null;
    var steps = (it.extra || []).concat(m ? m.steps : []);
    var h = '<article class="produce-detail" data-produce-detail="' + esc(it.id) + '">';
    h += '<div class="produce-detail-head"><img src="produce-img/' + esc(it.id) + '.jpg" alt="' +
      esc(it.name) + '" decoding="async" onerror="this.remove()"><div><h3>' + esc(it.name) + '</h3>' +
      '<p class="produce-cat produce-cat-' + it.cat + '">' + esc(P.catLabel[it.cat]) + '</p>' +
      (it.aka.length ? '<p class="hint">Also: ' + esc(it.aka.join(', ')) + '</p>' : '') +
      '</div></div>';
    h += '<p class="hint">Fresh produce outside Israel generally needs no hechsher — insect checking below still applies.</p>';
    if (it.why) h += '<p><strong>Why:</strong> ' + esc(it.why) + '</p>';
    if (m) h += '<h4>How to check — ' + esc(m.label) + '</h4>';
    else if (steps.length) h += '<h4>What to do</h4>';
    if (steps.length) h += '<ol>' + steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    if (it.cat === 'must')
      h += '<p><strong>If insects are found:</strong> repeat the washing/checking; if they keep appearing, do not use the batch. Whole insects are not nullified in a mixture (OU).</p>';
    if (it.variants) h += '<p><strong>Frozen / canned / pre-washed:</strong> ' + esc(it.variants) + '</p>';
    (it.diffs || []).forEach(function (d) {
      h += '<p class="result-warning"><strong>Agencies differ:</strong> ' + esc(d) + '</p>'; });
    h += '<p class="hint">' + esc(P.israelNote) + '</p>';
    /* Method provenance rides with item sources (v178 ws5): the
       thrip-cloth steps are cRc/STAR-K wording, but 7 items using
       that method listed neither org, so their Sources list could
       not verify the steps shown. Union, item sources first. */
    var srcKeys = it.sources.slice();
    ((m && m.sourceKeys) || []).forEach(function (k) {
      if (srcKeys.indexOf(k) < 0 && P.sources[k]) srcKeys.push(k); });
    h += '<h4>Sources</h4><ul class="resource-list">' + srcKeys.map(function (k) {
      var s = P.sources[k];
      return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.label) +
        '</a><span>' + esc(s.date) + ' · ' + esc(s.scope) + '</span></li>'; }).join('') + '</ul>';
    h += '<p class="hint" id="producePhotoCredit" data-pid="' + esc(it.id) + '">' + creditHtml(it.id) + '</p>';
    h += '</article>';
    return h;
  }
  function showDetail(id) {
    var it = P.byId[id]; if (!it) return;
    loadAttribution();
    var box = document.getElementById('produceDetail');
    box.innerHTML = detailHtml(it);
    var reduce = window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    var h = box.querySelector('h3');
    if (h) { h.setAttribute('tabindex', '-1');
      try { h.focus({ preventScroll: true }); } catch (e) {} }
  }
  P.showDetail = showDetail; P.renderGrid = renderGrid; P.detailHtml = detailHtml;
  /* Lazy-loaded on section open (Dec 21): DOMContentLoaded has
     already fired by then, so init now if the document is ready. */
  function initProduceUi() {
    var search = document.getElementById('produceSearch');
    if (search) search.addEventListener('input', renderGrid);
    document.querySelectorAll('#produceCatChips [data-produce-cat]').forEach(function (b) {
      b.addEventListener('click', function () {
        catFilter = b.dataset.produceCat;
        document.querySelectorAll('#produceCatChips .chip').forEach(function (x) {
          var on = x === b; x.classList.toggle('on', on);
          x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
        renderGrid();
      });
    });
    var grid = document.getElementById('produceGrid');
    if (grid) grid.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-produce-id]');
      if (t) showDetail(t.dataset.produceId);
    });
    renderGrid();
  }
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', initProduceUi);
  else initProduceUi();
})();
