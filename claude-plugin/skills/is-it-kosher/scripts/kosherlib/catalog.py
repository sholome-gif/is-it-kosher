"""The bundled agencies, and finding which of them a seal reading could be."""
import base64
import json
import re
import tempfile
from collections import Counter
from pathlib import Path

from .israel import Rabbinates
from .spelling import HEBREW, fold, near, norm

SHAPES = {"none": "none", "circle": "circle-single-ring", "double-circle": "circle-double-wall", "square": "square",
          "box": "box", "oval": "oval", "triangle": "triangle", "star": "star", "diamond": "diamond",
          "hexagon": "hexagon", "shield": "shield", "heart": "heart", "scroll": "scroll", "tablet": "tablet",
          "rosette": "rosette", "globe": "globe", "map": "map-outline", "other": "other"}
MARKS = ["hebrew-ring", "flag-blocks", "hebrew-letter-shape", "dots", "gallows-stroke", "crown", "heart", "scroll",
         "ribbon", "globe", "usa-map", "peru-map", "map", "leaf", "wheat", "grapes", "stem", "stripes", "wax-edge",
         "menorah", "building", "palm", "star", "other"]
# A mark that only repeats the outline adds nothing.
SAME_AS_SHAPE = {"heart": "heart", "scroll": "scroll", "globe": "globe", "star": "star", "map": "map-outline",
                 "wax-edge": "rosette"}


# Product-status wording is not part of a seal.
STATUS_WORDS = [re.compile(p, re.I) for p in (
    r"\b(?:non|not|no)[\s-]+(?:dairy|meat|pareve|parve|parev|kitniyot)\b", r"\b(?:dairy|meat|kitniyot)[\s-]*free\b",
    r"\b(?:except|excluding)\s+(?:for\s+|on\s+)?(?:passover|pesach)\b", r"\bלא\s+(?:חלבי|בשרי|פרווה|מכיל\s+קטניות)",
    r"(?:חוץ\s+מ|למעט\s+)פסח", r"ללא\s+(?:חשש\s+)?קטניות",
    r"not\s+(?:kosher\s+)?for\s+(?:passover|pesach)", r"kosher\s+for\s+(?:passover|pesach)", r"kosher\s+l'?pesach",
    r"\bfor\s+(?:passover|pesach)\b", r"\b(?:passover|pesach)\b", r"\bnot\s+mevushal\b", r"\bmevushal\b",
    r"\b(?:cholov|chalav|chalev)\s+(?:yisroel|yisrael)\b", r"\b(?:pas|pat)[\s-]+(?:yisroel|yisrael)\b",
    r"\bbishul\s+(?:yisroel|yisrael)\b", r"\b(?:pareve|parve|parev)\b", r"\bdairy(?:\s+equipment)?\b",
    r"\bglatt(?:\s+kosher)?\b", r"\bmeat\b", r"\bchometz\b", r"\bkitniyot\b", r"\byoshon\b",
    r"לא\s+כולל\s+פסח", r"אינו\s+(?:כשר\s+)?לפסח", r"לא\s+כשר\s+לפסח", r"לא\s+לפסח", r"כשר\s+לפסח", "לפסח",
    r"לא\s+מבושל", "מבושל", r"חלב\s+ישראל", r"פת\s+ישראל", r"בישול\s+ישראל", "חלבי", "בשרי", "פרווה", "חמץ",
    r"מכיל\s+קטניות", r"לאוכלי\s+קטניות", "קטניות", "פארווע|פארעווע", "מילכיג", "פליישיג",
    r"כשר\s+למהדרין", "למהדרין", r"ייצור\s+מיוחד", r"כולל\s+פסח", r"לכל\s+ימות\s+השנה")]


