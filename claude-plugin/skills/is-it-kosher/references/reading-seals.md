# Reading a seal

Copy what is printed. Do not name an agency, complete a word from memory or guess a letter. What you cannot read stays empty; if there is writing you cannot read, set `quality` to `fair` or `poor`.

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
- `product`: what the package calls it. `product_type`: the food itself in a few plain words, without the brand: `iodized salt`, `cheddar cheese`, `vodka`.
- `view`: `package`, or `close-up` when the photo shows little more than one symbol.
- `searched`: `true` once you have looked at every enlarged piece.
- `label`: other wording that matters, as printed, in English and Hebrew: dairy, meat, pareve, Passover, mevushal, cholov Yisroel, pas Yisroel, where it was made. Always the whole "Contains" line, and any milk ingredient in the ingredient list (write `Ingredients: … whey …`). For a drink, also what it is made from, flavors, and the casks it was aged in. Copy a "not" together with what it belongs to. Leave out the marketing.
- `in_words`: every line that says in words who supervises the product, as plain text, with no emblem or frame of its own: `["Under the supervision of Rabbi A. Cohen, Leeds"]`, `["כשר פרווה, בהשגחת הרבנות שדרות"]`. One entry for each line, as printed. Also when there is an emblem beside it that names someone else.
- `needs_symbol`: `not-food` for things nobody eats. `usually-not` only for a plain, unflavored food of one ingredient, or raw pasta of flour and water, and only if the command `plain FOOD` lists it. Otherwise `yes`; `unknown` when unsure. Wine and grape products are always `yes`. The program checks this against its own list and the name of the food.
- `passover`: `true` when the person asks about Passover.

**About each seal**

- A seal may be as small as it likes, so long as you can read it. If it is too small or blurred for that, leave its letters empty. The answer then asks for a closer photo.
- `letters`: every letter of the emblem, left to right, in capitals: `U`, `K`, `MK`, `CRC`. Not the `D` or `P` beside it. A whole name is not letters.
- `shape`: the outline around the letters. One of `none`, `circle`, `double-circle`, `square`, `box`, `oval`, `triangle`, `star`, `diamond`, `hexagon`, `shield`, `heart`, `scroll`, `tablet`, `rosette`, `globe`, `map`, `other`.
- `star_points`: count them: `5` or `6`. `-1` if you cannot. `0` for other shapes.
- `marks`: extra parts of the emblem. From: `hebrew-ring`, `flag-blocks`, `hebrew-letter-shape`, `dots`, `gallows-stroke`, `crown`, `heart`, `scroll`, `ribbon`, `globe`, `usa-map`, `peru-map`, `map`, `leaf`, `wheat`, `grapes`, `stem`, `stripes`, `wax-edge`, `menorah`, `building`, `palm`, `star`, `other`. Put `other` for a drawing that is not on this list; never for a number, or for writing you cannot read.
- `name`: English, Russian or other words in the emblem, all but the Hebrew, and any number in it, such as the plant number `112` under the letters. `hebrew`: Hebrew words in the emblem.
- `beside`: a `D`, `P`, `DE` or `M`, or a word such as `Pareve`, right next to the emblem.
- `status_words`: product wording around it, such as `Kosher for Passover`, `DAIRY / LAITIER` or `חלבי`, also when it is arched over the seal. It is not part of the seal.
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

Report every kosher seal, each as its own entry, even one you cannot read (leave its letters empty). Some pictures have more than one, side by side or far apart: after you find one, look on. Leave out brand and importer logos, and organic, halal, vegan, gluten-free and recycling marks. A line that says in words who supervises the product is a hechsher too, without an emblem or beside another one: put it in `in_words`. Words set in a frame or shape of their own, such as a box with "הרבנות הראשית קריית גת", are a seal: enter the outline, and the words in `name` or `hebrew`.
