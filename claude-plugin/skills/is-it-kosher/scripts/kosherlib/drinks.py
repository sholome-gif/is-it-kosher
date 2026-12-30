"""Alcohol and Slurpee answers from the cRc, STAR-K and COR lists.

The wording is fixed; keep it word for word.
"""
import functools
import math
import re
import unicodedata

from . import dates
from .spelling import norm as name_words

_SPELLINGS = [(re.compile(a, re.A), b) for a, b in (
    (r"\b7 (?:11|eleven)\b", "7eleven"), (r"\b711\b", "7eleven"), (r"\bfruit works\b", "fruitworks"),
    (r"\bbarq s\b", "barqs"), (r"\byo cream\b", "yocream"), (r"\bmaster chill\b", "masterchill"),
    (r"\bmtn dew\b", "mountain dew"), (r"\bde luxe\b", "deluxe"))]
_norm_seen = {}


def norm(s):
    s = s if isinstance(s, str) else str(s or "")
    got = _norm_seen.get(s)
    if got is None:
        t = unicodedata.normalize("NFD", s.lower())
        t = re.sub(r"['’]s\b", "s", re.sub("[\u0300-\u036f]", "", t)).replace("&", " and ")      # "Titos" is Tito's
        t = " ".join(re.sub(r"[^a-z0-9]+", " ", t).split())
        for rx, to in _SPELLINGS:
            t = rx.sub(to, t)
        got = _norm_seen[s] = t
    return got


STOP = {"the", "of", "and", "co", "company", "brewing", "brewery", "distillery"}


def sig(s):
    return [t for t in norm(s).split(" ") if t and t not in STOP]


SUFFIX_LISTED = re.compile(r"-(d|de|p|dp|m|pareve|dairy)$", re.I)
SUFFIX_SEEN = re.compile(r"[- ](d|de|p|dp|m|pareve|dairy)$", re.I)
SYMBOL_NAMES = {
    "ou": ["ou", "u", "circled u", "orthodox union"], "ok": ["ok", "circled k", "ok kosher"],
    "stark": ["stark", "star k", "star-k"], "stard": ["stard", "star d", "star-d"],
    "crc": ["crc", "crckosher"], "kofk": ["kofk", "kof k"], "klbd": ["klbd"], "cor": ["cor"], "mk": ["mk"],
    "kcor": ["kcor"], "hka": ["hka"], "mkmanchester": ["mkmanchester", "mk manchester", "mk"],
    "crchisachdus": ["crchisachdus", "crc hisachdus", "hisachdus"],
    "kosheraustralia": ["kosheraustralia", "kosher australia"],
    "michigankosher": ["michigankosher", "michigan kosher"]}


def _strip_suffix(text, rx):
    text = str(text or "")
    return "STAR-D" if text.strip().lower() == "star-d" else rx.sub("", text)


def bare_symbol(seen):
    """Without the letter for dairy or Passover beside it."""
    return _strip_suffix(seen, SUFFIX_SEEN)


def symbol_matches(listed, seen):
    """Is the symbol on the bottle the one the list requires? A plain K never is."""
    listed = str(listed or "")
    if re.search(r"\bor\b", listed, re.I | re.A):
        return any(symbol_matches(h.strip(), seen) for h in re.split(r"\s+or\s+", listed, flags=re.I))
    h = norm(_strip_suffix(listed, SUFFIX_LISTED)).replace(" ", "")
    s_full = norm(_strip_suffix(seen, SUFFIX_SEEN))
    s = s_full.replace(" ", "")
    if not h or not s or h == "k":
        return False
    return any(a.replace(" ", "") == s or a == s_full for a in SYMBOL_NAMES.get(h, [h]))


def dairy_designation(entry, q):
    return bool(re.search(r"-(d|de|dp)$", str(entry.get("hashgacha") or "").strip(), re.I)
                or re.search(r"[- ](d|de|dp)$", str(q.get("symbolSeen") or "").strip(), re.I))


def symbol_gate_ok(entry, q):
    if not entry.get("symbolRequired"):
        return True
    if entry.get("hashgacha"):
        return symbol_matches(entry["hashgacha"], q.get("symbolSeen"))
    return known_symbol(q)


def known_symbol(q):
    """The row asks for a kosher symbol without saying whose: only one that is known to be reliable will do, not any word."""
    if "symbolKnown" in q:
        return bool(q["symbolKnown"])
    seen = norm(bare_symbol(q.get("symbolSeen")))
    return seen not in ("mk", "") and any(seen in names or seen.replace(" ", "") in names for names in SYMBOL_NAMES.values())


WILDCARD = re.compile(r"^(all|assorted|any)( varieties| flavors| versions)?$")
SLOGAN = {"anno", "est", "established", "since", "heritage", "brewing", "years", "year", "tradition",
          "traditional", "founded"}
TYPE_TOKENS = set("""vodka whisky whiskey bourbon scotch beer ale lager pilsner pils stout porter ipa cider seltzer
    wine liqueur gin tequila rum sake soju slurpee soda drink beverage spirit spirits liquor alcohol""".split())
OTHER_DRINK = {"seltzer", "seltzers", "cider", "ciders"}
PLAIN_TOKENS = {"original", "plain", "regular", "classic"}
SCOPE_TOKENS = {"usa", "us", "canada", "uk", "belgium", "israel", "europe", "domestic", "imported"}
DAIRY_TOKENS = {"cream", "milk", "latte", "cappuccino", "macchiato", "dairy"}
SIZE_WORDS = {"ml", "cl", "oz", "liter", "litre", "liters", "litres", "pack", "can", "cans", "bottle", "bottles"}


def _de_slogan(toks):
    ctx = any(t in SLOGAN for t in toks)
    return [t for t in toks if t not in SLOGAN and not (ctx and re.fullmatch(r"[0-9]{3,4}", t))]


def _is_size(t):
    return bool(re.fullmatch(r"\d+(\.\d+)?(ml|cl|l|oz|pack)", t)) or t in SIZE_WORDS


def _version(x):
    return x.get("version") or x.get("flavor") or ""


def _plain_brand(entry):
    return sig(re.sub(r"\([^)]*\)", " ", str(entry.get("brand") or "")))


def _brand_scope(entry):
    m = re.search(r"\(([^)]*)\)", str(entry.get("brand") or ""))
    return sig(m[1] if m else "")


_parts_seen = {}


