#!/usr/bin/env python3
"""Is It Kosher: the lists and the decisions. Python's standard library only, no network.

  seal FILE --out DIR    what was read on a package (JSON) -> the next step, or the answer
  crop PHOTO --out DIR   enlarged pieces: --box left,top,right,bottom (percent, repeatable) or --tiles 3
  picture CODE...        where a seal picture is on this disk
  agency WORDS           an agency by name or letters, and which lists it is on
  list [WORDS]           the lists, or who is on one: --find AGENCY, --out DIR for its seal pictures
  drink WORDS            alcohol: --brand B --version V --type beer|wine|spirits --symbol S --passover
  slurpee WORDS          Slurpee flavors: --brand B --version V --sign (a handwritten or generic sign)
  plain WORDS            does this kind of food usually need a symbol?
  produce WORDS          checking fruit and vegetables for insects
  enumber CODES          E-numbers
  pas-yisroel PRODUCT    the Kof-K Pas Yisroel list: --maker M (only for a package with the Kof-K seal)
  product WORDS          past answers about exact products
  mark WORDS             logos that are not kosher symbols
  about                  every list, its date, and what has run out
"""
import argparse
import functools
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

from kosherlib import answers, crop, dates, drinks, foods  # noqa: E402
from kosherlib.catalog import Catalog, norm  # noqa: E402

LIQUOR, SLURPEE = ("alcohol", "alcohol-stark"), ("slurpee", "slurpee-stark", "slurpee-cor")
E_STATUS = {"not-kosher": "Not kosher", "needs-certification": "Needs certification", "problematic": "Problematic",
            "questionable": "Questionable", "permitted-note": "Permitted per source — see conflict note"}
NOT_LISTED = "Not on this list. That does not mean it is not kosher."


def seal(cat, a):
    try:
        given = json.loads(sys.stdin.read() if a.file == "-" else Path(a.file).read_text("utf-8"))
    except (OSError, ValueError) as e:
        return {"error": "The readings could not be read as JSON: %s" % e}
    if not isinstance(given, dict):
        return {"error": "The readings must be one JSON object."}
    out = answers.package(cat, dict(given, today=a.today))
    for part in [*out.get("seals", []), *(p for p in out.get("other_seals", []) if p.get("next") == "ask")]:
        if a.out and isinstance(part, dict):
            n = part["seal"] if isinstance(part["seal"], int) else part["seal"][0]
            page = crop.sheet(cat, part["pictures"], a.out, "compare-%d.png" % n, "ask" in part)
            if page:
                part["sheet"] = page
    return pictures_in(cat, out)


def pictures_in(cat, out):
    """Gives each picture code its place on this disk."""
    others = out.get("other_seals", [])
    for part in [out.get("more") or {}, *out.get("seals", []), *others, *(p.get("more", {}) for p in others)]:
        if isinstance(part, dict) and "pictures" in part:
            part["pictures"] = [{"number": i, "code": c, "file": str(cat.picture(c))}
                                for i, c in enumerate(part["pictures"], 1)]
    return out


# Words of a question that are no part of a name. The small ones count as such only at either end.
ASKING = set("""is are does do can i trust eat reliable reliably good accepted acceptable recommended valid certified certification
    certifier symbol symbols logo seal hechsher heksher hechser hashgacha mark sign stamp agency label what whats who which about tell me
    pareve parve parev dairy meat האם סמל הסמל חותמת החותמת אמין מוכר מומלץ מה מי זה פרווה חלבי בשרי""".split())
SMALL = set("a an the this that of in on by with for from and or it to של על את עם".split())
KOSHER = set("kosher certification kasher koscher casher cacher כשר כשרה כשרות הכשר ההכשר הכשרות".split())


# One spelling for words that people write in many ways, for look-ups by name only. A seal is never read this way.
_SAME = {w: to for to, ws in {
    "kashrus": "kashrut kashruth kashrus kashruss", "beis din": "bd", "beis": "beth bet beit bais beis", "beis din tzedek": "badatz badats bedatz",
    "tzedek": "zedek tzedek tsedek", "rabbi": "rav rabbi rabbiner rebbe r", "eidah": "eda edah eidah aidah",
    "chareidis": "chareidis charedis charedit chareidit charedith haredit haredis", "rabbanut": "rabbanut rabanut rabbinate rabanoot",
    "jerusalem": "jerusalem yerushalayim yerushalaim", "vaad": "vaad vaadh waad"}.items() for w in ws.split()}


