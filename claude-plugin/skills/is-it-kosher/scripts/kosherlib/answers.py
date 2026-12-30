"""The answer for a whole package. The sentences are fixed; they are never reworded."""
import functools
import re

from . import dates, drinks, foods, kitniyot, seals
from .catalog import COURT, LEVEL
from .spelling import HEBREW, fold, norm

ALSO = {"recommended": "also recommended", "import-only": "approved for import by the Chief Rabbinate of Israel, not recommended by a list here", "not-recommended": "not recommended",
        "conflicting": "conflicting rulings — check needed", "one-product": "only approved for something specific — check needed",
        "limited": "no ruling on record — check needed", "no-ruling": "no ruling on record — check needed",
        "no-picture": "no picture to compare — check needed"}
UNKNOWN_SEAL = "another symbol that could not be identified from this photo"
READ_SEAL = "another symbol, for which we have no ruling on record"
WHICH = "Which symbol matches yours?"
IS_THIS = "Is this your symbol?"
NO_CLOSEST = "If none of these matches exactly, do not pick the closest one."
SHOWN = "Just make sure the symbol on your package matches the one shown here exactly."
NO_PICTURE = "We have no picture of this symbol to compare with yours."
NAME_OF = "The name on this symbol is that of %s."
LETTERS_OF, LETTERS_KNOWN = "The letters on this symbol are those of %s.", "The letters %s are on record for a symbol whose agency is not known."
NO_PICTURE_OF_IT = "We have no picture of it to compare with yours, so this is not certain. Ask a rabbi before relying on it."
NOT_CERTAIN = "No picture settles whose it is, so this is not certain. Ask a rabbi before relying on it."
OTHER_PICTURE = "The picture we have of it did not match yours, so this is not certain. Ask a rabbi before relying on it."
ONLY_WORDS = ("⚠️ Check needed — supervision in words, no symbol", "The package says in words who supervises it, but we did not find a kosher "
              "symbol in this photo. Check the back of the package for the symbol, or ask a rabbi.")
ONLY_KOSHER = ("The symbol says only that the product is kosher. That word does not say who certified it. Look for another symbol on the package, "
               "or ask a rabbi.")
JUST_A_WORD = " The word “kosher” on the label does not say who certified it."
NAMED_NOT_KOSHER = "We did not find a kosher symbol in this photo, and the label names %s, which is not kosher."
_NOT_KOSHER_FOOD = re.compile(r"\b(pork|lard|shrimps?|prawns?|lobsters?(?! ?mushrooms?)|crabmeat|crabs?(?! ?apples?)|clams?|"
                              r"(?<!vegetarian )oyster(?: flavou?red)? sauce|(?<!chicken )(?<!turkey )(?<!poultry )(?<!beef )(?<!lamb )(?<!duck )(?<!veal )(?<!thigh )(?<!vegetarian )"
                              r"oysters?(?! ?(?:mushrooms?|crackers?|thighs?|cuts?|steaks?|blades?|bay(?! of)|shell calcium|plants?|kni(?:fe|ves)))|mussels?|"
                              r"scallops?|squid|calamari|octopus)\b(?! ?(?:-|flavou?r|style|seasoning|boil|free|substitute|alternative))")
_NOT_THE_FOOD = re.compile(r"\b(?:no|not|non|without|free of|free from|never|imitation|mock|vegan|vegetarian|veggie|plant[ -]based|meatless|faux|fake|for|like|with)[ -]+(?:\w+[ -]+){0,2}?"
                           r"(?=(?:pork|lard|shrimp|prawn|lobster|crab|clam|oyster|mussel|scallop|squid|calamari|octopus))\w+")
_SEAL_WORDING = re.compile(
    r"cholov\s*yisroel|chalav\s*yisrael|chalev\s*yisroel|חלב ישראל|pas\s*yisroel|פת ישראל|bishul\s*yisroel|בישול ישראל|"
    r"בהשגחת|כשר למהדרין|מהדרין|כשרות|certified\s+kosher|kosher\s+certified|kosher\s+certification|glatt\s+kosher|"
    r"rabbinically\s+supervised|under\s+(the\s+)?(rabbinical\s+|kosher\s+)?supervision\s+of|\bou[- ](d|p|pareve|dairy)\b|"
    r"\bkosher\b|כשר", re.I)
_ADDED = re.compile(r"\b(enriched|fortified|flavou?red|seasoned|with added)\b", re.I)
_NOT_SAID = re.compile(r"\bcolou?r(?:ed|ing)?:? (?:with )?(?:plain )?caramel\b|\bcaramel colou?r(?:ing)?\b|\b(?:no|not|non|never|without|free of|may contain|(?:notes?|hints?|aromas?) of)\b[^.;·\n]*", re.I)
_PUT_IN = re.compile(r"\b(?:natural|artificial) (?:\w+ ){0,2}flavou?r(?:s|ings?)?\b|\b(?:salted|smoked|cured|marinated|candied|roasted|electrolytes?|enhanced)\b")
_LISTED_IN = re.compile(r"\b(?:eggs?|milk|whey|casein(?:ate)?|cheese|butter(?! ?(?:beans?|lettuce))|cream(?! of)|oils?|flavou?rs?|flavou?rings?|salt|spices?|"
                        r"gelatine?|wine)\b")
CUT_OFF = "Only part of the name on the symbol can be read in this photo. Take a closer photo that shows the whole symbol, or ask a rabbi."
TOO_SMALL = "The name on the symbol cannot be read in this photo. Take a closer photo that shows the whole symbol, or ask a rabbi."
RULED_OUT = "We compared this symbol with the pictures we have of symbols like it, and none of them matches. Ask a rabbi before relying on it."
NOT_CLEAR = "This photo does not show the symbol clearly enough to match it with a picture. Take a closer photo of the symbol, or ask a rabbi."
A_COURT, A_LEVEL = "“Badatz” or “beis din” means a rabbinical court.", "“Mehadrin” is a level of kashrus."
ONLY_TITLES = "The words on this symbol do not show whose it is. Look for the name of a rabbi, a community or a city printed with them, or ask a rabbi."
NOT_SETTLED = "We could read the wording on this symbol, but not settle whose symbol it is. Ask a rabbi before relying on it."
LINE_CUT_OFF = "Only part of the name can be read in this photo. Take a photo of the whole line, or ask a rabbi."
_CUT = re.compile(r"…|\.\.")
_NO_NAME = re.compile(r"(?:בהשגחת|בפיקוח|באישור|supervision of(?: the)?|certified by(?: the)?|under(?: the)?(?: sup\w*)?)[ .,:]*$", re.I)
IMPORT_ONLY = "ℹ️ Approved for import by the Chief Rabbinate of Israel, not on a list that recommends it — "
SOME_DO_NOT_RELY = "Some rabbinic authorities do not rely on that import list. Ask your rav before relying on it."
ON_NO_LIST = "It is not on any of the lists here, so we cannot say it is recommended. Ask your rav before relying on it."
NOT_EXEMPT = {
    "mouth": "This goes in the mouth, is swallowed, or is medicine/a supplement — those are not treated like ordinary non-food items. "
             "Ask a rabbi (especially for Pesach) before relying on it without certification.",
    "unconfirmed": "This could not be confirmed as a non-food product from the photo, so it is not treated as exempt from needing a "
                   "hechsher. Check the symbol, or ask a rabbi."}