def _parts(entry):
    """(brand words, words in the brand's parentheses, version words) of a list row."""
    key = (entry.get("brand"), _version(entry))
    got = _parts_seen.get(key)
    if got is None:
        eb = _plain_brand(entry)
        got = _parts_seen[key] = (eb, _brand_scope(entry),
                                  [t for t in _de_slogan(sig(_version(entry))) if t not in eb])
    return got


def score_entry(entry, q):
    eb, scope_toks, ev = _parts(entry)
    qb = sig(q.get("brand"))
    qv = [t for t in _de_slogan(sig(_version(q))) if t not in eb]
    if not eb or not qb:
        return -1
    q_all = set(qb) | set(qv)
    if not all(t in q_all for t in eb):
        return -1
    score = 100 - max(0, len(qb) - len(eb)) * 2
    if scope_toks and not all(t in q_all for t in scope_toks):
        score -= 5
    scope_set = set(scope_toks) | set(sig(entry.get("scope") or ""))
    if scope_set & {"usa", "us"}:
        scope_set |= {"usa", "us"}

    # A beer's row that needs no symbol does not speak for the seltzer or cider of the same brand.
    other = OTHER_DRINK - set(eb) - set(ev) if str(entry.get("recommendation")).startswith("Acceptable") else set()

    def extra_benign(t):
        return t not in other and (t in TYPE_TOKENS or _is_size(t) or (t in SCOPE_TOKENS and t in scope_set)
                or (not ev and t in PLAIN_TOKENS))

    def missing_benign(t):
        return t in TYPE_TOKENS or _is_size(t) or t in PLAIN_TOKENS or t in ("recipe", "style")

    sig_extra = [t for t in qv if t not in ev and not extra_benign(t)]
    sig_missing = [t for t in ev if t not in q_all and not missing_benign(t)]
    if WILDCARD.match(norm(_version(entry))):
        status_extra = [t for t in sig_extra if t in DAIRY_TOKENS or t in SCOPE_TOKENS]
        return min(score + 40, 124) if status_extra else score + 40
    if not ev:
        return min(score + 10, 104) if sig_extra else score + 10
    if not qv:
        return score
    hit = sum(t in q_all for t in ev)
    if hit == len(ev):
        return min(score + 50 + len(ev), 124) if sig_extra else score + 50 + len(ev)
    if all(t in ev for t in qv):
        return min(score + 45 + len(qv), 124) if sig_missing else score + 45 + len(qv)
    if hit == 0:
        return min(score + 4, 104) if all(extra_benign(t) for t in qv) else -1
    return min(score + math.floor(30 * hit / len(ev) + 0.5), 124)


def verdict_for(entry, q):
    org, hashgacha, note = entry["sourceOrg"], entry.get("hashgacha") or "", entry.get("note") or ""
    scope, rec = entry.get("scope") or "", entry.get("recommendation") or ""
    now = q.get("today")
    dairy = bool(entry.get("dairy")) or dairy_designation(entry, q)

    def out(kind, headline, detail):
        return {"entry": entry, "listedBy": org, "certifiedBy": hashgacha or None, "dairy": dairy, "note": note,
                "kind": kind, "headline": headline, "detail": detail}

    def check(detail):
        return out("check", "Check needed", detail)

    until = entry.get("accurateUntil")
    if dates.expired(until, now):
        if not dates.parse(until):
            return check(f"This {org} list's accurate-until date could not be read — verify current status.")
        ago = dates.age_label(until, now)
        return check(f"This {org} list was accurate until {until}"
                     + (f" (expired {ago})" if ago and ago != "today" else "") + " — verify current status.")
    if q.get("passover") and entry["list"] != "alcohol-pesach":
        return check("Passover mode: not confirmed for Pesach — the year-round Slurpee list does not confirm Pesach "
                     "status. Look for כשר לפסח on the flavor box or ask a rabbi." if entry["list"] == "slurpee" else
                     "Passover mode: year-round alcohol list does not apply; check the Pesach list.")
    if entry.get("conditional"):
        return check(f"{org} lists this with a condition{': ' + note if note else ''}. Check that condition on the "
                     "actual bottle/package, or ask a rabbi.")
    tail = " — " + note if note else ""
    if re.match("not recommended", rec, re.I):
        bearing = bool(re.search("certified when bearing", note, re.I))
        if re.search("unless", rec, re.I) or bearing:
            return check(f"{org}: {rec}{tail}. A photo cannot show when it was purchased; check the purchase date"
                         f"{' and whether it bears that logo' if bearing else ''}, or ask a rabbi.")
        return out("not-recommended", "Not recommended", f"Not recommended on the {org} list{tail}.")
    rec_l = rec.strip().lower()
    paren = f" ({note})" if note else ""
    if rec_l == "recommended":
        if not symbol_gate_ok(entry, q):
            return check(f"Recommended on the {org} list only when bearing "
                         f"{'the ' + hashgacha + ' symbol' if hashgacha else 'its required symbol'} — check the flavor "
                         f"box/container{paren}.")
        canada = re.search("canada", scope, re.I) and not re.search(r"usa|us\b", scope, re.I | re.A)
        return out("recommended", "Recommended — dairy" if dairy else "Recommended",
                   f"Recommended on the {org} list{' (' + scope + ' scope)' if scope else ''}"
                   f"{'; hashgacha listed: ' + hashgacha if hashgacha else ''}"
                   f"{'; dairy (chalav stam)' if dairy else ''}"
                   f"{'. Canada-scope approval — it does not by itself approve a US version' if canada else ''}"
                   f"{tail}. Verify the flavor box hechsher where possible.")
    if rec_l == "acceptable (not certified)":
        if not symbol_gate_ok(entry, q):
            return check(f"Acceptable per {org} only when bearing "
                         f"{'the ' + hashgacha + ' symbol' if hashgacha else 'a kosher symbol'} — check the "
                         f"bottle/package{paren}.")
        extra = note and not re.fullmatch(r"STAR-K: Approved\.?", note.strip(), re.I)
        return out("acceptable", "Acceptable (not certified) — dairy" if dairy else "Acceptable (not certified)",
                   f"Acceptable without certification per {org}"
                   f"{'; symbol seen as required' if entry.get('symbolRequired') else '; no symbol needed'}"
                   f"{'; dairy (non-cholov Yisroel)' if dairy else ''}."
                   + (" Note: " + re.sub(r"^note:\s*", "", note, flags=re.I) if extra else ""))
    if rec_l == "certified":
        extra = re.sub(r"certified when bearing the [^.]*?logo\.?", "", note, count=1, flags=re.I)
        extra = re.sub(r"(only )?when bearing [^;.]+[;.]?", "", extra, flags=re.I)
        extra = re.sub(r"certified by [^;.]+; symbol required[;.]?", "", extra, flags=re.I)
        extra = re.sub(r"STAR-K: Approved;?", "", extra).strip()
        if extra and re.search(r"must|only|unless|requires|when (produced|made|bottled)|produced in|except|excluding",
                               extra, re.I):
            return check(f"Certified by {hashgacha or 'listed agency'} with a condition: {note}")
        if not symbol_gate_ok(entry, q):
            if hashgacha == "K":
                return check(f'Listed by {org} as certified when bearing a "K" logo, but the list does not name which '
                             "agency that K is — a plain K is generic and does not identify a certifier. Verify the "
                             "exact symbol/agency on this bottle/package, or ask a rabbi.")
            if hashgacha:
                return check(f"Certified by {hashgacha} only when bearing its symbol — look for the {hashgacha} symbol "
                             "on this bottle/package.")
            return check(f"Listed by {org} only when bearing a kosher symbol (agency not named) — check the "
                         "bottle/package for a reliable hechsher.")
        ride = extra and not re.search("when bearing", extra, re.I)
        return out("recommended", "Recommended — dairy" if dairy else "Recommended",
                   (f"Listed by {org} when bearing a kosher symbol (agency not named); symbol seen: {q.get('symbolSeen')}"
                    if entry.get("symbolRequired") and not hashgacha else f"Certified by {hashgacha or org}, listed by {org}")
                   + ("; dairy" if dairy else "") + "."
                   + (" Note: " + re.sub(r"^note:\s*", "", note, flags=re.I) if ride else ""))
    return check(f'{org} lists this as "{rec or "Other"}"{tail}.')


