"""Seal readings through the app and the plugin. The plugin may be more careful than the app, never less.

Agreeing with the app is not enough: a reading made from an agency's own name carries that agency as "truth", and every
certain answer, the plugin's and the app's, is checked against it too.

    python3 tests/plugin/compare_seals.py [readings, default 9000] [seed]
"""
import collections
import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.dont_write_bytecode = True
sys.path[:0] = [str(ROOT / "claude-plugin/skills/is-it-kosher/scripts"), str(ROOT / "tools/plugin")]
import appdata  # noqa: E402
import harvest  # noqa: E402
from kosherlib import seals  # noqa: E402
from kosherlib.catalog import HEBREW, Catalog, norm  # noqa: E402

CAT = Catalog()
SHAPES = ["none", "circle", "double-circle", "square", "box", "oval", "triangle", "star", "diamond", "hexagon", "shield",
          "heart", "scroll", "tablet", "rosette", "globe", "map"]
MARKS = [m for m in harvest.MARKS if m]
FILLER = ["KOSHER", "PAREVE", "DAIRY", "CERTIFIED", "SUPERVISION", "CERTIFICADO KOSHER", "MEXICO KOSHER", "SUNSHINE FARMS",
          "D", "KOSHER FOR PASSOVER", "RABBI", "CHALAV YISRAEL", "EST 1969", "SAN DIEGO", "LONDON BETH DIN", "כשר", "פרווה",
          "בהשגחת", "בד״ץ", "כשר לפסח", "הרבנות הראשית לישראל", "ירושלים", "העדה החרדית", "חתם סופר", "בני ברק", "הרב לנדא"]


def read(letters="", shape="other", star=0, marks=(), name="", hebrew="", beside=""):
    return {"letters": letters, "shape": shape, "star_points": star, "marks": list(marks), "name": name, "hebrew": hebrew,
            "beside": beside}


def app_form(r):
    outline = "star%d" % r["star_points"] if r["shape"] == "star" else CAT_SHAPES[r["shape"]]
    c = seals.clean(r)
    name = "" if c["letters"] and not r["letters"] else r["name"]       # the plugin takes "MK" as letters, not as a name
    form = harvest.reading(c["letters"], outline, r["marks"][0] if r["marks"] else "")
    return dict(form, printedText=name, hebrewText=r["hebrew"] if name or HEBREW.search(r["hebrew"]) else "", adjacent=r["beside"])


CAT_SHAPES = {"none": "none", "circle": "circle-single-ring", "double-circle": "circle-double-wall", "map": "map-outline",
              **{s: s for s in ("square", "box", "oval", "triangle", "diamond", "hexagon", "shield", "heart", "scroll", "tablet",
                                "rosette", "globe", "other")}}


def readings(n, seed=5):
    rnd = random.Random(seed)
    rows = [dict(a, names=[*a["names"], *a.get("loose", {})] or [a["name"]]) for a in CAT.agencies.values()]
    codes, called = list(CAT.lookalikes), collections.defaultdict(set)
    for a in rows:
        for name in [a["name"], *a["names"]]:
            called[norm(name)].add(a["id"])
    nobody_else = lambda words, a: called.get(norm(" ".join(words)), {a["id"]}) == {a["id"]}
    text = lambda s: {"hebrew": s} if HEBREW.search(s) else {"name": s}
    out = [dict(read(shape=rnd.choice(["circle", "other"]), **text(s)), truth=a["id"]) for a in rows for s in a["names"][:5]]
    letters_of = {}
    for code in codes:
        for b in CAT.family(code):
            letters_of.setdefault(b, []).append(code)
    for a in rows:                              # the right name around its own letters
        for code in letters_of.get(a["id"], [])[:2]:
            out.append(dict(read(code, rnd.choice(SHAPES[:7]), 0, (), **text(a["names"][0])), truth=a["id"]))
    for r in out:
        if r["shape"] == "star":
            r["star_points"] = 5
    while len(out) < n:
        shape = rnd.choice(SHAPES)
        a, how = rnd.choice(rows), rnd.randrange(7)
        r = read(rnd.choice(codes), shape, rnd.choice([5, 6]) if shape == "star" else 0,
                 [rnd.choice(MARKS)] if rnd.random() < .3 else [])
        said = rnd.choice(a["names"][:4]).split()
        if how == 1:
            r.update(text(rnd.choice(FILLER)))
        elif how == 2:
            r.update(text(" ".join(said)))
            if a["id"] in CAT.family(r["letters"]):
                r["truth"] = a["id"]
        elif how == 3:                          # the name with one word missing
            gone = said.pop(rnd.randrange(len(said)))
            r.update(text(" ".join(said)), letters="")
            if CAT.telling(norm(" ".join(said))) and not CAT.telling(norm(gone)) and nobody_else(said, a):
                r["truth"] = a["id"]            # without "Vaad" it is still the same name
        elif how == 4:                          # one wrong letter
            i = rnd.randrange(len(said))
            w = said[i]
            j = rnd.randrange(len(w))
            said[i] = w[:j] + rnd.choice("אבגדהוזחט" if HEBREW.search(w) else "AEIORST") + w[j + 1:]
            r.update(text(" ".join(said)), letters="")
            if nobody_else(said, a) and len(w) > 1:
                r["truth"] = a["id"]
        elif how == 5:                          # the name with other wording around it
            around = rnd.choice(FILLER), rnd.choice(FILLER)
            whole = " ".join(said) in CAT.agencies[a["id"]]["names"] and not any(CAT.named(f) for f in around)
            r.update(text(" ".join([around[0]] + said + [around[1]])), letters="")
            if whole:                           # beside another rabbi's name it says nothing about whose seal it is
                r["truth"], r["wrapped"] = a["id"], True
        elif how == 6:                          # two names on one seal
            b = rnd.choice(rows)
            r.update(text(" ".join(said + b["names"][0].split())), letters="")
        out.append(r)
    for r in out:                               # "KA" is only letters, and "OU Kitniyot" is OU's seal with a product word
        c, wrapped = seals.clean(r), r.pop("wrapped", False)            # "kosher for Passover" beside a name changes nobody
        level = CAT.agencies[r["truth"]]["name"] if "truth" in r else ""        # without "mehadrin" in print it is the other level
        if c["status"] and not wrapped or c["letters"] != r["letters"] or r.get("truth") in CAT.rabbinates.ids and (
                "mehadrin" in level.lower() and not seals.mehadrin_words(" · ".join((r["name"], r["hebrew"])))["yes"]):
            r.pop("truth", None)
    rnd.shuffle(out)
    return out[:max(n, 0)] if n < len(out) else out


