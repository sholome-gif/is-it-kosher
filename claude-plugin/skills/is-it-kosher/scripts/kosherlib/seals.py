"""From what was read on a package to an answer. Claude reads; every decision is made here."""
import re
import unicodedata

from .catalog import CLASS, HEBREW, MARKS, SHAPES, fold, near, norm, split_status


def clean(raw):
    """One reading of one seal in a fixed shape. Anything unexpected becomes "not sure", never a guess."""
    raw = raw if isinstance(raw, dict) else {}
    text = lambda k, n: re.sub("[\x00-\x1f\u202a-\u202e\u2066-\u2069]", " ", str(raw.get(k) or ""))[:n]
    name, s1 = split_status(text("name", 300))
    hebrew, s2 = split_status(text("hebrew", 300))
    said = text("status_words", 200).strip()
    shape = str(raw.get("shape") or "other").lower()
    marks = raw.get("marks") or []
    marks = [marks] if isinstance(marks, str) else marks if isinstance(marks, list) else ["other"]
    star = raw.get("star_points", 0)
    letters = re.sub("[^A-Z]", "", text("letters", 40).upper())
    if not name and hebrew and not HEBREW.search(hebrew):
        name, hebrew = hebrew, ""               # put in the wrong field
    if not letters and re.fullmatch(r"[A-Za-z]{1,3}|[A-Za-z](?:\.[A-Za-z]){1,5}\.?", name):
        letters, name = name.replace(".", "").upper(), ""       # letters, not a name
    if len(letters) > 6:                        # a whole name, not a code
        name, letters = (name + " " + text("letters", 40)).strip(), ""
    return {"letters": letters, "shape": shape if shape in SHAPES else "other",
            "marks": list(dict.fromkeys(m if m in MARKS else "other" for m in map(str, marks) if m)),
            "star_points": star if star in (0, 5, 6) else 0 if star is None else -1,
            "name": name, "hebrew": hebrew, "beside": text("beside", 80).strip(),
            "status": " · ".join(dict.fromkeys(x for x in [said, *(x for x in (*s1, *s2) if x not in said)] if x)),
            "registered": bool(raw.get("registered"))}


def identify(cat, r):
    """Which agencies this one reading can be, and whether it is sure of one. "fits" holds those whose real seal is printed so."""
    real = cat.printed(r)
    fits = [] if r["registered"] else [k for kind in ("named", "bare", "partly") for k in real[kind]]
    out = who_it_is(cat, r, real)
    named = list(cat.named((r["name"] + " " + r["hebrew"]).strip()))
    if r["letters"] and not out["sure"] and not r["registered"]:    # the wording around an emblem says more than its letters, which can be misread
        around = cat.printed(dict(r, letters=""), any_letters=True)["named"]
        out["ids"], fits = [*around, *out["ids"]], [*around, *fits]
        if len(r["letters"]) > 1 and not around and not named:      # only letters: every picture of those who use them is shown
            theirs = [k for k in cat.owners(r["letters"]) if cat.agencies[k]["pictures"] or not out["ids"] or out.get("guess")]
            out.update(ids=theirs + out["ids"] if out.get("guess") else out["ids"] + theirs, guess=out.get("guess", False) and not theirs)
    elif len(r["letters"]) > 1 and not named and not r["registered"]:           # sure of one, but others use the letters too
        out["owners"] = cat.owners(r["letters"])
    return dict(out, ids=list(dict.fromkeys(out["ids"])), fits=list(dict.fromkeys(fits)), named=named)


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
    # The wording of one real seal. A local rabbinate named beside it gives its approval.
    if len(named) == 1 and not rivals and not (out["sure"] and out["ids"] != named and out["ids"][0] not in cat.rabbinates.ids):
        beside = [k for k in union(out["ids"], real["bare"], real["partly"]) if k != named[0] and k not in cat.twins(named[0])]
        return {"sure": True, "ids": named, "beside": beside, "spelled": out.get("spelled") and out["ids"] == named}
    if not out["sure"] and not named and len(real["bare"]) == 1 and real.get("sure") == real["bare"]:
        return {"sure": True, "ids": real["bare"], "beside": [k for k in union(real["partly"], out["ids"]) if k != real["bare"][0]]}
    if out["sure"] and named in ([], out["ids"]):
        return dict(out, beside=[k for k in union(real["bare"], real["partly"]) if k not in out["ids"]], bare=[
            k for k in real["bare"] if k not in out["ids"]])
    squeezed = r["shape"] == "oval" and "plain-k" in out["ids"] and not telling     # a ringed K, seen at an angle: no hearts and boxes
    return dict(out, sure=False, beside=[], ids=union(named, real["bare"], out["ids"], real["partly"] if len(out["ids"]) < 8 and not squeezed else []))


DRAWN = ("star", "triangle", "diamond", "heart", "map", "globe")        # outlines that are part of a seal, not a frame around its words


def by_name(cat, r):
    """The same from the recorded names and look-alike letters alone."""
    wording = (r["name"] + " " + r["hebrew"]).strip()
    says = mehadrin_words(" · ".join((wording, r["status"], r["beside"])))
    named = cat.named(wording, says["yes"] and not says["not"])
    sure, lettered = cat.lettered(r["letters"], r["shape"], r["star_points"], r["marks"]) if r["letters"] else (False, [])
    extra = re.sub(r"\bכשר\b", "", r["hebrew"]).strip()     # "kosher" names nobody
    if r["registered"] or (extra and r["letters"] in ("K", "OK", "KP", "OKP", "U", "OU")):
        sure = False                            # ® is not a seal; these seals have no Hebrew in them
    out = {"sure": False, "ids": []}
    union = lambda *lists: list(dict.fromkeys(k for ids in lists for k in ids))
    if len(named) == 1:
        key, (others, doubtful) = next(iter(named.items()))
        strangers = cat.strangers(key, wording)
        if doubtful is None:                    # a local rabbinate: its rabbi and address are printed too, but someone with a ruling still counts
            strangers = [k for k in cat.strangers(key, cat.rabbinates.rest(key, wording)) if cat.agencies[k]["status"] != "no-ruling" and k not in cat.rabbinates.ids]
        doubts = union(strangers, others, [key] if doubtful or doubtful is not None and cat.foreign(key, wording) else [])
        if r["letters"]:
            # The name must belong to the letters in this outline, or to letters the agency writes itself.
            own = any(re.sub("[^A-Z]", "", n.upper()) == r["letters"] for n in cat.agencies[key]["names"])
            if key in lettered:
                doubts = doubts if sure and not strangers else union(lettered, doubts)
                doubts = [] if sure and lettered == [key] and not strangers else doubts
            elif r["letters"] in cat.lookalikes or not own and doubtful is not None:
                doubts = union(lettered, doubts, [key])
        else:
            outline = cat.outlined(r["shape"], r["star_points"], r["marks"])
            if outline is not None and key not in outline and doubtful is not None and (cat.agencies[key]["pictures"] or r["shape"] in DRAWN):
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
        out.update(ids=cat.resembling(wording), guess=True)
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
    cut_off = all("…" in r["name"] + r["hebrew"] for r in (first, second))
    out["guess"] = bool(a.get("guess") and b.get("guess")) and (cut_off or not out["fits"])
    wording = lambda r: not r["registered"] and not r["letters"] and r["shape"] not in DRAWN
    if not out["fits"] and not out["sure"] and wording(first) and wording(second):      # a seal of words that holds its whole name
        out["fits"] = out["spoken"] = [k for k in a["named"] if k in b["named"] and cat.agencies[k]["pictures"]]
    for k in ("beside", "bare", "owners"):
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
# What may stand between a "not" and the claim it denies. Any other word means that the "no" is about something else.
# The patterns here and below are all lower case, with no look-behind and no letter ranges in Hebrew, so that they also work in JavaScript.
_JUDGED = (r"(?:certified|approved|endorsed|supervised|considered|verified|confirmed|deemed|guaranteed|warranted|regarded|held|judged|ruled|labell?ed|"
           r"marked|declared|described|represented|authori[sz]ed|cleared|designated|sanctioned|validated|proven|shown|registered|recogni[sz]ed|accepted|classed|"
           r"classified|(?!(?:only|separately|individually|family|jelly|july|assembly|supply|barley|parsley)\b)[a-z]+ly)")