FLAVOR_WORDS = """flavored flavoured flavor flavour flavoring flavouring infused infusion botanical essence spiced citrus
    citron vanilla raspberry strawberry blueberry blackberry berry berri cherry peach mango pineapple coconut coffee
    chocolate honey apple pear lemon lime orange grapefruit watermelon cucumber pepper ginger cinnamon caramel maple cream
    creme melon passionfruit lychee pomegranate fig plum apricot banana hazelnut almond mint basil rosemary lavender rose
    elderflower hibiscus sweetened peanut butter cake marshmallow candy pickle bacon sriracha wasabi truffle whipped
    bubblegum licorice liquorice donut doughnut frosting yuzu dragonfruit kiwi guava papaya tangerine blackcurrant currant
    butterscotch salted toffee fudge brownie cookie cupcake cheesecake tiramisu cola rootbeer jalapeno acai tea""".split()
_FLAVORS = set(FLAVOR_WORDS)


def one_edit(a, b):
    if abs(len(a) - len(b)) > 1:
        return False
    i = j = edits = 0
    while i < len(a) and j < len(b):
        if a[i] == b[j]:
            i, j = i + 1, j + 1
            continue
        edits += 1
        if edits > 1:
            return False
        if len(a) > len(b):
            i += 1
        elif len(b) > len(a):
            j += 1
        else:
            i, j = i + 1, j + 1
    return edits + (len(a) - i) + (len(b) - j) <= 1


def _has(words, text):
    return bool(re.search(r"\b(" + words + r")\b", text, re.A))


_SPIRITS = {"vodka", "whisky", "whiskey", "bourbon", "scotch", "rye"}
_SAID_OF_SPIRITS = set("american blended bottle cl distilled from grain grains plain unflavored unflavoured irish kentucky tennessee straight single "
                       "double malt malts malted corn wheat wheated barley potato potatoes a the of and in years year yr yrs old aged small batch "
                       "barrel cask strength proof abv alc vol liquor spirit spirits alcohol alcoholic beverage drink premium classic original pure "
                       "neutral highland speyside islay lowland campbeltown island islands imported triple pot still craft organic peated unpeated smoky bottled bond sour mash ml l liter litre style product".split())


_DISH = set("sauce pasta penne rigatoni bread crackers cake cream chicken cheese cookies glaze soup jam mustard sausage chips chocolate fudge".split())


def is_a_spirit(product, kind):
    """Whether the food named is the spirit itself, and not a food that has the word in its name (rye bread, scotch broth)."""
    words = norm(kind or product).split()
    at = [i for i, w in enumerate(words) if w in _SPIRITS]
    if not at or not kind and (_DISH & set(words) or {words[i] for i in at} == {"rye"}):
        return False
    return all(w in _SPIRITS or w in _SAID_OF_SPIRITS or w[:1].isdigit() for w in (words if kind else words[at[-1]:]))


