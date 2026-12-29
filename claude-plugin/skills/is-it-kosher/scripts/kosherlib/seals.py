"""From what was read on a package to an answer. Claude reads; every decision is made here."""
import re
import unicodedata

from .catalog import HEBREW, MARKS, SHAPES, fold, norm, split_status


def clean(raw):
    """One reading of one seal in a fixed shape. Anything unexpected becomes "not sure", never a guess."""
    raw = raw if isinstance(raw, dict) else {}
    text = lambda k, n: re.sub("[\x00-\x1f\u202a-\u202e\u2066-\u2069]", " ", str(raw.get(k) or ""))[:n]
    name, s1 = split_status(text("name", 300))
    hebrew, s2 = split_status(text("hebrew", 300))
    shape = str(raw.get("shape") or "other").lower()
    marks = raw.get("marks") or []
    marks = [marks] if isinstance(marks, str) else marks if isinstance(marks, list) else ["other"]
    star = raw.get("star_points", 0)
    letters = re.sub("[^A-Z]", "", text("letters", 40).upper())
    if not name and hebrew and not HEBREW.search(hebrew):
        name, hebrew = hebrew, ""               # put in the wrong field
    if not letters and re.fullmatch("[A-Za-z]{1,3}", name):
        letters, name = name.upper(), ""        # letters, not a name
    if len(letters) > 6:                        # a whole name, not a code
        name, letters = (name + " " + text("letters", 40)).strip(), ""
    return {"letters": letters, "shape": shape if shape in SHAPES else "other",
            "marks": list(dict.fromkeys(m if m in MARKS else "other" for m in map(str, marks) if m)),
            "star_points": star if star in (0, 5, 6) else 0 if star is None else -1,
            "name": name, "hebrew": hebrew, "beside": text("beside", 80).strip(),
            "status": " · ".join(dict.fromkeys([x for x in [text("status_words", 200).strip(), *s1, *s2] if x])),
            "registered": bool(raw.get("registered"))}


def identify(cat, r):
    """Which agencies this one reading can be, and whether it is sure of one. "fits" holds those whose real seal is printed so."""
    real = cat.printed(r)
    fits = [] if r["registered"] else [k for kind in ("named", "bare", "partly") for k in real[kind]]
    return dict(who_it_is(cat, r, real), fits=list(dict.fromkeys(fits)))


def who_it_is(cat, r, real):
    """By the names on record, then by how the real seals are printed. "beside": real seals it could be mistaken for."""
    out = by_name(cat, r)
    union = lambda *lists: list(dict.fromkeys(k for ids in lists for k in ids))
    if r["registered"]:
        return dict(out, sure=False, beside=[])
    named = [k for i, k in enumerate(real["named"]) if not cat.twins(k) & set(real["named"][:i])]
    telling = {t for t in cat.telling(norm(r["name"] + " " + r["hebrew"])) if not t.isdigit()}
    rivals = [k for k in (cat.family(r["letters"]) if r["letters"] else cat.words_of)
              if named and k != named[0] and k not in cat.twins(named[0]) and telling <= cat.words_of[k]]
    exact = lambda k: len(telling & (cat.words_of[k] | {w for s in cat.seals if s["id"] == k for w in s["telling"]}))
    rivals += [k for k in out["ids"] if named and k != named[0] and exact(k) >= exact(named[0]) and k not in cat.twins(named[0])]
    if len(named) == 1 and not rivals and not (out["sure"] and out["ids"] != named):    # the wording of one real seal
        beside = [k for k in union(out["ids"], real["bare"], real["partly"]) if k != named[0] and k not in cat.twins(named[0])]
        return {"sure": True, "ids": named, "beside": beside, "spelled": out.get("spelled") and out["ids"] == named}
    if not out["sure"] and not named and len(real["bare"]) == 1 and real.get("sure") == real["bare"]:
        return {"sure": True, "ids": real["bare"], "beside": [k for k in union(real["partly"], out["ids"]) if k != real["bare"][0]]}
    if out["sure"] and named in ([], out["ids"]):
        return dict(out, beside=[k for k in union(real["bare"], real["partly"]) if k not in out["ids"]], bare=[
            k for k in real["bare"] if k not in out["ids"]])
    return dict(out, sure=False, beside=[], ids=union(named, real["bare"], out["ids"], real["partly"] if len(out["ids"]) < 8 else []))