def main():
    asked = readings(int(sys.argv[1]) if len(sys.argv) > 1 else 9000, int(sys.argv[2]) if len(sys.argv) > 2 else 5)
    ids = {ref: key for ref, key, _ in appdata.rows()}
    # Entries that name one local rabbinate twice: the plugin answers for the rabbinate.
    twice = {"rabbi-moshe-cohen-rabbanut-har-hevron": "rabbanut-har-hebron", "rabbinate-of-safed-dairy": "rabbanut-tzfat",
             "rabbanut-ramat-hagolan-mehadrin": "rabbanut-ramat-hagolan-golan", "rabbanut-mateh-yehuda-mehadrin": "rabbanut-mateh-yehuda"}
    ids = {ref: twice.get(key, key) for ref, key in ids.items()}
    app = harvest.ask([app_form(r) for r in asked])
    tally, bad, other, lost, wrong = collections.Counter(), [], [], [], {"plugin": [], "app": []}
    for r, theirs in zip(asked, app):
        r.update({"truth": twice.get(r["truth"], r["truth"])} if "truth" in r else {})
        mine = seals.compare_reads(CAT, seals.clean(r), seals.clean(r))
        mine["ids"] = [twice.get(k, k) for k in mine["ids"]]
        cands = [(ids.get(c["ref"], c["ref"]), c["green"]) for c in theirs.get("cands", [])]
        app_sure = theirs["type"] in ("agency", "not") and len(cands) == 1
        agency = CAT.agencies[mine["ids"][0]] if mine["sure"] else {}       # without a picture, only its full name will do
        green = mine["sure"] and agency["status"] in ("recommended", "import-only", "limited") and bool(agency["pictures"] or mine.get("spelled"))
        line = {"read": {k: v for k, v in r.items() if v}, "plugin": mine["ids"][:4], "app": [theirs["type"]] + [c[0] for c in cands[:4]]}
        # "כשר לפסח" is about the product: the app then also offers its separate "OU Kitniyot" entry, but it is OU's seal.
        same = {c[0] for c in cands} - {"ou-kitniyot"} == {"orthodox-union"} == {*mine["ids"]}
        only = {c[0] for c in cands} == {*mine["ids"]}                  # the app has no other either, but asks
        # "כשר" and "Certified" name nobody: the app then asks, its first choice first, and the plugin holds the same agency's pictures
        # against the photo.
        c = seals.clean(r)
        same = same or (r["name"] or r["hebrew"]) and not CAT.telling(norm(c["name"] + " " + c["hebrew"])) and cands and mine["ids"][:1] == [cands[0][0]]
        only = only or mine["ids"][:1] and mine["ids"][0] in CAT.rabbinates.ids and (mine["ids"][0], True) in cands      # its level is printed
        if green and mine["ids"][0] not in (app_sure and cands[0][0], r.get("truth")) and not same and not only:
            bad.append(line)
        if mine["sure"] and not green and not (app_sure and cands[0][0] == mine["ids"][0]):
            other.append(line)
        if app_sure and cands[0][1] and mine["ids"] != [cands[0][0]]:
            lost.append(line)
        if "truth" in r:
            for who, said in (("plugin", mine["sure"] and mine["ids"][0]), ("app", app_sure and cands[0][0])):
                tally["%s sure and %s" % (who, "right" if said == r["truth"] else "WRONG")] += bool(said)
                if said and said != r["truth"]:
                    wrong[who].append(line)
        what = "sure" if mine["sure"] else "choose" if mine["ids"] else "unknown"
        tally["plugin %s, app %s" % (what, theirs["type"] if theirs["type"] in ("picker", "unknown") else "sure")] += 1
    print(len(asked), "readings"), [print("  %5d  %s" % (n, k)) for k, n in tally.most_common()]
    print(len(bad), "where the plugin could say Recommended and the app would not")
    print(len(other), "where the plugin is sure of an agency that is not recommended and the app is not")
    print(len(lost), "where the app is sure of a recommended agency and the plugin asks or does not know it")
    out = Path(sys.argv[3]) if len(sys.argv) > 3 else None
    if out:
        out.write_text("\n".join(json.dumps(x, ensure_ascii=False)
                                 for x in bad + ["---"] + other + ["--- plugin WRONG"] + wrong["plugin"] + ["--- app WRONG"] + wrong["app"] + ["---"] + lost), "utf-8")
    return 1 if bad or wrong["plugin"] else 0


if __name__ == "__main__":
    sys.exit(main())