def requirement(q):
    """Does this kind of drink need a symbol at all? None when the text names no kind of drink."""
    text = norm(q.get("text") or " ".join(x for x in (q.get("brand"), q.get("version"), q.get("flavor"),
                                                     q.get("type")) if x))
    if not text or _has("root beer|vodka sauce|alla vodka|a la vodka|vodka pasta|wine vinegar|beer batter|beer bread|whisky cake|whiskey cake|"
                        "wine gums?|cooking spray", text):
        return None
    flavored = (any(t in _FLAVORS or (len(t) >= 5 and any(len(w) >= 5 and one_edit(t, w) for w in FLAVOR_WORDS))
                    for t in text.split(" ")) or bool(re.search("natural flavors?", text)))
    wine_cask = _has("sherry|port|madeira|oloroso|sauterne|sauternes|shiraz|cognac|brandy|mezcal|wine cask|wine barrel|"
                     "dual cask|double matured|double aged|double oaked|rum cask|rum barrel|tequila cask|tequila barrel|"
                     "brandy cask|brandy barrel|beer barrel|cider cask|cider barrel|stout barrel|ipa barrel|cask finish|"
                     "barrel finish|cask finished|barrel finished|finished|toasted barrel|"
                     "liqueur|doublewood|double wood|triplewood|triple wood|"
                     "kurant|mandrin|razberi|vanil|poire|peppar|ruby red|bison grass|"
                     "portwood|port wood|pedro ximenez|ximenez|px|marsala|amarone|rioja|pinot|bordeaux|burgundy|"
                     "barolo|tokaji|tokay|chardonnay|cabernet|merlot|syrah|zinfandel|malbec|moscatel|muscat|muscatel|"
                     "amontillado|manzanilla|palo cortado|vermouth|wine casks|wine barrels|wine finish|rum casks|"
                     "rum barrels|tequila casks|tequila barrels|cider casks|cider barrels|beer barrels|stout barrels|"
                     "ipa barrels", text)
    kind = q.get("type")
    r = None

    def rule(category, need, headline, detail):
        return {"category": category, "requirement": need, "headline": headline, "detail": detail}

    if _has("grape juice|grape drink", text):
        r = rule("grape-juice", "required", "Check needed — grape juice requires certification",
                 "Grape juice requires reliable kosher certification; there is no general no-hechsher rule for grape "
                 "products.")
    elif _has("beer|ale|lager|stout|porter|pilsner|pils|ipa|hefeweizen|saison|gose|kolsch|helles|dunkel|bock|marzen|"
              "radler|shandy|wheat beer|sour beer|hard seltzer|hard cider", text) or kind == "beer":
        r = rule("beer", "depends", "Check needed — beer is list/certification-dependent",
                 "Do not assume unflavored beer needs no hechsher: STAR-K now requires certification for all beer, even "
                 "unflavored, and cRc answers beer by exact brand/version (craft, flavored, lactose/milk and additive "
                 "beers especially need checking). Check the exact brand/version on the Alcohol lists, look for a "
                 "reliable symbol, or ask a rabbi.")
    elif _has("vodka", text):
        if flavored or wine_cask or _has("grape|grapes|wine|milk|lactose|whey|dairy", text):
            r = rule("vodka-flavored", "required", "Check needed — flavored/grape/dairy vodka needs a hechsher",
                     "Flavored vodka, and vodka made from grapes/wine or with milk, lactose or whey, requires reliable "
                     "certification (or exact list approval). Plain unflavored grain/potato vodka is the category that "
                     "generally needs none.")
        else:
            r = rule("vodka-plain", "generally-not-required", "Generally no hechsher needed — plain unflavored vodka",
                     "Plain unflavored vodka is generally acceptable without certification per cRc/STAR-K — provided the "
                     "label does not say it is made from grapes/wine or with milk, lactose or whey, and it is not "
                     "flavored. If any of that applies, it needs a reliable hechsher.")
    elif _has("whisky|whiskey|bourbon|scotch|rye", text):
        if _has("canadian", text):
            r = rule("whisky-canadian", "required", "Check needed — Canadian whisky needs approval",
                     "Canadian whisky is not covered by the general unflavored-whisky rule (it may contain "
                     "wine/flavoring) — it needs exact list approval or a reliable hechsher.")
        elif flavored or wine_cask:
            r = rule("whisky-flavored-cask", "required", "Check needed — flavored/wine-cask whisky needs a hechsher",
                     "Flavored whisky and whisky aged/finished in sherry, port or other wine (or rum) casks is not "
                     "covered by the general rule — it needs exact list approval or a reliable hechsher.")
        elif _has("bourbon|rye|american|tennessee|irish|scotch", text):
            r = rule("whisky-plain", "generally-not-required",
                     "Generally no hechsher needed — plain unflavored whisky",
                     "Plain unflavored bourbon, rye, American/Tennessee, Irish and Scotch whisky are generally acceptable "
                     "without certification per cRc/STAR-K — provided it is not flavored and not aged/finished in sherry, "
                     "port or other wine casks (Canadian whisky is different and needs approval).")
        else:
            r = rule("whisky-origin-unknown", "depends", "Check needed — whisky origin/style not confirmed",
                     "The general no-hechsher rule covers plain unflavored bourbon, rye, American/Tennessee, Irish and "
                     "Scotch whisky. This label/text does not confirm one of those styles (Canadian, flavored and "
                     "wine-cask whisky are excluded) — check the exact bottle on the Alcohol lists or ask a rabbi.")
    elif _has("wine|brandy|cognac|armagnac|grappa|pisco|liqueur|cordial|vermouth|champagne|prosecco|cava|sangria|mead|"
              "amaro|aperitif|schnapps|ouzo|arak|pastis|port|sherry|madeira|marsala|cabernet|chardonnay|merlot|pinot|"
              "riesling|sauvignon|zinfandel|malbec|syrah|shiraz|moscato|gewurztraminer|tempranillo|sangiovese|nebbiolo|"
              "barbera|viognier|chenin|semillon|albarino|gruner", text) or kind == "wine":
        r = rule("wine-liqueur", "required", "Check needed — this category requires certification",
                 "Wine (including fortified/sparkling wine), brandy/cognac, liqueurs and vermouth require reliable kosher "
                 "certification; there is no general no-hechsher rule for them. Check the exact bottle on the Alcohol "
                 "lists — a listed approval still governs.")
    elif _has("gin|tequila|mezcal|rum|sake|soju|baijiu|aquavit|akvavit|cachaca|pisco|raki|tsipouro|slivovitz|palinka|"
              "moonshine|everclear|grain alcohol|neutral spirits?|distilled spirits?", text) or kind == "spirits":
        r = rule("other-spirits", "depends", "Check needed — check the exact bottle on the lists",
                 "No general no-hechsher rule is applied to this spirit category here. Check the exact brand/version on "
                 "the cRc/STAR-K Alcohol lists, look for a reliable symbol, or ask a rabbi — flavored versions especially "
                 "need certification.")
    if r and q.get("passover"):
        return rule(r["category"], "depends", "Check needed — no general Pesach rule",
                    "Passover mode: the year-round alcohol guidance does not apply and there is no general Pesach rule "
                    "for alcohol. Check the Pesach alcohol list / look for explicit Kosher for Passover certification, or "
                    "ask a rabbi.")
    return r


GUIDANCE_CHECKED = "2026-12-18"


def general_guidance(q):
    r = requirement(q)
    if not r:
        return None
    age = dates.age_label(GUIDANCE_CHECKED, q.get("today"))
    return dict(r, detail=("" if q.get("text") else "Not found on the lists checked. ") + r["detail"]
                + " (General alcohol guidance checked Dec 18, 2026" + (", " + age if age and age != "today" else "")
                + "; an exact list verdict overrides it.)")


def is_brand_level(entry):
    return not _parts(entry)[2]


def _uniq(items):
    return list(dict.fromkeys(x for x in items if x))


