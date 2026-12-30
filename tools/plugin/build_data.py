"""Builds the plugin's data and pictures from the web app.

    python3 tools/plugin/build_data.py [--without kosharot] [--without community]

Reads site/, lookalikes.json (from harvest.py) and extra-pictures/. Writes data/ and seals/ in the
skill folder. Never edit those by hand. What people read about an agency is the app's own card
text, word for word; the stored notes behind the cards are left out.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parents[2] / "claude-plugin/skills/is-it-kosher/scripts")]
import appdata
from extra_pictures import shrink
from kosherlib.catalog import PLAIN, norm

HERE = Path(__file__).resolve().parent
SKILL = appdata.ROOT / "claude-plugin/skills/is-it-kosher"
STATUSES = {"recommended": "recommended", "not-recommended": "not-recommended", "conflicting": "conflicting",
            "one-product": "one-product", "limited": "limited", "unknown": "no-ruling"}
DRINK_FILES = ["alcohol", "alcohol-stark", "slurpee", "slurpee-stark", "slurpee-cor"]


def basis(ref, row):
    """Why the app can say Recommended for this agency (ports of its own rules in site/app.js)."""
    ruling, label = row.get("groupVerdict"), str(row.get("goodLabel") or "").lower()
    if ref[0] == "a":
        return ["crc"]
    if ruling in ("not-recommended", "conflicting"):
        return []
    out = []
    if ruling == "unknown" and (row.get("sourceApprovals") or row.get("chiefRabbinateImport") is True
                                or row.get("chiefRabbinateImport2026") is True):
        out.append("source")
    if ruling == "recommended" and "(general)" in label:
        out.append("ruling")
    if ruling == "recommended" and "(wine)" in label:
        out.append("wine-rule")
    if row.get("kosharotRecommended") is True:
        scope = row.get("kosharotScope")
        if scope in ("beef-pesach", "beef-pesach-import"):
            out.append("meat-rule")
        elif scope in ("blanket", "mehadrin"):
            out.append("kosharot-" + scope)
    return out


# "WARNING/UNAUTHORIZED USE: Rabbi ..." is a remark in front of a name. What is left without a name is no name.
REMARK = re.compile(r"^(?:[A-Z][A-Z/ ]{3,}|(?i:warning|defunct|current status unverified)[^:]*):\s*")
NO_NAME = re.compile(r"(?:UNVERIFIED[A-Z/ ]*|INDEPENDENT|PRIVATE|LOCAL|WARNING|company|defunct rival authority"
                     # Many have such a name: "the kashrut department", "the mehadrin committee", a rabbi who heads two of them.
                     "|מחלקת הכשרות|ועדת מהדרין|Vaad Mehadrin Council|הרב מרדכי גרוס|Vaad HaRabonim|Va'ad Ha'Kashrut|Congregation Beth Israel"
                     "|Local rabbinate / religion division|ועד הכשרות של ה)", re.I)

# A place or an ordinary word. Alone it is no more than a hint, and the picture has to settle it.
HINTS = set("""rabbanut emet menora masorti elad megillot consistoire cochin boquete hillside kostanay palolem langerhuize industrial
    charedim 'charedim' mehudar aleph belz gateshead manchester monsey kehillos kehilos mercaz debracin haker schalom fresko regal
    hidurim eckstein kaufman borenstein מהודרת מקסיקו אריזונה קופנהגן קהילות נייטרא הידורים אדג'וור אדושווער אדזשווער עדושווער
    עדזשווער עדזשוער""".split()) | {
    "rabbi jason", "rabi jason", "central california", "jersey shore", "bergen county", "five towns", "פתח תקווה", "no agency"}


def names(row):
    """Every wording the seal may carry, as the app's own index lists them (sealIndex in site/app.js)."""
    out = [row.get("name") or row.get("symbol")]
    if row.get("symbol"):
        out.append(re.sub(r"\s*\(.*\)$", "", row["symbol"]))
    if row.get("agency"):
        out.append(re.split(r"\s+[—–-]\s+|,\s+(?=[A-Z])|\s+\(", row["agency"])[0])
    out += (row.get("aliases") or []) + (row.get("keywords") or []) + (row.get("sealKeys") or [])
    out = [REMARK.sub("", str(n)) for n in out if n and not re.match(r"HISTORICAL|MERGED|THIN\b", str(n))]
    out += [part.strip() for n in out for part in n.split("/") if "/" in n]
    # Some rows are named by a remark about the seal, not by words printed on it.
    remark = re.compile(r"\blogo\b|^(HISTORICAL|MERGED)\b|not verified|not identified|\bseen on\b|\bcrop\b", re.I)
    return [n for n in dict.fromkeys(out) if n and not remark.search(n) and not NO_NAME.fullmatch(n)]


