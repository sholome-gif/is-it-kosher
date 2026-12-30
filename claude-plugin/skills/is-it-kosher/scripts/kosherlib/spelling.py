"""One spelling for the many ways in which a name is printed."""
import re
import unicodedata

HEBREW = re.compile("[\u0590-\u05ff]")
FINALS = str.maketrans("ךםןףץ", "כמנפצ")


def norm(s):
    s = "".join(c for c in unicodedata.normalize("NFKD", str(s or "").lower()) if not "\u0300" <= c <= "\u036f")
    s = re.sub("[\u0591-\u05c7]", "", s.replace("\u05be", " "))
    s = re.sub("[\"״׳'’`]", "", s)
    s = re.sub("(?<![א-ת])([ובלמ]*)הרהר(?![א-ת])", r"\1הרבנות הראשית", s)            # הרה״ר
    s = " ".join(re.sub("[^a-z0-9\u0590-\u05ff\u0400-\u04ff]+", " ", s).split())
    s = re.sub(r"\bb d z\b", "bdz", re.sub(r"\bb[ae]? ?da(?:t[sz]{1,2}|z)\b", "badatz", s))
    s = re.sub("(?<![א-ת])([ובלמה]?)חתס(?![א-ת])", r"\1חתם סופר", s)
    return re.sub("(?<=חתם סופר )(פת|בב)(?![א-ת])", lambda m: {"פת": "פתח תקווה", "בב": "בני ברק"}[m[0]], s)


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