def _disagree(verdicts, q):
    rows = {}
    for v in verdicts:
        e = v["entry"]
        rows.setdefault((v["listedBy"], e["list"], norm(e.get("brand")), norm(_version(e))), []).append(v)
    for clash in rows.values():
        kinds = {v["kind"] for v in clash}
        if kinds & {"recommended", "acceptable"} and "not-recommended" in kinds:
            org = clash[0]["listedBy"] or "same"
            return {"kind": "check", "matches": verdicts,
                    "headline": f"Check needed — conflicting rows on the {org} list",
                    "detail": f"The {org} list itself has conflicting rows for this exact brand/version ("
                              + " vs ".join(v["headline"] for v in clash)
                              + "), so neither row can be relied on from the list alone. Check the symbol on the actual "
                                "bottle/package and ask a rabbi."}
    stale = [v for v in verdicts if dates.expired(v["entry"].get("accurateUntil"), q.get("today"))]
    detail = " · ".join(f"{v['listedBy']}: {v['headline']}" for v in verdicts)
    if stale and len(stale) < len(verdicts):
        others = [v for v in verdicts if not v["entry"].get("accurateUntil")]
        if any(not v["entry"].get("listUpdated") for v in others):
            more = (" — but at least one is undated on its source (extraction date shown on its source line), so recheck "
                    "it before relying")
        elif others:
            more = (" — but at least one shows no accurate-until date on its source (update/extraction date shown on its "
                    "source line), so recheck it before relying")
        else:
            more = ""
        return {"kind": "picker", "matches": verdicts, "headline": "One list is out of date — check which applies",
                "detail": detail + ". The " + ", ".join(_uniq(v["listedBy"] for v in stale))
                + " list was accurate until " + ", ".join(_uniq(v["entry"]["accurateUntil"] for v in stale))
                + ", so its current status is unknown. The other list(s) above have not expired" + more
                + ". Tap the list you rely on, or ask a rabbi."}
    return {"kind": "picker", "headline": "Lists disagree — check which applies", "matches": verdicts, "detail": detail}


def _check_headline(h):
    if not re.match(r"(generally|usually) no hechsher needed\b", h, re.I):
        return h
    return ("Check needed — verify the plain, unflavored version first (no flavor, grape/dairy, or wine-cask finish); "
            + h[0].lower() + h[1:] + " only if that holds")


_index_seen = {}


def _candidates(entries, q):
    """Rows whose first brand word is in the question; score_entry gives every other row -1."""
    got = _index_seen.get(id(entries))
    if got is None or got[0] is not entries:
        by_word = {}
        for i, e in enumerate(entries):
            for word in _parts(e)[0][:1]:
                by_word.setdefault(word, []).append(i)
        got = _index_seen[id(entries)] = (entries, by_word)
    return [entries[i] for i in sorted(i for w in set(sig(q.get("brand"))) for i in got[1].get(w, ()))]


def match(entries, q):
    """The answer for one drink. q: brand, version, type, symbolSeen, passover, today, genericSign."""
    if q.get("genericSign"):
        return {"kind": "check", "headline": "Check needed", "matches": [],
                "detail": "Handwritten or renamed flavor sign — the actual syrup box flavor may differ. Ask to see the "
                          "flavor box and its hechsher."}
    scored = [(s, e) for s, e in ((score_entry(e, q), e) for e in _candidates(entries, q)) if s >= 100]
    scored.sort(key=lambda x: -x[0])
    if not scored:
        flavor = norm(_version(q))
        exact = [e for e in entries if e["list"] == "slurpee" and norm(_version(e)) == flavor] if flavor else []
        if exact:
            return {"kind": "picker", "headline": "Which brand is on the flavor box?",
                    "matches": [verdict_for(e, q) for e in exact[:8]],
                    "detail": "The flavor name matches these listed brands — tap the brand printed on the flavor box. If "
                              "none matches, check the box hechsher or ask a rabbi."}
        seen = q.get("symbolSeen")
        sym = (f"A {seen} symbol was seen on the label, but this exact brand/version is not on the lists checked — "
               f"verify that symbol really is {seen} and from a reliable agency, or ask a rabbi. ") if seen else ""
        g = general_guidance(q)
        if g:
            return {"kind": "check", "headline": _check_headline(g["headline"]), "matches": [],
                    "detail": sym + g["detail"]}
        return {"kind": "check", "headline": "Check needed", "matches": [],
                "detail": sym + "Not found on the lists checked — that does not mean it is not kosher. Check the label "
                                "for a reliable hechsher or ask a rabbi."}
    top = scored[0][0]
    best = [e for s, e in scored if s >= top - 2]
    verdicts = [verdict_for(e, q) for e in best]
    kinds = _uniq(v["kind"] for v in verdicts)
    one = len(kinds) == 1
    qv_sig, qb_sig = _de_slogan(sig(_version(q))), sig(q.get("brand"))

    def hidden():
        """Rows for the same brand and version that scored lower but answer differently."""
        out, first = [], sorted(_parts(best[0])[0])
        for _, e in scored:
            eb, scope, ev = _parts(e)
            if (any(e is b for b in best) or sorted(eb) != first or not ev or not all(t in qv_sig for t in ev)
                    or not all(t in ev or t in eb for t in qv_sig if t not in TYPE_TOKENS and not _is_size(t))
                    or any(t not in qv_sig and t not in qb_sig for t in scope)):
                continue
            v = verdict_for(e, q)
            if v["kind"] != kinds[0] or v["dairy"] != verdicts[0]["dairy"]:
                out.append(v)
        return out

    def answer():
        more = hidden()
        return _disagree((verdicts + more)[:8], q) if more else dict(verdicts[0], matches=verdicts)

    brand_level = all(is_brand_level(e) for e in best)
    if one and len(verdicts) > 1 and len({v["dairy"] for v in verdicts}) > 1 and (
            top >= 140 or (top >= 105 and brand_level)):
        return {"kind": "picker", "headline": "Lists differ on dairy — check which applies", "matches": verdicts,
                "detail": " · ".join(f"{v['listedBy']}: {v['headline']}" for v in verdicts)}
    if top >= 105 and len(best) == 1 and not _version(best[0]):
        return answer()
    if top >= 105 and brand_level:
        return answer() if one else _disagree(verdicts, q)
    over_specific = (all(WILDCARD.match(norm(_version(e))) for e in best)
                     and any(s >= 120 and not WILDCARD.match(norm(_version(e))) for s, e in scored))
    if top >= 140 and one and not over_specific:
        return answer()
    if top >= 140 and not one:
        return _disagree(verdicts, q)
    if not q.get("symbolSeen") and not q.get("passover") and top < 140:
        plain = TYPE_TOKENS | PLAIN_TOKENS | SCOPE_TOKENS | {"kentucky", "straight", "canadian", "london", "dry",
                                                             "blended", "fine", "deluxe"}
        if all(t in plain or _is_size(t) for t in sig(_version(q)) if t not in qb_sig):
            g = general_guidance(q)
            if g:
                return {"kind": "check", "headline": _check_headline(g["headline"]), "matches": [],
                        "detail": g["detail"] + " No exact brand/version row on the lists checked answered this bottle; "
                                                "close list rows are other varieties and were not used."}

    def rank(e):
        if is_brand_level(e):
            return 0
        return 1 if re.search(r"\b(original|plain|regular|classic)\b", e.get("version") or "", re.I | re.A) else 2

    order = sorted(scored, key=lambda x: (x[0] < 120, rank(x[1]), -x[0]))
    return which([e for _, e in order], q)


