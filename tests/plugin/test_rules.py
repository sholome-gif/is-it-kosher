"""Rules that must never break, and the seals people most often confuse.

    python3 tests/plugin/test_rules.py
"""
import json
import os
import random
import re
import subprocess
import sys
import unittest
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SKILL = ROOT / "claude-plugin/skills/is-it-kosher"
sys.dont_write_bytecode = True
sys.path.insert(0, str(SKILL / "scripts"))
from kosherlib import answers, drinks, seals  # noqa: E402
from kosherlib.catalog import MARKS, SHAPES, Catalog  # noqa: E402

CAT = Catalog()
PHOTO = {"quality": "good"}


def seal(second=None, **first):
    return {"first": first, "second": dict(first) if second is None else second}


def ask(*found, **more):
    return answers.package(CAT, {"photo": PHOTO, "product": "Crackers", "seals": list(found), **more})


def settle(*found, real=None, **more):
    """Runs the steps the way Claude does. "real" is the agency whose seal is on the package: only its pictures are the same.
    Without it, the seal is taken to be the one agency the reading is sure of; when several fit, none of them."""
    out = ask(*found, **more)
    for _ in range(3):
        if out["next"] != "compare":
            break
        for step in out["seals"]:
            s = found[step["seal"] - 1]
            one = seals.judge(CAT, s, PHOTO, "")["state"] == "look"
            key = real or (CAT.by_picture[step["pictures"][0]] if one else None)
            s["same"] = s.get("same", []) + [c for c in step["pictures"] if CAT.by_picture[c] == key]
            s["different"] = s.get("different", []) + [c for c in step["pictures"] if CAT.by_picture[c] != key]
        out = ask(*found, **more)
    return out


def headline(out):
    return out["answer"]["headline"] if out["next"] == "answer" else out["next"]


OU = dict(letters="U", shape="circle")
SEALS = {
    "circled U": (OU, "✅ Recommended — Orthodox Union"),
    "circled U, kosher for Passover": (dict(letters="U", shape="circle", hebrew="כשר לפסח"), "✅ Recommended — Orthodox Union"),
    "OU, kosher for Passover": (dict(letters="OU", shape="none", hebrew="כשר לפסח"), "✅ Recommended — Orthodox Union"),
    "circled K": (dict(letters="K", shape="circle"), "✅ Recommended — OK Kosher Certification"),
    "K in a five-point star": (dict(letters="K", shape="star", star_points=5), "✅ Recommended — Star-K Kosher Certification"),
    "K with flag blocks": (dict(letters="K", shape="none", marks=["flag-blocks"]), "✅ Recommended — KOF-K Kosher Supervision"),
    "cRc in a triangle": (dict(letters="CRC", shape="triangle"), "✅ Recommended — cRc Chicago Rabbinical Council"),
    "plain K": (dict(letters="K", shape="none"), "❌ Not recommended — Plain K"),
    "K in a triangle": (dict(letters="K", shape="triangle"), "❌ Not recommended — Triangle K"),
    "K on two tablets": (dict(letters="K", shape="tablet"), "❌ Not recommended — Tablet-K"),
    "K in a shield": (dict(letters="K", shape="shield"), "ask"),        # more than one agency has one
    "Kosher Balkan": (dict(shape="circle", name="UNDER THE HOSHGOCHO OF KOSHER BALKAN RABBI YOEL KAPLAN"), "❌ Not recommended — BK Kosher (Balkan Kosher)"),
    "K in a six-point star": (dict(letters="K", shape="star", star_points=6), "⚠️ Check needed"),        # Gesher K, or nobody we know
    "K in a star, points not counted": (dict(letters="K", shape="star", star_points=-1), "ask"),
    "MK": (dict(letters="MK", shape="circle"), "⚠️ Check needed"),
    "KMD": (dict(letters="KMD", shape="none"), "⚠️ Check needed — it may be Magen David Mexico (KMD)"),
    "KMD, Mexico Kosher": (dict(letters="KMD", shape="oval", name="MEXICO KOSHER"),       # Miami's says KM or KDM
                           "ℹ️ Approved for import by the Chief Rabbinate of Israel, not on a list that recommends it — KMD"),
    "bare Badatz": (dict(hebrew="בד״ץ"), "⚠️ Check needed"),
    "bare Chatam Sofer": (dict(hebrew="חתם סופר"), "⚠️ Check needed"),
    "registered sign": (dict(letters="U", shape="circle", registered=True), "ask"),
    "circled K with Hebrew": (dict(letters="K", shape="circle", hebrew="הרב כהן"), "ask"),
    "copyright-like C": (dict(letters="C", shape="circle"), "⚠️ Check needed"),
}


