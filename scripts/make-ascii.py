"""Turn the profile photo into the ASCII portrait used in the neofetch card.

Run once, locally, when the photo changes:
    python scripts/make-ascii.py <photo.png> assets/ascii.txt
Dark areas (sweater, hair, beard) become dense characters, the face keeps its
mid-tones, and the light background becomes empty space, so the portrait reads
cleanly on a dark terminal. Needs Pillow (pip install pillow).
"""
import sys
from PIL import Image, ImageOps, ImageFilter, ImageDraw

RAMP = " .:-=+*#%@"              # sparse -> dense
COLS = 56                        # 10 px JetBrains Mono cells are 6 x 12 px (1:2)
CROP = (0.06, 0.0, 0.94, 0.93)   # keep head and torso (fractions of width/height)
HEAD = (0.33, 0.0, 0.64, 0.40)   # oval around the head (fractions of the original photo)
BODY_TOP = 0.32                  # below this the dark sweater is the subject
BG_CUT = 0.40                    # outside the head, lighter than this is background
FACE_CUT = 0.10                  # inside the head, keep the mid-tones of the face


def main(src, out):
    im = Image.open(src).convert("L")
    W, H = im.size
    im = ImageOps.autocontrast(im, cutoff=1)
    im = im.filter(ImageFilter.UnsharpMask(radius=2, percent=180, threshold=2))
    head = Image.new("L", im.size, 0)
    ImageDraw.Draw(head).ellipse((W * HEAD[0], H * HEAD[1], W * HEAD[2], H * HEAD[3]), fill=255)
    head = head.filter(ImageFilter.GaussianBlur(W * 0.015))
    box = (int(W * CROP[0]), int(H * CROP[1]), int(W * CROP[2]), int(H * CROP[3]))
    im, head = im.crop(box), head.crop(box)
    cw, ch = im.size
    rows = round(COLS * ch / cw * 0.5)
    small = im.resize((COLS, rows), Image.LANCZOS)
    hsmall = head.resize((COLS, rows), Image.LANCZOS)
    lines = []
    for y in range(rows):
        row = []
        oy = (box[1] + (y + 0.5) / rows * ch) / H  # row position in the original photo
        for x in range(COLS):
            dark = 1 - small.getpixel((x, y)) / 255
            h = hsmall.getpixel((x, y)) / 255
            face = max(0.0, (dark - FACE_CUT) / (1 - FACE_CUT)) * h
            ox = (box[0] + (x + 0.5) / COLS * cw) / W  # column position in the original photo
            t = min(1.0, max(0.0, (oy - BODY_TOP) / 0.16))   # shoulders widen into the torso
            inside = (0.30 - 0.17 * t) < ox < (0.70 + 0.18 * t)
            body = max(0.0, (dark - BG_CUT) / (1 - BG_CUT)) if (oy > BODY_TOP and inside) else 0.0
            v = max(face, body)
            row.append(RAMP[min(len(RAMP) - 1, int(v * len(RAMP)))])
        lines.append("".join(row).rstrip())
    while lines and not lines[0].strip():
        lines.pop(0)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
