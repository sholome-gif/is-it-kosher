# Sharing notes — private vs public (Dec 27, 2026)

## Recommendation: private GitHub repo, invite the reviewer
"Share it with somebody to review and help improve" = one known person.
A private repo gives them full code access, issues/PRs, and none of the
public-redistribution exposure below. Public can come later, deliberately.

## Secret audit of this export (v249 site/, 742 files)
Scanned text files for: Google/OpenAI/GitHub/AWS key shapes, private keys,
bearer literals, assigned secret literals, .env/secret/token/credential
filenames. **No secret values found.** One `api_key` hit was the USDA
documented query-parameter name in a URL string, value from env.
Code reads these env vars by name only (values live in Netlify, not here):
GEMINI_API_KEY, GEMINI_MODEL, GEMINI_CLOSEUP_MODEL, TRAINING_READ_TOKEN,
TRAINING_WEBHOOK_URL, TRAINING_WEBHOOK_TOKEN, USDA_FDC_API_KEY,
OFF_CONTACT, BARCODE_PROXY_ENABLED, NETLIFY_BLOBS_CONTEXT (Netlify-injected).
Excluded from export: `private/` (training token), `source/` (WhatsApp
export, 2.2 GB), `work/` (7.4 GB candidates/photos/logs), old deploy zips,
internal reports, regression photo batches.

## Why not public yet (data, not code)
1. **Directory data**: establishments (~4,863 places) and agency rows are
   compiled from cRc, Kosharot, TorahIndex, KosherWherever, COR, KA
   Australia, Chief Rabbinate lists and others, each row source-linked.
   Kosharot explicitly declined permission (Dec 21, 2026); OU/Ministry
   replies pending. A public repo redistributes the datasets themselves —
   a bigger step than the live app showing sourced facts.
2. **Seal images**: ~620 files in `site/symbols/` are agency logos/crops
   from agency sites, directories, and package photos. Fine to show users
   for identification; bulk redistribution rights are unclear.
3. **WhatsApp-derived answers**: `data/answers.json` (313 anonymized
   summaries; no names/phones/quotes — verified no askedBy/answeredBy)
   and group-ruling notes in `agencies.json`. Anonymized, but still
   community-derived; owner may not want it public.
4. **Contact details in data**: agency phones (~106), establishment phones
   (~1,300), 10 agency emails. These are business contacts as published by
   sources, but a public repo makes them bulk-scrapable.
5. **Personal context in comments**: owner's first name appears in code
   comments (decision history, ~130 mentions). Harmless privately; scrub
   or accept before public.
6. **No license chosen**: public without a license = all rights reserved,
   which blocks the very contributions you might want. Decide MIT/AGPL/etc.
   together with the data question (code license ≠ data license).
7. **Name collision**: KosherDev already publishes an "Is it Kosher?" app;
   a public repo under that name invites confusion. Private avoids it.

## Options
A. **Private repo + invite** (recommended): reviewer gets everything,
   can open issues/PRs; nothing public; revoke access anytime.
B. **Public repo, code-only**: publish code with data/images stubbed or
   removed. Reviewer can improve logic but cannot run the real app
   end-to-end; more prep work to stub data cleanly.
C. **Public repo, everything**: only after data-licensing review,
   comment scrub, license choice, and a distinct repo name.
D. **No GitHub**: send this zip directly (email/Drive). Simplest, but no
   version history, issues, or PR workflow for collaboration.

## To publish (needs owner's go + GitHub account details)
Owner confirms: private or public, repo name, GitHub username/org to create
under, reviewer GitHub username to invite (private), license choice.
Then: create repo, push this folder as initial commit, invite reviewer.
Nothing has been uploaded anywhere yet.
