"""Plain foods that need no symbol, produce checking, E-numbers, Pas Yisroel, past answers, other marks.

The wording of the lists is fixed; keep it word for word.
"""
import re


def norm(s):
    s = re.sub(r"[-_]", " ", str(s or "").lower())
    return " ".join(re.sub(r"[^a-z0-9 ]+", " ", s).split())


def _name_key(name):
    return name.lower()


# ---------- plain foods ----------

def _stem(w):
    return re.sub(r"s$", "", re.sub(r"ies$", "y", w))


def _hit(word, text):
    return any(t == word or _stem(t) == _stem(word) or (len(word) >= 4 and t.startswith(word))
               for t in text.split(" "))


_PLAIN_SKIP = set("is it kosher need needs hechsher certification the a an for of does do can i require required".split())
_QUALIFIERS = set("plain raw unflavored unflavoured fresh pure dry dried".split())


def plain(items, q):
    """Items on the "usually needs no symbol" list. Nothing at all when any word is not on the list."""
    words = [w for w in norm(q).split(" ") if len(w) > 1 and w not in _PLAIN_SKIP]
    if not words:
        return []
    phrase = " ".join(words)
    words = [w for w in words if w not in _QUALIFIERS] or words
    texts = [(norm(re.sub(r"\(not [^)]*\)", " ", i["name"], flags=re.I)), norm(i.get("keywords")), norm(i["category"]),
              norm(i.get("conditions"))) for i in items]
    scored = []
    for item, (name, kw, cat, cond) in zip(items, texts):
        primary = matched = score = 0
        for w in words:
            if _hit(w, name):
                primary, matched, score = primary + 1, matched + 1, score + 3
            elif _hit(w, kw):
                primary, matched, score = primary + 1, matched + 1, score + 2
            elif _hit(w, cat) or _hit(w, cond):
                matched, score = matched + 1, score + 1
        if phrase in name:
            score += 10
        elif all(_hit(w, name) for w in phrase.split(" ")):
            score += 5
        if matched:
            scored.append((matched, score, primary, item))
    if not all(any(_hit(w, t) for t4 in texts for t in t4) for w in words):
        return []
    if len(words) > 1 and any(x[0] == len(words) for x in scored):
        scored = [x for x in scored if x[0] == len(words)]
    if any(x[2] for x in scored):
        scored = [x for x in scored if x[2]]
    scored.sort(key=lambda x: (-x[0], -x[1], _name_key(x[3]["name"])))
    return [x[3] for x in scored]


def is_fresh(produce_items, q):
    """Is this the name of a fresh fruit or vegetable, and nothing more?"""
    said = [w for w in norm(q).split() if w not in _PLAIN_SKIP | {"fresh", "raw", "whole", "organic"}]
    if "mints" in said:                                         # candy
        return False
    # A name such as "Butter / Boston / Bibb lettuce" is no name of butter; the names of each kind stand beside it.
    names = [_words(n) for i in produce_items if not _NOT_FRESH.match(i["name"])
             for n in [*([] if "/" in i["name"] else [re.sub(r"\([^)]*\)", " ", i["name"])]), *i["aka"]]]
    return any(words and _words(" ".join(words)) in names for words in (said, [w for w in said if w not in _COLORS]))


_COLORS = set("green red yellow orange purple".split())
_NOT_FRESH = re.compile("dry|dates|rice|quinoa|barley|flour|raisins|nuts|frozen|canned|pre-washed", re.I)


def is_about(item, q):
    """Is this item the food that was asked about, and not one that only mentions it in its conditions?"""
    own = norm(item["name"]) + " " + norm(item.get("keywords")) + " " + norm(item["category"])
    return any(_hit(w, own) for w in norm(q).split(" ") if len(w) > 1 and w not in _PLAIN_SKIP | _QUALIFIERS) or bool(
        set(norm(q).split(" ")) & _QUALIFIERS)