@functools.lru_cache(None)
def _plain_name(text):
    """The words of a name in one spelling, whatever their order: "Beth Din of Manchester" is Manchester Beis Din."""
    out = []
    for w in norm(re.sub(r"\([^)]*\)", " ", text)).split():
        w = w[2:] if w.startswith("ha") and w[2:] in _SAME else w
        out += _SAME.get(w, w).split()
    return frozenset(w for w in out if w not in SMALL)


@functools.lru_cache(None)
def _all_names(cat):
    return [(k, [_plain_name(n) for n in (x["name"], *x["names"])], {norm(n).replace(" ", "") for n in (x["name"], *x["names"])},
             _plain_name(x.get("place") or "")) for k, x in cat.agencies.items()]


def alike(cat, q):
    """(agencies with this very name in another spelling or order, those whose longer name holds all these words)."""
    want, close = _plain_name(q), q.replace(" ", "")
    same, more = [], []
    for k, names, joined, where in _all_names(cat):
        if want and want in names or len(close) >= 4 and close in joined:
            same.append(k)
        elif len(want) >= 2:
            fits = [len(n) for n in names if want < n] or [len(n) + 9 for n in names if want < n | where and len(want - where) and want - where < n]
            more += [(min(fits), k)] if fits else []
    return same, [k for _, k in sorted(more)]


def asked(cat, words):
    """The agencies a question may mean, best first: a whole name in it, an exact name, then what is left without the question words,
    then all the words."""
    names = {k: [norm(n) for n in (x["name"], *x["names"])] for k, x in cat.agencies.items()}
    loose = {k: [norm(n) for n in x.get("loose", {})] for k, x in cat.agencies.items()}

    def look(q):
        letters = q.replace(" ", "").upper()
        exact = sorted((k for k in names if q and q in names[k]), key=lambda k: names[k][0] != q)
        part = [k for k in names if len(q) >= 3 and any((" " + q) in (" " + n) for n in names[k] + loose[k])]
        named = [k for k, (_, doubt) in cat.named(q).items() if k in exact or not (doubt and set(cat.telling(q)) - cat.words_of[k])]
        return exact, [*exact, *named, *(cat.carriers(letters) if q and len(letters) <= 6 else []), *part]

    def ends(q):
        left = q.split()
        while left and left[0] in SMALL:
            left.pop(0)
        while left and left[-1] in SMALL:
            left.pop()
        return " ".join(left)

    without = lambda q, drop: " ".join(w for w in q.split() if w not in drop)
    q = norm(words)
    shape = re.sub(r"\b(?:circled? ([ku])|([ku]) (?:in )?(?:an? |the )?circled?)\b", lambda m: "circled " + (m[1] or m[2]), q)
    shape = re.sub(r"\bk (?:in )?(?:an? |the )?triangle\b", "triangle k", shape)
    name = without(shape, ASKING)
    one_less = re.sub(r" (\S+)$", lambda m: "" if m[1] in KOSHER else m[0], ends(name))
    out = []
    # Shorter and shorter, up to an exact name: "is Earth Kosher reliable" asks for Earth Kosher, not for Earth.
    for left in dict.fromkeys((q, shape, name, ends(name), one_less, ends(without(name, KOSHER)))):
        exact, found = look(left)
        out = found + out
        if exact:
            break
    same, more = alike(cat, ends(name))
    if not exact:
        out = same + out + ([] if same else more)
    else:
        out += same
    # "is Kosher Certified South Africa reliable" asks for that agency first, not for another one in South Africa.
    whole = lambda k: max((len(n) for n in names[k] if " " in n and " %s " % n in " %s " % q), default=0)
    return sorted(dict.fromkeys(out), key=lambda k: -whole(k))


