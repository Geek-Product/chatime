"""Regenerate the Geekgarden app icons and login logo from pwa/geekgarden-logo.png (requires Pillow).

    python3 pwa/generate-icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

PWA = Path(__file__).parent
ICONS = PWA / "icons"
WEB_PUBLIC = PWA.parent / "web" / "public"
SOURCE = PWA / "geekgarden-logo.png"
SCALE = 4
WHITE = (255, 255, 255, 255)


def alpha_bbox(im: Image.Image):
    return im.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()


def emblem_crop(source: Image.Image) -> Image.Image:
    """Square crop around the emblem mark (the top band, above the wordmark)."""
    w, h = source.size
    alpha = source.getchannel("A")
    data = alpha.load()
    row_has = [any(data[x, y] > 20 for x in range(0, w, 3)) for y in range(h)]
    bands = []
    start = None
    for y, has in enumerate(row_has):
        if has and start is None:
            start = y
        elif not has and start is not None:
            bands.append((start, y - 1))
            start = None
    if start is not None:
        bands.append((start, h - 1))

    y0, y1 = bands[0]
    xs = [x for x in range(w) if any(data[x, y] > 20 for y in range(y0, y1 + 1, 3))]
    x0, x1 = xs[0], xs[-1]
    side = max(x1 - x0, y1 - y0) * 1.08
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    half = side / 2
    crop = source.crop((round(cx - half), round(cy - half), round(cx + half), round(cy + half)))
    return crop.resize((1024, 1024), Image.LANCZOS)


def make_icon(emblem: Image.Image, size: int, scale: float, rounded: bool) -> Image.Image:
    big = size * SCALE
    canvas = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    if rounded:
        draw.rounded_rectangle([0, 0, big - 1, big - 1], radius=int(big * 0.22), fill=WHITE)
    else:
        draw.rectangle([0, 0, big, big], fill=WHITE)
    target = int(big * scale)
    mark = emblem.resize((target, target), Image.LANCZOS)
    canvas.alpha_composite(mark, ((big - target) // 2, (big - target) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


def main() -> None:
    source = Image.open(SOURCE).convert("RGBA")
    emblem = emblem_crop(source)
    ICONS.mkdir(parents=True, exist_ok=True)
    WEB_PUBLIC.mkdir(parents=True, exist_ok=True)

    for size in (192, 512):
        make_icon(emblem, size, 0.68, rounded=True).save(ICONS / f"icon-{size}.png")
        # Maskable icons keep their content inside the 80% safe zone and fill the square.
        make_icon(emblem, size, 0.56, rounded=False).save(ICONS / f"maskable-{size}.png")
    make_icon(emblem, 180, 0.68, rounded=False).save(ICONS / "apple-touch-icon.png")
    make_icon(emblem, 32, 0.72, rounded=True).save(ICONS / "favicon-32.png")
    make_icon(emblem, 256, 0.72, rounded=True).save(
        WEB_PUBLIC / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)]
    )

    bbox = alpha_bbox(source)
    logo = ImageOps.expand(source.crop(bbox), border=24, fill=(0, 0, 0, 0))
    max_width = 640
    if logo.width > max_width:
        logo = logo.resize((max_width, round(logo.height * max_width / logo.width)), Image.LANCZOS)
    logo.save(WEB_PUBLIC / "geekgarden-logo.png", optimize=True)

    print("wrote icons, favicon and web/public/geekgarden-logo.png")


if __name__ == "__main__":
    main()