class Known(unittest.TestCase):
    def test_seals(self):
        for name, (reading, expected) in SEALS.items():
            with self.subTest(name):
                self.assertEqual(headline(settle(seal(**reading))), expected)

    def test_steps(self):
        s = {"first": OU}
        self.assertEqual(ask(s)["next"], "read-again")
        s["second"] = OU
        out = ask(s)
        self.assertEqual(out["next"], "compare")
        own = [c for c in out["seals"][0]["pictures"] if c in CAT.agencies["orthodox-union"]["pictures"]]
        s.update(same=own, different=[c for c in out["seals"][0]["pictures"] if c not in own])
        self.assertTrue(headline(ask(s)).startswith("✅"))

    def test_a_k_in_an_oval_is_not_the_plain_k(self):
        """United Mehadrin prints a K in an oval, and the ring of OK Kosher looks oval on a can: hold their pictures against the photo."""
        s = seal(letters="K", shape="oval")
        shown = ask(s)["seals"][0]["pictures"]
        self.assertEqual({CAT.by_picture[c] for c in shown}, {"united-mehadrin-kosher", "ok-kosher-certification", "siks"})
        for key in ("united-mehadrin-kosher", "ok-kosher-certification"):
            same = [c for c in shown if CAT.by_picture[c] == key][:1]
            self.assertEqual(headline(ask(dict(s, same=same, different=[c for c in shown if c not in same]))), "✅ Recommended — " + CAT.agencies[key]["name"])
        none = dict(s, same=[], different=shown)
        self.assertEqual(headline(ask(none)), "⚠️ Check needed")
        self.assertEqual(headline(ask(seal(letters="K", shape="none"))), "❌ Not recommended — Plain K")

    def test_real_seals(self):
        """Every real seal is known: never another agency's answer, and its own picture is there whenever we ask."""
        sys.path.insert(0, str(ROOT / "tests/plugin"))
        import real_seals
        for key, r in real_seals.parse():
            with self.subTest(key, **{k: r[k] for k in ("letters", "shape", "name", "hebrew")}):
                self.assertRegex(real_seals.result(key, r), "^ok |^asks, shown$")

    def test_words_are_not_the_seal(self):
        s = seal(name="Orthodox Union")
        out = ask(s)
        self.assertEqual(out["next"], "compare")
        s["different"] = out["seals"][0]["pictures"]
        self.assertEqual(headline(ask(s)), "⚠️ Check needed — it may be Orthodox Union")

    def test_agencies_without_a_picture(self):
        full = dict(shape="circle", name="Riga Rabbinate")
        self.assertFalse(CAT.agencies["riga-rabbinate"]["pictures"])
        self.assertRegex(headline(ask(seal(**full))), "^ℹ️ Approved for import .* — Riga Rabbinate")
        self.assertEqual(headline(ask(seal(**full), photo=dict(PHOTO, quality="poor"))), "⚠️ Check needed — Riga Rabbinate")
        self.assertFalse(headline(ask(seal(dict(shape="circle", name="Rabbinate"), **full))).startswith("✅"))

    def test_no_seal_is_never_not_kosher(self):
        self.assertEqual(ask()["next"], "search")
        out = ask(searched=True)["answer"]
        self.assertEqual(out["headline"], "❌ No hechsher found on this photo")
        self.assertIn("does not mean it is not kosher", out["say"])

    def test_contradictions(self):
        for label, passover in (("Contains milk. DAIRY. Pareve", False), ("This product is not kosher", False), ("חלבי ובשרי", False),
                                ("Not for Passover", True), ("לאוכלי קטניות", False)):
            with self.subTest(label):
                self.assertTrue(headline(settle(seal(**OU), label=label, passover=passover)).startswith("⚠️ Check needed"))

    def test_the_outline_must_be_the_real_one(self):
        for letters, right, wrong in (("COR", "oval", ("heart", "triangle", "star", "scroll")), ("KSA", "box", ("heart", "triangle")),
                                      ("OU", "circle", ("triangle", "heart")), ("KF", "hexagon", ("star", "triangle"))):
            self.assertTrue(settle(seal(letters=letters, shape=right))["next"] == "answer", letters)
            for shape in wrong:
                points = {"star_points": 5} if shape == "star" else {}
                self.assertEqual(settle(seal(letters=letters, shape=shape, **points))["next"], "ask", (letters, shape))

    def test_a_picked_picture_says_what_the_lists_say(self):
        for key, a in CAT.agencies.items():
            for code in a["pictures"][:1]:
                out = ask(dict(seal(letters="", shape="other"), picked=code))["answer"]
                green = out["headline"].startswith("✅ Recommended")
                self.assertEqual(green, CAT.agencies[CAT.by_picture[code]]["status"] == "recommended", key)
                self.assertFalse(green and "no ruling on record" in out["say"] + out["why"], key)

    def test_a_recommended_answer_says_who_recommends_it(self):
        names = {x["id"]: x for x in CAT.load("lists")}
        for key, a in CAT.agencies.items():
            for code in a["pictures"][:1]:
                key = CAT.by_picture[code]
                out = ask(dict(seal(letters="", shape="other"), picked=code))["answer"]
                if not out["headline"].startswith("✅"):
                    self.assertFalse({"recommended_by", *(() if a["status"] == "import-only" else ("ask_link", "list_links"))} & set(out), key)
                    continue
                by, on = out["recommended_by"], {k for k, x in names.items() if key in x.get("who", ())}
                for k in on - {"ako", "group", "chief2026", "chief2017"}:
                    self.assertIn(names[k]["short"], by, key)
                self.assertNotIn("AKO", by)
                self.assertTrue(on - {"ako", "chief2026", "chief2017"}, key)
                self.assertEqual("ask_link" in out, bool(out.get("list_links")), key)
                self.assertEqual("ask_link" in out, bool(on - {"ako", "group", "Kansas City Vaad"}), key)
                for x in out.get("list_links", []):
                    self.assertTrue(x["link"].startswith("http") and "hbha.edu" not in x["link"], x)

    def test_the_import_list_is_no_recommendation(self):
        kmd = settle(seal(letters="KMD", shape="oval", name="MEXICO KOSHER"))["answer"]
        self.assertEqual(kmd["say"], "We identified the symbol. " + answers.SHOWN + " No list here recommends it. The Chief Rabbinate of Israel does recognize it for import (Aug 2026 list: "
                         "only in its own country, Mexico). That is import recognition, not a recommendation. " + answers.SOME_DO_NOT_RELY)
        self.assertNotIn("recommended_by", kmd)
        self.assertEqual((kmd["ask_link"], len(kmd["list_links"])), ("Do you want a link directly to the list?", 1))
        lists = {x["id"]: x["who"] for x in CAT.load("lists") if "who" in x and x["id"] != "ako"}
        for key, a in CAT.agencies.items():
            on = {name for name, who in lists.items() if key in who}
            if a["status"] in ("recommended", "import-only"):
                self.assertEqual(a["status"] == "import-only", on <= {"chief2026", "chief2017"}, key)
            if a["status"] == "import-only":
                self.assertIn("chief2026", on)
                self.assertNotRegex(" ".join(map(str, a["card"].values())), r"✓ Recommended|Recommended because", key)
        both = settle(seal(**OU), seal(letters="KMD", shape="oval", name="MEXICO KOSHER"))
        self.assertEqual(headline(both), "✅ Recommended — Orthodox Union")
        self.assertIn("KMD (approved for import by the Chief Rabbinate of Israel, not recommended by a list here)", both["answer"]["say"])
        label = settle(seal(letters="KMD", shape="oval", name="MEXICO KOSHER"), label="Not kosher for Passover", passover=True)
        self.assertNotIn("✅", headline(label))
        pesach = settle(seal(letters="KMD", shape="oval", name="MEXICO KOSHER"), label="Kosher for Passover. Kitniyot", passover=True)["answer"]
        self.assertIn("for those who eat kitniyot", pesach["passover"])

    def test_what_else_is_said_of_a_symbol_approved_for_import(self):
        nk = dict(name="National Kashrus", shape="circle")
        out = settle(seal(**nk), label="Pareve. Contains milk.")["answer"]
        self.assertEqual(out["headline"], "⚠️ Check needed — NK")
        self.assertIn("No list here recommends NK. The Chief Rabbinate of Israel does recognize NK for import", out["say"])
        out = settle(seal(**nk), label="Kosher for Passover for those who eat kitniyot")["answer"]
        self.assertTrue(out["headline"].startswith("ℹ️ Approved for import"))
        self.assertIn("On Passover it is only for those who eat kitniyot, as the label says.", out["say"])
        milan = CAT.agencies["milan-rabbinate"]["pictures"][0]
        for found in ((seal(hebrew="רבנות מילאנו", shape="circle"),), (dict(seal(hebrew="רבנות מילאנו", shape="circle"), picked=milan),), (seal(hebrew="רבנות מילאנו", shape="circle"), seal(hebrew="רבנות ראשית רומא", shape="circle"))):
            out = settle(*found, product="Antimo Caputo gluten-free flour from Italy")["answer"]
            self.assertEqual(out["headline"], "⚠️ Check needed — product note on record")
            self.assertIn("is only approved for import by the Chief Rabbinate of Israel, and a product note", out["say"])
            self.assertNotIn("recommended generally", out["say"])

    def test_what_real_packages_print(self):
        cor = settle(seal(letters="COR", shape="oval", name="112", hebrew="כשר"))         # a plant number is no reason to ask
        self.assertEqual(headline(cor), "✅ Recommended — Kashruth Council of Canada COR")
        dairy = settle(seal(letters="K", shape="circle", beside="D"))
        self.assertEqual((headline(dairy), dairy["answer"]["on_the_label"]), ("✅ Recommended — OK Kosher Certification", "D"))
        weak = settle(seal(letters="K", shape="triangle"))["answer"]                      # on an import list, and not recommended
        self.assertTrue(weak["headline"].startswith("❌ Not recommended — Triangle K"))
        self.assertNotIn("source", weak)
        self.assertIn("The Chief Rabbinate of Israel does recognize Triangle K for import (Aug 2026 list). That is import recognition, not a recommendation.", weak["say"])

    def test_the_other_lists_beside_a_ruling(self):
        """Not recommended, and still on another list: the answer tells both, with the limit that the list prints."""
        for reading, real, says in (
                (dict(letters="EEK", shape="oval"), "eek", "recognize EEK for import (Aug 2026 list: Russia and Eastern Europe only). That is import recognition, not a recommendation."),
                (dict(letters="K", shape="oval", name="CROATIA Chief rabbi Kotel Da-Don"), "croatia-kosher", "(Aug 2026 list: only in its own country, Croatia)"),
                (dict(hebrew="בהשגחת הבד״ץ מחזיקי הדת", marks=["crown"]), "badatz-belz-israel", "KA Australia approves Badatz Belz Israel; that does not change the answer above. The Chief Rabbinate of Israel does recognize")):
            with self.subTest(real):
                out = settle(seal(**reading), real=real)["answer"]
                self.assertEqual(out["headline"], "❌ Not recommended — " + CAT.agencies[real]["name"])
                self.assertIn(says, out["say"])
        russia = settle(seal(letters="KR", shape="circle", name="KOSHER RUSSIA", hebrew="כשר רוסיה"), real="chief-rabbinate-of-russia")["answer"]
        self.assertTrue(russia["headline"].startswith("ℹ️ Approved for import by the Chief Rabbinate of Israel, not on a list that recommends it — "))
        self.assertIn("(Aug 2026 list: only in its own country, Russia)", russia["say"])
        self.assertEqual(CAT.elsewhere("nwk-north-west-kosher", "NWK"), "The Chief Rabbinate of Israel had NWK on its 2017 import list, and not on the Aug 2026 one. That was import recognition, not a recommendation.")
        plain = settle(seal(letters="BK", marks=["crown"], name="KOSHER"), real="bk-kosher-balkan-kosher")["answer"]
        self.assertEqual(plain["say"], "We identified the symbol, and it is not recommended. Do not rely on it.")

    def test_the_pictures_before_the_person(self):
        """Letters that fit several seals: hold their pictures against the photo, and ask only if that does not settle it."""
        for reading, real, expected in (
                (dict(letters="MK", shape="circle"), "vaad-hair-of-montreal", "✅ Recommended — Vaad Hair of Montreal"),
                (dict(letters="K", shape="scroll"), "vaad-hakashrus-of-denver", "✅ Recommended — Vaad Hakashrus of Denver"),
                (dict(letters="U", shape="oval"), "orthodox-union", "✅ Recommended — Orthodox Union"),        # on a curved bottle
                (dict(letters="K", shape="rosette", marks=["ribbon"]), "blue-ribbon-kosher", "✅ Recommended — Blue Ribbon Kosher"),
                (dict(letters="K", shape="rosette", marks=["ribbon"]), "rabbi-yechiel-babad-tartikover-rav",
                 "✅ Recommended — Rabbi Yechiel Babad (Tartikover Rav)")):
            with self.subTest(real):
                self.assertEqual(ask(seal(**reading))["next"], "compare")
                self.assertEqual(headline(settle(seal(**reading), real=real)), expected)
        self.assertEqual(headline(ask(seal(letters="SHK", shape="circle"))), "⚠️ Conflicting rulings — SHK")       # one agency, with one answer
        for reading in (dict(letters="MK", shape="circle"), dict(letters="U", shape="oval")):
            self.assertEqual(headline(settle(seal(**reading), real="nobody")), "⚠️ Check needed")
            both = seal(**reading)
            shown = ask(both)["seals"][0]["pictures"]
            self.assertEqual(ask(dict(both, same=shown, different=[shown[0]]))["next"], "ask")
        shown = ask(seal(letters="MK", shape="circle"))["seals"][0]["pictures"]
        self.assertEqual(ask(dict(seal(letters="MK", shape="circle"), same=shown))["next"], "ask")       # several "the same": nothing settled
        for odd in (dict(letters="U", shape="circle", registered=True), dict(letters="K", shape="circle", hebrew="הרב כהן")):
            self.assertEqual(ask(seal(**odd))["next"], "ask")

    def test_every_seal_of_an_agency_is_held_against_the_photo(self):
        """An agency joined with another entry keeps its own three pictures in the comparison. Only the exact seal counts as the same."""
        for key, a in CAT.agencies.items():
            self.assertGreaterEqual(len(CAT.looks(key)), min(3, len(a["pictures"])))
        for key, first in (("vaad-hair-of-montreal", dict(letters="MK", shape="double-circle", name="YOUR KASHRUTH GUARANTEE VOTRE GARANTIE DE KASHRUTH")),
                           ("vaad-harabanim-of-flatbush", dict(letters="", shape="circle", hebrew="ועד הרבנים דפלטבוש מחלקת כשרות"))):
            s, true = seal(**first), CAT.agencies[key]["pictures"][2]
            out = ask(s)
            for _ in range(3):
                if out["next"] == "compare":
                    s["same"] = [true] if true in out["seals"][0]["pictures"] else []
                    s["different"] = [c for c in out["seals"][0]["pictures"] if c != true]
                    out = ask(s)
            self.assertTrue(headline(out).startswith("✅ Recommended — " + CAT.agencies[key]["name"]), (key, headline(out)))

    def test_a_name_inside_a_longer_one(self):
        """Another word or other letters beside a common name: maybe someone else's seal, so nobody is named."""
        for name in ("Mehadrin Kashrus of TexEs", "Tanadian Kosher Supervision, Inc.", "MK Kosher Sephardic & Yoshon Division", "CERTIFICADO KOSHER MK Kosher Sephardic & Yoshon Division KOSHER",
                     "K iT a star", "BIR Passaic-Clifton Kashrus Inc", "KC Badatz Mehadrin", "CK North American Kosher", "Star Kosher Supervision",
                     "Chabad / Cincinnati Kehilah Kosher Supervision"):
            found = seals.identify(CAT, seals.clean(dict(shape="circle", name=name)))
            self.assertFalse(found["sure"] and found["ids"][0] != "sephardic-division-mk", (name, found["ids"]))
        for name, key in (("BETH DIN DE LYON", "beth-din-de-lyon"), ("Comunidad Judía de Guatemala", "comunidad-judia-de-guatemala"),
                          ("Passaic-Clifton Kashrus Inc", "passaic-clifton-kashrus-inc"), ("ORTHODOX UNION", "orthodox-union")):
            found = seals.identify(CAT, seals.clean(dict(shape="circle", name=name)))
            self.assertEqual((found["sure"], found["ids"][:1]), (True, [key]), name)

    def test_words_beside_a_whole_name(self):
        """A place, a year or a small word beside a whole name casts no doubt on it. A place beside a name that many could have does."""
        name = lambda w: seals.identify(CAT, seals.clean(dict(shape="circle", **({"name": w} if w.isascii() else {"hebrew": w}))))
        for wording, key in (("NWK North West Kosher UK", "nwk-north-west-kosher"), ("Kentucky Kosher International UK", "kentucky-kosher-international"),
                             ("SUPERVISION DE MAAYAN CHAI", "maayan-chai"), ("SUPERVISION DE RABBI YOEL ANTEBI", "rabbi-yoel-antebi"),
                             ("KASHER DE Badatz Ihud HaRabbanim LeMehadrin", "badatz-ihud-harabbanim-lemehadrin"),
                             ("BEIT JABAD URUGUAY CERTIFICADO DE KASHRUT", "beit-jabad-uruguay"), ("BETH DIN DE NICE", "beth-din-de-nice"),
                             ("CERTIFIED KOSHER BY U.S. Kosher Supervision SINCE 1957", "u-s-kosher-supervision"),
                             ("CERTIFIED BY Orthodox Union USA", "orthodox-union"), ("Rabbinical Council of California USA", "rabbinical-council-of-california"),
                             ("Badatz Iggud Rabbonim Kosher - Parev", "bir-badatz-iggud-rabbonim"), ("Shomron Rabinate Mehadrin", "rabbanut-shomron-mehadrin"),
                             ("Rabbanut Shomron Mehadrin", "rabbanut-shomron-mehadrin"),
                             ("תחת השגחת מועצה דתית ירושלים", "rabbanut-jerusalem"), ("רבנות ירושלים ישראל", "rabbanut-jerusalem"),
                             ('בד"ץ מהדרין תשפ"ד', "badatz-mehadrin")):
            found = name(wording)
            self.assertEqual((found["sure"], found["ids"]), (True, [key]), wording)
        for wording in ("Congregation Beth Israel NY", "BADATZ MEHADRIN DE MEXICO", "KEHILLA KOSHER UK", "KOSHER SUPERVISION USA", "KOSHER UK UKRAINE", "KASHER DE OK", "KASHER DE KLBD", "KOSHER DE UK"):
            self.assertFalse(name(wording)["sure"], wording)

    def test_russian_beside_the_letters(self):
        """Russian for "kosher" names nobody. Any other Russian name can be somebody else's, so the letters alone don't answer."""
        for letters, name, sure, first in (("", "Департамент Кашрута г. Одесса", True, "seal"), ("EUK", "Департамент Кашрута г. Одесса", False, "seal"),
                                           ("K", "КАШРУТ БЕТ ДИН УКРАИНЫ", False, "ok-kosher-certification"), ("K", "КОШЕР", True, "ok-kosher-certification"),
                                           ("U", "КОШЕР НА ПЕСАХ", True, "orthodox-union"), ("U", "Знак Кошер России", False, "chief-rabbinate-of-russia")):
            found = seals.identify(CAT, seals.clean(dict(shape="circle", letters=letters, name=name)))
            self.assertEqual((found["sure"], found["ids"][0]), (sure, first), (letters, name))

    def test_the_same_answer_every_time(self):
        """Python orders its sets differently in every run. The answers must not change with it."""
        code = ("import sys, json, zlib; sys.path.insert(0, %r)\nfrom kosherlib import seals\nfrom kosherlib.catalog import Catalog\nC = Catalog()\n"
                "print(zlib.crc32(json.dumps([seals.identify(C, seals.clean({'shape': 'circle', 'name': n})) for a in C.agencies.values() "
                "for n in a['names'][:4] + ['K ' + a['name']]], default=sorted).encode()))" % str(SKILL / "scripts"))
        runs = [subprocess.Popen([sys.executable, "-B", "-c", code], stdout=subprocess.PIPE, text=True, env=dict(os.environ, PYTHONHASHSEED=n)) for n in "125"]
        self.assertEqual(len({r.communicate()[0] for r in runs}), 1)
        self.assertEqual([r.returncode for r in runs], [0, 0, 0])

    def test_everyday_hebrew_beside_a_seal(self):
        """"Kosher", "kosher for Passover", dairy and pareve in Hebrew name nobody: the real seal is answered, a copy is not."""
        for letters, shape, key in (("U", "circle", "orthodox-union"), ("OU", "none", "orthodox-union"),
                                    ("K", "circle", "ok-kosher-certification"), ("KP", "circle", "ok-kosher-certification")):
            for hebrew in ("כשר", "כשר לפסח", "פרווה", "חלבי"):
                s = lambda h: seal(letters=letters, shape=shape, hebrew=h)
                self.assertTrue(headline(settle(s(hebrew), real=key)).startswith("✅ Recommended"), (letters, hebrew))
                self.assertFalse(headline(settle(s(hebrew), real="nobody")).startswith("✅"), (letters, hebrew))
            self.assertEqual(headline(settle(s("בהשגחת הרב לנדא"), real=key)), "ask")

    def test_a_word_is_not_a_name(self):
        """A remark in the source data is no name at all, and a place or an ordinary word alone never settles anything."""
        for word in ("Warning", "WARNING", "Independent", "Private", "Local", "Company", "Industrial", "Rabbanut", "Monsey", "Manchester",
                     "Gateshead", "Menora", "Emet", "Vaad Hakashruth", "Rabbi Jason", "Jersey Shore", "Five Towns", "פתח תקווה", "מקסיקו", "קופנהגן", "אריזונה", "מהודרת", "קהילות"):
            r = {"letters": "", "shape": "other", "name": word if word.isascii() else "", "hebrew": "" if word.isascii() else word}
            self.assertFalse(seals.identify(CAT, seals.clean(r))["sure"], word)
            out = settle(seal(**r), real="nobody")
            self.assertTrue(out["next"] == "ask" or headline(out).startswith("⚠️ Check needed"), (word, out))
        self.assertEqual([n for a in CAT.agencies.values() for n in a["names"] if ":" in n and n.split(":")[0].isupper()], [])

    def test_one_agency_one_answer(self):
        """An agency that the lists carry under two names: the same answer for both, and never a list's word left out."""
        he = "בהשגחת הבד״ץ חוג חתם סופר בני ברק כשר למהדרין"
        out = settle(seal(letters="", shape="circle", hebrew=he), real="chug-chasam-sofer")
        self.assertEqual(headline(out), "⚠️ Conflicting rulings — Chug Chasam Sofer")
        self.assertIn("COR (as Badatz Chatam Sofer Bnei Brak)", out["more"]["on_lists"])
        self.assertIn("Symbols not recommended", out["more"]["on_lists"])
        self.assertIn("Badatz Chatam Sofer Bnei Brak", out["more"]["also_listed_as"])
        self.assertEqual(headline(settle(seal(letters="KJK", shape="oval", name="Kiryas Joel Kashrus Division"))),
                         "✅ Recommended — " + CAT.agencies["kjk-kiryas-joel"]["name"])

    def test_the_printed_name_over_the_letters(self):
        """The name around an emblem says whose it is, however the letters in the emblem were read."""
        russia, croatia = dict(name="KOSHER RUSSIA КОШЕР РОССИЯ", hebrew="כשר רוסיה"), dict(name="CROATIA Chief rabbi Kotel Da-Don")
        for key, named, codes in (("chief-rabbinate-of-russia", russia, ("KR", "", "K", "KP")), ("croatia-kosher", croatia, ("K", "", "DK", "CK"))):
            for letters in codes:
                with self.subTest(key, letters=letters):
                    out = settle(seal(letters=letters, shape="circle", **named), real=key)
                    self.assertEqual((out.get("answer") or {}).get("headline"), answers.words_for(CAT, key, CAT.agencies[key]["status"])["head"])
        for key, first in (("eek", dict(letters="EEK", shape="oval", marks=["dots"], name="KOSHER", hebrew="כ א")), ("bk-kosher-balkan-kosher", dict(letters="BK", marks=["crown"], name="KOSHER")),
                           ("apple-k", dict(letters="K", shape="other", marks=["leaf", "stem"])), ("samech-k", dict(letters="K", shape="other", marks=["hebrew-letter-shape"]))):
            with self.subTest(key):
                out = settle(seal(**first), real=key)
                self.assertTrue(headline(out).endswith(" — " + CAT.agencies[key]["name"]), headline(out))
        for key in ("metropolitan-kashruth-council-of-michigan", "kosher-technical-konsultants"):
            self.assertEqual(headline(settle(seal(letters="K", shape="shield"), real=key)), "⚠️ Check needed — " + CAT.agencies[key]["name"])

    def test_ou_kitniyot(self):
        label = "OU Kitniyot: Acceptable for those who consume kitniyot on Passover"
        self.assertEqual(headline(settle(seal(**OU), label=label, passover=True)),
                         "✅ Recommended — Orthodox Union — kosher for Passover for those who eat kitniyot")
        self.assertEqual(headline(settle(seal(**OU), label=label)), "✅ Recommended — Orthodox Union")
        out = settle(seal(**OU), label="OU-P Kosher for Passover", passover=True)
        self.assertEqual(headline(out), "✅ Recommended — Orthodox Union — kosher for Passover (kitniyot not known)")
        self.assertIn("Kosher for Passover wording read on the label", out["answer"]["passover"])

    def test_scope(self):
        within = "✅ Recommended"
        for key, product, expected in (("rabbanut-tzfat", "Cookies", "⚠️"), ("rabbanut-tzfat", "Cookies מהדרין", within)):
            a = CAT.agencies[key]
            self.assertEqual(a["status"], "limited")
            words = answers.words_for(CAT, key, "recommended" if seals.covers(a, product, "") else "limited")
            self.assertTrue(words["head"].startswith(expected), words["head"])

    def test_two_seals(self):
        out = settle(seal(**OU), seal(letters="K", shape="triangle"))
        self.assertTrue(headline(out).startswith("✅"))
        self.assertIn("Triangle K (not recommended)", out["answer"]["say"])

    def test_every_seal_gets_an_answer(self):
        K3 = dict(letters="K", shape="triangle")
        numbers = lambda out: sorted(out["seal"] + [n for p in out.get("other_seals", []) for n in p["seal"]])
        out = settle(seal(beside="D", **OU), seal(**K3), seal(letters="", shape="circle"), seal(letters="K", shape="circle", beside="P"))
        self.assertEqual((headline(out), out["seal"], numbers(out)), ("✅ Recommended — Orthodox Union", [1], [1, 2, 3, 4]))
        weak, unread, ok = out["other_seals"]
        self.assertEqual((weak["seal"], weak["headline"]), ([2], "❌ Not recommended — Triangle K"))
        self.assertEqual((unread["seal"], unread["headline"]), ([3], "⚠️ Check needed"))
        self.assertEqual((ok["seal"], ok["headline"]), ([4], "✅ Recommended — OK Kosher Certification"))
        self.assertIn("cRc", ok["recommended_by"])
        self.assertNotIn("recommended_by", weak)
        self.assertEqual((out["answer"]["on_the_label"], ok["on_the_label"]), ("D", "P"))       # each its own letter
        for part in out["other_seals"]:         # these are said once, for the package
            self.assertFalse({"close", "passover", "ask_link"} & set(part), part["seal"])
        # one agency twice is one answer; a single seal has no others
        out = settle(seal(**OU), seal(**K3), seal(**OU))
        self.assertEqual((out["seal"], [p["seal"] for p in out["other_seals"]]), ([1, 3], [[2]]))
        self.assertFalse({"seal", "other_seals"} & set(settle(seal(**OU))))
        # a recommended seal does not end the check of the next one, nor does it leave a question unasked
        first = ask(seal(**OU), seal(letters="MK", shape="circle"))
        self.assertEqual((first["next"], [s["seal"] for s in first["seals"]]), ("compare", [1, 2]))
        out = settle(seal(**OU), seal(letters="MK", shape="circle"), real="orthodox-union")
        self.assertEqual(headline(out), "✅ Recommended — Orthodox Union")
        self.assertEqual([(p["seal"], p["headline"]) for p in out["other_seals"]], [([2], "⚠️ Check needed")])
        # a warning about the package names every recommended symbol, and none is called recommended beside it
        for more in (dict(label="Pareve. Contains: Milk"), dict(label="לאוכלי קטניות", passover=True)):
            out = settle(seal(**OU), seal(letters="K", shape="circle"), seal(**K3), **more)
            self.assertTrue(headline(out).startswith("⚠️ Check needed"), more)
            self.assertEqual((out["seal"], [p["headline"] for p in out["other_seals"]]), ([1, 2], ["❌ Not recommended — Triangle K"]))
        # the kind of food decides, and each symbol is still answered for
        out = settle(seal(**K3), seal(letters="K", shape="none"), product="Table salt", needs_symbol="usually-not")
        self.assertEqual((headline(out), out["seal"]), ("ℹ️ Usually no hechsher needed", []))
        self.assertEqual([p["headline"] for p in out["other_seals"]], ["❌ Not recommended — Triangle K", "❌ Not recommended — Plain K"])

    def test_no_seal_is_left_out(self):
        """Any two of the seals people confuse, on one package: both numbers are answered for, and the main answer is one of theirs."""
        kinds = [first for first, _ in SEALS.values()]
        for a in kinds:
            for b in kinds:
                out = settle(seal(**a), seal(**b))
                if out["next"] == "ask":        # nothing recommended yet, and a question comes first
                    continue
                with self.subTest(a=a, b=b):
                    self.assertEqual(sorted(out["seal"] + [n for p in out.get("other_seals", []) for n in p["seal"]]), [1, 2])
                    self.assertTrue(headline(out).startswith("✅") or not any(
                        p.get("headline", "").startswith("✅") for p in out.get("other_seals", [])))

    def test_supervision_in_words(self):
        """Photos of Bamba and Bisli: several certifiers on one package, some with an emblem and some only in words."""
        eidah = seal(shape="box", marks=["other"], hebrew='בהשגחת הבד"ץ ירושלם העדה החר', status_words='השגחת הבד"ץ לא כולל פסח')
        gat = seal(shape="box", hebrew="הרבנות הראשית קריית גת", status_words="כשר פרווה")
        out = settle(gat, eidah, product="Bamba", real="nobody")
        self.assertEqual(out["next"], "ask")
        self.assertEqual([p["headline"] for p in out["other_seals"]], ["⚠️ Check needed — Rabbanut Kiryat Gat"])      # not held back by the question
        self.assertTrue(out["do"].startswith("First give the person every answer"))
        self.assertIn("לא כולל פסח", out["seals"][0]["on_the_label"])
        self.assertNotIn("note", out["other_seals"][0])                                                             # the other seal says that
        self.assertEqual((out["note"], out["close"]), ("one hechsher on the package says that it does not cover Passover", CAT.load("words")["close"]))
        self.assertIn("so it is not confirmed for Pesach", settle(gat, eidah, product="Bamba", real="nobody", passover=True)["passover"])
        self.assertIn("depends on which symbol", settle(seal(letters="K", shape="circle"), real="nobody", passover=True)["passover"])
        words = lambda *lines, seals=(eidah,), **more: settle(*seals, in_words=list(lines), **more)
        say = lambda out: [w["say"] for w in out.get("in_words", [])]
        out = words("כשר-פרווה, בהשגחת הרבנות שדרות", real="nobody")
        self.assertIn("Rabbanut Sderot has no ruling on record.", say(out)[0])
        self.assertTrue(out["do"].startswith("First give the person every answer"))
        # a certifier whose own seal is answered for is not said twice; another one is
        self.assertEqual(say(words("Under the supervision of the Orthodox Union", seals=[seal(**OU)])), [])
        out = say(words("Certified by the KLBD", seals=[seal(**OU)]))
        self.assertIn("KLBD - London Beis Din is recommended.", out[0])
        self.assertIn("do not show who certified this package", out[0])
        for line in ("Certified kosher by the OK", "Under OK supervision", "Under the supervision of the OK"):
            self.assertIn("OK Kosher Certification is recommended.", say(words(line, seals=[seal(**OU)]))[0], line)
        self.assertIn("cRc", say(words("Certified by the cRc", seals=[seal(**OU)]))[0])
        self.assertIn("does not match any agency", say(words("Under the supervision of Rabbi Zebra of Atlantis", seals=[seal(**OU)]))[0])
        # words alone are no seal: never a yes, and never "no hechsher found"
        for line in ("בהשגחת הרבנות שדרות", "Certified by KLBD", "Under the supervision of the Orthodox Union"):
            out = words(line, seals=(), searched=True)
            self.assertEqual((headline(out), len(out["in_words"])), (answers.ONLY_WORDS[0], 1), line)
        self.assertNotIn("in_words", settle(seal(**OU), in_words=["", None, 5]))
        self.assertEqual(headline(settle(in_words="nonsense", searched=True)), answers.ONLY_WORDS[0])

    def test_a_city_and_its_rabbinate(self):
        named = lambda words: list(CAT.named(words))
        self.assertEqual(named("הרבנות הראשית קריית גת"), named("הרבנות קריית גת"))
        self.assertEqual(named("הרבנות הראשית חיפה"), ["rabbanut-haifa"])
        self.assertNotIn("rabbanut-haifa", named("הרבנות הראשית לישראל"))
        for words in ("London Beth Din", "Under the supervision of the London Beth Din"):
            self.assertEqual([CAT.agencies[k]["name"] for k in named(words)], ["KLBD - London Beis Din"])

    def test_connected_agencies(self):
        """An agency linked to another says so, with that agency's own ruling, and keeps "no ruling" for itself."""
        linked = {k: a["connected"] for k, a in CAT.agencies.items() if "connected" in a}
        self.assertEqual(len(linked), 17)
        for key, to in linked.items():
            with self.subTest(key):
                self.assertEqual(CAT.agencies[key]["status"], "no-ruling")
                self.assertEqual(CAT.recommended_by(key), {})
                self.assertNotIn("connected", CAT.agencies[to["id"]])
                self.assertTrue(to["link"].startswith("http"))
                said, status = answers.connected(CAT, key)["connected_to"]["say"], CAT.agencies[to["id"]]["status"]
                self.assertIn("onnected with %s. " % to["name"], said)
                self.assertEqual(status == "no-ruling", said.endswith("%s has no ruling on record either." % to["name"]))
                self.assertEqual(status != "no-ruling", said.endswith("That is not a ruling on this symbol."))
                if status == "recommended":
                    self.assertIn(CAT.recommended_by(to["id"])["recommended_by"], said)
        out = settle(seal(letters="HK", shape="double-circle", name="UNDER THE SUPERVISION OF THE RABBINATE HAMBURG",
                          hebrew='בהשגחת הרב דב לוי ברזילי - ראב"ד דק"ק המבורג כשר', marks=["star"]))
        self.assertEqual(headline(out), "⚠️ Check needed — Rabbinat Hamburg")
        self.assertIn("There are conflicting rulings on SHK.", out["answer"]["connected_to"]["say"])
        # two agencies have the letters WK; the one that is not recommended is not the one from Winnipeg
        self.assertEqual(CAT.agencies["vaad-ha-ir-of-winnepeg"]["connected"]["id"], "wk-western-kosher-wk-in")

    def test_no_symbol_needed(self):
        need = dict(needs_symbol="usually-not", searched=True)
        self.assertEqual(headline(ask(product="Table salt", **need)), "ℹ️ Usually no hechsher needed")
        for product, more in (("Grape juice", {}), ("Raw chicken breast", {}), ("Table salt", {"passover": True}),
                              ("Table salt", {"label": "Product of Israel"}), ("Table salt", {"label": "Certified Kosher"})):
            with self.subTest(product=product, **more):
                self.assertNotIn("Usually", headline(ask(product=product, **{**need, **more})))

    def test_what_the_food_is_decides_and_not_the_reading(self):
        """A food marked "usually needs none" or "not food" by mistake gets no pass."""
        said = lambda product, need, **more: headline(ask(product=product, needs_symbol=need, searched=True, **more))
        for food in ("Raw pork chops", "Frozen shrimp", "Cheddar cheese", "Honey ham", "Sugar cookies", "Gelatin", "Potato chips",
                     "Chocolate", "Macaroni and cheese", "Wine", "Coconut water"):
            self.assertEqual(said(food, "usually-not"), "❌ No hechsher found on this photo", food)
            self.assertEqual(said(food, "not-food"), "⚠️ Check needed", food)
        for food, kind in (("Morton Iodized Salt", "iodized salt"), ("Domino", "pure cane sugar"), ("Barilla", "spaghetti"),
                           ("Long grain white rice", "")):
            self.assertEqual(said(food, "usually-not", product_type=kind), "ℹ️ Usually no hechsher needed", food)
        self.assertEqual(said("Barilla", "usually-not", product_type="spaghetti", label="Enriched macaroni product"),
                         "❌ No hechsher found on this photo")
        for food, kind in (("Penne Alla Vodka", "penne"), ("Penne Alla Vodka", ""), ("Brown Sugar Bourbon Glaze", "glaze"), ("Oreo", "cookies"),
                           ("Honey Halva", "halva"), ("Some brand", "salt lick")):
            self.assertEqual(said(food, "usually-not", product_type=kind), "❌ No hechsher found on this photo", food)
        self.assertTrue(said("Dish soap", "not-food").startswith("ℹ️ Not a food"))
        out = ask(product="Vitamin C gummies", needs_symbol="not-food", searched=True)["answer"]
        self.assertEqual((out["headline"], out["say"]), ("⚠️ Check needed", answers.NOT_EXEMPT["mouth"]))
        for food, more in (("Raw pork chops", False), ("Table salt", True)):
            out = settle(seal(**OU), product=food, needs_symbol="usually-not")["answer"]
            self.assertEqual("generally needs no hechsher" in out["say"], more, food)

    def test_a_drink_is_what_its_label_says(self):
        for product, label, none_needed in (
                ("Vodka", "", True), ("Vodka", "Distilled from grapes", False), ("Vodka", "Made from grapes", False),
                ("Vodka", "Contains: milk", False), ("Vodka", "100% neutral spirits distilled from grain", True),
                ("Vodka", "Not made from grapes", True), ("Vodka", "With natural flavors", False), ("Vodka", "Gluten free. Contains no milk", True),
                ("Scotch whisky", "Finished in sherry casks", False), ("Scotch whisky", "Aged in new oak barrels", True),
                ("Bourbon", "Notes of vanilla and honey", True), ("Scotch whisky", "Aged 12 years. Colour: caramel", True),
                ("Scotch whisky", "Pedro Ximénez casks", False), ("Scotch whisky", "Marsala finish", False),
                ("Scotch whisky", "Matured in wine casks", False), ("Absolut Mandrin vodka", "", False), ("Stoli Razberi vodka", "", False),
                ("Balvenie DoubleWood Scotch whisky", "", False)):
            for need in ("yes", "usually-not"):
                got = headline(ask(product=product, label=label, needs_symbol=need, searched=True))
                self.assertEqual(got == "ℹ️ Usually no hechsher needed", none_needed, (product, label, got))

    def test_a_food_with_a_drink_in_its_name(self):
        said = lambda product, kind: headline(ask(product=product, product_type=kind, needs_symbol="yes", searched=True))
        for food in ("rye bread", "sourdough rye", "seeded rye", "rye crackers", "rye flour", "crispbread rye", "pasta sauce vodka", "scotch broth",
                     "scotch eggs", "scotch bonnet sauce", "bourbon biscuits", "bourbon pecan pie", "irish whiskey marmalade"):
            for product, kind in (("Some brand", food), (food, food), (food.title(), "")):
                self.assertEqual(said(product, kind), "❌ No hechsher found on this photo", (product, kind))
        for product, kind in (("Smirnoff", "vodka"), ("Smirnoff Vodka 750 ml", ""), ("Jim Beam", "Kentucky straight bourbon whiskey"),
                              ("Old Overholt", "straight rye whiskey"), ("Glenlivet 12 Year Old Single Malt Scotch Whisky", ""), ("Luksusowa", "potato vodka"),
                              ("Bulleit", "rye whiskey, 90 proof")):
            self.assertEqual(said(product, kind), "ℹ️ Usually no hechsher needed", (product, kind))

    def test_passover_and_milk_in_the_answer(self):
        line = lambda s=OU, **more: settle(seal(**s), passover=True, **more)["answer"]
        no = line(label="This is not a Kosher for Passover product")
        self.assertEqual((no["headline"], no["passover"]), ("⚠️ Check needed — Orthodox Union", "label says NOT Kosher for Passover."))
        for reading, yes in ((dict(OU, beside="P"), True), (dict(OU, status_words="Kosher for Pesach"), True), (OU, False),
                             (dict(letters="K", shape="circle", beside="P"), True), (dict(OU, beside="Pareve"), False),
                             (dict(letters="CRC", shape="triangle", beside="P"), False)):
            self.assertEqual(line(reading)["passover"].startswith(("Kosher for Passover wording read", "The P beside the symbol means Kosher for Passover")), yes, reading)
        one = seal(dict(OU), **dict(OU, beside="P"))        # only one of the two readings saw the P
        self.assertTrue(settle(one, passover=True)["answer"]["passover"].startswith("not confirmed"))
        milk = settle(seal(**OU, beside="Pareve"), label="Contains: Milk")["answer"]
        self.assertEqual((milk["headline"], milk["say"]), ("⚠️ Check needed — Orthodox Union", "We identified the symbol. " + seals.MILK))
        for label in ("Non-dairy", "May contain milk", "Contains: Coconut milk"):
            self.assertEqual(headline(settle(seal(**OU, beside="Pareve"), label=label)), "✅ Recommended — Orthodox Union", label)

    def test_the_label_names_the_ou_p(self):
        """An OU-P that the label asks for, looks for or denies is not printed beside this seal."""
        said = lambda label: settle(seal(**OU), passover=True, label=label)["answer"]["passover"].startswith("Kosher for Passover wording read")
        for label in ("OU-P", "OU-P Kosher for Passover", "Pareve. OU-P", "Certified OU-P"):
            self.assertTrue(said(label), label)
        for label in ("Kosher for Passover only when bearing OU-P", "No OU-P symbol on this package", "Not OU-P", "OU-P required for Passover",
                      "Look for OU-P on our Passover products", "Kosher for Passover when marked OU-P", "Without OU-P certification",
                      "For Passover, buy packages with an OU-P", "Our other flavors are OU-P"):
            self.assertFalse(said(label), label)

    def test_both_readings_count(self):
        """What only the second reading saw is not lost, and two readings that contradict each other are read again."""
        line = lambda a, b, **more: settle(seal(dict(OU, **b), **dict(OU, **a)), **more)
        for words, no in ((("Kosher for Passover", "Not for Passover"), True), (("", "Not for Passover"), True), (("כשר לפסח", "לא כשר לפסח"), True)):
            for a, b in (words, words[::-1]):
                out = line(dict(status_words=a), dict(status_words=b), passover=True, label="Kosher for Passover")["answer"]
                self.assertEqual((out["headline"], out["passover"]), ("⚠️ Check needed — Orthodox Union", "label says NOT Kosher for Passover."))
        for a, b in (("", "Not kosher"), ("Not kosher", "")):
            self.assertEqual(headline(line(dict(status_words=a), dict(status_words=b))), "⚠️ Check needed — Orthodox Union")
        for a, b in (("Contains kitniyot", ""), ("", "Contains kitniyot")):
            self.assertEqual(headline(line(dict(status_words=a), dict(status_words=b), passover=True, label="Kosher for Passover")),
                             "✅ Recommended — Orthodox Union — kosher for Passover for those who eat kitniyot")
        for a, b in (("Pareve", "D"), ("D", "Pareve"), ("D", "Meat"), ("Dairy", "Pareve")):
            out = line(dict(beside=a), dict(beside=b))
            self.assertEqual((out["next"], out.get("seals")), ("read-again", [1]), (a, b))
            self.assertIn("do not agree", out["do"])
        for a, b in (("D", "Dairy"), ("Pareve", "Parve"), ("D", ""), ("", "D"), ("DE", "D")):
            out = line(dict(beside=a), dict(beside=b))
            self.assertEqual(headline(out), "✅ Recommended — Orthodox Union", (a, b))
            self.assertIn("D" if "D" in a + b else "Pareve", out["answer"]["on_the_label"])      # also when the first reading missed it

    def test_only_an_offered_picture_can_be_picked(self):
        """A code from another seal's question, or from nowhere, decides nothing."""
        ou, mk = CAT.agencies["orthodox-union"]["pictures"][0], seal(letters="MK", shape="circle")
        self.assertEqual(headline(settle(dict(seal(letters="K", shape="triangle"), picked=ou))), "❌ Not recommended — Triangle K")
        mk["same"] = ask(mk)["seals"][0]["pictures"]            # several look the same: the person decides
        out = ask(mk)
        self.assertEqual(out["next"], "ask")
        offered = out["seals"][0]["pictures"]
        self.assertNotIn(ou, offered)
        for code in (ou, "abc123"):
            again = ask(dict(mk, picked=code))
            self.assertEqual((again["next"], again["seals"][0]["pictures"]), ("ask", offered), code)
        for code in offered:
            self.assertEqual(ask(dict(mk, picked=code))["next"], "answer", code)
        self.assertEqual(headline(ask(dict(mk, picked="none"))), "⚠️ Check needed")
        self.assertEqual(headline(settle(dict(seal(**OU), picked="none"))), "⚠️ Check needed")
        unknown = seal(name="Rabbi Zebra of Atlantis", shape="circle")
        self.assertEqual(headline(settle(dict(unknown, picked=ou))), "⚠️ Check needed")
        self.assertEqual(headline(settle(dict(seal(letters="", shape="other"), picked=ou))), "✅ Recommended — Orthodox Union")     # unreadable

    def test_a_name_with_no_picture_must_be_the_whole_name(self):
        riga = lambda name: headline(settle(seal(name=name, shape="circle")))
        self.assertTrue(riga("Riga Rabbinate").startswith("ℹ️ Approved for import"))
        for name in ("Riga Rabbinate of London", "Riga Rabbinate Paris", "Riga Rabbinate 東京"):
            self.assertEqual(riga(name), "⚠️ Check needed — Riga Rabbinate", name)
        out = settle(seal(name="Riga Rabbinate", shape="circle"))["answer"]
        self.assertNotIn("the one shown here", out["say"])          # nothing is shown
        self.assertIn("We have no picture of this symbol", out["say"])

    def test_limits_of_a_recommendation(self):
        """Kosharot: these are recommended only as mehadrin, and never for leafy greens or date spreads."""
        def said(key, product, label=""):
            r = dict(name=CAT.agencies[key]["name"], shape="circle")
            return headline(settle(seal(**r), product=product, product_type=product, label=label, real=key)).startswith("✅")
        only = [k for k, a in CAT.agencies.items() if a["basis"] == ["kosharot-mehadrin"] and a["pictures"] and "ehadrin" not in a["name"]]
        self.assertTrue(only)
        for key in only:
            self.assertTrue(said(key, "Cookies", "Mehadrin"), key)
            self.assertTrue(said(key, "Cookies", "כשר למהדרין"), key)
            for label in ("", "Not Mehadrin", "Not certified Mehadrin", "Non-mehadrin", "אינו מהדרין", "ללא מהדרין", "לא למהדרין", "כשר, לא למהדרין"):
                self.assertFalse(said(key, "Cookies", label), (key, label))
            for product in ("Lettuce", "Kale", "Romaine", "Romaine hearts", "Swiss chard", "Collard greens", "Bok choy", "Watercress", "Fresh parsley",
                            "Garden salad", "Bagged salad", "Basil", "Fresh mint", "Rocket", "רוקט", "נענע", "בזיליקום טרי", "עלי בייבי", "סלט ירוק", "קייל",
                            "כרוב", "חסה", "Baby spinach", "שמיר", "תרד קפוא", "Date paste", "Date-paste", "Dates paste", "Date spread", "Date syrup", "Silan", "ממרח תמרים"):
                self.assertFalse(said(key, product, "Mehadrin"), (key, product))
            for product in ("Rice", "Cookies", "Medjool dates", "Mint chocolate", "Dill pickles", "Up to date snack spread", "תפוצ'יפס שמנת ושמיר",
                            "מלפפון חמוץ בשמיר", "Spinach crackers", "קרקר בצל ושמיר", "Potato salad", "Tuna salad", "Dill crackers", "Rocket candy bar"):
                self.assertTrue(said(key, product, "Mehadrin"), (key, product))

    def test_a_past_warning_survives_the_size(self):
        """"Family size 500g" is no other product."""
        warned = [n["product"] for n in CAT.load("product-answers") if n["verdict"] == "not-recommended" and not re.search("hechsher|certification", n["product"])]
        self.assertGreater(len(warned), 90)
        for name in warned:
            for more in ("", " 12 oz", " family size 500g", ", Value Pack, 24 count", " 1.5 L"):
                self.assertEqual(headline(settle(seal(**OU), product=name + more)), "⚠️ Check needed — product note on record", name + more)

    def test_a_past_warning_is_about_one_brand(self):
        chocolate = dict(product="Dark Chocolate", product_type="chocolate")
        self.assertTrue(headline(settle(seal(**OU), label="Pareve. Ingredients: chocolate liquor, sugar, vanilla", **chocolate)).startswith("✅"))
        for product, warned in (("Miami Olive Oil Extra Virgin Olive Oil", True), ("Extra virgin olive oil", False), ("Bertolli Extra Virgin Olive Oil", False),
                                ("Trader Joe's Gnocchi", True), ("Ouzo 12", True), ("Ouzo", False)):
            self.assertEqual("product note" in headline(settle(seal(**OU), product=product)), warned, product)

    def test_plain_food_from_israel_or_with_something_added(self):
        said = lambda product, kind, label: headline(ask(product=product, product_type=kind, label=label, needs_symbol="usually-not", searched=True))
        usual = "ℹ️ Usually no hechsher needed"
        for label in ("Product of Israel", "Grown in Israel", "Origin: Israel", "Country of origin: Israel", "Imported from Israel", "Product of\nIsrael",
                      "Israeli produce", "תוצרת ישראל"):
            self.assertNotEqual(said("Strawberries", "fresh fruit", label), usual, label)
        for product, kind, label in (("Penne", "pasta", "Ingredients: durum wheat, egg. Contains: egg"), ("Penne", "pasta", "Contains: milk"),
                                     ("Spring water", "spring water", "Ingredients: water, natural flavors"), ("Water", "water", "Enhanced with electrolytes"),
                                     ("Raw almonds", "raw almonds", "Ingredients: almonds, salt, oil"), ("Raw almonds", "raw almonds", "Salted and roasted"),
                                     ("Fresh salmon", "fresh salmon", "Smoked and cured"), ("Honey", "honey", "Ingredients: honey, natural lemon flavor")):
            self.assertNotEqual(said(product, kind, label), usual, (product, label))
        for product, kind, label in (("Strawberries", "fresh fruit", "Grown in Canada"), ("Penne", "pasta", "Ingredients: durum wheat semolina, water"),
                                     ("Penne", "pasta", "Contains: wheat. May contain egg and milk"), ("Penne", "pasta", "Cooks in 10 minutes. Add salt to the water"),
                                     ("Raw almonds", "raw almonds", "Unsalted. No oil added. Contains: almonds"), ("White rice", "white rice", "Great with chicken or fish"),
                                     ("Spring water", "spring water", "Sodium free. No flavors added"), ("Table salt", "table salt", "Ingredients: salt, calcium silicate"),
                                     ("Eggs", "eggs in shell", "Grade A large eggs"), ("Extra virgin olive oil", "extra virgin olive oil", "Ingredients: extra virgin olive oil"),
                                     ("Sugar", "white sugar", "Ingredients: sugar"), ("Fresh salmon", "fresh salmon", "Contains: fish (salmon)")):
            self.assertEqual(said(product, kind, label), usual, (product, label))

    def test_every_agency_answers_by_its_ruling(self):
        starts = {"recommended": "✅ Recommended", "not-recommended": "❌ Not recommended", "conflicting": "⚠️ Conflicting rulings",
                  "one-product": "⚠️ Check needed", "limited": "⚠️ Check needed", "no-ruling": "⚠️ Check needed", "import-only": "ℹ️ Approved for import"}
        for key, a in CAT.agencies.items():
            self.assertTrue(answers.words_for(CAT, key, a["status"])["head"].startswith(starts[a["status"]]), key)

    def test_dated_lists_run_out(self):
        for name in ("alcohol", "slurpee"):
            for day, some in (("2026-12-31", True), ("2027-01-01", False)):
                kinds = {drinks.verdict_for(e, {"today": day})["kind"] for e in drinks.expand(CAT.load(name))}
                self.assertEqual("recommended" in kinds, some, (name, day, kinds))


