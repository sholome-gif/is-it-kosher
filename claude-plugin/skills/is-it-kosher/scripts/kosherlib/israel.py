"""Israel's local rabbinates, by what is printed: a word for the office beside the name of the place, or the place with its own rabbi."""
import re

from .spelling import fold, near, norm

OFFICE = ("רבנות", "מועצה דתית", "מחלקת כשרות", "אגף כשרות", "rabbanut", "rabanut", "rabbinate", "rabinate", "rabbinat", "religious council")
BETWEEN = ("ראשית", "מקומית", "אזורית", "מחוזית", "עירונית", "של", "עיר", "קודש", "קדש", "עיהק", "מועצה", "דתית", "כשרות", "מחלקת", "מהדרין", "למהדרין",
           "מ א", "מואז", "of", "the", "local", "regional", "chief", "city", "mehadrin", "de", "du", "d", "la")
AROUND = BETWEEN + ("כשר", "כשרה", "בהשגחת", "השגחת", "פרווה", "חלבי", "בשרי", "לפסח", "kosher", "under", "supervision", "certified", "by", "sous", "grand",
                    "surveillance", "cacher", "casher", "rabbi", "rav")
# Beside a named place these are the same rabbinate once more, or the approval that a local rabbinate acts under.
SAME = ("chief-rabbinate-of-israel", "chief-rabbinate-import-approval-marking", "rabbanut-local-rabbinate-israel", "rabbanut-mehadrin-israel",
        "rabbinate-of-safed-dairy", "rabbanut-hagalil", "rabbanut-tzafon-hagalil", "rabbi-moshe-cohen-rabbanut-har-hevron")
LEVELS = {"mehadrin": re.compile("mehadrin|מהדרין", re.I), "mehuderet": re.compile("mehuderet|מהודרת", re.I)}


def folded(text):
    return " ".join({"ק": "קרית", "עלית": "עילית"}.get(w, w) for w in map(fold, norm(text).replace("q", "k").split()))      # Ashqelon


def any_of(texts):
    return "(?:%s)" % "|".join(sorted({re.escape(folded(t)) for t in texts}, key=lambda t: (-len(t), t)))


class Rabbinates:
    def __init__(self, places):
        self.levels = {k: {p["id"]: p[k] for p in places if k in p} for k in LEVELS}        # the entries for its higher levels
        self.ids = {*(p["id"] for p in places), *(i for x in self.levels.values() for i in x.values()), *SAME}
        self.idle = {w for t in OFFICE + AROUND for w in folded(t).split()}
        self.words = {}
        for n, key in ((n, p["id"]) for p in places for n in (*p["hebrew"], *p["english"])):
            self.words.setdefault(key, []).append(set(folded(n).split()))
        self.of_name = {folded(n): p["id"] for p in places for n in (*p["hebrew"], *p["english"], *p.get("short", ()))}
        self.words_of = {p["id"]: {w for n in (*p["hebrew"], *p["english"], *p.get("rabbis", ())) for w in folded(n).split()} for p in places}
        orders = lambda words: (words, words[::-1]) if len(words) == 2 else (words,)
        self.rabbis = [(" %s " % " ".join(o), p["id"]) for p in places for r in p.get("rabbis", ()) for o in orders(folded(r).split())]
        # "אזור" is a town, and also the word for "region".
        names = "(%s)(?= |$)" % any_of(self.of_name).replace("|אזור|", "|אזור(?=$| (?:רב|כשר|מהדרינ|למהדרינ|בהשגחת)(?: |$))|")
        office, between, around = r"ו?[הלבמש]?%s" % any_of(OFFICE), r"(?: ו?[הלב]?%s)*" % any_of(BETWEEN), any_of(AROUND)
        self.printed = re.compile("(?:^| )%s%s ו?[לב]?ה?%s" % (office, between, names))
        self.turned = re.compile("^(?:{0} )*(?:ה?רב(?: \\S+){{1,3}}? )?{1}(?: {0})* {2}(?: {0})*$".format(around, names, office))      # a ring read from its middle
        self.english = re.compile("(?:^| )%s%s %s(?! of israel)(?= |$)" % (names, between, any_of(o for o in OFFICE if o.isascii())))
        self.place = re.compile("(?:^| )[לב]?ה?" + names)

    def find(self, wording):
        """(ids of the places named beside a word for the office, ids of those named with their own rabbi)"""
        text = folded(wording)
        found = lambda *patterns: list(dict.fromkeys(self.of_name[m[1]] for rx in patterns for m in rx.finditer(text)))
        there = " %s " % text
        theirs = {key for name, key in self.rabbis if name in there and re.search("(?: ה?רב| ה?רהג| ה?גאונ(?: רבי)?| ו?[לב]?רבנות .*)%s" % name, there)}
        return found(self.printed, self.turned, self.english), [key for key in (found(self.place) if theirs else []) if key in theirs]

    def level(self, key, wording, mehadrin=None):
        """The entry for the level that is printed; the rabbinate's own when there is none. "mehadrin": whether the seal says so, when that is known."""
        misread = any(m not in w and near(w, m) for w in map(fold, norm(wording).split()) for m in map(fold, ("mehadrin", "מהדרין")))
        for name, rx in LEVELS.items():
            if key in self.levels[name] and (
                    rx.search(wording) if name != "mehadrin" else misread or (rx.search(wording) if mehadrin is None else mehadrin)):
                return self.levels[name][key]
        return key

    def levels_of(self, key):
        """A local rabbinate and its higher levels are one office."""
        return {i for x in self.levels.values() for base, level in x.items() if key in (base, level) for i in (base, level)} or {key}

    def rest(self, key, wording):
        """What is printed beside the words for the office, the place and its own rabbi."""
        own = next((base for x in self.levels.values() for base, level in x.items() if level == key), key)
        return " ".join(w for w in folded(wording).split() if w not in self.idle and w not in self.words_of.get(own, ()))
