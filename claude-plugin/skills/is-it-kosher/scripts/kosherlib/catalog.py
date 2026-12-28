"""The bundled agencies, and finding which of them a seal reading could be."""
import json
import re
import unicodedata
from pathlib import Path

HEBREW = re.compile("[\u0590-\u05ff]")
FINALS = str.maketrans("ךםןףץ", "כמנפצ")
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


def norm(s):
    s = "".join(c for c in unicodedata.normalize("NFKD", str(s or "").lower()) if not "\u0300" <= c <= "\u036f")
    s = re.sub("[\u0591-\u05c7]", "", s.replace("\u05be", " "))
    s = re.sub("[\"״׳'’`]", "", s)
    return " ".join(re.sub("[^a-z0-9\u0590-\u05ff]+", " ", s).split())


def fold(t):
    """One spelling for the usual ways of writing the same word (Yosef/Yossef, הרבנות/רבנות)."""
    if HEBREW.search(t):
        if len(t) >= 4 and t.startswith("ה"):
            t = t[1:]
        return re.sub(r"(.)\1+", r"\1", t.translate(FINALS))
    if len(t) <= 3:
        return t
    for a, b in (("ch", "h"), ("kh", "h"), ("tz", "ts"), ("sh", "s"), ("ph", "f"), ("y", "i")):
        t = t.replace(a, b)
    if len(t) > 4:                              # KSSA is not a way to write KSA
        t = re.sub(r"([bcdfgklmnprstz])\1+", r"\1", t)
    return re.sub("h$", "", t)


