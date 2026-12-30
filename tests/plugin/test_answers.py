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


def looking_for(key, **seal):
    """The answer when the package carries the seal of this agency, and every other picture that is shown is different. Also: all that were shown."""
    given, shown = {"photo": {"quality": "good"}, "product": "Crackers", "searched": True, "seals": [{"first": seal, "second": dict(seal)}]}, []
    out = answers.package(CAT, given)
    while out["next"] in ("compare", "ask"):
        codes, s = out["seals"][0]["pictures"], given["seals"][0]
        shown += codes
        if out["next"] == "compare":
            s.update({k: s.get(k, []) + [c for c in codes if (CAT.by_picture[c] == key) == (k == "same")] for k in ("same", "different")})
        else:
            s["picked"] = next((c for c in codes if CAT.by_picture[c] == key), "none")
        out = answers.package(CAT, given)
    return out["answer"], {CAT.by_picture[c] for c in shown}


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
        for label, says in (("", "(kitniyot not known) — the label does not say whether it has any"), ("Contains no kitniyot", "the label says it has no kitniyot"),
                            ("ללא קטניות", "the label says it has no kitniyot"), ("Contains soy", "(kitniyot not known) — the label does not say whether it has any")):
            with self.subTest(label):
                self.assertIn(says, ask(OK, label="Kosher for Passover. " + label, passover=True)["passover"])

    def test_the_kitniyot_wording_is_quoted(self):
        for label, words in (("לאוכלי קטניות", "(for kitniyot eaters / contains kitniyot)"), ("לאוכלי לפתית", "לאוכלי לפתית (for those who eat canola)"),
                             ("מכיל קנולה", "מכיל קנולה (contains canola)")):
            with self.subTest(label):
                self.assertIn(words + ", and the symbol was identified as OK Kosher", ask(OK, label=label, passover=True)["say"])

    def test_kosher_for_those_who_eat_kitniyot(self):
        head = "✅ Recommended — OK Kosher Certification"
        for label, who in (("כשר לפסח קטניות", "kitniyot"), ("כשר לפסח לאוכלי קטניות", "kitniyot"), ("כשר לפסח. מכיל קטניות", "kitniyot"), ("קטניות. כשר לפסח תשפ״ז", "kitniyot"),
                           ("Kosher for Passover - Kitniyot", "kitniyot"), ("Kosher for Passover for kitniyot eaters", "kitniyot"), ("Kosher for Passover. Contains kitniyos", "kitniyot"),
                           ("כשר לפסח לאוכלי לפתית", "canola"), ("כשר לפסח לאוכלי קטניות ולפתית", "kitniyot")):
            with self.subTest(label):
                out = ask(OK, label=label, passover=True)
                self.assertEqual(out["headline"], head + " — kosher for Passover for those who eat " + who)
                self.assertTrue(out["passover"].startswith("Kosher for Passover wording read on the label — for those who eat %s." % who), out["passover"])
                out = ask(OK, label=label)                      # not asked about Passover
                self.assertEqual(out["headline"], head)
                self.assertIn("On Passover it is only for those who eat " + who, out["say"])
        for label, tail in (("כשר לפסח ללא קטניות", ", no kitniyot"), ("כשר לפסח ללא חשש קטניות", ", no kitniyot"), ("Kosher for Passover. No kitniyot", ", no kitniyot"),
                            ("Kosher for Passover, kitniyot free", ", no kitniyot"), ("כשר לפסח", " (kitniyot not known)"), ("כשר לפסח. מכיל סויה", " (kitniyot not known)")):
            with self.subTest(label):
                out = ask(OK, label=label, passover=True)
                self.assertEqual(out["headline"], head + " — kosher for Passover" + tail)
                self.assertNotIn("those who eat", " ".join(map(str, out.values())))
        self.assertEqual(ask(OK, label="לא כשר לפסח. קטניות", passover=True)["headline"], "⚠️ Check needed — OK Kosher Certification")
        out = ask({"letters": "K", "shape": "triangle"}, label="כשר לפסח קטניות", passover=True)
        self.assertEqual(out["headline"], "❌ Not recommended — Triangle K")
        over = ask(OK, label="כשר לפסח תשפ״ה לאוכלי קטניות", passover=True)          # that Passover is past
        self.assertEqual(over["headline"], head)
        self.assertIn("The label names a Passover that is over", over["passover"])

    def test_the_headline_names_the_hechsher_that_covers_passover(self):
        star, ou = {"letters": "K", "shape": "star", "star_points": 5}, {"letters": "U", "shape": "circle"}
        tail = " — kosher for Passover for those who eat kitniyot"
        for ok, other, head in ((ou, dict(star, status_words="Kosher for Passover - Kitniyot"), "✅ Recommended — Star-K Kosher Certification" + tail),
                                (dict(ou, status_words="Kosher for Passover - Kitniyot"), star, "✅ Recommended — Orthodox Union" + tail),
                                (ou, {"letters": "K", "shape": "triangle", "status_words": "Kosher for Passover - Kitniyot"}, "✅ Recommended — Orthodox Union")):
            out = ask(ok, other, passover=True)
            self.assertEqual(out["headline"], head)
            self.assertIn("for those who eat kitniyot", out["passover"])

    def test_passover_printed_with_another_hechsher(self):
        ou, other = {"letters": "U", "shape": "circle"}, {"shape": "circle", "hebrew": "הרב פלוני מזוטרא כשר לפסח"}
        out = ask(ou, other, label="Kosher for Passover", passover=True)
        self.assertEqual(out["headline"], "✅ Recommended — Orthodox Union")
        self.assertIn(answers.OF_ANOTHER % ("Another symbol on the package has Passover wording of its own", "Orthodox Union"), out["passover"])
        for seals, label in (((ou,), "Kosher for Passover"), ((dict(ou, beside="P"), other), "Kosher for Passover"), ((dict(ou, status_words="Kosher for Passover"), other), ""),
                             ((ou, {"letters": "K", "shape": "triangle"}), "Kosher for Passover")):
            with self.subTest(seals=seals):
                out = ask(*seals, label=label, passover=True)
                self.assertIn("Orthodox Union — kosher for Passover", out["headline"])
                self.assertNotIn(answers.OF_ANOTHER % ("Another symbol on the package has Passover wording of its own", "Orthodox Union"), out["passover"])

    def test_kitniyot_is_about_passover_only(self):
        say = ask({"letters": "K", "shape": "star", "star_points": 5}, {"letters": "CRC", "name": "Chicago Rabbinical Council", "shape": "triangle"}, label="לאוכלי קטניות")["say"]
        for name in ("Star-K Kosher Certification", "cRc Chicago Rabbinical Council"):
            self.assertRegex(say.split("For the rest of the year: ")[1], re.escape(name) + " is recommended")


