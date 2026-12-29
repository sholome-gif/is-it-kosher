# Building the Claude plugin

`claude-plugin/skills/is-it-kosher/data/` and `seals/` are generated. The plugin itself never needs these tools, the web app or a network.

```
python3 tools/plugin/harvest.py        # look-alike letters, names and real seals (needs node and Playwright)
python3 tools/plugin/build_data.py     # data and pictures
for t in test_rules test_labels test_lookup test_foods test_drinks test_lists test_israel test_answers test_alone compare_seals compare_labels compare_drinks compare_foods; do python3 tests/plugin/$t.py; done
python3 tools/plugin/package.py        # the files to upload, in dist/
```

- `list-additions.json`: agencies that a source's own list shows and the web app's data had missed. It only adds. Each entry names the list, its address and what was seen on it.
- `israel.json`: Israel's local rabbinates, and Israeli certifiers that are on none of the lists: what each one is, and a page about it. Each was checked on the page it names. Nothing in it is a ruling.
- `real-seals.txt`: how each seal is printed, read off its picture.
- `label_rules.py`: copies the plugin's label rules into the web app. Run it after changing them.
- `build_data.py --without kosharot` or `--without community` leaves out that source.

`extra-pictures/` holds seals the web app has no picture of: the cRc ones from askcrc.org (`extra_pictures.py`), one cut from COR's symbol card, and these, each checked by the name printed on it:

| Agency | Taken from |
|---|---|
| Aleph Kosher, KJK, K.O.A., Dover Tov | the agency's own site |
| Prague Rabbinate | the Prague community's kosher list |
| Calgary Kosher, Adass Israel Melbourne, Moscow Beth Din | kashrut.com, agency directory |
| Badatz Kehilot | findmyhechsher.com |
