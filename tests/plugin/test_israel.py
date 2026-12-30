"""Israeli certifiers: the local rabbinates by what is printed, and the answer for those that are on no list.

    python3 tests/plugin/test_israel.py
"""
import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SKILL = ROOT / "claude-plugin/skills/is-it-kosher"
sys.dont_write_bytecode = True
sys.path[:0] = [str(SKILL / "scripts"), str(ROOT / "tests/plugin")]
from kosherlib import answers, seals  # noqa: E402
from kosherlib.catalog import Catalog  # noqa: E402
from test_answers import ask as matched  # noqa: E402

CAT = Catalog()
TABLE = json.loads((ROOT / "tools/plugin/israel.json").read_text("utf-8"))
PLACES = {p["id"]: p for p in TABLE["places"]}
NO_RULING = "We identified the symbol, but we have no ruling on record for it, so we cannot say it is recommended."


def ids(wording, **more):
    """The certifiers that the answer is about."""
    first = read(wording, **more)
    out = answers.decide(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": first, "second": dict(first)}]})
    return out["next"], out.get("ids")


def read(wording, **more):
    return dict({"hebrew" if re.search("[א-ת]", wording) else "name": wording}, **more)


def ask(wording, **more):
    first = read(wording)
    return answers.package(CAT, dict({"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": first, "second": dict(first)}]}, **more))


def in_a_line(text):
    return answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "searched": True, "seals": [], "in_words": [text]})["in_words"][0]


class Table(unittest.TestCase):
    def test_only_certifiers_on_no_list(self):
        listed = {i for p in TABLE["places"] if "on_a_list" in p for i in (p["id"], p.get("mehadrin"), p.get("mehuderet")) if i}
        said = {k: a for k, a in CAT.agencies.items() if "israel" in a}
        self.assertEqual(len(said), 164)
        for key, agency in said.items():
            with self.subTest(key):
                self.assertEqual(agency["status"], "no-ruling")
                self.assertEqual(CAT.lists_of(key)["on_lists"], [])
                self.assertNotIn(key, listed)
                self.assertRegex(agency["link"], r"^https?://[^\s]+$")
                self.assertRegex(agency["israel"]["what"], r"^This is .+\.$")

    def test_every_place_is_on_record(self):
        for key, place in PLACES.items():
            for k in filter(None, (key, place.get("mehadrin"), place.get("mehuderet"))):
                self.assertIn(k, CAT.agencies)


