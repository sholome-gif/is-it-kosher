"""Every row of all five drink lists, and mixed-up questions, through the app and the plugin.

    python3 tests/plugin/compare_drinks.py [questions, default 8000]
"""
import json
import random
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "claude-plugin/skills/is-it-kosher/scripts"))
sys.dont_write_bytecode = True
from kosherlib import drinks  # noqa: E402

FILES = {"alcohol": ["alcohol", "alcohol-stark"], "slurpee": ["slurpee", "slurpee-stark", "slurpee-cor"]}
LISTS = {k: [e for f in fs for e in drinks.expand(json.loads((ROOT / "site/data" / (f + ".json")).read_text("utf-8")))]
         for k, fs in FILES.items()}
SYMBOLS = ["", "", "", "OU", "OU-D", "K", "Star-K", "cRc", "KLBD", "OK", "plain K", "OU-P", "STAR-D", "MK"]
WORDS = """vanilla plain original vodka whisky bourbon kentucky straight canadian cream diet cherry sherry cask finished usa
    canada 750ml 12 year honey peach vanila beer wine tequila sake 1969 est dairy all varieties rye scotch""".split()
DAYS = ["2026-12-28", "2026-12-28", "2026-12-28", "2026-12-31", "2027-01-01", "bad"]


def questions(n):
    rnd = random.Random(11)
    qs = [{"kind": k, "brand": e["brand"], "version": e["version"], "symbolSeen": e.get("hashgacha") or "",
           "today": "2026-12-28"} for k, es in LISTS.items() for e in es]
    while len(qs) < n:
        k = rnd.choice(["alcohol", "alcohol", "slurpee"])
        e = rnd.choice(LISTS[k])
        b, v = e["brand"].split(), e["version"].split()
        how = rnd.randrange(8)
        if how == 0:
            v = v + [rnd.choice(WORDS)]
        elif how == 1:
            v = v[:-1]
        elif how == 2:
            v = rnd.sample(WORDS, 2)
        elif how == 3:
            b, v = b + v, b + v
        elif how == 4:
            b, v = rnd.sample(WORDS, 2), []
        elif how == 5:
            b = b[:1]
        elif how == 6:
            v = [rnd.choice(WORDS)]
        else:
            b = []
        qs.append({"kind": k, "brand": " ".join(b), "version": " ".join(v), "symbolSeen": rnd.choice(SYMBOLS),
                   "type": rnd.choice(["", "", "beer", "wine", "spirits"]), "today": rnd.choice(DAYS),
                   "passover": rnd.random() < .08, "genericSign": rnd.random() < .02})
    return qs


def brief(v):
    e = v["entry"]
    return ["%s|%s|%s" % (e["sourceOrg"], e["brand"], e["version"]), v["kind"], v["headline"], v["detail"], v["dairy"]]


def ours(q):
    q = dict(q)
    r = drinks.match(LISTS[q.pop("kind")], q)
    return [r["kind"], r["headline"], r["detail"], bool(r.get("dairy")), [brief(v) for v in r["matches"]]]


def known(app, own):
    """The plugin also reads "Titos" as Tito's, and does not take a beer's row for a seltzer or cider. It may never say yes where the app does not."""
    return re.search("['’]s\\b|seltzer|cider", json.dumps([app, own], ensure_ascii=False), re.I) and (
        own[0] == app[0] or own[0] not in ("recommended", "acceptable"))


def main():
    qs = questions(int(sys.argv[1]) if len(sys.argv) > 1 else 8000)
    with tempfile.TemporaryDirectory() as tmp:
        parts, procs = [qs[i::3] for i in range(3)], []
        for i, part in enumerate(parts):
            Path(tmp, "q%d" % i).write_text("\n".join(json.dumps(q, ensure_ascii=False) for q in part), "utf-8")
            procs.append(subprocess.Popen(["node", str(HERE / "drinks_app.mjs"), "%s/q%d" % (tmp, i), "%s/a%d" % (tmp, i)]))
        if any([p.wait() for p in procs]):
            raise SystemExit("the app's matcher failed")
        app = [None] * len(qs)      # its "have not expired in the app" is our "have not expired"
        for i in range(3):
            app[i::3] = [json.loads(x.replace("have not expired in the app", "have not expired"))
                            for x in Path(tmp, "a%d" % i).read_text("utf-8").splitlines()]
    with ProcessPoolExecutor(4) as pool:
        mine = list(pool.map(ours, qs, chunksize=200))
    bad = [(q, a, m) for q, a, m in zip(qs, app, mine) if a != m and not known(a, m)]
    kinds = {k: sum(a[0] == k for a in app) for k in ("recommended", "acceptable", "not-recommended", "check", "picker")}
    print("%d questions, %d different; app answers: %s" % (len(qs), len(bad), kinds))
    for q, a, m in bad[:6]:
        print(json.dumps(q, ensure_ascii=False), "\n  app ", json.dumps(a, ensure_ascii=False)[:500], "\n  ours",
              json.dumps(m, ensure_ascii=False)[:500])
    raise SystemExit(bool(bad))


if __name__ == "__main__":
    main()