# Words beside a whole name that never say it is someone else's; and places whose letters are no agency's letters there.
IDLE = re.compile("de|del|du|des|since|est|(?:19|20)[0-9][0-9]|usa?|תחת|ישראל|ה?תש[א-ת]{1,2}")
PLACES = {"uk", "ny", "nj"}
# "Under the strict supervision of the ..." in French, Spanish, Portuguese, Italian, German and Dutch.
UNDER = set("sous le les du des del stricte strict surveillance controle control bajo estricta estricto sob supervisao sotto stretta sorveglianza "
            "controllo della unter aufsicht streng strenger der dem onder streng toezicht elabore elabores elaboree elaborado elaborada".split())
# The same as words["generic"], in Russian: kosher, mehadrin, pareve, dairy, meat, Passover, product, for.
RUSSIAN = re.compile("(?:ка?ошер|кашер|мехадрин|пар[еэ]?в|молочн|мясн|песах|продукт|на$|для$)")


# Words that say no more than that somebody supervises it.
SAID_OF_ANY = {fold(w) for w in "בהשגחת השגחת ההשגחה בפיקוח באישור בדצ הבדצ של כשר כשרה הרב הגאון שליטא under the strict rabbinical supervision of is by and certified kosher".split()}
OFFICES = {fold(w) for w in "rabbinate rabbinat rabinat rabbi rabbiner vaad beth beis din kashrus kashruth kashrut council ועד וועד רבנות הרבנות דין כשרות הכשרות רב".split()}


# General words that do tell something in a name: "Orthodox Union", "Kehilla Kosher", "קהל מחזיקי הדת", "Rabbanut".
NAMING = {fold(w) for w in "orthodox union jewish community congregation congregations kehilla kehillah kahal chabad house supervisores calidad רבנות הרבנות ירושלים קהל קהילת קהלות מחזיקי הדת למען".split()}
COURT, LEVEL = re.compile(r"bdz|badatz|\bb(?:e|ei|a|ai)(?:t|s|th|is)? din|בד[ץצ]|ביד|בית דין", re.I), re.compile("mehadrin|מהדרין", re.I)


def split_status(text):
    """(the seal's own wording, product-status wording found in it)"""
    text, found = re.sub("[\u0591-\u05c7]", "", str(text or "")), []
    for rx in STATUS_WORDS:
        text = rx.sub(lambda m: found.append(m[0].strip()) or " ", text)
    words = text.split()
    if len(words) > 1:
        # "DE" is dairy equipment and "M" is meat, but not in "Beth Din de Lyon", "Grand Rabbinat de" or "Rabbi M Cohen".
        last = lambda i: i == len(words) - 1 or norm(words[i + 1]) in PLAIN
        code = lambda i: last(i) and not re.fullmatch("din|dein|rabb.*|consistoire|communaute|controle|surveillance", norm(words[i - 1]) if i else "")
        keep = [w for i, w in enumerate(words) if not re.fullmatch("P|D|DP|D-P" + "|DE|M" * code(i), w, re.I)]
        if keep:
            found += [w.upper() for w in words if w not in keep]
            words = keep
    return " ".join(words).strip(" -–—,;:|/"), found


# Outlines that look alike in print; the ones in DISTINCT are part of what the seal is.
CLASS = {"double-circle": "circle", "square": "box"}
PLAIN = {"kosher", "koser", "כשר"}      # printed around any seal
DISTINCT = {"triangle", "star5", "star6", "heart", "map", "diamond", "scroll"}


def outline(r):
    if r["shape"] == "star":
        return "star%s" % r["star_points"]
    return CLASS.get(r["shape"], r["shape"])


