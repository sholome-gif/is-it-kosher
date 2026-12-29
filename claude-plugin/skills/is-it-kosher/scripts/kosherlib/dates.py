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


_YEAR = (r"(?:ה?['׳]?(תש(?:[כלמנסעפצ]?[\"״'׳]{1,2}[א-ט]|[\"״'׳]{1,2}[ךכלמנסעףפץצ])|(?<=ה)תש[כלמנסעפצ][א-ט]?)(?![א-ת])|"
         r"\b(20[1-4]\d|57[7-9]\d)\b)")
_PASSOVER_YEARS = re.compile(r"(?:פסח|כשל[\"״'׳]{0,2}פ|\bpassover|\bpesach|\bpessa[ch]h?)(?:[ ,:(-]+(?:לשנת|שנת|for|of|the|year))*(?:[ ,:(/–-]*%s)+" % _YEAR, re.I)
_VALUE = dict(zip("אבגדהוזחטיכלמנסעפצקרשת", [*range(1, 11), *range(20, 100, 10), 100, 200, 300, 400]), ך=20, ף=80, ץ=90)


def past_passover(text, now):
    """The Passover that a label names by its year, when that one is over ("תשפ״ו (spring 2026)"). Empty when it is still to come."""
    years = {}
    for m in _PASSOVER_YEARS.finditer(text):
        for hebrew, digits in re.findall(_YEAR, m[0]):
            year = int(digits) if digits else 5000 + sum(_VALUE.get(c, 0) for c in hebrew)
            years[year if year < 3000 else year - 3760] = hebrew or digits
    if not years or not parse(now) or now < "%d-05-01" % max(years):        # Passover never ends later than the start of May
        return ""
    printed = years[max(years)]
    return printed if printed == str(max(years)) else "%s (spring %d)" % (printed, max(years))


def age_label(then, now):
    d = age_days(then, now)
    return "" if d is None else "today" if d == 0 else "1 day ago" if d == 1 else "%d days ago" % d
