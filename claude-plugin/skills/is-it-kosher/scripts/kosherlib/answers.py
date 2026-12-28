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
_SEAL_WORDING = re.compile(
    r"cholov\s*yisroel|chalav\s*yisrael|chalev\s*yisroel|חלב ישראל|pas\s*yisroel|פת ישראל|bishul\s*yisroel|בישול ישראל|"
    r"בהשגחת|כשר למהדרין|מהדרין|כשרות|certified\s+kosher|kosher\s+certified|kosher\s+certification|glatt\s+kosher|"
    r"rabbinically\s+supervised|under\s+(the\s+)?(rabbinical\s+|kosher\s+)?supervision\s+of|\bou[- ](d|p|pareve|dairy)\b|"
    r"\bkosher\b|כשר", re.I)
_ADDED = re.compile(r"\b(enriched|fortified|flavou?red|seasoned|with added)\b", re.I)
_NOT_SAID = re.compile(r"\bcolou?r(?:ed|ing)?:? (?:with )?(?:plain )?caramel\b|\bcaramel colou?r(?:ing)?\b|\b(?:no|not|non|never|without|free of|may contain|(?:notes?|hints?|aromas?) of)\b[^.;·\n]*", re.I)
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
    if status == "conflicting" and "disputed" in texts:
        return texts["disputed"]
    if picked:
        if status == "limited" and agency["status"] == "recommended":       # outside what the listing covers
            return dict(texts["beyond"], plain=cat.sentences["picker-selected-check"])
        return texts["picked"]
    if "within" in texts:
        return texts["within"] if status == "recommended" else texts["beyond"]
    return texts["found"]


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
    plain = said == "usually-not" and foods.is_plain(items, product, kind, cat.load("produce")["items"]) and not _ADDED.search(label)
    return "usually-not" if plain else "yes", None


def passover_line(text, seal_known, letter=False):
    says = seals.passover_words(text)
    if says["not"]:
        return "label says NOT Kosher for Passover."
    if (says["yes"] or letter) and seal_known:
        return "Kosher for Passover wording read on the label" + (
            " — kitniyot noted; ask your rabbi." if re.search("kitniyot|קטניות", re.sub(seals.NO_KITNIYOT, " ", seals.plain_text(text)), re.I)
            else " — kitniyot status not stated; ask your rabbi if that matters.")
    return ("not confirmed for Pesach — the verdict above is year-round only. Look for כשר לפסח on the package or ask "
            "a rabbi.")


