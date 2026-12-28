"""Cuts and enlarges parts of a photo so small seals can be read. Needs Pillow; without it, ask for a close-up."""
from pathlib import Path

SIDE = 1200


def _open(path):
    try:
        from PIL import Image, ImageOps
    except ImportError:
        return None, None
    Image.MAX_IMAGE_PIXELS = 120_000_000
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im)
        if im.mode not in ("RGB", "L"):
            im = im.convert("RGBA")
            back = Image.new("RGBA", im.size, "white")
            im = Image.alpha_composite(back, im)
        return Image, im.convert("RGB")


def _save(Image, im, box, out, name):
    part = im.crop(box)
    grow = min(4.0, SIDE / max(part.size))
    if grow != 1:
        part = part.resize((max(1, round(part.width * grow)), max(1, round(part.height * grow))), Image.LANCZOS)
    path = Path(out) / name
    part.save(path)
    return str(path)


def run(photo, out, boxes=(), tiles=0):
    """The photo's size, and one enlarged picture for each box (percent: left, top, right, bottom) or tile."""
    Image, im = _open(photo)
    if im is None:
        return {"error": "Pillow is not installed, so pictures cannot be cropped here.",
                "do": "Read the photo as it is. If a seal is small or unclear, ask for a close-up photo of just the symbol."}
    Path(out).mkdir(parents=True, exist_ok=True)
    w, h = im.size
    result = {"width": w, "height": h, "pictures": []}
    for i, (left, top, right, bottom) in enumerate(boxes, 1):
        if not (0 <= left < right <= 100 and 0 <= top < bottom <= 100):
            return {"error": "Give each box as left,top,right,bottom in percent of the photo, each from 0 to 100."}
        # Room around the seal, so that wording beside it stays in view.
        px, py = (right - left) * .35 + 1, (bottom - top) * .35 + 1
        box = (max(0, left - px) / 100 * w, max(0, top - py) / 100 * h, min(100, right + px) / 100 * w, min(100, bottom + py) / 100 * h)
        result["pictures"].append({"seal": i, "file": _save(Image, im, tuple(map(round, box)), out, "seal-%d.png" % i)})
    for r in range(tiles):
        for c in range(tiles):
            step = 1 / (tiles + .25 * (1 - tiles)) if tiles > 1 else 1      # tiles overlap by a quarter
            left, top = c * step * .75, r * step * .75
            box = tuple(round(v) for v in (left * w, top * h, min(1, left + step) * w, min(1, top + step) * h))
            result["pictures"].append({"left": round(left * 100, 1), "top": round(top * 100, 1), "width": round(step * 100, 1),
                                       "file": _save(Image, im, box, out, "part-%d-%d.png" % (r + 1, c + 1))})
    return result


def sheet(cat, codes, out, name, numbered, titles=()):
    """One picture of several bundled seals, labelled with their codes, their titles, or 1, 2, 3 for the person to choose."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        return None
    cell, label, wide = 300, 34, min(4, len(codes))
    page = Image.new("RGB", (wide * cell, -(-len(codes) // wide) * (cell + label)), "white")
    draw = ImageDraw.Draw(page)
    try:
        font = ImageFont.load_default(24)
    except TypeError:                           # Pillow before 10.1 has one small size only
        font = ImageFont.load_default()
    for i, code in enumerate(codes):
        x, y = i % wide * cell, i // wide * (cell + label)
        with Image.open(cat.folder / "seals" / (code + ".webp")) as im:
            im = im.convert("RGB")
            grow = min((cell - 24) / im.width, (cell - 24) / im.height)
            im = im.resize((max(1, round(im.width * grow)), max(1, round(im.height * grow))), Image.LANCZOS)
        page.paste(im, (x + (cell - im.width) // 2, y + label + (cell - im.height) // 2))
        draw.text((x + 10, y + 5), titles[i][:22] if titles else str(i + 1) if numbered else code, fill="black", font=font)
        draw.rectangle((x, y, x + cell - 1, y + cell + label - 1), outline="#bbbbbb")
    Path(out).mkdir(parents=True, exist_ok=True)
    path = Path(out) / name
    page.save(path)
    return str(path)
