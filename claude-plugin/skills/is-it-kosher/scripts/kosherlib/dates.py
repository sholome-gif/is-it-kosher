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


def age_label(then, now):
    d = age_days(then, now)
    return "" if d is None else "today" if d == 0 else "1 day ago" if d == 1 else "%d days ago" % d
