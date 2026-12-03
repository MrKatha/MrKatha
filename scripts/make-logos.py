"""Turn the company logos into single-colour masks for the panels.

    python scripts/make-logos.py <cuneihive logo.png> <cuneihire icon.png> scripts/logos

Sources: cuneihive.com/logo.png (black on transparent) and cuneihire.com/apple-touch-icon.png
(black on white). Each becomes a 96 px PNG that is white where the logo is, transparent elsewhere;
build.mjs uses it as a mask and paints it in the theme's ink colour, so the logos follow light and
dark mode. Konekt's mark is vector and lives in build.mjs. Needs Pillow.
"""
import os
import sys
from PIL import Image, ImageOps

SIZE = 96


def mask(src, dst):
    im = Image.open(src).convert("RGBA")
    ink = ImageOps.invert(im.convert("L"))                  # dark logo -> bright
    alpha = Image.composite(ink, Image.new("L", im.size, 0), im.getchannel("A"))  # nothing where transparent
    box = alpha.point(lambda v: 255 if v > 40 else 0).getbbox()
    alpha = alpha.crop(box)
    side = max(alpha.size)                                   # square, logo centred
    sq = Image.new("L", (side, side), 0)
    sq.paste(alpha, ((side - alpha.size[0]) // 2, (side - alpha.size[1]) // 2))
    out = Image.new("RGBA", (side, side), (255, 255, 255, 0))
    out.putalpha(sq)
    out.resize((SIZE, SIZE), Image.LANCZOS).save(dst, optimize=True)


if __name__ == "__main__":
    hive, hire, folder = sys.argv[1:4]
    os.makedirs(folder, exist_ok=True)
    mask(hive, os.path.join(folder, "cuneihive.png"))
    mask(hire, os.path.join(folder, "cuneihire.png"))
