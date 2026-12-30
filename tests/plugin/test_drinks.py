"""Every drink row, asked by its own name, against what the list itself says about it. The app plays no part here.

    python3 tests/plugin/test_drinks.py
"""
import argparse
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "claude-plugin/skills/is-it-kosher/scripts"))
import kosher  # noqa: E402
from kosherlib import drinks  # noqa: E402
from kosherlib.catalog import Catalog  # noqa: E402

CAT = Catalog()
TODAY = "2026-12-28"                # inside every list's dates
YES = ("recommended", "acceptable")


def ask(files, brand, version="", symbol=""):
    return kosher.drink(CAT, argparse.Namespace(brand=brand, version=version, words=(brand + " " + version).strip(), symbol=symbol,
                                                today=TODAY), files)


def rows(files):
    return [e for f in files for e in drinks.expand(CAT.load(f))]


def names(e):
    return e.get("brand") or e.get("version"), e.get("version") or ""


def plain(s):
    return re.sub(r"[^a-z0-9]", "", str(s or "").lower())


def approves(e, seen):
    """The row alone, read plainly: does this list approve the drink as it stands?"""
    said = str(e.get("recommendation") or "").strip().lower() in ("recommended", "acceptable (not certified)", "certified")
    return said and (bool(seen) or not e.get("symbolRequired"))


class Flavors(unittest.TestCase):
    def test_a_slurpee_flavor_alone_is_found(self):
        """"Cherry", with no brand: the brands that have it, and never a plain yes that one of them does not share."""
        every = rows(kosher.SLURPEE)
        for f in sorted({e["version"] for e in every if e["version"]}):
            for said in (f, f + " slurpee"):
                out = kosher.drink(CAT, argparse.Namespace(brand="", version="", words=said, symbol="", today=TODAY), kosher.SLURPEE)
                self.assertTrue(out["rows"], said)
                if out["headline"].lower().startswith(YES):
                    self.assertTrue(all(r["headline"].lower().startswith(YES) for r in out["rows"]), said)
        out = kosher.drink(CAT, argparse.Namespace(brand="", version="", words="Zebra", symbol="", today=TODAY), kosher.SLURPEE)
        self.assertEqual((out["headline"], out["rows"]), ("Check needed", []))