def by_name(cat, r):
    """The same from the recorded names and look-alike letters alone."""
    wording = (r["name"] + " " + r["hebrew"]).strip()
    named = cat.named(wording)
    sure, lettered = cat.lettered(r["letters"], r["shape"], r["star_points"], r["marks"]) if r["letters"] else (False, [])
    extra = re.sub(r"\bכשר\b", "", r["hebrew"]).strip()     # "kosher" names nobody
    if r["registered"] or (extra and r["letters"] in ("K", "OK", "KP", "OKP", "U", "OU")):
        sure = False                            # ® is not a seal; these seals have no Hebrew in them
    out = {"sure": False, "ids": []}
    union = lambda *lists: list(dict.fromkeys(k for ids in lists for k in ids))
    if len(named) == 1:
        key, (others, doubtful) = next(iter(named.items()))
        doubts = union(cat.strangers(key, wording), others, [key] if doubtful or cat.foreign(key, wording) else [])
        if r["letters"]:
            # The name must belong to the letters in this outline, or to letters the agency writes itself.
            own = any(re.sub("[^A-Z]", "", n.upper()) == r["letters"] for n in cat.agencies[key]["names"])
            if key in lettered:
                doubts = doubts if sure and not cat.strangers(key, wording) else union(lettered, doubts)
                doubts = [] if sure and lettered == [key] and not cat.strangers(key, wording) else doubts
            elif r["letters"] in cat.lookalikes or not own:
                doubts = union(lettered, doubts, [key])
        else:
            outline = cat.outlined(r["shape"], r["star_points"], r["marks"])
            if outline is not None and key not in outline:
                doubts = union(doubts, [key])
        out.update(sure=not doubts, ids=union([key], doubts), spelled=" " in norm(wording) and len(norm(wording)) >= 10)
    elif named:
        both = [b for b in named if b in lettered]
        out.update(ids=union(both, named))
    elif lettered:
        # Letters alone, but the seal also names someone we do not know: not sure.
        telling = [t for t in cat.telling(norm(wording)) if not t.isdigit() and t not in ("laitier", "lacteo")]
        stray = [t for t in telling if len(t) >= 3 and t != fold(r["letters"].lower())
                 and not all(t in cat.words_of[b] for b in lettered)]
        odd = r["shape"] in ("triangle", "star") and wording and len(r["letters"]) > 1
        out.update(sure=sure and not stray and not odd and cat.drawn(lettered[0], r), ids=lettered)
    else:
        out.update(ids=cat.resembling(wording))
    return out


def hebrew_seal(r):
    he, la = len(HEBREW.findall(r["hebrew"] + r["name"])), len(re.findall("[A-Za-z]", r["name"] + r["letters"]))
    return (he >= 4 and he >= la and r["letters"] not in ("U", "OU", "OK")) or (he >= 2 and not r["letters"] and not la)


def same_wording(a, b):
    a, b = ({fold(t) for t in norm(r["hebrew"] or r["name"]).split()} for r in (a, b))
    return bool(a) and (a == b or len([t for t in a & b if len(t) >= 3]) >= 2)


def compare_reads(cat, first, second):
    """One agency only when both readings are sure of the same one."""
    a, b = identify(cat, first), identify(cat, second)
    ids = [x for x in a["ids"] if x in b["ids"]] + [x for x in a["ids"] + b["ids"] if x not in a["ids"] or x not in b["ids"]]
    out = {"sure": False, "ids": list(dict.fromkeys(ids))}
    if a["sure"] and b["sure"] and a["ids"] == b["ids"]:
        hebrew = hebrew_seal(first) or hebrew_seal(second)
        out["sure"] = not hebrew or same_wording(first, second)
        out["spelled"] = bool(a.get("spelled") and b.get("spelled")) and not hebrew
    out["fits"] = [k for k in a["fits"] if k in b["fits"]]
    for k in ("beside", "bare"):
        out[k] = [x for x in dict.fromkeys([*a.get(k, []), *b.get(k, [])]) if x not in out["ids"]]
    return out


_HERBS = "(?:parsley|cilantro|coriander|dill|mint|basil|spinach)"
_HERBS_HE = "(?:תרד|כוסברה|פטרוזיליה|שמיר|נענע|בזיליקום)"
_GREENS = (r"leafy|lettuce|\bkale\b|arugula|\brocket(?: leaves| salad)?(?= ?(?:$|·))|herb mix|\b(?:salad|spring|mixed|baby|collard|mustard|beet|turnip) (?:greens|leaves)\b|\bcollards\b|\bromaine\b|"
           r"\b(?:bagged|garden|green|caesar|chopped|leaf) salad\b|\bcabbage\b|"
           r"\bchard\b|\b(?:bok|pak) cho[iy]\b|watercress|\bendives?\b|escarole|radicchio|mesclun|\bmache\b|"
           r"\b(?:fresh|baby|frozen|chopped|bunch(?:es)? of) (?:\w+ )?" + _HERBS + r"\b|\b" + _HERBS + r" (?:bunch|leaves)\b|\bfresh herbs\b|"
           r"(?:^|· ?)" + _HERBS + r" ?(?:$|·)|"             # the food itself, and no dill chips or spinach crackers
           r"ירק עלים|ירוקים|\bחסה\b|\bרוקט\b|\bקייל\b|\bכרוב\b|עלי (?:בייבי|" + _HERBS_HE + r")|סלט (?:ירוק|עלים)|" + _HERBS_HE + r" (?:טרי|קפוא|שטוף|ארוז)|"
           r"(?:^|· ?)" + _HERBS_HE + r" ?(?:$|·)")
_DATE_SPREADS = r"\bdates?[ -]+(?:spreads?|paste|syrup|honey)\b|\bsilan\b|ממרח תמרים|סילאן"
_NOT_MEHADRIN = r"\b(?:not|non|no|isn't|without)(?:[ -]+\w+)?[ -]+mehadrin\b|\b(?:לא|אינו|אינה|איננו|איננה|ללא|בלי)(?: [א-ת]+)?? ל?מהדרין"


def covers(agency, product_text, seal_text):
    """Does the recommendation cover this product?"""
    basis = agency["basis"]
    if any(not b.startswith("kosharot") for b in basis):
        return True
    limits, text = agency.get("limits", []), plain_text(product_text + " · " + seal_text)
    if "leafy-greens" in limits and re.search(_GREENS, text) or "date-spreads" in limits and re.search(_DATE_SPREADS, text):
        return False
    if "kosharot-blanket" in basis:
        return True
    return "kosharot-mehadrin" in basis and bool(
        re.search("mehadrin", agency["name"], re.I) or re.search("מהדרין|mehadrin", re.sub(_NOT_MEHADRIN, " ", text)))


