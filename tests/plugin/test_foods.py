"""Every food, vegetable and E-number, asked by its own name, and foods that must not pass as "needs no symbol".

    python3 tests/plugin/test_foods.py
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
from kosherlib import foods  # noqa: E402
from kosherlib.catalog import Catalog  # noqa: E402

CAT = Catalog()
PLAIN, PRODUCE = CAT.load("plain-foods")["items"], CAT.load("produce")["items"]
CODES, PAS = CAT.load("e-numbers")["items"], CAT.load("pas-yisroel")


class ByItsOwnName(unittest.TestCase):
    def test_plain_foods(self):
        for i in PLAIN:
            asked = re.sub(r"\([^)]*\)", "", i["name"])
            self.assertIn(i["name"], [h["name"] for h in kosher.plain(CAT, argparse.Namespace(words=asked))["items"]], asked)

    def test_produce(self):
        for i in PRODUCE:
            for name in [i["name"], *i["aka"]]:
                with self.subTest(name):
                    self.assertIn(i["id"], [h["id"] for h in foods.produce(PRODUCE, name)][:2 if name == i["name"] else 4])

    def test_e_numbers(self):
        for i in CODES:
            for name in (i["code"], i["code"][1:], "INS " + i["code"][1:], i["code"].lower(), i["name"].split(" / ")[0]):
                with self.subTest(name):
                    self.assertIn(i["code"], [h["code"] for h in foods.e_numbers(CODES, name)])

    def test_pas_yisroel(self):
        for c in PAS:
            for maker in [c["company"], *(c.get("aliases") or [])]:
                self.assertIn(c["company"], foods.pas_yisroel(PAS, "bread", maker), maker)
        self.assertEqual(foods.pas_yisroel(PAS, "bread", "Zanzibar Bakery"), "")


class NotOnTheList(unittest.TestCase):
    def test_foods_that_need_a_symbol(self):
        """Nothing comes back, or only the plain food with the warning that this kind needs a symbol."""
        warned = {"flavored coffee": "flavored coffee needs", "flavored water": "flavored or enhanced water needs",
                  "egg noodles": "Egg/flavored/filled/fresh/cooked pasta needs"}
        for q in ("cheese", "chicken", "beef", "wine", "grape juice", "gelatin", "marshmallows", "potato chips", "chocolate", "bread",
                  "ice cream", "yogurt", "vanilla almond milk", "flavored coffee", "hazelnut coffee", "soup", "margarine",
                  "salad dressing", "ketchup", "granola", "cookies", "crackers", "canned tuna", "sausage", "vinegar",
                  "balsamic vinegar", "gummy bears", "flavored water", "strawberry milk", "protein powder", "bouillon",
                  "raisin bran", "egg noodles"):
            hits = kosher.plain(CAT, argparse.Namespace(words=q))["items"]
            self.assertTrue(all(warned.get(q, "?") in h["conditions"] for h in hits), (q, hits))


def rows(text):
    """One name on a line, with its kind after a bar."""
    return [[*map(str.strip, r.split("|")), ""][:2] for r in text.strip().splitlines()]


IS_PLAIN = rows("""
    Goya Black Beans | dry black beans
    Goya Pinto Beans | dried pinto beans
    Tilda | basmati rice
    Mahatma | white jasmine rice
    Morton iodized salt | iodized salt
    Table salt
    Domino pure cane sugar | cane sugar
    Light brown sugar
    Barilla spaghetti | pasta
    Whole wheat penne
    Quaker old fashioned oats | old fashioned oats
    Steel-cut oats
    Unflavored oatmeal
    Long grain white rice
    Bob's Red Mill almond flour | almond flour
    King Arthur all-purpose flour | all-purpose flour
    King Arthur bread flour | bread flour
    Poland Spring water | spring water
    Unflavored seltzer
    Raw almonds | raw almonds
    Raw walnuts
    Dried beans
    Dried lentils
    Green split peas
    Lipton black tea | black tea
    Orange pekoe tea
    Folgers ground coffee | ground coffee
    Dark roasted ground coffee
    Whole bean coffee
    Pure honey
    Orange blossom honey
    Unsweetened cocoa powder
    Unsweetened applesauce
    Applesauce, no added sugar
    Arm & Hammer baking soda | baking soda
    Baking powder
    Cornstarch
    Corn syrup
    Rock candy
    Granulated garlic
    Black pepper
    Cinnamon sticks
    Extra virgin olive oil
    Fresh salmon | fresh salmon
    Raw salmon fillet
    Eggs in the shell | eggs in shell
    Quinoa
    Coconut sugar
    Roasted buckwheat
    Strawberries | fresh fruit
    Fresh vegetables
    Fresh garlic
    Butternut squash | fresh vegetable
    Broccoli | fresh produce
    Ice Mountain Spring Water | spring water
    Red Rose Black Tea | black tea
    Mahatma Jasmine White Rice | white rice
    Kokuho Rose Sushi Rice | sushi rice
    Eggland's Best Large Eggs | eggs in shell
    Bob's Red Mill Flaxseed Meal | flax meal
    Silver Spoon Icing Sugar | sugar
    Barilla Spaghetti | spaghetti