def near(a, b):
    """The same word but for one letter."""
    if a == b:
        return True
    if min(len(a), len(b)) < (4 if HEBREW.search(a) else 6) or abs(len(a) - len(b)) > 1:
        return False
    i = 0
    while i < min(len(a), len(b)) and a[i] == b[i]:
        i += 1
    return a[i + 1:] == b[i + 1:] or a[i + 1:] == b[i:] or a[i:] == b[i + 1:]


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
        self._files = {}
        info, words = self.load("agencies"), self.load("words")
        self.info, self.sentences, self.caveats = info, words["sentences"], words["caveats"]
        self.agencies = {a["id"]: a for a in info["agencies"]}
        self.generic = set(words["generic"]) | set(words["genericHebrew"])
        self.lookalikes = self.load("lookalikes")
        # Some seals are listed under two names. The first name answers for the seal.
        self.same_seal = {a["id"]: a["same_seal"] for a in info["agencies"] if "same_seal" in a}
        self.by_picture = {code: self.same_seal.get(a["id"], a["id"]) for a in info["agencies"] for code in a["pictures"]}
        self.phrases, self.words_of, self.common, self.codes = {}, {}, [], {}
        for a in info["agencies"]:
            key = self.same_seal.get(a["id"], a["id"])
            mine = self.words_of.setdefault(key, set())
            loose = a.get("loose", {})
            for name in a["names"] + list(loose):
                n = norm(name)
                telling = self.telling(n)
                mine.update(telling)
                if telling == [n] and 3 <= len(n) <= 5 and not HEBREW.search(n):
                    self.codes.setdefault(n, []).append(key)
                folded = " ".join(fold(t) for t in n.split())
                entry = (folded, key, frozenset(telling), tuple(self.same_seal.get(k, k) for k in loose[name]) if name in loose else None)
                if telling and (" " in n or len(telling[0]) >= 6):
                    self.phrases.setdefault(telling[0], []).append(entry)
                elif n and re.search("[a-z]{2}|[\u05d0-\u05ea]{2}", n):
                    self.common.append(entry)       # "Orthodox Union", "UMK": only common words, or only letters

        self.seals, self.lettering, self._twins, self._lines = [], {}, {}, {}
        for s in self.load("real-seals"):
            words = self.wording(s)
            self.seals.append(dict(s, words=words, telling=set(self.telling(" ".join(norm(s[k]) for k in ("name", "hebrew"))))))
            self.lettering.setdefault(s["letters"], []).append(self.seals[-1])

    @staticmethod
    def wording(r):
        """The folded words printed on a seal, by script. Bare numbers are plant or product codes."""
        words = {fold(t) for t in norm(r["name"] + " " + r["hebrew"]).split() if len(t) > 1 and not t.isdigit()}
        return {"he": {w for w in words if HEBREW.search(w)}, "en": {w for w in words if not HEBREW.search(w)}}

    def printed(self, r):
        """Real seals this reading fits: {"named": by their wording, "bare": by letters, outline and marks, "partly": the rest}."""
        words = self.wording(r)
        said = words["he"] | words["en"]
        telling = {t for t in self.telling(norm(r["name"] + " " + r["hebrew"])) if not t.isdigit()} & said
        shape, marks = outline(r), {m for m in r["marks"] if SAME_AS_SHAPE.get(m) != SHAPES.get(r["shape"])}
        out, close = {"named": [], "bare": [], "partly": []}, {}
        for s in self.lettering.get(r["letters"], ()) if r["letters"] else self.seals:
            theirs, about = s["words"]["he"] | s["words"]["en"], self.words_of[s["id"]]
            if not r["letters"] and not telling & (s["telling"] | about):
                continue
            strange = {t for t in said if t not in theirs and t not in PLAIN and not any(near(t, w) for w in theirs)}
            if strange & telling - about:
                continue                        # it names something this seal does not
            line, extra = outline(s), marks - set(s["marks"])
            same = shape == line or {shape, line} == {"none", "other"} and len(r["letters"]) != 1
            loose = same or "other" in (shape, line) or not {shape, line} & DISTINCT
            here = lambda script: [w for w in s["words"][script] if any(near(w, t) for t in words[script])]
            most = lambda some, all_: bool(all_) and len(some) >= .75 * len(all_)
            full = any(most(here(x), s["words"][x]) and most(set(here(x)) & s["telling"], s["words"][x] & s["telling"]) for x in ("he", "en"))
            if telling and full and loose and not extra and not strange and r["letters"] == s["letters"]:
                kind = "named"
            elif not telling and not s["telling"] and same and marks == set(s["marks"]):
                kind = "bare"
            elif loose:
                kind = "partly"
            else:
                continue
            if s["id"] not in out[kind]:
                out[kind].append(s["id"])
            if kind == "partly":                # the nearest first: the same words, then the same outline
                close[s["id"]] = min(close.get(s["id"], (9,)), (bool(said) != bool(theirs) or said != theirs and not telling, shape != line))
            if kind == "bare" and s.get("sure") and said == theirs:
                out.setdefault("sure", []).append(s["id"])
        out["partly"].sort(key=close.get)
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

    def other_name(self, key):
        """(the entry that speaks for this seal, its other names). Two rulings that disagree both stay in view."""
        if self.agencies[key].get("disputed"):
            return key, [self.agencies[self.agencies[key]["disputed"]]["name"]]
        first = self.same_seal.get(key, key)
        return first, [self.agencies[k]["name"] for k, f in self.same_seal.items() if f == first]

    def status(self, key):
        """The ruling on an agency's seal. Two names for one seal can carry rulings that disagree."""
        return "conflicting" if self.agencies[key].get("disputed") else self.agencies[key]["status"]

    def lists_of(self, key):
        """The lists an agency is on, and those it is not on. Lists differ in weight, so each is named."""
        on, off, keys = [], [], [k for k in (key, self.agencies[key].get("disputed")) if k]
        for x in self.load("lists"):
            if "status" in x:
                on += [x["short"]] if x["id"] != "unknown" and any(self.agencies[k]["status"] in x["status"] for k in keys) else []
            else:
                scope = next((x["who"][k] for k in keys if k in x["who"]), None)
                (off if scope is None else on).append(x["short"] + (" (%s)" % scope if scope else ""))
        return {"on_lists": on, "not_on_lists": off}

    def recommended_by(self, key):
        """Who stands behind a "Recommended", in words, and the direct links to their lists.
        Membership is no approval, and an import list is named as what it is."""
        by, imports, links = [], False, []
        for x in self.load("lists"):
            if "who" not in x or key not in x["who"] or x["id"] == "ako":
                continue
            if x["id"] == "group":
                by.append("a ruling on record (there is no public list)")
            elif x["id"].startswith("chief"):
                imports = True
            else:
                by.append(x["short"] + (" (%s)" % x["who"][key] if x["who"][key] else ""))
            link = x.get("links", {}).get(key) or x.get("link")
            if link and not x.get("link_gone"):
                links.append({"list": x["short"], "link": link})
        recognized = "recognized for import by the Chief Rabbinate of Israel"
        if by:
            text = "Recommended by: " + ", ".join(by) + "." + (" Also %s." % recognized if imports else "")
        elif imports:
            text = "R" + recognized[1:] + ". That import list is the only approval here; no other list in this plugin recommends it. " \
                   "Some rabbinic authorities do not rely on this list."
        else:
            return {}
        return {"recommended_by": text, **({"ask_link": "Do you want a link directly to the list%s?" % ("s" if len(links) > 1 else ""),
                                            "list_links": links} if links else {})}

    def telling(self, normed):
        """The folded words that can tell one agency from another ("kosher" and "rabbi" cannot)."""
        return [fold(t) for t in normed.split() if len(t) > 1 and t not in self.generic]

    def named(self, wording):
        """{agency id: (other agencies the wording may mean, is this name doubtful by itself)}. Exact names only."""
        n = norm(wording)
        if n in ("חתם סופר", "chatam sofer", "chasam sofer"):
            return {}
        folded, telling_words = " %s " % " ".join(fold(t) for t in n.split()), self.telling(n)
        words = set(telling_words)
        hits = {h for t in words for h in self.phrases.get(t, ()) if " %s " % h[0] in folded}
        for h in self.common:                       # a short code counts only when it is all there is
            if folded.strip() == h[0] or (" " in h[0] and " %s " % h[0] in folded):
                hits.add(h)
        # A name inside another agency's longer printed name does not count.
        hits = [h for h in hits if not any(o[1] != h[1] and o[0] != h[0] and " %s " % h[0] in " %s " % o[0] for o in hits)]
        found = {}
        for key in dict.fromkeys(h[1] for h in hits):
            _, _, telling, confused = max((h for h in hits if h[1] == key), key=lambda h: (len(h[0]), h[3] is not None))
            others = list(confused or [])
            if len(telling_words) != len(telling):  # more is printed than this name: it may be another agency's
                others += [k for k, theirs in self.words_of.items() if k != key and telling and telling <= theirs]
                others += [k for w in words - telling for k in self.codes.get(w, []) if k != key]
            found[key] = (list(dict.fromkeys(others)), confused is not None)
        # "The Chief Rabbinate of Israel" beside a named badatz is its approval line, not the certifier.
        if len(found) > 1:
            found.pop("chief-rabbinate-of-israel", None)
        return found

    def strangers(self, key, wording):
        """Other agencies that words beyond this one's name point to (at least two of their telling words)."""
        stray = set(self.telling(norm(wording))) - self.words_of[key]
        return [k for k, theirs in self.words_of.items() if k != key and len(stray & theirs) >= 2] if len(stray) > 1 else []

    def foreign(self, key, wording):
        """Whether at least two telling words are printed that are not in this agency's names: maybe someone else's seal."""
        return len({w for w in self.telling(norm(wording)) if len(w) >= 3 and not w.isdigit()} - self.words_of[key]) >= 2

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
            shared = sum(1 for w in words if w in mine or any(near(w, m) for m in mine))
            if shared >= 2:
                scored.append((-shared, len(mine), key))
        return [key for *_, key in sorted(scored)[:limit]]

    def carriers(self, code):
        """The agencies whose name, seal or description holds these letters, for a question without a photo."""
        for end in ("", "DE", "D", "P", "M"):       # "OUD" is the OU with a D beside it
            base = code[:len(code) - len(end)] if code.endswith(end) else ""
            if end and len(base) < 2:
                continue
            real = {self.same_seal.get(r["id"], r["id"]) for r in self.load("real-seals") if r["letters"] == base}
            said = {self.same_seal.get(k, k) for k, a in self.agencies.items() if any(
                base in s.replace("-", "").replace(".", "") or base in s.upper().split() for s in [a["name"], *a["names"], a["card"].get("symbol", "")])}
            hits = [k for k in self.family(base) if k in real | said]
            if hits:
                return hits
        return self.family(code)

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
        return sure and len(ids) == 1, ids
