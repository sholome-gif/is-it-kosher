"""What is printed on a package: for Passover or not, kitniyot, dairy, meat and pareve, and the P beside a seal, both ways.

    python3 tests/plugin/test_labels.py
"""
import sys
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "claude-plugin/skills/is-it-kosher/scripts"))
from kosherlib import seals  # noqa: E402


def rows(text):
    """One wording between bars; "~" is a line break on the package."""
    return [t.strip().replace("~", "\n") for t in text.replace("\n", "|").split("|")]


NOT_PASSOVER = rows("""This is not a Kosher for Passover product|Do not use on Passover|Not to be used on Passover|Not for use on Passover
Not for use during Passover|Kosher year round except Passover|Kosher year round excluding Passover
Not certified by the OU for Passover|not suitable for Pesach use|כשר לכל ימות השנה חוץ מפסח|כשר למעט פסח|לא בפסח|לא לשימוש בפסח
Not for Passover|Not Kosher for Passover|Isn’t kosher for Passover|No longer certified for Passover|Not Kosher L'Pesach
Not intended for use during the Passover holiday|Kosher all year, not including Passover|Unsuitable for Passover
Kosher all year except on Pesach|Kosher for year-round use only|Do not eat on Passover|Kosher for Passover: No
Without Passover certification|Passover not included|לא כולל פסח|אינו כשר לפסח|לימות השנה ולא לפסח|אין להשתמש בפסח|לא מתאים לפסח
לא לשימוש בימי הפסח|לימות השנה בלבד|לֹא לְפֶסַח|Not for~Passover use|This product is not currently certified for Passover
Not presently kosher for Passover|Not yet certified for Pesach|Not at present kosher for Passover|Not specifically certified for Passover
Not officially approved for Passover|NOT / KOSHER FOR PASSOVER|NOT (certified for Passover)|NOT — certified for Passover
המוצר אינו כרגע כשר לפסח|אינו בשום אופן כשר לפסח|עדיין לא כשר לפסח|Pas actuellement cacher pour Pessah|Non certifié pour Pessah""")
FOR_PASSOVER = rows("""Non-GMO Kosher for Passover|No preservatives. Kosher for Passover|No MSG, Kosher for Passover
No artificial flavors Kosher for Passover|כשר לפסח ולכל ימות השנה|Kosher for Pesach|Certified for Passover
Kosher all year including Passover|Kosher for Passover|Kosher L'Pesach|Kosher l’Pesach|Kosher le-Pesach|For Passover use
Contains no kitniyot. Kosher for Passover|Gluten free, not from concentrate, Kosher for Passover|Kosher for Passover - No MSG
No added sugar Kosher for Passover|Not only kosher for Passover|Approved for Passover|כשר לכל ימות השנה כולל פסח
ללא קטניות כשר לפסח|ללא גלוטן, כשר לפסח|כשרה לפסח|כָּשֵׁר לְפֶסַח|Kosher~for Passover|Suitable for Passover|כשר למהדרין לפסח|כשר פרווה לפסח
Not a low calorie food. Kosher for Passover|No jelly added Kosher for Passover|Do not microwave Kosher for Passover
Not for resale - Kosher for Passover|MSG: no. Kosher for Passover|Do not use if seal is broken. Kosher for Passover
Look for the date on the lid. Kosher for Passover|כשר לפסח רק לאוכלי קטניות|כשר לפסח בלבד|כשר לפסח כשר למהדרין|Kosher for Passover and all year round""")
UNCLEAR = rows("""|Passover|Passover recipes on our site|Kosher|Happy Pesach|פסח שמח|Kosher for Passover only when bearing OU-P
Kosher for Passover if marked with a P|No MSG|לכל ימות השנה|Look for our other products certified for Passover
Our other cookies are kosher for Passover|Kosher for Passover subject to rabbinical approval|OU-P required for Passover
To be kosher for Passover, this product needs a P|Kosher for Passover only when marked "Kosher for Passover"
This product is Kosher for Passover only when bearing a "Kosher for Passover" symbol|כשר לפסח רק אם מוטבע "כשר לפסח"|כשר לפסח רק כשמוטבע על גבי האריזה
כשר לפסח רק כאשר מוטבע על האריזה "כשר לפסח"|כשר לפסח רק עם הטבעה כשר לפסח|כשר לפסח רק בתוספת מדבקה|כשר לפסח כשמצורפת מדבקה
Kosher for Passover only in specially marked packages|Kosher for Passover only as marked|Kosher for Passover where indicated
Kosher for Passover - only with Passover seal|Kosher for Passover (when indicated on package)|Also try our crackers, certified for Passover""")
KITNIYOT = rows("כשר לפסח לאוכלי קיטניות|לאוכלי ליפתית|לאוכלי לפתית|Contains kitniyos|For kitniyos eaters|לאוכלי קטניות|כשר לפסח לאוכלי קטניות|מכיל קטניות|Contains kitniyot|For kitniyot eaters|ללא גלוטן. מכיל קטניות")
NO_KITNIYOT = rows("""לא מכיל קטניות|ללא קטניות|ללא חשש קטניות|אינו מכיל קטניות|no kitniyot|contains no kitniyot|kitniyot free|Kitniyot-free
No chametz or kitniyot|No gebrokts or kitniyos|ללא שרויה וללא קטניות|ללא שרויה וקטניות|non-kitniyot|Does not contain kitniyot|For those who do not eat kitniyot|Without kitniyot""")

