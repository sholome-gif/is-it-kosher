"""The skill needs nothing but its own folder and Python: no web app, no network, no other package.

    python3 tests/plugin/test_alone.py
"""
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SKILL = ROOT / "claude-plugin/skills/is-it-kosher"
sys.path[:0] = [str(ROOT / "tools/plugin"), str(SKILL / "scripts")]
sys.dont_write_bytecode = True

import package  # noqa: E402
from kosherlib.catalog import Catalog  # noqa: E402

OFFLINE = ["unshare", "-rn"] if shutil.which("unshare") and not subprocess.run(["unshare", "-rn", "true"], capture_output=True).returncode else []
COMMANDS = ["agency star-k", "list", "list COR", "drink --brand Absolut", "slurpee --brand Fanta", "plain water", "produce broccoli", "enumber E120",
            "pas-yisroel bread --maker Kemach", "product cereal", "mark halal", "about"]


class Alone(unittest.TestCase):
    def test_runs_from_a_copy_with_no_network(self):
        with tempfile.TemporaryDirectory() as t:
            shutil.copytree(SKILL, Path(t, "copy"), ignore=shutil.ignore_patterns("__pycache__"))
            Path(t, "r.json").write_text('{"searched": true, "seals": []}')
            for c in COMMANDS + ["seal r.json"]:
                got = subprocess.run([*OFFLINE, sys.executable, "-I", "-S", "-B", "copy/scripts/kosher.py", *c.split()], cwd=t, env={"PATH": "/usr/bin:/bin"},
                                     capture_output=True, text=True)
                self.assertEqual((got.returncode, got.stderr), (0, ""), c)

    def test_the_skill_file_has_few_files_and_every_picture(self):
        with tempfile.TemporaryDirectory() as t:
            held = package.contents(SKILL, one_file=True)
            package.pack(Path(t, "a.skill"), held, "is-it-kosher")
            with zipfile.ZipFile(Path(t, "a.skill")) as z:
                z.extractall(t)
            self.assertLessEqual(len(held), package.MOST_FILES)
            packed, codes = Path(t, "is-it-kosher"), sorted(Catalog(SKILL).by_picture)
            self.assertFalse((packed / "seals").exists())
            got = subprocess.run([sys.executable, "-I", "-B", packed / "scripts/kosher.py", "picture", *codes], env={"PATH": "/usr/bin:/bin", "TMPDIR": t},
                                 capture_output=True, text=True, check=True).stdout
            shown = {p["code"]: Path(p["file"]).read_bytes() for p in json.loads(got)["pictures"]}
            self.assertEqual(shown, {c: (SKILL / "seals" / (c + ".webp")).read_bytes() for c in codes})

    def test_nothing_points_to_the_app(self):
        for f in [*SKILL.rglob("*.py"), *SKILL.rglob("*.md"), *(SKILL / "data").glob("*.json")]:
            found = re.search(r".{0,40}(\b(this|the|our|web|in) app\b|app\.js|verdict\.mjs|netlify|import (urllib|socket|http)).{0,40}", f.read_text("utf-8"))
            self.assertIsNone(found, "%s: %s" % (f.name, found and found[0]))


if __name__ == "__main__":
    unittest.main()