_ASIDE = r"(?:,[^,.;·]{1,40},)?"                                       # "not, at present, certified"
_LAPSED = r"(?:pending|awaited|expired|lapsed|revoked|suspended|withdrawn|terminated|cancell?ed|discontinued|rescinded|refused|denied)"
_NOT_HE = r"(?:מיועד|מיועדת|הוכשר|הוכשרה|אישור|ברמת|ברמה|נחשב|נחשבת|מוגדר|מוגדרת|מסומן|מסומנת|מאושר|מאושרת|מתאים|מתאימה|ראוי|מומלץ|להיחשב|תחת|בהשגחת|השגחת|תעודת|כרגע|כיום|כעת|עדיין|עוד|יותר)"
_MEHADRIN = r"(?:\b(?:le|la|l')?[ -]?mehadrin\b|מהדרין)"
_KIND = r"(?: (?:pareve|parve|dairy|meat|c?halavi|bass?ari|glatt|(?:le|la|l')?[ -]?mehadrin))*"
_IF = (r"(?:(?:but |only )*(?:when|if(?! you(?:'re| are)\b)|unless|until|where)|only (?:with|in|as|by)|as (?:marked|indicated|labell?ed|stamped|noted)|"
       r"with (?:a |the )?(?:special|sticker|stamp|label|seal)|(?:is )?(?:subject to|pending|provided|depending))\b")
_STATUS = r"(?:certification|supervision|status|approval|claim)"
_NOT_MEHADRIN = (
    r"\b(?:not(?! only\b)|non|no|never|without|cannot|[a-z]+n't)" + _ASIDE + r"(?:[ -]+(?:a|an|the|longer|yet|now|as|to|be|been|by|us|under|at|any|have|has|meet|"
    r"kosher|glatt|badatz|" + _JUDGED + r"))*[ -]+(?:le|la|l')?[ -]?mehadrin\b|"
    r"\b(?:לא|אינו|אינה|איננו|איננה|ללא|בלי|אין|טרם)(?: (?:" + _NOT_HE + r"|ב?כשרות|כ?כשרה?))* [בלכ]?ה?מהדרין|"
    r"\bmehadrin (?:certificat(?:ion|e)|supervision|status|approval|hechsher)(?: (?:is|has|was|been|still|now|currently))* " + _LAPSED + r"\b|"
    r"\bmehadrin(?: \w+){0,2}? (?:available|sold) separately\b|" + _MEHADRIN + r"[ ,(–—-]+(?:" + _IF + r"|(?:רק|אך ורק) (?!ל)|(?:בצירוף|בתנאי|כאשר|אם)\b|כש(?!ר))|"
    r"\b(?:look for|also try|try our|ask for|also available|coming soon)\b[^.;·!?]{0,30}?" + _MEHADRIN + r"|\b(?:previously|formerly|awaiting|applied for)(?: \w+){0,2}? mehadrin\b|mehadrin ?[?]|"
    r"(?:\bהאם\b|\bבעבר\b|\bלשעבר\b)[^.;·!?]{0,40}מהדרין|מהדרין ?[?]")


# Mehadrin is also a brand: "Mehadrin Medjool Dates" says who grew them.
_FRUIT_BRAND = (r"\b(kosher |glatt |badatz |not )?mehadrin(?= (?:tnuport|exports?|ltd)\b|(?: \w+){0,3}? (?:medj[ou]+l|deglet|dates|avocados?|oranges?|grapefruits?|"
                r"pomelos?|clementines?|mandarins?|mangos?|mangoes|pomegranates?|persimmons?|sweet potato(?:es)?)\b)")


def mehadrin_words(text):
    """Whether the wording says that this product is mehadrin, or that it is not."""
    text = plain_text(text)
    text = re.sub(_FRUIT_BRAND, lambda m: m[0] if m[1] else " ", text)
    return {"not": bool(re.search(_NOT_MEHADRIN, text)), "yes": bool(re.search(_MEHADRIN, text))}


def together(says, label, readings=()):
    """What the label and the readings say taken together, in whatever order the readings come. A "not" counts when one of them has it,
    a yes only when each reading has it or the label does."""
    said = [says(label + " · " + r) for r in readings] or [says(label)]
    no = any(x["not"] for x in said)
    return {"not": no, "yes": not no and all(x["yes"] for x in said)}


def covers(agency, product_text, readings=(), of_others=()):
    """Does the recommendation cover this product? "of_others": the lines of that text that are about another hechsher."""
    basis = agency["basis"]
    if any(not b.startswith("kosharot") for b in basis):
        return True
    limits, text = agency.get("limits", []), plain_text(" · ".join([product_text, *readings]))
    if "leafy-greens" in limits and re.search(_GREENS, text) or "date-spreads" in limits and re.search(_DATE_SPREADS, text):
        return False
    if "kosharot-blanket" in basis:
        return True
    for line in of_others:                      # that one is mehadrin, not this one
        product_text = product_text.replace(line, " ")
    says = together(mehadrin_words, product_text, readings)
    return "kosharot-mehadrin" in basis and (says["yes"] or not says["not"] and bool(re.search("mehadrin", agency["name"], re.I)))


MILK = "“Pareve” printed alongside a dairy allergen line — ask a rabbi before relying."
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
    r"\b[בהלמ]?(?:קו|ייצור|יצור)(?: (?:ייצור|יצור|אריזה))? חלבי(?:ת)?\b", 
    # In a list of nuts, פיסטוק חלבי is the pistachio, named after Aleppo (חלב). Anywhere else חלבי is dairy.
    r"[,(:] ?ו?פיסטוק חלבי\b|\b(?:שקדים|אגוזים|בוטנים|קשיו|לוז) ופיסטוק חלבי\b|\bפיסטוק חלבי(?= ?[,)])",
    r"\b(?:fabrique|produit|emballe|conditionne|elabore)e?s?\b[^.;·]{0,60}?\b(?:environnement|atelier|usine|lignes?|site|equipements?)\b" + _REST,
    r"\b(?:redefine|beyond|impossible) meat\b|\bnew meat(?= ?(?:[*™]|redefine))|\b(?:seasoning|marinating|grilling|coating|frying) (?:of )?meats?\b",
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
    r"nut|nougat|seed|sunflower|sesame|pumpkin|mango|banana|quinoa|pecan|chickpea|cookie|vegan|vegetable|plant(?:[ -]based)?|imitation)[ -]*(?:seed )?"
    r"(?:" + _MILKY + r"|meat)s?\b(?: powder)?", r"\b(?:vegetarian|veggie|mock|faux|fake) meats?\b",
    r"\bmeat(?:,? ?(?:and|or|&|,) ?\w+)*[ -]*(?:substitutes?|alternatives?|analogues?|replacements?|replacers?|tenderi[sz]ers?|seasonings?|rubs?|marinades?)\b",
    r"\bfor (?:(?:both|all|your|any|use|with|on|red|grilling|\w+ (?:and|or|&)|\w+,) )*(?:meats?|dairy)\b(?:,? (?:and |or |& )?(?:meats?|dairy|poultry|fish)\b)*",
    r"\b(?:meat|dairy) (?:and|or|&) (?:dairy|meat) (?:meals?|dishes|foods?)\b|\bלארוח(?:ה|ות)(?: \w+){1,2}",
    r"\b(?:(?:eat|eaten|consumed?)(?: \w+){0,2}? with|(?:sprinkle|rub|brush)(?: \w+){0,2}? (?:on|over|onto)|(?:looks|tastes) like|tenderi[sz]es|"
    r"alternative to|replaces|instead of|than|as much \w+ as)(?: dairy)? (?:meats?|dairy|milk|butter)\b(?: (?:or|and) (?:meat|dairy|milk)\b)?",
    r"\b" + _MILKY + r"[ -]*(?:substitutes?|alternatives?|replacements?|replacers?)\b",
    r"\bcream of (?:tartar|coconut|wheat|rice)\b|\bcream[ -](?:soda|crackers?|fillings?|style)\b|\bbutter (?:beans?|lettuce)\b|\bmilk thistle\b",
    r"\b(?:milk|butter|cream|cheese)(?: (?:and|&) \w+)? flavou?r(?:s|ed|ing)?\b",
    r"\bתחלי(?:ף|פי) חלב\b|\bחמאת (?:מוצקי )?ה?קקאו|\b(?:חלב|חמאת|קרם|שמנת|משקה) (?:קוקוס|שקדים|סויה|שיבולת שועל|אורז|קשיו|אגוזים|בוטנים|קקאו|שומשום|צמחית?)\b")