def seal_pictures(key, row):
    """[(code, file, how many come before it)] for the seals of one entry. The code stays the same when the entry is joined to another."""
    pics = [str(appdata.SITE / p) for p in appdata.pictures(row)]
    main = HERE / "extra-pictures" / (key + ".webp")        # the picture the app shows first, by a link
    more = HERE / "extra-pictures" / (key + ".2.webp")      # another seal of the same agency
    pics = ([str(main)] * main.is_file() + pics)[:4 - more.is_file()] + [str(more)] * more.is_file()
    return [(hashlib.sha1(("%s %d" % (key, i)).encode()).hexdigest()[:6], src, i) for i, src in enumerate(pics[:4])]


# The skill stands alone, so its texts do not speak of an app.
ALONE = [("in this app", "here"), ("paraphrased in app;", "paraphrased;")]


DEAD_LINKS = {"Kansas City Vaad"}      # the page is gone (checked 2026-12-28), so the link is not offered to people


# cRc and STAR-K, whose lists of foods without a symbol these are, ask that nothing is added and that the food is not from Israel.
PLAIN_FOODS = ("when they are made in the US or Canada with nothing added", "when nothing is added and they are not from Israel")


def names_it(list_id, ref, row):
    """Whether the list itself has this entry, before it was joined to another one."""
    flag = {"kosharot": "kosharotRecommended", "chief2026": "chiefRabbinateImport2026", "chief2017": "chiefRabbinateImport", "ako": "akoMember"}
    return ref[0] == "a" if list_id == "crc" else row.get(flag[list_id]) is True if list_id in flag else any(
        a["source"] == list_id for a in row.get("sourceApprovals") or [])


def the_lists(app, rows, again):
    """Every list the app draws on: its own words about it, and who is on it. The rest follow from each agency's status."""
    words, seen = app["lists"]["words"], {x["organization"].split(" ")[0]: x for x in appdata.load("recommended-lists.json")}
    links = {"crc": appdata.load("agencies.json")["meta"]["sourceUrl"], "kosharot": "https://www.kosharot.co.il/",
             "chief2026": seen["Chief"]["url"], "chief2017": "https://www.chamber.org.il/media/157504/list.pdf"}
    words["ako"] = {"name": seen["AKO"]["organization"], "what": seen["AKO"]["scope/notes"], "date": "checked " + seen["AKO"]["linkChecked"],
                    "link": seen["AKO"]["url"]}
    short = {"crc": "cRc", "kosharot": "Kosharot", "group": "Rulings on record", "ako": "AKO members",
             "chief2026": "Chief Rabbinate of Israel import list, Aug 2026", "chief2017": "Chief Rabbinate of Israel import list, 2017"}
    ids = {ref: key for ref, key, _ in rows}
    order = ["crc", "group", "kosharot", "COR", "Seattle Vaad", "KA Australia", "Kansas City Vaad", "Dallas Kosher", "chief2026", "chief2017", "ako"]
    who = {k: {ids[ref]: on[k] for ref, on in app["lists"]["on"].items() if k in on} for k in order}
    out = [dict(words[k], id=k, short=short.get(k, k), **({"link": links[k]} if k in links else {}), who=who[k]) for k in order if who[k]]
    # Kosharot keeps its lists on separate pages, so each agency has the page it is on.
    pages = {}
    for _, key, row in sorted(rows, key=lambda r: r[1] in again):
        if row.get("kosharotSourceUrl"):
            pages.setdefault(again.get(key, key), row["kosharotSourceUrl"])
    # A list names an agency its own way. Where that is not the name we show, or the list has it twice, it says so.
    called = {key: row.get("name") or row["symbol"] for _, key, row in rows}
    for x in out:
        on_it = [key for ref, key, row in rows if names_it(x["id"], ref, row)]
        for first in {again[key] for key in on_it if key in again}:
            as_named = " and ".join(called[key] for key in sorted(on_it, key=lambda k: k != first) if again.get(key, key) == first)
            x["who"][first] = "; ".join(filter(None, (x["who"][first], "as " + as_named)))
        if x["id"] == "chief2026":
            for key, (_, limit) in json.loads((HERE / "import-limits.json").read_text("utf-8"))["limits"].items():
                x["who"][key] = "; ".join(filter(None, (x["who"][key], limit)))
        if x["id"] == "kosharot":
            x["links"] = {key: pages[key] for key in x["who"] if key in pages}
        if x["id"] in DEAD_LINKS:
            x["link_gone"] = True
    for k, statuses in (("not-recommended", ["not-recommended", "conflicting"]), ("unknown", ["no-ruling"])):
        out.append(dict(words[k], id=k, short=words[k]["name"], status=statuses))
    return out