class Rows(unittest.TestCase):
    def check(self, files):
        every, same = rows(files), {}
        self.assertGreater(len(every), 300)
        for e in every:
            same.setdefault(tuple(map(plain, names(e))), []).append(e)
        lost, over, under = [], [], []
        for group in same.values():
            brand, version = names(group[0])
            for seen in {"", *(str(e.get("hashgacha") or "") for e in group)}:
                out = ask(files, brand, version, seen)
                shown = {(r["listed_by"], plain(r["brand"]), plain(r["version"])) for r in out["rows"]}
                line = (brand, version, seen, out["headline"], [(e["sourceOrg"], e["recommendation"], e["note"]) for e in group][:3])
                yes = out["headline"].lower().startswith(YES)
                if not all((e["sourceOrg"], *map(plain, names(e))) in shown for e in group):
                    lost.append(line)
                if yes and not all(approves(e, seen) for e in group):
                    over.append(line)
                if not yes and all(r["headline"].lower().startswith(YES) for r in out["rows"]) and len(
                        {r["headline"] for r in out["rows"]}) == 1:
                    under.append(line)
        for name, bad in (("a list's word left out", lost), ("a yes that the list does not give", over), ("a yes held back", under)):
            with self.subTest(name):
                self.assertEqual(len(bad), 0, "\n".join(map(str, bad[:40])))

    def test_alcohol(self):
        self.check(kosher.LIQUOR)

    def test_slurpee(self):
        self.check(kosher.SLURPEE)

    def test_a_version_nobody_lists(self):
        """A flavor that is on no list gets no yes, unless the list approves the whole brand."""
        for files in (kosher.LIQUOR, kosher.SLURPEE):
            every = rows(files)
            whole = {plain(names(e)[0]) for e in every if plain(names(e)[1]) in ("", plain(names(e)[0]))
                     or re.search(r"\b(all|any|assorted)\b", names(e)[1], re.I)}
            for brand in sorted({names(e)[0] for e in every if plain(names(e)[0]) not in whole}):
                head = ask(files, brand, "Zanzibar Wobble")["headline"]
                self.assertFalse(head.lower().startswith(YES), (brand, head))

    def test_both_lists_are_named(self):
        for brand in ("Buffalo Trace", "Blanton's", "Eagle Rare"):
            out = ask(kosher.LIQUOR, brand)
            self.assertEqual(out["headline"], "Check needed")
            self.assertEqual({r["listed_by"] for r in out["rows"]}, {"cRc", "STAR-K"})
            self.assertIn("Not recommended on the STAR-K list", out["say"])
        self.assertIn("STAR-K", str(ask(kosher.LIQUOR, "Grenadine")["rows"]))

    def test_an_exact_row_comes_before_general_guidance(self):
        for brand, version, head in (("Belvedere Vodka", "", "Acceptable"), ("Grey Goose", "Vodka", "Acceptable"),
                                     ("Absolut", "Vodka", "Check needed"), ("Fleischmann's", "Vodka", "Check needed"),
                                     ("Grey Goose", "Assorted Flavored Vodkas", "Not recommended"), ("Belvedere", "Mango Vodka", "Check needed")):
            self.assertTrue(ask(kosher.LIQUOR, brand, version)["headline"].startswith(head), (brand, version))

    def test_a_flavor_brings_up_the_row_for_flavors(self):
        row = ask(kosher.LIQUOR, "Grey Goose", "Cherry Vodka")["rows"][0]
        self.assertEqual((row["version"], row["headline"]), ("Assorted Flavored Vodkas", "Not recommended"))

    def test_a_row_that_names_no_certifier(self):
        """Such a row needs a kosher symbol on the bottle, so a word that is no kosher symbol is not enough, and nobody is made the certifier."""
        unnamed = [e for e in rows(kosher.LIQUOR) if e["symbolRequired"] and not e["hashgacha"]]
        self.assertGreater(len(unnamed), 10)
        for e in unnamed:
            for seen in ("", "K", "plain K", "none", "no", "unknown", "vegan", "unreadable", "recycling", "kosher", "R", "triangle K", "gluten free"):
                got = drinks.verdict_for(e, {"today": TODAY, "symbolSeen": seen})
                self.assertNotIn(got["kind"], YES, (names(e), seen))
        for seen in ("OU", "OK", "Star-K", "cRc", "KLBD", "KSA"):
            out = ask(kosher.LIQUOR, "Camino", "Camino Real", seen)
            self.assertEqual(out["headline"], "Recommended", seen)
            self.assertNotIn("Certified by STAR-K", out["say"])
            self.assertNotIn("certified_by", out["rows"][0])

    def test_a_name_in_one_piece(self):
        """The whole name without --brand and --version gives the same answer as with them."""
        def whole(files, words):
            return kosher.drink(CAT, argparse.Namespace(brand="", version="", words=words, symbol="", today="2026-12-20"), files)["headline"]
        for files, brand, version in ((kosher.LIQUOR, "Grey Goose", "VX Vodka"), (kosher.LIQUOR, "Grey Goose", "Cherry Vodka"),
                                      (kosher.LIQUOR, "Grey Goose", "Vodka"), (kosher.LIQUOR, "Belvedere", "Mango Vodka"),
                                      (kosher.LIQUOR, "Buffalo Trace", ""), (kosher.SLURPEE, "7-Up", "USA"), (kosher.LIQUOR, "Jim Beam", "Apple")):
            words = (brand + " " + version).strip()
            self.assertEqual(whole(files, words), ask(files, brand, version)["headline"], words)

    def test_whose_row_a_name_gets(self):
        """A name gets its own row or a question, and never the row of another brand or another drink of the brand."""
        def said(words="", brand="", version="", files=kosher.LIQUOR):
            out = kosher.drink(CAT, argparse.Namespace(brand=brand, version=version, words=words, symbol="", today="2026-12-20"), files)
            return out["headline"], [(r["brand"], r["version"]) for r in out["rows"]]
        ask_which = "Which one matches yours?"
        for words in ("Heineken 0.0", "Heineken 0.0 beer"):
            self.assertEqual(said(words), (ask_which, [("Heineken 0.0", "Alcohol-Free Beer")]))
        for words in ("Grey Goose La Poire", "Bacardi Coconut", "Bacardi Limon", "Zubrowka Mango"):       # what the list says about flavors comes first
            for got in (said(words), said(brand=words), said(brand=" ".join(words.split()[:-1]) if "La" not in words else "Grey Goose", version=words.split()[-1])):
                self.assertEqual(got[0], ask_which, words)
                self.assertRegex(got[1][0][1], "Flavored", words)
        for words, brand in (("Bud Light Seltzer", "Bud Light"), ("Budweiser Seltzer", "Budweiser"), ("Stella Artois Cider", "Stella Artois")):
            self.assertEqual(said(words)[0], ask_which)
            self.assertEqual(said(brand=brand, version=words.split()[-1])[0], ask_which)
            self.assertEqual(said(brand + " beer")[0], "Acceptable (not certified)")
        for words in ("Green Flash West Coast IPA", "Stone West Coast IPA", "Captain Lawrence IPA", "Absolut Lemon"):      # Coast, Lawrence, Lemon
            self.assertEqual(said(words)[1], [], words)
        for words, row in (("DeKuyper Sour Apple Pucker", ("DeKuyper", "Sour Apple Pucker")), ("12 year Glenfiddich", ("Glenfiddich", "12")),
                           ("Leinenkugel Imperial Russian Stout", ("Leinenkugel", "Imperial Russian Stout")), ("Dewar's 12", ("Dewars", "12 Year Old")),
                           ("Titos Handmade Vodka", ("Tito's", "Handmade Vodka")), ("Titos", ("Tito's", "Handmade Vodka")), ("Baileys", ("Bailey's", "Original Irish Cream")),
                           ("Effen Vodka", ("Effen Vodka", "Effen Vodka (Flavored)")), ("Terra Brazilis", ("Terra Brazilis (cachaca)", "Terra Brazilis (cachaca)"))):
            self.assertIn(row, said(words)[1], words)
        self.assertEqual(said("Sprite Zero", files=kosher.SLURPEE)[0], ask_which)

    def test_every_row_by_its_name_in_one_piece(self):
        """No row of the lists gets another product's ruling."""
        for files in (kosher.LIQUOR, kosher.SLURPEE):
            entries = [e for f in files for e in drinks.expand(CAT.load(f))]
            for e in entries[::11]:
                brand, version = str(e["brand"] or ""), str(e["version"] or "")
                if "(" in brand or re.match("all|assorted|unflavored|flavored", version, re.I):
                    continue
                words = version if version.lower().startswith(brand.lower()) else (brand + " " + version).strip()
                out = kosher.drink(CAT, argparse.Namespace(brand="", version="", words=words, symbol=e.get("hashgacha") or "", today="2026-12-20"), files)
                own = drinks.verdict_for(e, {"symbolSeen": e.get("hashgacha") or "", "today": "2026-12-20", "symbolKnown": True})
                if (e["brand"] or e["version"], e["version"]) not in [(r["brand"], r["version"]) for r in out["rows"]]:
                    self.assertTrue(out["headline"].split(" —")[0] == own["headline"].split(" —")[0]
                                    or re.match("Which|Check|Lists", out["headline"]), (words, out["headline"], own["headline"]))