def titles(text):
    """What the words mean that stand on many hechsherim."""
    return "".join(s + " " for rx, s in ((COURT, A_COURT), (LEVEL, A_LEVEL)) if rx.search(norm(text)))


def words_for(cat, key, status, picked=False):
    """The answer for one agency: headline, plain sentence, reason, source."""
    agency, words = cat.agencies[key], cat.load("words")
    if "israel" in agency:
        return {"head": words["noRuling"]["found"]["head"].replace("{name}", agency["name"]), "plain": "%s %s %s" % (
            "You picked this symbol. If it matches yours exactly:" if picked else "We identified the symbol.", agency["israel"]["what"], ON_NO_LIST)}
    if agency["status"] == "import-only":
        return {"head": IMPORT_ONLY + agency["name"], "plain": " ".join((
            "You picked this symbol. If it matches yours exactly:" if picked else "We identified the symbol. " + SHOWN, on_record(cat, key, "it"), SOME_DO_NOT_RELY))}
    if "answer" not in agency:
        return {k: v.replace("{name}", agency["name"]) for k, v in words["noRuling"]["picked" if picked else "found"].items()}
    texts = agency["answer"]
    if picked:
        if status == "limited" and agency["status"] == "recommended":       # outside what the listing covers
            return dict(texts["beyond"], plain=cat.sentences["picker-selected-check"])
        return texts["picked"]
    if "within" in texts:
        return texts["within"] if status == "recommended" else texts["beyond"]
    return texts["found"]


RULED = {"recommended": "%s is recommended.", "import-only": "No list here recommends %s.", "not-recommended": "%s is not recommended.", "conflicting": "There are conflicting rulings on %s.",
         "one-product": "%s is only approved for something specific.", "limited": "%s is recommended for some products only."}


def on_record(cat, key, name):
    """What is on record for an agency, in a sentence. Nothing when there is no ruling."""
    status = cat.agencies[key]["status"]
    if status == "limited" and cat.agencies[key]["basis"] == ["kosharot-mehadrin"]:
        return "Kosharot recommends only the mehadrin level of %s." % name
    by = cat.recommended_by(key).get("recommended_by") if status == "recommended" else cat.elsewhere(key, name) if status in RULED else None
    return " ".join(filter(None, (RULED[status] % name, by))) if status in RULED else ""


def in_full(cat, key):
    """An agency's name; where that is only letters, with what they stand for. Nothing when nobody knows whose the letters are."""
    a = cat.agencies[key]
    unknown = "not verified" in a["card"].get("agency", "")
    if not re.fullmatch("[A-Z]+", a["name"]):
        return "" if unknown and re.fullmatch(r"[A-Z]{2,4} (Kosher|\(.*\))", a["name"]) else a["name"]        # a name made from the letters
    full = next((n for n in a["names"] if n.upper() != a["name"] and not HEBREW.search(n)), "")
    return full if a["name"] in full else "%s (%s)" % (a["name"], full) if full else "" if unknown else a["name"]


def connected(cat, key):
    """The agency this one is linked to without being the same one: how, and what is on record for that agency. No ruling passes over."""
    to = cat.agencies[key].get("connected")
    if not to:
        return {}
    ruled = on_record(cat, to["id"], to["name"])
    ruled = ruled + " That is not a ruling on this symbol." if ruled else "%s has no ruling on record either." % to["name"]
    return {"connected_to": {"say": "%s with %s. %s %s" % (
        "Probably connected" if "probably" in to else "Connected", to["name"], to["how"], ruled), "link": to["link"]}}


def not_kosher_food(product, kind, label):
    """Pork or shellfish that the package names as the food itself or among its ingredients. Empty when it names none."""
    said = seals.plain_text(label)
    for rx in seals.NO_EVIDENCE:
        said = re.sub(rx, " , ", said)
    for text in (seals.plain_text(product), seals.plain_text(kind), *(m[1] for m in re.finditer(seals.LISTED, said))):
        m = _NOT_KOSHER_FOOD.search(_NOT_THE_FOOD.sub(" ", text))
        if m:
            return m[1]
    return ""


_WINE = re.compile(r"(?<![א-ת])(?:ה?יין|יינות|מיץ ענבים)(?![א-ת])|\b(?:vin|vino|vinho|wein|вино)\b", re.I)
NOT_ALL_EAT = "Ashkenazim generally do not eat kitniyot on Pesach — ask your rabbi."
NOT_ITS_PASSOVER = " That wording stands with %s, not with %s."
OF_ANOTHER = " %s, and nothing shows that %s stands behind it for Passover too: ask a rabbi."
# Words that name nobody and hold what is also the name of a hechsher ("this is kosher"), or a rabbi who only is to be asked.
_NAMES_NOBODY = re.compile(r"ל?מהדרין מן המהדרין|mehadrin min ha-?mehadrin|(?<![א-ת])זה (?=כשר)|\bkfp\b|\bunder (?:the )?(?:(?:strict|constant|close|full|rabbinic|rabbinical|orthodox) )*supervision\b(?! (?:of|by)\b)|"
                           r"\b(?:consult|ask|contact)(?: with)? (?:\w+ ){0,3}(?:rabbi|rav|rabbinate)\b", re.I)
_BEFORE_A_NAME = re.compile(r"(?<![א-ת])(?:ב?השגחת|ב?פיקוח|ב?אישור|ה?רב|ע[\W_]?י)(?![א-ת])|\b(?:certified|certification|under|the|strict|supervis\w+|surveillance|sous|la|du|de|of|by|rabbi|rav|rabbin)\b(?!…|\.\.)", re.I)
_SUPERVISED = re.compile(r"בהשגחת|בפיקוח|באישור|הרב |(?<![א-ת])[הב]?רבנות|בד[\W_]{0,2}[ץצ]|\b(?:supervis\w+|certified by|hashgacha|under the|rabbi|rabbinate|beth din|beis din|surveillance|contr[oô]le|vaad)\b", re.I)


def printed_kitniyot(words):
    """What the label says of kitniyot, as it is printed, and in English."""
    if re.search("לי?פתית|קנולה", words):
        return words + (" (for those who eat canola)" if "לאוכלי" in words else " (contains canola)")
    return "לאוכלי קטניות / מכיל קטניות (for kitniyot eaters / contains kitniyot)"


def something_added(food, label):
    """Whether the label says that this plain food has something in it, or was treated, that its name does not tell."""
    food, said = seals.plain_text(food), _NOT_SAID.sub(" ", label)
    for rx in seals.NO_EVIDENCE:
        said = re.sub(rx, " , ", seals.plain_text(said))
    found = [m[0] for m in _PUT_IN.finditer(said)] + [w[0] for m in re.finditer(seals.LISTED, said) for w in _LISTED_IN.finditer(m[1])]
    return any(w[:3] not in food and not (w == "roasted" and re.search("coffee|espresso|cocoa", food)) for w in found)


def needed(cat, given, product, kind, label):
    """(yes, usually-not, not-food, mouth or unconfirmed, the kind of drink). What the reading claims must be true of the food named."""
    said, text = str(given.get("needs_symbol") or ""), product + " " + kind
    items = cat.load("plain-foods")["items"]
    if said == "not-food":
        return {"non-food": "not-food", "mouth": "mouth"}.get(foods.not_food(items, product, kind), "unconfirmed"), None
    drink = drinks.requirement({"text": text}) if text.strip() else None
    if drink and drink["requirement"] == "generally-not-required" and not drinks.is_a_spirit(product, kind):
        drink = None                                                    # brown sugar with bourbon is no bourbon, and rye bread no whisky
    if drink and drink["requirement"] == "generally-not-required":      # the label can say grapes, milk, flavors or a sherry cask
        drink = drinks.requirement({"text": text + " " + _NOT_SAID.sub(" ", label)}) or dict(drink, requirement="required")
    if drink:
        return "usually-not" if drink["requirement"] == "generally-not-required" else "yes", drink
    plain = said == "usually-not" and foods.is_plain(items, product, kind, cat.load("produce")["items"]) and not (
        _ADDED.search(label) or something_added(text, label))
    return "usually-not" if plain else "yes", None