NOT_PAREVE = r"\b(?:non|not|no)[ -]*(?:pareve|parve|parev)\b|\b(?:לא|אינו|אינה) פרווה"
PAREVE = r"\b(?:pareve|parve|parev)\b|פרווה"
DAIRY_SAID = r"\b(?:dairy|chalav|cholov)\b|\b[ובהל]?חלבי(?:ת|ים|ות)?\b|\b(?:ou|ok|crc|cor|kof-k|star-k|kosher)-d\b|\bkosher d\b"
MEAT_SAID = r"\b(?:meat|glatt|fleishig)\b|\b[ובהל]?בשרי(?:ת|ים|ות)?\b"
LISTED = (r"\b(?:contains?|contient|allergens?|allergenes?|allergy (?:advice|information)|ingredients?|ingr|made with|ה?מ?רכיבים|"
          r"אלרגנים|מכיל(?:ה|ים)?)\b((?:(?!\.(?: |$))[^·])*)")
DAIRY = (r"\b(?:milk|milkfat|whey|casein|caseinates?|lactose|buttermilk|butterfat|butter ?oil|cheeses?|cream|butter|yogh?urt|ghee|"
         r"parmesan|romano|mozzarella|cheddar|ricotta|lactalbumin|lait|lactoserum|caseine|beurre|fromages?|creme fraiche)\b|\b[וה]?(?:חלב|לקטוז|קזאין|קזאינט|קזאינאט|חמאה|חמאת|יוגורט|שמנת|גבינה|גבינות)\b")


_BADATZ = r"\bה?בד[\W_]{0,2}[ץצ]"
# The many ways in which a hechsher leaves Passover out, put in the words that the rules know.
WITHOUT_PASSOVER = (
    (r"(?<![א-ת])(?:לא|אינו|אינה) (?:כוללת?|חלה?|תק[פף]ה?|ב?תוקף|מכסה|אחראית?)(?: את)? (?:על |ב|ל)?(?:ימי |חג )?ה?פסח", "לא כולל פסח"),
    (r"(?<![א-ת])(?:(?:רק|אך ורק) )?[בל](?:כל )?ימות השנה(?: הרגילים)?,? בלבד|(?<![א-ת])(?:רק|אך ורק) [בל](?:כל )?ימות השנה", "לימות השנה בלבד"),
    (r"(" + _BADATZ + r"(?: [א-ת]+){0,5})[ ,(–—-]+(?:לא ל|חוץ מ|פרט ל|למעט |ללא )(?:ימי |חג )?ה?פסח", " לא כולל פסח"),
    (r"(" + _BADATZ + r"(?: [א-ת]+){0,3}) לימות השנה(?! בלבד| ו)", " לימות השנה בלבד"),
    (r"(?<![א-ת])לימות השנה (?=ב?השגחת [^.;·]{0,30}בד[\W_]{0,2}[ץצ])", "לימות השנה בלבד "),
)
# Many labels mix Hebrew, English and Hebrew in English letters: "Not כשר לפסח", "לא kosher l'Pesach". The rules read one language each,
# so these pairs, in this order, put the words where two languages meet into one of them. What group 1 holds stays.
ONE_LANGUAGE = (
    (r"\bכשל(?: ?[\"'״׳]{1,2} ?)?פ\b", "כשר לפסח"),
    (r"\b(l[aei]?)?(?:pes(?:ah|akh|sach|sah|sa'h|sa'ch|aj)|pe[iy]sa(?:h|ch|kh)|pass?ah|paysach)\b", "pesach"),
    (r"\b(?:pour (?:la |le )?|fur |fuer )pesach\b|\bl[aei]?pesach\b|\bl[ei]?[-' ]+pesach\b|\b(?:pesach|passover)di(?:k|g|ck|ge|ke)\b", "for pesach"),
    (r"\bkasher\b", "kosher"),
    (r"\b(l[ae]|l')?m[ae]h[ae]drine?\b", "mehadrin"),
    (r"\b(?:cacher|cachere|kascher|casher|koscher)(?=" + _KIND + r" (?:for (?:passover|pesach)|(?:for ל?|ל)פסח|pesach)\b)", "kosher"),
    (r"(\b(?:not|non|never|isn't) kosher )(?=(?:passover|pesach)\b)", "for "),
    (r"(\bkosher" + _KIND + r" )(?=(?:passover|pesach)\b(?! (?:recipes?|foods?|products?|items?|meals?|guides?|information|info|lists?|stores?|catering|hotels?|vacations?|holidays?|season|seder|\d)))", "for "),
    (r"\bכשר(?:ה|ים|ות)?(?=" + _KIND + r" for (?:passover|pesach)\b)", "kosher"),
    (r"(\b(?:kosher|certified|approved|suitable)" + _KIND + r" )(?:for ל?|ל)פסח\b", "for passover"),
    (r"(\b(?:except|excluding|including|other than|apart from|for|on|during)(?: for)?[ -]+)[לב]?ה?פסח\b", "passover"),
    (r"\bכשר(?:ה|ים|ות)? לפסח(?= ?[?]|[ ,(–—-]+(?:" + _IF + "|" + _STATUS + r"\b|(?:is |now )*" + _LAPSED + r"\b))", "kosher for passover"),
    (r"(\b(?:look for|ask for|see|try|our|other|marked|labell?ed|stamped|bearing|bears|says|shows|with|if|when|unless|only|is|are|be)(?: (?:as|the|words?))*[ :(\"“']+|\b(?:look for|also try|try our|ask for|also available|coming soon)\b[^.;·]{0,40}?)"
     r"כשר(?:ה|ים|ות)? לפסח\b", "kosher for passover"),
    (r"(\bfor (?:passover|pesach)[ ,(–—-]+)(?:(?:רק|אך ורק) (?!ל)|(?:בצירוף|בתנאי|כאשר|אם)\b|כש(?!ר))", "only when "),
    (r"(\bfor (?:passover|pesach) )(?:[(–—-]+ ?)?(?:(?:בהליכי|בתהליך) (?:אישור|קבלה|קבלת|חידוש|רישוי)|ממתי(?:ן|נה) לאישור|בוטלה?\b|הושעתה\b)", "pending"),
    (r"\b(?:בעבר|לשעבר) (?=(?:kosher|certified)" + _KIND + r" for (?:passover|pesach)\b)", "formerly "),
    (r"\b(?:חוץ מ|פרט ל|למעט|מלבד|להוציא|chutz mi?)[ '-]*(?=(?:for |the )*(?:passover|pesach)\b)", "except "),
    (r"\b(?:eino|eina|lo)[ -](?=(?:(?:certified )?kosher|for pesach|(?:le|la|l')?[ -]?mehadrin|כשר(?:ה|ים|ות)?|ל?פסח|ל?מהדרין)\b)", "not "),
    (r"\b[וש]?(?:לא|אינו|אינה|איננו|איננה|אינם|אינן|טרם|אין)(?: (?:מוצר|" + _NOT_HE + r"))*[ -]+"
     r"(?=(?:(?:a|an|as|be|been|to|yet|" + _JUDGED + r") )*(?:kosher|certified|approved|suitable|for (?:passover|pesach)|(?:le|la|l')?[ -]?mehadrin|pareve|parve)\b)", "not "),
    (r"\b(?:not(?! only\b)|no longer|never|non|cannot|[a-z]+n't)(?:[ -]+(?:a|an|as|be|been|by|for|to|yet|kosher(?= ל?מהדרין)|" + _JUDGED + r"))*[ -]+"
     r"(?=[בכ]?כשר(?:ה|ים|ות)?\b|[בלכ]?ה?מהדרין\b|[לב]?ה?פסח\b)", "לא "),
    (r"\b(?:no|without|lacks)(?: (?:any|a|valid))* (?=(?:תעודת כשרות|השגחת|כשרות|הכשר|השגחה)\b)", "ללא "),
    (r"\b(?:ללא|בלי|אין)(?: (?:כל|שום))* (?=(?:(?:any|a|valid) )*(?:kosher " + _STATUS + r"|hechsher|hashgacha)\b)", "no "),
    (r"\b(?:לא|אינו|אינה) מכילה? (?=cha?o?metz\b)", "no "),
    (r"\bמכילה? (?=cha?o?metz\b)", "contains "),
    (r"\b(?:contains|(?:product|item) is) (?=חמץ\b)", "מכיל "),
    (r"(\b[a-z]+ )(?:(?:הודפסה?|מודפסת?) )?בטעות\b", "in error"),
)


