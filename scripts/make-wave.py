"""Draw the waving hand for the ASCII portrait, in three positions.

    python scripts/make-wave.py assets/wave.txt

A raised right hand (palm to the viewer) rises from the shoulder at the left of the portrait,
in the free space beside the face. It is drawn as shapes, rotated about the elbow, and turned
into the same characters as the portrait. Frames are separated by a line with a single "~".
Needs Pillow.
"""
import math
import sys
from PIL import Image, ImageDraw

RAMP = " .:-=+*#%@"
COLS, ROWS = 15, 13          # the free block left of the face: columns 0-14, rows 0-12
CW, CH, S = 6, 12, 8         # one character cell is 6 x 12 px; draw 8x larger, then average
ANGLES = (-9, 0, 9)        # degrees: tilt left, upright, tilt right
ELBOW = (9.0 * CW, 13.4 * CH)


def rot(p, a):
    (x, y), (ox, oy) = p, ELBOW
    c, s = math.cos(a), math.sin(a)
    return (ox + (x - ox) * c - (y - oy) * s, oy + (x - ox) * s + (y - oy) * c)


def capsule(d, a, p0, p1, w):
    """A rounded bar from p0 to p1, w pixels wide, rotated by a about the elbow."""
    (x0, y0), (x1, y1) = rot(p0, a), rot(p1, a)
    n = 24
    for i in range(n + 1):
        x, y = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n
        d.ellipse(((x - w / 2) * S, (y - w / 2) * S, (x + w / 2) * S, (y + w / 2) * S), fill=255)


def frame(deg):
    a = math.radians(deg)
    im = Image.new("L", (COLS * CW * S, ROWS * CH * S), 0)
    d = ImageDraw.Draw(im)
    ex, ey = ELBOW
    capsule(d, a, (ex, ey), (ex - 3, ey - 70), 18)                  # forearm
    palm = [(ex - 30, ey - 72), (ex + 20, ey - 72), (ex + 22, ey - 110), (ex - 30, ey - 110)]
    d.polygon([(x * S, y * S) for x, y in (rot(p, a) for p in palm)], fill=255)
    for fx, top in [(-21, 142), (-9, 150), (3, 148), (15, 138)]:   # four fingers, one column each
        capsule(d, a, (ex + fx, ey - 104), (ex + fx, ey - top), 6)
    capsule(d, a, (ex + 20, ey - 80), (ex + 31, ey - 102), 7)       # thumb, toward the face
    rows = []
    for r in range(ROWS):
        line = ""
        for c in range(COLS):
            cell = im.crop((c * CW * S, r * CH * S, (c + 1) * CW * S, (r + 1) * CH * S))
            px = cell.get_flattened_data() if hasattr(cell, "get_flattened_data") else cell.getdata()
            cover = sum(px) / (255 * cell.size[0] * cell.size[1])
            line += RAMP[min(len(RAMP) - 2, int(cover * (len(RAMP) - 1) + 0.35))] if cover > 0.06 else " "
        rows.append(line.rstrip())
    return rows


def main(out):
    frames = [frame(g) for g in ANGLES]
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n~\n".join("\n".join(fr) for fr in frames) + "\n")


if __name__ == "__main__":
    main(sys.argv[1])
