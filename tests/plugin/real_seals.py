"""Every seal in tools/plugin/real-seals.txt through the whole seal engine.

    python3 tests/plugin/real_seals.py [--app] [-v]      --app also asks the web app about each one
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
import compare_seals as C  # noqa: E402
from kosherlib import seals  # noqa: E402

SEALS = (HERE.parents[1] / "tools/plugin/real-seals.txt").read_text("utf-8")


def parse():
    again = C.appdata.repeats()                 # another name of an agency: the seal belongs to the entry that stands for both
    for line in SEALS.splitlines():
        if not line or line.startswith("#"):
            continue
        key, letters, shape, name, hebrew, marks = ([p.strip() for p in line.split("|")] + [""] * 6)[:6]
        star = int(shape[4:]) if shape.startswith("star") else 0
        yield again.get(key, key), C.read(letters, "star" if star else shape, star, [marks] if marks else [], name, hebrew)


def result(key, r):
    """How this real seal comes out when the two readings agree and the pictures are judged correctly."""
    ours = {key} | C.CAT.twins(key)             # two agencies can print the very same seal
    own = [c for k in ours for c in C.CAT.agencies[k]["pictures"]]
    seal = {"first": r, "second": dict(r)}
    photo = {"quality": "good"}
    for _ in range(3):
        j = seals.judge(C.CAT, seal, photo, "crackers")
        if j["state"] in ("look", "narrow"):
            seal["same"] = [c for c in j["pictures"] if c in own]
            seal["different"] = [c for c in j["pictures"] if c not in own]
        else:
            break
    if j["state"] == "found":
        return ("ok " if j["id"] in ours else "WRONG ") + j["status"]
    if j["state"] == "choose":
        shown = seals.options(C.CAT, j["ids"], j.get("same", ()))
        return "asks, shown" if set(shown) & set(own) else "asks, NOT shown"
    return j["state"]


def main():
    rows = list(parse())
    missing = sorted({k for k, _ in rows} - set(C.CAT.agencies))
    if missing:
        sys.exit("no such agency: %s" % missing)
    app = [None] * len(rows)
    if "--app" in sys.argv:
        ids = {ref: key for ref, key, _ in C.appdata.rows()}
        with tempfile.TemporaryDirectory() as t:
            Path(t, "in").write_text("\n".join(json.dumps(C.app_form(r), ensure_ascii=False) for _, r in rows), "utf-8")
            subprocess.run(["node", str(C.ROOT / "tools/plugin/app_oracle.mjs"), "ask", t + "/in", t + "/out", "--jobs", "3"], check=True,
                           stdout=subprocess.DEVNULL)
            app = [json.loads(x) for x in Path(t, "out").read_text("utf-8").splitlines()]
        app = ["%s %s" % (a.get("type"), "+".join(ids.get((c or {}).get("ref"), "?") for c in a["cands"][:3])) if a.get("cands") else a.get("type")
               for a in app]
    tally = {}
    for (key, r), a in zip(rows, app):
        out = result(key, r)
        tally[out] = tally.get(out, 0) + 1
        if not out.startswith("ok ") or "-v" in sys.argv:
            print("%-16s %-44s %s%s" % (out, key[:44], " ".join(str(r[k]) for k in ("letters", "shape", "name", "hebrew") if r[k]), "\n%18s app: %s" % ("", a) if a else ""))
    print(len(rows), "real seals:", ", ".join("%d %s" % (n, k) for k, n in sorted(tally.items(), key=lambda x: -x[1])))
    return any(k.startswith("WRONG") for k in tally)


if __name__ == "__main__":
    sys.exit(main())
