/* Usually-no-hechsher-needed data (v140, Sholom Dec 20 2026).
   ONE source of truth: the browsable list, product search and the
   barcode classifier all read this file, so display and logic cannot
   drift apart. Source-tagged per item; conditions are part of the
   answer, never fine print. Year-round only, not Pesach; food from
   Israel needs certification; additive-free/plain unless an item
   states a source exception. */
(function (root) {
  'use strict';
  var SOURCES = {
    'cRc': { label: 'cRc “No Hashgachah Needed”', date: 'Nov 15/19, 2024', url: 'https://consumer.crckosher.org/publications/no-hashgachah-needed/', scope: 'US/Canada, additive-free, not Israel, not Pesach' },
    'STAR-K': { label: 'STAR-K “Approved Without A Hechsher”', date: 'updated Oct 2026', url: 'https://www.star-k.org/articles/kosher-lists/3502/no-hechsher-required/', scope: 'No additives, not a product of Israel, year-round except Pesach' },
    /* No url for these two (v178 ws5): neither is a single source
       page, and linking the tag to cRc's no-hashgachah page made
       synthesized guidance look like a cRc listing. The tag renders
       as plain text; cRc/STAR-K tags above link their own lists. */
    'General guidance': { label: 'General guidance', date: 'checked Dec 20, 2026', scope: 'Outside Israel; check produce for insects' },
    'App guidance': { label: 'App guidance (cRc/STAR-K alcohol & plain-food rules)', date: 'checked Dec 20, 2026', scope: 'Plain/unflavored only; exact list verdict overrides' }
  };
  var ITEMS = [
  {
    "category": "Fresh produce",
    "name": "Fresh fruits and vegetables (outside Israel)",
    "sources": [
      "General guidance"
    ],
    "pattern": "fresh (fruits?|vegetables?|produce)",
    "conditions": "Check for insects; produce from Israel needs certification for terumos u’maasros, orlah and shmitta. cRc directs item-specific produce questions to ASKcRc.",
    "keywords": "fruit vegetable produce apple banana carrot",
    "classifier": true
  },
  {
    "category": "Fresh produce",
    "name": "Raw pumpkin",
    "sources": [
      "cRc"
    ],
    "pattern": "raw pumpkin",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Fresh produce",
    "name": "Pomegranate seeds / arils",
    "sources": [
      "cRc"
    ],
    "pattern": "pomegranate seeds",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Drinks",
    "name": "Unflavored water — bottled, spring, purified or sparkling",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "(seltzer|sparkling water|spring water|purified water|bottled water|drinking water|water)",
    "conditions": "Plain/unflavored only; flavored or enhanced water needs checking. STAR-K includes fluoridated water.",
    "keywords": "bottled water seltzer sparkling spring purified",
    "classifier": true
  },
  {
    "category": "Drinks",
    "name": "Unflavored seltzer",
    "sources": [
      "cRc"
    ],
    "pattern": "seltzer",
    "conditions": "Flavored seltzer is not covered by this entry.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Drinks",
    "name": "Unflavored coffee — instant, ground or whole bean",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "(instant|ground|whole bean) coffee|coffee beans",
    "conditions": "Regular or decaf instant per STAR-K; flavored coffee needs certification.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Drinks",
    "name": "Unflavored tea — black, green or orange pekoe",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "(black|green|orange pekoe|plain|unflavored) tea",
    "conditions": "Flavored/herbal blends need checking.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Drinks",
    "name": "Plain unflavored vodka",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "vodka",
    "conditions": "Only if not grape/wine-based, dairy-derived or flavored; exact list verdict overrides. See Alcohol list check.",
    "keywords": "alcohol spirits",
    "classifier": false
  },
  {
    "category": "Drinks",
    "name": "Plain bourbon, rye, American, Irish or Scotch whisky",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "(bourbon|rye whiskey|american whiskey|irish whiskey|scotch)",
    "conditions": "Flavored, wine-cask-finished and Canadian whisky need checking; exact list verdict overrides. See Alcohol list check.",
    "keywords": "alcohol whiskey whisky",
    "classifier": false
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Raw unflavored pasta",
    "sources": [
      "cRc"
    ],
    "pattern": "\\b(pasta|rotini|penne|spaghetti|macaroni|fusilli|rigatoni|ziti|fettuccine|linguine|vermicelli|capellini|bucatini|farfalle|orzo|cavatappi|ditalini|gemelli|radiatore|campanelle|mafaldine|pappardelle|tagliatelle|orecchiette|conchiglie|anelli|stelline)\\b",
    "conditions": "Only flour and water (cRc ASKcRc). Egg/flavored/filled/fresh/cooked pasta needs certification; enriched pasta (added vitamins/minerals) is not covered by the flour-and-water rule — check the symbol or ask a rabbi.",
    "keywords": "rotini penne spaghetti macaroni fusilli rigatoni ziti fettuccine linguine noodles dry pasta",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Almond flour / meal",
    "sources": [
      "cRc"
    ],
    "pattern": "almond (flour|meal)",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Bean flour",
    "sources": [
      "cRc"
    ],
    "pattern": "bean flour",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Cassava flour",
    "sources": [
      "cRc"
    ],
    "pattern": "cassava flour",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Chickpea flour",
    "sources": [
      "cRc"
    ],
    "pattern": "chickpea flour",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Coconut flour",
    "sources": [
      "cRc"
    ],
    "pattern": "coconut flour",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Corn flour",
    "sources": [
      "cRc"
    ],
    "pattern": "corn flour",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Millet flour",
    "sources": [
      "cRc"
    ],
    "pattern": "millet flour",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Oat flour",
    "sources": [
      "cRc"
    ],
    "pattern": "oat flour",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Rice flour (white or brown)",
    "sources": [
      "cRc"
    ],
    "pattern": "rice flour",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Rye flour",
    "sources": [
      "cRc"
    ],
    "pattern": "rye flour",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Spelt flour",
    "sources": [
      "cRc"
    ],
    "pattern": "spelt flour",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Wheat flour",
    "sources": [
      "cRc"
    ],
    "pattern": "wheat flour",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Flour (plain, additive-free)",
    "sources": [
      "cRc"
    ],
    "pattern": "\\bflour\\b",
    "conditions": "Enriched/fortified flour is not confirmed plain.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Cornmeal",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "corn ?meal",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Corn bran",
    "sources": [
      "cRc"
    ],
    "pattern": "corn bran",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Cornstarch",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "corn ?starch",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Corn powder",
    "sources": [
      "STAR-K"
    ],
    "pattern": "corn powder",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Tapioca starch / flour",
    "sources": [
      "cRc"
    ],
    "pattern": "tapioca (starch|flour)",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Wheat bran",
    "sources": [
      "cRc"
    ],
    "pattern": "wheat bran",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Oat bran",
    "sources": [
      "cRc"
    ],
    "pattern": "oat bran",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Unprocessed bran",
    "sources": [
      "STAR-K"
    ],
    "pattern": "unprocessed bran|\\bbran\\b",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Raw barley",
    "sources": [
      "STAR-K"
    ],
    "pattern": "raw barley",
    "conditions": "Check for insects.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Roasted buckwheat",
    "sources": [
      "cRc"
    ],
    "pattern": "roasted buckwheat",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Raw buckwheat",
    "sources": [
      "STAR-K"
    ],
    "pattern": "raw buckwheat",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Farro (including 10-minute)",
    "sources": [
      "cRc"
    ],
    "pattern": "\\bfarro\\b",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Plain raw farina",
    "sources": [
      "STAR-K"
    ],
    "pattern": "\\bfarina\\b",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Raw grains",
    "sources": [
      "STAR-K"
    ],
    "pattern": "raw grains?",
    "conditions": "May require insect checking.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Raw quinoa",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "\\bquinoa\\b",
    "conditions": "STAR-K: check for insects.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Raw brown or white rice",
    "sources": [
      "STAR-K"
    ],
    "pattern": "(raw|brown|white|sushi) rice",
    "conditions": "Brown rice: check for insects.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Raw sushi rice",
    "sources": [
      "cRc"
    ],
    "pattern": "sushi rice",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Steel-cut or rolled oats; pure raw oats",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "(steel cut|rolled|raw) oats|\\boats\\b",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Grains, flour & pasta",
    "name": "Unflavored oatmeal",
    "sources": [
      "cRc"
    ],
    "pattern": "unflavored oatmeal|\\boatmeal\\b",
    "conditions": "Flavored/instant packets with additives need checking.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Beans, nuts, eggs & fish",
    "name": "Raw/dried beans (not canned)",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "(dried|raw) beans",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Beans, nuts, eggs & fish",
    "name": "Dried lentils",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "dried lentils|\\blentils\\b",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Beans, nuts, eggs & fish",
    "name": "Raw split peas (green/yellow)",
    "sources": [
      "STAR-K"
    ],
    "pattern": "split peas",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Beans, nuts, eggs & fish",
    "name": "Flax meal",
    "sources": [
      "cRc"
    ],
    "pattern": "flax ?meal",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Beans, nuts, eggs & fish",
    "name": "Flax seed",
    "sources": [
      "cRc"
    ],
    "pattern": "flax ?seed",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Beans, nuts, eggs & fish",
    "name": "Raw nuts — no flavors or other ingredients",
    "sources": [
      "cRc"
    ],
    "pattern": "raw (almonds|walnuts|pecans|cashews|nuts)",
    "conditions": "Roasted/salted/flavored nuts need certification.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Beans, nuts, eggs & fish",
    "name": "Eggs in shell (whole, raw)",
    "sources": [
      "cRc"
    ],
    "pattern": "eggs?\\b.*\\bshell\\b",
    "conditions": "Liquid/powdered egg needs certification.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Beans, nuts, eggs & fish",
    "name": "Fresh/raw salmon",
    "sources": [
      "cRc"
    ],
    "pattern": "(fresh|raw) salmon",
    "conditions": "Other fish and processed salmon need checking.",
    "keywords": "fish",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Unflavored applesauce",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "applesauce",
    "conditions": "STAR-K allows plain even with HFCS/vitamins; flavored needs checking.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Baking soda",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "baking soda",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Baking powder",
    "sources": [
      "STAR-K"
    ],
    "pattern": "baking powder",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Carob powder",
    "sources": [
      "STAR-K"
    ],
    "pattern": "carob powder",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Cinnamon sticks",
    "sources": [
      "cRc"
    ],
    "pattern": "cinnamon sticks?",
    "conditions": "Ground spice status is item-specific — cRc directs to ASKcRc.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Plain cocoa powder (not cocoa mix)",
    "sources": [
      "STAR-K"
    ],
    "pattern": "cocoa powder",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Corn syrup",
    "sources": [
      "cRc"
    ],
    "pattern": "corn syrup",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Granulated garlic",
    "sources": [
      "cRc"
    ],
    "pattern": "granulated garlic",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Granulated onion",
    "sources": [
      "cRc"
    ],
    "pattern": "granulated onion",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Pure unflavored honey",
    "sources": [
      "STAR-K"
    ],
    "pattern": "(pure|raw) honey|\\bhoney\\b",
    "conditions": "Flavored honey needs checking.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Unflavored cane molasses",
    "sources": [
      "STAR-K"
    ],
    "pattern": "molasses",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Extra-virgin olive oil",
    "sources": [
      "App guidance"
    ],
    "pattern": "extra virgin olive oil",
    "conditions": "Plain extra-virgin only; flavored/infused oil needs certification.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Black or white pepper",
    "sources": [
      "cRc"
    ],
    "pattern": "black pepper|white pepper",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Rock candy, unflavored",
    "sources": [
      "cRc"
    ],
    "pattern": "rock candy",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Salt (including iodized)",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "(table|sea|kosher|iodized) salt|\\bsalt\\b",
    "conditions": "Seasoned salt needs certification.",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Sugar — white, cane, beet, brown, confectioners, turbinado",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "(brown|white|confectioners|turbinado|granulated|cane|beet) sugar|\\bsugar\\b",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Coconut sugar",
    "sources": [
      "cRc"
    ],
    "pattern": "coconut sugar",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Pantry staples",
    "name": "Palm sugar",
    "sources": [
      "cRc"
    ],
    "pattern": "palm sugar",
    "conditions": "",
    "keywords": "",
    "classifier": true
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Aluminum foil",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "aluminum foil",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Bags — paper or plastic, including cooking bags",
    "sources": [
      "cRc"
    ],
    "pattern": "cooking bags?|paper bags?|plastic bags?",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Coffee filters",
    "sources": [
      "cRc"
    ],
    "pattern": "coffee filters?",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Cooking twine",
    "sources": [
      "cRc"
    ],
    "pattern": "cooking twine",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Cupcake holders — paper or foil",
    "sources": [
      "cRc"
    ],
    "pattern": "cupcake holders?",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Cedar planks",
    "sources": [
      "cRc"
    ],
    "pattern": "cedar planks?",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Dental floss",
    "sources": [
      "STAR-K"
    ],
    "pattern": "dental floss",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Dishwashing gloves",
    "sources": [
      "STAR-K"
    ],
    "pattern": "dishwashing gloves",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Dishwashing soap",
    "sources": [
      "cRc"
    ],
    "pattern": "dishwashing soap",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Foil pans (disposable)",
    "sources": [
      "cRc"
    ],
    "pattern": "foil pans?",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Oven bags",
    "sources": [
      "cRc"
    ],
    "pattern": "oven bags?",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Oven cleaner",
    "sources": [
      "STAR-K"
    ],
    "pattern": "oven cleaner",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Paper goods — plates, cups, napkins",
    "sources": [
      "STAR-K"
    ],
    "pattern": "paper (plates|cups|napkins|goods)",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Parchment paper, silicone",
    "sources": [
      "cRc"
    ],
    "pattern": "parchment paper",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Plastic wrap",
    "sources": [
      "cRc"
    ],
    "pattern": "plastic wrap",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Silver polish",
    "sources": [
      "cRc",
      "STAR-K"
    ],
    "pattern": "silver polish",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Soap pads",
    "sources": [
      "cRc"
    ],
    "pattern": "soap pads?",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Wax paper",
    "sources": [
      "cRc"
    ],
    "pattern": "wax paper",
    "conditions": "",
    "keywords": "",
    "classifier": false
  },
  {
    "category": "Kitchen & household (non-food)",
    "name": "Wood chips for barbecue",
    "sources": [
      "cRc"
    ],
    "pattern": "wood chips",
    "conditions": "",
    "keywords": "",
    "classifier": false
  }
];
  function norm(s) { return String(s || '').toLowerCase().replace(/[-_]/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  /* Token match, not substring: "oil" must not match "foil", "tea"
     must not match inside another word. Plural-tolerant both ways
     (egg/eggs, vegetable/vegetables). */
  function tokHit(word, text) {
    var stem = function (w) { return w.replace(/ies$/, 'y').replace(/s$/, ''); };
    return text.split(' ').some(function (t) {
      return t === word || stem(t) === stem(word)
        || (word.length >= 4 && t.indexOf(word) === 0);
    });
  }
  function search(q) {
    var words = norm(q).split(' ').filter(function (w) { return w.length > 1 && ['is','it','kosher','need','needs','hechsher','certification','the','a','an','for','of','does','do','can','i','require','required'].indexOf(w) < 0; });
    if (!words.length) return [];
    var phrase = words.join(' ');
    /* Qualifiers state the condition, not the product identity:
       "plain pasta" / "raw rice" must find the pasta/rice entry
       even though its name says "raw unflavored". They still count
       for phrase scoring below. */
    var QUAL = ['plain', 'raw', 'unflavored', 'unflavoured', 'fresh',
      'pure', 'dry', 'dried'];
    var identity = words.filter(function (w) {
      return QUAL.indexOf(w) < 0; });
    if (identity.length) words = identity;
    var scored = ITEMS.map(function (item) {
      /* "(not canned)" in a name is an exclusion, not identity:
         searching "canned" must not return the not-canned entry. */
      var name = norm(String(item.name).replace(/\(not [^)]*\)/gi, ' ')),
          kw = norm(item.keywords || ''),
          cat = norm(item.category), cond = norm(item.conditions || '');
      var primary = 0, matched = 0, score = 0;
      words.forEach(function (w) {
        if (tokHit(w, name)) { primary++; matched++; score += 3; }
        else if (tokHit(w, kw)) { primary++; matched++; score += 2; }
        else if (tokHit(w, cat)) { matched++; score += 1; }
        else if (tokHit(w, cond)) { matched++; score += 1; }
      });
      /* Exact phrase in the name outranks scattered word hits:
         "plain pasta" is the pasta entry, not every "plain" item. */
      if (name.indexOf(phrase) >= 0) score += 10;
      else if (phrase.split(' ').every(function (w) {
          return tokHit(w, name); })) score += 5;
      return { item: item, score: score, primary: primary, matched: matched };
    }).filter(function (x) { return x.matched > 0; });
    /* A word that matches nothing on the list ("juice", "milk")
       means the product type is not listed — returning a one-word
       partial ("orange juice" -> orange-pekoe tea) would imply a
       listing that does not exist. Honest empty instead. */
    var wordKnown = words.map(function (w) {
      return ITEMS.some(function (item) {
        return tokHit(w, norm(String(item.name).replace(/\(not [^)]*\)/gi, ' ')))
          || tokHit(w, norm(item.keywords || ''))
          || tokHit(w, norm(item.category))
          || tokHit(w, norm(item.conditions || '')); });
    });
    if (wordKnown.indexOf(false) >= 0) return [];
    /* Multi-word: when some entry matches every word, entries
       matching only one word are noise ("orange juice" must not
       return orange-pekoe tea; "almond flour" is not every flour).
       No full match -> keep partials so browsing still helps. */
    if (words.length > 1 && scored.some(function (x) {
          return x.matched === words.length; }))
      scored = scored.filter(function (x) {
        return x.matched === words.length; });
    /* Category-only matches (e.g. every item in 'Beans, nuts, eggs & fish'
       for 'eggs') must not bury the actual named item. */
    if (scored.some(function (x) { return x.primary > 0; }))
      scored = scored.filter(function (x) { return x.primary > 0; });
    return scored.sort(function (a, b) {
        return b.matched - a.matched || b.score - a.score
          || a.item.name.localeCompare(b.item.name); })
      .map(function (x) { return x.item; });
  }
  function matchPlain(text) {
    var t = String(text || '').toLowerCase();
    var best = null, bestLen = -1;
    for (var i = 0; i < ITEMS.length; i++) {
      var item = ITEMS[i];
      if (!item.classifier || !item.pattern) continue;
      try {
        var m = t.match(new RegExp(item.pattern));
        if (m && m[0].length > bestLen) { best = item; bestLen = m[0].length; }
      } catch (e) {}
    }
    return best;
  }
  root.KosherNoHechsher = { sources: SOURCES, items: ITEMS, search: search, matchPlain: matchPlain };
})(typeof window !== 'undefined' ? window : globalThis);
