"""Rebuild the embedded JetBrains Mono subset when a panel needs a new symbol.

    python scripts/fonts/subset.py <JetBrainsMono[wght].ttf> scripts/fonts/jetbrains-mono.woff2

The full variable font is at github.com/JetBrains/JetBrainsMono (fonts/variable). Only the
characters below are kept, so every SVG stays small and renders the same on every device.
Needs fontTools and brotli (pip install fonttools brotli).
"""
import sys
from fontTools import subset

CHARS = (
    "".join(chr(c) for c in range(32, 127))
    + "°·×•…∙"                      # punctuation
    + "←→↑↓↗↘↩↪"                    # arrows
    + "─│┌┐└┘├┤┬┴┼╭╮╰╯═║"           # box drawing
    + "█▓▒░▀▄▌▐▁▂▃▅▆▇"              # blocks, for bars and waveforms
    + "●○◉◆◇■□▪▫▸▶◀▲▼❯›»"           # shapes
    + "✓✗✕✶"                        # marks
)


def main(src, out):
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = []       # no code ligatures: "->" stays two characters
    opts.hinting = False
    opts.desubroutinize = True
    opts.name_IDs = [0, 1, 2, 3, 4, 5, 6]
    font = subset.load_font(src, opts)
    s = subset.Subsetter(opts)
    s.populate(text=CHARS)
    s.subset(font)
    subset.save_font(font, out, opts)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
