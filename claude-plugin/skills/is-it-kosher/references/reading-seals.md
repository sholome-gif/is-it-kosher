# Reading a seal

Copy what is printed. Do not name an agency, complete a word from memory or guess a letter. “Badatz” (בד״ץ, B.D.Z., beis din tzedek) is a rabbinical court and “mehadrin” is a level of kashrus. Many hechsherim print these words, so they are nobody's name. Look for what stands with them, such as a rabbi, a community or a city, often in smaller letters, and copy that too. What you cannot read stays empty; if there is writing you cannot read, set `quality` to `fair` or `poor`. When a name is cut off, covered or readable only in part, copy that part and put `…` where the rest is missing, in a seal and in `in_words`: `בהשגחת הרבנות …`.

## The form

```json
{
  "photo": {"quality": "good"},
  "view": "package",
  "product": "Honey wheat pretzels",
  "product_type": "snack",
  "needs_symbol": "yes",
  "label": "Contains wheat. Made in USA",
  "in_words": [],
  "label_says": [],
  "passover": false,
  "searched": true,
  "seals": [
    {
      "first":  {"letters": "U", "shape": "circle", "star_points": 0, "marks": [], "name": "", "hebrew": "", "beside": "D", "status_words": "", "registered": false},
      "second": {"letters": "U", "shape": "circle", "star_points": 0, "marks": [], "name": "", "hebrew": "", "beside": "D", "status_words": "", "registered": false}
    }
  ]
}
```

**About the photo**

- `quality`: `good`; `fair` when small parts of the seal are hard to read; `poor` when it is blurred, dark or under glare.
- `product`: what the package calls it. `product_type`: the food itself in a few plain words, without the brand: `iodized salt`, `cheddar cheese`, `vodka`. For whisky, the kind that the label names: `rye whiskey`, `Irish whiskey`, `Scotch whisky`.
- `view`: `package`, or `close-up` when the photo shows little more than one symbol.
- `searched`: `true` once you have looked at every enlarged piece.
- `label`: other wording that matters, as printed, in English and Hebrew: dairy, meat, pareve, Passover (with the year, if there is one, and every word about kitniyot: "כשר לפסח לאוכלי קטניות"), mevushal, cholov Yisroel, pas Yisroel, where it was made. Always the whole "Contains" line, and any milk ingredient in the ingredient list (write `Ingredients: … whey …`). For a drink, also what it is made from, flavors, and the casks it was aged in. Also a line about what must still be done with the food, such as checking or sifting it. Copy a "not" together with what it belongs to, and keep separate statements apart with a period. Where words are cut off or cannot be read, put `…` in their place: the missing word can be a "not". Leave out the marketing, except a badge that lists "kosher" among its claims, and a brand that is only a name: "Mehadrin" is also a brand of Israeli fruit.
- `in_words`: every line that says in words who supervises the product, as plain text, with no emblem or frame of its own: `["Under the supervision of Rabbi A. Cohen, Leeds"]`, `["כשר פרווה, בהשגחת הרבנות שדרות"]`. One entry for each line, as printed. Also when there is an emblem beside it that names someone else.
- `label_says`: what the wording on the package denies, limits or leaves open, in whatever words or language it does so, also in a phrase that mixes Hebrew and English. Judge by the meaning, for the product in the photo, and list every one that is true. Otherwise leave it empty.
  - `not-kosher`: it says that this product is not kosher.
  - `not-certified`: it says that the symbol or its certification does not hold: denied, withdrawn, expired, not yet given, or printed by mistake.
  - `not-for-passover`: it says that this product is not for Passover, or not certified for it. Not when it is only one hechsher that leaves Passover out ("השגחת הבד״צ לא כולל פסח"): copy that to `label`, and the program does the rest. That is not `passover-unclear` either.
  - `passover-unclear`: it speaks of Passover without saying plainly that this product is kosher for it: a condition such as "only when marked P", a question, a certification that is pending or ended, another product or flavor, or an ingredient of the Passover version only: "may contain soy (except in the kosher for Passover product)". Not when the package also says plainly that this product is kosher for Passover.
  - `kitniyot`: it says in words, in any language, that this product has kitniyot in it, or that on Passover it is for those who eat kitniyot. Not because of an ingredient such as rice or corn, and not for "no kitniyot".
  - `not-mehadrin`: it says that this product is not mehadrin, or gives mehadrin only for another product, on a condition, or as pending or ended.

  A "no" about something else, such as "No preservatives. Kosher for Passover", is none of these. Silence is none of these either.