def past_passover(text, now=None):
    """The sentence about a label whose Passover is over. The year may stand after the words about kitniyot."""
    over = dates.past_passover(text + " . " + kitniyot.without(text), now or dates.today())
    return " The label names a Passover that is over, %s: ask a rabbi whether that still counts." % over if over else ""


def passover_line(says, seal_known, letter, text, over="", eats="", whose="", only_letter=False):
    """"only_letter": it stands on a P beside the symbol, and on no wording. "eats": what those whom it is for eat, or "none" for no kitniyot in it. "whose": the hechsher that the wording is of, where it is another one. "over": what past_passover says."""
    about = " — the label says it has no kitniyot." if eats == "none" else " — for those who eat %s. %s" % (eats, NOT_ALL_EAT) if eats else " (kitniyot not known) — " + (
        "the label mentions kitniyot, but not plainly; ask your rabbi." if kitniyot.mentioned(text)
        else "the label does not say whether it has any; ask your rabbi if that matters.")
    about += whose + over
    if says.get("split"):
        return ("the package says both. One hechsher on it does not cover Passover%s, and other wording says Kosher for Passover. For Passover, rely "
                "only on the hechsher that covers it" % (" (%s)" % says["who"] if says.get("who") else "") + about)
    if says.get("one"):
        return ((says.get("who") or "a hechsher on the package") + " says that it does not cover Passover, and no Kosher for Passover wording was read, so it is not confirmed "
                "for Pesach. Look for כשר לפסח on the package or ask a rabbi.")
    if says["not"]:
        return "label says NOT Kosher for Passover."
    if says["yes"] or letter:
        return ("The P beside the symbol means Kosher for Passover" if only_letter else "Kosher for Passover wording read on the label") + about + (
            "" if seal_known else " No symbol was confirmed that stands behind it, so it is not confirmed for Pesach.")
    return ("not confirmed for Pesach%s. Look for כשר לפסח on the package or ask a rabbi."
            % (" — the verdict above is year-round only" if seal_known else ""))


def in_words(cat, given, spoken_for=()):
    """Supervision that the package states in words, without a symbol: what is on record for whoever it names. Not for an agency
    whose symbol is on the package as well: that one has its own answer."""
    out, before = [], {}
    for line in lines_of(given):
        parts = supervisors(cat, line)
        ids = [k for _, those in parts for k in those]
        if ids and tuple(ids) in before:            # the same line in another language
            before[tuple(ids)]["line"] += " · " + line
            continue
        if ids and all(set(those) & set(spoken_for) for _, those in parts):
            continue
        parts = [(part, those) for part, those in parts if not set(those) & set(spoken_for)]
        ids, says = [k for _, those in parts for k in those[:5]], ["The package says this in words, without a symbol to compare."]
        if any(len(those) > 1 for _, those in parts):
            says.append("The words can fit more than one agency.")
        for part, those in parts:
            for k in those[:5]:
                a = cat.agencies[k]
                says.append(on_record(cat, k, a["name"]) or ("%s: %s %s" % (a["name"], a["israel"]["what"], ON_NO_LIST) if "israel" in a else
                                                             "%s has no ruling on record." % a["name"]))
                if a["status"] == "import-only":
                    says.append(SOME_DO_NOT_RELY)
            if not those:
                says.append(("“%s”: " % part if len(parts) > 1 else "") + (
                    LINE_CUT_OFF if _CUT.search(part) or _NO_NAME.search(part) else
                    "The name does not match any agency on record. Ask a rabbi before relying on it." if cat.telling(norm(part)) and not cat.only_titles(part) else
                    titles(part) + "The words do not show which agency it is. Ask a rabbi before relying on it."))
        if any(cat.agencies[k]["status"] in ("recommended", "import-only") for k in ids):
            says.append("The words alone do not show who certified this package.")
        links = [read_about(cat, k) for k in ids if "israel" in cat.agencies[k]]
        out.append({"line": line, "say": " ".join(says), **({"about": links} if links else {})})
        before[tuple(ids)] = out[-1]
    return out


# "... of the Badatz of X and the Rabbinate of Y"
_AND = re.compile(r"\s+(?:(?:and|et|y|und|&|\+)\s+(?=(?:(?:the|of|by|under|du|de|la|le|del|der|des|supervision|chief|local|grand)\s+)*"
                  r"(?:rabb?i|rabb?an|rabb?in|rav\b|dayan\b|badat|(?:beth?|beis|beit) din|va'?ad))|ו(?=[בה]?(?:ה?רבנות|ה?בד[\"״”'׳]*[ץצ]|ה?רב |ה?מועצה|השגחת|פיקוח|אישור)))", re.I)


def supervisors(cat, line):
    """[(words, agencies they can mean)], one for each supervisor that a line of words names."""
    whole, mehadrin = named_by(cat, line), bool(_TIER.search(line))
    parts = [(p.strip(), named_by(cat, p, mehadrin)) for p in _AND.split(line)]
    found = [k for _, those in parts for k in those]
    if len(parts) < 2 or not found or not set(whole) <= set(found) or len(whole) == 1 < max(len(those) for _, those in parts):
        return [(line, whole)]
    approval = [x for x in parts if x[1] and set(x[1]) <= {"chief-rabbinate-of-israel", "chief-rabbinate-import-approval-marking"}]     # beside a certifier
    return [x for x in parts if x not in approval] or parts


_TIER = re.compile("mehadrin|מהדרין", re.I)


# What a line says of Passover and kitniyot is no part of the name in it.
_OF_PASSOVER = re.compile(r"[ ,(–—-]*(?:(?:kosher|[ck]as?c?her|koscher) (?:pour|para|per|für|voor|le) (?:p[eé]ss?ac?h|pesaj)|(?:רק )?(?:לאוכלי|המ?כילה?|מכילה?) (?:קי?טניו?ת|לי?פתית|קנולה)|(?:לא|אינו|אינה) כוללת? (?:את )?(?:ימי |חג )?ה?פסח|"
                          r"(?:חוץ מ|למעט |פרט ל)פסח|[בל](?:כל )?ימות השנה(?: בלבד)?|for (?:those who |people who )?(?:eat |consume )?kitni\w+(?: eaters)?|contains kitni\w+|"
                          r"(?:does not (?:include|cover)|not (?:including|covering)|except|excluding) (?:passover|pesach)|for year[- ]round use only)\)?(?![\wא-ת])", re.I)


_CERTIFIED_BY = re.compile(r"\b(?:certifi[ée]e?s?|certificad[oa]s?|certificat[oa]|zertifiziert|gecertificeerd)\s+(?:(?:kosher|kasher|koscher|ca(?:s|c|sc)her)\s+)?"
                           r"(?:par|por|da|dal|dalla|von|durch|door)\b\s*(?:(?:l|d|de l)[’'](?!mehadrin)|(?:la|le|las|los|les|el|das|der|die|den|het)\s+(?=(?-i:[A-Z]{2})\b))?\s*|"
                           r"(?:בהשגחת|באישור|בפיקוח|בהכשר) ?(?:ה ?[-־–]? ?)?(?=[A-Z]{2})", re.I)
