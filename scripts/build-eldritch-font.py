"""Rebuild the Journal's ink font with fonttools[woff].

Run: python scripts/build-eldritch-font.py /path/to/NotoSans-Regular.ttf
Source: https://github.com/notofonts/noto-fonts/blob/ffebf8c1ee449e544955a7e813c54f9b73848eac/hinted/ttf/NotoSans/NotoSans-Regular.ttf
License: src/lib/eldritch-ink-OFL.txt
"""

import hashlib
import sys
from pathlib import Path

from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import Glyph


def build(source, target):
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    if digest != "b85c38ecea8a7cfb39c24e395a4007474fa5a4fc864f6ee33309eb4948d232d5":
        raise ValueError("Expected the pinned Noto Sans Regular 2.008 source")

    font = TTFont(source, recalcTimestamp=False)
    cmap = font.getBestCmap()
    marks = range(0x0300, 0x0370)
    outlines = font["glyf"]
    glyphs = font.getGlyphSet()
    # Some marks are composites. Keep their outlines independent of the two
    # letters whose ink we remove, including the little letters used as accents.
    for name in sorted({cmap[point] for point in marks}):
        if outlines[name].isComposite():
            drawing = DecomposingRecordingPen(glyphs)
            glyphs[name].draw(drawing)
            pen = TTGlyphPen(None)
            drawing.replay(pen)
            outlines[name] = pen.glyph()

    # These letters still carry Noto's real mark anchors and advance widths.
    # The visible letters on the page come from the author's chosen typeface.
    for letter in "xH":
        outlines[cmap[ord(letter)]] = Glyph()

    options = subset.Options()
    options.layout_features = ["mark", "mkmk"]
    options.hinting = False
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    keep = subset.Subsetter(options=options)
    keep.populate(unicodes=[ord("x"), ord("H"), *marks])
    keep.subset(font)
    if not set(marks).issubset(font.getBestCmap()):
        raise ValueError("The ink font must cover the Combining Diacritical Marks block")
    for key, value in {
        1: "SJM Eldritch Ink", 2: "Regular", 3: "SJM Eldritch Ink 1.0",
        4: "SJM Eldritch Ink", 6: "SJM-Eldritch-Ink",
    }.items():
        font["name"].removeNames(nameID=key)
        font["name"].setName(value, key, 3, 1, 0x0409)
    font.flavor = "woff2"
    font.save(target)


if __name__ == "__main__":
    build(Path(sys.argv[1]), Path(__file__).resolve().parents[1] / "src/lib/eldritch-ink.woff2")