def covers_all(item, q):
    """Does this item's own name or key words hold every word that was asked?"""
    own = norm(item["name"]) + " " + norm(item.get("keywords"))
    skip = _PLAIN_SKIP | _QUALIFIERS | {"whole", "organic"} | ({"black"} if "coffee" in own else set())
    return all(_hit(w, own) for w in norm(q).split(" ") if len(w) > 1 and w not in skip)


def same_food(item, q):
    """Is this item's name, without what it says in brackets, exactly what was asked?"""
    bare = lambda s: [_stem(w) for w in norm(re.sub(r"\([^)]*\)", " ", s)).split(" ") if w not in _PLAIN_SKIP | _QUALIFIERS]
    return bare(item["name"]) == bare(q)


# ---------- produce ----------

def _singular(w):
    if re.search(r"ies$", w) and len(w) > 3:
        return w[:-3] + "y"
    if re.search(r"(s|x|z|ch|sh)es$", w):
        return w[:-2]
    if re.search(r"s$", w) and not re.search(r"ss$", w) and len(w) > 2:
        return w[:-1]
    return w


def _words(s):
    return [_singular(w) for w in norm(s).split(" ") if w]


_PRODUCE_SKIP = set("the a an fresh how to check for bugs insects kosher is do i need".split())


def produce(items, q):
    q = re.sub(r"\b(beet|collard|mustard|turnip)s? (?:leaf|leaves|tops)\b", r"\1 greens", norm(q))
    colors = {w for w in q.split() if w in _COLORS}             # not "greens"
    qw = [w for w in _words(q) if w not in _PRODUCE_SKIP]
    if not qw:
        return []
    names = [_words(n) for it in items for n in [it["name"]] + it["aka"]]
    if colors and not any(len(n) > 1 and set(n) & colors and set(n) <= set(qw) for n in names) and any(w in n for w in set(qw) - colors for n in names):
        qw = [w for w in qw if w not in colors]                 # "green apples" are apples, and no green cabbage
    qn = " ".join(qw)
    if qn == "berry":
        return sorted((i for i in items if any(w.endswith("berry") for w in _words(i["name"]))),
                      key=lambda i: _name_key(i["name"]))
    scored = []
    for it in items:
        best = best_hit = 0
        for name in [it["name"]] + it["aka"]:
            nw = _words(name)
            nn = " ".join(nw)
            hit = sum(w in nw for w in qw)
            best_hit = max(best_hit, hit)
            if nn == qn:
                best = max(best, 100)
            elif nn.startswith(qn) or re.match(re.escape(nn) + "s*(?: |$)", qn):      # lemongrass is no lemon
                best = max(best, 70)
            elif hit:
                best = max(best, 30 + 10 * hit - abs(len(nw) - len(qw)))
        if best > 0:
            scored.append((best, best_hit, it))
    if len(qw) > 1 and any(x[1] == len(qw) for x in scored):
        scored = [x for x in scored if x[1] == len(qw)]
    if any(x[0] >= 100 for x in scored):
        scored = [x for x in scored if x[1] > 0]
    scored.sort(key=lambda x: (-x[0], _name_key(x[2]["name"])))
    return [x[2] for x in scored]


def produce_card(data, it):
    """Everything there is to say about one item, in order."""
    m = data["methods"].get(it["method"]) if it["method"] else None
    keys = list(dict.fromkeys(it["sources"] + [k for k in (m or {}).get("sourceKeys", []) if k in data["sources"]]))
    out = {"name": it["name"], "level": data["catLabel"].get(it["cat"], it["cat"])}
    if it["aka"]:
        out["also"] = ", ".join(it["aka"])
    out["note"] = "Fresh produce outside Israel generally needs no hechsher — insect checking below still applies."
    if it["why"]:
        out["why"] = it["why"]
    if m:
        out["how"] = m["label"]
    out["steps"] = it["extra"] + (m["steps"] if m else [])
    if it["cat"] == "must":
        out["if_found"] = ("If insects are found: repeat the washing/checking; if they keep appearing, do not use the "
                           "batch. Whole insects are not nullified in a mixture (OU).")
    if it["variants"]:
        out["frozen_canned_prewashed"] = it["variants"]
    if it["diffs"]:
        out["agencies_differ"] = it["diffs"]
    out["israel"] = data["israelNote"]
    out["sources"] = [{k: data["sources"][s][k] for k in ("label", "date", "scope", "url")} for s in keys]
    return out