def unaccented(text):
    return re.sub("[\u0300-\u036f\u0591-\u05bd\u05bf-\u05c7]", "", unicodedata.normalize("NFD", str(text)))


def plain_text(text):
    """Lower case, one space between words, no accents or vowel points, a phrase in one language; "no. 5" is a number and not a "no"."""
    text = unaccented(text).replace("’", "'").replace("\u05be", " ").lower()
    text = re.sub(r"\bno\.? ?(?=\d)", "number ", re.sub(r"\s+", " ", re.sub("[\u200b-\u200f\u2060\ufeff]", "", text)))
    text = re.sub(r"\bnot ?[:(/|\"“—–]+ ?", "not ", text)          # "NOT / KOSHER FOR PASSOVER": a line break or a bracket ends nothing
    text = re.sub(r"\b(vit|st|fl|oz|incl|approx|min|max)\. ", r"\1 ", text)
    text = re.sub(r"\b(that|which|qui) (?:also )?(?:contains?|contien(?:t|nent))\b", r"\1 has", text)
    for rx, words in WITHOUT_PASSOVER + ONE_LANGUAGE:
        text = re.sub(rx, lambda m: (m.re.groups and m[1] or "") + words, text)
    return text


def dairy_and_meat(text):
    """What the wording is evidence of: (dairy, meat, pareve, milk among the ingredients or allergens)."""
    text = plain_text(text)
    pareve = bool(re.search(PAREVE, re.sub(NOT_PAREVE, " ", text)))
    for rx in NO_EVIDENCE:
        text = re.sub(rx, " , ", text)
    return (bool(re.search(DAIRY_SAID, text)), bool(re.search(MEAT_SAID, text)), pareve,
            bool(re.search(r"אבקת חלב\b", text) or any(re.search(DAIRY, m[1]) for m in re.finditer(LISTED, text))))


NOT_KOSHER = "the package says it is not kosher"
NOT_FOR_PASSOVER = "the package says it is not for Passover"
ONE_LEAVES_OUT = "one hechsher on the package says that it does not cover Passover"
NOT_VALID = "the package says that the symbol or its certification is not valid"
_AGENCY = r"o\.?u\b|orthodox union|ok\b|star[ -]?[kd]\b|kof[ -]?k\b|crc\b|cor\b|klbd\b"
_NOT_KOSHER = (
    r"\b(?:not(?! only\b)|never|no longer|cannot|[a-z]+n't)" + _ASIDE + r"(?: (?:a|an|the|be|been|being|to|as|at|by us|under|any|now|present|yet|longer|"
    + _JUDGED + r"))* kosher\b(?![ -](?:for|on|l'|le|li)\b)|"
    r"\bnon[- ]kosher\b|\btr[ea][iy]fa?\b|\bטרפה\b|\bטריפה\b|\bטרף\b|\b(?:no|without|lacks) (?:any |a |valid )*(?:kosher (?:certification|supervision|approval|status|symbol|hechsher)|hechsher|hashgacha)\b(?! (?:is )?(?:needed|required|necessary)\b)|"
    r"\b(?:לא|אינו|אינה|אינם|אינן|איננו|איננה)(?: (?:מוצר|" + _NOT_HE + r"))* כ?כשר(?:ה|ים|ות)?(?! ?ל?(?:פסח|מהדרין))(?![א-ת])|"
    r"\b(?:ללא|בלי|אין)(?: (?:למוצר|לו|כל|שום))* (?:תעודת |השגחת |הכשר )?(?:כשרות|הכשר|השגחה)\b")
_OTHER_MARKS = r"\b(?:organic|vegan|halal|gmo|trade|gluten[- ]free|sustainab\w+|carbon|fsc|rainforest alliance) certif\w+"
# AGENCY stands for the agencies with a well-known name and for whoever's symbol is on the package.
_INVALID = (
    r"\b(?:symbol|hechsher|logo|kosher|certification|AGENCY) (?:on (?:this|the) \w+ )?(?:\w+ ){0,3}?(?:in error|by mistake|mistakenly|erroneously|without (?:authorization|permission))\b|"
    r"\bunauthori[sz]ed (?:use of |kosher |AGENCY ?)|"
    r"\b(?:certificat(?:ion|e)|supervision|hechsher|hashgacha|kosher status) (?:(?:by|from|of|for|the|this|our|its|product|item|is|has|was|been|now|since|(?:AGENCY)) ){0,9}"
    r"(?:(?!pending|awaited)" + _LAPSED + r"|removed|no longer valid|not (?:been )?(?:renewed|granted|issued|valid))\b|"
    r"\b(?:kosher|AGENCY) (?:kosher )?(?:certification|supervision|approval|status) (?:(?:is|still|now|currently) ){0,3}(?:pending|awaited)\b|"
    r"\b(?:symbol|mark|logo|hechsher|AGENCY) (?:on (?:this|the) \w+ )?(?:is|was|are|were) (?:unauthori[sz]ed|not authori[sz]ed|not genuine|(?:not |in)valid|fake|forged|counterfeit|fraudulent)\b(?![^.;·]{0,40}\bothers?\b)|"
    r"\b(?:symbol|mark|logo|hechsher) (?:should|must) not (?:appear|be (?:here|on|shown))\b|"
    r"\b(?:AGENCY) (?:kosher )?(?:does not|did not|has not|will not|no longer|never|cannot|[a-z]+n't) (?:\w+ )?(?:certif(?:y|ies|ied)|supervis\w+|endors\w+|approv\w+|authori[sz]\w+)\b"
    r"(?![^.;·]{0,60}\b(?:for|on|organic|gluten|health|nutrition\w*|vegan|gmo|others?)\b)|"
    r"\b(?:not|no longer|never|[a-z]+n't)" + _ASIDE + r" (?:(?:\w+ly|been|be|yet) )*(?:(?:kosher )?(?:certified|supervised|endorsed|approved) by (?:the )?(?:AGENCY)|(?:under )?(?:the )?(?:AGENCY) (?:kosher )?"
    r"(?:certified|supervised|certification|supervision)|under (?:the )?supervision of (?:the )?(?:AGENCY))(?! for\b)(?![^.;·]{0,30}\bfor (?:passover|pesach)\b)")


def marked(read):
    """Dairy, meat or pareve: what one reading saw beside the seal. Empty when it saw none of them."""
    beside = read["beside"].strip().upper()
    dairy, meat, pareve, _ = dairy_and_meat(" · ".join((read["beside"], read["status"])))
    return {k for k, v in (("dairy", dairy or beside in ("D", "DE", "D-P", "DP")), ("meat", meat or beside in ("MEAT", "GLATT", "M")), ("pareve", pareve)) if v}


