"""Turn the logos into ASCII grids for the neofetch card, the same way make-ascii.py turns the photo.

Run once, locally, when a logo changes:
    python scripts/make-logo-ascii.py <mr katha logo.png> <cuneihive logo.png> <cuneihire icon.png> assets
Writes assets/ascii-mrkatha.txt, ascii-konekt.txt, ascii-cuneihive.txt and ascii-cuneihire.txt.
Sources: the Mr Katha "M" mark (black on white), cuneihive.com/logo.png (black on transparent),
cuneihire.com/apple-touch-icon.png (black on white). Konekt's mark is the six petals build.mjs draws
as vector, redrawn here. Each logo fits a 300 x 300 px box of 10 px JetBrains Mono cells (6 x 12 px,
so 50 columns by 25 rows), and how much of a cell the logo covers picks its character: an empty cell
is a space, a full one "@". Konekt's faint petals come out lighter. Needs Pillow.
"""
import math
import os
import sys
from PIL import Image, ImageChops, ImageDraw

RAMP = " .:-=+*#%@"      # sparse -> dense, the portrait's ramp
CELL_W, CELL_H = 6, 12   # one character of 10 px JetBrains Mono
BOX = 300                # the logo's box in px: 50 columns x 25 rows


def ink_of(src):
    """How much logo is at each pixel (0-255), for a dark logo on white or on transparent."""
    im = Image.open(src).convert("RGBA")
    white = Image.new("RGBA", im.size, (255, 255, 255, 255))
    return Image.alpha_composite(white, im).convert("L").point(lambda v: 255 - v)


def konekt(size=1024):
    """Konekt's mark: six petals around the centre, every second one at 55 % (as build.mjs draws it)."""
    ink = Image.new("L", (size, size), 0)
    k = size / 64
    for i, a in enumerate(range(0, 360, 60)):
        layer = Image.new("L", (size, size), 0)
        pts = []
        for s in range(96):
            t = 2 * math.pi * s / 96
            x, y = 7 * math.cos(t), 17.5 + 12.5 * math.sin(t) - 32   # petal around (32, 17.5), relative to the centre
            r = math.radians(a)
            pts.append(((32 + x * math.cos(r) - y * math.sin(r)) * k, (32 + x * math.sin(r) + y * math.cos(r)) * k))
        ImageDraw.Draw(layer).polygon(pts, fill=255 if i % 2 == 0 else 140)
        ink = ImageChops.lighter(ink, layer)   # where petals touch, the stronger one shows
    return ink


def to_ascii(ink):
    box = ink.point(lambda v: 255 if v > 40 else 0).getbbox()
    ink = ink.crop(box)
    w, h = ink.size
    scale = BOX / max(w, h)
    cols, rows = max(1, round(w * scale / CELL_W)), max(1, round(h * scale / CELL_H))
    small = ink.resize((cols, rows), Image.BOX)                     # each cell = the share of it the logo covers
    lines = []
    for y in range(rows):
        row = []
        for x in range(cols):
            v = small.getpixel((x, y)) / 255
            row.append(" " if v < 0.08 else RAMP[max(1, round(v * (len(RAMP) - 1)))])
        lines.append("".join(row).rstrip())
    return lines


def main(mrkatha, cuneihive, cuneihire, folder):
    os.makedirs(folder, exist_ok=True)
    for name, ink in (("mrkatha", ink_of(mrkatha)), ("konekt", konekt()), ("cuneihive", ink_of(cuneihive)), ("cuneihire", ink_of(cuneihire))):
        lines = to_ascii(ink)
        with open(os.path.join(folder, f"ascii-{name}.txt"), "w", encoding="utf-8", newline="\n") as f:
            f.write("\n".join(lines) + "\n")
        print(f"{name}: {len(lines)} rows x {max(len(l) for l in lines)} columns")


if __name__ == "__main__":
    main(*sys.argv[1:5])