# ---------- is it really a plain food, or not a food ----------

def _any(words):
    return re.compile(r"\b(?:" + "|".join(words.split()).replace("_", " ") + r")\b")


# What stays plain although it holds a word from the lists below.
_CLAIMS = _any("un(?:flavou?red|salted|sweetened|seasoned|enriched|coated) (?:no|without|zero)_(?:added_)?(?:sugar|salt|flavou?rs?|"
               "flavou?rings?)(?:_added)? with_iod\\w+ (?:orange|apple|blueberry)_blossom "
               "chock_full_o_nuts")
_LESS = _any("(?:no|without|zero|low|less|reduced)_(?:added_)?(?:sugar|salt)(?:_added)? (?:sugar|salt)_(?:free|substitutes?|alternatives?) (?:bread|cake|pastry)(?=_flour)")
_OTHER = _any(
    # changed
    "flavou?r(?:ed|s|ings?)? season(?:ed|ings?) sweetened sweeteners? salted candied coated enriched fortified enhanced infused glazed "
    "smoked roasted toasted fried baked boiled steamed cooked precooked microwave(?:able)? ready canned pickled marinated stuffed filled "
    "filling with in_(?:salt_)?water in_oil self_rising israeli? "
    # prepared
    "chips? crisps? crisp(?:y|ies) crackers? cookies? cakes? cupcakes? pancakes? waffles? muffins? brownies? pies? pastry pastries donuts? "
    "doughnuts? bread breads buns? rolls? bagels? tortillas? wraps? pitas? pizza dough cereals? granola bars? snacks? mix mixes mixed salads? "
    "dressings? sauces? soups? broth bouillon stew drinks? sodas? juices? smoothies? lattes? creamers? iced puddings? custard mustard "
    "ketchup mayonnaise vinegar cand(?:y|ies) spreads? jams? jell(?:y|ies|o) preserves syrups? baby_food infant formula popcorn pretzels? "
    "puffs? cakes chocolates? caramels? toffee taffy fudge marshmallows? gum gummy gummies icing frosting sprinkles pilaf burgers? patt(?:y|ies) "
    "bowls? dinners? meals? entrees? kits? hummus falafel dips? tofu protein powdered_drink margarine shortening oils? noodles? "
    # animal
    "meats? beef veal lamb mutton pork hams? bacon sausages? salami pepperoni prosciutto hot_dogs? jerky venison bison steaks? brisket liver "
    "lard tallow chickens? turkeys? ducks? goose poultry wings fish seafood tuna salmon cod tilapia halibut trout sardines? anchov(?:y|ies) "
    "herring mackerel caviar roe eel catfish shrimps? prawns? crabs? lobsters? clams? mussels? oysters? scallops? squid calamari octopus shellfish "
    "cheeses? cheddar mozzarella parmesan milk butter buttery cream creamy creme yogh?urts? kefir whey casein dairy ghee eggs? gelatine? "
    "collagen "
    # drinks
    "vitamins? electrolytes? tonic coconut_water wines? grape beers? ale liqueurs? liquor rum vodka whiske?y brandy tequila kombucha "
    "colas? halva teriyaki dill lox nova poke marinade energy gels? chews? hot lavender propolis brittle loaf seaweed nori "
    "grapefruit pamplemousse tangerine watermelon blackberry passionfruit guava kiwi pear lychee blackcurrant razzberry hibiscus bergamot limon limoncello "
    "limonata bellini punch hydration earl_grey lady_grey genmaicha souchong mochi miso mirin boba bubble_tea "
    "cappuccino frappuccino snickerdoodle butterscotch tiramisu grog mushrooms? alfredo carbonara bolognese primavera saffron risotto "
    "pila[uv] yellow_rice monk_fruit blend tamari soy cajun ranch smokehouse refried flakes "
    "crunch tabbouleh kimchi tart dipped tempura panko diastatic malted bourbon grill gravy canola mayo msg umami tajin "
    "bunches gingerbread instant_oatmeal "
    "sriracha wasabi rosemary thyme basil turmeric matcha sorbet sherbet glaze curry masala makhani dal vodka "
    "kettle sticks lick lozenges "
    "spanish dirty_rice hoops thins overnight vanillin 3_in_1 kahlua seasons drinking_cocoa vitaminwater covered dyed mini_eggs egg_beaters "
    # sweets named after honey or sugar
    "bunches pops? lozenges? graham biscuits? wafers? cones? sushi_rolls? "
    # things
    "filters? shakers? softeners? cookers? bottles bath epsom scrub")