def package(cat, given):
    """What to do next, or the final answer, for what was read on a package."""
    photo = given.get("photo") if isinstance(given.get("photo"), dict) else {}
    found = given.get("seals")
    found = [s for s in found if isinstance(s, dict)] if isinstance(found, list) else []
    product, kind, label = (str(given.get(k) or "") for k in ("product", "product_type", "label"))
    passover, about = bool(given.get("passover")), " ".join((product, kind, label))
    first = [seals.clean(s.get("first")) for s in found]
    say = cat.sentences

    results = []
    for s in found:
        if s.get("picked"):
            key = cat.by_picture.get(str(s["picked"]))
            if key:
                status = cat.status(key)
                if status in ("recommended", "limited") and not seals.covers(cat.agencies[key], about, ""):
                    status = "limited"
                results.append({"state": "picked", "id": key, "status": status})
            else:
                results.append({"state": "unknown", "read": ""})
        else:
            results.append(seals.judge(cat, s, photo, about))
    again = [i + 1 for i, r in enumerate(results) if r["state"] == "read-again"]
    if again:
        return {"next": "read-again", "seals": again,
                "do": "Read each of these seals a second time from an enlarged crop, without looking at the first reading. "
                      "Put it in \"second\" and run this command again."}
    if not found and not given.get("searched"):
        return {"next": "search", "do": "No seal was entered. Look again at the whole package in enlarged pieces (the crop "
                "command makes them), beside the product name, the net weight and the bar code. Then run this again with "
                "any seal you found, or with \"searched\": true."}

    def is_green(r):
        if r["state"] == "found":
            return r["status"] == "recommended"
        return r["state"] == "picked" and words_for(cat, r["id"], r["status"], True)["plain"] == say["picker-selected-recommended"]

    wording = " · ".join([label] + [x for r in first for x in (r["name"], r["hebrew"], r["status"], r["beside"]) if x])
    green = [r for r in results if is_green(r)]
    maybe = [i for i, r in enumerate(results) if r["state"] == "look"]
    narrow = [i for i, r in enumerate(results) if r["state"] == "narrow"]
    clash, notes = seals.conflicts(label, first, passover)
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

    def answer(head, plain, source="", key=None):
        printed = list(dict.fromkeys(x for r in first for x in (r["beside"], r["status"]) if x))
        out = {"headline": head, "say": plain}
        if printed:
            out["on_the_label"] = " · ".join(printed)
        if notes:
            out["note"] = "; ".join(notes)
        if source and head.startswith("❌"):          # a list the symbol is on is not why it is not recommended
            out["also_on"] = source.replace("Source: ", "", 1)
        elif source:
            out["source"] = source
        if passover:
            out["passover"] = passover_line(wording, bool(named or maybe), any(
                r["state"] in ("found", "picked") and (seals.passover_letter(r["id"], s) or r["id"] == "orthodox-union"
                                                       and re.search(r"\bO\.?U\.?-P\b", label, re.I)) for r, s in zip(results, found)))
        by = cat.recommended_by(key) if key and head.startswith("✅") else {}
        if by:
            out["recommended_by"] = by["recommended_by"]
        out["close"] = cat.load("words")["close"]
        if "ask_link" in by:
            out["ask_link"], out["list_links"] = by["ask_link"], by["list_links"]
        result = {"next": "answer", "answer": out}
        if key:
            a = cat.agencies[key]
            result["more"] = dict(a["card"], pictures=a["pictures"], **{k: a[k] for k in ("place", "link") if a.get(k)}, **cat.lists_of(key),
                                  **({"same_seal_as": cat.other_name(key)[1]} if cat.other_name(key)[1] else {}))
        return result

    need, drink = needed(cat, given, product, kind, label)
    names = lambda rs: " · ".join(dict.fromkeys(cat.agencies[r["id"]]["name"] for r in rs))
    if green or maybe:
        them = green or [results[i] for i in maybe]
        if seals.kitniyot(wording, passover):
            return answer("⚠️ Check needed — kitniyot wording on the label",
                          "The label says לאוכלי קטניות / מכיל קטניות (for kitniyot eaters / contains kitniyot), and the symbol "
                          "was identified as " + names(them) + ". That is not a plain Recommended verdict: Ashkenazim generally "
                          "do not eat kitniyot on Pesach — ask your rabbi before relying on it.", key=them[0]["id"])
        if clash:
            other = [c for c in clash if c != seals.MILK]
            text = "We identified the symbol" + (", but " + " and ".join(other) + ". Ask a rabbi before relying on it." if other else ".")
            return answer("⚠️ Check needed — " + names(them), text + (" " + seals.MILK if seals.MILK in clash else ""), key=them[0]["id"])
        past = seals.product_note(cat.load("product-answers"), product, label)
        if past:
            why = " · ".join(x for x in (past["product"] + (" (%s)" % past["date"] if past.get("date") else ""),
                                         past.get("agency")) if x) + (" — " + past["note"] if past.get("note") else "")
            return answer("⚠️ Check needed — product note on record",
                          "The symbol on this package (" + names(them) + ") is recommended generally, but a product note on "
                          "record for this product says not recommended. Confirm the exact brand and version, or ask a rabbi "
                          "before relying on it.", "Product note: " + why, them[0]["id"])
    if green:
        r = green[0]
        w = words_for(cat, r["id"], r["status"], r["state"] == "picked")
        text = w["plain"] + also(r["id"], " The answer above is from the recommended symbol.")
        if need == "usually-not" and given.get("needs_symbol") == need:
            text += " Also, this type of product generally needs no hechsher if the usual conditions hold."
        out = answer(w["head"], text, w.get("source", ""), r["id"])
        out["answer"]["why"] = w["why"]
        return out
    if maybe or narrow:
        return {"next": "compare", "seals": [{"seal": i + 1, "pictures": results[i]["pictures"]} for i in sorted(maybe + narrow)],
                "do": "Open the sheet (or every picture listed) for each seal and hold each picture against the seal in the photo: same "
                      "letters, same outline, same wording and layout. Similar is not the same, and if you cannot tell, it is \"different\". "
                      "Color, tilt, line thickness, a bend in the package and an added plant number or dairy or pareve wording are not "
                      "differences. Put every code you looked at in \"same\" or \"different\" for that seal and run this again."}

    no_symbol = (need == "not-food" and not choose) or (
        need == "usually-not" and not choose and not passover and not clash
        and not re.search(r"\b(product of|made in|produced in) israel\b|ישראל", about, re.I)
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
            asks.append({"seal": i + 1, "pictures": codes, "ask": IS_THIS if len(codes) == 1 else WHICH})
    if asks:
        return {"next": "ask", "seals": asks, "say": NO_CLOSEST,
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
                return answer("⚠️ Check needed — Triangle K (exception may apply)", say["exception-prunes"], key=r["id"])
            out = answer(w["head"], w["plain"] + also(r["id"], " That does not change the answer above."), w.get("source", ""), r["id"])
            out["answer"]["why"] = w["why"]
            return out
    for r in results:
        if r["state"] == "no-picture":
            return answer("⚠️ Check needed — " + cat.agencies[r["id"]]["name"],
                          "We have no picture of this symbol to compare with yours. Ask a rabbi before relying on it.", key=r["id"])
    read = [r["read"] for r in results if r.get("read")]
    if read:
        return dict(answer("⚠️ Check needed", say["check-read-no-confirm"]), read=read)
    if results:
        return answer("⚠️ Check needed", say["check-unreadable"])
    if need in NOT_EXEMPT:
        return answer("⚠️ Check needed", NOT_EXEMPT[need])
    if given.get("view") == "close-up":
        return answer("⚠️ Check needed — symbol could not be read", say["check-closeup-zero"])
    return answer("❌ No hechsher found on this photo", say["no-symbol-found"])
