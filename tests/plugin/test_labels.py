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
המוצר אינו כרגע כשר לפסח|אינו בשום אופן כשר לפסח|עדיין לא כשר לפסח|Pas actuellement cacher pour Pessah|Non certifié pour Pessah
This product is not independently verified as kosher for Passover|Not deemed kosher for Passover|Not, at present, certified for Passover
This item is NOT, under any circumstances, suitable for Passover|Not guaranteed kosher for Passover|Not certified by us as kosher for Passover
Not regarded as kosher for Passover|המוצר לא נחשב כשר לפסח|Passover use prohibited|Passover use is not permitted|Not labeled as kosher for Passover
We cannot guarantee that this product is kosher for Passover|This product has never been verified to be kosher for Passover
The OU does not certify this product for Passover|Avoid on Passover|None of our products are kosher for Passover|אינו מוגדר ככשר לפסח
Other flavors are Kosher for Passover, this flavor is not Kosher for Passover|Other flavors available Not Kosher for Passover|Other sizes available Not for Passover
While other flavors are kosher for Passover, this product is not kosher for Passover|לא הוכשר לפסח|אין אישור כשרות לפסח""")
FOR_PASSOVER = rows("""Non-GMO Kosher for Passover|No preservatives. Kosher for Passover|No MSG, Kosher for Passover
No artificial flavors Kosher for Passover|כשר לפסח ולכל ימות השנה|Kosher for Pesach|Certified for Passover
Kosher all year including Passover|Kosher for Passover|Kosher L'Pesach|Kosher l’Pesach|Kosher le-Pesach|For Passover use
Contains no kitniyot. Kosher for Passover|Gluten free, not from concentrate, Kosher for Passover|Kosher for Passover - No MSG
No added sugar Kosher for Passover|Not only kosher for Passover|Approved for Passover|כשר לכל ימות השנה כולל פסח
ללא קטניות כשר לפסח|ללא גלוטן, כשר לפסח|כשרה לפסח|כָּשֵׁר לְפֶסַח|Kosher~for Passover|Suitable for Passover|כשר למהדרין לפסח|כשר פרווה לפסח
Not a low calorie food. Kosher for Passover|No jelly added Kosher for Passover|Do not microwave Kosher for Passover
Not for resale - Kosher for Passover|MSG: no. Kosher for Passover|Do not use if seal is broken. Kosher for Passover
Look for the date on the lid. Kosher for Passover|כשר לפסח רק לאוכלי קטניות|כשר לפסח בלבד|כשר לפסח כשר למהדרין|Kosher for Passover and all year round
Our product is kosher for Passover|All our products are kosher for Passover|This item is approved for Passover|Not mevushal Kosher for Passover
Does not contain gluten Kosher for Passover|This product is not dairy and is kosher for Passover|Only natural ingredients Kosher for Passover
No jelly Kosher for Passover|Kosher for Passover Not for resale|Sugar not added Kosher for Passover|Kosher for Passover certification no. 123
Not genetically modified. This wine is kosher for Passover|Kosher for Passover 2027|Kosher for Passover. Other flavors in this line may not be kosher for Passover; check each label|Kosher for Passover by the OU
Not to be sold separately Kosher for Passover|Not sold separately~Kosher for Passover|Never frozen This product is certified Kosher for Passover
Sediment is natural and does not affect the quality of the wine This wine is kosher for Passover|This wine is not mevushal This wine is kosher for Passover
Honey is not recommended for infants under one year This honey is kosher for Passover|כשר לפסח מופק בתהליך כבישה קרה|כשר לפסח פג תוקף 12/2026
נסו גם את המתכונים שלנו כשר לפסח|Best if used by date This product is Kosher for Passover|Refrigerate once opened This product is kosher for Passover
Some separation is normal This product is Kosher for Passover|Made from select grapes, this wine is kosher for Passover""")
UNCLEAR = rows("""|Passover|Passover recipes on our site|Kosher|Happy Pesach|פסח שמח|Kosher for Passover only when bearing OU-P
Kosher for Passover if marked with a P|No MSG|לכל ימות השנה|Look for our other products certified for Passover
Our other cookies are kosher for Passover|Kosher for Passover subject to rabbinical approval|OU-P required for Passover
To be kosher for Passover, this product needs a P|Kosher for Passover only when marked "Kosher for Passover"
This product is Kosher for Passover only when bearing a "Kosher for Passover" symbol|כשר לפסח רק אם מוטבע "כשר לפסח"|כשר לפסח רק כשמוטבע על גבי האריזה
כשר לפסח רק כאשר מוטבע על האריזה "כשר לפסח"|כשר לפסח רק עם הטבעה כשר לפסח|כשר לפסח רק בתוספת מדבקה|כשר לפסח כשמצורפת מדבקה
Kosher for Passover only in specially marked packages|Kosher for Passover only as marked|Kosher for Passover where indicated
Kosher for Passover - only with Passover seal|Kosher for Passover (when indicated on package)|Also try our crackers, certified for Passover
Kosher for Passover certification pending|Certified for Passover in 2020 only|Only the original flavor is certified for Passover
Seasonal version is kosher for Passover|Is this certified for Passover?|Some of our products are kosher for Passover|Kosher for Passover status unknown
Not all flavors are kosher for Passover|If marked with a P this product is kosher for Passover|This product may be kosher for Passover
Kosher for Passover certification has expired|Previously certified for Passover|Our matzah is certified for Passover
Also try our other products: Egg Matzo, Matzo Meal, certified for Passover|Try our other mixes: Matzo Ball Mix, certified for Passover|Look for these words: Kosher for Passover
Our products bearing the letter P are certified for Passover|Our products certified for Passover bear the OU-P symbol|Kosher for Passover claim is not valid
Only bottles with a yellow cap are kosher for Passover|Not all sizes kosher for Passover|Only packages marked OU-P are kosher for Passover|נסו גם את עוגיות הקוקוס שלנו הכשרות לפסח""")
KITNIYOT = rows("כשר לפסח לאוכלי קיטניות|לאוכלי ליפתית|לאוכלי לפתית|Contains kitniyos|For kitniyos eaters|לאוכלי קטניות|כשר לפסח לאוכלי קטניות|מכיל קטניות|Contains kitniyot|For kitniyot eaters|ללא גלוטן. מכיל קטניות")
NO_KITNIYOT = rows("""לא מכיל קטניות|ללא קטניות|ללא חשש קטניות|אינו מכיל קטניות|no kitniyot|contains no kitniyot|kitniyot free|Kitniyot-free
No chametz or kitniyot|No gebrokts or kitniyos|ללא שרויה וללא קטניות|ללא שרויה וקטניות|non-kitniyot|Does not contain kitniyot|For those who do not eat kitniyot|Without kitniyot""")

NOT_KOSHER = rows("""Not kosher|NOT KOSHER|Not certified kosher|This product is no longer kosher certified|Not under kosher supervision
Not a kosher product|This product is not currently kosher|No kosher certification|Without kosher supervision|Non-kosher|This is not kosher
This item isn't kosher|Contains non-kosher ingredients|לא כשר|אינו כשר|המוצר אינו כשר|המוצר אינו מאושר ככשר|ללא תעודת כשרות|ללא השגחת כשרות|אין למוצר תעודת כשרות
Not deemed kosher|This product is not verified as kosher|Not, at present, kosher|Not guaranteed to be kosher|This product has never been kosher certified|לא נחשב כשר|Other flavors are kosher but this product is not kosher""")
NOT_VALID = rows("""OU symbol printed in error|The kosher symbol was printed by mistake|Unauthorized use of the OU symbol
The OU certification has been revoked|The kosher certification was withdrawn|This product is not certified by the OU
The Star-K symbol appears in error|No longer certified by the OU|This product is no longer certified by the Orthodox Union
No longer under OU supervision|No longer OU certified|This product is not under OU supervision|The OU symbol on this label was printed in error|Not certified by the Orthodox Union
The OU does not certify this product|The OU no longer certifies this product|The OU doesn't supervise this product|The OU mark is unauthorized
The OU symbol is not authorized|Kosher certification has expired|Kosher certification suspended|Kosher certification pending
The OU symbol should not appear on this product|OU certification was not renewed|The kosher symbol is counterfeit|Kosher status of this product has been revoked
While other products in this line are OU certified, this product is not certified by the OU|Other flavors available: Chocolate, Vanilla OU symbol printed in error
The certification of this product by the Orthodox Union has been withdrawn""")
STILL_KOSHER = rows("""Kosher|Certified kosher|Not kosher for Passover|Not certified kosher for Passover|אינו כשר לפסח|Contains no non-kosher ingredients
Kosher. Not certified organic|Not certified by the USDA|Not approved by the FDA|Do not use if the seal is broken. Kosher|Not only kosher but vegan
Best before date printed on lid|Kosher certification no. 123|No MSG. Kosher certified|No preservatives, kosher certified|כשר|לא מכיל גלוטן. כשר
OU certified. Do not use if printed seal is missing|No artificial flavors Kosher|Not a source of fiber. Kosher|Free of non-kosher ingredients|Not kosher-for-Passover
Not made with non-kosher gelatin. Fish gelatin|Does not contain non-kosher ingredients|We do not use non-kosher ingredients|Not certified by the OU for Passover
The OU does not certify this product for Passover|Organic certification pending. Kosher|The FDA does not certify this product. Kosher|Not dairy and is kosher
Some of our other flavors are not kosher certified. Kosher|Kosher. Please check each carton, as some of our other flavors are not kosher|Fair Trade certification suspended. Kosher
Other products in this line may not be kosher. OU
Not sold separately Kosher|Not to be sold separately Kosher|Not individually labeled Kosher|Kosher certification by the OU Coupon not valid with other offers
Kosher certification OU Patent pending|Kosher supervision by the OU Alcohol removed|Under the supervision of the OU skin removed|Under OU supervision Do not use if expired
OU logo is not authorized for use by others|OU does not endorse other products
Kosher certification does not expire|Kosher. Trademark not authorized for use on other goods|Not all flavors are organic. Kosher|OU Kosher. Do not use after date shown""")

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

    def test_the_agency_on_the_package(self):
        """A denial by name counts for the agency whose symbol is there, whichever it is."""
        ksa = read(letters="KSA", name="Kosher Supervision of America")
        for t in rows("Not certified by the KSA|KSA does not certify this product|No longer certified by Kosher Supervision of America"):
            with self.subTest(t):
                self.assertEqual(out(t, ksa), [seals.NOT_VALID])
        self.assertEqual(out("Certified by KSA. Not certified organic", ksa), [])

    def test_ou_p(self):
        for t in rows("OU-P|Certified OU-P|OU-P. Kosher for Passover"):
            with self.subTest(t):
                self.assertTrue(seals.says_ou_p(t))
        for t in rows("OU-P symbol absent|An OU-P symbol is required|OU-P pending|Is it OU-P?|OU-P expired|No OU-P|Look for the OU-P"):
            with self.subTest(t):
                self.assertFalse(seals.says_ou_p(t))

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


# Ordinary lines that say nothing about kosher, each with a "no", an "only" or an "if" of its own.
AROUND = rows("""No artificial flavors or colors|No sugar added|Not from concentrate|Not a low calorie food|Never frozen|Do not refreeze|Do not use if safety seal is broken
Not labeled for individual sale|Not to be sold separately|Keep refrigerated until ready to use|Once opened, consume within 5 days|Best if used by date on lid|Does not contain nuts
Made in a facility that does not process peanuts|Without added salt|Sediment is natural and does not affect quality|Not recommended for infants under one year|Some settling may occur
Only the finest ingredients|Questions or comments? Visit us online|If you are not satisfied, return for a refund|Organic certification by QAI|Patent pending|Alcohol removed|Skin removed
Made from select grapes|Not mevushal|Not suitable for people with a nut allergy|This product is not a toy|Not tested on animals|Unsalted""")
AROUND_HE = rows("""ללא חומרים משמרים|ללא תוספת סוכר|לא מכיל אגוזים|לא מיועד לתינוקות מתחת לגיל שנה|אין להקפיא שוב|אין לחמם במיקרוגל|פג תוקף 12/2026|חפשו אותנו בפייסבוק
נסו גם את הטעמים האחרים שלנו|מיוצר בתהליך טבעי|לא מבושל|אין למכור בנפרד|לא לשימוש לאחר התאריך""")


class AmongOtherLines(unittest.TestCase):
    """The lines of a package, typed out with or without what separates them, change nothing about each other."""
    def check(self, said, want, english, hebrew):
        for lines, claims in ((AROUND, english), (AROUND_HE, hebrew)):
            for line in lines:
                for claim in claims:
                    for by in (" ", ". ", ", "):
                        for text in (line + by + claim, claim + by + line):
                            with self.subTest(text):
                                self.assertEqual(said(text), want)

    def test_passover(self):
        said = lambda t: (lambda x: "no" if x["not"] else "yes" if x["yes"] else "unclear")(seals.passover_words(t))
        self.check(said, "yes", ["Kosher for Passover", "This product is kosher for Passover"], ["כשר לפסח"])
        self.check(said, "no", ["Not for Passover use", "This product is not certified for Passover"], ["לא כשר לפסח"])

    def test_kosher(self):
        ou, said = read(letters="U", shape="circle"), lambda t: bool({seals.NOT_KOSHER, seals.NOT_VALID} & set(out(t, ou)))
        self.check(said, False, ["Certified kosher by the OU", "This product is certified kosher"], ["כשר בהשגחת הרבנות"])
        self.check(said, True, ["This product is not kosher", "OU symbol printed in error", "Not certified by the OU"], ["מוצר זה אינו כשר"])

    def test_mehadrin(self):
        said = lambda t: seals.covers(Mehadrin.AGENCY, t)
        self.check(said, True, ["Kosher Mehadrin"], ["כשר למהדרין"])
        self.check(said, False, ["Not Mehadrin"], ["אינו כשר למהדרין"])


class TwoLanguages(unittest.TestCase):
    """Hebrew, English, and Hebrew in English letters, mixed inside one phrase."""
    FOR = [k + " " + to % p for k in ("kosher", "Kasher", "כשר", "Certified kosher", "Kosher Pareve")
           for p in ("Passover", "Pesach", "Pesah", "Peisach", "Pesakh", "Pessach")
           for to in (("for %s",) if p == "Passover" else ("for %s", "l'%s", "L’%s", "le%s", "le-%s", "li%s"))]
    FOR += ["kosher לפסח", "Certified kosher לפסח", "Kosher Dairy לפסח", "Kosher for פסח", "כשר לפסח", "כשרה for Passover"]
    NOT = ["Not", "Isn't", "Not certified", "No longer", "This product is not", "לא", "אינו", "לא certified", "מוצר זה אינו", "Lo"]
    said = staticmethod(lambda t: (lambda x: "no" if x["not"] else "yes" if x["yes"] else "unclear")(seals.passover_words(t)))

    def test_passover(self):
        for claim in self.FOR:
            for text, want in [(claim, "yes")] + [(n + " " + claim, "no") for n in self.NOT]:
                with self.subTest(text):
                    self.assertEqual(self.said(text), want)

    def test_a_condition_or_an_exception_in_the_other_language(self):
        for want, texts in (
                ("no", """Not for פסח|Not לפסח|לא for Passover|Kosher, not l'Pesach|Kosher לא לפסח|Kosher all year except פסח|Kosher כל השנה חוץ מ-Pesach|Contains חמץ