def agency(cat, a):
    ids = asked(cat, a.words)
    if not ids:
        ids = cat.resembling(a.words)
    out = []
    for k in ids[:8]:
        x = cat.agencies[k]
        by = cat.recommended_by(k) if cat.agencies[k]["status"] == "recommended" else {}
        out.append({"headline": answers.words_for(cat, k, cat.agencies[k]["status"], True)["head"], **by, **cat.lists_of(k),
                    **({"also_listed_as": x["also"]} if "also" in x else {}), **answers.connected(cat, k), "card": x["card"],
                    "pictures": x["pictures"], **{f: x[f] for f in ("place", "link") if x.get(f)},
                    **({"say": "%s %s" % (x["israel"]["what"], answers.ON_NO_LIST), "about": answers.read_about(cat, k)} if "israel" in x else {})})
    res = {"found": len(ids), "agencies": [pictures_in(cat, {"more": x})["more"] for x in out]}
    if len(ids) > 1:
        res["note"] = "Several agencies fit. The same letters can belong to different agencies, so look at the seal itself."
    if not ids:
        res["note"] = NOT_LISTED
    return res


def lists(cat, a):
    every = list(cat.lists())
    about_it = lambda x: {"list": x["short"], "called": x["name"], "agencies": len(x["who"]), "about": x["what"],
                          **{k: x[k] for k in ("date", "link") if x.get(k)}}
    want = set(norm(a.words).split())
    hits = [x for x in every if want and want <= set(norm(" ".join((x["id"], x["short"], x["name"], x["what"]))).split())]
    close = [x for x in hits if want <= set(norm(x["id"] + " " + x["short"]).split())]
    hits = close or hits
    if len(hits) != 1:
        return {"lists": [about_it(x) for x in hits or every], "note": "The lists are not equal, and most are partial. "
                "Not being on a list does not mean that a symbol is not reliable."}
    x = hits[0]

    def line(key):
        b = cat.agencies[key]
        scope = x["who"].get(key)
        on = "; ".join(n for n in cat.lists_of(key)["on_lists"] if not n.startswith(x["short"]))
        if scope is None:
            to = b.get("connected")
            return "%s is not on this list. %s" % (b["name"], "It is on: %s." % on if on else "It is not on any of the lists.") + (
                " It is %sconnected with %s, which is%s on this list." % ("probably " if "probably" in to else "", to["name"], "" if to["id"] in x["who"] else " not") if to else "")
        also = b.get("also")
        return b["name"] + (" (%s)" % scope if scope else "") + (". Its other names here: %s" % ", ".join(also) if also else "") + (". Also on: " + on if on else "")

    by_name = lambda keys: sorted(keys, key=lambda k: cat.agencies[k]["name"].lower())
    found, others = by_name(x["who"]), []
    if a.find:
        wanted = asked(cat, a.find)
        here = [k for k in wanted if k in x["who"]]
        found, others = here, [k for k in wanted if k not in here]
    out = dict(about_it(x), **({"find": a.find} if a.find else {}))
    if len(found) > 250:
        return dict(out, note="Too many to show at once. Add --find with a name or letters.")
    out["who"] = [line(k) for k in found]
    if others:
        out["not_on_this_list"] = [line(k) for k in others[:12]]
    if a.find and not wanted:
        out["note"] = "No agency with this name or these letters is in any of the lists."
    if a.out:
        shown = [(cat.agencies[k]["pictures"][0], cat.agencies[k]["name"]) for k in found if cat.agencies[k]["pictures"]]
        pages = [shown[i:i + 24] for i in range(0, len(shown), 24)]
        out["sheets"] = [crop.sheet(cat, [c for c, _ in page], a.out, "list-%d.png" % n, False, [t for _, t in page])
                         for n, page in enumerate(pages, 1)]
        if len(shown) < len(found):
            out["without_picture"] = len(found) - len(shown)
    return out


_rows, _known = {}, {}


