"""What the answer says besides the ruling: Passover, kitniyot, a food that is not kosher, a symbol that only says kosher.

    python3 tests/plugin/test_answers.py
"""
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "claude-plugin/skills/is-it-kosher/scripts"))
from kosherlib import answers, dates, drinks, seals  # noqa: E402
from kosherlib.catalog import Catalog, split_status  # noqa: E402

CAT = Catalog()


def ask(*found, **given):
    """The answer once a picture that is offered for a symbol has been held against it, and matched."""
    given = dict({"photo": {"quality": "good"}, "product": "Crackers", "searched": True}, **given)
    given["seals"] = [{"first": s, "second": dict(s)} for s in found]
    out = answers.package(CAT, given)
    while out["next"] in ("compare", "ask"):
        for q in out["seals"]:
            given["seals"][q["seal"] - 1].update({"same": q["pictures"][:1], "different": q["pictures"][1:]} if out["next"] == "compare" else {"picked": q["pictures"][0]})
        out = answers.package(CAT, given)
    return out["answer"]


OK = {"letters": "OK", "shape": "circle"}


class Passover(unittest.TestCase):
    def test_not_for_passover_leaves_the_rest_of_the_year(self):
        out = ask(OK, label="Not for Passover", passover=True)
        self.assertEqual(out["passover"], "label says NOT Kosher for Passover.")
        self.assertIn("That is about Passover only. For the rest of the year: OK Kosher Certification is recommended.", out["say"])
        self.assertNotIn("rest of the year", ask(OK, label="Not kosher", passover=True)["say"])

    def test_a_passover_that_is_over(self):
        for text, day, year in (("כשר לפסח תשפ״ו", "2026-12-29", "תשפ״ו (spring 2026)"), ("כשר לפסח תשפ״ו", "2026-04-01", ""), ("כשר לפסח תשפ״ו תשפ״ז", "2026-12-29", ""),
                                ("כשל״פ תש״פ", "2026-12-29", "תש״פ (spring 2020)"), ("כשר לפסח התשפ ללא קטניות", "2026-12-29", "תשפ (spring 2020)"),
                                ("Kosher for Passover 2025", "2026-01-05", "2025"), ("Kosher for Pesach 5785", "2026-01-05", "5785 (spring 2025)"),
                                ("כשר לפסח תשע מנות", "2026-12-29", ""), ("Kosher for Passover 2000 mg", "2026-12-29", ""), ("ייצור 2024. כשר לפסח", "2026-12-29", "")):
            with self.subTest(text, day=day):
                self.assertEqual(dates.past_passover(text, day), year)
                said = ask(OK, label=text, passover=True, today=day)["passover"]
                self.assertEqual("names a Passover that is over, %s:" % year in said, bool(year))
                self.assertEqual("is over" in said, bool(year))

    def test_which_hechsher_leaves_passover_out(self):
        landau = {"shape": "oval", "hebrew": "בהשגחת הרב יצחק אייזיק לנדא הרב צבי רוזנבלט רבני העיר בני ברק", "status_words": "ההשגחה אינה כוללת פסח"}
        out = ask(OK, landau, label="כשר לפסח. ההשגחה אינה כוללת פסח", passover=True)
        self.assertIn("One hechsher on it does not cover Passover (Rabbi Chaim Yitzchok Eizik Landau), and other wording says", out["passover"])

    def test_one_hechsher_that_leaves_passover_out(self):
        out = ask(OK, label="פרווה. השגחת הבד״צ לא כולל פסח", passover=True)
        self.assertIn("a hechsher on the package says that it does not cover Passover", out["passover"])
        self.assertIn("one hechsher on the package says that it does not cover Passover", out["say"])
        self.assertIn("For the rest of the year: OK Kosher Certification is recommended.", out["say"])
        self.assertTrue(ask(OK, label="פרווה. השגחת הבד״צ לא כולל פסח")["headline"].startswith("✅ Recommended"))

    def test_what_the_label_says_of_kitniyot(self):
        for label, says in (("", "kitniyot status not stated"), ("Contains no kitniyot", "the label says it has no kitniyot"),
                            ("ללא קטניות", "the label says it has no kitniyot"), ("Contains soy", "kitniyot status not stated")):
            with self.subTest(label):
                self.assertIn(says, ask(OK, label="Kosher for Passover. " + label, passover=True)["passover"])

    def test_the_kitniyot_wording_is_quoted(self):
        for label, words in (("כשר לפסח לאוכלי קטניות", "(for kitniyot eaters / contains kitniyot)"), ("כשר לפסח לאוכלי לפתית", "לאוכלי לפתית (for those who eat canola)"),
                             ("מכיל קנולה", "מכיל קנולה (contains canola)")):
            with self.subTest(label):
                self.assertIn(words + ", and the symbol was identified as OK Kosher", ask(OK, label=label, passover=True)["say"])


    def test_kitniyot_is_about_passover_only(self):
        say = ask({"letters": "K", "shape": "star", "star_points": 5}, {"letters": "CRC", "name": "Chicago Rabbinical Council", "shape": "triangle"}, label="כשר לפסח לאוכלי קטניות")["say"]
        for name in ("Star-K Kosher Certification", "cRc Chicago Rabbinical Council"):
            self.assertRegex(say.split("For the rest of the year: ")[1], re.escape(name) + " is recommended")