""")
NOT_PLAIN = rows("""
    Goya Black Beans | black beans
    Goya Black Beans | canned black beans
    Near East | rice pilaf
    Zatarain's Dirty Rice | white rice
    Goya Spanish Rice | brown rice
    Raw pork chops
    Frozen shrimp
    Cheddar cheese
    Honey ham
    Honey mustard
    Sugar cookies
    Salt and vinegar chips
    Bacon salt
    Coffee cake
    Rice pudding
    Macaroni and cheese
    Coconut water
    Vitamin water
    Tonic water
    Lemon sparkling water
    Brown sugar bacon
    Gelatin
    Unflavored gelatin
    Chocolate
    Wine
    Grape juice
    Garlic salt
    Seasoned salt
    Almonds with sea salt
    Low salt crackers
    Sugar free gum
    Vanilla sugar
    Honey roasted peanuts
    Salt water taffy
    Water crackers
    Tuna in water
    Watermelon candy
    Enriched flour
    Flour tortillas
    Self-rising flour
    Corn flour chips
    Egg pasta
    Pasta shells with egg
    Spinach fettuccine
    Gluten-free penne
    Fresh linguine
    Cooked spaghetti
    Instant macaroni
    Spaghetti sauce
    Spaghetti in tomato sauce
    Hazelnut ground coffee
    Raspberry black tea
    Green tea ice cream
    Hot cocoa mix
    Cinnamon applesauce
    Oatmeal cookies
    Maple oatmeal
    Oats and honey granola bar
    Raisin bran cereal
    Brown rice syrup
    Fried brown rice
    Lentil soup
    Canned lentils
    Raw almonds, chocolate covered
    Smoked raw salmon
    Hard boiled eggs in shell
    Olive oil
    Vegetable oil
    Raw milk
    Raw chicken
    Fresh fruit salad
    Fresh fruit juice
    Fresh vegetables, frozen
    Honey shampoo
    Baking soda toothpaste
    Epsom salt
    Coffee filters
    Quinoa | salad
    Pork chops | fresh produce
    Honey bunches of oats
    Brown sugar oatmeal
    Sugar wafers
    Honey lozenges
    Rose water
    Strawberries | frozen fruit
    Honey Halva | halva
    Honey Halva | honey
    Lox Fresh Salmon | lox
    Lox Fresh Salmon | raw salmon
    Fresh Fruit Sorbet | sorbet
    Bourbon Barbecue Glaze | barbecue glaze
    Mike's Hot Honey | hot honey
    Mike's Hot Honey | honey
    Sriracha Salt | sriracha salt
    Honey sticks | honey sticks
    Salt lick | salt lick
    Barley water | barley water
    Honey whole wheat | honey whole wheat bread
    Sugar Daddy
    Honey Maid
    Penne Alla Vodka
    Penne Alla Vodka | penne
    Haagen-Dazs Green Tea
    Nesquik Cocoa Powder
    Lentils Dal Makhani
    LaCroix Pamplemousse Sparkling Water
    Doritos Cool Ranch | corn flour
    Morton iodized salt
    Honey Nut Clusters | nut clusters
    Unknown thing
    Vodka
