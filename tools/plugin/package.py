"""Packs the plugin (.zip) and the skill (.skill) into dist/, which git ignores.

The skill file holds all seal pictures in one file, data/seal-pictures.json: a saved skill can have only so many files.

    python3 tools/plugin/package.py
"""
import base64
import json
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PLUGIN, OUT = ROOT / "claude-plugin", ROOT / "dist"
LIMIT, MOST_FILES = 8_000_000, 200


def files(folder):
    """Only what git tracks or would track, so nothing left over by a run gets in."""
    listed = subprocess.run(["git", "ls-files", "-co", "--exclude-standard", str(folder)], cwd=ROOT, capture_output=True,
                            text=True, check=True).stdout.splitlines()
    return sorted(ROOT / f for f in listed if (ROOT / f).is_file())


def contents(folder, one_file=False):
    """{path: bytes}; with one_file, the seal pictures together, one on each line."""
    held = {f.relative_to(folder).as_posix(): f.read_bytes() for f in files(folder)}
    if one_file:
        seals = {Path(f).stem: base64.b64encode(held.pop(f)).decode() for f in list(held) if f.startswith("seals/")}
        held["data/seal-pictures.json"] = (json.dumps(seals, indent=0) + "\n").encode()
    return held


def pack(path, held, top):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for f, blob in sorted(held.items()):
            info = zipfile.ZipInfo(str(Path(top) / f), (2026, 1, 1, 0, 0, 0))
            info.external_attr = 0o644 << 16
            z.writestr(info, blob, zipfile.ZIP_DEFLATED)
    size = path.stat().st_size
    print("%s  %.1f MB, %d files" % (path.name, size / 1e6, len(held)))
    return size


def main():
    OUT.mkdir(exist_ok=True)
    version = json.loads((PLUGIN / ".claude-plugin/plugin.json").read_text("utf-8"))["version"]
    skill = contents(PLUGIN / "skills/is-it-kosher", one_file=True)
    if len(skill) > MOST_FILES:
        sys.exit("too many files for a saved skill: %d" % len(skill))
    sizes = [pack(OUT / ("is-it-kosher-plugin-%s.zip" % version), contents(PLUGIN), ""),
             pack(OUT / ("is-it-kosher-%s.skill" % version), skill, "is-it-kosher")]
    if max(sizes) > LIMIT:
        sys.exit("too large: keep each file under %d MB" % (LIMIT // 1_000_000))


if __name__ == "__main__":
    main()