MILK = "“Pareve” printed alongside a dairy allergen line — ask a rabbi before relying."
# These patterns are all lower case, with no look-behind and no letter ranges, so that they also work in JavaScript.
_REST = r"(?:(?!\b(?:contains?|contient|allergens?|allergenes?|ingredients?|ingr|רכיבים|אלרגנים|מכיל)\b)[^.;·)])*"      # to the end of the sentence
_FOOD = (r"(?:dairy|meat|milk|whey|casein(?:ate)?|lactose|cheese|cream|butter|eggs?|(?:tree )?nuts?|peanuts?|soy|gluten|wheat|fish|"
         r"sesame|sugar|animal)(?: (?:products?|ingredients?|powder|solids|proteins?|derivatives))?")
_FOODS = _FOOD + r"\b(?:(?:, ?| )(?:(?:or|and|nor) )?" + _FOOD + r"\b)*"
_FOOD_HE = r"(?:(?:אבקת|מוצרי|רכיבי|חלבוני?) )?ו?(?:חלבי?|בשרי?|לקטוז|ביצים|גלוטן|סויה|אגוזים|בוטנים|סוכר|חמאה|גבינה|שמנת)\b"
_MILKY = r"(?:(?:whipped|whipping|sour|mozzarella|cheddar|parmesan) )?(?:milk|butter|cream cheese|cream|cheese|yogh?urt|dairy)"
# Wording that names dairy or meat and is no evidence of it, in this order.
NO_EVIDENCE = (
    r"\b(?:may|might|could|can) (?:also )?contain\b" + _REST, r"\bpeut contenir\b" + _REST, r"\b(?:traces|trace amounts) (?:of|de)\b" + _REST,
    r"\b(?:made|manufactured|processed|produced|packed|packaged|prepared)\b[^.;·]{0,60}?\b(?:facility|equipment|plant|lines?|"
    r"machinery|factory)\b" + _REST, r"\b(?:shared|same|common|dairy|meat) (?:equipment|facility|machinery|lines?)\b" + _REST,
    r"\b(?:עלול|עלולה|עלולים|עשוי|עשויה|יתכן|ייתכן) (?:להכיל|ומכיל|שמכיל)" + _REST, r"\b(?:עקבות|שאריות)\b" + _REST,
    r"\b(?:מיוצר|מיוצרת|יוצר|נארז|נארזת)\b[^.;·]{0,60}?\b[בהל]?(?:מפעל|קו|ציוד|מתקן)\b" + _REST,
    r"\b(?:directions?|instructions?|preparation|to prepare|serving suggestions?)\b" + _REST,
    r"\b(?:serve|served|enjoy|goes|great|perfect|delicious|ideal|adds flavou?r)(?: \w+){0,3}? (?:with|after|before|in|on|over|to)\b" + _REST,
    r"\b(?:stir|mix|add|pour|whisk|blend|combine|dissolve)\b[^.;·,]{0,40}?\b(?:" + _MILKY + r"|(?:ground |minced |cooked )?meat)\b",
    r"\bmeats?[ -]*(?:made )?from (?:plants|vegetables|soya?|peas?)\b|\bplant[ -]based (?:\w+ ){0,2}meats?\b", r"\b(?:not|never)(?: \w+)? from " + _FOODS,
    r"\b(?:non[ -]*dairy|(?:dairy|milk)[ -]*free|vegan|plant[ -]based|coconut) (?:\w+ )?" + _MILKY + r"\b(?: " + _MILKY + r"\b)?",
    r"\bnon[ -]*(?:dairy|meat)\b", r"\bdairy (?:and|&) \w+[ -]free\b",
    r"\b(?:dairy|milk|lactose|casein|whey|cheese|cream|butter|meat)[ -]*(?:free\b|less\b)",
    r"\b(?:contains? no|(?:not|[a-z]+n't) contain(?:ing)?|without|free of|free from):?(?: (?:any|added|real|a))* " + _FOODS,
    r"\b(?:no|not|zero|neither)(?: (?:any|added|real|a|containing))* " + _FOOD + r"\b(?: (?:or|and|nor) " + _FOOD + r"\b)*",
    r"\b(?:ללא|לא|אינו|אינה|נטול|נטולת|בלי|אין)(?: (?:מכיל|מכילה|תוספת|בו|בה))* " + _FOOD_HE + "(?:(?:, ?| )" + _FOOD_HE + ")*",
    r"\b(?:sans|pas de) (?:lait|lactose|produits laitiers)\b|\blaits? (?:de |d')?(?:coco|soja|soya|riz|avoine|amandes?|cajou)\b|"
    r"\bbeurre (?:de |d')?(?:cacao|arachides?|karite|amandes?)\b",
    r"\b(?:coconut|almond|soya?|oat|rice|cashew|hazelnut|hemp|pea|macadamia|walnut|pistachio|flax|peanut|cocoa|cacao|shea|apple|"
    r"nut|seed|sunflower|sesame|pumpkin|mango|banana|quinoa|pecan|chickpea|cookie|vegan|vegetable|plant(?:[ -]based)?|imitation)[ -]*(?:seed )?"
    r"(?:" + _MILKY + r"|meat)s?\b(?: powder)?", r"\b(?:vegetarian|veggie|mock|faux|fake) meats?\b",
    r"\bmeat(?:,? ?(?:and|or|&|,) ?\w+)*[ -]*(?:substitutes?|alternatives?|analogues?|replacements?|replacers?|tenderi[sz]ers?|seasonings?|rubs?|marinades?)\b",
    r"\bfor (?:(?:both|all|your|any|use|with|on|red|grilling|\w+ (?:and|or|&)|\w+,) )*(?:meats?|dairy)\b(?:,? (?:and |or |& )?(?:meats?|dairy|poultry|fish)\b)*",
    r"\b(?:meat|dairy) (?:and|or|&) (?:dairy|meat) (?:meals?|dishes|foods?)\b|\bלארוח(?:ה|ות)(?: \w+){1,2}",
    r"\b(?:(?:eat|eaten|consumed?)(?: \w+){0,2}? with|(?:sprinkle|rub|brush)(?: \w+){0,2}? (?:on|over|onto)|(?:looks|tastes) like|tenderi[sz]es|"
    r"alternative to|replaces|instead of|than|as much \w+ as)(?: dairy)? (?:meats?|dairy|milk|butter)\b(?: (?:or|and) (?:meat|dairy|milk)\b)?",
    r"\b" + _MILKY + r"[ -]*(?:substitutes?|alternatives?|replacements?|replacers?)\b",
    r"\bcream of (?:tartar|coconut|wheat|rice)\b|\bcream[ -](?:soda|crackers?|fillings?|style)\b|\bbutter (?:beans?|lettuce)\b|\bmilk thistle\b",
    r"\b(?:milk|butter|cream|cheese)(?: (?:and|&) \w+)? flavou?r(?:s|ed|ing)?\b",
    r"\bתחלי(?:ף|פי) חלב\b|\b(?:חלב|חמאת|קרם|שמנת|משקה) (?:קוקוס|שקדים|סויה|שיבולת שועל|אורז|קשיו|אגוזים|בוטנים|קקאו|שומשום|צמחית?)\b")
