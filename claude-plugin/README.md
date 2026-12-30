# Is It Kosher for Claude

Send Claude a photo of a package and ask if the symbol is reliable. Claude reads the symbol; the lists that come with the plugin give the answer. It works on its own: no website, no key and no network.

It also answers questions about kosher alcohol, Slurpee flavors, foods that usually need no symbol, checking vegetables for insects, E-numbers and the KOF-K Pas Yisroel list.

## Install

**Claude Code**

```
/plugin marketplace add sholome-gif/is-it-kosher
/plugin install is-it-kosher@is-it-kosher
```

**claude.ai and the Claude apps:** upload the `.skill` file under Settings → Capabilities → Skills. Code execution must be on.

## Use

Attach a photo and ask, for example: "Is this kosher symbol good?", "Whose hechsher is this?", "Which Slurpee flavors are kosher?", "Which lists is the COR symbol on?", "Who is on the cRc list?", "Do I need to check strawberries?"

- One package in each photo, close enough to read the symbol. A second photo of just the symbol helps.
- When two symbols look alike, Claude shows you pictures and asks which one is yours.
- A "Recommended" answer says who recommends the symbol. Claude then asks if you want a link directly to the list.
- "Approved for import" means that the Chief Rabbinate of Israel recognizes the symbol for import and that no list recommends it.
- "Check needed" means that the lists do not settle it. For an Israeli hechsher that is on no list, Claude says what it is, gives a link, and tells you to ask your rav.
- Some lists carry an end date. After it, their answers become "Check needed" until the list is updated. Ask "How old are the lists?" to see the dates.

For a final ruling, ask your rabbi.