def drink(cat, a, files=LIQUOR):
    if files not in _rows:
        _rows[files] = drinks.with_names(e for f in files for e in drinks.expand(cat.load(f)))
    entries = _rows[files]
    brand, version = a.brand or "", a.version or ""
    symbol, whole = getattr(a, "symbol", "") or "", "" if version else brand or a.words      # a name in one piece
    if whole:
        brand, version = drinks.split_name(entries, whole)
        if brand and not version:                               # "Heineken 0.0" is a brand of its own, and not a Heineken
            entries = drinks.of_brand(entries, brand) + drinks.same_name(entries, whole)
        elif not brand and files is LIQUOR:                     # it starts with no brand on the lists
            entries = drinks.same_name(entries, whole)
    q = {"brand": brand or whole, "version": version, "type": getattr(a, "type", "") or "",
         "symbolSeen": symbol, "passover": getattr(a, "passover", False), "today": a.today, "genericSign": getattr(a, "sign", False)}
    if symbol:
        if symbol not in _known:
            name = norm(drinks.bare_symbol(symbol))
            whose = [x for x in cat.agencies.values() if name in map(norm, (x["name"], *x["names"]))] if name not in ("k", "plain k") else []
            _known[symbol] = drinks.known_symbol(q) or bool(whose) and all(x["status"] == "recommended" for x in whose)
        q["symbolKnown"] = _known[symbol]
    m, others = drinks.look_up(entries, q)
    if whole and version and not m.get("matches") and not others:
        if files is not LIQUOR:                                 # the "brand" was part of a flavor's name
            q.update(brand=whole, version="")
            m, others = drinks.look_up(entries, q)
        elif set(drinks.sig(version)) <= drinks.TYPE_TOKENS - drinks.OTHER_DRINK:       # "Heineken 0.0 beer"
            entries, version = drinks.of_brand(entries, brand), ""
            q.update(version="")
            m, others = drinks.look_up(entries, q)
    if whole and brand and not version and not m.get("matches") and not others and entries:     # the brand is listed, only not by itself
        m = drinks.which(entries, q)
    found = m.get("matches", []) + others
    sources = list(dict.fromkeys(drinks.source_line(v["entry"], a.today) for v in found))
    rows = [{"brand": v["entry"].get("brand"), "version": v["entry"].get("version"), "headline": v["headline"], "say": v["detail"],
             "listed_by": v["listedBy"], **({"certified_by": v["certifiedBy"]} if v["certifiedBy"] else {}),
             **({"dairy": True} if v["dairy"] else {}), **({"note": v["note"]} if v["note"] else {})} for v in found]
    kinds, name = {v["kind"] for v in m.get("matches", [])}, lambda e: " ".join(dict.fromkeys(filter(None, (e.get("brand"), e.get("version")))))
    say = m["detail"] + "".join(' The %s list has "%s": %s' % (v["listedBy"], name(v["entry"]), v["detail"])
                                for v in others if v["kind"] not in kinds)
    out = {"headline": m["headline"], "say": say, "rows": rows, "sources": sources}
    need = drinks.requirement(dict(q, text=a.words)) if files is LIQUOR else None
    if need:
        out["this_kind_of_drink"] = {k: need[k] for k in ("headline", "detail")}
    return out


def plain(cat, a):
    data = cat.load("plain-foods")
    hits = [h for h in foods.plain(data["items"], a.words) if foods.is_about(h, a.words)]
    named = [i for i in data["items"] if re.fullmatch(i["pattern"], foods.norm(a.words))]      # "raw cashews" are raw nuts
    hits = named + [h for h in hits if h not in named]
    if foods.is_fresh(cat.load("produce")["items"], a.words):       # by its own name: an orange is no orange pekoe
        fresh = [i for i in data["items"] if i["category"].startswith("Fresh")]
        hits = fresh[:1] + [h for h in hits if h not in fresh[:1] and h["category"] != "Drinks" and foods.covers_all(h, a.words)]
    else:
        hits.sort(key=lambda h: (h not in named, not foods.same_food(h, a.words)))
        if hits and not named and not any(foods.covers_all(h, a.words) for h in hits):
            return {"items": [{k: h[k] for k in ("name", "category", "conditions", "sources") if h.get(k)} for h in hits[:6]], "sources": data["sources"],
                    "note": "This food is not on the list by its own name, so look for a reliable symbol on the package. The items here only share a word with it."}
    return {"items": [{k: h[k] for k in ("name", "category", "conditions", "sources") if h.get(k)} for h in hits[:6]],
            "sources": data["sources"], **({} if hits else {"note": "Not on the list of foods that usually need no symbol, so look "
                                           "for a reliable symbol on the package."})}


def produce(cat, a):
    data = cat.load("produce")
    hits = foods.produce(data["items"], a.words)
    return {"items": [foods.produce_card(data, h) for h in hits[:4]], "israel": data["israelNote"],
            **({} if hits else {"note": NOT_LISTED})}


def enumber(cat, a):
    data = cat.load("e-numbers")
    hits, missing = foods.e_numbers(data["items"], a.words), foods.e_missing(data["items"], a.words)
    hits = [dict(h, statuses=[dict(s, status=E_STATUS[s["status"]]) for s in h["statuses"]]) for h in (hits if len(foods.codes(a.words)) > 1 else hits[:12])]
    return {"items": hits, "not_in_the_guide": missing, "sources": data["sources"],
            **({} if hits else {"note": NOT_LISTED})}


