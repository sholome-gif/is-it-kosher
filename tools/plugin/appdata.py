"""Reads the web app's data (site/data) and gives every agency a stable id.

    python3 appdata.py     prints agencies.json with list-additions.json applied (the app runner serves this)
"""
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / "site"
DATA = SITE / "data"


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def slug(text):
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60].strip("-")


def agencies():
    """agencies.json, plus what list-additions.json adds."""
    app = load("agencies.json")
    more = json.loads((Path(__file__).resolve().parent / "list-additions.json").read_text("utf-8"))
    table = {"a": app["agencies"], "n": app["notOnCrcList"]}
    for entry in more["marks"]:
        for ref, (name, _) in entry["rows"].items():
            row = table[ref[0]][int(ref[1:])]
            approval = entry.get("approval")
            if (row.get("name") or row["symbol"]) != name:
                raise SystemExit("list-additions.json: %s is not %s" % (ref, name))
            if any(k in row for k in entry.get("set", {})) or approval and any(
                    a["source"] == approval["source"] for a in row.get("sourceApprovals") or []):
                raise SystemExit("list-additions.json: the app already marks %s for %s" % (name, entry["list"]))
            row.update(entry.get("set", {}))
            if approval:
                row["sourceApprovals"] = (row.get("sourceApprovals") or []) + [approval]
    app["notOnCrcList"] += more["new"]
    return app


def rows():
    """[(ref, id, row)] for every agency: a = on the cRc list, n = not on it."""
    app = agencies()
    out, used = [], set()
    listed = [("a%d" % i, r["name"], r) for i, r in enumerate(app["agencies"])]
    other = [("n%d" % i, r["symbol"], r) for i, r in enumerate(app["notOnCrcList"])]
    counts = {}
    for _, name, _ in listed + other:
        counts[slug(name)] = counts.get(slug(name), 0) + 1
    for ref, name, row in listed + other:
        base = slug(name) or "seal"
        if counts.get(base, 0) > 1:
            base = slug(name + " " + " ".join(re.findall(r"[A-Za-z]+", row.get("agency", ""))[:4])) or base
        key, n = base, 2
        while key in used:
            key, n = "%s-%d" % (base, n), n + 1
        used.add(key)
        out.append((ref, key, row))
    return out


def repeats():
    """{id: the id of the entry it repeats} for every agency that the data lists more than once."""
    every, out = rows(), {}
    for _, key, row in every:
        if row.get("sameSealAs"):
            first = [k for _, k, r in every if not r.get("sameSealAs") and row["sameSealAs"] in (r.get("name") or r["symbol"], r.get("agency"))]
            if len(first) != 1:
                raise SystemExit("agencies.json: sameSealAs of %s must name one entry that is no repeat itself, and %r names %d"
                                 % (key, row["sameSealAs"], len(first)))
            out[key] = first[0]
    return out


def pictures(row):
    """The row's seal pictures that ship with the app, best first. (Its one .svg is a drawing; a photo follows it.)"""
    listed = [row.get("symbolImage"), row.get("referenceImage"), *(row.get("symbolImages") or []),
              row.get("torahIndexCleanedImage"), *(row.get("torahIndexImages") or []), row.get("torahIndexImage")]
    return [p for p in dict.fromkeys(listed)
            if isinstance(p, str) and not p.startswith("http") and not p.endswith(".svg") and (SITE / p).is_file()]


if __name__ == "__main__":
    print(json.dumps(agencies(), ensure_ascii=False))
