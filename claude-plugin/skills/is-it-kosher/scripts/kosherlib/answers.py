"""The answer for a whole package. The sentences are fixed; they are never reworded."""
import re

from . import drinks, foods, seals

ALSO = {"recommended": "also recommended", "not-recommended": "not recommended",
        "conflicting": "conflicting rulings — check needed", "one-product": "only approved for something specific — check needed",
        "limited": "no ruling on record — check needed", "no-ruling": "no ruling on record — check needed"}
UNKNOWN_SEAL = "another symbol that could not be identified from this photo"
WHICH = "Which symbol matches yours?"
IS_THIS = "Is this your symbol?"
NO_CLOSEST = "If none of these matches exactly, do not pick the closest one."
SHOWN = "Just make sure the symbol on your package matches the one shown here exactly."
NO_PICTURE = "We have no picture of this symbol to compare with yours."
ONLY_WORDS = ("⚠️ Check needed — supervision in words, no symbol", "The package says in words who supervises it, but we did not find a kosher "
              "symbol in this photo. Check the back of the package for the symbol, or ask a rabbi.")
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
NOT_EXEMPT = {
    "mouth": "This goes in the mouth, is swallowed, or is medicine/a supplement — those are not treated like ordinary non-food items. "
             "Ask a rabbi (especially for Pesach) before relying on it without certification.",
    "unconfirmed": "This could not be confirmed as a non-food product from the photo, so it is not treated as exempt from needing a "
                   "hechsher. Check the symbol, or ask a rabbi."}


def words_for(cat, key, status, picked=False):
    """The answer for one agency: headline, plain sentence, reason, source."""
    agency, words = cat.agencies[key], cat.load("words")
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


RULED = {"recommended": "%s is recommended.", "not-recommended": "%s is not recommended.", "conflicting": "There are conflicting rulings on %s.",
         "one-product": "%s is only approved for something specific.", "limited": "%s is recommended for some products only."}


def on_record(cat, key, name):
    """What is on record for an agency, in a sentence. Nothing when there is no ruling."""
    status = cat.agencies[key]["status"]
    by = cat.recommended_by(key).get("recommended_by") if status == "recommended" else None
    return " ".join(filter(None, (RULED[status] % name, by))) if status in RULED else ""


def connected(cat, key):
    """The agency this one is linked to without being the same one: how, and what is on record for that agency. No ruling passes over."""
    to = cat.agencies[key].get("connected")
    if not to:
        return {}
    ruled = on_record(cat, to["id"], to["name"])
    ruled = ruled + " That is not a ruling on this symbol." if ruled else "%s has no ruling on record either." % to["name"]
    return {"connected_to": {"say": "%s with %s. %s %s" % (
        "Probably connected" if "probably" in to else "Connected", to["name"], to["how"], ruled), "link": to["link"]}}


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
    if drink and drink["requirement"] == "generally-not-required" and kind and not drinks.requirement({"text": kind}):
        drink = None                                                    # brown sugar with bourbon is no bourbon
    if drink and drink["requirement"] == "generally-not-required":      # the label can say grapes, milk, flavors or a sherry cask
        drink = drinks.requirement({"text": text + " " + _NOT_SAID.sub(" ", label)}) or dict(drink, requirement="required")
    if drink:
        return "usually-not" if drink["requirement"] == "generally-not-required" else "yes", drink
    plain = said == "usually-not" and foods.is_plain(items, product, kind, cat.load("produce")["items"]) and not (
        _ADDED.search(label) or something_added(text, label))
    return "usually-not" if plain else "yes", None


def passover_line(text, seal_known, letter=False, either=""):
    says = seals.passover_words(text)
    if says["not"] or seals.passover_words(either)["not"]:
        return "label says NOT Kosher for Passover."
    if (says["yes"] or letter) and seal_known:
        return "Kosher for Passover wording read on the label" + (
            " — kitniyot noted; ask your rabbi." if re.search(r"kitniy?o[ts]\b|קי?טניו?ת|לאוכלי (?:לי?פתית|קנולה)", re.sub(seals.NO_KITNIYOT, " ", seals.plain_text(either or text)), re.I)
            else " — kitniyot status not stated; ask your rabbi if that matters.")
    return ("not confirmed for Pesach — the verdict above is year-round only. Look for כשר לפסח on the package or ask "
            "a rabbi.")