def import_only(agencies, lists):
    """Agencies that no list recommends, and that the Chief Rabbinate of Israel recognizes for import: that is their answer, and not "Recommended"."""
    approving = [x["who"] for x in lists if "who" in x and x["id"] != "ako" and not x["id"].startswith("chief")]
    for a in agencies:
        if a["status"] == "recommended" and not any(a["id"] in who for who in approving):
            a["status"] = "import-only"
            del a["answer"]
            a["card"] = {k: t.replace("✓ Recommended — approved", "Approved").replace("Recommended because it is approved", "It is approved")
                         if isinstance(t, str) else t for k, t in a["card"].items()}


def unidentified(rows, by_id):
    """{id: [ids]} for each agency whose very same seal is also on record as a mark that nobody has identified."""
    words = lambda s: set(norm("%s %s" % (s.get("printed", ""), s.get("hebrew", ""))).split()) - PLAIN
    looks = {key: [s for s in row.get("printedSeals") or [] if len(s.get("letters", "")) > 1] for _, key, row in rows}
    out = {}

    def alike(mark, key):
        theirs = [s for s in looks[key] if s["letters"] == mark["letters"]]
        if not words(mark):                     # letters alone: only where the agency's own seal has no words either
            return any(s["shape"] == mark["shape"] for s in theirs) and not any(map(words, theirs))
        return any(words(s) == words(mark) for s in theirs) or bool(theirs) and any(
            len(n.split()) > 1 and set(norm(n).split()) <= words(mark) for n in names(by_id[key]))

    for _, mark, row in rows:
        if str(row.get("agency", "")).startswith("Agency identity not verified"):
            for key in looks:
                if key != mark and any(alike(s, key) for s in looks[mark]):
                    out.setdefault(key, []).append(mark)
    return out


def check(ids, **files):
    """The files from harvest.py must name agencies that exist, or the engine fails on them later."""
    for name, used in files.items():
        gone = sorted(set(used) - ids)
        if gone:
            raise SystemExit("%s names %s, which the data no longer has: run harvest.py first" % (name.replace("_", "-"), ", ".join(gone[:5])))


def picture(job):
    code, src = job
    data = Path(src).read_bytes()
    return code, data if src.endswith(".webp") and "extra-pictures" in src else shrink(data)


def app_export(without):
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp, "export.json")
        subprocess.run(["node", str(HERE / "app_oracle.mjs"), "export", str(out)], check=True,
                       env=dict(os.environ, ORACLE_WITHOUT=",".join(without)))
        return json.loads(out.read_text("utf-8"))