class Rabbinates(unittest.TestCase):
    def test_every_place_under_every_name(self):
        he = ("רבנות %s", "הרבנות הראשית ל%s", "כשר חלבי בהשגחת הרבנות המקומית %s", "המועצה הדתית %s", "%s בהשגחת הרבנות")
        en = ("Rabbanut %s", "%s Rabbinate", "under the supervision of the Rabbinate of %s", "Rabbinat de %s")
        for key, place in PLACES.items():
            for name, forms in [(n, he) for n in place["hebrew"]] + [(n, en) for n in place["english"]]:
                for form in forms:
                    with self.subTest(form % name):
                        self.assertEqual(CAT.rabbinates.find(form % name)[0], [key])
            if "mehadrin" in place:
                self.assertEqual(ids("כשר למהדרין בהשגחת הרבנות " + place["hebrew"][0]), ("answer", [place["mehadrin"]]))

    def test_as_printed_on_real_packages(self):
        for wording, key in {
            "נארז בפיקוח הרבנות ראשל״צ": "rabbanut-rishon-lezion",
            "רווה בהשגחת הרבנות פ״ת": "rabbanut-petach-tikva",
            "בהשגחת הרבנות הראשית ת״א": "rabbanut-tel-aviv-yafo",
            "בהשגחת הרבנות פתח-תקוה": "rabbanut-petach-tikva",
            "כשר פרווה למהדרין בהשגחת הרבנות פתח תקווה.": "rabbanut-petach-tikva-mehadrin",
            "כשר פרווה בהשגחת הרבנות חיפה והמחוז": "rabbanut-haifa",
            "כשר חלבי - חלב ישראל בהשגחת הרבנות הראשית בית-שמש.": "rabbanut-beit-shemesh",
            "בהשגחת הרבנות האזורית כפר פינס-מנשה": "rabbanut-kfar-pines-menashe",
            "הרבנות האזורית עמק המעיינות בהשגחת הרב שלמה רוזנפלד": "rabbanut-emek-hamaayanot-beit-shean-valley",
            "כשר למהדרין הרב אהרון כהן שליט״א רב מרחב בית הגדי בהשגחת הרבנות שדות נגב": "rabbanut-sdot-negev",
            "בפיקוח מחלקת הכשרות שע״י הרבנות קרית מלאכי כשר בהשגחת הרבנות קרית מלאכי בשרי": "rabbanut-kiryat-malachi",
            "הרבנות הראשית המועצה הדתית ירושלים מחלקת הכשרות בפיקוח הרב אברהם יוסף שליט״א לפי פסק מרן הראשון לציון הרב עובדיה יוסף זצ״ל":
                "rabbanut-jerusalem",
            "כשר בהשגחת הרבנות טירת כרמל, בישול ישראל, כשר לפסח.": "rabbanut-tirat-hacarmel",
            "כשר בהשגחת הרבנות מטה אשר בכשרות מהודרת": "rabbanut-mateh-asher",
            "רבנות ירושלים מהודרת": "rabbanut-yerushalayim-mehuderet",
            # The place with its own rabbi, without a word for the office.
            "הרב משה הדאיה הרב הראשי לאילת": "rabbanut-eilat",
            "הרב עמרם מיכאל בית-אל הרב הראשי לקרית טבעון": "rabbanut-kiryat-tivon",
            "כשר למהדרין חלבי חלב ישראל ללא חשש חילול שבת הרב ישי סמואל, רמת הגולן": "rabbanut-ramat-hagolan-mehadrin",
            "Sous la supervision du rabbinat de Nazareth-Illit": "rabbanut-nof-hagalil-nazareth-illit",
            "Sous la supervision du Grand Rabbinat de Haifa.": "rabbanut-haifa",
        }.items():
            with self.subTest(wording):
                self.assertEqual(ids(wording), ("answer", [key]))

    def test_what_names_no_local_rabbinate(self):
        for wording in ("בהשגחת חיים יצחק אייזיק לנדא שבח צבי רוזנבלט רבני העיר בני ברק", "הרבנות הראשית לישראל", "Chief Rabbinate of Israel", "הרבנות האזורית",
                        "בהשגחת הרבנות בארות יצחק", "הרב משה כהן ירושלים", "מיוצר בחיפה בהשגחת בד״ץ העדה החרדית ירושלים", "מחלקת הכשרות", "רבנות אזור הצפון"):
            with self.subTest(wording):
                self.assertEqual(CAT.rabbinates.find(wording), ([], []))
        self.assertEqual(CAT.rabbinates.find("רבנות אזור")[0], ["rabbanut-azor"])

    def test_a_badatz_with_a_place_in_its_name(self):
        for wording, key in {"רבנות נתניה בד״ץ בהידור הכשרות": "netanya-badatz-behiddur-hakashrut",
                             "בד״ץ בהידור הכשרות ע״י הרבנות הראשית פ״ת": "badatz-hidur-hakashrut-petach-tikva"}.items():
            first = seals.clean(read(wording))
            self.assertEqual(seals.identify(CAT, first)["ids"][0], key)