# Only a problem next to a pantry food: fresh garlic is fine, garlic salt is not.
_ADDED = _any(
    "garlic onion celery truffle herbs? herbal lemon lime orange berry berries strawberry raspberry blueberry cherry peach mango apple apples "
    "banana pineapple pomegranate cranberry raisins? dates? maple vanilla cinnamon hazelnut mocha chai mint peppermint ginger jasmine chil[ei] "
    "jalapeno pumpkin squash coconut cucumber aloe birch chestnuts? snap spiced bbq barbecue")
_NUTS = _any("nuts? almonds? peanuts? cashews? walnuts? pecans? pistachios? seeds?")
_PASTA = _any("spinach vegg?ies? vegetables? tomato(?:es)? beets? carrots? tri_?colou?r rainbow gluten_free fresh refrigerated instant ramen oven_ready "
              "rice corn quinoa lentils? chickpeas? beans? edamame squid_ink ravioli tortellini tortelloni manicotti gnocchi")
_FRESH_ONLY = _any("frozen dried cut sliced diced chopped peeled cups? trays? platters? puree juice")


def _match_plain(items, text):
    """The listed food named here with the longest match, and the rest of the text."""
    best = None
    for i in items:
        m = i.get("classifier") and i.get("pattern") and re.search(r"\b(?:" + i["pattern"] + r")\b", text)
        if m and (not best or len(m[0]) > len(best[1][0])):
            best = i, m
    return (best[0], text[:best[1].start()] + " " + text[best[1].end():]) if best else (None, text)


# The only other words the plain name may hold; any other word may be another food.
_HARMLESS = set(
    "organic raw whole pure plain natural unflavored unflavoured unsalted unsweetened long medium short grain white brown black green loose leaf "
    "bag bags fine coarse bottled still large extra grade a aa unbleached in the of and or 100 percent 1 2 5 10 12 16 20 32 lb lbs oz g kg ml "
    "l pack ct count".split())