def pas_yisroel(cat, a):
    return {"say": foods.pas_yisroel(cat.load("pas-yisroel"), a.words, a.maker or "")
            or "This company is not on the Kof-K Pas Yisroel list."}


def product(cat, a):
    rows = foods.lookup(cat.load("product-answers"), a.words, ("product", "agency", "category", "note"))
    return {"answers": rows, "note": "Past answers about exact products. They never replace the symbol on the package: check the "
            "exact brand and version." if rows else NOT_LISTED}


def mark(cat, a):
    rows = foods.lookup(cat.load("other-marks"), a.words, ("symbol", "description", "meaning", "organization"))
    return {"marks": rows, "note": "None of these is a kosher symbol." if rows else NOT_LISTED}


def picture(cat, a):
    return {"pictures": [{"code": c, "file": str(cat.picture(c))} for c in a.codes if c in cat.by_picture]}


def about(cat, a):
    lists = []
    for f in LIQUOR + SLURPEE:
        d = cat.load(f)
        until = d.get("accurateUntil")
        lists.append({"list": "%s %s" % (d["sourceOrg"], "Slurpee list" if f in SLURPEE else "liquor list"), "rows": d["count"],
                      "copied": d["extractedAt"][:10], "link": d["sourceUrl"],
                      **({"accurate_until": until, "run_out": dates.expired(until, a.today)} if until else {}),
                      **({"updated": d["listUpdated"]} if d.get("listUpdated") else {}),
                      **({"note": d["dateNote"]} if d.get("dateNote") else {})})
    count = {}
    for x in cat.agencies.values():
        count[x["status"]] = count.get(x["status"], 0) + 1
    return {"agencies": {"by_status": count, "cRc_list_checked": cat.info["crcChecked"], "link": cat.info["crcUrl"]},
            "drink_lists": lists, "good_to_know": cat.caveats}


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--today", default=None, help="another date, YYYY-MM-DD")
    sub = p.add_subparsers(dest="cmd", required=True, metavar="COMMAND")

    def add(name, fn, words=True):
        s = sub.add_parser(name)
        s.set_defaults(run=fn)
        if words:
            s.add_argument("words", nargs="*" if name in ("drink", "slurpee", "list") else "+")
        return s

    s = add("seal", seal, False)
    s.add_argument("file")
    s.add_argument("--out", help="a folder for one sheet with all pictures of a step")
    s = add("crop", None, False)
    s.add_argument("photo")
    s.add_argument("--out", required=True)
    s.add_argument("--box", action="append", default=[])
    s.add_argument("--tiles", type=int, default=0, choices=range(0, 6))
    add("picture", picture, False).add_argument("codes", nargs="+")
    add("agency", agency)
    s = add("list", lists)
    s.add_argument("--find", default="")
    s.add_argument("--out", help="a folder for sheets with the seals on the list")
    s = add("drink", drink)
    for flag in ("--brand", "--version", "--type", "--symbol"):
        s.add_argument(flag)
    s.add_argument("--passover", action="store_true")
    s = add("slurpee", lambda c, a: drink(c, a, SLURPEE))
    s.add_argument("--brand")
    s.add_argument("--version")
    s.add_argument("--sign", action="store_true")
    for name, fn in (("plain", plain), ("produce", produce), ("enumber", enumber), ("product", product), ("mark", mark)):
        add(name, fn)
    add("pas-yisroel", pas_yisroel).add_argument("--maker")
    add("about", about, False)
    a = p.parse_args()
    a.today = a.today or dates.today()
    if isinstance(getattr(a, "words", None), list):
        a.words = " ".join(a.words)
    if a.cmd == "crop":
        try:
            boxes = [[float(v) for v in b.split(",")] for b in a.box]
            if any(len(b) != 4 for b in boxes):
                raise ValueError("a box needs four numbers")
            out = crop.run(a.photo, a.out, boxes, a.tiles)
        except (OSError, ValueError) as e:
            out = {"error": str(e)}
    else:
        out = a.run(Catalog(), a)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return 1 if "error" in out else 0


if __name__ == "__main__":
    sys.exit(main())