_NONE_IN_IT = r"\b(?:no|non|without|contains no|free of)[ -](?:cha?o?metz|hametz|kitni\w+|gebr\w+|gluten|soya?|corn|dairy|milk|nuts?|eggs?|msg|preservatives)\b"


def says_ou_p(label):
    """Whether the label shows an OU-P, and does not only ask for one, look for one or say that there is none."""
    return any(re.search(r"\bo\.?u\.?-p\b", part) and not re.search(
        r"\b(?:no|not|non|without|only|if|when|where|unless|until|look|see|buy|with|bearing|requires?|required|needs?|must|our|other|missing|absent|in error|"
        + _LAPSED + r"|is it|never|cannot|formerly|previously)\b|n't\b|-p ?[?]", part)
        for part in re.split(r"[.;·\n]", re.sub(_NONE_IN_IT, " ", plain_text(label))))


def conflicts(label, seals, passover):
    """Wording on the package that contradicts itself."""
    text = " · ".join([label] + [x for r in seals for x in (r["beside"], r["status"], r["name"], r["hebrew"]) if x])
    beside = {r["beside"].strip().upper() for r in seals}
    dairy, meat, pareve, milk = dairy_and_meat(text)
    text = plain_text(text)
    has = lambda rx, said=text: bool(re.search(rx, said))
    of_kosher = re.sub(_OTHER_MARKS, " , ", re.sub(OTHER_GOODS, " . ", text))
    dairy, meat = dairy or bool(beside & {"D", "D-P", "DP"}), meat or bool(beside & {"MEAT", "GLATT", "M"})
    out, notes = [], []
    of_kosher = re.sub(r"\b(?:להשאיר|להניח|לעזוב|דולק(?:ים|ת)?|ילד(?:ים)?|תינוק(?:ות)?|פעוט(?:ות)?)\b[^.;·]{0,40}?ללא השגחה\b(?: [א-ת]+)?", " ", of_kosher)     # unattended
    if has(_NOT_KOSHER, re.sub(r"\b(?:no|not|never|without|free of|free from|zero|[a-z]+n't)(?: \w+){0,4}? non[- ]kosher\b", " ", of_kosher)):
        out.append(NOT_KOSHER)
    names = [re.escape(plain_text(x)) + r"\b" for r in seals for x in (r["letters"], r["name"]) if len(x) > 1]
    if has(_INVALID.replace("AGENCY", "|".join([_AGENCY, *names])), of_kosher):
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
        (out if passover else notes).append(ONE_LEAVES_OUT if leaves_out(text) else NOT_FOR_PASSOVER)
    if has(r"\b(?:cholov|chalav|chalev)[\s-]+stam\b"):
        notes.append("the package says cholov stam")
    return out, notes


_KITNIYOT = r"kitniy?o[ts]\b"
_KITNIYOT_HE = "קי?טניו?ת"
NO_KITNIYOT = (
    r"\b(?:no|non|not|without|free of|free from|not contain|n't contain)(?:,?[ -](?:any|added|contain|containing|consume|eat|use|cha?o?metz|gebrokts|or|and|nor))*[ -]"
    + _KITNIYOT + r"|\b" + _KITNIYOT + r"[ -]*free\b|\bו?(?:לא|ללא|בלי|אין|אינו|אינה|נטול|נטולת)(?: ו?(?:מכיל|מכילה|בו|בה|חשש|תוספת|שרויה|חמץ))* ו?" + _KITNIYOT_HE)


_NO_CANOLA = r"|\b(?:לא|אינו|אינה) מכילה? (?:שמן )?(?:לי?פתית|קנולה)\b"


def kitniyot(text, passover=False):
    """Whether the label says that this is for people who eat kitniyot."""
    text = re.sub(NO_KITNIYOT + _NO_CANOLA, " , ", plain_text(text))
    # The OU prints "OU Kitniyot: Acceptable for those who consume kitniyot on Passover". It matters only then.
    if passover and re.search(r"\bO\.?U\.?[ -]*" + _KITNIYOT + r"|\b(?:consume|eat|use) " + _KITNIYOT + r"|\bpassover ?[(:,–—-]+ ?" + _KITNIYOT, text, re.I):
        return True
    return bool(re.search(r"(?:לאוכלי|מכילה?) (?:" + _KITNIYOT_HE + r"|לי?פתית|קנולה)|"
                          r"\b(?:for|contains) " + _KITNIYOT + r"|\b" + _KITNIYOT + r" eaters\b", text, re.I))


def kitniyot_said(text):
    """The words that show who may eat this on Passover: "for kitniyot eaters", "contains canola". Empty when none do."""
    m = re.search(r"\b(?:כשר לפסח )?(?:לאוכלי|מכילה?) (?:" + _KITNIYOT_HE + r"|לי?פתית|קנולה)|\b(?:for|contains) " + _KITNIYOT + r"(?: eaters\b)?",
                  re.sub(NO_KITNIYOT + _NO_CANOLA, " , ", plain_text(text)))
    return m[0] if m else ""


_PESACH = r"(?:passover|pesach|paques?)\b"
NOT_PASSOVER = (
    r"\b(?:(?:not(?! only\b)|n0t|n o t|no|non|pas|never|without|cannot|can'?t|(?:is|are|was|were|does|do|has|have|should|must)n'?t|unsuitable|unfit|"
    r"forbidden|prohibited|avoid)" + _ASIDE + r"(?:[ -]+(?:" + _JUDGED + r"|longer|yet|suitable|intended|meant|valid|acceptable|appropriate|"
    r"recommended|permitted|allowed|certify|approve|endorse|supervise|recommend|us|kosher" + _KIND + r"|mehadrin|cacher|cachere|kascher|casher|for|pour|as|use|used|using|eat|eaten|"
    r"consume|consumed|consumption|only|or|at|over|kasher|a|an|the|la|to|be|been|it|is|this|product|on|during|in|by|under|holiday|week|of|include|includes|"
    r"otherwise|always|also|even|now|present|time|moment|any|circumstances|fact|way|means|actuellement|certifie|certifiee|approuve|adapte|convient|"
    r"including|cover|supervision|certification|ou|ok|cor|crc|star|kof|k|orthodox|union|rabbinate))*|"
    r"(?:except|excluding|excludes|excl\.?|other than|apart from|sauf|excepte|with the exception of)(?: (?:for|on|during|the|use|pour|à|la))*)[ -]+" + _PESACH
    + r"|\b(?:not(?! only\b)|never|cannot|no longer|none|[a-z]+n't)\b(?:(?:that|whether|guarantee|claim|say) this|(?!\b(?:and|but|all|every|contains?|made|just|this|these)\b)[^.;·,!?]){0,80}?"
    r"\b(?:as|be|is|are) (?:" + _JUDGED + r" )?(?:kosher|certified|approved|suitable|acceptable|fit)[ -]for[ -](?:use (?:on|during) )?(?:the )?" + _PESACH
    + r"|\b(?:passover|pesach) (?:(?:use|consumption) (?:is )?|is )(?:strictly )?(?:not (?:permitted|allowed|recommended|approved|advised)|prohibited|forbidden)\b"
    r"|\b(?:passover|pesach) (?:use )?(?:is )?(?:not included|excluded)\b|\bfor (?:passover|pesach) ?[:?-] ?not?(?= ?(?:[.,;·]|$))",
    r"(?:\b[וש]?(?:לא|בלתי|אינו|אינה|אינם|איננו|איננה|ללא|אין|בלי|אסור|אסורה)(?: (?:" + _NOT_HE + r"|מדובר|ככשר|כשר|כשרה|כשרים|"
    r"כשרות|בכשרות|בחזקת|המוצר|מוצר|במוצר|זה|כולל|כוללת|לשימוש|בשימוש|להשתמש|לאכילה|באכילה|לאכול|לצריכה|גם|בימי|לימי|ימי|בחג|לחג|חג|"
    r"בשום|אופן|מקרה|בהכרח))* ?|"
    r"\b(?:חוץ מ|למעט |פרט ל|מלבד |להוציא )-?(?:ימי |חג )?)[לב]?ה?פסח")
