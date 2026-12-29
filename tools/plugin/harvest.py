"""Asks the web app what every short letter code can mean, and writes the answers as data.

    python3 harvest.py        writes lookalikes.json, loose-names.json and real-seals.json next to this file
    python3 harvest.py real   only real-seals.json, after a change in real-seals.txt

For each code x enclosing shape x star points x mark, the app names one body, offers a
choice, or knows nothing. lookalikes.json keeps, per code, the answer for each shape and
only those marks that change it.
"""
import json
import re
import subprocess
import sys
import tempfile
from itertools import product
from pathlib import Path
from string import ascii_uppercase

import appdata

HERE = Path(__file__).resolve().parent
SHAPES = ["none", "circle-single-ring", "circle-double-wall", "square", "box", "oval", "triangle", "star5",
          "star6", "diamond", "hexagon", "shield", "heart", "scroll", "tablet", "rosette", "globe", "map-outline"]
# The mark names the plugin's reading form uses, and the plain words the app expects for them.
MARKS = {
    "hebrew-ring": "Hebrew words ringed around", "flag-blocks": "trapezoid flag blocks flanking",
    "hebrew-letter-shape": "stylized Hebrew letter outline", "dots": "dot on each side",
    "gallows-stroke": "gallows stroke over the letter", "crown": "crown above", "heart": "heart outline",
    "scroll": "scroll", "ribbon": "ribbon", "globe": "globe with continents", "usa-map": "United States map outline",
    "peru-map": "Peru outline", "map": "map outline", "leaf": "leaf", "wheat": "wheat stalk", "grapes": "grapes",
    "stem": "stem", "stripes": "horizontal stripes", "wax-edge": "wax-seal toothed edge", "menorah": "menorah",
    "building": "building with a roof", "palm": "palm tree", "star": "star",
}
SPECIAL = """AK BD BDK BIR BK C CCK CHK CK CKC CMD CRC D DE DP EK EKB EUK HK IKC JKS K KA KC KCC KCI KD KF KM KMD
KOFK KRCC KS KSA M MBD MK NSK OK OU P RCC SHK SK SKA TARTIKOV TK U UK OUD OUP OUDE UMK KJ KO KOF COR""".split()


def reading(letters, shape, mark=""):
    star = {"star5": 5, "star6": 6}.get(shape, 0)
    marks = " ".join(x for x in (MARKS.get(mark, ""), "five-point star outline" if star == 5 else
                                 "six-point star outline" if star == 6 else "") if x)
    return {"letters": letters, "shape": "star" if star else "other" if shape == "none" else shape,
            "marks": marks, "printedText": "", "hebrewText": "", "adjacent": "", "modifierText": "",
            "modifier": "none", "starPoints": star, "bbox": [400, 400, 520, 520]}


def ask(readings, jobs=4):
    """Runs readings through the app; answers come back in the same order."""
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp, "in.jsonl"), Path(tmp, "out.jsonl")
        src.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in readings), encoding="utf-8")
        subprocess.run(["node", str(HERE / "app_oracle.mjs"), "ask", str(src), str(dst), "--jobs", str(jobs)],
                       check=True)
        return [json.loads(line) for line in dst.read_text(encoding="utf-8").splitlines()]


def codes():
    found = set(SPECIAL) | set(ascii_uppercase) | {a + b for a, b in product(ascii_uppercase, repeat=2)}
    for _, _, row in appdata.rows():
        names = [row.get("symbol", "")] + row.get("aliases", []) + row.get("sealKeys", [])
        for name in names:
            for part in re.split(r"[/(),]", str(name)):
                code = re.sub(r"[^A-Z]", "", part) if part.strip().isupper() else ""
                if 1 <= len(code) <= 6:
                    found.add(code)
            first = re.match(r"([A-Z]{2,6})\b", str(name))
            if first:
                found.add(first.group(1))
    return sorted(found)


