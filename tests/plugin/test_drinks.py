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


if __name__ == "__main__":
    unittest.main()