NOT_KOSHER = rows("""Not kosher|NOT KOSHER|Not certified kosher|This product is no longer kosher certified|Not under kosher supervision
Not a kosher product|This product is not currently kosher|No kosher certification|Without kosher supervision|Non-kosher|This is not kosher
This item isn't kosher|Contains non-kosher ingredients|לא כשר|אינו כשר|המוצר אינו כשר|המוצר אינו מאושר ככשר|ללא תעודת כשרות|ללא השגחת כשרות|אין למוצר תעודת כשרות""")
NOT_VALID = rows("""OU symbol printed in error|The kosher symbol was printed by mistake|Unauthorized use of the OU symbol
The OU certification has been revoked|The kosher certification was withdrawn|This product is not certified by the OU
The Star-K symbol appears in error|No longer certified by the OU|This product is no longer certified by the Orthodox Union
No longer under OU supervision|No longer OU certified|This product is not under OU supervision|The OU symbol on this label was printed in error|Not certified by the Orthodox Union""")
STILL_KOSHER = rows("""Kosher|Certified kosher|Not kosher for Passover|Not certified kosher for Passover|אינו כשר לפסח|Contains no non-kosher ingredients
Kosher. Not certified organic|Not certified by the USDA|Not approved by the FDA|Do not use if the seal is broken. Kosher|Not only kosher but vegan
Best before date printed on lid|Kosher certification no. 123|No MSG. Kosher certified|No preservatives, kosher certified|כשר|לא מכיל גלוטן. כשר
OU certified. Do not use if printed seal is missing|No artificial flavors Kosher|Not a source of fiber. Kosher|Free of non-kosher ingredients|Not kosher-for-Passover
Not made with non-kosher gelatin. Fish gelatin|Does not contain non-kosher ingredients|We do not use non-kosher ingredients|Not certified by the OU for Passover""")