# "this product is kosher" is no name, and "l'Orthodox Union" is two words
_NO_PART_OF_IT = re.compile(r"(?<![א-ת])ה?(?:מוצר|יין|מאכל|מזון)(?:ים|ות)? (?:זה|אלו|אלה) (?=כשר)|\b(?:this|these|the) (?:products?|items?|foods?|wines?) (?:is|are) |"
                            r"\b[ld][’'](?=(?:orthodox|union|O\.?[UK])\b)", re.I)
# "C.I.O.P."; of two letters only "O.K. Kosher" and "O.U. Certified": others are a country (U.K.) or somebody's initials (M.K. Stern)
_DOTTED = re.compile(r"\b(?:[A-Z]\.){2,}[A-Z]\b\.?|\bO\.[KU]\b\.?(?=\s*(?:[,;)]|$|-?(?i:kosher|certifi|laborator|supervision|symbol|kasher|casher|koscher|pareve|parve|dairy)))")


def named_by(cat, line, mehadrin=None):
    line = _OF_PASSOVER.sub(" ", line).strip(" ,") or line
    line = re.sub(r"(?<=\w )of (?=yerushala)", "", line, flags=re.I)       # "Badatz of Yerushalayim", not the poultry Of (עוף) Yerushalayim
    line = _CERTIFIED_BY.sub("certified by ", re.sub(r"(?<![^\s,;(])[^\W\d_]{1,3}…[^\W\d_]{1,3}(?![^\s,;)])", " ", _NO_PART_OF_IT.sub("", line)))       # "I…UD" is no code
    line = re.sub(r"\b[dl][’'](?=([^\W\d_]{4,}))", lambda m: "" if fold(norm(m[1])) in cat.holders and fold(norm(m[0] + m[1])) not in cat.holders else m[0], line, flags=re.I)     # "Dayan d'Amsterdam"
    joined = _DOTTED.sub(lambda m: m[0].replace(".", ""), line)
    named = in_a_line(cat, joined, mehadrin) or in_a_line(cat, line, mehadrin)
    ids = [k for k in dict.fromkeys([*named, *(k for others, _ in named.values() for k in others)])
           if k in named or mehadrin or _TIER.search(line) or not _TIER.search(cat.agencies[k]["name"])]
    for word in re.findall(r"\b[A-Z]{3,6}\b|\bcRc\b|(?:(?<=\bby )|(?<=\bBY )|(?<=\bthe )|(?<=\bTHE )|(?<=\b[Uu]nder )|(?<=\bUNDER )|(?<=\bof )|(?<=\bOF ))[A-Z]{2}\b|"
                           r"\b[A-Z]{2}(?=[ -](?:[Kk]osher|KOSHER|[Cc]ertif|CERTIF))|^O[KU](?=,|$)", joined):     # "Certified by KLBD", "OU Kosher"
        word = word.upper()
        if word not in ("BDZ", "KOSHER", "PAREVE", "DAIRY", "MEAT", "UNDER", "THE", "AND", "FOR", "USA"):
            held, code = cat.carriers(word), fold(word.lower())
            if not any(code in n and len(n) > 1 for k in held if k in named for n in cat.standing(k, joined)):       # "MK Montreal" is one of those with an MK
                ids += [k for k in held if k not in ids]
    if "orthodox-union" in ids and not re.search("kitni|קי?טני", line, re.I):
        ids = [k for k in ids if k != "ou-kitniyot"]
    return [k for k in ids if k != "chief-rabbinate-of-israel"] or ids       # beside a certifier it approves the import


_RANKS = {fold("grand"), fold("chief")}


def in_a_line(cat, line, mehadrin=None):
    """The agencies that a line of words names, without those it only resembles: there is no picture to rule them out."""
    out, gone, said = {}, set(), set(cat.telling(norm(line)))
    folded = lambda text: " %s " % " ".join(map(fold, norm(text).split()))
    for k, (others, doubtful) in cat.named(line, mehadrin).items():
        title, own = cat.by_title(k, line), cat.own_words(k)
        standing, more = cat.standing(k, line), said - cat.titles - cat.town(k) - _RANKS
        only_town = bool(standing) and all(set(n) <= cat.town(k) for n in standing)
        if title == "alone" or doubtful and not title and cat.foreign(k, line, 1 if only_town else 2, own | cat.titles):
            gone.add(k)                         # "Rabbi Cohen, Manchester" is not the agency of that town
            continue
        name = min((n for n in map(folded, cat.agencies[k]["names"]) if n in folded(line) and n.count(" ") > 2), key=len, default="")
        others = [o for o in others if only_town or not more or more & cat.words_of[o]]
        others = [o for o in others if (said - own) & cat.words_of[o] or doubtful and k != "chief-rabbinate-of-israel"
                  and any(name in folded(n) for n in cat.agencies[o]["names"])]
        out[k] = (others, doubtful)
    out = {k: ([o for o in others if o not in gone], doubtful) for k, (others, doubtful) in out.items()}
    plain = [k for k, (_, doubtful) in out.items() if not doubtful]
    contained = lambda k, p: (theirs := cat.standing(p, line)) and all(any(set(n) <= set(t) for t in theirs) for n in cat.standing(k, line))
    for k in [k for k in out if k not in plain and any(said & cat.words_of[k] <= cat.words_of[p] and contained(k, p) for p in plain)]:     # "Kosher Miami" names the one that is called so
        del out[k]
    printed = cat.printed_in(line)              # what stands on a real seal: a name that is part of it names nobody else
    if printed and not set(printed) & set(out):
        words = set().union(*printed.values())
        within = lambda k: any(set(n.split()) <= words for n in map(folded, cat.agencies[k]["names"]) if n in folded(line))
        return {**dict.fromkeys(printed, ([], False)), **{k: those for k, those in out.items() if not within(k) and k != "mehadrin-min-hamehadrin"}}
    return out


def read_about(cat, key):
    """A page about an Israeli certifier that is on no list: its own website where it has one."""
    a = cat.agencies[key]
    return {"say": "The website of %s:" % a["name"] if "website" in a["israel"] else "More about %s:" % a["name"], "link": a["link"]}


_OFFICES = COURT, re.compile("רבנות|rabb?[ai]n[au]te?", re.I), re.compile("vaad|(?<![א-ת])ה?ועד", re.I), re.compile(r"(?<![א-ת])ה?רב(?![א-ת])|\b(?:rabbi|rav)\b", re.I)


def can_be_its_own(cat, key, line, whose):
    """Whether a line that names nobody can be about this agency: "under the supervision of the Badatz" beside the seal of a badatz."""
    names = " · ".join(map(norm, cat.agencies[key]["names"]))
    return not whose and not _CUT.search(line) and not cat.foreign(key, line, 1, cat.titles) and all(rx.search(names) for rx in _OFFICES if rx.search(norm(line)))


def lines_of(given):
    lines = given.get("in_words")
    return [x.strip() for x in ([lines] if isinstance(lines, str) else lines if isinstance(lines, list) else []) if isinstance(x, str) and x.strip()]


