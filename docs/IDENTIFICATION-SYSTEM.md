# Is It Kosher? — App System Summary (Dec 15, 2026)

Live: https://is-it-kosher.netlify.app · Public PWA (installable, offline shell) · Netlify + serverless vision function

## What it does
From a package photo, search, or gallery tap, answers: What is the product? Which hechshers are on it? Recommended / not recommended / no ruling yet? Does this product type even need a hechsher? Which other symbols are not hechshers? AI only reads; verdicts come from curated data; user's tap confirming the symbol is the deciding step.

## Data (all source-linked, verified-only, no invented identities/graphics)
- **132 cRc acceptable agencies** (Dec 13, 2026), **132/132 with symbol images**, aliases, phone/location, strongFor wine/meat tags on curated agencies.
- **1,247 not-on-cRc symbols**: 17 group-recommended, ~40 not-recommended/conflicting (incl. plain K, Square K, Triangle K, 7+ Chief-Rabbinate-unauthorized bodies), ~1,190 identified/no-ruling-yet. 93 with symbol images. Sources: WhatsApp photo sweep (3,152 photos), 10 research waves (kosher saturated at 1,379 total; waves 9–10 zero new).
- **1,436 non-hechsher symbols** (halal, vegan, GF, organic, fair-trade, trademarks, quality/origin/state/deposit/nutrition marks), 118 with images. Waves continue until zero (wave 14 running).
- **312 anonymized WhatsApp answers** (194 recommended / 118 not), concern tags (pas/cholov Yisroel, reliability, Pesach, wine/mevushal, whisky…), month/year only, no names/quotes/photos.
- **Recommended-lists catalog**: AKO 111, Seattle Vaad 27, Kansas City 41, Chief Rabbinate import 129 extracted; Dallas, JSOR, KLBD, Kashrus Magazine cataloged. OU/OK/Star-K/Kof-K/COR/MK publish no acceptable-external list.

## Identification pipeline
1. **Photo prep**: full photo (≤1600px) + middle crop + bottom crop + both bottom quadrants (tiny corner marks).
2. **Vision** (Gemini 3.5 Flash-Lite, server-side key, JSON-only): reads English+Hebrew label text, counts seals first, lists every hechsher with structured features — `letters, enclosingShape, extraMarks, adjacentText (D/DE/P/Meat/Pareve), hebrewRaw, bbox` — transcribes Hebrew exactly, never guesses agency names, letter-confusion warnings (NKC≠MK, KM≠MK). Also product/type, hechsher requirement vs cRc “No Hashgachah Needed” + STAR-K lists, non-hechsher symbols separately, `sealCount, ingredients, barcode, manufacturer`.
3. **Selective second pass**: low-confidence/Hebrew/collision seals (MK/KM/CRC/KA/BD/NKC) cropped from original photo (+20% pad) → focused `read-seal` call. Protects free cap (~few dozen scans/day).
4. **Deterministic matching**: noise-word suppression, single-name-word never matches, exact-token not-on-cRc hits, Plain K/Chug Chasam Sofer special cases, detected-unknown shown by name.
5. **Presentation**: product/requirement card (+ bad-symbol-but-not-needed note, wine/meat sensitivity note), designation decoder (P≠pareve, DE, D≠cholov Yisroel…), ingredient red flags (gelatin, carmine, grape, glycerin, flavors, whey/casein/lactose), “Not a hechsher” card, agency cards, Ask-the-group share/copy, 18-symbol tap grid always shown.
6. **Fallbacks**: blur detection + retake prompt, BarcodeDetector, OCR multi-pass (Tesseract, confusions KAI→KAJ etc.) if vision capped/offline.
7. **Galleries tab**: Recommended / Not recommended / No ruling yet / Not a hechsher, real symbol graphics where verified, tap for detail.
8. **Regression**: `tests/scan-regression.py` + labeled cases (every past miss); unit tests 7,489 passing. Deploy = zip → Netlify new version, SW cache bump, verify Live/Public.

## Privacy / guardrails
WhatsApp anonymity locked; label photos to vision only (community decision); API key server-side; plain K never recommended; OU-sourced guidance labeled “per OU — group/rabbi may differ”; summarize-and-link, don't copy agency lists/text.

## Safety consistency checks (added Dec 15, 2026)
- Dairy ingredients with no D on symbol → flag possible misread/labeling error.
- “Pareve” + dairy allergen line → flag.
- “No hechsher needed” gated: Israeli barcode 729 never not-required (terumos u'maasros/orlah/shmitta); flavored/added-ingredient blocked; multi-ingredient list warns to verify additive-free condition.
- Star-K prompt: count star points; K in plain circle is OK/Kof-K, not Star-K (regression-caught).
- Regression deploy gate: recall drop or wrong “recommended” blocks deploy; rerun on model updates. Model pinned: gemini-3.5-flash-lite.

## Known limits / next
Small Hebrew seals at low resolution; letter collisions (MK/KM/KMD/WK/Diamond K/TK/CCK/NSK) — side-by-side candidate picker planned; reference-image comparison for ambiguous crops; barcode cache; alerts feed (OU/OK/Star-K/Kashrut.com); recognition badges (AKO/Seattle/KC/Chief Rabbinate) in UI; Passover mode; produce bug-checking; symbol images for remaining entries; ~1,100 no-ruling gallery UX/search.