WHICH = "Which one matches yours?"


def which(rows, q):
    return {"kind": "picker", "headline": WHICH, "matches": [verdict_for(e, q) for e in rows[:8]],
            "detail": "Close matches on the lists checked — tap the exact brand/version. If none matches yours (for "
                      "example the plain/original), do not pick a flavored variant — type the brand and type above, or ask "
                      "a rabbi."}


def split_name(entries, words):
    """(brand, the rest) of a name given in one piece: the longest listed brand that it starts with. ("", "") when it starts with none."""
    said, best = sig(words), []
    while said and (said[0] in TYPE_TOKENS or _is_size(said[0]) or said[0] in ("a", "bottle", "year", "old") or said[0].isdigit()) and not any(
            _parts(e)[0] == said[:len(_parts(e)[0])] for e in _candidates(entries, {"brand": said[0]})):
        said = said[1:] + said[:1]                              # "12 year Glenfiddich"
        if said == sig(words):
            break
    for e in _candidates(entries, {"brand": words}):
        brand = _parts(e)[0]
        if len(brand) > len(best) and said[:len(brand)] == brand:
            best = brand
    return (" ".join(best), " ".join(said[len(best):])) if best else ("", "")


def of_brand(entries, brand):
    return [e for e in entries if _parts(e)[0] == sig(brand)]


def same_name(entries, words):
    """Rows with exactly these words as brand and version, in whatever order."""
    want = set(sig(words)) - TYPE_TOKENS
    return [e for e in entries if want and set(sig(e.get("brand")) + sig(_version(e))) - TYPE_TOKENS == want and _parts(e)[0] != sig(words)]


def with_names(entries):
    """STAR-K lists some things without a brand, such as "Bitters". Their name then stands for the brand."""
    return [e if str(e.get("brand") or "").strip() else dict(e, brand=_version(e)) for e in entries]


@functools.lru_cache(None)
def _whole_name(brand, version, kinds=True):
    """Brand and version in one piece, each word once: the lists split the same name in different places."""
    words = dict.fromkeys(sig(re.sub(r"\([^)]*\)", " ", str(brand or ""))) + sig(version))
    return "".join(w for w in words if kinds or w not in TYPE_TOKENS)


def other_lists(entries, q, found):
    """Rows of other lists on this same name, or on the whole brand, that the answer does not show. No list's word is left out."""
    if found["kind"] == "picker":
        return []
    shown = {id(v["entry"]) for v in found["matches"]}
    orgs = {v["entry"]["sourceOrg"] for v in found["matches"]}
    brand = sorted(_parts(found["matches"][0]["entry"])[0]) if found["matches"] else []
    names = {_whole_name(q.get("brand"), _version(q)), _whole_name(q.get("brand"), _version(q), False)} - {""}    # "Grey Goose Vodka" too
    asked, out = set(sig(q.get("brand")) + sig(_version(q))), []
    for e in entries:
        words, scope, version = _parts(e)
        if id(e) in shown or set(scope) - asked:
            continue
        whole_brand = (e["sourceOrg"] not in orgs and brand and sorted(words) == brand
                       and (not version or WILDCARD.match(norm(_version(e)))))
        if whole_brand or _whole_name(e.get("brand"), _version(e)) in names:
            out.append(verdict_for(e, q))
    return out[:8]


def look_up(entries, q):
    """(the answer, rows of other lists beside it). A row with exactly this name comes before general guidance."""
    found = match(entries, q)
    if not found["matches"] and not q.get("genericSign") and not _version(q) and entries and entries[0]["list"] == "slurpee":
        # "Cherry" alone is a flavor, not a brand: which brands have it?
        said = str(q.get("brand") or "").strip()
        for flavor in dict.fromkeys((said, re.sub(r"\s+slurpees?$", "", said, flags=re.I),
                                     re.sub(r"\b(slurpees?|flavou?r(ed)?|7[- ]?(eleven|11))\b", " ", said, flags=re.I).strip())):
            by_flavor = match(entries, dict(q, brand="", version=flavor)) if flavor else found
            if by_flavor["matches"]:
                return by_flavor, []
    others = [] if q.get("genericSign") else other_lists(entries, q, found)
    if others and not found["matches"] and len({v["kind"] for v in others}) == 1:
        return dict(others[0], matches=others), []
    kind_of = [t for t in sig(_version(q)) if t not in TYPE_TOKENS | PLAIN_TOKENS | SCOPE_TOKENS and not _is_size(t)]
    if (found["kind"] == "picker" or not found["matches"] and not q.get("genericSign")) and kind_of:
        # "Assorted Flavored Vodkas" speaks for a flavor that has no row of its own, so it goes first.
        have = {id(v["entry"]) for v in found["matches"]}
        brand = {tuple(sorted(_parts(v["entry"])[0])) for v in found["matches"]} or {tuple(sorted(sig(q.get("brand"))))}
        flavored = [e for e in entries if re.search(r"\bflavou?r(ed|s)\b", _version(e), re.I) and id(e) not in have
                    and tuple(sorted(_parts(e)[0])) in brand and not (set(sig(_version(e))) & _FLAVORS) - {"flavored", "flavoured"}]
        if flavored and not found["matches"]:
            found = dict(found, kind="picker", headline=WHICH, detail="This kind has no row of its own on the lists "
                         "checked. What they say about this brand's flavored kinds is below.")
        found = dict(found, matches=([verdict_for(e, q) for e in flavored] + found["matches"])[:8])
    return found, others