# More of them, for the foods whose name on the list holds the first word.
_ALSO = {
    "coffee": "decaf decaffeinated dark light roast roasted arabica ground instant beans", "tea": "orange pekoe leaves",
    "pasta": "wheat durum semolina dry dried elbow elbows angel hair thin", "flour (plain": "wheat all purpose bread cake pastry stone ground",
    "rice": "jasmine basmati dry sushi", "oat": "rolled steel cut old fashioned quick oats dry", "sugar": "powdered icing caster superfine light dark "
    "granulated cane beet confectioners turbinado cubes", "salt": "sea table kosher iodized himalayan pink flaky with iodine iodide",
    "honey": "clover wildflower orange blossom raw", "lentils": "red dry dried french", "beans": "dry dried", "peas": "dry dried yellow",
    "nuts": "nuts almonds walnuts pecans cashews", "eggs": "eggs egg their shells", "salmon": "fresh atlantic sockeye alaskan wild fillet fillets fish",
    "pepper": "ground cracked whole peppercorns", "flax": "ground golden flaxseed", "water": "sparkling spring purified drinking mineral natural",
    "seltzer": "water", "cocoa": "natural", "onion": "dried", "garlic": "dried", "olive oil": "virgin cold pressed", "fruits": "fresh",
    "pumpkin": "fresh", "pomegranate": "fresh", "corn": "yellow", "quinoa": "red dry", "farro": "dry", "molasses": "cane unsulphured"}


def _drop(item, text):
    return re.sub(r"\b(?:" + item["pattern"] + r")\b", " ", text)


def _plain_name(items, text):
    """The listed food this names, when nothing else is said but harmless words."""
    text = re.sub(r"\bno (?:added )?(?:salt|sugar)(?: added)?\b", " ", norm(text))
    # The list names no kinds: "dry black beans" are dried beans, "jasmine rice" is white rice.
    text = re.sub(r"\b(?:dry|dried|raw) (?:(?:black|white|red|pinto|kidney|navy|lima|mung|fava|adzuki|cannellini|great northern) )+beans\b", "dried beans", text)
    text = re.sub(r"\b(?:white )?(?:basmati|jasmine) rice\b", "white rice", text)
    if _LESS.sub("", re.sub(r"\b(?:bread|cake|pastry) flour\b", "flour", text)) != re.sub(r"\b(?:bread|cake|pastry) flour\b", "flour", text):
        return None
    item = _match_plain(items, text)[0]
    if not item:
        return None
    name = item["name"].lower()
    ok = _HARMLESS.union(*(v.split() for k, v in _ALSO.items() if re.search(r"\b" + re.escape(k), name)))
    return item if set(_drop(item, text).split()) <= ok else None


def is_plain(items, product, kind="", produce_items=()):
    """Is this really a food on the plain list? `kind` is the food in plain words, without the brand."""
    said, prod = norm(kind) or norm(product), _STILL_FOOD.sub(" ", norm(product))
    if _MOUTH.search(prod) or _NON_FOOD.search(prod):
        return False
    bare = lambda t: _words(re.sub(r"\b(fresh|raw|whole|organic|produce)\b", " ", t))
    fresh = [bare(n) for i in produce_items for n in [i["name"], *i["aka"]]] if re.search(r"\b(fresh|raw|produce)\b", said) else []
    item = _plain_name(items, said)
    if not item and not (bare(said) in fresh or said in ("fresh produce", "produce", "fresh vegetable", "fresh fruit") and bare(prod) in fresh):
        return False
    if not item or item["category"].startswith("Fresh"):
        if _FRESH_ONLY.search(prod):
            return False
        if bare(prod) in fresh:
            return True
        rest = " ".join(w for w in prod.split() if _singular(w) not in bare(said))
        return not _OTHER.search(_drop(item, rest) if item else rest)
    # The plain name passed; the full name must not say something else.
    name = item["name"].lower()
    rest = _CLAIMS.sub(" ", _drop(item, _LESS.sub(" ", prod)))
    for food, words in (("eggs", "eggs?"), ("salmon", "fish|seafood|salmon"), ("meal", "meal|seeds?"), ("coffee", "roasted"), ("buckwheat", "roasted"),
                        ("sugar", "icing"), ("rice", "jasmine"), ("nuts", _NUTS.pattern), ("tea", "orange pekoe"), ("syrup", "syrup")):
        if food in name:
            rest = re.sub(r"\b(?:" + words + r")\b", " ", rest)
    if _OTHER.search(rest) or _ADDED.search(rest) or _NUTS.search(rest) or re.search(r"\bin\s*$", rest):
        return False
    if "pasta" in name and _PASTA.search(prod):
        return False
    second = _match_plain(items, rest)[0]
    return not (second and re.search(r"honey|sugar|salt|molasses", name + second["name"].lower())) and not (
        "salt" in name and "pepper" in rest.split())