Kosher year round, not Pesachdik"""),
                ("unclear", """Kosher l'Pesach only with sticker|Kosher l'Pesach רק אם מוטבע|כשר לפסח only when marked P|Kosher l'pesach certification pending|כשר לפסח certification pending
Is it kosher l'pesach?|Look for our Kosher L'Pesach line|Our other flavors are kosher l'pesach|Kosher for Passover only when bearing כשר לפסח|Look for כשר לפסח|בעבר kosher l'Pesach
כשר לפסח – certification pending|Kosher for Passover – ממתין לאישור|Maybe kosher l'Pesach|אולי כשר לפסח|Vanilla pudding mix. Also available: lemon flavor, כשר לפסח"""),
                ("yes", """Kosher for Passover / כשר לפסח|Kosher Lepesach לאוכלי קטניות|ללא גלוטן Kosher L'Pesach|No preservatives כשר לפסח|לא מבושל Kosher for Passover
כשר לפסח See our recipes online|Not to be sold separately כשר לפסח""")):
            for text in rows(texts):
                with self.subTest(text):
                    self.assertEqual(self.said(text), want)

    def test_kosher(self):
        ou = read(letters="U", shape="circle")
        for denied, texts in (
                (True, "Not כשר|לא kosher|אינו kosher|This product is not כשר|Not kosher / לא כשר|No hechsher|ללא hechsher|Without השגחה|OU symbol בטעות|Lo kasher|Eino kosher|Treif"),
                (False, """Not כשר לפסח|לא kosher for Passover|Not kosher lePesach|Not kosher Pesach|ללא גלוטן Kosher|כשר, not dairy|No hechsher needed|לא מבושל Kosher|No sugar added כשר""")):
            for text in rows(texts):
                with self.subTest(text):
                    self.assertEqual(bool({seals.NOT_KOSHER, seals.NOT_VALID} & set(out(text, ou))), denied)

    def test_mehadrin(self):
        for yes, texts in ((True, "Kosher l'mehadrin|כשר Mehadrin|Kosher למהדרין|No preservatives כשר למהדרין|ללא סוכר Mehadrin"),
                           (False, "Not למהדרין|לא Mehadrin|Not kosher למהדרין|אינו kosher mehadrin|לא kosher l'mehadrin|כשר, not mehadrin|Lo mehadrin|כשר למהדרין only with the Badatz sticker|Mehadrin רק עם מדבקה|Also try our mehadrin halva")):
            for text in rows(texts):
                with self.subTest(text):
                    self.assertEqual(seals.covers(Mehadrin.AGENCY, text), yes)


