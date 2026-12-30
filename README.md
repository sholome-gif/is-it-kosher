# Is It Kosher?

Tells you whose kosher symbol (hechsher) is on a package and what the published lists say about it. This repo holds two versions that share the same data:

- **The web app** (v249), live at https://is-it-kosher.netlify.app. It is an installable site that scans a photo of a package.
- **The Claude plugin** (v0.2.14), which does the same inside Claude. The lists come with it, so it needs no API key and no website.

In both, the AI reads the symbol, and code and the lists decide the answer. A symbol that cannot be settled comes back as "Check needed", never as a yes. Accuracy is still being proven, so for a final ruling, ask your rabbi.

## What's in the repo

| Path | What it is |
|---|---|
| `site/` | The web app: static files, data, seal images and Netlify functions |
| `claude-plugin/` | The Claude plugin: the skill, its lists and seal pictures, and a second-reader agent |
| `.claude-plugin/marketplace.json` | Lets Claude Code install the plugin from this repo |
| `tools/plugin/` | Builds the plugin's data from the web app's, and packages it |
| `tests/` | `test-v249.mjs` and `test-seal-agency.mjs` for the web app, `plugin/` for the plugin |
| `docs/` | Design notes for the web app, from December 2026; some counts in them are out of date |
| `is-it-kosher-skill-pack.zip` | An earlier pack of prompts and data for ChatGPT, Gemini and other assistants. `tools/plugin/` does not build it |
| `SHARING-NOTES.md` | Where the data came from and what limits sharing it |

## Claude plugin

In Claude Code:

```
/plugin marketplace add sholome-gif/is-it-kosher
/plugin install is-it-kosher@is-it-kosher
```

Then attach a photo and ask "Is this kosher symbol good?" It also answers questions about:

- agencies, and which lists each one is on
- kosher alcohol and Slurpee flavors
- foods that usually need no symbol
- checking produce for insects
- E-numbers
- the KOF-K Pas Yisroel list

See [`claude-plugin/README.md`](claude-plugin/README.md) for claude.ai and the Claude apps, and for tips on photos.

## Web app

- **Photo scan:** finds the seals on a package, separates wording such as pareve, dairy, meat and Passover, and answers Recommended, Check needed or Not recommended. It shows your symbol beside the one on file. When a seal fits two to four agencies equally, it shows the information for each. Otherwise, when it is unsure, it asks you to tap the picture that matches, and names the agency after that.
- **Agency directory:** 1,375 agencies. The data file has 1,466 entries, 132 from the cRc list and 1,334 others; 91 of them repeat another agency and are shown with it.
- **Other lists:** alcohol, Slurpee, foods that need no hechsher, produce checking, E-numbers, and about 4,900 kosher establishments.
- **Barcode lookup:** finds the product in Open Food Facts. A newer lookup through `barcode.mjs` is built, but switched off.

It is a static PWA with no build step:

- `index.html`, `app.js`, `styles.css` and `sw.js` are the app itself. `app.js` works out whose seal it is. `match.js` handles search and misread spellings, and the other `.js` files each hold one feature.
- `data/*.json` holds the agencies, lists and earlier answers. `symbols/` and `produce-img/` hold the pictures.
- `netlify/functions/` holds `scan.mjs` (reads the photo with Gemini), `verdict.mjs` (limits how sure an answer may be), `seal-catalog.mjs`, `training.mjs` (stores the photos people check; sharing is on by default and can be turned off in the menu) and `barcode.mjs`.

### Run it locally

For a preview without photo scanning:

```
cd site && python3 -m http.server 8000
```

To include scanning, run `netlify dev` from `site/`, with the variables in `.env.example` set to your own keys. Never commit real keys.

## Changing the data

The web app's data is the source. The plugin's `data/` and `seals/` folders are generated from it, so do not edit them by hand. After a change in `site/`, rebuild the plugin as described in [`tools/plugin/README.md`](tools/plugin/README.md). That needs Python 3 with Pillow, Node, and Playwright.

Rules for any change to how seals are read:

- The model copies what is printed. Code decides.
- An unknown seal is "Check needed", never Recommended.
- A circled K is OK Kosher. Only a plain K is generic.
- Fixes must be general, never fitted to one photo.

## Tests

Run these from the repo root:

```
node tests/test-v249.mjs                                      # web app
node tests/test-seal-agency.mjs                               # web app: each seal goes to its own agency
for t in tests/plugin/test_*.py; do python3 "$t"; done        # plugin
```

These put the same questions to the plugin and the web app. They need Node, and the seal and label checks also need Playwright:

```
python3 tests/plugin/compare_seals.py
python3 tests/plugin/compare_drinks.py
python3 tests/plugin/compare_foods.py
python3 tests/plugin/compare_labels.py
python3 tests/plugin/real_seals.py --app
```

The web app's full unit suite and its photo regression tests are not here, because they depend on private photos.

## Data and licensing

There is no license file, so all rights are reserved. The data and images come from third parties, including cRc, Kosharot, TorahIndex, KosherWherever, the agencies themselves, and Wikimedia for the produce photos (credited in `site/produce-img/attribution.json`). Some of them declined or have not given permission to redistribute their material. Being able to see this repo does not give you the right to reuse it. Read [`SHARING-NOTES.md`](SHARING-NOTES.md) first.