class CutOff(unittest.TestCase):
    def test_only_pictures_that_hold_every_word_that_was_read(self):
        for name in ("CONTROLE DU GRAND RABBINAT DE…", "Rabbinat de Par…", "Kosher Aust…"):
            with self.subTest(name):
                self.assertEqual(ask({"name": name, "shape": "circle"})["say"], answers.CUT_OFF)
        seal = {"hebrew": "בהשגחת הבד״ץ ירושלם עדה החר…", "shape": "box"}
        out = answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": seal, "second": dict(seal)}]})
        self.assertEqual({CAT.by_picture[c] for c in out["seals"][0]["pictures"]}, {"beth-din-zedek-of-eda-hacharedith-of-jerusalem"})
        self.assertTrue(ask({"hebrew": "בהשגחת בד״ץ מהדרין …", "shape": "circle", "marks": ["ribbon", "other"]})["headline"].endswith("Badatz Mehadrin"))

    def test_special_production_is_no_name(self):
        for hebrew in ("ייצור מיוחד בהשגחת בד״צ ״בית …״ … רבי עובדיה יוסף זצוק״ל", "בהשגחת בד״צ ״בית …״ … רבי עובדיה יוסף זצוק״ל"):
            seal = {"hebrew": hebrew, "shape": "box"}
            out = answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": seal, "second": dict(seal)}]})
            self.assertEqual({CAT.by_picture[c] for c in out["seals"][0]["pictures"]}, {"badatz-beit-yosef"})

    def test_a_line_that_names_nobody(self):
        say = lambda line: answers.in_words(CAT, {"in_words": [line]})[0]["say"]
        self.assertIn("The words do not show which agency it is.", say("Certified kosher by the Vaad"))
        self.assertIn(answers.LINE_CUT_OFF, say("Under the supervision of"))
        self.assertIn("The name does not match any agency on record.", say("Under the supervision of Rabbi A. Cohen, Leeds"))