- `needs_symbol`: `not-food` for things nobody eats or swallows; medicine and vitamins are not among them. `usually-not` only for a plain, unflavored food of one ingredient, or raw pasta of flour and water, and only if the command `plain FOOD` lists it. Otherwise `yes`; `unknown` when unsure. Wine and grape products are always `yes`. The program checks this against its own list and the name of the food.
- `passover`: `true` when the person asks about Passover.

**About each seal**

- A seal may be as small as it likes, so long as you can read it. If it is too small or blurred for that, leave its letters empty. The answer then asks for a closer photo. A mark so blurred that it may not be a hechsher at all is not entered: say where it is and ask for a closer photo of that spot.
- `letters`: every letter of the emblem, left to right, in capitals: `U`, `K`, `MK`, `CRC`. When small letters stand inside a big one, the big one comes first. A check mark is not a letter. Not the `D` or `P` beside it. A whole name is not letters.
- `shape`: the outline around the letters. One of `none`, `circle`, `double-circle`, `square`, `box`, `oval`, `triangle`, `star`, `diamond`, `hexagon`, `shield`, `heart`, `scroll`, `tablet`, `rosette`, `globe`, `map`, `other`.
- `star_points`: count them: `5` or `6`. `-1` if you cannot. `0` for other shapes.
- `marks`: extra parts of the emblem. From: `hebrew-ring`, `flag-blocks`, `hebrew-letter-shape`, `dots`, `gallows-stroke`, `crown`, `heart`, `scroll`, `ribbon`, `globe`, `usa-map`, `peru-map`, `map`, `leaf`, `wheat`, `grapes`, `stem`, `stripes`, `wax-edge`, `menorah`, `building`, `palm`, `star`, `other`. Put `other` for a drawing that is not on this list; never for a number, or for writing you cannot read. `wax-edge` is a toothed, scalloped or lace border. `star` and `dots` are also a ring of small stars or dots.
- `name`: English, Russian or other words in the emblem, all but the Hebrew, and any number in it, such as the plant number `112` under the letters. `hebrew`: Hebrew words in the emblem.
- `beside`: a `D`, `P`, `DE` or `M`, or a word such as `Pareve`, right next to the emblem. The French word "de" and the edge of a cut-off word are not such letters.
- `status_words`: product wording around it, such as `Kosher for Passover`, `DAIRY / LAITIER` or `חלבי`, also when it is arched over the seal. It is not part of the seal. Wording on the same sticker or in the same frame as one seal goes here, for that seal, and not in `label`: "Kosher for Passover" on the sticker of one hechsher does not speak for the other hechsher on the package.
- `registered`: `true` if it is only ® or ©, not a seal.

## What decides between look-alikes

- **Circle or oval?** A plain round ring is `circle`. A ring that is wider or taller than it is round is `oval`.
  On a curved or folded package, enter the outline you see and do not correct it.
- **Is there a ring at all?** A letter alone is `none`. Hebrew letters running around a mark are `hebrew-ring` in `marks`, not a circle.
- **Star:** count the points. Five and six are different seals.
- **K with a block on each side** like small flags: `flag-blocks`.
- **Dots** at the sides of a letter, or a **stroke hanging over it**: put them in `marks`; never leave them out.
- **Two letters in one ring** are two letters. A stylized shape beside the middle letter is usually a letter too.
- **A heart** around a letter is `heart`, not a circle.
- **A triangle:** read every letter in it.
- A letter beside a circled letter (`Ⓤ P`) belongs in `beside`. It is one seal, not two.

## Which marks to report

Report every kosher seal, each as its own entry, even one you cannot read (leave its letters empty). Some pictures have more than one, side by side or far apart: after you find one, look on. A hologram sticker and a frame with only the word KOSHER count. An emblem inside a larger one is an entry of its own when both name someone. The same seal printed twice is one entry. Leave out packages in the background that the person does not ask about. Leave out brand and importer logos, and organic, halal, vegan, gluten-free and recycling marks. A line that says in words who supervises the product is a hechsher too, without an emblem or beside another one: put it in `in_words`. Words set in a frame or shape of their own, such as a box with "הרבנות הראשית קריית גת", are a seal: enter the outline, and the words in `name` or `hebrew`. A frame that says only what the product is, such as "חלבי", "בישול ישראל", "PARVE" or "Kosher for Passover", names nobody: that is wording for `label`, not a seal.
