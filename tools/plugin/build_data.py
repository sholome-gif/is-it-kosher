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
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import appdata
from extra_pictures import shrink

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
NO_NAME = re.compile(r"(?:UNVERIFIED[A-Z/ ]*|INDEPENDENT|PRIVATE|LOCAL|WARNING|company|defunct rival authority)", re.I)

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


def one_answer_per_seal(agencies):
    """A seal listed under two names gets one answer. Where the two rulings disagree, the answer says so, in the app's words."""
    conflict = next(a["answer"]["picked"] for a in agencies.values() if a["status"] == "conflicting")
    told = next(a["name"] for a in agencies.values() if a["status"] == "conflicting")
    say = lambda name: {k: t.replace(told, name).replace("You picked this symbol. ", "") for k, t in conflict.items()}
    for a in agencies.values():
        if a["status"] == "conflicting":        # the app shows "Conflicting rulings" on its card but answers "Not recommended"
            a["answer"]["found"] = say(a["name"])
    again = {}
    for first, second in json.loads((HERE / "same-seals.json").read_text("utf-8"))["pairs"]:
        a, b = agencies[first], agencies[second]
        again[second] = b["same_seal"] = first
        if {a["status"], b["status"]} == {"recommended", "not-recommended"}:
            a["disputed"], b["disputed"] = second, first
            for x in (a, b):
                x["answer"]["disputed"] = say(x["name"])
        elif (a["status"], b["status"]) != ("recommended", "no-ruling"):
            raise SystemExit("same-seals.json: %s is %s and %s is %s" % (first, a["status"], second, b["status"]))
    return again


def renamed(x, again):
    """The same data with the first name of a seal wherever its second one stood."""
    if isinstance(x, dict):
        return {k: renamed(v, again) for k, v in x.items()}
    if isinstance(x, list):
        out = [renamed(v, again) for v in x]
        return list(dict.fromkeys(out)) if all(isinstance(v, str) for v in out) else out
    return again.get(x, x) if isinstance(x, str) else x


# The skill stands alone, so its texts do not speak of an app.
ALONE = [("in this app", "here"), ("paraphrased in app;", "paraphrased;")]


DEAD_LINKS = {"Kansas City Vaad"}      # the page is gone (checked 2026-12-28), so the link is not offered to people


def the_lists(app, ids):
    """Every list the app draws on: its own words about it, and who is on it. The rest follow from each agency's status."""
    words, seen = app["lists"]["words"], {x["organization"].split(" ")[0]: x for x in appdata.load("recommended-lists.json")}
    links = {"crc": appdata.load("agencies.json")["meta"]["sourceUrl"], "kosharot": "https://www.kosharot.co.il/",
             "chief2026": seen["Chief"]["url"], "chief2017": "https://www.chamber.org.il/media/157504/list.pdf"}
    words["ako"] = {"name": seen["AKO"]["organization"], "what": seen["AKO"]["scope/notes"], "date": "checked " + seen["AKO"]["linkChecked"],
                    "link": seen["AKO"]["url"]}
    short = {"crc": "cRc", "kosharot": "Kosharot", "group": "Rulings on record", "ako": "AKO members",
             "chief2026": "Chief Rabbinate of Israel import list, Aug 2026", "chief2017": "Chief Rabbinate of Israel import list, 2017"}
    order = ["crc", "group", "kosharot", "COR", "Seattle Vaad", "KA Australia", "Kansas City Vaad", "Dallas Kosher", "chief2026", "chief2017", "ako"]
    who = {k: {ids[ref]: on[k] for ref, on in app["lists"]["on"].items() if k in on} for k in order}
    out = [dict(words[k], id=k, short=short.get(k, k), **({"link": links[k]} if k in links else {}), who=who[k]) for k in order if who[k]]
    # Kosharot keeps its lists on separate pages, so each agency has the page it is on.
    pages = {ids[ref]: row["kosharotSourceUrl"] for ref, _, row in appdata.rows() if row.get("kosharotSourceUrl")}
    for x in out:
        if x["id"] == "kosharot":
            x["links"] = {key: pages[key] for key in x["who"] if key in pages}
        if x["id"] in DEAD_LINKS:
            x["link_gone"] = True
    for k, statuses in (("not-recommended", ["not-recommended", "conflicting"]), ("unknown", ["no-ruling"])):
        out.append(dict(words[k], id=k, short=words[k]["name"], status=statuses))
    return out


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


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--without", action="append", default=[], choices=["kosharot", "community"])
    without = args.parse_args().without
    app = app_export(without)
    meta, lookalikes = appdata.load("agencies.json")["meta"], json.loads((HERE / "lookalikes.json").read_text("utf-8"))
    loose = json.loads((HERE / "loose-names.json").read_text("utf-8"))
    agencies, jobs, used, no_ruling = [], [], set(), {}
    for ref, key, row in appdata.rows():
        if "kosharot" in without:
            row = {k: v for k, v in row.items() if not k.startswith("kosharot")}
        if "community" in without and row.get("groupNote", "").startswith("Group"):
            row = dict(row, groupVerdict="unknown", goodLabel="")
        pics = [str(appdata.SITE / p) for p in appdata.pictures(row)]
        main = HERE / "extra-pictures" / (key + ".webp")    # the picture the app shows first, by a link
        pics = [str(main)] * main.is_file() + pics
        codes = []
        for i, src in enumerate(pics[:4]):
            code = hashlib.sha1(("%s %d" % (key, i)).encode()).hexdigest()[:6]
            if code in used:
                raise SystemExit("two pictures share the code " + code)
            used.add(code)
            codes.append(code)
            jobs.append((code, src))
        a = {"id": key, "name": row.get("name") or row["symbol"], "status": STATUSES[app["statuses"][ref]],
             "basis": basis(ref, row), "names": [n for n in names(row) if n not in loose.get(key, {})], "pictures": codes, "card": app["cards"][ref]}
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
    again = one_answer_per_seal({a["id"]: a for a in agencies})
    data = {
        "agencies": {"crcChecked": meta["retrieved"], "crcUrl": meta["sourceUrl"], "agencies": agencies},
        "lookalikes": renamed(lookalikes, again),
        "real-seals": renamed(json.loads((HERE / "real-seals.json").read_text("utf-8")), again),
        "words": {"sentences": app["sentences"], "noRuling": no_ruling["answer"], "close": app["answers"]["a0"]["found"]["close"],
                  "generic": app["generic"], "genericHebrew": app["genericHebrew"],
                  "caveats": [c for c in meta["caveats"] if not re.search("hot-linked|symbol images", c, re.I)]},
        "pas-yisroel": appdata.load("kofk-pas-yisroel.json")["companies"],
        "product-answers": [] if "community" in without else appdata.load("answers.json")["answers"],
        "other-marks": [{k: m.get(k) for k in ("symbol", "description", "meaning", "organization", "sourceUrl") if m.get(k)}
                        for m in appdata.load("non-hechsher-symbols.json")],
    }
    data["lists"] = the_lists(app, {ref: key for ref, key, _ in appdata.rows()})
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
    count = {s: sum(a["status"] == s for a in agencies) for s in STATUSES.values()}
    print("%d agencies %s, %d pictures; data %.1f MB, pictures %.1f MB" % (len(agencies), count, len(jobs), size["data"], size["seals"]))


if __name__ == "__main__":
    main()