NOT_PAREVE = r"\b(?:non|not|no)[ -]*(?:pareve|parve|parev)\b|\b(?:לא|אינו|אינה) פרווה"
PAREVE = r"\b(?:pareve|parve|parev)\b|פרווה"
DAIRY_SAID = r"\b(?:dairy|chalav|cholov)\b|חלבי|\b(?:ou|ok|crc|cor|kof-k|star-k|kosher)-d\b|\bkosher d\b"
MEAT_SAID = r"\b(?:meat|glatt|fleishig)\b|בשרי"
LISTED = (r"\b(?:contains?|contient|allergens?|allergenes?|allergy (?:advice|information)|ingredients?|ingr|made with|ה?מ?רכיבים|"
          r"אלרגנים|מכיל(?:ה|ים)?)\b((?:(?!\.(?: |$))[^·])*)")
DAIRY = (r"\b(?:milk|milkfat|whey|casein|caseinates?|lactose|buttermilk|butterfat|butter ?oil|cheeses?|cream|butter|yogh?urt|ghee|"
         r"parmesan|romano|mozzarella|cheddar|ricotta|lactalbumin|lait|lactoserum|caseine|beurre|fromages?|creme fraiche)\b|\b[וה]?(?:חלב|לקטוז|קזאין|קזאינט|קזאינאט|חמאה|חמאת|יוגורט|שמנת|גבינה|גבינות)\b")


def plain_text(text):
    """Lower case, one space between words, no accents or vowel points; "no. 5" is a number and not a "no"."""
    text = re.sub("[\u0300-\u036f\u0591-\u05bd\u05bf-\u05c7]", "", unicodedata.normalize("NFD", text)).replace("’", "'").replace("\u05be", " ").lower()
    text = re.sub(r"\bno\.? ?(?=\d)", "number ", re.sub(r"\s+", " ", re.sub("[\u200b-\u200f\u2060\ufeff]", "", text)))
    text = re.sub(r"\bnot ?[:(/|\"“—–]+ ?", "not ", text)          # "NOT / KOSHER FOR PASSOVER": a line break or a bracket ends nothing
    text = re.sub(r"\b(vit|st|fl|oz|incl|approx|min|max)\. ", r"\1 ", text)
    return re.sub(r"\b(that|which) (?:also )?contains?\b", r"\1 has", text)


def dairy_and_meat(text):
    """What the wording is evidence of: (dairy, meat, pareve, milk among the ingredients or allergens)."""
    text = plain_text(text)
    pareve = bool(re.search(PAREVE, re.sub(NOT_PAREVE, " ", text)))
    for rx in NO_EVIDENCE:
        text = re.sub(rx, " , ", text)
    return (bool(re.search(DAIRY_SAID, text)), bool(re.search(MEAT_SAID, text)), pareve,
            bool(re.search(r"אבקת חלב\b", text) or any(re.search(DAIRY, m[1]) for m in re.finditer(LISTED, text))))


NOT_VALID = "the package says that the symbol or its certification is not valid"
_AGENCY = r"(?:o\.?u\b|orthodox union|ok\b|star[ -]?[kd]\b|kof[ -]?k\b|crc\b|cor\b|klbd\b)"
_NOT_KOSHER = (
    r"\b(?:not|never|no longer|(?:is|are|was|were)n't|cannot be)(?: (?:a|an|the|be|been|being|now|currently|presently|yet|longer|considered|certified|"
    r"approved|under|as|any|rabbinically|supervised|officially|actually|necessarily))* kosher\b(?![ -](?:for|on|l'|le|li)\b)|"
    r"\bnon[- ]kosher\b|\b(?:no|without|lacks) (?:any |a |valid )?kosher (?:certification|supervision|approval|status|symbol|hechsher)\b|"
    r"\b(?:לא|אינו|אינה|אינם|אינן|איננו|איננה)(?: (?:מוצר|מאושר|מאושרת|כרגע|כיום|עוד|יותר))* כ?כשר(?:ה|ים|ות)?(?! ?לפסח)(?![א-ת])|"
    r"\b(?:ללא|בלי|אין)(?: (?:למוצר|לו|כל|שום))* (?:תעודת |השגחת |הכשר )?(?:כשרות|הכשר|השגחה)\b")