class Answers(unittest.TestCase):
    def test_on_no_list(self):
        out = ask("בהשגחת הרבנות אילת")["answer"]
        self.assertEqual(out["headline"], "⚠️ Check needed — Rabbanut Eilat")
        self.assertEqual(out["say"], "We identified the symbol. This is the local rabbinate of Eilat, an official rabbinate in Israel and not a private agency. "
                                     "It is not on any of the lists here, so we cannot say it is recommended. Ask your rav before relying on it.")
        self.assertEqual(out["about"], {"say": "The website of Rabbanut Eilat:", "link": PLACES["rabbanut-eilat"]["site"]})
        self.assertNotIn("why", out)
        badatz = ask("בד״ץ פעולת צדיק")["answer"]
        self.assertIn("private badatz", badatz["say"])
        self.assertIn("link", badatz["about"])

    def test_no_website_of_its_own(self):
        out = ask("בהשגחת הרבנות רמת גן")["answer"]
        self.assertEqual(out["about"]["say"], "More about Rabbanut Ramat Gan:")
        self.assertIn("gov.il", out["about"]["link"])

    def test_on_a_list_or_abroad_as_before(self):
        for wording in ("רבנות ירושלים", "רבנות אשדוד", "Rabbanut Netanya", "רבנות טירת כרמל", "רבנות רחובות", "הרבנות הראשית לישראל", "רבנות מקומית", "קהל מחזיקי הדת מונטריאל"):
            with self.subTest(wording):
                out = ask(wording)["answer"]
                self.assertEqual(out["say"], NO_RULING)
                self.assertIn("why", out)
                self.assertNotIn("about", out)

    def test_recommended_at_the_mehadrin_level(self):
        for name in ("Tzfat", "Bat Yam", "Kiryat Motzkin", "Nahal Sorek", "Rechovot", "Shomron"):
            self.assertTrue(ask("Rabbanut %s Mehadrin" % name)["answer"]["headline"].startswith("✅ Recommended"), name)
            self.assertTrue(ask("Rabbanut " + name)["answer"]["headline"].startswith("⚠️ Check needed"), name)

    def test_the_mehadrin_level_of_another_hechsher(self):
        lachish = {"shape": "circle", "hebrew": "הרב נח וז׳ונסקי רבנות מ.א. לכיש"}
        for more in ({"in_words": ["בהשגחת בד״ץ מהדרין הרב אברהם רובין"]}, {"in_words": ["בהשגחת ועדת מהדרין תנובה"]}, {"label": "בד״ץ מהדרין"}, {"in_words": ["כשר למהדרין בהשגחת בד״ץ בית יוסף"]}):
            with self.subTest(more):
                self.assertEqual(matched(lachish, **more)["headline"], "⚠️ Check needed — Rabbanut Lachish")
        for more in ({"label": "כשר למהדרין"}, {"in_words": ["כשר למהדרין בהשגחת הרבנות לכיש"]}):
            with self.subTest(more):
                self.assertEqual(matched(lachish, **more)["headline"], "✅ Recommended — Rabbanut Lachish")

    def test_in_words_without_a_symbol(self):
        eilat = in_a_line("כשר בהשגחת הרבנות אילת")
        self.assertIn("Rabbanut Eilat: This is the local rabbinate of Eilat", eilat["say"])
        self.assertIn("Ask your rav", eilat["say"])
        self.assertEqual(eilat["about"][0]["link"], PLACES["rabbanut-eilat"]["site"])
        self.assertIn("Rabbanut Ashdod has no ruling on record.", in_a_line("כשר בהשגחת הרבנות אשדוד")["say"])
        self.assertIn("Kosharot recommends only the mehadrin level of Rabbanut Afula.", in_a_line("כשר בהשגחת הרבנות עפולה")["say"])

    def test_words_that_name_someone_else(self):
        out = in_a_line("CACHER LE PESSAH SOUS SURVEILLANCE DE LA KEHILAT HA' HAREDIM C.I.O.P. PARIS")
        self.assertIn("Kosher Supervision (C.I.O.P.) is recommended.", out["say"])
        self.assertNotIn("Charedim (wine)", out["say"])
        self.assertIn("Charedim (wine)", in_a_line("Supervised by Badatz Charedim")["say"])
        for line in ("כשר חלבי בהשגחת הרבנות הראשית לישראל, הרב וייטמן", "Under the supervision of the Chief Rabbinate of Israel", "ובאישור הרה״ר לישראל"):
            with self.subTest(line):
                self.assertEqual(in_a_line(line)["say"], "The package says this in words, without a symbol to compare. Chief Rabbinate of Israel has no ruling on record.")

    def test_two_supervisors_in_one_line(self):
        for line, names in (("בהשגחת בד״צ חת״ס פ״ת והרבנות בית שמש", ("No list here recommends Badatz Chug Chatam Sofer Petach Tikva.", "Rabbanut Beit Shemesh has no ruling on record.")),
                            ("Sous le contrôle du Beth Din de Paris et du Rabbinat de Rosh Ha'ayin", ("Beth Din de Paris (KBDP) is only approved", "Rabbanut Rosh HaAyin: This is the local rabbinate"))):
            with self.subTest(line):
                say = in_a_line(line)["say"]
                self.assertNotIn("more than one agency", say)
                for name in names:
                    self.assertIn(name, say)

    def test_the_approval_beside_a_certifier(self):
        for line in ("כשר חלבי בהשגחת OU ובאישור הרבנות הראשית לישראל", "Under the supervision of the OU, approved by the Chief Rabbinate of Israel"):
            with self.subTest(line):
                say = in_a_line(line)["say"]
                self.assertIn("Orthodox Union is recommended.", say)
                self.assertNotIn("Chief Rabbinate of Israel has no ruling", say)

    def test_the_same_line_in_two_languages(self):
        out = answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "searched": True, "seals": [],
                                    "in_words": ["בהשגחת הרבנות אילת", "Under the supervision of the Rabbinate of Eilat"]})["in_words"]
        self.assertEqual([x["line"] for x in out], ["בהשגחת הרבנות אילת · Under the supervision of the Rabbinate of Eilat"])

    def test_a_name_that_many_have(self):
        for line in ("בהשגחת מחלקת הכשרות", "בהשגחת ועדת מהדרין", "בהשגחת הרב מרדכי גרוס", "Under the supervision of the Vaad HaRabonim"):
            with self.subTest(line):
                self.assertRegex(in_a_line(line)["say"], "The (words do not show which agency it is|name does not match any agency on record).")
                self.assertEqual(ids(line)[1] or [], [])
        self.assertIn("Badatz Vaadat Mehadrin Tnuva is recommended.", in_a_line("בהשגחת ועדת מהדרין תנובה")["say"])
        self.assertIn("U.O.R.K.", in_a_line("Under the supervision of U.O.R.K. United Orthodox Rabbinic Kashruth")["say"])
        self.assertIn("C.I.O.P.", in_a_line("Supervised by C.I.O.P.")["say"])

    def test_the_army(self):
        for text in ("בפיקוח הרבנות הצבאית", "Military Rabbinate of Israel"):
            with self.subTest(text):
                self.assertIn("This is the rabbinate of Israel's army.", ask(text)["answer"]["say"])

    def test_a_line_that_is_cut_off(self):
        for line in ("בהשגחת הרבנות הראשית ...", "כשר חלבי בהשגחת …נות הראשית לישראל", "כשר פרווה בהשגחת", "Kosher Parve (Mehadrin) under the supe", "under the supervision of the"):
            with self.subTest(line):
                self.assertTrue(in_a_line(line)["say"].endswith(answers.LINE_CUT_OFF))
        self.assertIn("does not match any agency", in_a_line("בהשגחת הרב פלוני בן אלמוני")["say"])
        self.assertIn("Rabbanut Eilat", in_a_line("כשר בהשגחת הרבנות אילת ...")["say"])

    def test_a_seal_that_is_cut_off(self):
        out = ask("בהשגחת הרב אלמ…")["answer"]
        self.assertEqual((out["headline"], out["say"]), ("⚠️ Check needed", answers.CUT_OFF))
        self.assertEqual(ask("Rabbi Zebr...")["answer"]["say"], answers.CUT_OFF)
        self.assertIn("ruling on record", ask("בהשגחת הרב פלוני בן אלמוני")["answer"]["say"])

    def test_words_read_but_not_settled(self):
        two = {"first": read("כשרה למהדרין הרבנות שמואל אליהו"), "second": read("כשר למהדרין הרבנות בהשגחת שמואל אליהו צפת")}
        out = answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [two]})["answer"]
        self.assertEqual(out["say"], answers.NOT_SETTLED)

    def test_belz_by_its_wording(self):
        for wording in ("בהשגחת הבד״ץ מחזיקי הדת", "בהשגחת הבד״צ מחזיקי הדת"):
            step = ask(wording, shape="oval", marks=["crown"])
            self.assertEqual(step["next"], "compare")
            self.assertEqual({CAT.by_picture[c] for c in step["seals"][0]["pictures"]}, {"badatz-belz-israel"})

    def test_both_spellings_of_badatz(self):
        names = [(k, n) for k, a in CAT.agencies.items() for n in (a["name"], *a["names"]) if re.search("בד[\"״]?[צץ]", n) and not re.search("[a-z]", n, re.I)]
        self.assertGreater(len(names), 60)
        for key, name in names:
            for spelling in ("בד״ץ", "בד״צ", "הבד״ץ", "הבד״צ"):
                wording = re.sub("ה?בד[\"״]?[צץ]", spelling, name)
                with self.subTest(wording):
                    self.assertEqual(seals.identify(CAT, seals.clean(read(wording)))["ids"][:1], [key])

    def test_beside_a_recommended_seal(self):
        eda = read("בהשגחת הבד״ץ של העדה החרדית ירושלים", shape="other")
        haifa = read("בהשגחת הרבנות חיפה")
        given = {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": eda, "second": dict(eda)}, {"first": haifa, "second": dict(haifa)}]}
        step = answers.package(CAT, given)
        self.assertEqual(step["next"], "compare")
        given["seals"][0]["same"] = [c for c in step["seals"][0]["pictures"] if CAT.by_picture[c].startswith("beth-din-zedek-of-eda")]
        given["seals"][0]["different"] = [c for c in step["seals"][0]["pictures"] if c not in given["seals"][0]["same"]]
        out = answers.package(CAT, given)
        self.assertTrue(out["answer"]["headline"].startswith("✅ Recommended"))
        self.assertIn("Rabbanut Haifa", out["answer"]["say"])


class Spelling(unittest.TestCase):
    def test_a_place_in_another_spelling(self):
        for wording, key in (("Rabbinate of Petah-Tiqva", "rabbanut-petach-tikva"), ("Rabbinate of Ashqelon", "rabbanut-ashkelon"), ("Rabbinate of Acco", "rabbanut-akko-acre")):
            with self.subTest(wording):
                self.assertEqual(ids(wording), ("answer", [key]))

    def test_a_name_in_full_stands_whatever_is_drawn_beside_it(self):
        for mark in ("scroll", "ribbon", "usa-map"):
            with self.subTest(mark):
                self.assertEqual(ask("בהשגחת הרבנות מטה אשר", marks=[mark])["next"], "answer")
                first = read("בהשגחת הרבנות מטה אשר כשר בכשרות מהודרת הרב …", marks=[mark])
                out = answers.decide(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": first, "second": dict(first)}]})
                self.assertEqual(out["ids"], ["rabbanut-mateh-asher"])

    def test_a_ring_read_from_its_middle(self):
        self.assertEqual(ids("כשר בהשגחת הרב מ. קלר - נהריה - הרבנות המקומית"), ("answer", ["rabbanut-nahariya"]))

    def test_the_national_kashrut_is_not_the_town_it_is_run_from(self):
        text = "הרבנות לכשרות ארצית הרב אליהו אילוז רב העיר אור עקיבא"
        self.assertEqual(ids(text), ("answer", ["rabbanut-lekashrut-artzit"]))
        self.assertEqual(ids(text, letters="IKR"), ("answer", ["rabbanut-lekashrut-artzit"]))

    def test_a_city_rabbi_by_any_title(self):
        for title in ("הרב", 'הרה"ג', "הגאון רבי"):
            with self.subTest(title):
                self.assertEqual(ids("הכשרות המהודרת בראשות %s אליהו אילוז רב העיר אור עקיבא" % title), ("answer", ["rabbanut-or-akiva"]))

    def test_one_wrong_letter_in_mehadrin_keeps_the_place(self):
        for wording in ("הרבנות נהריה מהדרץ", "הרבנות נהריה מהדריו"):
            with self.subTest(wording):
                self.assertEqual(ids(wording), ids("הרבנות נהריה מהדרין"))


class HebrewNames(unittest.TestCase):
    def test_every_name_on_the_table_finds_its_certifier(self):
        for body in TABLE["bodies"]:
            for name in body.get("names", ()):
                with self.subTest(name):
                    self.assertEqual(ids(name), ("answer", [body["id"]]))
                    said = in_a_line("בהשגחת " + name.replace("בהשגחת ", "").replace("בפיקוח ", ""))
                    self.assertIn(body["what"], said["say"])


    def test_names_that_lists_and_packages_print(self):
        for key, x in TABLE["names"].items():
            for name in x["names"]:
                with self.subTest(name):
                    self.assertEqual(list(CAT.named(name)), [key])


class LookUp(unittest.TestCase):
    def test_what_it_is_without_a_photo(self):
        def agency(words):
            out = subprocess.run([sys.executable, "-B", str(SKILL / "scripts/kosher.py"), "agency", words], capture_output=True, text=True, check=True)
            return json.loads(out.stdout)["agencies"][0]
        haifa = agency("Rabbanut Haifa")
        self.assertTrue(haifa["say"].startswith("This is the local rabbinate of Haifa,"))
        self.assertTrue(haifa["say"].endswith(answers.ON_NO_LIST))
        self.assertEqual(haifa["about"]["link"], haifa["link"])
        self.assertNotIn("about", agency("OU"))


if __name__ == "__main__":
    unittest.main()