class NoPicture(unittest.TestCase):
    """A symbol whose letters are on record, when no picture of it is there or matches."""

    def none(self, second=None, same=(), **first):
        """Every picture was compared, and none but those in "same" is like it."""
        given = {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": first, "second": dict(second or first), "same": list(same), "different": [c for c in CAT.by_picture if c not in same]}]}
        out = answers.package(CAT, given)
        if out["next"] == "ask":
            given["seals"][0]["picked"] = "none"
            out = answers.package(CAT, given)
        return out["answer"]

    def test_who_a_line_of_words_names(self):
        named = lambda line: [k for _, there in answers.supervisors(CAT, line) for k in there]
        for key, lines in {
                "orthodox-union": ("Certified by the Orthodox Union…", "Certified by the OU...", "Certificado por OU", "Certifié par l'OU", "Certificato da OU", "Certificado por la OU", "O.U. Certified", "OU, New York", "בהשגחת OU", "This product is certified kosher by the Orthodox Union",
                                   "Under the supervision of the Orthodox Union, Rabbi Genack", "מוצר זה כשר בהשגחת OU", "כשר לפסח בהשגחת ה-OU", "Cacher pour Pessah sous le contrôle de l'Orthodox Union",
                                   "Kosher for Passover under the supervision of the Union of Orthodox Jewish Congregations"),
                "crc-chicago-rabbinical-council": ("This product is certified Kosher by the Chicago Rabbinical Council",), "dallas-kosher-vaad-hakashrus-of-dallas": ("This product is certified kosher by the Vaad Hakashrus of Dallas",),
                "badatz-belz-israel": ("מוצר זה כשר בהשגחת בית דין צדק קהל מחזיקי הדת",), "vaad-hair-of-montreal": ("Certifié casher par MK Montréal",), "kashruth-council-of-canada-cor": ("Certified by the Kashruth Council of Toronto",),
                "machon-l-kashrus-rabbi-unger": ("Under the supervision of Rabbi Mordechai Unger", "Rabbi M. Unger, New Square, NY"), "rav-avraham-dov-auerbach-tiberias": ("Under the supervision of Rabbi Avraham D. Oyerbach, Tiberias",),
                "vaad-kashrut-hague-kosher-certification-europe": ("Under the supervision of Rabbi P.A. Meyers",), "rabbi-shlomo-zvi-stern-debrecener-rav": ("בהשגחת הרה״ג ר׳ שלמה צבי שטערן שליט״א אב״ד דעברעצין",), "la-casa-judia-chabad-cali": ("Certificado por La Casa Judía (Chabad Cali)",),
                "ok-kosher-certification": ("Certifié par OK", "Certificado por O.K.", "Certified kosher by O.K. Kosher, New York", "Rabbi Don Yoel Levy, OK Kosher", "כשר לפסח בהשגחת ועד הכשרות אוקיי"),
                "kof-k-kosher-supervision": ("Kof-K, New York",), "manchester-beis-din": ("Manchester Beth Din...", "Made in the U.K. under the supervision of the Manchester Beth Din"),
                "kosher-miami-dade-vaad": ("Certified by Kosher Miami, Miami Beach, Florida", "Certified by Kosher Miami, Florida", "Certifié par Kosher Miami"),
                "bir-badatz-iggud-rabbonim": ("Rabbi O.Y. Westheim - Manchester", "Rav O.Y. WESTHEIM, Dayan à Manchester"), "rabbi-menachem-meir-weissmandel": ("Rabbi Weissmandel, Monsey, NY",),
                "gateshead-kashrus-authority": ("Gateshead Kashrus Authority",), "kosher-supervision-c-i-o-p": ("C.I.O.P. Paris", "בהשגחת הרב הגאון מוהר״ר מרדכי ראטטענבערג שליט״א אב״ד דאגודת הקהילות וקהלת החרדים פאריס",
                                               "GRAND RABBI MORDEHAI ROTTENBERG RESPONSIBLE OF AGOUDAS HAKEHILOS AND KEHILAS HAHAREDIM PARIS", "Rabbi Mordehay Rottenberg, Chief Rabbi of the Orthodox Jewish Community of Paris", "Rabbi Mordechai Rottenberg", "SOUS LA SURVEILLANCE DU RAV MORDECHAI ROTTENBERG"),
                "badatz-beit-yosef": ("פסח כשל״פ רבנות ובדץ בית יוסף לאוכלי קטניות בלבד", "Badatz Beth Yossef", "Badaz Beit Yossef")}.items():
            for line in lines:
                with self.subTest(line):
                    self.assertEqual(named(line), [key])
        for line in ("Under the supervision of Dayan Schneebalg, Manchester", "Under the supervision of Rav Rosen, Monsey, New York", "Under the supervision of the New Square Vaad, Monsey, New York", "Rabbi Cohen, Gateshead",
                     "Kosher certified by the Beth Din, Sunderland. Made in the U.K.", "Under the supervision of R.K. Cohen, Brooklyn", "Under the supervision of B.D. Povarsky", "Supervised by A.K. Rosen, Vienna",
                     "Under the supervision of O.K. Rosen, Brooklyn", "Supervised by the R.C. of Greater Washington", "Rabbi Meir Cohen, Monsey", "Rabbi Sholom Cohen, Manchester", "Halak Beth Yossef", "Rabbi Mordechai Bistritzky, Tzfat", "Rabbi M. Seckbach", "Under the supervision of Rabbi C.M. Levy", "Hamburg Kosher",
                     "Kehal Yereim Paris, Rabbi Benitah"):
            with self.subTest(line):
                self.assertEqual(named(line), [])
        for line, both in {"Supervision: Rav Eliezer Wolff, Dayan d'Amsterdam": ["badatz-amsterdam", "top-k"], "Rabbinat de Genève": ["cig", "machsikei-hadass-geneva"]}.items():
            with self.subTest(line):
                self.assertEqual(sorted(named(line)), sorted(both))

    def test_what_is_on_record_is_told(self):
        for letters, name, says in (("KCJ", "", "The letters KCJ are on record for a symbol whose agency is not known. That symbol is not recommended."), ("AK", "", "That symbol is not recommended."), ("IKU", "IKU Italy", "There are conflicting rulings on IKU Italy."),
                                    ("KLF", "KLF (Rabbinat Loubavitch de France)", "for import (Aug 2026 list: only in its own country, France)"), ("WK", "WK (Western Kosher)", "That symbol is not recommended."),
                                    ("KJ", "", "The letters KJ are on record for a symbol whose agency is not known. That symbol is not recommended.")):
            with self.subTest(letters):
                out = self.none(letters=letters)
                self.assertTrue(out["headline"].startswith("⚠️ Check needed"), out)
                self.assertEqual("The letters on this symbol are those of %s." % name in out["say"], bool(name), out)
                self.assertIn(says, out["say"])
                self.assertIn(answers.NOT_CERTAIN if letters == "WK" else answers.NO_PICTURE_OF_IT, out["say"])
        for first in (dict(letters="BK"), dict(letters="KCJ", name="Vaad of Springfield"), dict(letters="K")):       # others use these letters too
            self.assertNotIn("letters", self.none(**first)["say"])

    def test_two_certifiers_in_one_line(self):
        line = "Certified kosher for Passover by O.K. Kosher, New York and Badats Igud Harabonim, Manchester"
        self.assertEqual([k for _, there in answers.supervisors(CAT, line) for k in there], ["ok-kosher-certification", "bir-badatz-iggud-rabbonim"])
        self.assertIn("Some rabbinic authorities do not rely on that import list", answers.in_words(CAT, {"in_words": ["Certified by Kentucky Kosher International"]})[0]["say"])

    def test_the_seals_that_packages_carry(self):
        for key, seal, head in (
                ("siks", dict(letters="K", shape="oval", marks=["dots"]), "⚠️ Check needed — SIKS"),
                ("vaad-kashrut-hague-kosher-certification-europe", dict(shape="oval", hebrew="פינחס אברהם מייערס כשר למהדרין אבד״ק האג חופ״ק אנטווערפען"), "ℹ️ Approved for import"),
                ("vaad-kashrut-hague-kosher-certification-europe", dict(shape="oval", hebrew="פינחס אברהם מייערס כשר למהדרין אב״ד בד״צ כשרות האג"), "ℹ️ Approved for import"),
                ("rabbi-moshe-seckbach", dict(letters="S", hebrew="כשר לפסח למהדרין בהשגחת הרב מרדכי זעקבאך ובנו הרב משה חיים", marks=["hebrew-ring"]), "✅ Recommended — Rabbi Moshe Seckbach"),
                ("rabbi-shlomo-zvi-stern-debrecener-rav", dict(letters="D", hebrew="בהשגחת הרה״ג ר׳ שלמה צבי שטערן שליט״א אב״ד דעברעצין יצ״ו", marks=["hebrew-ring"]), "✅ Recommended"),
                ("beth-din-de-paris-kbdp", dict(letters="K", name="BDP", marks=["star"]), "⚠️ Check needed — Beth Din de Paris (KBDP)"),
                ("beth-din-de-paris-kbdp", dict(letters="K", marks=["star"]), "⚠️ Check needed — Beth Din de Paris (KBDP)"),
                ("beth-din-de-paris-kbdp", dict(letters="K", shape="circle", marks=["dots"]), "⚠️ Check needed — Beth Din de Paris (KBDP)"),
                ("beth-din-de-paris-kbdp", dict(letters="K", shape="oval", marks=["dots"]), "⚠️ Check needed — Beth Din de Paris (KBDP)"),
                ("beth-din-de-paris-kbdp", dict(shape="double-circle", name="SOUS LE CONTROLE DU GRAND RABBINAT DE PARIS", hebrew="כשר"), "⚠️ Check needed — Beth Din de Paris (KBDP)"),
                ("rabbi-h-weinberger", dict(shape="oval", hebrew="הלל וויינבערגער אבד״ק סערדאהעלי דיין ומו״צ דק״ק ניטרא"), "⚠️ Check needed — Rabbi H. Weinberger"),
                ("klbd-london-beis-din", dict(letters="KLBD", shape="circle", hebrew="בהשגחת הבד״ץ דקהילה קדושה לונדון והמדינה"), "✅ Recommended"),
                ("new-square-beth-din-of-kashrus", dict(letters="NSKC", shape="diamond", hebrew="בהשגחת בד״ץ לעניני כשרות דשיכון סקווירא"), "✅ Recommended"),
                ("kosher-miami-dade-vaad", dict(letters="KM", shape="double-circle", hebrew="בהשגחת ועד הכשרות דמיאמי"), "✅ Recommended")):
            with self.subTest(key):
                self.assertTrue(looking_for(key, **seal)[0]["headline"].startswith(head), looking_for(key, **seal)[0]["headline"])
        self.assertIn("rav-avraham-dov-auerbach-tiberias", CAT.named("הרב א.ד. אוירבך אב״ד טבריה"))
        noted = {CAT.by_picture[c] for a in CAT.agencies.values() if a.get("printed_also") for c in a["pictures"]}
        self.assertEqual(noted, {"rabbi-moshe-seckbach", "beth-din-de-paris-kbdp"})

    def test_two_rabbis_with_the_same_seal(self):
        """Only the name in it tells the seal of Rabbi Moshe Seckbach from that of his father, whatever is called the same or picked."""
        ring = lambda words, **more: dict({"letters": "S", "shape": "none", "marks": ["hebrew-ring"], "hebrew": words}, **more)
        father, son = "בהשגחת הרב מרדכי זעקבאך", "בהשגחת הרב מרדכי זעקבאך ובנו הרב משה חיים"
        def says(first, second=None, **said):
            given = {"photo": {"quality": "good"}, "product": "Wine", "searched": True, "seals": [{"first": first, "second": dict(second or first)}], **said}
            out = answers.package(CAT, given)
            while out["next"] in ("compare", "ask"):
                s, codes = given["seals"][0], out["seals"][0]["pictures"]
                his = [c for c in codes if CAT.by_picture[c] == "rabbi-moshe-seckbach"]
                if out["next"] == "compare":
                    s.update(same=s.get("same", []) + his, different=s.get("different", []) + [c for c in codes if c not in his])
                else:
                    s["picked"] = (his or ["none"])[0]
                out = answers.package(CAT, given)
            return out["answer"]
        for words in (father, father + " אב״ד דק״ק שטראסבורק", "כשר למהדרין בהשגחת הרה״ג מרדכי זעקבאך", "בהשגחת הגאון ר׳ מרדכי זעקבאך"):
            for shape in ({}, {"shape": "circle", "marks": []}):
                self.assertEqual(says(ring(words, **shape))["headline"], "⚠️ Check needed — Rabbi Mordechai Seckbach", words)
        for first, second in ((ring(""),) * 2, (ring("", shape="circle"), {"letters": "S", "shape": "circle"})):
            self.assertEqual(says(first, second)["say"], answers.TOO_SMALL)
        lace = lambda **more: dict({"letters": "S", "shape": "rosette", "hebrew": ""}, **more)       # the border of the son's seal alone
        for mark in (lace(), lace(hebrew="כשר לפסח מהדרין בהשגחת הרב מ.ח. זעקבאך מיסודו של הרב מרדכי זעקבאך זצ״ל"), lace(hebrew="… זעקבאך …"), lace(shape="none", marks=["wax-edge"]),
                     lace(hebrew="… הרב מרדכי זעקבאך …"), ring("כשר לפסח מהדרין בהשגחת הרב מ.ח. זעקבאך"), ring("בהשגחת הרב מ״ח זעקבאך"), ring("בהשגחת … מיסודו של הרב מרדכי זעקבאך")):
            self.assertEqual(says(mark)["headline"], "✅ Recommended — Rabbi Moshe Seckbach", mark)
        for other in (ring(father, marks=["hebrew-ring", "wax-edge"]), ring(father, shape="rosette")):       # one reading saw the son's border around the father's name
            self.assertNotIn("Recommended", says(ring(father), other)["headline"])
            self.assertEqual(self.none(**ring(father), second=other)["headline"], "⚠️ Check needed — it may be Rabbi Mordechai Seckbach")
        for first, second in ((ring("בהשגחת הרב מרדכי …"),) * 2, (ring(father), ring("בהשגחת הרב מרדכי …")), (ring(son), ring(father))):
            out = says(first, second)
            self.assertEqual((out["headline"], out["say"]), ("⚠️ Check needed", answers.CUT_OFF), first)
        for mark in (ring(son), ring("בהשגחת הרב מרדכי … ובנו הרב משה חיים …", letters="SK"), {"letters": "S", "shape": "circle"}, {"letters": "S", "shape": "circle", "hebrew": "כ"}):
            self.assertEqual(says(mark)["headline"], "✅ Recommended — Rabbi Moshe Seckbach", mark)
        plain = {"letters": "S", "shape": "circle"}         # what stands beside a seal without wording, or elsewhere on the package
        for given in ({"first": dict(plain, status_words="כשר לפסח " + father)}, {"first": plain, "in_words": [father]}, {"first": plain, "label": "Under the supervision of Rabbi Mordechai Seckbach"}):
            self.assertEqual(says(**given)["headline"], "⚠️ Check needed — Rabbi Mordechai Seckbach", given)
        self.assertEqual(says(plain, in_words=["בהשגחת הרב מרדכי …"])["say"], answers.TOO_SMALL)
        self.assertNotIn("Recommended", says(dict(plain, name="Rabbi Mordechai Seckbach"))["headline"])
        for given in ({"first": plain, "in_words": [son]}, {"first": dict(plain, status_words="כשר לפסח למהדרין")}, {"first": plain, "in_words": ["בהשגחת הרב כהן"]}, {"first": dict(plain, name="Rabbi Moshe Seckbach")}):
            self.assertTrue(says(**given)["headline"].startswith("✅ Recommended — Rabbi Moshe Seckbach"), given)

    def test_a_photo_that_does_not_let_one_compare(self):
        for quality, says in (("good", answers.RULED_OUT), ("fair", answers.NOT_CLEAR), ("poor", answers.NOT_CLEAR)):
            seen, out = [], {"next": "compare"}
            while out["next"] == "compare":
                r = {"letters": "U", "shape": "circle"}
                out = answers.package(CAT, {"photo": {"quality": quality}, "product": "Crackers", "seals": [{"first": r, "second": dict(r), "different": list(seen)}]})
                seen += [c for x in out.get("seals", []) for c in x["pictures"]]
            self.assertEqual(out["answer"]["say"], says, quality)

    def test_what_is_cut_off(self):
        for r, says in ((dict(name="MIAM…"), answers.CUT_OFF), (dict(hebrew="הרבנות…"), answers.CUT_OFF), (dict(name="…"), answers.TOO_SMALL), (dict(hebrew="ק…"), answers.TOO_SMALL),
                        (dict(status_words="Kosher for Pass…"), answers.TOO_SMALL), (dict(letters="ZQ", status_words="under the supervision of Rabbi Zelm…"), answers.CUT_OFF),
                        (dict(hebrew="…", status_words="בהשגחת"), answers.TOO_SMALL), (dict(hebrew="בהשגחת הב…"), answers.TOO_SMALL), (dict(name="Certified by …"), answers.TOO_SMALL),
                        (dict(name="Certified by Rabbi …"), answers.TOO_SMALL), (dict(name="Certified by Rabbi Moshe …"), answers.CUT_OFF), (dict(hebrew="בהשגחת הרב משה …"), answers.CUT_OFF)):
            self.assertEqual(self.none(**dict(r, shape="circle"))["say"], says, r)
        for r in (dict(letters="ZQ", status_words="KOSHER DAI…"), dict(name="Vaad of Springville", status_words="Kosher for Pass…")):      # the seal itself was read in full
            self.assertNotIn(self.none(**dict(r, shape="circle"))["say"], (answers.CUT_OFF, answers.TOO_SMALL), r)

    def test_a_picture_that_is_ruled_out_is_not_asked_about(self):
        given = lambda **more: {"photo": {"quality": "good"}, "product": "Crackers", "searched": True, "seals": [dict({"first": r, "second": dict(r)}, **more)]}
        for r, says in ((dict(letters="K", shape="star", star_points=6), answers.RULED_OUT), (dict(shape="circle", hebrew="חתם סופר"), answers.RULED_OUT),
                        (dict(letters="MK", shape="circle"), "The letters on this symbol are those of ")):
            with self.subTest(r):
                seen, out = [], answers.package(CAT, given())
                while out["next"] == "compare":
                    self.assertFalse(set(seen) & set(out["seals"][0]["pictures"]))
                    seen += out["seals"][0]["pictures"]
                    out = answers.package(CAT, given(different=list(seen)))
                self.assertTrue(seen)
                self.assertEqual((out["next"], out["answer"]["headline"], out["answer"]["say"].startswith(says)), ("answer", "⚠️ Check needed", True), out)
        r = dict(letters="K", shape="circle", marks=["star"])         # more pictures than one sheet: a reader who writes down only the last sheet is not sent round
        first = answers.package(CAT, given())["seals"][0]["pictures"]
        second = answers.package(CAT, given(different=first))
        self.assertEqual(second["next"], "compare")
        self.assertNotEqual(answers.package(CAT, given(different=second["seals"][0]["pictures"]))["next"], "compare")

    def test_a_p_is_not_called_wording(self):
        line = lambda **seal: ask(dict(OK, **seal), passover=True)["passover"]
        self.assertTrue(line(beside="P").startswith("The P beside the symbol means Kosher for Passover"))
        self.assertTrue(line(beside="P", status_words="Kosher for Passover").startswith("Kosher for Passover wording read on the label"))
        for word in ("Passover", "לפסח", "P · Passover"):
            self.assertTrue(line(beside=word).startswith("Kosher for Passover wording read on the label"), word)
        self.assertTrue(line().startswith("not confirmed for Pesach"))

    def test_a_bottle_that_a_list_names(self):
        """What a list says of the very bottle comes before "no hechsher needed", also from a list that has run out."""
        said = lambda name, day: answers.package(CAT, {"photo": {"quality": "good"}, "product": name, "searched": True, "seals": [], "needs_symbol": "usually-not", "today": day})["answer"]
        for day in ("2026-12-30", "2027-01-03"):
            for name, head in {"Glenmorangie Signet Highland Single Malt Scotch Whisky": "❌ Glenmorangie Signet: Not recommended", "Glenfiddich 12 Year Old Single Malt Scotch Whisky": "❌ Glenfiddich 12 Year Old: Not recommended",
                               "Auchentoshan Springwood Single Malt Scotch Whisky": "⚠️ Auchentoshan Spring Wood: Check needed", "Lagavulin 16 Year Old Single Malt Scotch Whisky": "ℹ️ Usually no hechsher needed",
                               "Glenlivet Founder's Reserve Single Malt Scotch Whisky": "ℹ️ Usually no hechsher needed", "Zebra Scotch whisky": "ℹ️ Usually no hechsher needed"}.items():
                with self.subTest(name, day=day):
                    self.assertEqual(said(name, day)["headline"], head)
        self.assertIn("STAR-K", said("Lagavulin 16 Year Old Single Malt Scotch Whisky", "2026-12-30")["say"])
        self.assertIn("It said: Not recommended on the cRc list.", said("Glenfiddich 12 Year Old Single Malt Scotch Whisky", "2027-01-03")["say"])
        self.assertIn("It said: Certified by KLBD only when bearing its symbol", said("Laphroaig 10 Year Old Islay Single Malt Scotch Whisky", "2027-01-03")["say"])

    def test_the_name_as_the_label_has_it(self):
        """The words for the kind of whisky, and how the age is written, change nothing."""
        said = lambda name: answers.package(CAT, {"photo": {"quality": "good"}, "product": name, "searched": True, "seals": [], "needs_symbol": "usually-not", "today": "2026-12-30"})["answer"]
        no, check, disagree, usual = "❌ %s: Not recommended", "⚠️ %s: Check needed", "⚠️ %s: Lists disagree — check which applies", "ℹ️ Usually no hechsher needed"
        for name, head in {
                "Highland Park 12 Year Old Single Malt Scotch Whisky": no % "Highland Park 12 Year", "Johnnie Walker Blue Label Blended Scotch Whisky": no % "Johnnie Walker Blue Label",
                "Dewar's 15 Year Old Blended Scotch Whisky": no % "Dewars 15 Year Old", "Chivas Regal XV Blended Scotch Whisky": no % "Chivas Regal XV",
                "The Dalmore Highland Single Malt Scotch Whisky Aged 12 Years": no % "Dalmore 12 Year Old", "The Glenlivet 18 Years of Age Single Malt Scotch Whisky": no % "Glenlivet 18 Year Old",
                "Arran 12 Year Old Single Malt Scotch Whisky": no % "Arran 12", "Isle of Arran 16 Year Old Single Malt Scotch Whisky": no % "Arran 16", "Johnnie Walker Swing Blended Scotch Whisky": no % "Johnnie Walker Swing",
                "Tullamore D.E.W. Original Triple Distilled Irish Whiskey 40% alc/vol 750 ml": no % "Tullamore D.E.W. Original",
                "Colonel E.H. Taylor Small Batch Kentucky Straight Bourbon Whiskey": no % "Colonel E.H. Taylor All Varieties", "Kentucky Owl Kentucky Straight Bourbon Whiskey": check % "Kentucky Owl All Varieties",
                "Highland Park Viking Honour 12 Year Old Single Malt Scotch Whisky": check % "Highland Park 12 Year", "Glenfiddich Special Reserve 12 Year Old Single Malt Scotch Whisky": check % "Glenfiddich 12 Year Old",
                "Redbreast 12 Year Old Single Pot Still Irish Whiskey": check % "Redbreast", "Laphroaig Islay Single Malt Scotch Whisky Aged 10 Years": disagree % "Laphroaig Islay Single Malt Scotch Whisky 10 Year Old",
                "Wild Turkey Kentucky Straight Bourbon Whiskey": disagree % "Wild Turkey Bourbon Unflavored", "Speyburn 10 Highland Single Malt Scotch Whisky": "⚠️ Speyburn 10 Year Old: Check needed — conflicting rows on the cRc list",
                "Johnnie Walker Black Label Blended Scotch Whisky Aged 12 Years": usual, "The Glenlivet 12 Year Old Single Malt Scotch Whisky": usual, "Dewar's White Label Blended Scotch Whisky": usual,
                "FEW Spirits American Whiskey": usual, "Barton Vodka": usual, "Kirkland Signature Irish Whiskey": usual}.items():
            with self.subTest(name):
                self.assertEqual(said(name)["headline"], head)
        self.assertIn('The cRc list has "Highland Park 12 Year", without the rest of this name: Not recommended', said("Highland Park Viking Honour 12 Year Old Single Malt Scotch Whisky")["say"])
        self.assertIn('The STAR-K list has "Aberlour", without the rest of this name: Not recommended', said("Aberlour A'bunadh Alba Speyside Single Malt Scotch Whisky")["say"])

    def test_the_brand_and_the_kind_of_whisky_apart(self):
        """The label names the brand, and the kind stands beside it."""
        said = lambda name, kind: answers.package(CAT, {"photo": {"quality": "good"}, "product": name, "product_type": kind, "searched": True, "seals": [], "needs_symbol": "usually-not", "today": "2026-12-30"})["answer"]
        no, check, usual = "❌ %s: Not recommended", "⚠️ %s: Check needed", "ℹ️ Usually no hechsher needed"
        for name, kind, head in (
                ("Noble Oak", "bourbon whiskey", no % "Noble Oak Bourbon"), ("Noble Oak", "rye whiskey", usual), ("Trader Joe's", "vodka", usual), ("Kirkland Signature", "vodka", usual),
                ("Sazerac", "straight rye whiskey", no % "Sazerac Rye All Varieties"), ("Sazerac 6 Year", "rye whiskey", check % "Sazerac Rye All Varieties"), ("Sazerac", "bourbon", usual),
                ("Ten High", "bourbon whiskey", no % "Ten High All Varieties"), ("1792 Small Batch", "Kentucky straight bourbon whiskey", check % "1792 Bourbon All Varieties"),
                ("Pappy Van Winkle's Family Reserve", "bourbon whiskey", check % "Pappy Van Winkle All Varieties"), ("FEW Straight Bourbon Whiskey", "bourbon whiskey", no % "FEW Spirits Bourbon Whiskey"),
                ("Green Spot Irish Whiskey", "Irish whiskey", no % "Green Spot Single Pot Still Irish Whiskey"), ("Bushmills Irish Whiskey", "Irish whiskey", no % "Bushmills Original"),
                ("Bushmills 14 Year Old Single Malt Irish Whiskey", "Irish whiskey", usual), ("Monkey Shoulder Blended Malt Scotch Whisky", "Scotch whisky", usual),
                ("Jim Beam Black Extra-Aged Kentucky Straight Bourbon Whiskey", "bourbon whiskey", check % "Jim Beam Black"), ("Absolut Country of Sweden Vodka", "vodka", check % "Absolut Vodka")):
            with self.subTest("%s, %s" % (name, kind)):
                self.assertEqual(said(name, kind)["headline"], head)

    def test_an_offered_picture_can_be_picked(self):
        """After the comparing, whatever is still asked about is taken as the answer."""
        r, seen, offered = {"letters": "K", "shape": "circle"}, [], None
        seal = lambda **more: {"photo": {"quality": "good"}, "product": "Pretzels", "seals": [dict({"first": r, "second": dict(r), "different": seen}, **more)]}
        for _ in range(9):
            out = answers.package(CAT, seal())
            if out["next"] == "ask":
                offered = out["seals"][0]["pictures"]
                break
            seen += out["seals"][0]["pictures"][:10]
        self.assertTrue(offered and not set(offered) & set(seen))
        for code in offered:
            self.assertEqual(answers.package(CAT, seal(picked=code))["next"], "answer", code)

    def test_a_picture_from_the_second_sheet(self):
        r = {"letters": "K", "shape": "double-circle"}
        self.assertIn("(TOP-K)", self.none(**r, same=[CAT.looks("top-k")[0]])["headline"])

    def test_two_seals_each_told_what_is_true_of_it(self):
        r, seen, out = {"letters": "U", "shape": "circle"}, [], {"next": "compare"}
        while out["next"] == "compare":
            whose = {"hebrew": "בהשגחת הרב פלוני אלמוני", "shape": "circle"}
            out = answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": r, "second": dict(r), "different": list(seen)}, {"first": whose, "second": dict(whose)}]})
            seen += [c for x in out.get("seals", []) for c in x["pictures"]]
        self.assertEqual((out["read"], [x["say"] for x in out["other_seals"]]), (["בהשגחת הרב פלוני אלמוני"], [answers.RULED_OUT]))

    def test_named_beside_another_picture(self):
        """The whole name is printed, or the letters of only one agency, and its picture does not match."""
        for r, whose, how in (({"letters": "KF", "shape": "octagon"}, "KF Kosher & Kehillas Mehadrin; Beis Din of Kehillas Federation", "The letters on this symbol"),
                              ({"name": "Machon L'Kashrus", "hebrew": "מכון לכשרות בהשגחת הרב מרדכי אונגאר דומ״ץ במאנסי", "shape": "circle"}, "Machon L'Kashrus Rabbi Unger", "The name on this symbol"),
                              ({"hebrew": "ע״י בד״צ העדה החרדית ירושלים", "shape": "circle"}, "Beth Din Zedek of Eda HaCharedith of Jerusalem", "The name on this symbol")):
            seen, out = [], {"next": "compare"}
            while out["next"] == "compare":
                out = answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": r, "second": dict(r), "different": list(seen)}]})
                seen += [c for x in out.get("seals", []) for c in x["pictures"]]
            with self.subTest(whose):
                self.assertTrue(seen)
                self.assertEqual(out["answer"]["headline"], "⚠️ Check needed — it may be " + whose)
                self.assertTrue(out["answer"]["say"].startswith(how) and answers.OTHER_PICTURE in out["answer"]["say"], out["answer"]["say"])

    def test_a_rabbi_who_stands_behind_two(self):
        both, one = ["badatz-amsterdam", "top-k"], ["badatz-amsterdam"]
        for line, ids in (("Rabbi Eliezer Wolff", both), ("Rav Eliezer WOLFF, Dayan d'Amsterdam", both), ("Under the supervision of Badatz Amsterdam, Dayan Eliezer Wolff", one), ("בהשגחת בד״ץ אמסטרדם הרב אליעזר וולף", one)):
            self.assertEqual(sorted(answers.supervisors(CAT, line)[0][1]), ids, line)

    def test_the_only_one_with_these_letters(self):
        out = self.none(letters="EEK", shape="oval", name="KOSHER")
        self.assertEqual(out["headline"], "⚠️ Check needed — it may be EEK (East European Kosher Certification)")
        self.assertIn("EEK (East European Kosher Certification) is not recommended. The Chief Rabbinate of Israel does recognize", out["say"])

    def test_a_name_or_letters_that_no_picture_shows(self):
        for seal, name, says in ((dict(letters="KKY", shape="circle"), "Kentucky Kosher International", "No list here recommends Kentucky Kosher International. The Chief Rabbinate of Israel does recognize"), (dict(letters="CUPK"), "CupK (Cup-K)", "has no ruling on record"),
                                 (dict(letters="K", shape="square"), "Square K / NSK", "is not recommended"), (dict(shape="box", hebrew="כשר למהדרין בהשגחת הרב מאיר אלול"), "Rav Meir Elul", "is not recommended")):
            with self.subTest(name):
                out = self.none(**seal)
                self.assertEqual(out["headline"], "⚠️ Check needed — it may be " + name)
                self.assertIn(("The letters" if "letters" in seal else "The name") + " on this symbol ", out["say"])
                for part in (says, answers.NO_PICTURE_OF_IT):
                    self.assertIn(part, out["say"])

    def test_a_k_with_a_drawing_is_no_plain_k(self):
        for seal in (dict(marks=["palm"]), dict(marks=["menorah"]), dict(shape="hexagon"), dict(shape="shield"), dict(shape="other", marks=["building"])):
            with self.subTest(seal):
                self.assertEqual(self.none(letters="K", **seal)["headline"], "⚠️ Check needed")
        for seal in (dict(shape="none"), dict(shape="none", name="KOSHER")):
            self.assertEqual(ask(dict(letters="K", **seal))["headline"], "❌ Not recommended — Plain K")

    def test_everyone_who_uses_the_letters(self):
        """Every picture of theirs is offered first, and those without one are all named."""
        offered = lambda **r: {CAT.by_picture[c] for c in answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": r, "second": r}]})["seals"][0]["pictures"]}
        for r, there in ((dict(letters="NSK", shape="circle"), {"new-square-beth-din-of-kashrus", "nova-scotia-kosher-nsk"}), (dict(letters="BKS", shape="circle"), {"behr-bks"}),
                         (dict(letters="KS", shape="box"), {"organization-of-orthodox-kashruth-supervision"}), (dict(letters="KR", shape="diamond"), {"chief-rabbinate-of-russia"}),
                         (dict(letters="AK", shape="diamond"), {"israelitische-orthodoxe-gemeente-machzikei-hadass"}), (dict(letters="K", shape="tablet"), {"tablet-k", "lamed-k"})):
            with self.subTest(r):
                self.assertLessEqual(there, offered(**r))
        self.assertIn("are those of HK (Vaad Hakashruth Hamilton), Home Kosher (HK) or Rabbinat Hamburg.", self.none(letters="HK", shape="double-circle")["say"])
        self.assertNotIn("SHK", str(self.none(letters="SK", shape="circle")))          # the seals with SK are others'

    def test_a_name_that_was_read_in_full(self):
        self.assertEqual(self.none(letters="K", shape="hexagon", name="UKRAINIAN KOSHER")["say"], answers.RULED_OUT)
        self.assertIn("The name on this symbol is that of EEK", self.none(letters="EFK", shape="oval", hebrew="ועד הכשרות שע״י רבני מזרח אירופה")["say"])

    def test_letters_alone_never_recommend(self):
        for a in CAT.agencies.values():
            for letters in {re.sub("[^A-Z]", "", n) for n in a["names"] if re.fullmatch("[A-Z.]{2,6}", n)}:
                out = self.none(letters=letters)
                if a["status"] == "recommended":
                    self.assertFalse(out["headline"].startswith("✅"), (letters, out["headline"]))


class CutOff(unittest.TestCase):
    def test_only_pictures_that_hold_every_word_that_was_read(self):
        for name in ("Rabbinat de Par…", "Kosher Aust…"):
            with self.subTest(name):
                self.assertEqual(ask({"name": name, "shape": "circle"})["say"], answers.CUT_OFF)
        out, shown = looking_for("nobody", name="CONTROLE DU GRAND RABBINAT DE…", shape="circle")
        self.assertEqual((out["say"], shown), (answers.CUT_OFF, {"beth-din-de-paris-kbdp"}))
        for city in ("LYON", "STRASBOURG", "MARSEILLE"):
            self.assertNotIn("Paris", looking_for("nobody", name="SOUS LE CONTROLE DU GRAND RABBINAT DE " + city, hebrew="כשר", shape="double-circle")[0]["headline"])
        seal = {"hebrew": "בהשגחת הבד״ץ ירושלם עדה החר…", "shape": "box"}
        out = answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": seal, "second": dict(seal)}]})
        self.assertEqual({CAT.by_picture[c] for c in out["seals"][0]["pictures"]}, {"beth-din-zedek-of-eda-hacharedith-of-jerusalem"})
        self.assertTrue(ask({"hebrew": "בהשגחת בד״ץ מהדרין …", "shape": "circle", "marks": ["ribbon", "other"]})["headline"].endswith("Badatz Mehadrin (Rabbi Rubin)"))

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

    def test_the_wording_of_a_real_seal_in_words(self):
        for line, key in (("בהשגחת הבד״צ של אגודת ישראל", "badatz-agudat-israel"), ("בהשגחת הבד״צ בא״י מחזיקי הדת", "badatz-belz-israel"), ("mehadrin kashrus Texas", "mehadrin-kashrus-of-texas-mkt"),
                          ("KOSHER UNDER THE SUPERVISION OF THE RABBINATE OF ROME", "rome-rabbinate"), ("Under the supervision of B.D.Z. Mehadrin Horav Avraham Rubin", "badatz-mehadrin"),
                          ("בהשגחת בד״צ מקור חיים", "badatz-mekor-chaim"), ("Under supervision of Chief Rabbi of Croatia Kotel Da-Don", "croatia-kosher")):
            with self.subTest(line):
                self.assertEqual(next(iter(k for _, there in answers.supervisors(CAT, line) for k in there)), key)
        both = 'פינחס אברהם מייערס, כשר למהדרין, אב״ד בד״צ כשרות האג / בהשגחת בד״צ "בית יוסף", מיסודו של מרן מאור ישראל הגאון רבי עובדיה יוסף זצוק״ל'
        self.assertEqual({k for _, there in answers.supervisors(CAT, both) for k in there}, {"badatz-beit-yosef", "vaad-kashrut-hague-kosher-certification-europe"})
        for line in ("Under Rabbinical supervision", "ועד הכשרות", "Kosher certified by the Rabbinical Council", "בהשגחת הבד״צ", "United States", "Certified kosher by the Rabbinate"):
            with self.subTest(line):
                self.assertEqual([k for _, there in answers.supervisors(CAT, line) for k in there], [])

    def test_a_certifier_named_by_two_letters_in_words(self):
        said = lambda line: answers.in_words(CAT, {"in_words": [line]})[0]["say"]
        for line in ("Under the supervision of OU", "Under the supervision of the OU", "OU Kosher certified", "OU KOSHER", "Certified by the OU"):
            with self.subTest(line):
                self.assertIn("Orthodox Union is recommended", said(line))
                self.assertNotIn("more than one agency", said(line))
        self.assertIn("OK Kosher Certification is recommended", said("OK-certified"))
        self.assertIn("Kitniyot", said("OU Kitniyot"))
        for line in ("Certified kosher for Passover by O.K. Kosher, New York", "בהשגחת ועד הכשרות או.קיי"):
            self.assertIn("OK Kosher Certification is recommended", said(line))
        for line in ("Certifié par Orthodox Union", "Certifié casher par l'Orthodox Union", "Certificado por Orthodox Union", "O.U Certified", "O.U. Certified", "OU, New York",
                     "Certified by the Orthodox Union, New York, USA"):
            with self.subTest(line):
                self.assertIn("Orthodox Union is recommended", said(line))
                self.assertNotIn("more than one agency", said(line))
        for line in ("Under the supervision of the Orthodox Community of Springfield Union", "Union of Orthodox Rabbis", "Under supervision of Rabbi O.K. Smith", "Supervised by Rabbi J.K. Cohen"):
            with self.subTest(line):
                self.assertNotRegex(said(line), "is recommended|has no ruling")
        for line in ("EU certified organic", "US Kosher"):
            self.assertIn("does not match any agency on record", said(line))

    def test_no_recommended_card_says_identification_only(self):
        self.assertFalse([k for k, a in CAT.agencies.items() if a["status"] == "recommended" and "Identification only" in a["card"].get("symbol", "")])


class Titles(unittest.TestCase):
    """"Badatz" is a rabbinical court and "mehadrin" a level of kashrus. What stands with them tells whose hechsher it is."""
    ONLY = ("Badatz", "B'datz", "B.D.Z.", "BDZ Mehadrin", "Badatz Mehadrin", "B’datz Mehadrin", "Beis Din Tzedek", "Under the supervision of the Beth Din", "בד״ץ", "בהשגחת בד״ץ מהדרין",
            "בד״צ למהדרין", "בית דין צדק", "בי״ד צדק", "כשר למהדרין מן המהדרין", "Mehadrin Kashrus")
    said = staticmethod(lambda line: answers.in_words(CAT, {"in_words": [line]})[0]["say"])

    def test_in_words(self):
        for line in self.ONLY:
            with self.subTest(line):
                self.assertEqual([k for _, there in answers.supervisors(CAT, line) for k in there], [])
                self.assertTrue(answers.A_COURT in self.said(line) or answers.A_LEVEL in self.said(line))
        for line in ("Badatz Mehadrin Rabbi Cohen", "בד״ץ מהדרין הרב אברהם כהן", "בד״ץ מהדרין חיפה"):
            self.assertIn("does not match any agency on record", self.said(line))

    def test_no_title_is_anybodys_name(self):
        for key, a in CAT.agencies.items():
            for name in [*a["names"], *a.get("loose", {})]:
                if CAT.only_titles(name) and key not in CAT.rabbinates.ids:
                    self.assertNotIn(key, [k for _, there in answers.supervisors(CAT, name) for k in there], (key, name))

    def test_the_name_beside_it(self):
        for key, lines in {"badatz-mehadrin": ("בד״ץ מהדרין הרב אברהם רובין", "Badatz Mehadrin Rav Avraham Rubin", "B.D.Z. Mehadrin Horav Avraham Rubin", "בד״ץ הרב רובין"),
                           "beth-din-zedek-of-eda-hacharedith-of-jerusalem": ("B'datz Eidah Hachareidis", "Beis Din Tzedek of the Edah HaChareidis", "בי״ד צדק העדה החרדית",
                                                                             "under the supervision of the Badatz HaEdah HaCharedit of Yerushalayim"),
                           "ka-kosher-mexico": ("Supervisores en Calidad Kosher S.C.",),
                           "badatz-beit-yosef": ("B'datz Beis Yosef", "Badatz Bet Yosef"), "badatz-belz-israel": ("B'datz Belz",), "badatz-she-eris-yisroel": ("Badatz She'arit Israel",),
                           "badatz-agudat-israel": ("Badatz Agudas Yisroel",), "rabbi-chaim-yitzchok-eizik-landau": ("Rav Landau, Bnei Brak",)}.items():
            for line in lines:
                with self.subTest(line):
                    self.assertEqual([k for _, there in answers.supervisors(CAT, line) for k in there], [key])

    def test_on_a_seal(self):
        run = lambda **more: answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": r, "second": dict(r), **more}]})
        for line in self.ONLY:
            with self.subTest(line):
                r = {"shape": "circle", "hebrew" if re.search("[א-ת]", line) else "name": line}
                out = run()
                out = run(different=out["seals"][0]["pictures"]) if out["next"] == "compare" else out
                self.assertTrue(out["answer"]["say"].endswith(answers.ONLY_TITLES), out)
        r = {"shape": "circle", "hebrew": "בד״ץ מהדרין"}
        self.assertEqual({CAT.by_picture[c] for c in run()["seals"][0]["pictures"]}, {"badatz-mehadrin"})
        self.assertEqual(run(same=run()["seals"][0]["pictures"])["answer"]["headline"], "✅ Recommended — Badatz Mehadrin (Rabbi Rubin)")


class NoSymbol(unittest.TestCase):
    def test_a_food_that_is_not_kosher(self):
        for product, food in (("Smoked pork sausage", "pork"), ("Shrimp chips", "shrimp"), ("Lobster bisque", "lobster"), ("Smoked oysters", "oysters"), ("Oyster sauce", "oyster sauce"), ("Beef oyster sauce", "oyster sauce"), ("Oyster fillets", "oyster"), ("Oysters in shell", "oysters")):
            with self.subTest(product):
                self.assertEqual(ask(product=product)["say"], answers.NAMED_NOT_KOSHER % food)
        for product in ("Imitation crab", "Oyster mushrooms", "Vegan pork strips", "Rub for pork", "Crab apple jelly", "Oyster crackers", "Boneless chicken oyster thighs", "Turkey oysters", "Chicken thigh oyster", "Vegetarian oyster sauce", "Oyster shell calcium", "Beef oyster blade", "Oyster Bay wine", "Lobster mushrooms"):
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
                self.assertRegex(CAT.recommended_by(key).get("recommended_by", "Recommended by: x"), r"^Recommended by: [^ .]")

    def test_the_letters_of_a_seal_read_in_its_wording(self):
        for name in ("C.I.O.P.", "CIOP"):
            with self.subTest(name):
                out = answers.package(CAT, {"photo": {"quality": "good"}, "product": "Crackers", "seals": [{"first": {"name": name}, "second": {"name": name}}]})
                self.assertEqual([CAT.by_picture[c] for c in out["seals"][0]["pictures"]], ["kosher-supervision-c-i-o-p"] * 3)

    def test_the_dairy_letters_after_a_name(self):
        for text, codes in (("OK DE", ["DE"]), ("OU D", ["D"]), ("ZKG M", ["M"]), ("Rabbinat de", []), ("Beth Din de Lyon", []), ("Grand Rabbinat de", []), ("Rabbi M", [])):
            with self.subTest(text):
                self.assertEqual(split_status(text)[1], codes)

    def test_a_k_in_a_drawing_is_held_against_every_likely_seal(self):
        for key, seal in (("kof-k-kosher-supervision", {"shape": "circle"}), ("kof-k-kosher-supervision", {"shape": "circle", "marks": ["other"]}), ("kof-k-kosher-supervision", {"shape": "diamond"}),
                          ("kof-k-kosher-supervision", {"shape": "tablet", "marks": ["other"]}), ("kof-k-kosher-supervision", {"shape": "other"}), ("ches-kosher", {"shape": "other"}),
                          ("ches-kosher", {"shape": "none", "marks": ["other"]}), ("rcoc", {"shape": "other"}), ("blue-ribbon-kosher", {"shape": "rosette"}),
                          ("rabbi-yechiel-babad-tartikover-rav", {"shape": "rosette"}), ("lamed-k", {"shape": "tablet"})):
            with self.subTest(key=key, seal=seal):
                self.assertTrue(looking_for(key, letters="K", **seal)[0]["headline"].startswith("✅ Recommended"))

    def test_every_owner_of_the_letters_is_shown(self):
        out, _ = looking_for("nova-scotia-kosher-nsk", letters="NSK", shape="oval")
        self.assertEqual(out["headline"], "⚠️ Check needed — Nova Scotia Kosher (NSK)")
        self.assertEqual(looking_for("ok-kosher-certification", **OK)[1], {"ok-kosher-certification"})

    def test_what_is_said_of_a_picture(self):
        """"Did not match" only of a picture that was held against the seal."""
        self.assertIn("The picture we have of it did not match yours", looking_for("", letters="BKS", shape="circle")[0]["say"])
        given = {"photo": {"quality": "good"}, "product": "Crackers", "searched": True, "seals": [{"first": {"letters": "BKS", "shape": "circle"}, "second": {"letters": "BKS", "shape": "circle"}}]}
        self.assertNotIn("did not match", str(answers.package(CAT, given)))


if __name__ == "__main__":
    unittest.main()