class NeverBreak(unittest.TestCase):
    def reading(self, rnd):
        rows = self.rows
        shape = rnd.choice(["circle", "circle", "triangle", "none", "star", "oval", rnd.choice(list(SHAPES))])
        r = {"letters": rnd.choice(["U", "K", "OU", "CRC", "MK", "COR", "", rnd.choice(self.codes)]), "shape": shape,
             "star_points": rnd.choice([5, 6, -1]) if shape == "star" else 0,
             "marks": rnd.sample(MARKS, 1) if rnd.random() < .2 else []}
        if rnd.random() < .3:
            r["name"] = rnd.choice(rnd.choice(rows)["names"] or ["x"])
        if rnd.random() < .1:
            r["hebrew"] = rnd.choice(["בד״ץ", "העדה החרדית", "כשר לפסח", "חתם סופר"])
        if rnd.random() < .1:
            r["beside"] = rnd.choice(["D", "P", "Pareve", "Dairy", "Meat"])
        return r

    def package(self, rnd):
        found = []
        for _ in range(rnd.choice([1, 1, 1, 2, 3])):
            first = self.reading(rnd)
            s = {"first": first, "second": dict(first) if rnd.random() < .8 else self.reading(rnd) if rnd.random() < .7 else None}
            known = seals.identify(CAT, seals.clean(first))
            own = [c for k in known["ids"][:1] for c in CAT.agencies[k]["pictures"]]
            near = [c for k in known["ids"][:1] for c in seals.look_beside(CAT, k, seals.clean(first), known.get("bare", []) + known["beside"][:3])[1]]
            near += [c for k in known["ids"][1:9] + known["fits"] for c in CAT.agencies[k]["pictures"][:3] if c not in own + near]
            s["same"] = own if rnd.random() < .8 else rnd.sample(self.pictures, 2)
            s["different"] = near if rnd.random() < .85 else near[1:]
            if rnd.random() < .05:
                s["picked"] = rnd.choice(own + ["none"])
            found.append(s)
        return {"photo": rnd.choice([PHOTO, PHOTO, {"quality": "poor"}, {}, None]), "seals": found,
                "product": rnd.choice(["Cookies", "Bagged romaine lettuce", "Date spread", "Wine", "ממרח תמרים"]),
                "label": rnd.choice(["", "", "", "Pareve", "Dairy", "Not kosher", "Contains kitniyot", "Not for Passover", "Meat Dairy"]),
                "passover": rnd.random() < .2, "needs_symbol": rnd.choice(["yes", "usually-not", "not-food", ""])}

    def test_random_packages(self):
        with ProcessPoolExecutor(4) as pool:
            green = sum(pool.map(random_packages, range(4)))
        self.assertGreater(green, 400)          # the test must reach the answer it guards

    def random_packages(self, seed):
        self.codes, self.rows = list(CAT.lookalikes), list(CAT.agencies.values())
        self.pictures = list(CAT.by_picture)
        rnd, green = random.Random(seed), 0
        for _ in range(5000):
            p = self.package(rnd)
            out = answers.package(CAT, p)
            json.dumps(out)
            if not headline(out).startswith("✅"):
                continue
            green += 1
            text = " ".join([p["product"], p["label"]] + [str(v) for s in p["seals"] for v in s["first"].values()])
            self.assertNotRegex(p["label"], "Not kosher|Meat Dairy")
            if "kitniyot" in p["label"]:        # it is for some only, and the answer says so
                self.assertIn("those who eat kitniyot", str(out["answer"]))
            self.assertFalse(p["passover"] and p["label"] == "Not for Passover")
            good = 0
            for s in p["seals"]:
                if s.get("picked") == "none":   # the person said that no picture matches
                    continue
                if s.get("picked"):             # the person chose a picture
                    good += CAT.agencies[CAT.by_picture[s["picked"]]]["status"] in ("recommended", "limited")
                if not s["second"]:
                    self.fail("answered from one reading")
                a, b = (seals.identify(CAT, seals.clean(s[k])) for k in ("first", "second"))
                if a["sure"] and b["sure"] and a["ids"] == b["ids"]:
                    agency = CAT.agencies[a["ids"][0]]
                else:                           # several fit: one picture alone is the same, and both readings fit that seal
                    hits = {CAT.by_picture[c] for c in s["same"]} & set(a["fits"]) & set(b["fits"])
                    if not hits and all(not s[k].get("letters") and s[k].get("shape") not in seals.DRAWN for k in ("first", "second")):
                        hits = {CAT.by_picture[c] for c in s["same"]} & set(a["named"]) & set(b["named"])      # words only, with its whole name
                    agency = CAT.agencies[min(hits)] if hits else {"pictures": [], "status": ""}
                spelled = not agency["pictures"] and a.get("spelled") and b.get("spelled")
                matched = spelled or set(s["same"]) & set(agency["pictures"]) and not set(s["same"]) - set(agency["pictures"])
                fits = agency["status"] in ("recommended", "limited") and seals.covers(agency, text)
                good += bool(matched and fits and not s["first"].get("registered"))
            self.assertGreater(good, 0, json.dumps([out['answer'], p], ensure_ascii=False))
        return green

    def test_what_never_creates_a_yes(self):
        with ProcessPoolExecutor(4) as pool:
            done = [sum(x) for x in zip(*pool.map(never_a_yes, range(10, 14)))]
        for n in done:
            self.assertGreater(n, 60, done)     # each kind of yes must come up

    def never_a_yes(self, seed):
        """The order of the two readings changes nothing, and neither a denial nor less evidence turns an answer into a yes."""
        self.codes, self.rows = list(CAT.lookalikes), list(CAT.agencies.values())
        self.pictures = list(CAT.by_picture)
        rnd, count = random.Random(seed), [0, 0, 0]
        words = ["", "", "Kosher for Passover", "כשר לפסח", "No kitniyot", "כשר לפסח ללא קטניות", "Contains kitniyot", "Not for Passover", "Mehadrin", "כשר למהדרין", "Not Mehadrin", "Not kosher", "Kosher for Passover certification pending"]
        mehadrin = [k for k, a in CAT.agencies.items() if a["basis"] == ["kosharot-mehadrin"] and "ehadrin" not in a["name"] and a["pictures"]]
        yes = lambda out: (headline(out).startswith("✅"), str(out.get("answer", {}).get("passover")).startswith(("Kosher for Passover", "The P beside the symbol means Kosher for Passover")))
        said = lambda out: (headline(out), out.get("answer", {}).get("passover"))
        for _ in range(600):
            if rnd.random() < .6:               # a seal that both readings know
                key = rnd.choice(["orthodox-union", "ok-kosher-certification", rnd.choice(mehadrin)])
                r = {"orthodox-union": dict(OU), "ok-kosher-certification": dict(letters="K", shape="circle")}.get(key) or dict(name=CAT.agencies[key]["name"], shape="circle")
                near = seals.look_beside(CAT, key, seals.clean(r), [])[1]
                p = {"photo": PHOTO, "product": "Cookies", "seals": [{"first": dict(r), "second": dict(r), "same": CAT.agencies[key]["pictures"], "different": near}]}
            else:
                key, p = "", self.package(rnd)
            p.update(passover=rnd.random() < .6, label=rnd.choice(words + [""] * 6))
            for s in p["seals"]:
                for k in ("first", "second"):
                    if s[k] and rnd.random() < .7:
                        s[k]["status_words"] = rnd.choice(words)
                if s["second"] and rnd.random() < .6:
                    s["second"]["status_words"] = s["first"].get("status_words", "")
            out = answers.package(CAT, p)
            green, passover = yes(out)
            printed = " ".join([p["label"], *(str((s[k] or {}).get("status_words")) for s in p["seals"] for k in ("first", "second"))])
            self.assertTrue(passover or "kosher for Passover" not in headline(out), p)
            self.assertTrue(re.search("No kitniyot|ללא קטניות", printed) or "no kitniyot" not in str(out.get("answer")), p)
            count = [count[0] + green, count[1] + passover, count[2] + (green and key in mehadrin)]
            if all(s["second"] for s in p["seals"]):
                swapped = dict(p, seals=[dict(s, first=s["second"], second=s["first"]) for s in p["seals"]])
                self.assertEqual(said(answers.package(CAT, swapped)), said(out), json.dumps(p, ensure_ascii=False))
            for denied in answers.LABEL_SAYS:
                more = yes(answers.package(CAT, dict(p, label_says=[denied])))
                self.assertFalse(more[0] and not green or more[1] and not passover, (denied, p))
            unclear = yes(answers.package(CAT, dict(p, label_says=["passover-unclear"])))
            self.assertFalse(unclear[1] or unclear[0] and not green or green and not unclear[0] and not re.search("kitniyot|קטניות", printed), p)
            self.assertFalse(yes(answers.package(CAT, dict(p, label_says=["not-kosher"])))[0] or yes(answers.package(CAT, dict(p, label_says=["not-certified"])))[0], p)
            less = yes(answers.package(CAT, dict(p, seals=[{k: v for k, v in s.items() if k != "same"} for s in p["seals"]])))
            self.assertFalse(less[0] and not green, p)
        return count

    def test_nonsense_is_refused(self):
        rnd = random.Random(4)
        junk = [None, 0, -1, "", "x", [], {}, [None], {"a": 1}, True, "✅ Recommended", "U" * 5000, [[[]]], 1e308]
        for _ in range(4000):
            s = {k: rnd.choice(junk) for k in ("first", "second", "same", "different", "picked")}
            if rnd.random() < .5:
                s["first"] = {k: rnd.choice(junk) for k in ("letters", "shape", "marks", "star_points", "name", "hebrew", "beside")}
                s["second"] = {k: rnd.choice(junk) for k in ("letters", "shape", "marks", "star_points", "name", "hebrew", "beside")}
            p = {k: rnd.choice(junk) for k in ("photo", "product", "label", "label_says", "passover", "needs_symbol", "searched", "view")}
            p["seals"] = rnd.choice([[s], [s, s], rnd.choice(junk)])
            out = answers.package(CAT, p)
            self.assertFalse(headline(out).startswith("✅"), json.dumps(p))


def random_packages(seed):
    return NeverBreak().random_packages(seed)


def never_a_yes(seed):
    return NeverBreak().never_a_yes(seed)


if __name__ == "__main__":
    unittest.main(verbosity=1)
