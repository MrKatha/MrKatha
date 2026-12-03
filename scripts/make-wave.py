"""Make the ASCII portrait wave with its own right arm (the one at the left of the picture).

    python scripts/make-wave.py assets/ascii.txt assets/wave.txt

The photo has both arms down. Each frame takes the portrait, removes the hanging arm, and draws the
same arm raised from the shoulder instead: a black sleeve (dense characters, like the sweater) and a
hand (mid-tones, like the face), turned into the same characters as the portrait. Only the left
LEFT columns change, so each frame holds just those; build.mjs draws the rest of each row once.
Frames, separated by a line with a single "~": rising, wave left, upright, wave right.
Needs Pillow.
"""
import math
import sys
from PIL import Image, ImageDraw

RAMP = " .:-=+*#%@"
LEFT = 18                    # columns 0-17 change; the face starts after them
CW, CH, S = 6, 12, 8         # one character cell is 6 x 12 px; draw 8x larger, then average
SHOULDER = (60, 172)         # px, inside the shoulder at row 14
ELBOW = (28, 236)            # px, out to the side at chest height
FOREARM = 124               # px, elbow to wrist
ARM_ROWS = range(16, 99)     # the hanging arm: these rows ...
ARM_COLS = 13                # ... columns 0-12 (the gap to the torso starts at 13)
FRAMES = (28, -4, 3, 10)     # forearm angle from upright, degrees: rising, left, upright, right
KNIT = "%@#%@%#@%%"          # full sleeve cells vary a little, like the sweater


def rot(p, a, o):
    (x, y), (ox, oy) = p, o
    c, s = math.cos(a), math.sin(a)
    return (ox + (x - ox) * c - (y - oy) * s, oy + (x - ox) * s + (y - oy) * c)


def capsule(d, p0, p1, w0, w1=None):
    """A rounded bar from p0 to p1, w0 wide at the start and w1 at the end."""
    w1 = w0 if w1 is None else w1
    n = 32
    for i in range(n + 1):
        f = i / n
        x, y, w = p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f, w0 + (w1 - w0) * f
        d.ellipse(((x - w / 2) * S, (y - w / 2) * S, (x + w / 2) * S, (y + w / 2) * S), fill=255)


def layers(deg, rows):
    """Two masks: the sleeve (upper arm + forearm) and the hand, with the forearm at deg from upright."""
    size = (LEFT * CW * S, rows * CH * S)
    sleeve, hand = Image.new("L", size, 0), Image.new("L", size, 0)
    ds, dh = ImageDraw.Draw(sleeve), ImageDraw.Draw(hand)
    a = math.radians(deg)
    ex, ey = ELBOW
    up = lambda dx, dy: rot((ex + dx, ey - dy), a, ELBOW)   # dy measured up the forearm
    capsule(ds, SHOULDER, ELBOW, 34, 28)                       # upper arm
    capsule(ds, ELBOW, up(0, FOREARM - 6), 27, 22)             # forearm, cuff at the wrist
    w = FOREARM
    palm = [up(-14, w - 4), up(13, w - 4), up(17, w + 30), up(-17, w + 30)]
    dh.polygon([(x * S, y * S) for x, y in palm], fill=255)
    for fx, ln in [(-16.5, 28), (-5.5, 36), (5.5, 34), (16.5, 26)]:   # four fingers, one column apart
        capsule(dh, up(fx, w + 26), up(fx * 1.2, w + 26 + ln), 6, 5)
    capsule(dh, up(14, w + 4), up(28, w + 24), 7, 6)          # thumb, toward the face
    return sleeve, hand


def cover(im, r, c):
    cell = im.crop((c * CW * S, r * CH * S, (c + 1) * CW * S, (r + 1) * CH * S))
    px = cell.get_flattened_data() if hasattr(cell, "get_flattened_data") else cell.getdata()
    return sum(px) / (255 * cell.size[0] * cell.size[1])


def frame(deg, base):
    rows = len(base)
    sleeve, hand = layers(deg, rows)
    out = []
    for r in range(rows):
        line = list(base[r][:LEFT].ljust(LEFT))
        if r in ARM_ROWS:
            line[:ARM_COLS] = " " * ARM_COLS                   # the hanging arm is gone
        for c in range(LEFT):
            s, h = cover(sleeve, r, c), cover(hand, r, c)
            if h > 0.08:                                       # skin: mid-tones, like the face
                line[c] = " .:-=+*#"[min(7, int(h * 7 + 0.5))] if h < 0.9 else ("*" if (r * 3 + c) % 4 == 0 else "+")
            elif s > 0.08:                                     # sleeve: dense, like the sweater
                line[c] = RAMP[min(8, int(s * 9 + 0.5))] if s < 0.85 else KNIT[(r * 7 + c * 3) % len(KNIT)]
        out.append("".join(line).rstrip())
    return out


def main(src, dst):
    base = open(src, encoding="utf-8").read().rstrip("\n").split("\n")
    frames = [frame(g, base) for g in FRAMES]
    with open(dst, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n~\n".join("\n".join(fr) for fr in frames) + "\n")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