_MOUTH = _any(
    "mouth_?wash tooth_?paste dental_floss lip_balm lip_gloss lip_?stick chapstick (?:multi)?vitamins? supplements? medicine medication softgels? "
    "cough_(?:drops?|syrup|medicine) throat_lozenges? breath_(?:mints?|spray|strips?) chewing_gum (?:dog|cat|pet)_(?:food|treats?) tablets? "
    "capsules? pills? pain_relievers? ibuprofen antacids?")
_NON_FOOD = _any(
    "washing_up_liquid washing_powder laundry toothbrush(?:es)? sponges? (?:hand|face)_wash (?:disinfecting|cleaning)_wipes toilet_roll cling_film petroleum_jelly nail_varnish plastic_cups tissues? (?:skin|hand)_cream charcoal conditioner shampoo hair_(?:care|dye|colou?r|gel|mousse|spray|oil|mask|treatment) body_wash shower_gel (?:bar_)?soap lotion moisturi[sz]er sunscreen "
    "sunblock deodorant antiperspirant perfume cologne make_?up mascara eyeliner eye_shadow nail_polish shaving_(?:cream|gel|foam) after_?shave "
    "face_(?:wash|cleanser|cream) facial_cleanser skin_?care cosmetics? personal_care hygiene baby_wipes wet_wipes diapers? nappies tampons? "
    "sanitary_(?:pads?|napkins?) cotton_(?:balls?|swabs?|pads?) haircare beauty "
    "detergent dishwashing dishwasher_(?:pods?|tablets?) fabric_softener bleach disinfectant "
    "(?:all_purpose|surface|glass|floor|bathroom|kitchen|household|toilet)_cleaner toilet_(?:bowl|paper) cleaning_products? household_products? "
    "paper_towels? facial_tissue (?:trash|garbage)_bags? alumini?um_foil plastic_wrap parchment_paper wax_paper candles? batteries light_bulbs? "
    "cat_litter air_freshener insecticide pesticide hand_saniti[sz]er rubbing_alcohol hydrogen_peroxide "
    "cetyl_alcohol stearyl_alcohol cetearyl_alcohol dimethicone sodium_laureth_sulfate sodium_lauryl_sulfate cocamidopropyl_betaine "
    "phenoxyethanol methylchloroisothiazolinone methylisothiazolinone behentrimonium amodimethicone polyquaternium")
# Foods that hold one of those words.
_STILL_FOOD = _any("american_beauty dough_conditioners? vitamin(?:_[a-e]\\d*)*_(?:whole_)?(?:milk|water)")


_PET = _any("(?:dog|cat|pet)_(?:food|treats?)")
_NOT_EATEN = _any("flavou?red (?:shea|cocoa)_butter filters? softeners? bath scrub gummy gummies powder drinks? "
                  "(?:multi)?vitamins? supplements?")
_MORE_FOOD = _any("coffee tea espresso rice pasta beans sushi franks? bologna pastrami albacore loaf")


def not_food(items, product, kind=""):
    """"non-food", "mouth" (not a food, but it goes in the mouth or is swallowed; also pet food) or "". `kind` decides when given."""
    t = _STILL_FOOD.sub(" ", norm(kind) or norm(product))
    if _PET.search(t):
        return "mouth"
    rest = t
    for i in items:
        if not i.get("classifier") and i["category"].startswith("Kitchen"):
            rest = _drop(i, rest)
    listed = rest != t
    house = _NON_FOOD.sub(" ", rest)
    mouth = _MOUTH.sub(" ", house)
    left = _NOT_EATEN.sub(" ", mouth)
    if _OTHER.search(left) or _MORE_FOOD.search(left) or _match_plain(items, left)[0]:
        return ""
    return "mouth" if mouth != house else "non-food" if listed or house != rest else ""