class Catalog:
    def __init__(self, folder=None):
        self.folder = Path(folder or Path(__file__).resolve().parents[2])
        self._files, self._unpacked = {}, None
        info, words = self.load("agencies"), self.load("words")
        self.info, self.sentences, self.caveats = info, words["sentences"], words["caveats"]
        self.agencies = {a["id"]: a for a in info["agencies"]}
        self.generic = set(words["generic"]) | set(words["genericHebrew"]) | UNDER | {
            "בדצ", "ובהשגחת", "ירושלם", "קהלת", "וקהלת", "שליטא", "זצל", "זצוקל", "זל", "הגאון", "הרהג", "בראשות", "מיסודו", "יצו", "יעא", "מוהרר", "מהורר", "מוהר", "מהור"}      # other spellings, and what is said of any rabbi
        self.titles = {fold(w) for w in self.generic} - NAMING | {fold(w) for w in (
            "bdz badatz tzedek tzedeck zedek zedeck tsedek hatzedek rav dayan rabbinic harabonim harabanim harabbonim horabonim horabbonim rabbonim mehadrine lemehadrin hamehadrin min "
            "בד ביד בידצ בדצ הבדצ הצדק הבית המהדרין מן השגחה ההשגחה של הועד וועד הרבנים כשרה").split()}
        self.lookalikes = self.load("lookalikes")
        self.rabbinates = Rabbinates(self.load("israel"))
        self.by_picture = {code: a["id"] for a in info["agencies"] for code in a["pictures"]}
        self.phrases, self.words_of, self.common, self.codes = {}, {}, [], {}
        for a in info["agencies"]:
            key = a["id"]
            mine = self.words_of.setdefault(key, set())
            loose = a.get("loose", {})
            for name in a["names"] + list(loose):
                n = norm(name)
                telling = self.telling(n)
                mine.update(telling)
                if telling == [n] and 3 <= len(n) <= 5 and not HEBREW.search(n):
                    self.codes.setdefault(n, []).append(key)
                doubt = tuple(loose[name]) if name in loose else None
                short = norm(split_status(name)[0])     # a seal is read without its product wording: a hint, no more
                for n, doubt in [(n, doubt)] + [(short, doubt or ())] * (short != n and " " in short):
                    telling = self.telling(n)
                    entry = (" ".join(fold(t) for t in n.split()), key, frozenset(telling), doubt)
                    if telling and (" " in n or len(telling[0]) >= 6):
                        self.phrases.setdefault(telling[0], []).append(entry)
                    elif n and re.search("[a-z]{2}|[\u05d0-\u05ea]{2}", n):
                        self.common.append(entry)       # "Orthodox Union", "UMK": only common words, or only letters

        self.holders = Counter(w for mine in self.words_of.values() for w in mine)      # how many agencies have each word in their names
        self.seals, self.lettering, self._twins, self._lines, self._capitals, self._printed = [], {}, {}, {}, None, None
        for s in self.load("real-seals"):
            words = self.wording(s)
            self.seals.append(dict(s, words=words, telling=set(self.telling(" ".join(norm(s[k]) for k in ("name", "hebrew"))))))
            self.lettering.setdefault(s["letters"], []).append(self.seals[-1])

    def picture(self, code):
        """Where a seal picture is on this disk. The .skill file holds them all in one file, so there each is first written to a new folder."""
        path = self.folder / "seals" / (code + ".webp")
        if path.is_file():
            return path
        self._unpacked = self._unpacked or Path(tempfile.mkdtemp(prefix="kosher-seals-"))
        path = self._unpacked / (code + ".webp")
        if not path.is_file():
            path.write_bytes(base64.b64decode(self.load("seal-pictures")[code]))
        return path

    def looks(self, key):
        """The pictures to hold against a photo: the agency's first three, and one of each other entry it is listed under."""
        return self.agencies[key]["pictures"][:self.agencies[key].get("looks", 3)]

    @staticmethod
    def wording(r):
        """The folded words printed on a seal, by script. Bare numbers are plant or product codes."""
        words = {fold(t) for t in norm(r["name"] + " " + r["hebrew"]).split() if len(t) > 1 and not t.isdigit()}
        return {"he": {w for w in words if HEBREW.search(w)}, "en": {w for w in words if not HEBREW.search(w)}}

    def printed(self, r, any_letters=False):
        """Real seals this reading fits: {"named": by their wording, "bare": by letters, outline and marks, "partly": the rest}."""
        words = self.wording(r)
        said = words["he"] | words["en"]
        telling = {t for t in self.telling(norm(r["name"] + " " + r["hebrew"])) if not t.isdigit()} & said
        shape, marks = outline(r), {m for m in r["marks"] if SAME_AS_SHAPE.get(m) != SHAPES.get(r["shape"])}
        out, close = {"named": [], "bare": [], "partly": []}, {}
        mine = self.codes.get(r["letters"].lower(), ())     # "C.I.O.P." within the wording was read as the letters
        for s in [*self.lettering.get(r["letters"], ()), *(s for s in self.lettering[""] if s["id"] in mine)] if r["letters"] else self.seals:
            theirs, about = s["words"]["he"] | s["words"]["en"], self.words_of[s["id"]]
            if not r["letters"] and not telling & (s["telling"] | about):
                continue
            strange = {t for t in said if t not in theirs and t not in PLAIN and not any(near(t, w) for w in theirs)}
            if any(len(t) > 2 for t in strange & telling - about):
                continue                        # it names something this seal does not
            line, extra = outline(s), marks - set(s["marks"])
            same = shape == line or {shape, line} == {"none", "other"} and len(r["letters"]) != 1
            loose = same or "other" in (shape, line) or not {shape, line} & DISTINCT
            here = lambda script: [w for w in s["words"][script] if any(near(w, t) for t in words[script])]
            most = lambda some, all_: bool(all_) and len(some) >= .75 * len(all_)
            full = any(most(here(x), s["words"][x]) and most(set(here(x)) & s["telling"], s["words"][x] & s["telling"]) for x in ("he", "en"))
            if telling and full and loose and not extra and not strange and (any_letters or r["letters"] == s["letters"] or s["id"] in mine):
                kind = "named"
            elif not telling and not s["telling"] and same and marks == set(s["marks"]) and r["letters"] == s["letters"]:
                kind = "bare"
            elif loose:
                kind = "partly"
            else:
                continue
            if s["id"] not in out[kind]:
                out[kind].append(s["id"])
            if kind == "partly":                # the nearest first: the same words, the same outline, a mark that both have
                close[s["id"]] = min(close.get(s["id"], (9,)), (len(strange), bool(said) != bool(theirs) or said != theirs and not telling, shape != line,
                                                                         not marks & set(s["marks"])))
            if kind == "bare" and s.get("sure") and said == theirs:
                out.setdefault("sure", []).append(s["id"])
        out["partly"].sort(key=close.get)
        if len(said) > 3 and out["partly"] and not close[out["partly"][0]][0]:      # one has every word that was read: not the others
            out["partly"] = [k for k in out["partly"] if not close[k][0]]
        return out

    def drawn(self, key, r):
        """Whether the agency's seal is ever printed in an outline like the one that was read (COR is never in a heart)."""
        if key not in self._lines:
            self._lines[key] = {(s["letters"], outline(s)) for s in self.seals if s["id"] == key and s["letters"]}
        lines, shape = self._lines[key], outline(r)
        lines = {o for letters, o in lines if letters == r["letters"]} or {o for _, o in lines}
        return not lines or any(shape == o or "other" in (shape, o) or not {shape, o} & DISTINCT for o in lines)

    def twins(self, key):
        """Agencies whose printed seal has the very same wording as this one's."""
        if key not in self._twins:
            text = lambda s: (s["letters"], s["name"], s["hebrew"])
            mine = {text(s) for s in self.seals if s["id"] == key and s["telling"]}
            self._twins[key] = {s["id"] for s in self.seals if s["id"] != key and text(s) in mine
                                and self.agencies[s["id"]]["status"] == self.agencies[key]["status"]}
        return self._twins[key]

    def load(self, name):
        if name not in self._files:
            self._files[name] = json.loads((self.folder / "data" / (name + ".json")).read_text("utf-8"))
        return self._files[name]

    def lists(self):
        """Every list with who is on it: {agency id: what the list says of its scope, or ""}."""
        for x in self.load("lists"):
            yield dict(x, who=x.get("who") or {k: "" for k, a in self.agencies.items() if a["status"] in x["status"]})

    def lists_of(self, key):
        """The lists an agency is on, and those it is not on. Lists differ in weight, so each is named."""
        on, off = [], []
        for x in self.load("lists"):
            if "status" in x:
                on += [x["short"]] if x["id"] != "unknown" and self.agencies[key]["status"] in x["status"] else []
            else:
                scope = x["who"].get(key)
                (off if scope is None else on).append(x["short"] + (" (%s)" % scope if scope else ""))
        return {"on_lists": on, "not_on_lists": off}

    def elsewhere(self, key, name):
        """For an agency with another ruling than "recommended": the lists that do have it, in sentences. None of them changes the ruling."""
        on = {x["id"]: (x["short"], x["who"][key]) for x in self.load("lists") if key in x.get("who", {})}
        out = []
        by = [short for k, (short, _) in on.items() if k not in ("crc", "group", "kosharot", "ako") and not k.startswith("chief")]
        if by:
            out.append("%s approve%s %s; that does not change the answer above." % (" and ".join(by), "" if len(by) > 1 else "s", name))
        if "chief2026" in on:
            limit = [x for x in on["chief2026"][1].split("; ") if x and not x.startswith("as ")]
            out.append("The Chief Rabbinate of Israel does recognize %s for import (Aug 2026 list%s). That is import recognition, not a recommendation."
                       % (name, ": " + limit[0] if limit else ""))
        elif "chief2017" in on:
            out.append("The Chief Rabbinate of Israel had %s on its 2017 import list, and not on the Aug 2026 one. That was import recognition, not a recommendation." % name)
        if "ako" in on:
            out.append("%s is an AKO member; membership is not a recommendation." % (name[0].upper() + name[1:]))
        return " ".join(out)

    def recommended_by(self, key):
        """Who stands behind a "Recommended", in words, and the direct links to their lists. Only links for an agency that is on
        nothing but the import list. Membership is no approval."""
        by, imports, links, beef = [], [], [], []
        for x in self.load("lists"):
            if "who" not in x or key not in x["who"] or x["id"] == "ako":
                continue
            if x["id"] == "group":
                by.append("a ruling on record (there is no public list)")
            elif x["id"].startswith("chief"):
                imports.append(x["who"][key])
            else:
                (beef if "beef only" in x["who"][key] else by).append(x["short"] + (" (%s)" % x["who"][key] if x["who"][key] else ""))
            link = x.get("links", {}).get(key) or x.get("link")
            if link and not x.get("link_gone"):
                links.append({"list": x["short"], "link": link})
        recognized = "recognized for import by the Chief Rabbinate of Israel" + "".join(" (%s)" % s for s in imports[:1] if s)
        by, beef = (by, beef) if by else (beef, [])
        text = "Recommended by: " + ", ".join(by) + "." + "".join(" Also on this list: %s." % b for b in beef) + (" Also %s." % recognized if imports else "")
        return {**({"recommended_by": text} if by else {}), **({"ask_link": "Do you want a link directly to the list%s?" % ("s" if len(links) > 1 else ""),
                                            "list_links": links} if links else {})}

    def telling(self, normed):
        """The folded words that can tell one agency from another ("kosher" and "rabbi" cannot)."""
        return [fold(t) for t in normed.split() if len(t) > 1 and t not in self.generic and not RUSSIAN.match(t)]

    def only_titles(self, text):
        """Is this only what many have? "Badatz" is a court (beis din tzedek) and "mehadrin" a level: neither is a name."""
        words = [fold(w) for w in norm(text).split()]
        return bool(words) and all(w in self.titles for w in words)

    def standing(self, key, line):
        """Those of this agency's names that stand in the line, each as its words."""
        printed = " %s " % " ".join(fold(w) for w in norm(line).split())
        names = [[fold(w) for w in norm(n).split()] for n in [*self.agencies[key]["names"], *self.agencies[key].get("loose", {})]]
        return [n for n in names if " %s " % " ".join(n) in printed]

    def by_title(self, key, line):
        """Does only such a title of this agency stand in the line? "with name": the title, and beside it the name that tells whose it is."""
        standing, words = self.standing(key, line), {fold(w) for w in norm(line).split()}
        if not standing or not all(set(n) <= self.titles for n in standing):
            return ""
        names = [[fold(w) for w in norm(n).split()] for n in [*self.agencies[key]["names"], *self.agencies[key].get("loose", {})]]
        return "with name" if any(0 < len(set(n) - self.titles) and set(n) - self.titles <= words for n in names) else "alone"

    def named(self, wording, mehadrin=None):
        """{agency id: (other agencies the wording may mean, is this name doubtful by itself)}. Exact names only.
        Not doubtful but None for a local rabbinate of Israel: what else is printed there does not make it anyone else's."""
        found = self.named_in(norm(wording))
        others = {k: v for k, v in found.items() if k not in self.rabbinates.ids}
        by_office, by_rabbi = self.rabbinates.find(wording)
        places = by_office or ([] if others else by_rabbi)
        if not places:
            return found
        for key in places:                      # "Badatz BeHiddur HaKashrut, Rabbinate of Netanya" has its own entry
            if not any(words <= self.words_of[k] for k in others for words in self.rabbinates.words[key]):
                others[self.rabbinates.level(key, wording, mehadrin)] = ([], None)
        return others

    def named_in(self, n):
        if n in ("חתם סופר", "chatam sofer", "chasam sofer"):
            return {}
        folded, telling_words = " %s " % " ".join(fold(t) for t in n.split()), self.telling(n)
        words = set(telling_words)
        hits = {h for t in words for h in self.phrases.get(t, ()) if " %s " % h[0] in folded}
        for h in self.common:                       # a short code counts only when it is all there is
            if folded.strip() == h[0] or (" " in h[0] and " %s " % h[0] in folded):
                if h[2] or h[3] is None or not {w for w in words if not IDLE.fullmatch(w)} - self.words_of[h[1]]:
                    hits.add(h)                     # "Beth Din" is short for one in Nice, but not in "London Beth Din"
        # A name inside another agency's longer printed name does not count.
        hits = [h for h in hits if not any(o[1] != h[1] and o[0] != h[0] and " %s " % h[0] in " %s " % o[0] for o in hits)]
        # Always in the same order. Of two spellings alike, the one with a doubt, then the one with the fewest telling words.
        hits.sort(key=lambda h: (-len(h[0]), h[3] is None, len(h[2]), h[1], sorted(h[2]), h[3] or ()))
        found = {}
        for key in dict.fromkeys(h[1] for h in hits):
            mine = [h for h in hits if h[1] == key]
            first = mine[0]
            if first[3] == ():                      # only a hint: a whole name that says as much is better
                first = next((h for h in mine if h[3] is None and h[2] >= first[2]), first)
            name, _, telling, confused = first
            alike = {w for h in mine if h[0] == name for w in h[2]}     # "Rabinate" is its own spelling of Rabbinate
            others, more = list(confused or []), sorted(w for w in words - telling - alike if not IDLE.fullmatch(w))
            if more:                                # more is printed than this name: it may be another agency's
                others += [k for k, theirs in self.words_of.items() if k != key and telling and telling <= theirs]
                codes = [w for w in more if w not in PLACES]
                others += [k for w in codes for k in self.codes.get(w, []) if k != key]
                letters = [w.upper() for w in codes if w not in self.words_of[key] and w.upper() in self.lookalikes]
                others += [k for w in letters if key not in self.family(w) for k in self.family(w)]
            weak = not telling or all(len(w) <= 2 for w in name.split())    # "Kosher Supervision", "K-IT"
            found[key] = (list(dict.fromkeys(others)), confused is not None or bool(more) and weak)
        # "The Chief Rabbinate of Israel" beside a named badatz is its approval line, not the certifier.
        if len(found) > 1:
            found.pop("chief-rabbinate-of-israel", None)
        return found

    def printed_in(self, line):
        """The agencies whose real seal has its wording in this line: {agency id: those words}."""
        core = lambda text: [w for w in map(fold, norm(text).split()) if w not in SAID_OF_ANY]
        within = lambda few, many: any(many[i:i + len(few)] == few for i in range(len(many) - len(few) + 1))
        if self._printed is None:
            places = {w for a in self.agencies.values() for w in core(a.get("place") or "")} | {"united", "states"}
            tells = lambda words, text: set(words) & (set(self.telling(norm(text))) - places | OFFICES)
            self._printed = [(s["id"], core(s[k])) for s in self.seals for k in ("name", "hebrew") if s[k] and tells(core(s[k]), s[k])]
        said, out = core(line), {}
        for key, words in self._printed:
            if len(words) > 1 and (sorted(words) == sorted(said) or (len(words) > 2 or set(words) & OFFICES) and within(words, said)):
                out[key] = max(out.get(key, []), words, key=len)
        return {k: words for k, words in out.items() if len(words) == max(map(len, out.values()))}

    def strangers(self, key, wording):
        """Other agencies that words beyond this one's name point to (at least two of their telling words)."""
        stray = set(self.telling(norm(wording))) - self.words_of[key]
        return [k for k, theirs in self.words_of.items() if k != key and len(stray & theirs) >= 2] if len(stray) > 1 else []

    def town(self, key):
        return set(self.telling(norm(str(self.agencies[key].get("place") or ""))))

    def own_words(self, key):
        """The telling words of its names, and those of its place."""
        return self.words_of[key] | self.town(key)

    def foreign(self, key, wording, least=2, own=()):
        """Whether at least two telling words are printed that are not in this agency's names: maybe someone else's seal."""
        return len({w for w in self.telling(norm(wording)) if len(w) >= 3 and not w.isdigit() and not IDLE.fullmatch(w)} - self.words_of[key] - set(own)) >= least

    def outlined(self, shape, star_points, marks):
        """Agencies that a telling outline (triangle, star, map, scroll) can stand for; None for other outlines."""
        cell = {"triangle": "triangle", "star": "star%s" % star_points}.get(shape)
        marks = [m for m in marks if m in ("usa-map", "peru-map", "scroll")]
        if not cell and not marks:
            return None
        ids = set()
        for table in self.lookalikes.values():
            plain = set(table["none"]["bodies"])
            for part in ([table[cell]] if cell in table else []) + [
                    c.get("marks", {}).get(m, {"bodies": []}) for m in marks for c in table.values()]:
                ids.update(b for b in part["bodies"] if b not in plain)
        return ids

    def resembling(self, wording, limit=8):
        """Agencies sharing at least two telling words with the wording, allowing one wrong letter in each."""
        words = set(self.telling(norm(wording)))
        if len(words) < 2:
            return []
        scored = []
        for key, mine in self.words_of.items():
            shared = [w for w in words if w in mine or any(near(w, m) for m in mine)]
            if len(shared) >= 2 and any(self.holders[w] <= 3 for w in shared):      # not only Yosef and Yitzchok
                scored.append((-len(shared), len(mine), key))
        return [key for *_, key in sorted(scored)[:limit]]

    def carriers(self, code):
        """The agencies whose name, seal or description holds these letters, for a question without a photo."""
        for end in ("", "DE", "D", "P", "M"):       # "OUD" is the OU with a D beside it
            base = code[:len(code) - len(end)] if code.endswith(end) else ""
            if end and len(base) < 2:
                continue
            real = {r["id"] for r in self.load("real-seals") if r["letters"] == base}
            said = {k for k, a in self.agencies.items() if any(
                base in s.replace("-", "").replace(".", "") or base in s.upper().split() for s in [a["name"], *a["names"], a["card"].get("symbol", "")])}
            hits = [k for k in self.family(base) if k in real | said]
            if hits:
                return hits
        return self.family(code)

    def goes_by(self, key, code):
        """Whether the agency itself uses these letters, in its name or on its seal."""
        named = [self.agencies[key]["name"], *self.agencies[key]["names"]]
        return any(code in re.split("[^A-Z]+", n.upper()) for n in named) or any(s["id"] == key for s in self.lettering.get(code, ()))

    def is_called(self, key, code):
        """Whether the letters are its name or start one, or stand alone in brackets in one: a town's or a school's letters are not."""
        return any(re.search(r"^%s\b|\(%s\)" % (code, code), re.sub(r"[.-]", "", n), re.I) for n in [self.agencies[key]["name"], *self.agencies[key]["names"]])

    def owners(self, code):
        """Every agency that uses these letters, whichever record says so: the look-alike table, its names or its printed seal."""
        if self._capitals is None:
            self._capitals = {}
            for key, a in self.agencies.items():
                for n in {a["name"], *a["names"]}:
                    for word in re.findall(r"(?<![A-Za-z'&-])[A-Z]{2,6}(?![A-Za-z'&-])", n) if n.upper() != n or n.isalpha() else ():
                        self._capitals.setdefault(word, {})[key] = 1
        return [k for k in dict.fromkeys([*self.family(code), *self.codes.get(code.lower(), []), *(s["id"] for s in self.lettering.get(code, ())), *self._capitals.get(code, ())])
                if self.goes_by(k, code)]

    def same_frame(self, key, r):
        """Whether the agency prints these letters in this very outline, with nothing drawn beside them."""
        return bool(r["letters"]) and r["shape"] not in ("none", "other") and any(s["id"] == key and s["shape"] == r["shape"] and set(s["marks"]) <= ({"ribbon"} if r["shape"] == "rosette" else set()) for s in self.lettering.get(r["letters"], ()))

    def family(self, code):
        """Every agency the letters can stand for, in any shape, the most usual first."""
        count = {}
        for cell in self.lookalikes.get(code, {}).values():
            for part in [cell, *cell.get("marks", {}).values()]:
                for b in part["bodies"]:
                    count[b] = count.get(b, 0) + 1
        return sorted(count, key=lambda b: -count[b])

    def lettered(self, code, shape, star_points, marks):
        """(certain, agency ids) for the letters inside an outline with marks."""
        table = self.lookalikes.get(code)
        if not table:
            return False, []
        shape = SHAPES.get(shape, "other")
        sure = True
        if shape == "star":
            cells = [table["star%s" % star_points]] if star_points in (5, 6) else [table["star5"], table["star6"]]
        else:
            cells = [table["none" if shape == "other" else shape]]
            sure = shape != "other" and star_points in (0, None)
        sure = sure and len(cells) == 1
        ids = []
        marks = [m for m in marks if SAME_AS_SHAPE.get(m) != shape]
        for cell in cells:
            seen = []
            for m in marks:
                changed = cell.get("marks", {}).get(m)
                if changed:
                    seen.append(changed)
                elif not cell.get("marksChecked") or m not in MARKS or m == "other":
                    sure = False
            parts = seen or [cell]
            if len({tuple(p["bodies"]) for p in parts}) > 1:
                sure = False
            sure = sure and all(p["sure"] for p in parts)
            ids += [b for p in parts for b in p["bodies"]]
        ids = list(dict.fromkeys(ids))
        if ids == ["plain-k"] and (marks or shape in ("hexagon", "shield", "rosette", "globe")):
            sure = False                        # a K with something drawn beside or around it is no bare K
        if shape == "oval" and set(ids) <= {"plain-k"}:       # a ring looks oval on a curved package
            sure, ids = False, [*table["circle-single-ring"]["bodies"], *ids]
        return sure and len(ids) == 1, ids