_INVALID = (
    r"\b(?:symbol|hechsher|logo|kosher|certification|" + _AGENCY + r") (?:on (?:this|the) \w+ )?(?:\w+ ){0,3}?(?:in error|by mistake|mistakenly|erroneously|without (?:authorization|permission))\b|"
    r"\bunauthori[sz]ed (?:use of |kosher |" + _AGENCY + r" ?)|\b(?:certification|supervision|hechsher|hashgacha) (?:has been |have been |was |is )?"
    r"(?:revoked|withdrawn|terminated|cancell?ed|discontinued|removed|no longer valid)\b|\b(?:not|no longer) (?:\w+ly )?(?:(?:kosher )?(?:certified|supervised|endorsed) by (?:the )?" + _AGENCY
    + r"|(?:under )?(?:the )?" + _AGENCY + r" (?:kosher )?(?:certified|supervised|certification|supervision)|under (?:the )?supervision of (?:the )?" + _AGENCY + r")(?! for\b)")


def marked(read):
    """Dairy, meat or pareve: what one reading saw beside the seal. Empty when it saw none of them."""
    beside = read["beside"].strip().upper()
    dairy, meat, pareve, _ = dairy_and_meat(" · ".join((read["beside"], read["status"])))
    return {k for k, v in (("dairy", dairy or beside in ("D", "DE", "D-P", "DP")), ("meat", meat or beside in ("MEAT", "GLATT", "M")), ("pareve", pareve)) if v}


def says_ou_p(label):
    """Whether the label shows an OU-P, and does not only ask for one, look for one or say that there is none."""
    return any(re.search(r"\bo\.?u\.?-p\b", part) and not re.search(
        r"\b(?:no|not|non|without|only|if|when|where|unless|until|look|see|buy|with|bearing|requires?|required|needs?|must|our|other|missing|in error)\b|n't\b", part)
        for part in re.split(r"[.;·\n]", plain_text(label)))


def conflicts(label, seals, passover):
    """Wording on the package that contradicts itself."""
    text = " · ".join([label] + [x for r in seals for x in (r["beside"], r["status"], r["name"], r["hebrew"]) if x])
    beside = {r["beside"].strip().upper() for r in seals}
    dairy, meat, pareve, milk = dairy_and_meat(text)
    text = plain_text(text)
    has = lambda rx, said=text: bool(re.search(rx, said))
    dairy, meat = dairy or bool(beside & {"D", "D-P", "DP"}), meat or bool(beside & {"MEAT", "GLATT", "M"})
    out, notes = [], []
    if has(_NOT_KOSHER, re.sub(r"\b(?:no|not|never|without|free of|free from|zero|[a-z]+n't)(?: \w+){0,4}? non[- ]kosher\b", " ", text)):
        out.append("the package says it is not kosher")
    if has(_INVALID):
        out.append(NOT_VALID)
    if dairy and meat:
        out.append("the package is marked both dairy and meat")
    if pareve and (dairy or meat):
        out.append("the package is marked pareve and also %s" % ("dairy" if dairy else "meat"))
    if pareve and milk and not dairy:
        out.append(MILK)
    raw = r"\b(?:not|non|no)[- ]*mevushal\b|\b(?:לא|אינו|אינה|בלתי) מבושל"
    if has(raw) and has(r"\bmevushal\b|מבושל", re.sub(raw, " ", text)):
        out.append("the package says both mevushal and not mevushal")
    if passover_words(text)["not"]:
        (out if passover else notes).append("the package says it is not for Passover")
    if has(r"\b(?:cholov|chalav|chalev)[\s-]+stam\b"):
        notes.append("the package says cholov stam")
    return out, notes


_KITNIYOT = r"kitniy?o[ts]\b"
_KITNIYOT_HE = "קי?טניו?ת"
NO_KITNIYOT = (
    r"\b(?:no|non|not|without|free of|free from|not contain|n't contain)(?:,?[ -](?:any|added|contain|containing|consume|eat|use|cha?o?metz|gebrokts|or|and|nor))*[ -]"
    + _KITNIYOT + r"|\b" + _KITNIYOT + r"[ -]*free\b|\bו?(?:לא|ללא|בלי|אין|אינו|אינה|נטול|נטולת)(?: ו?(?:מכיל|מכילה|בו|בה|חשש|תוספת|שרויה|חמץ))* ו?" + _KITNIYOT_HE)


def kitniyot(text, passover=False):
    """Whether the label says that this is for people who eat kitniyot."""
    text = re.sub(NO_KITNIYOT, " , ", plain_text(text))
    # The OU prints "OU Kitniyot: Acceptable for those who consume kitniyot on Passover". It matters only then.
    if passover and re.search(r"\bO\.?U\.?[ -]*" + _KITNIYOT + r"|\b(?:consume|eat|use) " + _KITNIYOT + r"|\bpassover ?[(:,–—-]+ ?" + _KITNIYOT, text, re.I):
        return True
    return bool(re.search(r"(?:לאוכלי|מכילה?) (?:" + _KITNIYOT_HE + r"|לי?פתית|קנולה)|"
                          r"\b(?:for|contains) " + _KITNIYOT + r"|\b" + _KITNIYOT + r" eaters\b", text, re.I))


