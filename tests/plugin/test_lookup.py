"""Agencies asked for the way people ask: "OU kosher", "is OU reliable", "circle K". The bare name must win.

    python3 tests/plugin/test_lookup.py
"""
import argparse
import functools
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "claude-plugin/skills/is-it-kosher/scripts"))
import kosher  # noqa: E402
from kosherlib.catalog import Catalog, norm  # noqa: E402

CAT = Catalog()
kosher.norm = functools.lru_cache(None)(norm)       # the same names are asked thousands of times here
NAMES = {}
for key, x in CAT.agencies.items():
    for name in [x["name"], *x["names"]]:
        NAMES.setdefault(norm(name), []).append(key)

FIRST = {"orthodox-union": ["OU kosher", "ou symbol", "the OU", "ou hechsher", "is OU reliable", "OU pareve", "ou certified", "OU כשר",
                            "הכשר OU", "Is the OU a reliable hechsher?", "circle U", "U circle", "U in circle", "U in a circle symbol"],
         "triangle-k": ["Triangle K", "Triangle K kosher", "K in a triangle", "K in triangle symbol"],
         "ok-kosher-certification": ["circle K", "K circle", "K in circle", "K in a circle", "circled K kosher", "is circle K reliable"],
         "vaad-hair-of-montreal": ["MK kosher Montreal"]}
# What these found before question words were dropped.
SAME = {"Earth Kosher": "Earth Kosher Certification Agency", "is Earth Kosher reliable": "Earth Kosher Certification Agency",
        "OK Kosher Brussels": "OK Kosher Certification", "Mexico Kosher": 'Hashgacha Charedis of Mexico "Koshermex"',
        "Monterrey Kosher": "MK", "Edmonton Kollel": "EK"}


def found(words):
    return kosher.asked(CAT, words)


def heads(words):
    return [x["headline"] for x in kosher.agency(CAT, argparse.Namespace(words=words))["agencies"]]


class Lookup(unittest.TestCase):
    def test_questions(self):
        for key, asked in FIRST.items():
            for words in asked:
                with self.subTest(words):
                    self.assertEqual(found(words)[:1], [key])

    def test_same_letters_all_shown(self):
        for bare, words, key in (("MK", "MK kosher", "vaad-hair-of-montreal"), ("EK", "EK kosher", None),
                                 ("cRc", "crc kosher", "crc-chicago-rabbinical-council")):
            with self.subTest(words):
                self.assertEqual(heads(words)[:len(heads(bare))], heads(bare))
                self.assertTrue(heads(words))
                if key:
                    self.assertIn(CAT.agencies[key]["name"], " ".join(heads(words)))

    def test_no_worse_than_before(self):
        for words, name in SAME.items():
            with self.subTest(words):
                self.assertTrue(heads(words)[0].endswith("— " + name), heads(words)[:2])
        self.assertEqual(heads("Real Kosher"), [])

    def test_other_spellings_and_word_order(self):
        """People write "Vaad Hakashrut", "KofK" and "Beth Din of Manchester"; each is the agency meant, and first."""
        for words, name in {
                "Vaad Hakashruth of Austin": "Vaad HaKashrus of Austin", "Vaad Hakashrut of Baltimore": "Star-K Kosher Certification",
                "Vaad Hakashruth of Las Vegas": "Va'ad HaKashrus of Las Vegas", "Beth Din of Manchester": "Manchester Beis Din",
                "Beis Din Manchester": "Manchester Beis Din", "KofK": "KOF-K Kosher Supervision", "StarK": "Star-K Kosher Certification",
                "EarthKosher": "Earth Kosher Certification Agency", "Edah HaChareidis": "Beth Din Zedek of Eda HaCharedith of Jerusalem",
                "Badatz Eidah Hachareidis": "Beth Din Zedek of Eda HaCharedith of Jerusalem", "Jerusalem Rabbinate": "Rabbanut Jerusalem",
                "Haifa Rabbinate": "Rabbanut Haifa", "Montreal Vaad": "Vaad Hair of Montreal", "Denver Vaad": "Vaad Hakashrus of Denver",
                "Vaad of Tidewater": "Vaad Hakashrus of Tidewater", "Va'ad Ha'Kashrut Montreal": "Va'ad Ha'Kashrut (Montreal, Rabbi Yudel Rosenberg)"}.items():
            with self.subTest(words):
                self.assertEqual(CAT.agencies[found(words)[0]]["name"], name)
        for words, names in {
                "Philadelphia Vaad Hakashrut": ["Philadelphia Vaad Hakashrus (Committee of Kosher Supervision)"], "Rav Landau": ["Rabbi Chaim Yitzchok Eizik Landau"],
                "Shomron rabbinate": ["Rabbanut Shomron (Samaria)", "Rabbanut Shomron Mehadrin"],
                "Mateh Binyamin rabbinate": ["Rabbanut Mateh Binyamin (Binyamin)", "Rabbanut Mateh Binyamin Mehadrin"]}.items():
            with self.subTest(words):
                self.assertLessEqual(set(names), {CAT.agencies[k]["name"] for k in found(words)})
        for words in ("Vaad Hakashruth of Austin", "Vaad Hakashrut of San Diego", "Vaad Hakashrut of Baltimore"):      # no other city's vaad
            self.assertNotIn("Montreal", str([CAT.agencies[k]["name"] for k in found(words)]), words)

    def test_only_question_words(self):
        self.assertEqual(found("is kosher")[:3], found("kosher")[:3])
        self.assertTrue(found("בד״ץ"))
        self.assertEqual(found(""), [])

    def test_every_name_comes_first(self):
        for name, keys in NAMES.items():
            if name:
                self.assertIn(kosher.asked(CAT, name)[0], keys, name)

    def test_short_names_of_the_recommended(self):
        for name, keys in NAMES.items():
            if not name or len(name) > 12 or not any(CAT.agencies[k]["status"] == "recommended" for k in keys):
                continue
            for words in (name + " kosher", name + " symbol"):
                if norm(words) not in NAMES:
                    with self.subTest(words):
                        self.assertEqual(found(words)[:1], found(name)[:1])

    def test_find_in_a_list(self):
        for words in ("OU", "OU kosher", "the OU", "is OU reliable", "circle U"):
            with self.subTest(words):
                out = kosher.lists(CAT, argparse.Namespace(words="crc", find=words, out=None))
                self.assertTrue(out["who"][0].startswith("Orthodox Union"), out)


if __name__ == "__main__":
    unittest.main()