# "May contain soy (except in the product that is kosher for Passover)": an ingredient of another version, no claim about this one.
PASSOVER_NOTE = (
    r"(?:\bלמעט |\bפרט ל|\bחוץ מ|\bמלבד )(?:[^ ()]+ ){0,3}?ב?(?:ה?מוצר(?:ים)?|גרסה|כשרות)(?: ה?כשר(?:ה|ים)?)? ל?פסח|"
    r"[(*\"“:] ?ב(?:מוצר(?:ים)?|גרסה|כשרות)(?: ה?כשר(?:ה|ים)?)? ל?פסח|\bבמוצר(?:ים)? ה?כשר(?:ים)? לפסח ?[:–—-]|"
    r"\bבכשרות ל?פסח ?[:.–—-]* ?(?:e ?-? ?)?\d|\b(?:(?:לא|אינו|אינה|אינם|אינן) )?כלול(?:ה|ים|ות)? ב(?:מוצר|גרסה|כשרות)(?: ה?כשר(?:ה)?)? ל?פסח|"
    r"\bמוצר(?:ים)? ה?כשר(?:ים)? לפסח (?:לא|אינו|אינם) מכיל(?:ים)?|"
    r"\( ?לא בפסח ?\)?(?= ?,)|\d{3}[a-z]?(?: ?- ?e| e)? ?\( ?לא בפסח ?\)|[–—-] ?לא בפסח ?\)|\b(?:מכילה?|אלרגנים)\b[^.;·]{0,120}?\( ?לא בפסח ?\)|"
    r"\b(?:לא|אינו|אינה|אינם|אינן) (?:נוגד(?:ת|ים|ות)?|סותר(?:ת|ים|ות)?) (?:את )?ה?כשרות(?: ה?מוצר)?(?: ל| ב| )?פסח|"
    r"\b(?:do|does)(?: not|n't) (?:contradict|affect|change|negate) (?:the |its )?(?:kashrut\w*|kashrus|kosher status|kosher certification)(?: of (?:the|this) product)? (?:for|on|during) (?:passover|pesach)\b|"
    r"\bn'influe(?:nt)? pas sur (?:la |le )?(?:cach|cash|kash)e?r[a-z]+ (?:(?:du produit|de|a|for) )*pesach\b|"
    r"\b(?:except|excluding|other than|but not)(?: (?:in|for|the|products?|items?|versions?))* kosher for (?:passover|pesach) (?:products?|items?|versions?|editions?|production)\b|"
    r"\([^().]{0,20}\b(?:in|during|on) (?:the )?(?:kosher for |jewish )?(?:passover|pesach)(?: (?:products?|versions?|season|production))? ?[:=–—-][^()]{0,60}|"
    r"(?:\)|\d%?|\bsoy|\bgluten|\bwheat|\bmustard|\bstarch|\bgum) ?-? ?\( ?not (?:in|during) (?:passover|pesach) ?\)")
YEAR_ONLY = r"\bfor year[- ]round use only\b|\byear[- ]round (?:use )?only\b|לימות השנה בלבד|\bcontains cha?o?metz\b|\b(?:product|item) is cha?o?metz\b(?![ -]free)|\bמכיל(?:ה)? חמץ\b"
NO_CHAMETZ = r"\b(?:לא|אינו|אינה) מכיל(?:ה)? חמץ\b"
# "Other flavors may not be kosher": what is denied of other products is no denial of this one.
OTHER_GOODS = (r"(?:^|[.;·!?]|\b(?:as|while|because|since|although|but)\b) ?(?:(?:our|all|the|some|many|most|of) )*other (?:flavou?rs?|varieties|products?|items?|sizes?|packages?|versions?)"
               r"(?: in (?:this|the|our) \w+)? (?:are|is|do|does|may|might)(?:n't| not)(?: \w+){0,2}? (?:kosher|certified)(?:[ -]for[ -](?:passover|pesach))?\b")
# A condition, a question, a claim that lapsed or is awaited, or talk of other products: no claim about this one.
_CLAIM = r"\b(?:kosher|certified|approved|suitable|mehadrin)" + _KIND + r"[ -]for[ -](?:use (?:on|during) )?(?:passover|pesach)\b"
ONLY_WHEN = (
    r"\bfor (?:passover|pesach)(?: use)?[ :,(–—-]+(?:" + _IF + r"|(?:see|check|(?:please )?(?:consult|ask|contact))\b)(?:[^.;·]{0,60}?\bkosher[ -]for[ -](?:passover|pesach)\b)?|"
    r"\bfor (?:passover|pesach)(?:[ ,(–—:-]+(?:certification|supervision|status|approval|use))?(?:[ ,(–—:-]+(?:is|has|was|been|still|now|currently))*[ ,(–—:-]+(?:" + _LAPSED
    + r"|unknown|unconfirmed|unverified|uncertain|under review)\b|\bfor (?:passover|pesach) " + _STATUS + r" (?:(?:is|has|was|been) )*(?:not|never|invalid)\b|"
    r"\bfor (?:passover|pesach) (?:in |for )?\d{4} only\b|" + _CLAIM + r"(?: use)? ?[?]|"
    r"\b(?:look for|try|ask for|see|visit|for|also available:?)(?: (?:our|the|all|other|in))* kosher[ -]for[ -](?:passover|pesach)\b|"
    r"\b(?:look for|also try|try our|ask for|also available|coming soon|other|our(?! (?:products?|items?|foods?)\b))\b[^.;·]{0,40}?" + _CLAIM + r"|\bour (?:products|items|foods) " + _CLAIM + "|"
    r"\b(?:only|some|select(?:ed)?|certain|specific|seasonal|most|marked|labell?ed|stamped|bearing|carrying)\b(?:(?!\b(?:and|but|this|these)\b)[^.;·,!?]){0,60}?"
    r"\b(?:is|are|be) (?:also |now )?" + _CLAIM + r"|\bnot (?:all|every)\b[^.;·,!?]{0,40}?" + _CLAIM + "|"
    r"\b(?:if|when|unless|only)\b[^.;·!?]{0,30}?\b(?:marked|labell?ed|stamped|bearing|bears|indicated|stated|noted|shown)\b[^.;·!?]{0,40}?" + _CLAIM + "|"
    r"\b(?:may|might|could|should|would|will|to) (?:also |soon )?be (?:certified |considered )?" + _CLAIM + r"|\b(?:previously|formerly|once|awaiting|maybe|perhaps|possibly) " + _CLAIM + "|"
    r"\bkosher[ -]for[ -](?:passover|pesach) (?:(?:products?|items?) )?(?:varieties|versions?|are|available|information|status|seasonal)\b|"
    r"\bfor pesach (?:uniquement|seulement|si)\b|להשיג (?:גם )?ב?כשר(?:ות)? לפסח|שלנו הכשר(?:ה|ים|ות)? לפסח|(?:\bהאם\b|\bבעבר\b|\bאולי\b|\bבקרוב\b)[^.;·!?]{0,40}לפסח|"
    r"לפסח[^.;·!?]{0,30}(?:(?:בהליכי|בתהליך) (?:אישור|קבלה|קבלת|חידוש|רישוי)|ממתי(?:ן|נה) לאישור|בוטלה?\b|הושעתה\b)|"
    r"לפסח[ ,(–—-]+(?:(?:רק|אך ורק) (?!ל)|(?:בצירוף|בתנאי|כאשר|אם)\b|כש(?!ר))(?:[^.;·]{0,60}?כשר(?:ה|ים|ות)? לפסח)?")