# Only these words may stand between "not" and "Passover": any other word means that the "no" is about something else.
_PESACH = r"(?:l'? ?|le[ -]?|li[ -]?)?(?:passover|pesach|pessa'?[hc]h?|paques?)\b"
NOT_PASSOVER = (
    r"\b(?:(?:not(?! only\b)|n0t|n o t|no|non|pas|never|without|cannot|can'?t|(?:is|are|was|were|does|do|has|have|should|must)n'?t|unsuitable|unfit|"
    r"forbidden|prohibited)(?:[ -]+(?:longer|yet|certified|approved|endorsed|suitable|intended|meant|valid|acceptable|appropriate|"
    r"recommended|permitted|allowed|supervised|considered|kosher|cacher|cachere|kascher|casher|for|pour|as|use|used|using|eat|eaten|"
    r"consume|consumed|consumption|only|or|at|over|kasher|a|an|the|la|to|be|been|it|is|this|product|on|during|in|by|under|holiday|week|of|include|includes|"
    r"currently|presently|specifically|officially|formally|independently|necessarily|actually|generally|normally|fully|properly|otherwise|always|also|even|"
    r"now|present|time|moment|any|circumstances|fact|way|means|actuellement|certifie|certifiee|approuve|adapte|convient|"
    r"including|cover|supervision|certification|ou|ok|cor|crc|star|kof|k|orthodox|union|rabbinate))*|"
    r"(?:except|excluding|excludes|excl\.?|other than|apart from|sauf|excepte|with the exception of)(?: (?:for|on|during|the|use|pour|à|la))*)[ -]+" + _PESACH
    + r"|\b(?:passover|pesach) (?:use )?(?:is )?(?:not included|excluded)\b|\bfor (?:passover|pesach) ?[:?-] ?not?(?= ?(?:[.,;·]|$))",
    r"(?:\b[וש]?(?:לא|בלתי|אינו|אינה|אינם|איננו|איננה|ללא|אין|בלי|אסור|אסורה)(?: (?:מאושר|מאושרת|מיועד|מיועדת|מתאים|מתאימה|ככשר|כשר|כשרה|כשרים|"
    r"כשרות|בכשרות|בחזקת|המוצר|מוצר|במוצר|זה|כולל|כוללת|לשימוש|להשתמש|לאכילה|לאכול|לצריכה|גם|בימי|לימי|ימי|בחג|לחג|חג|"
    r"כרגע|כיום|כעת|עדיין|עוד|יותר|בשום|אופן|מקרה|בהכרח))* ?|"
    r"\b(?:חוץ מ|למעט |פרט ל|מלבד |להוציא )-?(?:ימי |חג )?)[לב]?ה?פסח")
YEAR_ONLY = r"\bfor year[- ]round use only\b|\byear[- ]round (?:use )?only\b|לימות השנה בלבד|\bcontains cha?o?metz\b|\bמכיל(?:ה)? חמץ\b"
NO_CHAMETZ = r"\b(?:לא|אינו|אינה) מכיל(?:ה)? חמץ\b"
# A condition, or talk of other products, is no claim about this one.
ONLY_WHEN = (
    r"\bfor (?:passover|pesach)(?: use)?[ :,(–—-]+(?:(?:but |only )*(?:when|if|unless|until|where)|only (?:with|in|as|by)|as (?:marked|indicated|labell?ed|stamped|noted)|"
    r"with (?:a |the )?(?:special|sticker|stamp|label|seal)|"
    r"see|check|(?:please )?(?:consult|ask|contact)|(?:is )?(?:subject to|pending|provided|depending))\b(?:[^.;·]{0,60}?\bkosher[ -]for[ -](?:passover|pesach)\b)?|"
    r"\bkosher[ -]for[ -](?:passover|pesach) ?[?]|"
    r"\b(?:look for|try|ask for|see|visit|for|also available:?)(?: (?:our|the|all|other|in))* kosher[ -]for[ -](?:passover|pesach)\b|"
    r"\b(?:look for|also try|try our|ask for|other|our)\b[^.;·]{0,40}?\b(?:kosher|certified|approved|suitable)[ -]for[ -](?:passover|pesach)\b|"
    r"\bto be (?:certified )?kosher[ -]for[ -](?:passover|pesach)\b|"
    r"\bkosher[ -]for[ -](?:passover|pesach) (?:(?:products?|items?) )?(?:varieties|versions?|are|available|information|status|seasonal)\b|"
    r"להשיג (?:גם )?ב?כשר(?:ות)? לפסח|"
    r"לפסח[ ,(–—-]+(?:(?:רק|אך ורק) (?!ל)|(?:בצירוף|בתנאי|כאשר|אם)\b|כש(?!ר))(?:[^.;·]{0,60}?כשר(?:ה|ים|ות)? לפסח)?")