def in_words(cat, given, spoken_for=()):
    """Supervision that the package states in words, without a symbol: what is on record for whoever it names. Not for an agency
    whose symbol is on the package as well: that one has its own answer."""
    out = []
    for line in lines_of(given):
        named, says = cat.named(line), ["The package says this in words, without a symbol to compare."]
        tier = re.compile("mehadrin|מהדרין", re.I)
        ids = [k for k in dict.fromkeys([*named, *(k for others, _ in named.values() for k in others)])
               if k in named or tier.search(line) or not tier.search(cat.agencies[k]["name"])]
        for word in re.findall(r"\b[A-Z]{3,6}\b|\bcRc\b|(?:(?<=\bby )|(?<=\bBY )|(?<=\bthe )|(?<=\bTHE )|(?<=\b[Uu]nder )|(?<=\bUNDER ))[A-Z]{2}\b", line):     # "Certified by KLBD"
            word = word.upper()
            if word not in ("KOSHER", "PAREVE", "DAIRY", "MEAT", "UNDER", "THE", "AND", "FOR", "USA"):
                ids += [k for k in cat.carriers(word) if k not in ids]
        if set(ids) & set(spoken_for):
            continue
        if len(ids) > 1:
            says.append("The words can fit more than one agency.")
        for k in ids[:5]:
            a = cat.agencies[k]
            says.append(on_record(cat, k, a["name"]) or "%s has no ruling on record." % a["name"])
        if any(cat.agencies[k]["status"] == "recommended" for k in ids[:5]):
            says.append("The words alone do not show who certified this package.")
        if not ids:
            says.append("The name does not match any agency on record. Ask a rabbi before relying on it.")
        out.append({"line": line, "say": " ".join(says)})
    return out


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


