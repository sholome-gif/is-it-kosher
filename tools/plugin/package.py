"""Packs the plugin (.zip) and the skill (.skill) into dist/, which git ignores.

    python3 tools/plugin/package.py
"""
import json
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PLUGIN, OUT = ROOT / "claude-plugin", ROOT / "dist"
LIMIT = 8_000_000


def files(folder):
    """Only what git tracks or would track, so nothing left over by a run gets in."""
    listed = subprocess.run(["git", "ls-files", "-co", "--exclude-standard", str(folder)], cwd=ROOT, capture_output=True,
                            text=True, check=True).stdout.splitlines()
    return sorted(ROOT / f for f in listed if (ROOT / f).is_file())


def pack(name, folder, top):
    path = OUT / name
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for f in files(folder):
            info = zipfile.ZipInfo(str(Path(top) / f.relative_to(folder)), (2026, 1, 1, 0, 0, 0))
            info.external_attr = 0o644 << 16
            z.writestr(info, f.read_bytes(), zipfile.ZIP_DEFLATED)
    size = path.stat().st_size
    print("%s  %.1f MB, %d files" % (path.relative_to(ROOT), size / 1e6, len(files(folder))))
    return size


def main():
    OUT.mkdir(exist_ok=True)
    version = json.loads((PLUGIN / ".claude-plugin/plugin.json").read_text("utf-8"))["version"]
    skill = PLUGIN / "skills/is-it-kosher"
    sizes = [pack("is-it-kosher-plugin-%s.zip" % version, PLUGIN, ""), pack("is-it-kosher-%s.skill" % version, skill, "is-it-kosher")]
    if max(sizes) > LIMIT:
        sys.exit("too large: keep each file under %d MB" % (LIMIT // 1_000_000))


if __name__ == "__main__":
    main()