YES_PASSOVER = (
    r"\b(?:kosher|certified|approved|suitable|acceptable)(?: (?:pareve|parve|dairy|meat))*[ -]for[ -](?:use (?:on|during) )?(?:the )?(?:passover|pesach)\b|"
    r"\b(?:passover|pesach) use\b|\b(?:including|incl\.?|includes) (?:passover|pesach)\b|"
    r"כשר(?:ה|ים|ות)?(?: (?:למהדרין|מהדרין|פרווה|חלבי|בשרי))* לפסח|כולל(?:ת)? פסח|כשר(?:ה)? לכל (?:ימות )?השנה (?:וגם |ו)ל?פסח|"
    r"\b(?:kasher|kosher) (?:le|li|l')[ -]*pesach|\b(?:cacher|cachere|kascher|casher|kasher) pour (?:la )?(?:pessa'?[hc]h?|paques?)\b")


def passover_words(text):
    """Whether the wording says for Passover, or not. A negated phrase never counts as a yes."""
    text = plain_text(text)
    no = any(re.search(rx, text) for rx in NOT_PASSOVER) or bool(re.search(YEAR_ONLY, re.sub(NO_CHAMETZ, " ", text)))
    for rx in (*NOT_PASSOVER, ONLY_WHEN):
        text = re.sub(rx, " , ", text)
    return {"not": no, "yes": bool(re.search(YES_PASSOVER, text))}


# Each of these says on its own site that a P beside its seal means Passover.
PASSOVER_P = {"orthodox-union", "ok-kosher-certification", "star-k-kosher-certification", "kof-k-kosher-supervision",
              "kashruth-council-of-canada-cor"}


def passover_letter(key, seal):
    """Whether both readings show a P for Passover beside the seal of an agency that prints one."""
    def shows(raw):
        r = clean(raw)
        wording = " · ".join([r["beside"], r["status"], r["name"], r["hebrew"]])
        if re.search(r"\b(?:pareve|parve|parev)\b|פרווה|פאר(?:ע)?ווע", wording, re.I) or passover_words(wording)["not"]:
            return False
        own = r"(?:O\.?U\.?|OK|U|K|KOF[ -]?K|STAR[ -]?K|COR)"
        if any(re.fullmatch("(?:" + own + "[ -]*)?(?:passover|pesach|(?:ל|של )?פסח)", " ".join(x.split()), re.I) for x in re.split("[·,;/|()]", r["beside"] + "·" + r["status"])):
            return True
        beside = re.sub(r"\b(?:kosher|dairy|meat|for|passover|pesach)\b", " ", r["beside"] + " · " + r["status"], flags=re.I)
        return bool(re.fullmatch(own + "D?P", r["letters"]) or re.fullmatch(own + "[ -]*(?:D[ -]*)?P", r["name"].strip(), re.I) or any(
            re.fullmatch(own + "?[ -]*(?:D[ -]*)?P", " ".join(x.split()), re.I) for x in re.split("[·,;/|()]", beside)))
    return key in PASSOVER_P and all(isinstance(seal.get(k), dict) and shows(seal[k]) for k in ("first", "second"))


_NOTE_SKIP = set("""the and with without kosher certified organic natural flavor flavors flavoured flavored product food frozen
    fresh traditional style brand new all for from in of a an by s""".split())


def _note_words(text):
    words = re.sub("[^a-z0-9\u0590-\u05ff ]", " ", str(text or "").lower()).split()
    return {w[:-1] if len(w) > 3 and re.fullmatch("[a-z]+s", w) else w for w in words if len(w) >= 3 and w not in _NOTE_SKIP}


# The size of a package is no part of the product's name.
_SIZE = re.compile(r"\b\d+(?:[.,]\d+)? ?(?:x ?\d+ ?)?(?:g|gr|grams?|kg|mg|ml|cl|l|lit(?:er|re)s?|(?:fl\.? ?)?oz|ounces?|lbs?|pounds?|packs?|pk|ct|count|pcs|pieces)\b|"
                   r"\b(?:(?:family|value|party|king|fun|travel|snack|share|sharing|club|bulk|large|small|mini|jumbo) (?:size|pack)|net w(?:eigh)?t|\d+ ?-?pack)\b", re.I)


def product_note(notes, product, label):
    """A past "not recommended" answer about exactly this product."""
    product = _SIZE.sub(" ", product)
    same = next((n for n in notes if n["verdict"] == "not-recommended" and norm(_SIZE.sub(" ", n["product"])) == norm(product) != ""), None)
    if same:
        return same
    want, printed = _note_words(product), _note_words(label)
    best, most = None, 0
    for n in notes if len(want) >= 2 else []:
        have = _note_words(_SIZE.sub(" ", n["product"]))
        if n["verdict"] != "not-recommended" or len(have) < 2:
            continue
        first = n["product"].split()
        hay = want | printed & _note_words(" ".join(first[:2]))     # the label may give the brand, but an ingredient is no part of the name
        both, seen = len(want & have), len(have & hay) / len(have)
        if not _note_words(first[0]) <= hay:                    # another brand: "Miami Olive Oil" is not every olive oil
            continue
        if ((both >= 3 and both / len(want) >= .75 and seen >= .5) or (both >= 2 and both == len(want) and seen >= .75)) \
                and both > most:
            best, most = n, both
    return best


def options(cat, ids, same=()):
    """Pictures for the person to choose from, at most eight, the ones that looked the same first."""
    out = []
    for key in ids:
        codes = cat.agencies[key]["pictures"]
        if codes:
            out.append(next((c for c in codes if c in same), codes[0]))
    out.sort(key=lambda c: c not in same)
    return out[:8]