# None of these is evidence of dairy, of meat or of milk beside "Pareve".
CLEAR = rows("""Non-dairy|Nondairy creamer|dairy free|Dairy-Free|contains no dairy|not dairy|no meat|meat free|meat substitute|meatless
לא חלבי|ללא חלב|נטול חלב|may contain milk|Made in a facility that also processes milk|Made on equipment that also processes milk
contains no milk|milk free|Ingredients: coconut milk, sugar|Ingredients: almond milk|Contains: soy milk|Ingredients: oat milk, salt
Ingredients: rice milk|Ingredients: cashew milk|רכיבים: חלב קוקוס, סוכר|רכיבים: חלב שקדים|רכיבים: חלב סויה
Ingredients: cocoa butter, sugar|Ingredients: peanut butter|Ingredients: almond butter|Ingredients: shea butter
Ingredients: cream of tartar|Ingredients: coconut cream|עלול להכיל חלב|רכיבים: חלבון סויה, מים|Contains: soy. May contain milk, nuts
Ingredients: sugar, cocoa. May contain traces of milk|Contains no milk, eggs or nuts|Does not contain milk|Does not contain dairy
Produced on shared equipment with milk|Made in a facility that contains milk|Contains: wheat, soy|Meat alternative|Plant-based meat
Meat made from plants|Meat from plants|Plant-based ground meat|Great on meat, chicken and fish|Just add ground meat|Meat & poultry rub
Adds flavor to meat, chicken and vegetables|Ideal with meat and fish dishes|Ingredients: olives, water, salt, lactic acid (not from milk)
Ingredients: olives, lactic acid (not derived from milk)|Ingredients: potatoes, sour cream and onion flavor (non-dairy)
Without dairy|Free of dairy and eggs|Lactose free|Ingredients: potato, salt. Serve with milk|Enjoy with meat or fish
רכיבים: קמח, מים. מיוצר במפעל המשתמש בחלב|אינו מכיל חלב|רכיבים: תחליף חלב, סוכר|רכיבים: חמאת בוטנים|Coconut meat
Made on dairy equipment|Ingredients: butternut squash, butter beans|Ingredients: sugar, may contain~milk""")
MILKY = rows("""Contains: Milk|Contains milk|CONTAINS: SOY, MILK|Ingredients: sugar, whey|Ingredients: casein|Contains sodium caseinate
Ingredients: lactose|Ingredients: buttermilk|Ingredients: flour, milk powder|Ingredients: butterfat|Ingredients: cheddar cheese
Ingredients: cream, sugar|Ingredients: cheese made from milk|Ingredients: sour cream and onion flavor (milk)|Ingredients: flour, butter|מכיל חלב|אבקת חלב|רכיבים: סוכר, חלב, קקאו|רכיבים: סוכר וחלב
Ingredients: cocoa butter, milk|Ingredients: coconut milk, sodium caseinate|May contain nuts. Contains: milk|May contain nuts Contains milk
Non-dairy creamer. Contains sodium caseinate|Made in a facility that processes nuts. Contains milk|Ingredients: lactose free milk
Ingredients: vitamin B1.5, milk|מכיל גלוטן, סויה וחלב|רכיבים: חלבון חלב|עלול להכיל אגוזים. מכיל חלב|Ingredients: sugar~milk""")
DAIRY = "the package is marked pareve and also dairy"
MEAT = "the package is marked pareve and also meat"


def read(**raw):
    return seals.clean(raw)


def out(label, *beside):
    return seals.conflicts(label, list(beside), False)[0]


class Passover(unittest.TestCase):
    def test_wording(self):
        for texts, want in ((NOT_PASSOVER, (True, False)), (FOR_PASSOVER, (False, True)), (UNCLEAR, (False, False))):
            for t in texts:
                with self.subTest(t):
                    got = seals.passover_words(t)
                    self.assertEqual((got["not"], got["yes"]), want)

    def test_kitniyot(self):
        for texts, want in ((KITNIYOT, True), (NO_KITNIYOT, False)):
            for t in texts:
                for passover in (True, False):
                    with self.subTest(t):
                        self.assertEqual(seals.kitniyot(t, passover), want)
        self.assertTrue(seals.kitniyot("Acceptable for those who consume kitniyot on Passover", True))
        self.assertFalse(seals.kitniyot(read(letters="OU", hebrew="לא מכיל קטניות")["status"]))

    def test_not_kosher_for_passover_is_not_the_same_as_not_kosher(self):
        self.assertEqual(out("Not Kosher L'Pesach"), [])
        for t in NOT_KOSHER:
            with self.subTest(t):
                self.assertEqual(out(t), ["the package says it is not kosher"])
        for t in NOT_VALID:
            with self.subTest(t):
                self.assertEqual(out(t), [seals.NOT_VALID])
        for t in STILL_KOSHER:
            with self.subTest(t):
                self.assertEqual(out(t), [])

    def test_mevushal(self):
        both = ["the package says both mevushal and not mevushal"]
        for t in rows("Not mevushal|Non-mevushal|Non mevushal wine|לא מבושל|יין לא מבושל|אינו מבושל|Mevushal|מבושל|יין מבושל|This wine is not mevushal"):
            with self.subTest(t):
                self.assertEqual(out(t), [])
        for t in rows("Mevushal. Not mevushal|מבושל לא מבושל|Mevushal לא מבושל"):
            with self.subTest(t):
                self.assertEqual(out(t), both)

    def test_long_text(self):
        for bit in ("not for ", "no ", "not by the ", " ", "made in ", "contains ", "may contain ", "no milk, ", "לא ", "ללא חלב ", "a", "eat a "):
            for text in ((bit * 5000)[:5000], "not" + (bit * 5000)[:5000] + "x", "Pareve " + (bit * 5000)[:5000]):
                start = time.time()
                seals.passover_words(text), seals.kitniyot(text, True), out(text)
                self.assertLess(time.time() - start, 1.5, bit)