def decide(cat, given, alone=False):
    """The next step or the answer. "of" holds the numbers of the seals it speaks for. Alone: one of several seals, for its own sake."""
    photo = given.get("photo") if isinstance(given.get("photo"), dict) else {}
    found = seals_of(given)
    product, kind, label = (str(given.get(k) or "") for k in ("product", "product_type", "label"))
    label = " · ".join(filter(None, [label, *lines_of(given)]))
    passover, about = bool(given.get("passover")), " · ".join((product, kind, label))
    first = [seals.clean(s.get("first")) for s in found]
    say = cat.sentences

    results = []
    for s in found:
        r, pick = seals.judge(cat, s, photo, about), str(s.get("picked") or "")
        nothing = r["state"] == "unknown" and not r["read"]
        if pick.lower() == "none":                          # the person has the package, and says that no picture matches
            r = {"state": "unknown", "read": ""}
        elif pick and (nothing or r["state"] == "choose"):  # only an answer to the question about this seal, or for one that cannot be read
            if pick in cat.by_picture and (nothing or pick in seals.options(cat, r["ids"], r["same"])):
                key = cat.by_picture[pick]
                status = cat.agencies[key]["status"]
                if status in ("recommended", "limited") and not seals.covers(cat.agencies[key], about, ""):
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

    printed_on = lambda reads: " · ".join([label] + [x for r in reads for x in (r["name"], r["hebrew"], r["status"], r["beside"]) if x])
    wording, either = printed_on(first), printed_on(first + second)     # a warning counts when one of the two readings saw it
    green = [r for r in results if is_green(r)]
    maybe = [i for i, r in enumerate(results) if r["state"] == "look"]
    narrow = [i for i, r in enumerate(results) if r["state"] == "narrow"]
    clash, notes = seals.conflicts(label, first + second, passover)
    if alone:                                   # what the label says of the whole package is said once, in the main answer
        whole = seals.conflicts(label, [], passover)[1]
        notes = [n for n in notes if n not in whole or n in seals.conflicts("", first + second, passover)[1]]
    named = [r for r in results if r["state"] in ("found", "picked")]
    choose = [i for i, r in enumerate(results) if r["state"] == "choose"]

    def also(skip, tail):
        parts, seen = [], {skip}
        for r in named:
            if r["id"] not in seen:
                seen.add(r["id"])
                parts.append("%s (%s)" % (cat.agencies[r["id"]]["name"], ALSO["recommended" if is_green(r) else r["status"]
                             if r["status"] != "recommended" else "no-ruling"]))
        if any(r["state"] not in ("found", "picked") for r in results):
            parts.append(UNKNOWN_SEAL)
        return " Also on this package: %s.%s" % ("; ".join(parts), tail) if parts else ""

    def of(those):
        ids = [r["id"] for r in those if "id" in r]
        return [i for i, r in enumerate(results, 1) if r in those or r["state"] in ("found", "picked") and r["id"] in ids]

    def beside(numbers):
        """What is printed beside these seals."""
        printed = list(dict.fromkeys(x for i, (r, r2) in enumerate(zip(first, second), 1) if i in numbers
                                     for x in (r["beside"] or r2["beside"], r["status"] or r2["status"]) if x))
        return {"on_the_label": " · ".join(printed)} if printed else {}

    def answer(head, plain, source="", key=None, those=()):
        about = of(those)
        if key and not cat.agencies[key]["pictures"]:
            plain = plain.replace(SHOWN, NO_PICTURE)
        out = {"headline": head, "say": plain, **beside(about if len(first) > 1 else [1])}
        same = ["the same seal is also on record without a name: " + words_for(cat, k, cat.agencies[k]["status"], True)["head"]
                for k in cat.agencies[key].get("same_seal", [])] if key else []
        if notes or same:
            out["note"] = "; ".join(notes + same)
        if key:
            out.update(connected(cat, key))
        if source and head.startswith("❌"):          # a list the symbol is on is not why it is not recommended
            out["also_on"] = source.replace("Source: ", "", 1)
        elif source:
            out["source"] = source
        if passover:
            out["passover"] = passover_line(wording, bool(named or maybe), any(
                r["state"] in ("found", "picked") and (seals.passover_letter(r["id"], s) or r["id"] == "orthodox-union"
                                                       and seals.says_ou_p(label)) for r, s in zip(results, found)), either)
        by = cat.recommended_by(key) if key and head.startswith("✅") else {}
        if by:
            out["recommended_by"] = by["recommended_by"]
        out["close"] = cat.load("words")["close"]
        if "ask_link" in by:
            out["ask_link"], out["list_links"] = by["ask_link"], by["list_links"]
        result = {"next": "answer", "answer": out, "of": about, "ids": [r["id"] for i, r in enumerate(results, 1) if i in about and "id" in r]}
        if key:
            a = cat.agencies[key]
            result["more"] = dict(a["card"], pictures=a["pictures"], **{k: a[k] for k in ("place", "link") if a.get(k)}, **cat.lists_of(key),
                                  **({"also_listed_as": a["also"]} if "also" in a else {}))
        return result

    need, drink = needed(cat, given, product, kind, label) if not alone else ("yes", None)
    compare = {"next": "compare", "seals": [{"seal": i + 1, "pictures": results[i]["pictures"]} for i in sorted(maybe + narrow)],
               "do": "Open the sheet (or every picture listed) for each seal and hold each picture against the seal in the photo: same "
                     "letters, same outline, same wording and layout. Similar is not the same, and if you cannot tell, it is \"different\". "
                     "Color, tilt, line thickness, a bend in the package and an added plant number or dairy or pareve wording are not "
                     "differences. Put every code you looked at in \"same\" or \"different\" for that seal and run this again."}
    if len(found) > 1 and (maybe or narrow):    # every seal gets an answer, so each one is held against its pictures first
        return compare
    names = lambda rs: " · ".join(dict.fromkeys(cat.agencies[r["id"]]["name"] for r in rs))
    if green or maybe:
        them = green or [results[i] for i in maybe]
        if seals.kitniyot(either, passover):
            return answer("⚠️ Check needed — kitniyot wording on the label",
                          "The label says לאוכלי קטניות / מכיל קטניות (for kitniyot eaters / contains kitniyot), and the symbol "
                          "was identified as " + names(them) + ". That is not a plain Recommended verdict: Ashkenazim generally "
                          "do not eat kitniyot on Pesach — ask your rabbi before relying on it.", key=them[0]["id"], those=them)
        if clash:
            other = [c for c in clash if c != seals.MILK]
            text = "We identified the symbol" + (", but " + " and ".join(other) + ". Ask a rabbi before relying on it." if other else ".")
            return answer("⚠️ Check needed — " + names(them), text + (" " + seals.MILK if seals.MILK in clash else ""),
                          key=them[0]["id"], those=them)
        past = seals.product_note(cat.load("product-answers"), product, label)
        if past:
            why = " · ".join(x for x in (past["product"] + (" (%s)" % past["date"] if past.get("date") else ""),
                                         past.get("agency")) if x) + (" — " + past["note"] if past.get("note") else "")
            return answer("⚠️ Check needed — product note on record",
                          "The symbol on this package (" + names(them) + ") is recommended generally, but a product note on "
                          "record for this product says not recommended. Confirm the exact brand and version, or ask a rabbi "
                          "before relying on it.", "Product note: " + why, them[0]["id"], them)
    if green:
        r = green[0]
        w = words_for(cat, r["id"], r["status"], r["state"] == "picked")
        text = w["plain"] + also(r["id"], " The answer above is from the recommended symbol.")
        if need == "usually-not" and given.get("needs_symbol") == need:
            text += " Also, this type of product generally needs no hechsher if the usual conditions hold."
        out = answer(w["head"], text, w.get("source", ""), r["id"], [r])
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
        lead = "" if found else "No certification was detected, and this type of product does not require one. "
        weak = any(r["status"] in ("not-recommended", "conflicting") for r in named)
        text = say["not-food" if need == "not-food" else "no-symbol-needed-alcohol" if drink else
                   "no-symbol-needed-weak" if weak else "no-symbol-needed"]
        head = "ℹ️ Not a food — hechsher generally not required" if need == "not-food" else "ℹ️ Usually no hechsher needed"
        return answer(head, lead + text + also(None, " The guidance above is about the type of product, not that symbol."))
    asks = []
    for i in choose:
        codes = seals.options(cat, results[i]["ids"], results[i]["same"])
        if codes:
            asks.append({"seal": i + 1, "pictures": codes, "ask": IS_THIS if len(codes) == 1 else WHICH, **beside([i + 1])})
    if asks:
        no = seals.passover_words(either)["not"]
        return {"next": "ask", "seals": asks, "say": NO_CLOSEST, **({"note": "; ".join(notes)} if notes else {}),
                **({"passover": "label says NOT Kosher for Passover." if no else "The Passover answer depends on which symbol this is."} if passover else {}),
                "close": cat.load("words")["close"],
                "do": "Show the person the sheet (or the pictures, numbered), with no agency names, and ask. Put the code they choose in "
                      "\"picked\" for that seal (\"none\" if none matches exactly) and run this again."}
    for state in ("one-product", "bad", "limited", "no-ruling"):
        for r in named:
            bad = r["status"] in ("not-recommended", "conflicting")
            if r["status"] != state and not (state == "bad" and bad) and not (state == "no-ruling" and r["status"] == "recommended"):
                continue
            w = words_for(cat, r["id"], r["status"], r["state"] == "picked")
            text = (product + " " + kind + " " + label).lower()
            if r["id"] == "triangle-k" and re.search(r"\bprunes?\b|dried (apricots?|pears?|nectarines?|peaches?)\b", text) \
                    and not re.search("flavored|flavoured|with added|seasoned|sweetened|chocolate|yogurt", text):
                return answer("⚠️ Check needed — Triangle K (exception may apply)", say["exception-prunes"], key=r["id"], those=[r])
            out = answer(w["head"], w["plain"] + also(r["id"], " That does not change the answer above."), w.get("source", ""), r["id"], [r])
            out["answer"]["why"] = w["why"]
            return out
    for r in results:
        if r["state"] == "no-picture":
            return answer("⚠️ Check needed — " + cat.agencies[r["id"]]["name"],
                          NO_PICTURE + " Ask a rabbi before relying on it.", key=r["id"], those=[r])
    read = [r for r in results if r.get("read")]
    if read:
        return dict(answer("⚠️ Check needed", say["check-read-no-confirm"], those=read), read=[r["read"] for r in read])
    if results:
        return answer("⚠️ Check needed", say["check-unreadable"], those=results)
    if need in NOT_EXEMPT:
        return answer("⚠️ Check needed", NOT_EXEMPT[need])
    if lines_of(given):
        return answer(*ONLY_WORDS)
    if given.get("view") == "close-up":
        return answer("⚠️ Check needed — symbol could not be read", say["check-closeup-zero"])
    return answer("❌ No hechsher found on this photo", say["no-symbol-found"])