class EveryBottle(unittest.TestCase):
    def test_every_whisky_and_vodka_on_the_lists(self):
        """Under the wordings of a label each is found, and with another age or edition it is not taken for the same bottle."""
        drinks.find(CAT, drinks.LIQUOR, "x")
        rows, plain = drinks._rows[drinks.LIQUOR], lambda e: drinks.norm("%s %s" % (e["brand"], drinks._version(e)))
        words = lambda e: drinks._row_words(str(e["brand"]), drinks._version(e))[1]
        count, missed = 0, []
        for e in rows:
            text, version = plain(e), re.sub(r"\((?:19|20)\d\d\)", "", drinks._version(e))
            kind = re.search(r"\b(vodka|bourbon|irish|scotch|(?:single )?malt|\d+ (?:year|yo))\b", text)
            if not kind or re.search(r"\b(?:beer|ale|lager|stout|ipa|cider|wine|port|liqueur|cream|tequila|rum|gin|brandy|cognac|sake|triple sec|vermouth)\b", text):
                continue
            count += 1
            brand = re.sub(r"\([^)]*\)", " ", str(e["brand"]))
            version = "" if drinks.norm(version) == drinks.norm(brand) or drinks.WILDCARD.match(drinks.norm(version)) else version
            aged = re.sub(r"\b(\d+) ?(?:years? old|year|yo)\b", r"Aged \1 Years", version, flags=re.I)
            after = {"vodka": "Vodka 750 ml", "bourbon": "Kentucky Straight Bourbon Whiskey", "irish": "Irish Whiskey"}.get(kind[1], "Whisky 43% alc/vol")
            for name in {"%s %s" % (brand, version), "The %s %s %s" % (brand, aged, after)}:
                if not any(x is e or x["sourceOrg"] == e["sourceOrg"] and words(x) >= words(e) - drinks._KIND_OF_BOTTLE for x in drinks._rows_of(rows, name)[0]):
                    missed.append((name, e["sourceOrg"]))
            for other in (re.sub(r"\b(\d\d?)\b", lambda m: str(int(m[1]) + 1), "%s %s" % (brand, version), count=1), "%s %s Amontillado" % (brand, version)):
                if other != "%s %s" % (brand, version):
                    for x in drinks._rows_of(rows, other)[0]:
                        self.assertTrue(x is not e or drinks.WILDCARD.match(drinks.norm(drinks._version(e))), (other, e["brand"], drinks._version(e)))
        self.assertGreater(count, 500)
        self.assertEqual(missed, [])


if __name__ == "__main__":
    unittest.main()