YES_PASSOVER = (
    r"\b(?:kosher|certified|approved|suitable|acceptable|mehadrin)" + _KIND + r"[ -]for[ -](?:use (?:on|during) )?(?:the )?(?:passover|pesach)\b|"
    r"\b(?:passover|pesach) use\b|\b(?:including|incl\.?|includes) (?:passover|pesach)\b|"
    r"כשר(?:ה|ים|ות)?(?: (?:למהדרין|מהדרין|פרווה|חלבי|בשרי))* לפסח|\bמאושר(?:ת|ים|ות)?(?: לשימוש)? לפסח\b|\bייצור מיוחד לפסח\b|כולל(?:ת)? פסח|כשר(?:ה)? לכל (?:ימות )?השנה (?:וגם |ו)ל?פסח|"
    r"\b(?:cacher|cachere|kascher|casher|kasher) pour (?:la )?paques?\b")


def passover_words(text):
    """Whether the wording says for Passover, or not. A negated phrase never counts as a yes."""
    text = re.sub(PASSOVER_NOTE, " , ", re.sub(OTHER_GOODS, " . ", plain_text(text)))
    no = any(re.search(rx, text) for rx in NOT_PASSOVER) or bool(re.search(YEAR_ONLY, re.sub(NO_CHAMETZ, " ", text)))
    for rx in (*NOT_PASSOVER, ONLY_WHEN):
        text = re.sub(rx, " , ", text)
    return {"not": no, "yes": bool(re.search(YES_PASSOVER, text))}


# "השגחת הבד״צ לא כולל פסח" speaks for one hechsher only. Another one on the same package may cover Passover.
_ONE_HECHSHER = (r"\b(?:לא|אינו|אינה) כולל(?:ת)? (?:את )?(?:ימי |חג )?ה?פסח|\bלימות השנה(?: הרגילים)?(?: בלבד(?:,? ו?לא לפסח)?|,? ו?לא לפסח)|"
                 r"\b(?:not|does not) (?:including|include|cover(?:ing)?) (?:passover|pesach)\b")


_SUPERVISION = r"(?:ה?השגחת|ה?השגחה|ה?הכשר|ה?בד[\W_]{0,2}[ץצ]|\bsupervision|\bcertification|\bhechsher|\bhashgacha)[^.·,]{0,40}?"


def beside_a_seal(words):
    """The words in and around one seal: what they leave out, that hechsher leaves out."""
    return re.sub(_ONE_HECHSHER + r"|(?:חוץ מ|למעט |פרט ל|ללא )פסח", " השגחה לא כולל פסח ", plain_text(words))


def leaves_out(text):
    """When a hechsher says that it does not cover Passover: "split" if the package also says that it is kosher for Passover, "one" if it
    says no more about Passover. Empty when the wording is about the product itself."""
    if not passover_words(text)["not"]:
        return ""
    text = plain_text(text)
    rest = passover_words(re.sub(_ONE_HECHSHER, " , ", text))
    if rest["yes"] and not rest["not"]:
        return "split"
    return "" if passover_words(re.sub(_SUPERVISION + "(?:" + _ONE_HECHSHER + ")", " , ", text))["not"] else "one"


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


_WITH_IT = r"\b(?:kosher|dairy|meat|pareve|parve|parev|mehadrin|20\d\d|57\d\d)\b|(?<![א-ת])(?:כשר|פרווה|חלבי|בשרי|ל?מהדרין|ה?תש[א-ת\"״׳']{1,4})(?![א-ת])"


def bare_passover(seal, letter=False):
    """Which of the two readings have just "Passover" or לפסח beside the seal (with "letter", also a P that is not for pareve)."""
    out = []
    for r in (clean(seal.get(k)) for k in ("first", "second")):
        printed = r["beside"] + "·" + r["status"]
        pareve = re.search(r"\b(?:pareve|parve|parev)\b|פרווה|פאר(?:ע)?ווע", printed, re.I)
        said = {" ".join(re.sub(_WITH_IT, " ", x, flags=re.I).split()) for x in re.split(r"[·,;/|().]|\s[-–—]\s", printed)}
        out.append(any(re.fullmatch(r"(?:for )?(?:passover|pesach)|(?:ל|של )?פסח|כל[\"״]פ" + ("|(?:D[ -]*)?P" if letter and not pareve else ""), x, re.I) for x in said))
    return out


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


def holding(cat, ids, *readings):
    """Those of these agencies whose names or real seals hold every whole word that was read of a name that is cut off."""
    printed = {k: {w for s in cat.seals if s["id"] == k for w in s["telling"]} | cat.words_of[k] for k in ids}
    out = []
    for r in readings:
        whole = " ".join(w for w in (r["name"] + " " + r["hebrew"]).split() if "…" not in w and ".." not in w)
        words = {t for t in cat.telling(norm(whole)) if len(t) > 2}
        out += cat.named(whole)
        if any(cat.holders[w] <= 5 for w in words):     # "Rabbinat de …" can be anyone's
            out += [k for k in ids if all(any(near(w, p) for p in printed[k]) for w in words)]
    return [k for k in ids if k in out]


def held_against(cat, seal):
    """The pictures that did not match this seal: those that Claude called different, and all that the person was asked about."""
    asked = options(cat, compare_reads(cat, clean(seal.get("first")), clean(seal.get("second")))["ids"], known_codes(cat, seal.get("same"))) if seal.get("picked") else []
    return {*known_codes(cat, seal.get("different")), *asked}


def by_letters(cat, seal, sole=False):
    """The agencies this name or these letters can stand for, when no picture shows whose symbol it is: those whose picture nobody has seen, or the only one.
    Sole: also the only one on record with two letters."""
    first, second = readings = [clean(seal.get(k)) for k in ("first", "second")]
    both = set.intersection(*(set(cat.named_in(norm(r["name"] + " " + r["hebrew"]))) for r in readings))
    if len(both) == 1 and not any(cat.agencies[k]["pictures"] or k in cat.rabbinates.ids for k in both) and not first["registered"]:
        return list(both)
    code, shape = first["letters"], CLASS.get(first["shape"], first["shape"])
    if len(code) == 1 and code == second["letters"] and shape == CLASS.get(second["shape"], second["shape"]) == "box" and not first["marks"] + second["marks"]:
        return [k for k in cat.named_in(norm("square " + code)) if not cat.agencies[k]["pictures"]]             # the "Square K"
    if len(code) < 2 or code != second["letters"] or first["registered"] or second["registered"]:
        return []
    words = {t for r in readings for t in cat.telling(norm(r["name"] + " " + r["hebrew"])) if not t.isdigit()} - {fold(code.lower())}
    every = [k for k in cat.owners(code) if words <= cat.words_of[k] and k not in ("plain-k", "united-states-k")]
    refused = held_against(cat, seal)
    return [k for k in every if not set(cat.agencies[k]["pictures"]) & refused] or (every if len(every) == 1 and (sole or len(code) > 2 or cat.family(code) in ([], every)) else [])


def options(cat, ids, same=(), different=()):
    """Pictures for the person to choose from, at most ten, the ones that looked the same first. None that was already ruled out."""
    gone = set(different) - set(same)
    out = list(cat.looks(ids[0])) if len(ids) == 1 else []
    for key in ids if len(ids) > 1 else ():
        codes = cat.agencies[key]["pictures"]
        if codes:
            out.append(next((c for c in codes if c in same), codes[0]))
    out = [c for c in out if c not in gone]
    out.sort(key=lambda c: c not in same)
    return out[:10]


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
    every = [c for k in ids for c in (cat.looks(k) if k in found["fits"] else cat.agencies[k]["pictures"][:1])]
    shown, more = every[:14], every[14:34]
    seen = lambda codes: all(c in same + different for c in codes)
    if not seen(shown) and not (more and (seen(more) or set(same) & set(more))):        # the second sheet only comes after the first one
        return None, shown
    if not same and not seen(more):         # none of the likeliest ones: the others, before anybody is asked
        return None, [c for c in more if c not in different]
    hits = list(dict.fromkeys(cat.by_picture[c] for c in same))
    one = hits and hits[0] in found["fits"] and all(k in cat.twins(hits[0]) for k in hits[1:]) and not set(same) & set(different)
    return (hits[0] if one else None), []