class Names(unittest.TestCase):
    def test_the_full_name_is_compared_and_not_asked(self):
        for hebrew in ("בהשגחת בד״צ ״בית יוסף״ מיסודו של מרן מאור ישראל הגאון רבי עובדיה יוסף " + of for of in ("זצ״ל", "זצוק״ל")):
            with self.subTest(hebrew):
                seal = {"hebrew": hebrew, "shape": "box"}
                out = answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": seal, "second": dict(seal)}]})
                self.assertEqual(out["next"], "compare")
                self.assertEqual(CAT.by_picture[out["seals"][0]["pictures"][0]], "badatz-beit-yosef")

    def test_a_first_name_alone_resembles_nobody(self):
        self.assertIn("We could read a name on the seal, but we have no ruling on record for it", ask({"hebrew": "הרב יוסף יצחק פבזנר", "shape": "circle"})["say"])

    def test_a_name_that_is_cut_off_and_matches_no_picture(self):
        """Part of a rabbi's name fits a stranger. Once that picture is marked as different, the person is not asked about it."""
        seal = {"hebrew": "כשר למהדרין … כהן שליט״א", "shape": "oval", "marks": ["other"]}
        run = lambda **more: answers.package(CAT, {"photo": {"quality": "good"}, "product": "Cheese", "seals": [
            {"first": seal, "second": dict(seal), **more}]})
        pictures = run()["seals"][0]["pictures"]
        self.assertIn("Only part of the name", run(same=[], different=pictures)["answer"]["say"])

    def test_the_wording_around_a_french_name(self):
        self.assertTrue(ask({"name": "SOUS LE CONTROLE DU GRAND RABBINAT DE PARIS", "shape": "circle"})["headline"].endswith("Beth Din de Paris (KBDP)"))

    def test_a_certifier_named_by_two_letters_in_words(self):
        said = lambda line: answers.in_words(CAT, {"in_words": [line]})[0]["say"]
        for line in ("Under the supervision of OU", "Under the supervision of the OU", "OU Kosher certified", "OU KOSHER", "Certified by the OU"):
            with self.subTest(line):
                self.assertIn("Orthodox Union is recommended", said(line))
                self.assertNotIn("more than one agency", said(line))
        self.assertIn("OK Kosher Certification is recommended", said("OK-certified"))
        self.assertIn("Kitniyot", said("OU Kitniyot"))
        for line in ("EU certified organic", "US Kosher"):
            self.assertIn("does not match any agency on record", said(line))

    def test_no_recommended_card_says_identification_only(self):
        self.assertFalse([k for k, a in CAT.agencies.items() if a["status"] == "recommended" and "Identification only" in a["card"].get("symbol", "")])


class NoSymbol(unittest.TestCase):
    def test_a_food_that_is_not_kosher(self):
        for product, food in (("Smoked pork sausage", "pork"), ("Shrimp chips", "shrimp"), ("Lobster bisque", "lobster")):
            with self.subTest(product):
                self.assertEqual(ask(product=product)["say"], answers.NAMED_NOT_KOSHER % food)
        for product in ("Imitation crab", "Oyster mushrooms", "Vegan pork strips", "Rub for pork", "Crab apple jelly", "Oyster crackers"):
            with self.subTest(product):
                self.assertNotIn("which is not kosher", ask(product=product)["say"])

    def test_the_word_kosher_is_no_certification(self):
        for label in ("100% Kosher", "Produits cachers", "Koscher"):
            self.assertTrue(ask(label=label)["say"].endswith(answers.JUST_A_WORD))
        self.assertNotIn(answers.JUST_A_WORD, ask(product="Kosher salt", label="Kosher salt")["say"])
        self.assertNotIn(answers.JUST_A_WORD, ask(label="Non-kosher")["say"])

    def test_a_symbol_that_only_says_kosher(self):
        for seal in ({"name": "KOSHER", "shape": "box"}, {"hebrew": "כשר", "shape": "circle"}, {"name": "100% Kosher certified", "shape": "circle"}):
            with self.subTest(seal):
                self.assertEqual(ask(seal)["say"], answers.ONLY_KOSHER)
        self.assertNotEqual(ask({"name": "KOSHER of Nowhere Springs", "shape": "box"})["say"], answers.ONLY_KOSHER)