def package(cat, given):
    """What to do next, or the final answer, for what was read on a package. With several seals, each of them gets an answer."""
    out = decide(cat, given)
    of, ids, found, rest = out.pop("of", []), out.pop("ids", []), seals_of(given), []
    if out["next"] not in ("answer", "ask"):
        return out
    offered = lambda step: [cat.by_picture[c] for q in step["seals"] for c in q["pictures"]]
    if out["next"] == "ask":
        of, ids = [q["seal"] for q in out["seals"]], offered(out)
    for i, s in enumerate(found, 1):
        if i in of or len(found) < 2:
            continue
        one = decide(cat, dict(given, seals=[s]), alone=True)
        ids = ids + (one.pop("ids", []) if one["next"] == "answer" else offered(one))
        if one["next"] == "answer":             # what is about the whole package is said once, in the main answer
            part = {k: v for k, v in one["answer"].items() if k not in ("close", "passover", "ask_link")}
            part.update({k: one[k] for k in ("read", "more") if k in one})
        else:
            part = {"next": "ask", **{k: v for k, v in one["seals"][0].items() if k != "seal"}, **{k: one[k] for k in ("say", "note", "do") if k in one}}
        twin = next((p for p in rest if {k: v for k, v in p.items() if k != "seal"} == part), None)
        if twin:
            twin["seal"].append(i)
        else:
            rest.append({"seal": [i], **part})
    words = in_words(cat, given, ids)
    if out["next"] == "ask" and (rest or words):
        out["do"] = "First give the person every answer in \"other_seals\" and \"in_words\". Then: " + out["do"]
    return dict(out, **({"seal": of} if out["next"] == "answer" and len(found) > 1 else {}), **({"other_seals": rest} if rest else {}),
                **({"in_words": words} if words else {}))


def seals_of(given):
    found = given.get("seals")
    return [s for s in found if isinstance(s, dict)] if isinstance(found, list) else []


# What Claude understood the label to say, in words that the rules for wording know. It only ever makes an answer more careful.
LABEL_SAYS = {"not-kosher": "Not kosher", "not-certified": "Not certified by the OU", "not-for-passover": "Not for Passover", "not-mehadrin": "Not Mehadrin",
              "kitniyot": "For those who eat kitniyot"}


