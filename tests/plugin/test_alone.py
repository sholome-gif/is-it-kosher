"""The skill needs nothing but its own folder and Python: no web app, no network, no other package.

    python3 tests/plugin/test_alone.py
"""
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2] / "claude-plugin/skills/is-it-kosher"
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

    def test_nothing_points_to_the_app(self):
        for f in [*SKILL.rglob("*.py"), *SKILL.rglob("*.md"), *(SKILL / "data").glob("*.json")]:
            found = re.search(r".{0,40}(\b(this|the|our|web|in) app\b|app\.js|verdict\.mjs|netlify|import (urllib|socket|http)).{0,40}", f.read_text("utf-8"))
            self.assertIsNone(found, "%s: %s" % (f.name, found and found[0]))


if __name__ == "__main__":
    unittest.main()
