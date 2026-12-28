# Is It Kosher? — app spec

Static PWA (no build step) in `site/`, modeled on JSOR's searchable WhatsApp-group
kosher Q&A, plus a symbol scanner checked against the cRc acceptable-agencies list.

## Sources
1. **Community WhatsApp group "Is this Kosher?"** — answers imported from the chat
   export into `site/data/answers.json` (main agent fills this; shell ships empty).
2. **cRc acceptable kashrus agencies** — https://consumer.crckosher.org/acceptable-kashrus-agencies/
   retrieved 2026-12-13, transcribed into `site/data/agencies.json` (132 agencies;
   symbol images hot-linked from askcrc.org where a verified URL was on the page —
   first 100 entries; the rest have `symbolImage: null`).

## PRIVACY RULING (Sholom, Dec 13, 2026) — overrides everything
The public app must NOT share identifiable information about who said what in the
WhatsApp group: **no askedBy, no answeredBy, no names, no phone numbers, no verbatim
quotes attributable to a person, no chat photos** in the public app. Attribution
lives only in a separate internal report for Sholom, outside `site/`.

### Public answers.json schema (anonymized)
```json
{ "meta": { "source": "WhatsApp group: Is this Kosher? (anonymized summaries only …)",
            "imported": null, "count": 0 },
  "answers": [
    { "id": "a001",
      "date": "2026-11",                  // month/year is fine
      "product": "Product / topic name",
      "verdict": "recommended",           // "recommended" | "not-recommended"
      "category": "Snacks",               // optional
      "agency": "Orthodox Union",         // optional, agency name as in agencies.json
      "note": "Short anonymized summary of the answer/reason — NOT a quote." }
  ] }
```
Verdict chips: All / Recommended / Not recommended. Cards show product, verdict
badge, date, agency/category, note — no people.

Disclaimer (footer + result cards): "Recommended / not recommended reflects answers
given in our community WhatsApp group; status can change, check the symbol on the
package, ask your rabbi for a final ruling."

## agencies.json schema
`{meta:{source, sourceUrl, retrieved, count, caveats[]}, agencies:[{name, address,
city, region, country, phone|null, symbolImage|null, aliases[], keywords[], notes?}],
notOnCrcList:[{symbol, note}]}` — notOnCrcList is educational only (plain K,
Triangle K: text not on the cRc page as retrieved; not agencies, not rulings).

## Screens
- Header: title, subtitle, prominent **Install app** button (beforeinstallprompt;
  iOS Share→Add to Home Screen instructions; shows **Open app** when standalone).
- **Scan symbol**: camera (`capture="environment"`) + upload; photo preview;
  Tesseract.js OCR lazy-loaded from CDN only on scan, graceful failure message;
  OCR text matched to agencies via `match.js` (aliases/keywords/name words/symbol
  descriptions, confidence labels, never certainty); **always** a tappable
  symbol-picker grid of common agencies — UI says "tap the symbol that matches
  yours" because OCR alone is unreliable for logos. Selecting an agency shows:
  name, symbol, location, phone, "On cRc acceptable list as of Dec 13, 2026" +
  link, cRc caveats (not on list ≠ substandard; five extra-diligence areas:
  bagged vegetables/insects, shechita, hotels, cruises, wine), and anonymized
  group answers mentioning that agency. No candidate → "Not found — that doesn't
  mean not kosher" + Ask-the-group (share/copy).
- **Search answers**: full-text over product/note/agency/category, verdict chips,
  anonymized cards, empty state with Ask button; graceful "being imported" state
  while answers.json is empty.
- **Agencies**: searchable list of all 132 (symbol, name, city/region/country,
  phone); tap → same result card.

## Files
`site/index.html, styles.css, app.js, match.js` (matching logic, shared with node
tests), `manifest.webmanifest, sw.js` (shell cache; data network-first),
`icon-{180,192,512,maskable-512}.png` (gold checkmark in circle on deep green),
`data/agencies.json, data/answers.json`. Tests in `tests/run-tests.js`.

## Open items for main agent
- Parse WhatsApp export → anonymized answers.json per schema above; internal
  attribution report outside `site/`.
- Decide community branding/name and Ask-the-group destination (currently
  share/copy of a formatted question; no group link/number embedded).
- Deploy (Netlify, Public) after data import; re-verify cRc list periodically.
- Entries with `symbolImage: null` (32, after image 99) could get images if a
  verified URL source is found — do not guess URLs.