class RealPackages(unittest.TestCase):
    """Lines as they are printed on packages in the shops."""
    PASSOVER = {
        # an ingredient of the Passover version says nothing of this package
        "unclear": """מכיל סויה (למעט במוצר כשר לפסח)|מידע על אלרגנים: עלול להכיל סויה (למעט במוצר כשר לפסח) וסלרי.|מעכב חמצון: 316-E (בכשרות לפסח: 301-E).
מוצר כשר לפסח אינו מכיל ויטמין D|ויטמינים (למעט ויטמין D במוצר כשר לפסח), מפוסטר|חומר משמר (E202). במוצר כשר לפסח: לוקוסט בין גאם|(רכיב זה אינו כלול בכשרות לפסח)
מיץ לימון מרוכז (0.3%) (לא בפסח), מייצבים|hydrolyzed vegetable protein (soy)-(not during Passover)), spices|antioxidant: E-316 (during Passover: E-301)
May contain traces of soy - (not during Passover) and celery.|protéines de soja (pas pendant pessah), épices|hydrolyzed soy protein (for jewish Passover: yeast extract)
הערת אלרגנים אינה נוגדת את כשרות המוצר לפסח.|The allergen information does not contradict the kashrut for Passover.|May contain soy (except in the Kosher for Passover product)
Kosher Passover recipes at our site""",
        "yes": """כשל"פ חלבי|כשל״פ תשפ״ו|מאושר לפסח, מאושר מטעם הבד״צ|ייצור מיוחד לפסח בהשגחת הבד״צ|Cacher Halavi Pessah Kitniot|Cacher Parvé pour Passah|Kosher Parvé Pessah Kitniot|KOSCHER FÜR PESSACH
KOSHER PASSOVER PARVE KITNIOT|CACHER LE PESSAH PAS DE KITNIOT|PAREVE MEHADRIN FOR PASSOVER SPECIAL PRODUCTION|כשר פרווה לפסח מהדרין ייצור מיוחד|כשר לפסח. מכיל סויה (לא בפסח), סוכר
כשר לפסח באישור הרבנות. הערת אלרגנים אינה נוגדת את כשרות המוצר לפסח.|Kosher for Passover for "Mehli Kitniot"|כשר לפסח תמידי""",
        "no": """חמץ NOT FOR USE ON PASSOVER|השגחת הבד״צ לא כולל פסח|לא מאושר לפסח|לא כשל"פ|Non cacher pour Pessah|Not kosher Passover|אין מדובר במוצר כשר לפסח|Kosher Parve, not mehadrin for Passover
לימות השנה הרגילים בלבד ולא לפסח|כשר (לא לפסח)|Kosher (not for Passover)|Kosher parve (not for Passover)|לא כשר לפסח - חמץ|NOT FOR PASSOVER USE"""}

    def test_passover(self):
        for want, texts in self.PASSOVER.items():
            for text in rows(texts):
                with self.subTest(text):
                    self.assertEqual(TwoLanguages.said(text), want)

    def test_a_hechsher_that_leaves_passover_out(self):
        for text, what in (("בהשגחת הבד״צ ירושלם. השגחת הבד״צ לא כולל פסח. כשר לפסח לאוכלי קטניות, בד״צ בית יוסף", "split"),
                           ("כשר לפסח בהשגחת הרבנות. לימות השנה הרגילים בלבד ולא לפסח, הרב לנדא", "split"), ("Supervision does not include Passover. Kosher for Passover, OU-P", "split"),
                           ("השגחת הבד״צ לא כולל פסח", "one"), ("כשר פרווה. השגחת הבד\"ץ אינה כוללת פסח", "one"), ("Our certification does not cover Passover", "one"),
                           ("השגחת הבד״צ לא כולל פסח. לא כשר לפסח", ""), ("Not for Passover. כשר לפסח", ""), ("כשר לכל ימות השנה לא כולל פסח", ""),
                           ("כשר לימות השנה בלבד", ""), ("Not for Passover", ""), ("כשר לפסח", ""),
                           ("כשר לפסח קטניות. כשרות הבד״צ לא לפסח", "split"), ("כשרות הבד״ץ אגודת ישראל לא לפסח", "one"), ("כשרות המוצר לא לפסח. כשר לפסח", ""), ("מיץ לא לפסח. כשר לפסח", "")):
            with self.subTest(text):
                self.assertEqual(seals.leaves_out(text), what)

    def test_marked_pareve(self):
        for alarm, texts in (
                (False, """כשר פרווה. מיוצר על קו חלבי שהוכשר לפרווה|כשר פרווה. הוכשר לפרווה לאחר ייצור חלבי|כשר פרווה. מתחלבים (לציטין סויה)|כשר פרווה. שמנים, חומרים מתחלבים (E471)
כשר פרווה. מכיל שומשום, קשיו, פיסטוק חלבי, עלול להכיל גלוטן|כשר פרווה. מכיל שקדים ופיסטוק חלבי|פרווה. רכיבים: שוקולד מריר (עיסת קקאו, חמאת מוצקי הקקאו)|Parve. Redefine Meat
Kosher Parve. Ingredients: nougat cream (sugar, hazelnuts), cereals|Cacher Parve. Fabriqué dans un environnement qui contient du lait.|פרווה. תבלין להשריית בשרים
Produced on a production line which produces also products that contain milk solids. The line was supervised for Parve production.|Parve. For seasoning meat & vegetables"""),
                (True, "כשר פרווה. שוקולד פיסטוק חלבי|כשר פרווה. גלידת פיסטוק חלבי|כשר פרווה. חלבי|כשר פרווה. אבקת חלב נוכרי|Pareve. Dairy|פרווה. בשרי|Parve. Contains: milk")):
            for text in rows(texts):
                with self.subTest(text):
                    self.assertEqual(any("pareve" in x.lower() for x in out(text)), alarm)

    def test_not_kosher(self):
        for denied, texts in ((False, "אין להשאיר את הנרות דולקים ללא השגחה|אין להשאיר ילדים ללא השגחה|לא כשר למהדרין"), (True, "ללא השגחה|מוצר ללא השגחת כשרות|לא כשר")):
            for text in rows(texts):
                with self.subTest(text):
                    self.assertEqual(seals.NOT_KOSHER in out(text), denied)

    def test_mehadrin_is_also_a_brand_of_fruit(self):
        for text, yes in (("Mehadrin Medjool Dates, Product of Israel", False), ("Mehadrin avocados", False), ("Medjool dates. Kosher LeMehadrin", True),
                          ("KOSHER LEMAHADRIN", True), ("GLATT KACHER LAMEHADRINE", True), ("CACHER LE MEHADRINE", True), ("תמר מג׳הול כשר למהדרין", True)):
            with self.subTest(text):
                self.assertEqual(seals.covers(Mehadrin.AGENCY, text), yes)