def look_beside(cat, key, first, real=()):
    """Pictures to hold against the photo: the match, and the seals it is most easily mistaken for (real ones first)."""
    own = cat.looks(key)
    near = [b for b in dict.fromkeys([*real, *(cat.family(first["letters"]) if first["letters"] else [])]) if b != key]
    if not near:
        near = [b for b in cat.resembling(" ".join(cat.agencies[key]["names"][:3]), 6) if b != key]
    twins = cat.twins(key)
    others = [c for b in near if b not in twins for c in (cat.looks(b) if b in real else cat.agencies[b]["pictures"][:1])][:8]
    return own, others


def known_codes(cat, given):
    return [c for c in given if isinstance(c, str) and c in cat.by_picture] if isinstance(given, list) else []


def by_the_pictures(cat, found, same, different):
    """(the agency, pictures still to look at) when the letters fit several: the one whose picture alone is the same."""
    if not found["fits"]:
        return None, []
    ids = [k for k in found["fits"] if k in found["ids"]] + [k for k in found["ids"] if k not in found["fits"]]
    shown = [c for k in ids[:8] for c in (cat.looks(k) if k in found["fits"] else cat.agencies[k]["pictures"][:1])][:12]
    if not all(c in same + different for c in shown):
        return None, shown
    hits = list(dict.fromkeys(cat.by_picture[c] for c in same))
    one = hits and hits[0] in found["fits"] and all(k in cat.twins(hits[0]) for k in hits[1:]) and not set(same) & set(different)
    return (hits[0] if one else None), []


def more_than(cat, key, read):
    """Whether the seal says more than this agency's name and place: then the name alone does not show whose it is."""
    said = read["name"] + " " + read["hebrew"]
    own = cat.words_of[key] | set(cat.telling(norm(str(cat.agencies[key].get("place") or ""))))
    return bool(set(cat.telling(norm(said))) - own) or any(c.isalpha() and not re.match("[\u0000-\u024f\u0400-\u04ff\u0590-\u05ff]", c) for c in said)


def judge(cat, seal, photo, product_text):
    """One seal: what it is and what may be said about it."""
    first = clean(seal.get("first"))
    if not seal.get("second"):
        return {"state": "read-again"}
    second = clean(seal["second"])
    seen = " ".join([first["name"], first["hebrew"], first["status"], second["name"], second["hebrew"], second["status"]])
    found = compare_reads(cat, first, second)
    if not found["ids"]:
        read = first["letters"] or first["name"] or first["hebrew"]
        return {"state": "unknown", "read": " ".join(x for x in (first["letters"], first["name"], first["hebrew"]) if x)
                if read else ""}
    same, different = (known_codes(cat, seal.get(k)) for k in ("same", "different"))
    key = found["ids"][0]

    def is_it(k):
        status = cat.agencies[k]["status"]
        if status in ("recommended", "limited"):
            status = "recommended" if covers(cat.agencies[k], product_text, seen) else "limited"
        return {"state": "found", "id": k, "status": status}

    if not found["sure"]:
        key, look = by_the_pictures(cat, found, same, different)
        if look:
            return {"state": "narrow", "pictures": look}
        return is_it(key) if key else {"state": "choose", "ids": found["ids"], "same": same}
    out, agency = is_it(key), cat.agencies[key]
    status = out["status"]
    also = list(dict.fromkeys(cat.by_picture[c] for c in same if cat.by_picture[c] != key))
    rivals = found["bare"] + [b for b in found["beside"] if len(first["letters"]) > 1 and b in found["fits"]
                              and cat.agencies[b]["status"] == "recommended"]
    # The photo is held against others too. When theirs alone is the same, and the letters fit it, it is theirs.
    theirs = also[0] if also and also[0] in found["fits"] and all(k in cat.twins(also[0]) for k in also[1:]) \
        and agency["pictures"] and all(c in different for c in cat.looks(key)) and not set(same) & set(different) else None
    rivals = [cat.agencies[b]["pictures"][0] for b in rivals if cat.agencies[b]["pictures"]][:5]
    if status != "recommended" and rivals:
        # Real seals look like this one too: "not recommended" only after holding their pictures against it.
        shown = rivals
        if not all(c in same + different for c in shown):
            return {"state": "look", "id": key, "pictures": cat.looks(key) + shown}
        if theirs:
            return is_it(theirs)
        if any(c not in different for c in shown):
            return {"state": "choose", "ids": list(dict.fromkeys(also + [key])), "same": same}
    if status != "recommended" and key != "plain-k" and any(c in different for c in agency["pictures"]) \
            and not any(c in same for c in agency["pictures"]):
        return {"state": "choose", "ids": found["ids"], "same": same}
    if status != "recommended":
        return out
    # A name in print is not the seal: where there is a picture, only a seal that matches it can be recommended.
    own, others = look_beside(cat, key, first, found["bare"] + found["beside"][:3])
    if not own:                                 # nothing to compare with: both readings must hold its full name
        clear = found.get("spelled") and str(photo.get("quality")) in ("good", "fair") and not (more_than(cat, key, first) or more_than(cat, key, second))
        return out if clear else {"state": "no-picture", "id": key}
    if not all(c in same + different for c in others) or not any(c in same for c in own) and not all(c in different for c in own):
        return {"state": "look", "id": key, "pictures": own + others}
    if set(same) & set(own) and all(k in cat.twins(key) for k in also) and not set(same) & set(different):
        return out
    if theirs:
        return is_it(theirs)
    ids = [*also, key, *found["beside"], *(cat.by_picture[c] for c in others)]
    return {"state": "choose", "ids": list(dict.fromkeys(ids)), "same": same}
