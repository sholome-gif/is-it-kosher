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

RULES = ("NO_EVIDENCE NOT_PAREVE PAREVE DAIRY_SAID MEAT_SAID LISTED DAIRY NO_KITNIYOT NOT_PASSOVER YEAR_ONLY NO_CHAMETZ OTHER_GOODS PASSOVER_NOTE "
         "ONLY_WHEN YES_PASSOVER").split()
FILES = [ROOT / "site/app.js", ROOT / "site/netlify/functions/verdict.mjs"]


def for_the_app(part):
    assert not re.search(r"\(\?<|\(\?P|\\?[A-Z]|[א-ת]-[א-ת]", part), part      # the app cannot use these
    return json.dumps(part, ensure_ascii=False)


def block():
    out = []
    for name in RULES:
        rule = getattr(seals, name)
        out.append("  %s: %s," % (name, for_the_app(rule) if isinstance(rule, str) else "[\n    " + ",\n    ".join(map(for_the_app, rule)) + "]"))
    pairs = ["  [%s, %s]," % (for_the_app(rx), for_the_app(words)) for rx, words in seals.ONE_LANGUAGE]
    return "const LABEL_RULES = {\n%s\n};\nconst ONE_LANGUAGE = [\n%s\n];\n" % ("\n".join(out), "\n".join(pairs))


if __name__ == "__main__":
    for file in FILES:
        old = file.read_text("utf-8")
        new = re.sub(r"const LABEL_RULES = \{\n.*?\n\};\n(?:const ONE_LANGUAGE = \[\n.*?\n\];\n)?", lambda _: block(), old, count=1, flags=re.S)
        assert "const LABEL_RULES" in old
        file.write_text(new, "utf-8")
        print(file.relative_to(ROOT), "changed" if new != old else "same")
