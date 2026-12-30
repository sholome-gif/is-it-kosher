"""Dates written YYYY-MM-DD. A date that cannot be read never counts as current."""
import re
from datetime import date


def parse(text):
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", str(text or ""), re.A)
    if not m:
        return None
    try:
        return date(int(m[1]), int(m[2]), int(m[3]))
    except ValueError:
        return None


def today():
    return date.today().isoformat()


def expired(until, now):
    """True when a dated list is past its date, or when either date cannot be read."""
    if not until:
        return False
    if not parse(until) or not parse(now):
        return True
    return now > until


def age_days(then, now):
    a, b = parse(then), parse(now)
    if not a or not b or b < a:
        return None
    return (b - a).days


# Without its marks a year can be a word: תשעה is "nine".
HEBREW_YEAR = r"(?:ה-?)?['׳]?(תש(?:[כלמנסעפצ]?[\"״'׳]{1,2}[א-ט]|[\"״'׳]{1,2}[ךכלמנסעףפץצ])|(?<=ה)תש[כלמנסעפצ][א-ט]?|(?<![א-ת])תש(?:[פצ][א-ט]?|ע[א-דו-ט]))(?![א-ת]|…|\.\.)"
_YEAR = r"(?:" + HEBREW_YEAR + r"|\b(20[1-4]\d|57[7-9]\d)\b(?! (?:vintage|harvest|crop))|(?<=['’])([1-4]\d)\b)"
# Words that may stand between Passover and its year. A Hebrew year may follow any, but not the year of a vintage or a crop.
_BETWEEN = (r"(?:[ ,:(–-]+(?:for|of|the|year|spring|and|all|round|only|use|pareve|parve|dairy|meat|mehadrin|d|p|no|non|without|chametz|gebrokts|kitniyo[ts]|season|edition|production|march|april|nissan|nisan|through|until|till|years|"
            r"certified by(?: the)? \w+|לשנת|לשנים|שנת|למהדרין))*")
_ANY_WORDS = r"(?:[ ,:(–-]+(?![ומבלה]{0,3}(?:בציר|יבול|מסיק|גדיד|קטיף|אסיף|רדיי?ה|תוצרת שנת|פרי(?:ות)? שנת|שביעית|שישית|שמיטה|ייצור|יצור|תאריך|vintage|harvest|crop)|ה?['׳]?תש|\d)[^\s.;·|,:()–-]+){0,9}"
_JEWISH_YEAR = r"(?:" + HEBREW_YEAR + r"|\b(57[7-9]\d)\b)"
_HARVEST = r"(?:בציר|יבול|מסיק|גדיד|קטיף|אסיף|ייצור|יצור) (?:שנת )?"
_NEXT = r"[ ,:(/'’–-]*(?:(?:and|&|et|y|to|or|и) )?ו?"
_PASSOVER_YEARS = re.compile(
    r"(?<![א-ת])(%s)?%s(?= ?[:–—-]? ?(?:(?:כשר(?:ה|ים)? )?ל?פסח|kosher for passover))|"
    r"(?:פסח|כשל[\"״'׳]{0,2}פ|\bpassover|\bpesach|\bpessa[ch]h?|\bпесах|\bou[ -]kitniyo[ts]|\bou-p\b)(?:%s(?:%s%s)+|%s[ ,:(–-]+%s|(?:[^.;·|•\n]{0,40}[.;·|•\n] ?){1,2}(?:לשנת |שנת )?%s(?= ?(?:$|[.,;·|•\n])))"
    % (_HARVEST, _JEWISH_YEAR, _BETWEEN, _NEXT, _YEAR, _ANY_WORDS, HEBREW_YEAR, _JEWISH_YEAR), re.I)
_VALUE = dict(zip("אבגדהוזחטיכלמנסעפצקרשת", [*range(1, 11), *range(20, 100, 10), 100, 200, 300, 400]), ך=20, ף=80, ץ=90)


def past_passover(text, now):
    """The Passover that a label names by its year, when that one is over ("תשפ״ו (spring 2026)"). Empty when it is still to come."""
    years = passover_years(text)
    if not years or not parse(now) or now < "%d-05-01" % max(years):        # Passover never ends later than the start of May
        return ""
    printed = years[max(years)]
    return printed if printed == str(max(years)) else "%s (spring %d)" % (printed, max(years))


def passover_years(text):
    """{2026: "תשפ״ו"}: the years that a label prints beside Passover."""
    years = {}
    for m in _PASSOVER_YEARS.finditer(text):
        for hebrew, digits, short in [] if m[1] else re.findall(_YEAR, m[0]):
            digits = digits or short and "20" + short
            year = int(digits) if digits else 5000 + sum(_VALUE.get(c, 0) for c in hebrew)
            years[year if year < 3000 else year - 3760] = hebrew or digits
    return years


def age_label(then, now):
    d = age_days(then, now)
    return "" if d is None else "today" if d == 0 else "1 day ago" if d == 1 else "%d days ago" % d
