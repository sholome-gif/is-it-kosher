"""Label wordings, Passover and pareve: the plugin and the app, each against the answer written by hand."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
from test_rules import headline, seal, settle  # noqa: E402
sys.path.insert(0, str(HERE.parents[1] / "tools/plugin"))
import label_rules  # noqa: E402

ROWS = json.loads((HERE / "label-wordings.json").read_text("utf-8"))
FIELDS = ("passover", "pareve_conflict")


def answer(row, passover):
    read = dict(letters="U", shape="circle", beside=row["beside"])
    circled_u = seal(dict(read, beside=row.get("second", row["beside"])), **read)
    return settle(circled_u, product="Cookies", product_type="cookies", label=row["label"], passover=passover)


def ours(row):
    line = answer(row, True).get("answer", {}).get("passover") or ""
    passover = ("no" if "label says NOT" in line or "does not cover Passover, and no" in line else "yes" if "wording read on the label" in line or "The P beside the symbol means Kosher for Passover" in line
                else "unknown" if "not confirmed" in line else "no line: " + line)
    out = answer(row, False)
    say = json.dumps(out.get("answer", {}).get("say", ""), ensure_ascii=False).lower()
    return {"passover": passover, "pareve_conflict": headline(out).startswith("⚠️ Check needed") and "pareve" in say}


def apps():
    with tempfile.TemporaryDirectory() as tmp:
        a, b = Path(tmp, "q"), Path(tmp, "a")
        a.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in ROWS), "utf-8")
        subprocess.run(["node", str(HERE / "labels_app.mjs"), str(a), str(b)], check=True, timeout=40)
        return [json.loads(x) for x in b.read_text("utf-8").splitlines()]


def main():
    for file in label_rules.FILES:                          # the app's copy of the plugin's rules
        if label_rules.block() not in file.read_text("utf-8"):
            raise SystemExit("%s: run tools/plugin/label_rules.py" % file.name)
    wrong = {}
    for side, got in (("plugin", [ours(r) for r in ROWS]), ("app", apps())):
        bad = [(r, g) for r, g in zip(ROWS, got, strict=True) if any(r[f] != g[f] for f in FIELDS)]
        wrong[side] = len(bad)
        for r, g in bad:
            for f in FIELDS:
                if r[f] != g[f]:
                    print("%-6s %s beside=%r %s: expected %s, got %s" % (
                        side, json.dumps(r["label"], ensure_ascii=False), r["beside"], f, r[f], g[f]))
    print("%d wordings: plugin %d wrong, app %d wrong" % (len(ROWS), wrong["plugin"], wrong["app"]))
    raise SystemExit(any(wrong.values()))


if __name__ == "__main__":
    main()
