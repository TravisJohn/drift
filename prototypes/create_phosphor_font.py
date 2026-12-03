"""Build DRIFT's original 5x7 phosphor display font (fontTools required).

The glyph drawings below are project-authored and covered by DRIFT's MIT
license. No third-party font or network font service is used.
"""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

DRAWINGS = {
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    "C": ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
    "D": ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
    "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    "G": ["01111", "10000", "10000", "10111", "10001", "10001", "01110"],
    "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    "I": ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
    "J": ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
    "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
    "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    "N": ["10001", "11001", "11001", "10101", "10011", "10011", "10001"],
    "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    "Q": ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    "W": ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
    "X": ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
    "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    "Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
    "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
    "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
    "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
    "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
    "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
    ".": ["00000", "00000", "00000", "00000", "00000", "00110", "00110"],
    ":": ["00000", "00110", "00110", "00000", "00110", "00110", "00000"],
    "/": ["00001", "00001", "00010", "00100", "01000", "10000", "10000"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
    "[": ["01110", "01000", "01000", "01000", "01000", "01000", "01110"],
    "]": ["01110", "00010", "00010", "00010", "00010", "00010", "01110"],
    "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
    "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
    "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
    "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
    " ": ["00000"] * 7,
}


def glyph(rows):
    pen = TTGlyphPen(None)
    for row, cells in enumerate(rows):
        for col, cell in enumerate(cells):
            if cell != "1":
                continue
            x, y = 45 + col * 100, 100 + (6 - row) * 100
            # Small square phosphor elements, rather than continuous strokes.
            pen.moveTo((x, y))
            pen.lineTo((x, y + 88))
            pen.lineTo((x + 88, y + 88))
            pen.lineTo((x + 88, y))
            pen.closePath()
    return pen.glyph()


def build():
    builder = FontBuilder(1000, isTTF=True)
    names = {char: f"uni{ord(char):04X}" for char in DRAWINGS}
    order = [".notdef", *names.values()]
    builder.setupGlyphOrder(order)
    cmap = {ord(char): name for char, name in names.items()}
    cmap.update({ord(char.lower()): name for char, name in names.items() if char.isalpha()})
    builder.setupCharacterMap(cmap)
    glyphs = {names[char]: glyph(rows) for char, rows in DRAWINGS.items()}
    glyphs[".notdef"] = glyph(DRAWINGS["?"])
    builder.setupGlyf(glyphs)
    builder.setupHorizontalMetrics({name: (600, 45) for name in order})
    builder.setupHorizontalHeader(ascent=850, descent=-150)
    builder.setupNameTable({
        "familyName": "DRIFT Phosphor", "styleName": "Regular",
        "uniqueFontIdentifier": "DRIFT-Phosphor-Regular-1.0",
        "fullName": "DRIFT Phosphor Regular", "psName": "DRIFTPhosphor-Regular",
        "version": "Version 1.0", "copyright": "Original DRIFT project glyphs. MIT License.",
    })
    builder.setupOS2(sTypoAscender=850, sTypoDescender=-150, usWinAscent=850, usWinDescent=150, sxHeight=688, sCapHeight=688)
    builder.setupPost(isFixedPitch=1)
    builder.setupMaxp()
    output = Path(__file__).resolve().parent / "assets" / "DriftPhosphor.woff"
    output.parent.mkdir(exist_ok=True)
    builder.font.flavor = "woff"
    builder.font.save(output)
    print(f"Created {output.name}: {output.stat().st_size} bytes")


if __name__ == "__main__":
    build()