def loose_names():
    """Recorded names the app does not take as certain, with the agencies it offers instead."""
    from build_data import names
    ids, again = {ref: key for ref, key, _ in appdata.rows()}, appdata.repeats()
    asked = list(dict.fromkeys((again.get(key, key), name, shape) for _, key, row in appdata.rows() for name in names(row)
                               for shape in ("none", "circle-single-ring")))
    forms = []
    for _, name, shape in asked:
        field = "hebrewText" if re.search("[\u0590-\u05ff]", name) else "printedText"
        forms.append(dict(reading("", shape), **{field: name}))
    out = {}
    for (key, name, _), a in zip(asked, ask(forms)):
        found = [ids[c["ref"]] for c in a["cands"] if c["ref"] in ids]
        if a["type"] not in ("agency", "not") or found != [key]:
            offered = out.setdefault(key, {}).setdefault(name, [])
            offered += [b for b in found if b not in offered and b != key]
    (HERE / "loose-names.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":"), sort_keys=True), "utf-8")
    print("%d names asked, %d not certain" % (len(asked) // 2, sum(map(len, out.values()))))


def real_seals():
    """real-seals.txt as data. "sure": letters alone in this outline are enough for the app to name this agency."""
    sys.path[:0] = [str(HERE.parents[1] / "claude-plugin/skills/is-it-kosher/scripts")]
    from kosherlib.seals import clean
    ids, again, rows = {ref: key for ref, key, _ in appdata.rows()}, appdata.repeats(), []
    for line in (HERE / "real-seals.txt").read_text("utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        key, letters, shape, name, hebrew, mark = ([p.strip() for p in line.split("|")] + [""] * 6)[:6]
        if key not in ids.values():
            raise SystemExit("no such agency: " + key)
        star = int(shape[4:]) if shape.startswith("star") else 0
        r = clean({"letters": letters, "shape": "star" if star else shape, "star_points": star, "marks": [mark] if mark else [],
                   "name": name, "hebrew": hebrew})
        rows.append({"id": again.get(key, key), **{k: r[k] for k in ("letters", "shape", "star_points", "marks", "name", "hebrew")}})
    app = {"circle": "circle-single-ring", "double-circle": "circle-double-wall", "map": "map-outline"}
    forms = [dict(reading(r["letters"], "star%d" % r["star_points"] if r["star_points"] else app.get(r["shape"], r["shape"]), (r["marks"] or [""])[0]),
                  printedText=r["name"], hebrewText=r["hebrew"]) for r in rows]
    for r, a in zip(rows, ask(forms)):
        if a["type"] in ("agency", "not") and [ids.get(c["ref"]) for c in a["cands"]] == [r["id"]]:
            r["sure"] = True
    (HERE / "real-seals.json").write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n]\n", "utf-8")
    print("%d real seals, %d certain in the app" % (len(rows), sum("sure" in r for r in rows)))


def main():
    ids = {ref: key for ref, key, _ in appdata.rows()}
    all_codes, table, unmapped = codes(), {}, set()

    def fill(grid):
        for (code, shape, mark), a in zip(grid, ask([reading(*g) for g in grid])):
            if a["type"] == "error":
                raise SystemExit("the app failed on %s %s %s: %s" % (code, shape, mark, a["error"]))
            bodies = []
            for c in a["cands"]:
                if c["ref"] not in ids:
                    unmapped.add(c["ref"])
                bodies.append(ids.get(c["ref"], "boxed-k"))
            sure = a["type"] in ("agency", "not") and len(bodies) == 1
            table.setdefault(code, {})[(shape, mark)] = (sure, tuple(dict.fromkeys(bodies)))

    fill([(c, s, "") for c in all_codes for s in SHAPES])
    known = [c for c in all_codes if any(b for _, b in table[c].values())]
    # A single letter means different things under different marks in every shape. For longer
    # codes a mark is asked about bare and circled; elsewhere the engine never treats it as certain.
    fill([(c, s, m) for c in known for m in MARKS
          for s in (SHAPES if len(c) == 1 else ("none", "circle-single-ring"))])
    out = {}
    for code, cells in table.items():
        if not any(b for _, b in cells.values()):
            continue
        entry = {}
        for shape in SHAPES:
            plain = cells[(shape, "")]
            entry[shape] = {"sure": plain[0], "bodies": list(plain[1])}
            marks = {m: {"sure": v[0], "bodies": list(v[1])} for m in MARKS
                     if (v := cells.get((shape, m))) and v != plain}
            if marks:
                entry[shape]["marks"] = marks
            if (shape, "crown") in cells:
                entry[shape]["marksChecked"] = True
        out[code] = entry
    (HERE / "lookalikes.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":"), sort_keys=True), "utf-8")
    print("%d codes asked, %d known; not in the data: %s" % (len(all_codes), len(out), sorted(unmapped)))


if __name__ == "__main__":
    what = sys.argv[1:]
    if not what:
        main()
    if what != ["real"]:
        loose_names()
    real_seals()
