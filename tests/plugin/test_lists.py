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
sys.path[:0] = [str(ROOT / "tools/plugin"), str(SKILL / "scripts")]
import appdata  # noqa: E402
import kosher  # noqa: E402
from kosherlib import answers  # noqa: E402
from kosherlib.catalog import Catalog, norm  # noqa: E402

RAW = appdata.load("agencies.json")
MORE = json.loads((ROOT / "tools/plugin/list-additions.json").read_text("utf-8"))
CAT = Catalog()
AGAIN = appdata.repeats()       # a second entry of an agency: its marks stand with the first
IDS = {ref: AGAIN.get(key, key) for ref, key, _ in appdata.rows()}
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
            self.assertEqual(a["headline"].startswith(("✅ Recommended", "ℹ️ Approved for import")), real, w)

    def test_cor_is_who_the_card_shows(self):
        """The card's CK, AK and Diamond K belong to Los Angeles, Ajdut and Massachusetts, not to others with those letters."""
        for w, on_card, good in (("Calgary Kosher", False, False), ("Vaad Hakashrus of Atlanta", False, True),
                                 ("Diamond-K Industrial Division of the ORB", False, True), ("Kehilla Kosher", True, True),
                                 ("Ajdut Kosher", True, True), ("Diamond K Lubavitch", True, True)):
            a = run("agency", w)["agencies"][0]
            self.assertEqual("COR" in a["on_lists"], on_card, (w, a["headline"]))
            self.assertEqual("✅ Recommended" in a["headline"], good, (w, a["headline"]))

    def test_a_list_keeps_its_own_names(self):
        """Every name a list has is on it here too: as the name we show, or as the name that the list uses for the same agency."""
        rows = {key: (ref, row) for ref, key, row in appdata.rows()}
        for x in self.lists.values():
            if x["id"] in ("group", "not-recommended", "unknown"):
                continue
            theirs = {key for key, (ref, row) in rows.items() if marked(x["id"], row, ref)}
            self.assertEqual({AGAIN.get(k, k) for k in theirs}, set(x["who"]), x["id"])
            for key in theirs & set(AGAIN):
                self.assertIn(rows[key][1].get("name") or rows[key][1]["symbol"], x["who"][AGAIN[key]], x["id"])
            for key in set(x["who"]) - {AGAIN[k] for k in theirs & set(AGAIN)}:
                self.assertFalse(x["who"][key].startswith("as "), (x["id"], key))
        self.assertIn("(as Moscow Beth Din; only in its own country, Russia)", CAT.lists_of("rabbinical-court-of-moscow")["on_lists"][0])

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
        for words, name, head in (("Vaad Hakashrus of Kiryas Yoel", "KJK Kiryas Joel", "✅ Recommended"), ("KHC", "Friedlander", "✅ Recommended"),
                                  ("Manchester Shechita Board", "Manchester Beis Din", "✅ Recommended")):
            first = next(a for a in self.ask("agency", words)["agencies"] if a.get("also_listed_as"))
            self.assertTrue(first["headline"].startswith(head) and name in first["headline"], first["headline"])
        both = self.ask("agency", "Chug Chasam Sofer")["agencies"]
        self.assertEqual(sum(a["headline"].startswith("⚠️ Conflicting rulings") for a in both), 1)

    def test_every_repeat_is_found_under_its_agency(self):
        """91 entries repeat another one. Each name leads to the one entry, which says that name too, with every list of both."""
        names = {key: row.get("name") or row["symbol"] for _, key, row in appdata.rows()}
        self.assertEqual(len(AGAIN), 91)
        for key, first in AGAIN.items():
            self.assertNotIn(key, CAT.agencies)
            self.assertIn(names[key], CAT.agencies[first]["also"])
            self.assertIn(first, kosher.asked(CAT, names[key]), names[key])

    def test_unproven_repeats_stay_apart(self):
        """Pairs that are two agencies, or that no page shows to be one: each keeps its own answer."""
        names = {row.get("name") or row["symbol"]: key for _, key, row in appdata.rows()}
        for name in ("Yeshiva Kashrut (Sydney)", "Sydney Beth Din (kashrut)", "Mizrachi Kashrut", "Badatz Rabbinical Centre of Europe – EK",
                     "Congregation Kesser Israel (Portland)", "KR (kR Kosher)", "Chabad Thessaloniki", "Rabbi Avraham Binyamin (Bombay)",
                     "Rabbinat Hamburg", "SKA (Sephardi Kashrut Authority)", "Kosher Supervision Associates of America",
                     "EMIH Kehal Adas Shomrei Torah", "Tri-County Vaad Hakashruth", "Rabinato do Rio de Janeiro"):
            a = CAT.agencies[names[name]]
            self.assertEqual((a["status"], a.get("also")), ("no-ruling", None), name)

    def test_ches_k_is_a_name_of_two(self):
        found = kosher.asked(CAT, "Ches-K")
        for key in ("ches-kosher", "chelkas-hakashrus-of-zichron-yaakov"):
            self.assertIn(key, found)
            self.assertIn("ches k", {norm(n) for n in [*CAT.agencies[key]["names"], *CAT.agencies[key].get("loose", {})]}, key)

    def test_the_agency_asked_for_comes_first(self):
        """Its whole name is in the question: another agency with some of the same words comes after it."""
        for name, key in (("Kosher Certified South Africa", "kcsa"), ("CHES K", "chelkas-hakashrus-of-zichron-yaakov"), ("KC", "kc"), ("MK", "mk"), ("KCS", "kcs"),
                          ("Garelik Kosher Certification Agency", "gk-garelik-kosher"), ("Certified Kosher C-K", "certified-kosher-c-k"),
                          ("The Diamond - K", "diamond-k"), ("Kosher Certification Service", "kosher-certification-service"), ("OU", "orthodox-union")):
            for words in ("%s", "is %s reliable", "what is the %s symbol"):
                self.assertEqual(kosher.asked(CAT, words % name)[:1], [key], words % name)

    def test_a_name_in_russian(self):
        for words, name in (("Департамент Кашрута г. Одесса", "Одесса"), ("одесса кашрут", "Одесса"), ("is Знак Кошер России reliable", "Chief Rabbinate of Russia")):
            found = self.ask("agency", words)["agencies"]
            self.assertTrue(len(found) == 1 and name in found[0]["headline"], (words, found))
        self.assertEqual(self.ask("agency", "пицца")["found"], 0)

    def test_part_of_a_second_name_is_enough(self):
        for words, right in (("Fresno", "Central California Kosher"), ("Vaad of Philadelphia", "Philadelphia"), ("Kehillos Chareidim Lakewood", "Kashrus Council of Lakewood"),
                             ("Vaad Le'inyane Kashruth", "Singapore Kashruth Services"), ("Blasberg", "Chabad of Aruba")):
            heads = [a["headline"] for a in self.ask("agency", words)["agencies"]]
            self.assertTrue(any(right in h for h in heads), (words, heads))

    def test_a_warning_and_a_limit_stay_when_entries_are_joined(self):
        card = lambda words: next(a["card"] for a in self.ask("agency", words)["agencies"] if a.get("also_listed_as"))
        chasam = card("Chatam Sofer BB")
        self.assertIn("2024 recall notice", chasam["agency"])
        self.assertTrue(chasam["alert"].startswith("⚠️ Alert on record"))
        self.assertIn("only for Austria", card("Kehal Yisrael")["agency"])
        self.assertIn("only when bearing Kosher for Passover identification", card("Bais Din Tzedek of Agudath Israel")["agency"])

    def test_the_same_seal_without_a_name(self):
        """An agency whose seal is also on record as a mark nobody has identified: the ruling on that mark is told too."""
        self.assertEqual({k: a["same_seal"] for k, a in CAT.agencies.items() if "same_seal" in a}, {
            "kr-kr-kosher": ["kr"], "kj-kosher-japan-k-k": ["kj-agency-identity-not-verified"], "ska-sephardi-kashrut-authority": ["ska"]})
        for key, said in (("kr-kr-kosher", "❌ Not recommended — KR"), ("ska-sephardi-kashrut-authority", "⚠️ Conflicting rulings — SKA")):
            out = answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": {"shape": "other"}, "second": {"shape": "other"}, "picked": CAT.agencies[key]["pictures"][0]}]})
            self.assertTrue(out["answer"]["headline"].startswith("⚠️ Check needed"), out)
            self.assertIn(said, out["answer"]["note"])

    def test_another_agency_in_the_same_city_does_not_answer(self):
        """Two agencies of one city are two agencies: one's approval never covers the other."""
        for words in ("VKR", "Vaad of Lancaster", "Leizerowski", "Louisville Vaad Hakashrut", "Nova Scotia Kosher"):
            first = self.ask("agency", words)["agencies"][0]
            self.assertTrue(first["headline"].startswith("⚠️ Check needed"), first["headline"])
            self.assertFalse(first.get("also_listed_as"), words)

    def test_only_agencies_with_these_letters(self):
        for letters, right in (("KJK", "KJK Kiryas Joel"), ("SHK", "SHK"), ("OU", "Orthodox Union"), ("OUD", "Orthodox Union"), ("OK", "OK Kosher"), ("KC", "KC")):
            heads = [a["headline"] for a in self.ask("agency", letters)["agencies"]]
            self.assertTrue(any(right in h for h in heads), heads)
            self.assertFalse(any("Peru" in h for h in heads), heads)


if __name__ == "__main__":
    unittest.main()
