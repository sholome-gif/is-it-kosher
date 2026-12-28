"""Copies the plugin's label rules (kosherlib/seals.py) into the web app and its server function.

    python3 tools/plugin/label_rules.py
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "claude-plugin/skills/is-it-kosher/scripts"))
from kosherlib import seals  # noqa: E402

RULES = ("NO_EVIDENCE NOT_PAREVE PAREVE DAIRY_SAID MEAT_SAID LISTED DAIRY NO_KITNIYOT NOT_PASSOVER YEAR_ONLY NO_CHAMETZ ONLY_WHEN "
         "YES_PASSOVER").split()
FILES = [ROOT / "site/app.js", ROOT / "site/netlify/functions/verdict.mjs"]


def block():
    text = lambda rule: json.dumps(rule, ensure_ascii=False)
    out = []
    for name in RULES:
        rule = getattr(seals, name)
        for part in [rule] if isinstance(rule, str) else rule:
            assert not re.search(r"\(\?<|\(\?P|\\?[A-Z]|[א-ת]-[א-ת]", part), (name, part)      # the app cannot use these
        out.append("  %s: %s," % (name, text(rule) if isinstance(rule, str) else "[\n    " + ",\n    ".join(map(text, rule)) + "]"))
    return "const LABEL_RULES = {\n%s\n};\n" % "\n".join(out)


if __name__ == "__main__":
    for file in FILES:
        old = file.read_text("utf-8")
        new = re.sub(r"const LABEL_RULES = \{\n.*?\n\};\n", lambda _: block(), old, count=1, flags=re.S)
        assert "const LABEL_RULES" in old
        file.write_text(new, "utf-8")
        print(file.relative_to(ROOT), "changed" if new != old else "same")