class Spirits(unittest.TestCase):
    def test_the_drink_and_not_a_food_named_after_it(self):
        for product, kind in (("Tito's Handmade Vodka", ""), ("Jameson", "irish whiskey"), ("Jim Beam", "Kentucky straight bourbon 4 years"), ("", "12 year old single malt scotch")):
            with self.subTest(product or kind):
                self.assertTrue(drinks.is_a_spirit(product, kind))
        for product, kind in (("Rye bread", ""), ("Penne alla vodka", ""), ("Bourbon glaze", ""), ("Jameson", "whiskey cream liqueur"), ("Rye", ""), ("", "vodka pasta sauce")):
            with self.subTest(product or kind):
                self.assertFalse(drinks.is_a_spirit(product, kind))


class SeveralSymbols(unittest.TestCase):
    def test_another_symbol_that_was_read(self):
        say = lambda other: ask(OK, other)["say"]
        self.assertIn(answers.READ_SEAL, say({"name": "Vaad of Nowhere Springs", "shape": "circle"}))
        self.assertIn(answers.UNKNOWN_SEAL, say({"shape": "circle"}))

    def test_a_letter_is_not_part_of_a_word_beside_it(self):
        self.assertEqual(ask({"letters": "OK", "shape": "circle", "beside": "P", "status_words": "PARVE"})["on_the_label"], "P · PARVE")
        self.assertEqual(ask({"letters": "OK", "shape": "circle", "beside": "PARVE", "status_words": "Kosher PARVE"})["on_the_label"], "Kosher PARVE")

    def test_the_same_word_twice_and_a_number(self):
        self.assertEqual(ask({"letters": "OK", "shape": "circle", "beside": "Pareve", "status_words": "PAREVE"})["on_the_label"].upper(), "PAREVE")
        self.assertNotIn("on_the_label", ask({"letters": "OK", "shape": "circle", "beside": "112"}))

    def test_another_symbol_without_a_picture(self):
        army = {"hebrew": "בהשגחת הרבנות הצבאית", "shape": "circle"}
        self.assertIn("Rabbinate of the Israel Defense Forces (no ruling on record — check needed)", ask(OK, army)["say"])

    def test_what_is_printed_beside_each(self):
        kinds = (("Vaad of Nowhere Springs", "D"), ("Vaad of Elsewhere Falls", "Pareve"))
        out = answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [
            {"first": {"name": n, "beside": b}, "second": {"name": n, "beside": b}} for n, b in kinds]})
        said = [a["on_the_label"] for a in (out["answer"], *out.get("other_seals", []))]
        self.assertEqual(" ".join(said).upper().replace(" · ", " "), "D PAREVE")


class SmallRules(unittest.TestCase):
    def test_a_list_for_beef_only_is_named_apart(self):
        by = CAT.recommended_by("badatz-beit-yosef")["recommended_by"]
        self.assertIn("Also on this list: Kosharot (Pesach beef list — imported beef only).", by)
        for key, agency in CAT.agencies.items():
            if agency["status"] == "recommended":
                self.assertRegex(CAT.recommended_by(key).get("recommended_by", "Recommended by: x"), r"^Recogni[sz]ed for import by |^Recommended by: [^ .]")

    def test_the_letters_of_a_seal_read_in_its_wording(self):
        for name in ("C.I.O.P.", "CIOP"):
            with self.subTest(name):
                out = answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": {"name": name}, "second": {"name": name}}]})
                self.assertEqual([CAT.by_picture[c] for c in out["seals"][0]["pictures"]], ["kosher-supervision-c-i-o-p"] * 3)

    def test_the_dairy_letters_after_a_name(self):
        for text, codes in (("OK DE", ["DE"]), ("OU D", ["D"]), ("ZKG M", ["M"]), ("Rabbinat de", []), ("Beth Din de Lyon", []), ("Grand Rabbinat de", []), ("Rabbi M", [])):
            with self.subTest(text):
                self.assertEqual(split_status(text)[1], codes)


if __name__ == "__main__":
    unittest.main()
