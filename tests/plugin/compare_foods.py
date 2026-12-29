"""Plain foods, produce, E-numbers and Pas Yisroel: the same questions to the app and the plugin."""
import json
import random
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "claude-plugin/skills/is-it-kosher/scripts"))
from kosherlib import foods  # noqa: E402

L = json.loads(subprocess.run(["node", str(ROOT / "tools/plugin/export_lists.mjs"), str(ROOT / "site")],
                              capture_output=True, text=True, check=True).stdout)
PAS = json.loads((ROOT / "site/data/kofk-pas-yisroel.json").read_text("utf-8"))["companies"]


def questions():
    rnd = random.Random(5)
    qs = []
    names = {"plain": [i["name"] for i in L["plain"]["items"]] + [i["keywords"] for i in L["plain"]["items"]],
             "produce": [n for i in L["produce"]["items"] for n in [i["name"]] + i["aka"]],
             "enumber": [x for i in L["enumbers"]["items"] for x in (i["code"], i["name"], i.get("aliases") or "")]}
    pool = {k: sorted({w for n in v for w in foods.norm(n).split()}) for k, v in names.items()}
    ask = ["is {} kosher", "plain {}", "does {} need a hechsher", "fresh {}", "{}s", "how to check {} for bugs", "{}"]
    for k, ns in names.items():
        for n in ns:
            qs.append((k, n))
            for _ in range(3):
                qs.append((k, rnd.choice(ask).format(n)))
        for _ in range(1500):
            words = rnd.sample(pool[k], rnd.choice([1, 1, 2, 3])) + rnd.choice([[], [], ["xyz"], ["flavored"]])
            qs.append((k, " ".join(w[:rnd.choice([99, 99, 4, 3])] for w in words)))
    codes = ["E%d" % n for n in range(100, 1530, 7)] + [i["code"] for i in L["enumbers"]["items"]]
    for _ in range(900):
        c = rnd.sample(codes, rnd.choice([1, 2, 3]))
        qs.append(("enumber", rnd.choice([", ", "/", " "]).join(rnd.choice([x, x.lower(), x[1:], "INS " + x[1:], "E-" + x[1:]])
                                                                for x in c) + rnd.choice(["", "", ", glycerin", " mono"])))
    out = [{"kind": k, "text": t} for k, t in qs]
    goods = "bread|rolls|bagels|english muffins|pastry|donuts|cookies|challah|cake|crackers|buns|muffins".split("|")
    for c in PAS:
        for name in [c["company"]] + c.get("aliases", []):
            out += [{"kind": "pas", "text": name + " " + g, "maker": ""} for g in goods]
            out += [{"kind": "pas", "text": g, "maker": name} for g in goods]
    return out + [{"kind": "pas", "text": "Wonder bread", "maker": ""}]


def ours(q):
    t = q["text"]
    if q["kind"] == "plain":
        return [i["name"] for i in foods.plain(L["plain"]["items"], t)]
    if q["kind"] == "produce":
        return [i["id"] for i in foods.produce(L["produce"]["items"], t)]
    if q["kind"] == "enumber":
        items = L["enumbers"]["items"]
        # The app shows its whole list for an empty question; the plugin asks for a code or name instead.
        return [foods.e_numbers(items, t) and [i["code"] for i in foods.e_numbers(items, t)], foods.e_missing(items, t)]
    return foods.pas_yisroel(PAS, t, q["maker"])


def known(q, app, own):
    """What the plugin answers and the app does not: each number of a list such as "E120, 471", and "muffins" where the list says "muffin".
    In produce it leaves out items that share only letters or a color with the question: "peach" is no pea, a green apple no cabbage."""
    if q["kind"] == "produce" and set(own) < set(app):
        words = set(foods._words(q["text"])) - foods._COLORS
        colors = set(foods.norm(q["text"]).split()) & foods._COLORS
        shared = [i["id"] for i in L["produce"]["items"] if words & {w for n in [i["name"]] + i["aka"] for w in foods._words(n)}]
        return not (set(app) - set(own)) & set(shared) and (bool(colors) or own == [x for x in app if x in own])
    if q["kind"] == "pas":
        return "muffins" in q["text"] and "english" not in q["text"] and own.startswith("Pas Yisroel: not covered") and own == foods.pas_yisroel(
            PAS, q["text"].replace("muffins", "muffin"), q["maker"])
    return q["kind"] == "enumber" and len(foods.codes(q["text"])) > 1 and all(set(a) <= set(b) for a, b in zip(app, own))


def main():
    qs = [q for q in questions() if q["text"].strip()]
    with tempfile.TemporaryDirectory() as tmp:
        a, b = Path(tmp, "q"), Path(tmp, "a")
        a.write_text("\n".join(json.dumps(q, ensure_ascii=False) for q in qs), "utf-8")
        subprocess.run(["node", str(HERE / "foods_app.mjs"), str(a), str(b)], check=True)
        app = [json.loads(x) for x in b.read_text("utf-8").splitlines()]
    bad = [(q, x, m) for q, x in zip(qs, app) if (m := ours(q)) != x and not known(q, x, m)]
    count = {k: sum(q["kind"] == k for q in qs) for k in ("plain", "produce", "enumber", "pas")}
    print("%d questions %s, %d different, %d with an answer" % (len(qs), count, len(bad), sum(x not in ([], "", [[], []]) for x in app)))
    for q, x, m in bad[:8]:
        print(json.dumps(q), "\n  app ", str(x)[:300], "\n  ours", str(m)[:300])
    raise SystemExit(bool(bad))


if __name__ == "__main__":
    main()