REC = {"C": "Certified", "A": "Acceptable (not certified)", "N": "Not Recommended", "O": "Other", "R": "Recommended"}


def expand(lst):
    """Rows of one list file as entries. A damaged file raises, so it can never answer "not found"."""
    if lst.get("count") != len(lst["rows"]) or not lst["rows"]:
        raise ValueError("damaged list: " + str(lst.get("list")))
    if lst["sourceOrg"] == "cRc" and not dates.parse(lst.get("accurateUntil")):
        raise ValueError("the cRc list has no readable accurate-until date")
    keys = ("list", "sourceOrg", "sourceUrl", "accurateUntil", "listUpdated", "dateNote", "extractedAt")
    head = {k: lst[k] for k in keys if lst.get(k)}
    out = []
    for r in lst["rows"]:
        r = list(r) + [None] * (9 - len(r))
        rec = r[2][2:] if r[2].startswith("U:") else REC.get(r[2], "")
        out.append(dict(head, brand=r[0], version=r[1], recommendation=rec, hashgacha=r[3] or None,
                        symbolRequired=bool(r[4]), note=r[5] or None, dairy=bool(r[6]), scope=r[7] or None,
                        conditional=bool(r[8])))
    return out


def source_line(entry, now):
    """Which list said it, and how fresh that list is."""
    bits = [f"Listed by {entry['sourceOrg']} ({'Slurpee list' if entry['list'] == 'slurpee' else 'liquor list'})"]
    until = entry.get("accurateUntil")
    if until:
        left, ago = dates.age_days(now, until), dates.age_label(until, now)
        bits.append("accurate until " + until + (
            f" ({left} {'day' if left == 1 else 'days'} left)" if left else " (last day)" if left == 0 else
            f" (expired {ago})" if ago and ago != "today" else ""))
    if entry.get("listUpdated"):
        age = dates.age_label(entry["listUpdated"], now)
        bits.append("list updated " + entry["listUpdated"] + (f" ({age})" if age and age != "today" else ""))
    if entry.get("dateNote"):
        bits.append(entry["dateNote"])
    if not until and entry.get("extractedAt"):
        got = entry["extractedAt"][:10]
        age = dates.age_label(got, now)
        bits.append("copied " + got + (f" ({age})" if age else "") + (
            " — no accurate-until date on source; recheck before relying" if entry.get("listUpdated") else
            " — undated source list, no accurate-until date; recheck before relying"))
    if entry.get("scope"):
        bits.append("scope: " + entry["scope"])
    if entry.get("hashgacha"):
        bits.append("hashgacha: " + entry["hashgacha"])
    if entry.get("dairy") or re.search(r"-(d|de|dp)$", (entry.get("hashgacha") or "").strip(), re.I):
        bits.append("dairy")
    return " · ".join(bits)


LIQUOR = ("alcohol", "alcohol-stark")
_rows, _known = {}, {}


def find(cat, files, words, brand="", version="", kind="", symbol="", passover=False, today=None, sign=False):
    """(the answer for a drink on these lists, rows of other lists beside it). "asked" in the answer: how the name was understood."""
    if files not in _rows:
        _rows[files] = with_names(e for f in files for e in expand(cat.load(f)))
    entries, whole = _rows[files], "" if version else brand or words        # a name in one piece
    if whole:
        brand, version = split_name(entries, whole)
        if brand and not version:                               # "Heineken 0.0" is a brand of its own, and not a Heineken
            entries = of_brand(entries, brand) + same_name(entries, whole)
        elif not brand and files is LIQUOR:                     # it starts with no brand on the lists
            entries = same_name(entries, whole)
    q = {"brand": brand or whole, "version": version, "type": kind, "symbolSeen": symbol, "passover": passover, "today": today, "genericSign": sign}
    if symbol:
        if symbol not in _known:
            name = name_words(bare_symbol(symbol))
            whose = [x for x in cat.agencies.values() if name in map(name_words, (x["name"], *x["names"]))] if name not in ("k", "plain k") else []
            _known[symbol] = known_symbol(q) or bool(whose) and all(x["status"] == "recommended" for x in whose)
        q["symbolKnown"] = _known[symbol]
    m, others = look_up(entries, q)
    if whole and version and not m.get("matches") and not others:
        if files is not LIQUOR:                                 # the "brand" was part of a flavor's name
            q.update(brand=whole, version="")
            m, others = look_up(entries, q)
        elif set(sig(version)) <= TYPE_TOKENS - OTHER_DRINK:    # "Heineken 0.0 beer"
            entries, version = of_brand(entries, brand), ""
            q.update(version="")
            m, others = look_up(entries, q)
    if whole and brand and not version and not m.get("matches") and not others and entries:     # the brand is listed, only not by itself
        m = which(entries, q)
    return dict(m, asked=q), others


def in_full(m, others):
    """What the answer says, and what every other list says that has another answer."""
    kinds, name = {v["kind"] for v in m.get("matches", [])}, lambda e: " ".join(dict.fromkeys(filter(None, (e.get("brand"), e.get("version")))))
    return m["detail"] + "".join(' The %s list has "%s": %s' % (v["listedBy"], name(v["entry"]), v["detail"]) for v in others if v["kind"] not in kinds)


# What a label says of a vodka or whisky beside its name.
_WHISKY = set("whisky whiskey whiskies bourbon scotch irish canadian tennessee kentucky malt blend blended".split())
_MADE_AS = {"bourbon", "scotch", "irish", "canadian", "american", "rye"}
_KIND_OF_BOTTLE = _WHISKY | set("""vodka single straight grain highland speyside islay lowland campbeltown isle island islands spirit spirits
    american scotland ireland imported product aged for old plain unflavored premium pot still""".split())
_PLAIN_ONE = {"original", "classic"}
_AGES = [(re.compile(a), b) for a, b in (
    *((r"\b%s\b(?! high\b)" % word, n) for word, n in (("ten", "10"), ("twelve", "12"), ("fifteen", "15"), ("sixteen", "16"), ("eighteen", "18"))),
    (r"\b(\d+) ?(?:years?|yrs?|y ?o)\b(?: old\b| of age\b)?", r"\1"), (r"\bd e w\b", "dew"), (r"\bspeyside glenlivet\b", "speyside"),
    (r"\b(double|triple|port|spring)wood\b", r"\1 wood"), (r"\b([a-z]{4,}[^\Ws])s\b", r"\1"))]        # "Van Winkle's" is Van Winkle