def private_text(bundle, shown):
    """Text that must not be published: anything that did not come from the app's own screens."""
    bad = []
    rules = {"phone number": r"(?<!\d)\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)|\+\d{2,3}[ -]\d[\d -]{6,}",
             "email address": r"[\w.+-]+@[\w-]+\.\w+", "street address": r"\b\d{1,5} [A-Z][a-z]+ (?:Street|St|Avenue|Ave|Road|Rd|Blvd)\b",
             "private chat": r"whats ?app|said in the group|our group", "raw note": r"\bGroup(?: \([A-Z][a-z]{2}|:)"}

    def walk(x, where):
        if isinstance(x, dict):
            for k, v in x.items():
                walk(v, where + "/" + str(k))
        elif isinstance(x, list):
            for i, v in enumerate(x):
                walk(v, "%s/%d" % (where, i))
        elif isinstance(x, str) and x not in shown and not x.startswith("http"):
            for what, rx in rules.items():
                m = re.search(rx, x, re.I if what == "private chat" else 0)
                if m:
                    bad.append("%s: %s in %r" % (where, what, x[max(0, m.start() - 30):m.end() + 30]))

    walk(bundle, "")
    return bad


def israeli(agencies):
    """What the Israeli certifiers without a ruling are, for those that are on no list; and how to know a local rabbinate by its words."""
    table = json.loads((HERE / "israel.json").read_text("utf-8"))
    card = next(a["card"] for a in agencies if a["status"] == "no-ruling" and a["id"].startswith("rabbanut-"))
    agencies += [{"id": b["id"], "name": b["new"], "status": "no-ruling", "basis": [], "names": [b["new"]], "pictures": [],
                  "card": {k: card[k] for k in ("badge", "alert", "note")}} for b in table["bodies"] + table["places"] if "new" in b]
    by_id, said = {a["id"]: a for a in agencies}, {b["id"]: b for b in table["bodies"]}
    for p in table["places"]:
        for key, level in ((p["id"], ""), (p.get("mehadrin"), "mehadrin level of the ")):
            if key and "on_a_list" not in p:
                said[key] = {"what": "This is the %s%s rabbinate of %s, an official rabbinate in Israel and not a private agency." % (
                    level, "local" if p["kind"] == "town" else "regional", p["name"]), "link": p.get("site") or p["listed"], "website": "site" in p}
    for key, x in table["names"].items():       # as lists and packages print it, where that is not one of the app's names
        by_id[key]["names"] += x["names"]
    for key, x in said.items():
        a = by_id[key]
        a["names"] = list(dict.fromkeys(a["names"] + x.get("names", [])))
        if a["status"] == "no-ruling":
            a["israel"], a["link"] = {"what": x["what"], **({"website": True} if x.get("website") else {})}, x["link"]
    keep = ("id", "hebrew", "english", "short", "rabbis", "mehadrin", "mehuderet")
    return [{k: p[k] for k in keep if k in p} for p in table["places"]]


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--without", action="append", default=[], choices=["kosharot", "community"])
    without = args.parse_args().without
    app = app_export(without)
    meta, lookalikes = appdata.load("agencies.json")["meta"], json.loads((HERE / "lookalikes.json").read_text("utf-8"))
    loose = json.loads((HERE / "loose-names.json").read_text("utf-8"))
    agencies, jobs, used, no_ruling = [], [], set(), {}
    rows, again = appdata.rows(), appdata.repeats()
    by_id = {key: row for _, key, row in rows}
    added = json.loads((HERE / "list-additions.json").read_text("utf-8"))
    printed, shown, otherwise = added["names"], added["shown"], added["printed_also"]
    seals = json.loads((HERE / "real-seals.json").read_text("utf-8"))
    tablets = lookalikes["K"]["tablet"]
    for p in (tablets, *tablets["marks"].values()):         # the app takes a K on two tablets for a plain K
        p["bodies"] = ["tablet-k" if b == "plain-k" else b for b in p["bodies"]]
    for cell in lookalikes["OK"].values():
        for p in (cell, *cell.get("marks", {}).values()):   # its seal says BK
            p["bodies"] = [b for b in p["bodies"] if b != "bk-kosher-balkan-kosher"]
    parts = [p for table in lookalikes.values() for cell in table.values() for p in (cell, *cell.get("marks", {}).values())]
    check(set(by_id) - set(again), lookalikes=[b for p in parts for b in p["bodies"]], real_seals=[s["id"] for s in seals],
          loose_names=[k for key, found in loose.items() for k in (key, *(b for ids in found.values() for b in ids))])
    nameless = {k: v for k, v in unidentified(rows, by_id).items() if again.get(k) not in v}
    for ref, key, row in rows:
        if key in again:                        # its names, seals and lists stand with the entry it repeats
            continue
        every = [key, *(k for k, first in again.items() if first == key)]
        row = app["rows"].get(ref, row)         # with what the app gave it from its other entries
        if "kosharot" in without:
            row = {k: v for k, v in row.items() if not k.startswith("kosharot")}
        if "community" in without and row.get("groupNote", "").startswith("Group"):
            row = dict(row, groupVerdict="unknown", goodLabel="")
        codes, seen, looks = [], set(), 0
        # Held against a photo: its own first three, and the first of each other entry. The rest come after them.
        pics = [(i >= (3 if k == key else 1), code, src) for k in every for code, src, i in seal_pictures(k, by_id[k])]
        for later, code, src in sorted(pics, key=lambda p: p[0]):
            if (same := hashlib.sha1(Path(src).read_bytes()).digest()) in seen:
                continue
            seen.add(same)
            if code in used:
                raise SystemExit("two pictures share the code " + code)
            used.add(code)
            codes.append(code)
            looks += not later
            jobs.append((code, src))
        called = list(dict.fromkeys([*(n for r in (row, *(by_id[k] for k in every)) for n in names(r)), *printed.get(key, [])]))
        a = {"id": key, "name": row.get("name") or row["symbol"], "status": STATUSES[app["statuses"][ref]],
             "basis": basis(ref, row), "names": [n for n in called if n not in loose.get(key, {})], "pictures": codes, "card": app["cards"][ref]}
        if a["status"] == "recommended" and "symbol" in a["card"]:      # said of one source; beside this headline it reads as the opposite
            a["card"]["symbol"] = re.sub(r"\s*Identification only: .*?Ask a rabbi before relying on it\.", "", a["card"]["symbol"])
        if looks > 3:
            a["looks"] = looks
        if key in nameless:
            a["same_seal"] = nameless[key]
        if every[1:]:
            a["also"] = [by_id[k].get("name") or by_id[k]["symbol"] for k in every[1:]]
        if row.get("connectedTo"):              # linked to another agency, but not the same one: no ruling goes along
            to = row["connectedTo"]
            other = [k for _, k, r in rows if k not in again and to.get("entry", to["name"]) in (r.get("name") or r["symbol"], r.get("agency"))]
            if len(other) != 1:
                raise SystemExit("agencies.json: connectedTo of %s names %d entries" % (key, len(other)))
            a["connected"] = {"id": other[0], "name": to["name"], "how": to["how"], "link": to["source"],
                              **({"probably": True} if to.get("probably") else {})}
        if key in loose:                        # names the app itself does not take as certain
            a["loose"] = dict(loose[key])
        hints = [n for n in a["names"] if n.lower() in HINTS]
        if hints:
            a["names"] = [n for n in a["names"] if n not in hints]
            a.setdefault("loose", {}).update({n: [] for n in hints})
        a["answer"] = {k: {x: t for x, t in v.items() if t and x != "close"} for k, v in app["answers"][ref].items()}
        by_pick = app["sentences"]["picker-selected-recommended"]
        if a["status"] == "recommended" and a["answer"]["picked"]["plain"] != by_pick:
            # The app forgets the approvals of other lists once the person picks the picture. Same reason, its own words.
            a["answer"]["picked"] = dict(a["answer"]["found"], plain=by_pick)
        if a["status"] == "no-ruling":          # the same words for every one of these; kept once
            same = json.loads(json.dumps(a.pop("answer")).replace(json.dumps(a["name"])[1:-1], "{name}"))
            if no_ruling.setdefault("answer", same) != same:
                raise SystemExit("the app words its answer differently for " + key)
        if key in shown:
            a["answer"] = json.loads(json.dumps(a["answer"]).replace(json.dumps(a["name"])[1:-1], shown[key]))
            a["name"] = shown[key]
        if key in otherwise:
            a["printed_also"] = otherwise[key]
        if key in added["must_say"]:
            a["must_say"] = added["must_say"][key]
        if row.get("kosharotLimits") and any(b.startswith("kosharot") for b in a["basis"]):
            a["limits"] = row["kosharotLimits"]
        if ref[0] == "a":
            # Some city fields begin with a street address; the place is enough.
            place = ", ".join(x for x in (row["city"], row["region"], row["country"]) if x)
            a["place"] = ", ".join(x for x in place.split(", ") if not re.match(r"\d+ ", x))
        link = row.get("sourceUrl") or (row.get("kosharotSourceUrl") if row.get("kosharotRecommended") is True else "")
        if link:
            a["link"] = link
        agencies.append(a)
    conflict, told = next(((a["answer"]["picked"], a["name"]) for a in agencies if a["status"] == "conflicting"), ({}, ""))
    for a in agencies:
        if a["status"] == "conflicting":        # the app shows "Conflicting rulings" on its card but answers "Not recommended"
            a["answer"]["found"] = {k: t.replace(told, a["name"]).replace("You picked this symbol. ", "") for k, t in conflict.items()}
    data = {
        "agencies": {"crcChecked": meta["retrieved"], "crcUrl": meta["sourceUrl"], "agencies": agencies},
        "lookalikes": lookalikes,
        "real-seals": seals,
        "words": {"sentences": {k: t.replace(*PLAIN_FOODS) for k, t in app["sentences"].items()}, "noRuling": no_ruling["answer"], "close": app["answers"]["a0"]["found"]["close"],
                  "generic": app["generic"], "genericHebrew": app["genericHebrew"],
                  "caveats": [c for c in meta["caveats"] if not re.search("hot-linked|symbol images", c, re.I)]},
        "pas-yisroel": appdata.load("kofk-pas-yisroel.json")["companies"],
        "product-answers": [] if "community" in without else appdata.load("answers.json")["answers"],
        "other-marks": [{k: m.get(k) for k in ("symbol", "description", "meaning", "organization", "sourceUrl") if m.get(k)}
                        for m in appdata.load("non-hechsher-symbols.json")],
    }
    data["lists"] = the_lists(app, rows, again)
    import_only(agencies, data["lists"])
    data["israel"] = israeli(agencies)
    for f in DRINK_FILES:
        data[f] = {k: v for k, v in appdata.load(f + ".json").items() if k != "auditNote"}
    lists = json.loads(subprocess.run(["node", str(HERE / "export_lists.mjs"), str(appdata.SITE)], capture_output=True,
                                      text=True, check=True).stdout)
    data.update({"plain-foods": lists["plain"], "produce": lists["produce"], "e-numbers": lists["enumbers"]})

    shown = {t for c in app["cards"].values() for v in c.values() for t in (v if isinstance(v, list) else [v])}
    shown |= {t for a in app["answers"].values() for v in a.values() for t in v.values()}
    bad = private_text({k: v for k, v in data.items() if k not in ("other-marks", *DRINK_FILES)}, shown)
    if bad:
        raise SystemExit("not written: private text found\n  " + "\n  ".join(bad[:20]))
    for folder in ("data", "seals"):
        shutil.rmtree(SKILL / folder, ignore_errors=True)
        (SKILL / folder).mkdir(parents=True)
    for name, value in data.items():
        text = json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n"
        for old, new in ALONE:
            text = text.replace(old, new)
        if re.search(r"\b(this|the|our|in) app\b", text):
            raise SystemExit("%s.json speaks of the app: %s" % (name, re.search(r".{60}\b(this|the|our|in) app\b.{30}", text)[0]))
        (SKILL / "data" / (name + ".json")).write_text(text, "utf-8")
    with ProcessPoolExecutor(4) as pool:
        for code, blob in pool.map(picture, jobs, chunksize=20):
            (SKILL / "seals" / (code + ".webp")).write_bytes(blob)
    size = {f: sum(p.stat().st_size for p in (SKILL / f).iterdir()) / 1e6 for f in ("data", "seals")}
    count = {s: sum(a["status"] == s for a in agencies) for s in (*STATUSES.values(), "import-only")}
    print("%d agencies %s, %d pictures; data %.1f MB, pictures %.1f MB" % (len(agencies), count, len(jobs), size["data"], size["seals"]))


if __name__ == "__main__":
    main()