class DairyMeatPareve(unittest.TestCase):
    def test_no_evidence(self):
        for t in CLEAR:
            for pareve in ("Pareve", "Parve", "פרווה"):
                with self.subTest(t):
                    self.assertEqual(out(pareve + ". " + t), [])
                    self.assertEqual(out(t, read(letters="OU", beside=pareve)), [])

    def test_milk(self):
        for t in MILKY:
            with self.subTest(t):
                self.assertEqual(out("Pareve. " + t), [seals.MILK])
                self.assertEqual(out(t, read(letters="OU", beside="PARVE")), [seals.MILK])
                self.assertEqual(out(t), [])
                self.assertEqual(out("Not pareve. " + t), [])

    def test_marked_both(self):
        for t, want in (("Pareve Dairy", [DAIRY]), ("פרווה חלבי", [DAIRY]), ("Pareve. Contains: Dairy, milk", [DAIRY]),
                        ("Pareve Meat", [MEAT]), ("פרווה בשרי", [MEAT]), ("Dairy Meat", ["the package is marked both dairy and meat"]),
                        ("non-pareve dairy", []), ("לא פרווה, חלבי", []), ("Dairy. No meat", []), ("Meat. Dairy free", [])):
            with self.subTest(t):
                self.assertEqual(out(t), want)
        self.assertEqual(out("Pareve. Contains milk", read(letters="OU", beside="D")), [DAIRY])

    def test_wording_in_the_seal(self):
        self.assertEqual(out("Pareve", read(letters="OU", name="Non-Dairy")), [])
        self.assertEqual(out("Dairy", read(letters="OU", name="Not Pareve")), [])


class PassoverLetter(unittest.TestCase):
    def test_letter(self):
        ou, p = "orthodox-union", dict(letters="OU", beside="P")
        both = lambda **raw: {"first": raw, "second": raw}
        for beside in ("P", "p", "D-P", "DP", "D P", "OU-P", "OU P", "Dairy P", "Passover", "OU Passover", "לפסח"):
            self.assertTrue(seals.passover_letter(ou, both(letters="OU", beside=beside)), beside)
        for raw in (dict(letters="OUP"), dict(letters="OU-P"), dict(letters="OU", status_words="P"), dict(letters="OU", name="Kosher P"),
                    dict(name="OU-P"), dict(letters="OUDP")):
            self.assertTrue(seals.passover_letter(ou, both(**raw)), raw)
        for key in seals.PASSOVER_P:
            self.assertTrue(seals.passover_letter(key, both(letters="K", beside="P")), key)
        for beside in ("", "D", "DE", "Pareve", "P Pareve", "P PARVE", "P פרווה", "M", "Product", "P 123", "Not for Passover P", "Not for Passover", "Passover recipes"):
            self.assertFalse(seals.passover_letter(ou, both(letters="OU", beside=beside)), beside)
        self.assertFalse(seals.passover_letter(ou, both(letters="OU", beside="P", status_words="Parve")))
        self.assertFalse(seals.passover_letter("crc-chicago-rabbinical-council", both(**p)))
        self.assertFalse(seals.passover_letter(ou, {"first": p, "second": dict(letters="OU")}))
        self.assertFalse(seals.passover_letter(ou, {"first": p, "second": dict(letters="OU", beside="P PARVE")}))
        self.assertFalse(seals.passover_letter(ou, {"first": p}))
        self.assertFalse(seals.passover_letter(ou, {"picked": "x"}))


if __name__ == "__main__":
    unittest.main()
