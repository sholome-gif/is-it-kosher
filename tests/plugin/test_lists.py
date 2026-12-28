"""Every list in the skill: exactly the agencies the source data marks, plus list-additions.json, and nobody lost.

    python3 tests/plugin/test_lists.py
"""
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SKILL = ROOT / "claude-plugin/skills/is-it-kosher"
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "tools/plugin"))
import appdata  # noqa: E402

RAW = appdata.load("agencies.json")
MORE = json.loads((ROOT / "tools/plugin/list-additions.json").read_text("utf-8"))
IDS = {ref: key for ref, key, _ in appdata.rows()}
SOURCES = ["COR", "Seattle Vaad", "KA Australia", "Kansas City Vaad", "Dallas Kosher"]
FLAGS = {"kosharot": "kosharotRecommended", "chief2026": "chiefRabbinateImport2026", "chief2017": "chiefRabbinateImport", "ako": "akoMember"}


def marked(list_id, row, ref):
    if list_id == "crc":
        return ref[0] == "a"
    if list_id in SOURCES:
        return any(a["source"] == list_id for a in row.get("sourceApprovals") or [])
    return row.get(FLAGS[list_id]) is True


def before(list_id):
    rows = [("a%d" % i, r) for i, r in enumerate(RAW["agencies"])] + [("n%d" % i, r) for i, r in enumerate(RAW["notOnCrcList"])]
    return {IDS[ref] for ref, r in rows if marked(list_id, r, ref)}


def added(list_id):
    out = set()
    for m in MORE["marks"]:
        if m.get("approval", {}).get("source") == list_id or FLAGS.get(list_id) in m.get("set", {}):
            out |= {IDS[ref] for ref in m["rows"]}
    first_new = len(RAW["notOnCrcList"])
    return out | {IDS["n%d" % (first_new + i)] for i, r in enumerate(MORE["new"]) if marked(list_id, r, "n")}


def run(*words):
    return json.loads(subprocess.run([sys.executable, "-B", str(SKILL / "scripts/kosher.py"), *words], capture_output=True, text=True,
                                     check=True).stdout)


class Lists(unittest.TestCase):
    lists = {x["id"]: x for x in json.loads((SKILL / "data/lists.json").read_text("utf-8"))}

    def test_nobody_lost_and_only_the_named_additions(self):
        for k in ["crc", *SOURCES, *FLAGS]:
            now = set(self.lists[k]["who"])
            self.assertEqual(before(k) - now, set(), k + ": someone was taken off")
            self.assertEqual(now - before(k), added(k), k + ": additions")
            self.assertFalse(before(k) & added(k), k + ": marked twice")

    def test_the_2017_list_is_who_it_names(self):
        """Its EK is the Rabbinical Centre of Europe, not Edmonton; its MK is under Canada: Montreal, not Monterrey."""
        said = {w: run("agency", w)["agencies"][0] for w in ("Edmonton Kollel", "Monterrey Kosher", "European Kashruth", "Vaad Hair of Montreal")}
        for w, a in said.items():
            real = w in ("European Kashruth", "Vaad Hair of Montreal")
            self.assertEqual("Chief Rabbinate of Israel import list, 2017" in a["on_lists"], real, w)
            self.assertEqual("✅ Recommended" in a["headline"], real, w)

    def test_cor_is_who_the_card_shows(self):
        """The card's CK, AK and Diamond K belong to Los Angeles, Ajdut and Massachusetts, not to others with those letters."""
        for w, on_card, good in (("Calgary Kosher", False, False), ("Vaad Hakashrus of Atlanta", False, True),
                                 ("Diamond-K Industrial Division of the ORB", False, True), ("Kehilla Kosher", True, True),
                                 ("Ajdut Kosher", True, True), ("Diamond K Lubavitch", True, True)):
            a = run("agency", w)["agencies"][0]
            self.assertEqual("COR" in a["on_lists"], on_card, (w, a["headline"]))
            self.assertEqual("✅ Recommended" in a["headline"], good, (w, a["headline"]))

    def test_every_addition_says_where_it_was_seen(self):
        for m in MORE["marks"]:
            self.assertTrue(m["list"] and m["url"].startswith("https://") and m["checked"])
            self.assertTrue(all(name and shown for name, shown in m["rows"].values()))

    def test_command(self):
        every = run("list")["lists"]
        self.assertEqual(len(every), len(self.lists))
        for x in every:
            if x["agencies"] <= 250:
                self.assertEqual(len(run("list", x["list"])["who"]), x["agencies"], x["list"])
        off = run("list", "crc", "--find", "triangle k")
        self.assertEqual(off["who"], [])
        text = next(t for t in off["not_on_this_list"] if t.startswith("Triangle K is not on this list."))
        self.assertIn("It is on: ", text)
        self.assertIn("Symbols not recommended", text)
        self.assertIn("Chief Rabbinate of Israel import list", text)

    def test_agency_names_its_lists(self):
        ou = run("agency", "orthodox union")["agencies"][0]
        self.assertIn("cRc", ou["on_lists"])
        self.assertTrue(any(x.startswith("Kosharot") for x in ou["not_on_lists"]))


class ByName(unittest.TestCase):
    def ask(self, *words):
        run = subprocess.run([sys.executable, "-B", str(SKILL / "scripts/kosher.py"), *words], capture_output=True, text=True, check=True)
        return json.loads(run.stdout)

    def test_a_second_name_gets_the_same_answer(self):
        for words, name, head in (("Vaad Hakashrus of Kiryas Yoel", "KJK Kiryas Joel", "✅ Recommended"), ("KHC", "Friedlander", "✅ Recommended")):
            first = next(a for a in self.ask("agency", words)["agencies"] if a.get("same_seal_as"))
            self.assertTrue(first["headline"].startswith(head) and name in first["headline"], first["headline"])
            self.assertTrue(first["same_seal_as"])
        both = self.ask("agency", "Chug Chasam Sofer")["agencies"]
        self.assertEqual(sum(a["headline"].startswith("⚠️ Conflicting rulings") for a in both), 2)

    def test_another_agency_in_the_same_city_does_not_answer(self):
        """Two agencies of one city are two agencies: one's approval never covers the other."""
        for words in ("VKR", "Vaad of Lancaster", "Leizerowski", "Louisville Vaad Hakashrut", "Nova Scotia Kosher"):
            first = self.ask("agency", words)["agencies"][0]
            self.assertTrue(first["headline"].startswith("⚠️ Check needed"), first["headline"])
            self.assertFalse(first.get("same_seal_as"), words)

    def test_only_agencies_with_these_letters(self):
        for letters, right in (("KJK", "KJK Kiryas Joel"), ("SHK", "SHK"), ("OU", "Orthodox Union"), ("OUD", "Orthodox Union"), ("OK", "OK Kosher"), ("KC", "KC")):
            heads = [a["headline"] for a in self.ask("agency", letters)["agencies"]]
            self.assertTrue(any(right in h for h in heads), heads)
            self.assertFalse(any("Peru" in h for h in heads), heads)


if __name__ == "__main__":
    unittest.main()
