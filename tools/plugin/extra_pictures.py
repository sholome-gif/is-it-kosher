"""Fetches the cRc seal pictures the app only links to (askcrc.org), as small webp files.

    python3 extra_pictures.py       writes extra-pictures/<agency id>.webp
"""
import io
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

import appdata

OUT = Path(__file__).resolve().parent / "extra-pictures"


def shrink(data, size=220):
    im = Image.open(io.BytesIO(data))
    im = im.convert("RGBA")
    im = Image.alpha_composite(Image.new("RGBA", im.size, "white"), im).convert("RGB")
    im.thumbnail((size, size), Image.LANCZOS)
    out = io.BytesIO()
    im.save(out, "WEBP", quality=70, method=6)
    return out.getvalue()


def fetch(job):
    key, url = job
    got = subprocess.run(["curl", "-sfL", "--max-time", "25", "--retry", "2", url.replace(" ", "%20")],
                         capture_output=True)
    try:
        (OUT / (key + ".webp")).write_bytes(shrink(got.stdout))
        return key, ""
    except Exception as e:
        return key, "%s (curl %d, %d bytes)" % (type(e).__name__, got.returncode, len(got.stdout))


def main():
    OUT.mkdir(exist_ok=True)
    jobs = [(key, row["symbolImage"]) for ref, key, row in appdata.rows()
            if str(row.get("symbolImage", "")).startswith("https://askcrc.org/") and not (OUT / (key + ".webp")).is_file()]
    with ThreadPoolExecutor(6) as pool:
        results = list(pool.map(fetch, jobs))
    print("%d wanted, %d fetched" % (len(jobs), sum(not err for _, err in results)))
    for key, err in results:
        if err:
            print("  missing:", key, err)


if __name__ == "__main__":
    main()