# ---------- E-numbers ----------

_CODE = re.compile(r"\b(?:INS[\s-]?|E[\s-]?)(\d{3,4})([A-F])?\b", re.A)
_BARE = re.compile(r"\b(\d{3,4})([A-F])?\b", re.A)
_IN_LIST = re.compile(r"(?:\b(?:INS|E)[\s-]*)?(?<!\d)(\d{3,4})([A-F])?\b", re.A)
_CODE_LIST = re.compile(r"(?:(?:\b(?:INS|E)[\s-]*)?\d{3,4}[A-F]?\b(?:[\s,;/+&()-]|\bAND\b)*)+", re.A)
_FDC = re.compile(r"\bF?D\s*(?:&|and)\s*C\b", re.I | re.A)  # synthetic dyes; none is in the guide


def e_code(q):
    t = re.sub(r"^INS[\s-]*", "", str(q or "").upper().strip())
    t = re.sub(r"[\s.,;:()]", "", re.sub(r"^E[\s-]+(?=\d)", "E", t))
    m = re.fullmatch(r"E?(\d{3,4})([A-F])?", t, re.A)
    return "E" + m[1] + (m[2] or "").lower() if m else ""


def codes(raw):
    if _CODE_LIST.fullmatch(raw.upper()):                       # "E120, 471": the E is said once for the whole list
        return ["E" + m[1] + (m[2] or "") for m in _IN_LIST.finditer(raw.upper())]
    hits = [m[0] for m in _CODE.finditer(raw.upper())]
    if not hits and re.fullmatch(r"[\dA-Fa-f\s,;/+&()-]+", raw, re.A) and re.search(r"\d{3,4}", raw):
        hits = [m[0] for m in _BARE.finditer(raw.upper())]
    return hits


def e_numbers(items, q):
    raw = str(q or "").strip()
    if not raw:
        return []
    hits = codes(raw)
    if len(hits) > 1 and _CODE_LIST.fullmatch(raw.upper()):
        return list({i["code"]: i for h in hits for i in e_numbers(items, h)}.values())
    if hits:
        rest = raw.upper()
        for h in hits:
            rest = rest.replace(h, " ", 1)
        words = bool(re.search(r"[A-Z]{3,}", re.sub(r"\bINS\b", " ", rest)))
        if len(hits) > 1 or words:
            found = [i for h in hits for i in e_numbers(items, h)] + (e_numbers(items, rest.lower()) if words else [])
            return list({i["code"]: i for i in found}.values())
    code = e_code(raw) or (e_code(hits[0]) if hits else "")
    if code:
        return [i for i in items if i["code"].startswith(code) and re.fullmatch(r"[a-f]?", i["code"][len(code):])]
    frag = re.sub(r"[\s-]", "", re.sub(r"^INS[\s-]*", "", raw.upper()))
    if re.fullmatch(r"E?\d{1,2}", frag, re.A):
        return [i for i in items if i["code"].startswith("E" + re.sub("^E", "", frag))]
    if _FDC.search(raw):
        return []
    # A word with a digit is a dye or type number: "red 40" is not "natural red 4".
    words = [w for w in re.split(r"[^a-z0-9]+", raw.lower())
             if re.search(r"\d", w) or len(w) > 2 and w not in ("the", "and", "for", "kosher")]
    if not words:
        return []

    def has(i, w):
        own = re.split(r"[^a-z0-9]+", (i["code"] + " " + i["name"] + " " + (i.get("aliases") or "")).lower())
        return w in own if re.search(r"\d", w) else any(t.startswith(w) for t in own)

    return [i for i in items if all(has(i, w) for w in words)]