def decide(cat, given, alone=False):
    """The next step or the answer. "of" holds the numbers of the seals it speaks for. Alone: one of several seals, for its own sake."""
    photo = given.get("photo") if isinstance(given.get("photo"), dict) else {}
    found = seals_of(given)
    product, kind, label = (str(given.get(k) or "") for k in ("product", "product_type", "label"))
    meant = given.get("label_says") if isinstance(given.get("label_says"), list) else [given.get("label_says")]
    label = " · ".join(filter(None, [label, *lines_of(given), *(LABEL_SAYS[k] for k in LABEL_SAYS if k in meant)]))
    passover, about = bool(given.get("passover")), " · ".join((product, kind, label))
    first = [seals.clean(s.get("first")) for s in found]
    say = cat.sentences
    # What the package says, a statement each. "Rabbi A. Cohen" is one name.
    statements = list(filter(None, map(str.strip, [*lines_of(given), *re.split(r"(?<!(?<!\w)[A-Za-zא-ת])\.|[;·\n]", str(given.get("label") or ""))])))
    about_whom = functools.lru_cache(None)(lambda line: {k for _, those in supervisors(cat, line) for k in those})

    def of_others(key):
        """The statements that name another hechsher than this one, and not this one."""
        own, court = {key, *cat.rabbinates.levels_of(key)}, any(COURT.search(norm(n)) for n in cat.agencies[key]["names"])
        return [x for x in statements if _TIER.search(x) and _SUPERVISED.search(x) and not own & about_whom(x) and (
            about_whom(x) or cat.telling(norm(x)) or COURT.search(norm(x)) and not court)]

    def offered(r, s):
        """The pictures that the person is asked about, for a seal that the comparing left open."""
        reads, different = [seals.clean(s.get(k)) for k in ("first", "second")], seals.known_codes(cat, s.get("different"))
        fits = seals.holding(cat, r["ids"], *reads) if _CUT.search(" ".join(seals.wording(s))) else r["ids"]
        return seals.options(cat, fits, r["same"], different)

    results = []
    for s in found:
        r, pick = seals.judge(cat, s, photo, about, of_others, statements), str(s.get("picked") or "")
        nothing = r["state"] == "unknown" and not r["read"]
        if pick.lower() == "none":                          # the person has the package, and says that no picture matches
            r = {"state": "unknown", "read": "", "none": True}
        elif pick and (nothing or r["state"] == "choose"):  # only an answer to the question about this seal, or for one that cannot be read
            if pick in cat.by_picture and seals.not_his(cat, cat.by_picture[pick], s, statements) is None and (nothing or pick in offered(r, s)):
                key = cat.by_picture[pick]
                status = cat.agencies[key]["status"]
                if status in ("recommended", "limited") and not seals.covers(cat.agencies[key], about, seals.wording(s), of_others(key)):
                    status = "limited"
                r = {"state": "picked", "id": key, "status": status}
        results.append(r)
    again = [i + 1 for i, r in enumerate(results) if r["state"] == "read-again"]
    if again:
        return {"next": "read-again", "seals": again,
                "do": "Read each of these seals a second time from an enlarged crop, without looking at the first reading. "
                      "Put it in \"second\" and run this command again."}
    second = [seals.clean(s.get("second")) for s in found]
    differ = [(i, a["beside"] or a["status"], b["beside"] or b["status"]) for i, (a, b) in enumerate(zip(first, second), 1)
              if seals.marked(a) and seals.marked(b) and seals.marked(a) != seals.marked(b)]
    if differ:
        return {"next": "read-again", "seals": [i for i, _, _ in differ],
                "do": "The two readings do not agree on what is printed beside the seal: " + "; ".join("seal %d: “%s” and “%s”" % x for x in differ)
                      + ". Look once more at an enlarged crop, correct the reading that was wrong, and run this again. If you cannot tell which is "
                        "right, write both in \"beside\" in both readings."}
    if not found and not given.get("searched"):
        return {"next": "search", "do": "No seal was entered. Look again at the whole package in enlarged pieces (the crop "
                "command makes them), beside the product name, the net weight and the bar code. Then run this again with "
                "any seal you found, or with \"searched\": true."}

    def is_green(r):
        if r["state"] == "found":
            return r["status"] == "recommended"
        return r["state"] == "picked" and words_for(cat, r["id"], r["status"], True)["plain"] == say["picker-selected-recommended"]

    # The year on a wine is its vintage. For Passover it is as good in later years.
    wine = (drinks.requirement({"text": product + " " + kind}) or {}).get("category") in ("wine-liqueur", "grape-juice") or _WINE.search(product + " " + kind)
    over = lambda text: "" if wine else past_passover(text, given.get("today"))
    readings = [" · ".join(x) for x in zip(*map(seals.wording, found))]         # what each of the two readings saw on all the seals
    either = " · ".join([label, *readings])
    green = [r for r in results if is_green(r)]
    approved = green or [r for r in results if r["state"] in ("found", "picked") and r["status"] == "import-only"]
    maybe = [i for i, r in enumerate(results) if r["state"] == "look"]
    narrow = [i for i, r in enumerate(results) if r["state"] == "narrow"]
    clash, notes = seals.conflicts(label, first + second, passover)
    for_passover = seals.together(kitniyot.passover_said, label, readings)
    left_open = "passover-unclear" in meant or bool({seals.NOT_KOSHER, seals.NOT_VALID} & set(clash))      # then no wording is a yes for Passover
    for_passover["yes"] = for_passover["yes"] and not left_open
    its_own = lambda s: [seals.beside_a_seal(w) for w in seals.wording(s)]
    others = {x: seals.beside_a_seal(x) for x in statements if seals.passover_words(x)["not"] and about_whom(x)}
    theirs = functools.reduce(lambda text, x: text.replace(x, others[x]), others, label)
    left_out = {seals.leaves_out(" · ".join([theirs, *x])) for x in zip(*map(its_own, found))} or {seals.leaves_out(theirs)}
    who = [r["id"] for r, s in zip(results, found) if r["state"] in ("found", "picked") and all(seals.leaves_out(w) == "one" for w in its_own(s))]
    who += [next(iter(about_whom(x))) for x in others if seals.leaves_out(others[x]) == "one" and len(about_whom(x)) == 1]
    for_passover["who"] = " and ".join(dict.fromkeys(cat.agencies[k]["name"] for k in who))
    if alone:                                   # what the label says of the whole package is said once, in the main answer
        whole = seals.conflicts(label, [], passover)[1]
        notes = [n for n in notes if n not in whole or n in seals.conflicts("", first + second, passover)[1]]
    named = [r for r in results if r["state"] in ("found", "picked")]
    choose = [i for i, r in enumerate(results) if r["state"] == "choose"]

    marked = [] if left_open else [r for r, s in zip(results, found) if r["state"] in ("found", "picked") and (
        seals.passover_letter(r["id"], s) or r["id"] == "orthodox-union" and (seals.says_ou_p(label) or kitniyot.is_ou_kitniyot(label)
                                                                               or all(kitniyot.is_ou_kitniyot(w, True) for w in seals.wording(s))))]
    letter = bool(marked)
    only_letter = letter and not for_passover["yes"] and all(
        seals.passover_letter(r["id"], s) and not re.search("passover|pesach|פסח", " ".join(seals.wording(s)), re.I) for r, s in zip(results, found) if r in marked)
    if left_out in ({"one"}, {"split"}):
        clash, notes = ([seals.ONE_LEAVES_OUT if c == seals.NOT_FOR_PASSOVER else c for c in x] for x in (clash, notes))
    if letter and left_out == {"one"}:          # an OU-P beside a hechsher that leaves Passover out
        left_out = {"split"}
    for_passover.update(split=not left_open and left_out == {"split"}, one=left_out == {"one"})
    # the hechsherim that are printed as being for Passover themselves; "current": not for one that is over
    wording = lambda s, letter=False: [kitniyot.passover_said(w)["yes"] or bare for w, bare in zip(seals.wording(s), seals.bare_passover(s, letter))]
    covering = [] if left_open else [r for r, s in zip(results, found) if r in marked or all(wording(s))]
    bearing = [r for r, s in zip(results, found) if r in covering or not left_open and any(wording(s, True))]      # by one reading, or with a P that may mean it
    if covering and not for_passover["not"] and not re.search("passover|pesach|פסח", label, re.I):
        for_passover["yes"] = True              # just "Passover" beside the seal
    current = [r for r, s in zip(results, found) if r in covering and not any(over(w) for w in seals.wording(s))]
    eats = said_of_kitniyot = kitniyot.who_eats(either)
    if eats != "none" and (clash or for_passover["not"] or not for_passover["yes"] and not letter):
        eats = ""                               # "no kitniyot" holds whatever else the package says

    cut_off = lambda r: r.get("closer") or any(r is x and _CUT.search(" ".join(seals.wording(s))) for x, s in zip(results, found))

    def also(skip, tail):
        parts, seen = [], {skip}
        for r in results:
            if "id" in r and r["state"] != "look" and r["id"] not in seen:
                seen.add(r["id"])
                status = "no-picture" if r["state"] == "no-picture" else "recommended" if is_green(r) else "no-ruling" if r["status"] == "recommended" else r["status"]
                parts.append("%s (%s)" % (cat.agencies[r["id"]]["name"], ALSO[status]))
        rest = [r for r in results if "id" not in r]
        if rest:
            parts.append(READ_SEAL if all(r.get("read") and not r.get("titles") and not r.get("ruled_out") and not cut_off(r) for r in rest) else UNKNOWN_SEAL)
        return " Also on this package: %s.%s" % ("; ".join(parts), tail) if parts else ""

    def of(those):
        ids = [r["id"] for r in those if "id" in r]
        return [i for i, r in enumerate(results, 1) if r in those or r["state"] in ("found", "picked") and r["id"] in ids]

    def beside(numbers):
        """What is printed beside these seals."""
        printed = list(dict.fromkeys(x for i, (r, r2) in enumerate(zip(first, second), 1) if i in numbers
                                     for x in (r["beside"] or r2["beside"], r["status"] or r2["status"]) if re.search(r"[^\W\d]", x)))
        holds = lambda y, x: re.search(r"(?<!\w)%s(?!\w)" % re.escape(x), y, re.I)
        printed = [x for i, x in enumerate(printed) if not any(holds(y, x) and (j < i or not holds(x, y)) for j, y in enumerate(printed) if j != i)]
        return {"on_the_label": " · ".join(printed)} if printed else {}

    def answer(head, plain, source="", key=None, those=()):
        about = of(those)
        if key and not cat.agencies[key]["pictures"]:
            plain = plain.replace(SHOWN, NO_PICTURE)
        if key and cat.agencies[key]["status"] in ("not-recommended", "conflicting", "one-product"):
            plain = " ".join(filter(None, (plain, cat.elsewhere(key, cat.agencies[key]["name"]))))
        out = {"headline": head, "say": plain, **beside(about if len(first) > 1 else [1])}
        same = ["the same seal is also on record without a name: " + words_for(cat, k, cat.agencies[k]["status"], True)["head"]
                for k in cat.agencies[key].get("same_seal", [])] if key else []
        if notes or same:
            out["note"] = "; ".join(notes + same)
        if key:
            out.update(connected(cat, key))
            if "israel" in cat.agencies[key]:
                out["about"] = read_about(cat, key)
        if source and not (head.startswith("❌") and "import" in source):     # a list the symbol is on is not why it is not recommended
            out["source"] = source
        if passover:
            out["passover"] = passover_line(for_passover, bool(named or maybe), letter, either, over(either), said_of_kitniyot, whose_passover(key), only_letter)
        by = cat.recommended_by(key) if key and head.startswith(("✅", IMPORT_ONLY)) else {}
        if "recommended_by" in by:
            out["recommended_by"] = by["recommended_by"]
        out["close"] = cat.load("words")["close"]
        if "ask_link" in by:
            out["ask_link"], out["list_links"] = by["ask_link"], by["list_links"]
        result = {"next": "answer", "answer": out, "of": about, "ids": [r["id"] for i, r in enumerate(results, 1) if i in about and "id" in r]}
        if key:
            a = cat.agencies[key]
            alike = [c for i, s in enumerate(found, 1) if i in about for c in [*seals.known_codes(cat, s.get("same")), s.get("picked")]]
            result["more"] = dict(a["card"], pictures=sorted(a["pictures"], key=lambda c: c not in alike), **{k: a[k] for k in ("place", "link") if a.get(k)}, **cat.lists_of(key),
                                  **({"also_listed_as": a["also"]} if "also" in a else {}))
        return result

    def whose_passover(key):
        """When the Passover wording is another hechsher's: a sentence that says so."""
        mine = {key, *cat.twins(key)} if key else set()
        if not key or left_open or mine & {*who} or for_passover["not"] and not for_passover["split"] or any(r.get("id") in mine for r in bearing):
            return ""
        said = [x for x in statements if kitniyot.passover_said(x)["yes"]]
        spoken = [x for x in said for names in [_NAMES_NOBODY.sub(" ", x)] if (_SUPERVISED.search(names) or named_by(cat, names)) and not can_be_its_own(cat, key, x, about_whom(x))]
        if any(mine & about_whom(x) for x in spoken):
            return ""
        theirs = " · ".join(norm(w) for r, s in zip(results, found) if r in covering for w in seals.wording(s))
        if any(x not in spoken and norm(x) not in theirs for x in said) or not covering and not spoken:      # the label says it of the product
            other = "Another symbol on the package has Passover wording of its own" if bearing else "The package names in words who supervises it for Passover" if spoken else ""
            return OF_ANOTHER % (other, cat.agencies[key]["name"]) if other else ""
        names = list(dict.fromkeys(cat.agencies[r["id"]]["name"] for r in covering if "id" in r))
        return NOT_ITS_PASSOVER % (" and ".join(names) if names else "another symbol on the package" if covering else "the supervision that the package names in words", cat.agencies[key]["name"])

    need, drink = needed(cat, given, product, kind, label) if not alone else ("yes", None)
    compare = {"next": "compare", "seals": [{"seal": i + 1, "pictures": results[i]["pictures"]} for i in sorted(maybe + narrow)],
               "do": "Open the sheet (or every picture listed) for each seal and hold each picture against the seal in the photo: same "
                     "letters, same outline, same wording and layout. Similar is not the same, and if you cannot tell, it is \"different\". "
                     "Color, tilt, line thickness, a bend in the package and an added plant number or dairy or pareve wording are not "
                     "differences. Add every code you looked at to \"same\" or \"different\" for that seal, keep the codes that are already there, and run this again."}
    if len(found) > 1 and (maybe or narrow):    # every seal gets an answer, so each one is held against its pictures first
        return compare
    names = lambda rs: " · ".join(dict.fromkeys(cat.agencies[r["id"]]["name"] for r in rs))
    rest_of_year = lambda rs: " That is about Passover only. For the rest of the year: " + " ".join(
        on_record(cat, k, cat.agencies[k]["name"]) for k in dict.fromkeys(r["id"] for r in rs)) if approved else ""
    only_some_eat = "" if eats in ("", "none") or passover or alone else " On Passover it is only for those who eat %s, as the label says. %s" % (eats, NOT_ALL_EAT) + over(either)
    if approved or maybe:
        them, legumes = approved or [results[i] for i in maybe], seals.kitniyot(either, passover) and not kitniyot.not_of_this(either)
        passover_only = set(clash) <= {seals.NOT_FOR_PASSOVER, seals.ONE_LEAVES_OUT}
        if not approved and passover_only and (legumes or clash):      # what holds for the rest of the year needs the picture
            return compare
        if legumes and not eats and kitniyot.who_eats(either) != "none":
            return answer("⚠️ Check needed — kitniyot wording on the label",
                          "The label says " + printed_kitniyot(seals.kitniyot_said(either)) + ", and the symbol "
                          "was identified as " + names(them) + ". That is not a plain Recommended verdict: Ashkenazim generally "
                          "do not eat kitniyot on Pesach — ask your rabbi before relying on it." + (
                              "".join(" Also, %s." % c for c in clash) + rest_of_year(them) if passover_only else ""),
                          key=them[0]["id"], those=them)
        if clash:
            other = [c for c in clash if c != seals.MILK]
            text = "We identified the symbol" + (", but " + " and ".join(other) + ". Ask a rabbi before relying on it." if other else ".")
            if approved and passover_only:
                text += rest_of_year(them)
            elif all(cat.agencies[r["id"]]["status"] == "import-only" for r in them):
                text += "".join(" " + on_record(cat, k, cat.agencies[k]["name"]) for k in dict.fromkeys(r["id"] for r in them))
            return answer("⚠️ Check needed — " + names(them), text + (" " + seals.MILK if seals.MILK in clash else ""),
                          key=them[0]["id"], those=them)
        past = seals.product_note(cat.load("product-answers"), product, label)
        if past:
            why = " · ".join(x for x in (past["product"] + (" (%s)" % past["date"] if past.get("date") else ""),
                                         past.get("agency")) if x) + (" — " + past["note"] if past.get("note") else "")
            only_import = all(cat.agencies[r["id"]]["status"] == "import-only" for r in them)
            return answer("⚠️ Check needed — product note on record",
                          "The symbol on this package (" + names(them) + ") is " + ("only approved for import by the Chief Rabbinate of Israel, and" if only_import
                          else "recommended generally, but") + " a product note on record for this product says not recommended. Confirm the exact brand and version, or ask a rabbi "
                          "before relying on it.", "Product note: " + why, them[0]["id"], them)
    if green:
        r, tail = green[0], ""
        if passover and not alone:
            r = next((x for x in green if x in current), None) or next((x for x in green if not whose_passover(x["id"])), r)
            if (for_passover["yes"] or letter) and not for_passover["not"] and not whose_passover(r["id"]) and not over(either):
                tail = " — kosher for Passover" + {"none": ", no kitniyot", "": " (kitniyot not known)"}.get(eats, " for those who eat " + eats)
        w = words_for(cat, r["id"], r["status"], r["state"] == "picked")
        text = w["plain"] + also(r["id"], " The answer above is from the recommended symbol.")
        if need == "usually-not" and given.get("needs_symbol") == need:
            text += " Also, this type of product generally needs no hechsher if the usual conditions hold."
        out = answer(w["head"] + tail, text + only_some_eat, w.get("source", ""), r["id"], [r])
        out["answer"]["why"] = w["why"]
        return out
    if maybe or narrow:
        return compare

    no_symbol = (need == "not-food" and not choose) or (
        need == "usually-not" and not choose and not passover and not clash
        and not re.search(r"\bisraeli?\b|ישראל", about, re.I)
        and (named or not _SEAL_WORDING.search(re.sub(r"\bkosher\s+(salt|style|dill)\b|\bnon?t?[- ]kosher\b", " ", label, flags=re.I)))
        and not seals.product_note(cat.load("product-answers"), product, label))
    if no_symbol:
        bottle = drinks.this_bottle(cat, product, kind, given.get("today") or dates.today()) if drink else None
        source = "Source: " + bottle["source"] if bottle else ""
        if bottle and bottle["leads"]:                      # what a list says of this very bottle comes before what holds for its kind
            return answer(("❌ " if bottle["kind"] == "not-recommended" else "⚠️ ") + bottle["headline"], ("" if found else "No certification was detected. ") + bottle["say"]
                          + also(None, " The answer above is about this drink, not that symbol."), source)
        lead = "" if found else "No certification was detected, and this type of product does not require one. "
        weak = any(r["status"] in ("not-recommended", "conflicting") for r in named)
        text = say["not-food" if need == "not-food" else "no-symbol-needed-alcohol" if drink else
                   "no-symbol-needed-weak" if weak else "no-symbol-needed"]
        head = "ℹ️ Not a food — hechsher generally not required" if need == "not-food" else "ℹ️ Usually no hechsher needed"
        return answer(head, lead + text + (" " + bottle["say"] if bottle else "") + also(None, " The guidance above is about the type of product, not that symbol."), source)
    asks = []
    for i in choose:
        codes = offered(results[i], found[i])
        if codes:
            asks.append({"seal": i + 1, "pictures": codes, "ask": IS_THIS if len(codes) == 1 else WHICH, **beside([i + 1])})
    if asks:
        return {"next": "ask", "seals": asks, "say": NO_CLOSEST, **({"note": "; ".join(notes)} if notes else {}),
                **({"passover": passover_line(for_passover, False, False, either) if for_passover["not"] else "The Passover answer depends on which symbol this is."} if passover else {}),
                "close": cat.load("words")["close"],
                "do": "Show the person the sheet (or the pictures, numbered), with no agency names, and ask. Put the code they choose in "
                      "\"picked\" for that seal (\"none\" if none matches exactly) and run this again."}
    for state in ("one-product", "bad", "limited", "import-only", "no-ruling"):
        for r in named:
            bad = r["status"] in ("not-recommended", "conflicting")
            if r["status"] != state and not (state == "bad" and bad) and not (state == "no-ruling" and r["status"] == "recommended"):
                continue
            w = words_for(cat, r["id"], r["status"], r["state"] == "picked")
            text = (product + " " + kind + " " + label).lower()
            if r["id"] == "triangle-k" and re.search(r"\bprunes?\b|dried (apricots?|pears?|nectarines?|peaches?)\b", text) \
                    and not re.search("flavored|flavoured|with added|seasoned|sweetened|chocolate|yogurt", text):
                return answer("⚠️ Check needed — Triangle K (exception may apply)", say["exception-prunes"], key=r["id"], those=[r])
            out = answer(w["head"], w["plain"] + also(r["id"], " That does not change the answer above.") + only_some_eat * (state == "import-only"), w.get("source", ""), r["id"], [r])
            out["answer"].update({"why": w["why"]} if "why" in w else {})
            return out
    for r in results:
        if r["state"] == "no-picture":
            return answer("⚠️ Check needed — " + cat.agencies[r["id"]]["name"],
                          NO_PICTURE + " Ask a rabbi before relying on it.", key=r["id"], those=[r])
    for i, r in enumerate(results):
        spelled = [named_by(cat, x["name"] + " " + x["hebrew"]) for x in (first[i], second[i])] if r.get("ruled_out") else []       # its name, beside another picture
        spelled = spelled[0] if spelled and len(spelled[0]) == 1 and spelled[0] == spelled[1] else []
        ids = spelled or (seals.by_letters(cat, found[i], bool(r.get("ruled_out"))) if r["state"] in ("choose", "unknown") and not r.get("titles") else [])
        if r.get("ruled_out") and len(ids) == 1 or any(cat.agencies[k]["status"] in ("not-recommended", "conflicting", "one-product") for k in ids) or ids and not any(cat.agencies[k]["pictures"] for k in ids) \
                and (len(first[i]["letters"]) < 2 or any(cat.is_called(k, first[i]["letters"]) for k in ids)):
            them = {k: in_full(cat, k) for k in ids}
            known = [n for n in them.values() if n]
            theirs = set(cat.agencies[ids[0]]["pictures"])
            why = NOT_CERTAIN if len(ids) > 1 or theirs and not theirs & seals.held_against(cat, found[i]) else OTHER_PICTURE if theirs else NO_PICTURE_OF_IT
            ruled = [on_record(cat, k, n or "that symbol") or (n or "that symbol") + " has no ruling on record." for k, n in them.items()]
            return answer("⚠️ Check needed" + (" — it may be " + known[0] if len(ids) == len(known) == 1 else ""), " ".join(
                [(LETTERS_OF if first[i]["letters"] and not spelled else NAME_OF) % " or ".join(filter(None, (", ".join(known[:-1]), *known[-1:])))] * bool(known) + [LETTERS_KNOWN % first[i]["letters"]] * (len(known) < len(ids))
                + [x[0].upper() + x[1:] for x in ruled] + [why]), those=[r])
    read = [r for r in results if r.get("read")]
    # Wording beside a seal that was itself read in full may be cut off, unless it is the wording that names someone.
    names = lambda s: " ".join([s["name"], s["hebrew"]] + [x for x in (s["status"], s["beside"]) if _SUPERVISED.search(x)])
    read_whole = lambda s: (s["name"] + s["hebrew"] + s["letters"]).strip() and not _CUT.search(names(s))
    cut = [r for i, r in enumerate(results) if cut_off(r) and (r.get("closer") or not read_whole(first[i]) or not read_whole(second[i]))]
    sort = lambda r: "cut" if any(r is x for x in cut) else next((k for k in ("only_kosher", "titles", "ruled_out") if r.get(k)), "")
    kinds = {k: [r for r in read if sort(r) == k] for k in ("", "cut", "only_kosher", "titles", "ruled_out")}      # each gets the sentence that is true of it
    if not kinds[""] and (kinds["cut"] or not read and len(cut) == len(results) > 0):
        a_word = any(re.search(r"[^\W\d_]{2}", re.sub(r"\S*(?:…|\.\.)\S*", " ", said)) or re.search(r"(?:[^\W\d_]{4}|[א-ת]{3})(?:…|\.\.)|(?:…|\.\.)(?:[^\W\d_]{4}|[א-ת]{3})", said)
                     for said in (_BEFORE_A_NAME.sub(" ", names(s[i])) for s in (first, second) for i, r in enumerate(results) if r in cut))
        return answer("⚠️ Check needed", CUT_OFF if a_word else TOO_SMALL, those=cut)
    if kinds[""]:
        return dict(answer("⚠️ Check needed", say["check-read-no-confirm"], those=kinds[""]), read=[r["read"] for r in kinds[""]])
    if kinds["only_kosher"]:
        return answer("⚠️ Check needed", ONLY_KOSHER, those=kinds["only_kosher"])
    if kinds["titles"]:
        return answer("⚠️ Check needed", titles(" ".join(r["read"] for r in kinds["titles"])) + ONLY_TITLES, those=kinds["titles"])
    if kinds["ruled_out"]:
        return answer("⚠️ Check needed", RULED_OUT if photo.get("quality") == "good" else NOT_CLEAR, those=kinds["ruled_out"])
    open_still = [i for i, r in enumerate(results) if r["state"] == "choose" or r.get("none")]
    if open_still and all(len(HEBREW.findall(x["hebrew"])) >= 4 or len(x["name"]) >= 4 for i in open_still for x in (first[i], second[i])):
        return answer("⚠️ Check needed", NOT_SETTLED, those=[results[i] for i in open_still])
    if results:
        return answer("⚠️ Check needed", say["check-unreadable"], those=results)
    if need in NOT_EXEMPT:
        return answer("⚠️ Check needed", NOT_EXEMPT[need])
    if lines_of(given):
        return answer(*ONLY_WORDS)
    if given.get("view") == "close-up":
        return answer("⚠️ Check needed — symbol could not be read", say["check-closeup-zero"])
    food = not_kosher_food(product, kind, label)
    if food:
        return answer("❌ No hechsher found on this photo", NAMED_NOT_KOSHER % food)
    claim = re.search(r"\b(?:kosher|kasher|kascher|koscher|(?:casc?h|cach)ers?)\b|\bכשר", re.sub(r"\bkosher (?:salt|style|dills?|pickles?)\b|\bnon?t?[- ]kosher\b", " ", label, flags=re.I), re.I)
    return answer("❌ No hechsher found on this photo", say["no-symbol-found"] + (JUST_A_WORD if claim and seals.NOT_KOSHER not in clash else ""))