_SAID_BESIDE = re.compile(r"\b(?:triple distilled|(?:single )?pot still|[1-9]\d(?: \d)? proof|alc \d+(?: \d+)?(?: by)? vol(?:ume)?"
                          r"|\d+(?: \d+)? (?:alc|abv|vol)(?: (?:alc|abv|by|vol|volume))*|\d+(?: \d+)? ?(?:ml|cl|l|liters?|litres?|oz))\b")


def _bottle_words(text):
    """The words of a name, with every age written alike: "Aged 12 Years", "12 Year Old" and "12" are the same."""
    text = norm(text)
    for rx, to in _AGES:
        text = rx.sub(to, text)
    return text


@functools.lru_cache(None)
def _row_words(brand, version):
    """(the brand's words in order, all words) of a list row. A year in brackets only tells which bottling was looked at."""
    brand = sig(_bottle_words(re.sub(r"\([^)]*\)", " ", brand)))
    return brand, frozenset(brand + sig(_bottle_words(re.sub(r"\((?:19|20)\d\d\)", " ", version))))


def _same_kind(row, label):
    """Whether these could be one kind of drink: not a vodka and a whisky, a bourbon and a Scotch, or a single malt and a blend."""
    def other(a, b):
        only = lambda x, y: x in a and x not in b and y in b and y not in a
        return "vodka" in a and "vodka" not in b and not a & _WHISKY and b & _WHISKY or any(
            only(x, y) for x, y in (("single", "blended"), ("kentucky", "tennessee"), ("malt", "bourbon"), ("blend", "bourbon"), ("blended", "bourbon")))
    return not (other(row, label) or other(label, row) or row & _MADE_AS and label & _MADE_AS and not row & label & _MADE_AS)


def _rows_of(rows, name, kind=""):
    """(the rows for the bottle with this name on its label, rows with only a part of its name). "Highland Park 12 Year" is part of
    "Highland Park Viking Honour 12 Year Old"; where a list has the bottle itself, only a row for the whole brand is kept beside it.
    Of the kind of drink, only what kind of spirit it is counts."""
    said = _bottle_words(name)
    order, beside = sig(said), set(sig(_SAID_BESIDE.sub(" ", said))) - _KIND_OF_BOTTLE - _PLAIN_ONE
    label = {*order, *(set(sig(_bottle_words(kind))) & (_KIND_OF_BOTTLE | _MADE_AS))}
    named = [w for w in order if w not in _KIND_OF_BOTTLE]
    exact, part = {}, {}
    for e in _candidates(rows, {"brand": said + " " + norm(name)}):
        brand, words = _row_words(str(e.get("brand") or ""), _version(e))
        if not set(brand) - {"spirit"} <= label or not _same_kind(words, label):         # the label of FEW Spirits says FEW
            continue
        own = [w for w in brand if w not in _KIND_OF_BOTTLE and w in order]
        first = own in (named[:len(own)], [w for w in named if not w.isdigit()][:len(own)]) if own else order[:len(brand)] == brand
        every = bool(WILDCARD.match(norm(_version(e))))
        unsaid = words - _KIND_OF_BOTTLE - label         # a label need not say that it is the "Original"
        whole = every and first or not every and beside <= words and not (unsaid and "single" in label - words)
        if whole and every or not unsaid and first or unsaid <= _PLAIN_ONE and beside <= words:
            alike = (set(brand) if every else words) & label
            (exact if whole else part).setdefault(e["sourceOrg"], []).append(((len(alike - _KIND_OF_BOTTLE), len(alike)), words <= set(brand), e))
    closest = lambda got: [x for x in got if x[0] == max(y[0] for y in got)]
    part = [x for org, got in part.items() if org not in exact for x in closest(got)]
    return [x[-1] for got in exact.values() for x in closest(got)], [e for _, brand_only, e in part if brand_only or not exact]


def this_bottle(cat, name, kind, now):
    """What the lists say of the bottle with this name on its label. "leads": that is not what holds for its kind (no hechsher needed).
    None when no list has this very bottle, unless one with a part of its name is turned down or needs a symbol."""
    find(cat, LIQUOR, name)
    exact, part = _rows_of(_rows[LIQUOR], name, kind)
    asked = {"brand": name, "today": now}
    ended = lambda v: dates.expired(v["entry"].get("accurateUntil"), now)
    said = lambda v: verdict_for(dict(v["entry"], accurateUntil=None), asked) if ended(v) else v       # a list that ran out still tells what it said
    # The condition "not acceptable when labeled Sherry, Port ..." is met: such a bottle is no plain whisky.
    usual = lambda v: v["kind"] in ("acceptable", "recommended") or v["note"].startswith("STAR-K: Approved; Not acceptable when labeled with the words")
    turned_down = lambda v: str(v["entry"].get("recommendation")).startswith("Not Recommended")
    rows, near = ([verdict_for(e, asked) for e in es] for es in (exact, part))
    if not rows and all(usual(said(v)) for v in near):
        return None
    every = rows + sorted(near, key=turned_down, reverse=True)
    alike = len({said(v)["kind"] for v in every}) == 1
    if not rows:
        head = {"kind": "check", "headline": "Check needed"}
    elif all(map(turned_down, every)):
        head = next((v for v in rows if v["kind"] == "not-recommended"), rows[0])
    else:
        head = next((v for v in rows if not ended(v)), rows[0]) if alike else _disagree(every, asked)

    def in_words(e):
        brand, version = str(e.get("brand") or "").split(), _version(e).split()
        both = max(n for n in range(len(brand) + 1) if not n or norm(" ".join(brand[-n:])) == norm(" ".join(version[:n])))
        return " ".join(brand + version[both:])             # "Johnnie Walker" + "Walker Swing"

    def detail(v):
        text = v["detail"] + (" It said: " + said(v)["detail"] if ended(v) else "")
        if any(v is x for x in near):
            return 'The %s list has "%s", without the rest of this name: %s' % (v["listedBy"], in_words(v["entry"]), text)
        return ("" if alike or v["listedBy"] in v["detail"] else v["listedBy"] + ": ") + text

    return {"headline": "%s: %s" % (in_words(every[0]["entry"]), head["headline"]), "kind": head["kind"],
            "say": " ".join(dict.fromkeys(map(detail, every))), "source": "; ".join(sources(every, now)), "leads": not all(usual(said(v)) for v in every)}


def sources(found, now):
    return list(dict.fromkeys(source_line(v["entry"], now) for v in found))