def more_than(cat, key, read):
    """Whether the seal says more than this agency's name and place: then the name alone does not show whose it is."""
    said = read["name"] + " " + read["hebrew"]
    return bool(set(cat.telling(norm(said))) - cat.own_words(key)) or any(c.isalpha() and not re.match("[\u0000-\u024f\u0400-\u04ff\u0590-\u05ff]", c) for c in said)


def wording(seal):
    """The words that each reading has in and around the seal."""
    return [" · ".join(x for x in (r["name"], r["hebrew"], r["status"], r["beside"]) if x) for r in map(clean, (seal.get("first"), seal.get("second")))]


_JUST_KOSHER = {"kosher", "koser", "kasher", "cacher", "casher", "kascher", "koscher", "certified", "100", "כשר", "כשרה", "כשרות"}


def judge(cat, seal, photo, product_text, of_others=lambda key: (), lines=()):
    """One seal: what it is and what may be said about it. "of_others": the lines of the text that name another hechsher than this one."""
    out, first, second = judged(cat, seal, photo, product_text, of_others), clean(seal.get("first")), clean(seal.get("second"))
    ids = {"found": [out.get("id")], "choose": out.get("ids")}.get(out["state"], [])
    others = {k: whose for k in ids if (whose := not_his(cat, k, seal, lines)) is not None}
    if whose := next(filter(None, others.values()), ""):
        return {"state": "found", "id": whose, "status": cat.agencies[whose]["status"]}
    if others and (len(others) == len(ids) or cut_off(first) or cut_off(second) or not (first["name"] + first["hebrew"]).strip()):
        return {"state": "unknown", "read": first["hebrew"] or first["name"] or first["letters"] or "?", "closer": True}
    if others:
        out["ids"] = [k for k in ids if k not in others]
    said = lambda r: r["name"] + " " + r["hebrew"]
    same, different = (known_codes(cat, seal.get(k)) for k in ("same", "different"))
    if out["state"] == "choose" and options(cat, out["ids"], same) and not options(cat, out["ids"], same, different):
        out = {"state": "unknown", "read": said(first).strip() or first["letters"], "ruled_out": True}
    if out["state"] in ("read-again", "look", "narrow") or out.get("only_kosher") or not all(
            r["letters"] in ("", "BDZ") and cat.only_titles(said(r) if said(r).strip() else r["letters"]) for r in (first, second)):
        return out
    pictures = cat.looks(out["id"]) if "id" in out else []
    if out["state"] == "found" and set(same) & set(pictures):
        return out
    if not all(c in same + different for c in pictures):    # "Badatz Mehadrin" is on many seals: only the picture tells whose this one is
        return {"state": "narrow", "pictures": pictures}
    return {"state": "unknown", "read": said(first).strip() or first["letters"], "titles": True}


APPROVED = ("recommended", "import-only")       # only for a seal that matches the picture


def cut_off(read):
    said = " ".join((read["name"], read["hebrew"], read["beside"], read["status"]))
    return "…" in said or ".." in said


def not_his(cat, key, seal, lines=()):
    """For a seal that someone else also printed, told apart by the name in it or by an outline that only this one has: None when it can
    be this one's, otherwise whose it is, or "" when the name cannot be read. A seal without wording is told by its picture, unless one
    of the lines that the package says in words names the other one."""
    rule = cat.agencies[key].get("must_say")
    if not rule:
        return None
    plain = lambda text: " %s " % " ".join(map(fold, norm(text).split()))
    has = lambda text, wanted: any(plain(w) in text for w in wanted)
    reads = [clean(seal.get(k)) for k in ("first", "second")]
    inside = [plain(r["name"] + " " + r["hebrew"]) for r in reads]
    around = [w + plain(r["beside"] + " " + r["status"]) for w, r in zip(inside, reads)]
    lines = [(x, plain(x)) for x in lines]
    if any(r["shape"] == rule["shape"] or "wax-edge" in r["marks"] and rule["shape"] == "rosette" for r in reads):
        theirs = all(has(x, rule["otherwise"]) and not has(x, rule["words"]) for x in around) and not any(map(cut_off, reads))
        return "" if theirs else None           # his outline with the whole name of the other one: it takes a closer look
    worded = any("hebrew-ring" in r["marks"] for r in reads) or any(len(w) > 2 and (HEBREW.search(w) or cat.telling(w)) for x in inside for w in x.split())
    if not worded and not any(has(x, (*rule["words"], *rule["otherwise"])) for x in around):
        if any(has(x, rule["words"]) for _, x in lines):
            return None
        return next((k if k in cat.named(x) else "" for x, said in lines for w, k in rule["otherwise"].items()
                     if has(said, [w]) and (k in cat.named(x) or "…" in x)), None)
    found = [has(x, rule["words"]) for x in around]
    if all(found):
        return None
    unclear = any(found) or any(map(cut_off, reads))
    return next((k for w, k in rule["otherwise"].items() if not unclear and all(has(x, [w]) for x in around)), "")


def judged(cat, seal, photo, product_text, of_others):
    first = clean(seal.get("first"))
    if not seal.get("second"):
        return {"state": "read-again"}
    second = clean(seal["second"])
    found = compare_reads(cat, first, second)
    if not found["ids"]:
        words = [set(norm(" ".join((r["letters"], r["name"], r["hebrew"]))).split()) for r in (first, second)]
        return {"state": "unknown", "read": " ".join(x for x in (first["letters"], first["name"], first["hebrew"]) if x),
                **({"only_kosher": True} if words[0] and all(w <= _JUST_KOSHER for w in words) else {})}
    same, different = (known_codes(cat, seal.get(k)) for k in ("same", "different"))
    key = found["ids"][0]

    def is_it(k):
        status = cat.agencies[k]["status"]
        if status in ("recommended", "limited"):
            status = "recommended" if covers(cat.agencies[k], product_text, wording(seal), of_others(k)) else "limited"
        return {"state": "found", "id": k, "status": status}

    if not found["sure"]:
        key, look = by_the_pictures(cat, found, same, different)
        if look:
            return {"state": "narrow", "pictures": look}
        if not key and found["guess"] and all(c in different for c in options(cat, found["ids"])):      # it only shared a word with them
            return {"state": "unknown", "read": first["name"] or first["hebrew"]}
        return is_it(key) if key else {"state": "choose", "ids": found.get("spoken") or found["ids"], "same": same}
    out, agency = is_it(key), cat.agencies[key]
    status = out["status"]
    also = list(dict.fromkeys(cat.by_picture[c] for c in same if cat.by_picture[c] != key))
    rivals = found["bare"] + [b for b in found["beside"] if (len(first["letters"]) > 1 or cat.same_frame(b, first)) and b in found["fits"]
                              and cat.agencies[b]["status"] in APPROVED]
    # The photo is held against others too. When theirs alone is the same, and the letters fit it, it is theirs.
    theirs = also[0] if also and also[0] in found["fits"] and all(k in cat.twins(also[0]) for k in also[1:]) \
        and (agency["pictures"] or key == "plain-k") and all(c in different for c in cat.looks(key)) and not set(same) & set(different) else None
    rivals = [cat.agencies[b]["pictures"][0] for b in rivals if cat.agencies[b]["pictures"]][:5]
    if status not in APPROVED and rivals:
        # Real seals look like this one too: "not recommended" only after holding their pictures against it.
        shown = rivals
        if not all(c in same + different for c in shown):
            return {"state": "look", "id": key, "pictures": cat.looks(key) + shown}
        if theirs:
            return is_it(theirs)
        if any(c not in different for c in shown):
            return {"state": "choose", "ids": list(dict.fromkeys(also + [key])), "same": same}
    if status not in APPROVED and key != "plain-k" and any(c in different for c in agency["pictures"]) \
            and not any(c in same for c in agency["pictures"]):
        return {"state": "choose", "ids": found["ids"], "same": same}
    if status not in APPROVED:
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
    ids = [*also, key, *found["beside"], *found["owners"], *(cat.by_picture[c] for c in others)]
    return {"state": "choose", "ids": list(dict.fromkeys(ids)), "same": same}