""")
NOT_FOOD = {
    "non-food": "aluminum foil; Reynolds wax paper; coffee filters; parchment paper; plastic wrap; oven bags; paper plates; foil pans; dish soap; "
                "hair conditioner; shampoo; laundry detergent; paper towels; dental floss; hand sanitizer; candles; cat litter",
    "mouth": "toothpaste; mouthwash; flavored tooth paste; vitamins; multivitamin; cough syrup; medicine; "
             "chewing gum; dog food; pet food; lip balm",
    "": "salt; bread; wine; sugar cookies; pork chops; vodka; bourbon; baking soda; vitamin D milk; vitamin water; gelatin; potato chips; "
        "American Beauty spaghetti; cheese; ground coffee; wheat flour; "}


class Plain(unittest.TestCase):
    def test_is_plain(self):
        for want, names in ((True, IS_PLAIN), (False, NOT_PLAIN)):
            for product, kind in names:
                with self.subTest(product, kind=kind):
                    self.assertIs(foods.is_plain(PLAIN, product, kind, PRODUCE), want)

    def test_every_listed_food(self):
        for i in PLAIN:
            if i["classifier"]:
                name = re.sub(r"\([^)]*\)", "", i["name"]).split(" — ")[0]
                hit = re.search(i["pattern"], name.lower())
                if hit:
                    with self.subTest(name):
                        self.assertTrue(foods.is_plain(PLAIN, hit[0], ""))

    def test_every_fresh_fruit_and_vegetable(self):
        for i in PRODUCE:
            if not re.search(r"frozen|dried|canned|juice|cut|peeled|chopped|bag", i["name"].lower()):
                with self.subTest(i["name"]):
                    self.assertTrue(foods.is_plain(PLAIN, i["name"], "fresh produce", PRODUCE))

    def test_kind_decides_not_food(self):
        for product, kind, want in (
                ("Butterball Turkey in Oven Bag", "turkey", ""), ("Banquet Chicken in Foil Pan", "frozen chicken", ""),
                ("Cedar Plank Salmon", "salmon", ""), ("Vital Proteins Beauty Collagen", "collagen powder", ""),
                ("Birthday Candles Cake", "cake", ""), ("Cedar Plank Salmon", "", ""), ("Butterball Turkey in Oven Bag", "", ""),
                ("Dove Shea Butter Body Wash", "body wash", "non-food"), ("Fairy", "washing up liquid", "non-food"),
                ("Persil", "washing powder", "non-food"), ("Kleenex", "tissues", "non-food"), ("Nivea", "skin cream", "non-food"),
                ("Neutrogena", "hand cream", "non-food"), ("Kingsford", "charcoal", "non-food"), ("Advil", "ibuprofen tablets", "mouth"),
                ("Tums", "antacid", "mouth"), ("Pedigree Chicken", "dog treats", "mouth"), ("Temptations", "cat treats", "mouth"),
                ("Fish oil", "capsules", "mouth"), ("Nature Made", "vitamin gummies", "mouth")):
            with self.subTest(product, kind=kind):
                self.assertEqual(foods.not_food(PLAIN, product, kind), want)

    def test_not_food(self):
        for want, names in NOT_FOOD.items():
            for name in names.split("; "):
                with self.subTest(name):
                    self.assertEqual(foods.not_food(PLAIN, name), want)


class Dyes(unittest.TestCase):
    def test_numbers_match_whole(self):
        for q in ("red 40", "FD&C red 40", "red 3", "red 40 lake", "yellow 5", "blue 1", "FD&C red 4", "D&C red 4"):
            self.assertEqual(foods.e_numbers(CODES, q), [], q)
        for q, code in (("polysorbate 80", "E433"), ("natural red 4", "E120"), ("CI 75470", "E120"), ("carmine", "E120"),
                        ("E120", "E120"), ("E471 2%", "E471")):
            self.assertEqual([i["code"] for i in foods.e_numbers(CODES, q)], [code], q)
        self.assertIn("E120", [i["code"] for i in foods.e_numbers(CODES, "red")])
        self.assertEqual({i["code"] for i in foods.e_numbers(CODES, "E471, E120, FD&C red 40")}, {"E471", "E120"})


if __name__ == "__main__":
    unittest.main()
