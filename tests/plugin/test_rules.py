"""Rules that must never break, and the seals people most often confuse.

    python3 tests/plugin/test_rules.py
"""
import json
import random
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
            s["same"] = [c for c in step["pictures"] if CAT.by_picture[c] == key]
            s["different"] = [c for c in step["pictures"] if CAT.by_picture[c] != key]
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
    "K in a six-point star": (dict(letters="K", shape="star", star_points=6), "ask"),        # Gesher K, or nobody we know
    "K in a star, points not counted": (dict(letters="K", shape="star", star_points=-1), "ask"),
    "MK": (dict(letters="MK", shape="circle"), "ask"),
    "KMD": (dict(letters="KMD", shape="none"), "ask"),
    "KMD, Mexico Kosher": (dict(letters="KMD", shape="oval", name="MEXICO KOSHER"),       # Miami's says KM or KDM
                           "✅ Recommended — approved/recognized for import by the Chief Rabbinate of Israel (Aug 2026 list) (KMD)"),
    "bare Badatz": (dict(hebrew="בד״ץ"), "⚠️ Check needed"),
    "bare Chatam Sofer": (dict(hebrew="חתם סופר"), "ask"),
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

    def test_plain_k_only_after_the_real_seals(self):
        """United Mehadrin prints a K in an oval: hold its picture against the photo before saying "plain K"."""
        s = seal(letters="K", shape="oval")
        out = ask(s)
        self.assertEqual(out["next"], "compare")
        shown = out["seals"][0]["pictures"]
        self.assertEqual({CAT.by_picture[c] for c in shown}, {"united-mehadrin-kosher"})
        self.assertEqual(headline(ask(dict(s, same=[], different=shown))), "❌ Not recommended — Plain K")
        same = ask(dict(s, same=shown, different=[]))
        self.assertEqual(same["next"], "ask")
        self.assertEqual(CAT.by_picture[same["seals"][0]["pictures"][0]] if same["seals"] else "", "united-mehadrin-kosher")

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
        self.assertEqual(headline(ask(s)), "ask")

    def test_agencies_without_a_picture(self):
        full = dict(shape="circle", name="Riga Rabbinate")
        self.assertFalse(CAT.agencies["riga-rabbinate"]["pictures"])
        self.assertRegex(headline(ask(seal(**full))), "^✅ Recommended — .*Riga Rabbinate")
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
                self.assertEqual(green, CAT.status(CAT.by_picture[code]) == "recommended", key)
                self.assertFalse(green and "no ruling on record" in out["say"] + out["why"], key)

    def test_a_recommended_answer_says_who_recommends_it(self):
        names = {x["id"]: x for x in CAT.load("lists")}
        for key, a in CAT.agencies.items():
            for code in a["pictures"][:1]:
                key = CAT.by_picture[code]
                out = ask(dict(seal(letters="", shape="other"), picked=code))["answer"]
                if not out["headline"].startswith("✅"):
                    self.assertFalse({"recommended_by", "ask_link", "list_links"} & set(out), key)
                    continue
                by, on = out["recommended_by"], {k for k, x in names.items() if key in x.get("who", ())}
                for k in on - {"ako", "group", "chief2026", "chief2017"}:
                    self.assertIn(names[k]["short"], by, key)
                self.assertNotIn("AKO", by)
                only_import = not on - {"ako", "chief2026", "chief2017"}
                self.assertEqual("only approval" in by, only_import, key)
                self.assertEqual(by.endswith("Some rabbinic authorities do not rely on this list."), only_import, key)
                self.assertEqual("ask_link" in out, bool(out.get("list_links")), key)
                self.assertEqual("ask_link" in out, bool(on - {"ako", "group", "Kansas City Vaad"}), key)
                for x in out.get("list_links", []):
                    self.assertTrue(x["link"].startswith("http") and "hbha.edu" not in x["link"], x)

    def test_an_import_list_is_called_what_it_is(self):
        kmd = CAT.recommended_by("kmd")
        self.assertTrue(kmd["recommended_by"].startswith("Recognized for import by the Chief Rabbinate of Israel."), kmd)
        self.assertEqual((kmd["ask_link"], len(kmd["list_links"])), ("Do you want a link directly to the list?", 1))

    def test_what_real_packages_print(self):
        cor = settle(seal(letters="COR", shape="oval", name="112", hebrew="כשר"))         # a plant number is no reason to ask
        self.assertEqual(headline(cor), "✅ Recommended — Kashruth Council of Canada COR")
        dairy = settle(seal(letters="K", shape="circle", beside="D"))
        self.assertEqual((headline(dairy), dairy["answer"]["on_the_label"]), ("✅ Recommended — OK Kosher Certification", "D"))
        weak = settle(seal(letters="K", shape="triangle"))["answer"]                      # on an import list, and not recommended
        self.assertTrue(weak["headline"].startswith("❌ Not recommended — Triangle K"))
        self.assertNotIn("source", weak)
        self.assertIn("Chief Rabbinate import list", weak["also_on"])

    def test_the_pictures_before_the_person(self):
        """Letters that fit several seals: hold their pictures against the photo, and ask only if that does not settle it."""
        for reading, real, expected in (
                (dict(letters="MK", shape="circle"), "vaad-hair-of-montreal", "✅ Recommended — Vaad Hair of Montreal"),
                (dict(letters="K", shape="scroll"), "vaad-hakashrus-of-denver", "✅ Recommended — Vaad Hakashrus of Denver"),
                (dict(letters="U", shape="oval"), "orthodox-union", "✅ Recommended — Orthodox Union"),        # on a curved bottle
                (dict(letters="K", shape="rosette", marks=["ribbon"]), "blue-ribbon-kosher", "✅ Recommended — Blue Ribbon Kosher"),
                (dict(letters="K", shape="rosette", marks=["ribbon"]), "rabbi-yechiel-babad-tartikover-rav",
                 "✅ Recommended — Rabbi Yechiel Babad (Tartikover Rav)"),
                (dict(letters="SHK", shape="circle"), "shk", "⚠️ Conflicting rulings — SHK")):
            with self.subTest(real):
                self.assertEqual(ask(seal(**reading))["next"], "compare")
                self.assertEqual(headline(settle(seal(**reading), real=real)), expected)
        for reading in (dict(letters="MK", shape="circle"), dict(letters="U", shape="oval")):
            self.assertEqual(settle(seal(**reading), real="nobody")["next"], "ask")
            both = seal(**reading)
            shown = ask(both)["seals"][0]["pictures"]
            self.assertEqual(ask(dict(both, same=shown, different=[shown[0]]))["next"], "ask")
        shown = ask(seal(letters="MK", shape="circle"))["seals"][0]["pictures"]
        self.assertEqual(ask(dict(seal(letters="MK", shape="circle"), same=shown))["next"], "ask")       # several "the same": nothing settled
        for odd in (dict(letters="U", shape="circle", registered=True), dict(letters="K", shape="circle", hebrew="הרב כהן")):
            self.assertEqual(ask(seal(**odd))["next"], "ask")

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

    def test_one_seal_one_answer(self):
        """A seal that the lists carry under two names: the same answer for both, and never a list's word left out."""
        he = "בהשגחת הבד״ץ חוג חתם סופר בני ברק כשר למהדרין"
        out = settle(seal(letters="", shape="circle", hebrew=he), real="chug-chasam-sofer")
        self.assertEqual(headline(out), "⚠️ Conflicting rulings — Chug Chasam Sofer")
        self.assertIn("COR", out["more"]["on_lists"])
        self.assertIn("Symbols not recommended", out["more"]["on_lists"])
        for key, first in CAT.same_seal.items():
            for code in CAT.agencies[key]["pictures"] + CAT.agencies[first]["pictures"]:
                self.assertEqual(CAT.by_picture[code], first)
        self.assertEqual(headline(settle(seal(letters="KJK", shape="oval", name="Kiryas Joel Kashrus Division"))),
                         "✅ Recommended — " + CAT.agencies["kjk-kiryas-joel"]["name"])

    def test_ou_kitniyot(self):
        label = "OU Kitniyot: Acceptable for those who consume kitniyot on Passover"
        self.assertEqual(headline(settle(seal(**OU), label=label, passover=True)), "⚠️ Check needed — kitniyot wording on the label")
        self.assertEqual(headline(settle(seal(**OU), label=label)), "✅ Recommended — Orthodox Union")
        out = settle(seal(**OU), label="OU-P Kosher for Passover", passover=True)
        self.assertEqual(headline(out), "✅ Recommended — Orthodox Union")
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

    def test_passover_and_milk_in_the_answer(self):
        line = lambda s=OU, **more: settle(seal(**s), passover=True, **more)["answer"]
        no = line(label="This is not a Kosher for Passover product")
        self.assertEqual((no["headline"], no["passover"]), ("⚠️ Check needed — Orthodox Union", "label says NOT Kosher for Passover."))
        for reading, yes in ((dict(OU, beside="P"), True), (dict(OU, status_words="Kosher for Pesach"), True), (OU, False),
                             (dict(letters="K", shape="circle", beside="P"), True), (dict(OU, beside="Pareve"), False),
                             (dict(letters="CRC", shape="triangle", beside="P"), False)):
            self.assertEqual(line(reading)["passover"].startswith("Kosher for Passover wording read"), yes, reading)
        one = seal(dict(OU), **dict(OU, beside="P"))        # only one of the two readings saw the P
        self.assertTrue(settle(one, passover=True)["answer"]["passover"].startswith("not confirmed"))
        milk = settle(seal(**OU, beside="Pareve"), label="Contains: Milk")["answer"]
        self.assertEqual((milk["headline"], milk["say"]), ("⚠️ Check needed — Orthodox Union", "We identified the symbol. " + seals.MILK))
        for label in ("Non-dairy", "May contain milk", "Contains: Coconut milk"):
            self.assertEqual(headline(settle(seal(**OU, beside="Pareve"), label=label)), "✅ Recommended — Orthodox Union", label)

    def test_every_agency_answers_by_its_ruling(self):
        starts = {"recommended": "✅ Recommended", "not-recommended": "❌ Not recommended", "conflicting": "⚠️ Conflicting rulings",
                  "one-product": "⚠️ Check needed", "limited": "⚠️ Check needed", "no-ruling": "⚠️ Check needed"}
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
            self.assertNotRegex(p["label"], "Not kosher|kitniyot|Meat Dairy")
            self.assertFalse(p["passover"] and p["label"] == "Not for Passover")
            good = 0
            for s in p["seals"]:
                if s.get("picked"):             # the person chose a picture, or said that none matches
                    good += s["picked"] != "none" and CAT.agencies[CAT.by_picture[s["picked"]]]["status"] in ("recommended", "limited")
                    continue
                if not s["second"]:
                    self.fail("answered from one reading")
                a, b = (seals.identify(CAT, seals.clean(s[k])) for k in ("first", "second"))
                if a["sure"] and b["sure"] and a["ids"] == b["ids"]:
                    agency = CAT.agencies[a["ids"][0]]
                else:                           # several fit: one picture alone is the same, and both readings fit that seal
                    hits = {CAT.by_picture[c] for c in s["same"]} & set(a["fits"]) & set(b["fits"])
                    agency = CAT.agencies[min(hits)] if hits else {"pictures": [], "status": ""}
                spelled = not agency["pictures"] and a.get("spelled") and b.get("spelled")
                matched = spelled or set(s["same"]) & set(agency["pictures"]) and not set(s["same"]) - set(agency["pictures"])
                fits = agency["status"] in ("recommended", "limited") and seals.covers(agency, text, "")
                good += bool(matched and fits and not s["first"].get("registered"))
            self.assertGreater(good, 0, json.dumps([out['answer'], p], ensure_ascii=False))
        return green

    def test_nonsense_is_refused(self):
        rnd = random.Random(4)
        junk = [None, 0, -1, "", "x", [], {}, [None], {"a": 1}, True, "✅ Recommended", "U" * 5000, [[[]]], 1e308]
        for _ in range(4000):
            s = {k: rnd.choice(junk) for k in ("first", "second", "same", "different", "picked")}
            if rnd.random() < .5:
                s["first"] = {k: rnd.choice(junk) for k in ("letters", "shape", "marks", "star_points", "name", "hebrew", "beside")}
                s["second"] = {k: rnd.choice(junk) for k in ("letters", "shape", "marks", "star_points", "name", "hebrew", "beside")}
            p = {k: rnd.choice(junk) for k in ("photo", "product", "label", "passover", "needs_symbol", "searched", "view")}
            p["seals"] = rnd.choice([[s], [s, s], rnd.choice(junk)])
            out = answers.package(CAT, p)
            self.assertFalse(headline(out).startswith("✅"), json.dumps(p))


def random_packages(seed):
    return NeverBreak().random_packages(seed)


if __name__ == "__main__":
    unittest.main(verbosity=1)