class Mehadrin(unittest.TestCase):
    """The recommendation of some agencies holds for their mehadrin certification alone."""
    AGENCY = {"name": "Rabbanut Ariel", "basis": ["kosharot-mehadrin"]}
    SAID = rows("""Mehadrin|MEHADRIN|Kosher Mehadrin|Certified Mehadrin|כשר למהדרין|מהדרין|בהשגחת הרבנות, כשר למהדרין|Mehadrin supervision
        No preservatives. Mehadrin|Gluten free, not dairy, Mehadrin|Sugar free Mehadrin|ללא גלוטן כשר למהדרין|ללא סוכר למהדרין|לא חלבי, כשר למהדרין
        לא מכיל גלוטן כשר למהדרין|Without added sugar Mehadrin|No MSG Mehadrin|Not from concentrate Mehadrin
        כשר למהדרין מופק בתהליך כבישה קרה|כשר למהדרין פג תוקף 12/2026|חפשו אותנו בפייסבוק כשר למהדרין|Do not use if seal is broken Kosher Mehadrin
        Once opened refrigerate Kosher Mehadrin|Other ingredients: salt, sugar Kosher Mehadrin|Not to be sold separately Kosher Mehadrin|Mehadrin available in 3 sizes""")
    DENIED = rows("""Not Mehadrin|Not certified as Mehadrin|This product is not currently certified Mehadrin|Not under Mehadrin supervision
        This item is not under a Mehadrin certification|Mehadrin certification pending|Mehadrin certification has expired|No longer certified Mehadrin
        Not a Mehadrin product|Standard certification only. Mehadrin available separately.|Non-Mehadrin|Isn't Mehadrin|Not considered Mehadrin
        Without Mehadrin certification|Not kosher Mehadrin|Is this Mehadrin?|אינו מהדרין|לא למהדרין|ללא השגחת מהדרין|כשר, לא למהדרין|לא נחשב מהדרין|אינו כשר למהדרין
        לא מיועד למהדרין|אינו ברמת מהדרין|Does not have Mehadrin certification|Not glatt Mehadrin|Not Badatz Mehadrin|Does not meet Mehadrin standards""")

    def test_wording(self):
        for texts, want in ((self.SAID, True), (self.DENIED, False), (["", "Kosher", "כשר"], False)):
            for t in texts:
                with self.subTest(t):
                    self.assertEqual(seals.covers(self.AGENCY, "Crackers · " + t), want)
                    self.assertEqual(seals.covers(self.AGENCY, "Crackers", [t, t]), want)

    def test_both_readings(self):
        for a, b, want in (("Mehadrin", "Mehadrin", True), ("Mehadrin", "כשר למהדרין", True), ("Mehadrin", "", False), ("Mehadrin", "Not Mehadrin", False)):
            for reads in ([a, b], [b, a]):
                with self.subTest(reads):
                    self.assertEqual(seals.covers(self.AGENCY, "Crackers", reads), want)
        self.assertTrue(seals.covers(self.AGENCY, "Crackers · Mehadrin", ["Mehadrin", ""]))       # the label has it as well
        self.assertFalse(seals.covers(self.AGENCY, "Crackers · Mehadrin", ["Not Mehadrin", ""]))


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