def e_missing(items, q):
    """Codes that were asked about but are not in the guide. That is not a ruling either way."""
    return [c for c in dict.fromkeys(e_code(h) for h in codes(str(q or "").strip()))
            if c and not e_numbers(items, c)]


# ---------- Kof-K Pas Yisroel ----------

def _company(v):
    v = re.sub(r"[’']", "", str(v or "").lower()).replace("&", " and ")
    return " " + re.sub(r"[^a-z0-9]+", " ", v).strip() + " "


def _one(v):
    """The same with every word in the singular: pitas, pastries and cookies are what the list calls pita, pastry and cookie."""
    return " " + " ".join(re.sub("ie$", "y", re.sub("(?<!s)s$", "", w)) for w in _company(v).split()) + " "


def pas_yisroel(companies, product, maker="", label=""):
    """What the Kof-K list says about this product. Only for a package that carries the Kof-K seal."""
    prod, one = _company(product), _one(product)
    of = lambda said: next((c for c in companies if any(_company(a) in _company(said) for a in [c["company"]] + (c.get("aliases") or []))), None)
    # "H&S" and "Schmidt" as the maker of a bakery item are H&S Bakery and Schmidt Baking.
    short = lambda c: re.sub(" (?:bakery|baking) $", " ", _company(c["company"]))
    hit = (maker and (of(maker) or next((c for c in companies if short(c) not in (_company(c["company"]), " orthodox ")
                                         and _company(maker).startswith(short(c))), None))) or of(" ".join(x for x in (product, maker, label) if x))
    if not hit:
        return ""
    src, name, rule = "Kof-K Pas Yisroel list (kof-k.org/pas-yisroel-list, retrieved Dec 20, 2026)", hit["company"], hit["rule"]

    def has(words):
        return any(_one(w) in one for w in words or [])

    if rule == "lot-code":
        return (f'Pas Yisroel: only when "{hit["lotCode"]}" appears in the lot code — {name}, per the {src}; check the lot '
                "code on this package")
    if rule == "select-items":
        return f"Pas Yisroel: select items only — {name}; contact the Kof-K office to confirm this item ({src})"
    if rule == "bread-rolls-only":
        prod, one = re.sub(" english muffins? ", " ", prod), one.replace(" english muffin ", " ")      # no sweet muffin
        if has(hit.get("notCertified")):
            return (f"Pas Yisroel: not covered — {name} pastry/sweet goods are NOT certified Kosher by the Kof-K per the "
                    f"{src}; check this package carefully")
        if has(hit.get("notPas")):
            return f"NOT pas Yisroel — {name} bagels are certified Kosher but are not Pas Yisroel per the {src}"
        if re.search(r"\b(breads?|rolls?|buns?|loaf|loaves|challahs?|challot|challos)\b", prod):
            return f"Pas Yisroel ({src}: {name} — bread and rolls only)"
        return (f"Pas Yisroel: not stated — {name} is listed for bread and rolls only ({src}); check if this product is in "
                "that scope")
    if rule == "all-except" and has(hit.get("except")):
        return f"NOT pas Yisroel — {name} exception on the {src}: {hit['note']}"
    if rule in ("all", "all-except"):
        return f"Pas Yisroel ({src}: {name} — {hit['note']})"
    return ""


# ---------- past answers and marks that are not kosher symbols ----------

def lookup(rows, q, fields, limit=8):
    """Rows holding every word of the question, those with it in the first field first."""
    words = [w for w in norm(q).split(" ") if w and w not in _PLAIN_SKIP]
    if not words:
        return []
    out = []
    for r in rows:
        first, all_text = norm(r.get(fields[0])), norm(" ".join(str(r.get(f) or "") for f in fields))
        if all(_hit(w, all_text) for w in words):
            out.append((-(first == " ".join(words)), -sum(_hit(w, first) for w in words), len(first), r))
    out.sort(key=lambda x: x[:3])
    return [r for *_, r in out[:limit]]
