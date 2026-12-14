#!/usr/bin/env python3
"""Takes the numbers for text on maps out of the font files (ADR-0029).

Text on maps is set by ourselves, so it breaks and measures the same everywhere. This script reads
the six fonts (Q-184, all SIL OFL 1.1, from https://github.com/google/fonts, folder ofl/) and writes
`packages/core/src/text/font-metrics.json`: for every face the widths of the letters and how much
closer pairs of them stand (kerning), in thousandths of the letter size. The outlines of the letters go
to `packages/render/src/text-outlines/`, one file per face, as SVG paths in the units of the font
(y upwards), and the licences of the fonts beside them.

Usage: python3 packages/core/scripts/text-fonts.py <folder with the font folders of ofl/>
Needs fontTools.
"""
import hashlib
import json
import pathlib
import sys
import unicodedata

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = pathlib.Path(__file__).resolve().parents[3]
OUT = ROOT / 'packages/core/src/text/font-metrics.json'
OUTLINES = ROOT / 'packages/render/src/text-outlines'

# id, title, {face: (file, place on the axes of a variable font)}
FONTS = [
    ('alegreya-sans', 'Alegreya Sans', {
        'regular': ('alegreyasans/AlegreyaSans-Regular.ttf', None),
        'bold': ('alegreyasans/AlegreyaSans-Bold.ttf', None),
        'italic': ('alegreyasans/AlegreyaSans-Italic.ttf', None),
        'boldItalic': ('alegreyasans/AlegreyaSans-BoldItalic.ttf', None),
    }),
    ('signika', 'Signika', {
        'regular': ('signika/Signika[GRAD,wght].ttf', {'wght': 400, 'GRAD': 0}),
        'bold': ('signika/Signika[GRAD,wght].ttf', {'wght': 700, 'GRAD': 0}),
    }),
    ('im-fell-english', 'IM Fell English', {
        'regular': ('imfellenglish/IMFeENrm28P.ttf', None),
        'italic': ('imfellenglish/IMFeENit28P.ttf', None),
    }),
    ('cinzel', 'Cinzel', {
        'regular': ('cinzel/Cinzel[wght].ttf', {'wght': 500}),
        'bold': ('cinzel/Cinzel[wght].ttf', {'wght': 800}),
    }),
    ('grenze-gotisch', 'Grenze Gotisch', {
        'regular': ('grenzegotisch/GrenzeGotisch[wght].ttf', {'wght': 400}),
        'bold': ('grenzegotisch/GrenzeGotisch[wght].ttf', {'wght': 700}),
    }),
    ('kalam', 'Kalam', {
        'regular': ('kalam/Kalam-Regular.ttf', None),
        'bold': ('kalam/Kalam-Bold.ttf', None),
    }),
]

# Latin with accents, digits and the usual punctuation.
CHARS = [chr(c) for c in [*range(0x20, 0x7F), *range(0xA0, 0x180), *range(0x218, 0x21C), 0x1E9E]]
CHARS += list('‐‑‒–—‘’‚“”„†‡•…‰′″‹›⁄€™−×')
CHARS = [c for i, c in enumerate(CHARS) if c not in CHARS[:i] and unicodedata.category(c) != 'Cf']


def kern_lookups(font):
    """The pair lookups of the `kern` feature for Latin, in the order they apply."""
    if 'GPOS' not in font:
        return []
    table = font['GPOS'].table
    scripts = {r.ScriptTag: r.Script for r in table.ScriptList.ScriptRecord}
    script = scripts.get('latn') or scripts.get('DFLT')
    if script is None or script.DefaultLangSys is None:
        return []
    indexes = set()
    for i in script.DefaultLangSys.FeatureIndex:
        record = table.FeatureList.FeatureRecord[i]
        if record.FeatureTag == 'kern':
            indexes.update(record.Feature.LookupListIndex)
    lookups = []
    for i in sorted(indexes):
        lookup = table.LookupList.Lookup[i]
        subtables = [getattr(s, 'ExtSubTable', s) for s in lookup.SubTable]
        lookups.append([s for s in subtables if s.LookupType == 2])
    return lookups


def pair_value(lookups, first, second):
    total = 0
    for subtables in lookups:
        for s in subtables:
            if first not in s.cover:
                continue
            if s.Format == 1:
                found = s.pairs.get(first, {}).get(second)
                if found is None:
                    continue  # the next subtable may know the pair
                total += found
                break
            record = s.Class1Record[s.ClassDef1.classDefs.get(first, 0)]
            value = record.Class2Record[s.ClassDef2.classDefs.get(second, 0)].Value1
            total += (value.XAdvance if value is not None and hasattr(value, 'XAdvance') else 0)
            break
    return total


def prepare(lookups):
    for subtables in lookups:
        for s in subtables:
            s.cover = {g: i for i, g in enumerate(s.Coverage.glyphs)}
            if s.Format == 1:
                s.pairs = {}
                for glyph, i in s.cover.items():
                    s.pairs[glyph] = {
                        r.SecondGlyph: (r.Value1.XAdvance if r.Value1 is not None and hasattr(r.Value1, 'XAdvance') else 0)
                        for r in s.PairSet[i].PairValueRecord
                    }


def rows_of(kerning):
    """Letters that kern alike share a row: `kernRows` by value, `kernRowOf` the row of each letter."""
    rows = []
    row_of = {}
    for a, by in kerning.items():
        row = {str(v): s for v, s in sorted(by.items())}
        if row not in rows:
            rows.append(row)
        row_of.setdefault(rows.index(row), []).append(a)
    return {'kernRows': rows, 'kernRowOf': [''.join(row_of[i]) for i in range(len(rows))]}


def open_font(path, axes):
    font = TTFont(path)
    return font if axes is None else instantiateVariableFont(font, axes)


def write_outlines(font, target):
    cmap = font.getBestCmap()
    glyphs = font.getGlyphSet()
    letters = {}
    for c in CHARS:
        if ord(c) not in cmap:
            continue
        pen = SVGPathPen(glyphs, ntos=lambda v: str(round(v)))
        glyphs[cmap[ord(c)]].draw(pen)
        if pen.getCommands():
            letters[c] = pen.getCommands()
    data = {'em': font['head'].unitsPerEm, 'letters': letters}
    target.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')


def face(font):
    k = 1000 / font['head'].unitsPerEm
    cmap = font.getBestCmap()
    advance = font['hmtx'].metrics
    widths = [round(advance[cmap[ord(c)]][0] * k) if ord(c) in cmap else None for c in CHARS]
    lookups = kern_lookups(font)
    prepare(lookups)
    # Older fonts (IM Fell English) have a `kern` table instead.
    old = {} if lookups or 'kern' not in font else font['kern'].kernTables[0].kernTable
    kerning = {}
    known = [c for c in CHARS if ord(c) in cmap]
    for a in known:
        for b in known:
            pair = (cmap[ord(a)], cmap[ord(b)])
            value = round((pair_value(lookups, *pair) + old.get(pair, 0)) * k)
            if value != 0:
                by_value = kerning.setdefault(a, {})
                by_value[value] = by_value.get(value, '') + b
    return {
        'ascent': round(font['hhea'].ascent * k),
        'descent': round(-font['hhea'].descent * k),
        'widths': widths,
        **rows_of(kerning),
    }


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    folder = pathlib.Path(sys.argv[1])
    fonts = []
    OUTLINES.mkdir(exist_ok=True)
    licences = []
    for font_id, title, faces in FONTS:
        files = sorted({name for name, _ in faces.values()})
        licence = (folder / files[0]).parent.joinpath('OFL.txt').read_text()
        copyright_line = licence.splitlines()[0].strip()
        licences.append(f'{title}\n\n{licence.strip()}\n')
        opened = {name: open_font(folder / path, axes) for name, (path, axes) in faces.items()}
        for name, font in opened.items():
            write_outlines(font, OUTLINES / f'{font_id}-{name}.json')
        fonts.append({
            'id': font_id,
            'title': title,
            'copyright': copyright_line,
            'license': 'SIL Open Font License 1.1',
            'sources': {name: hashlib.sha256((folder / name).read_bytes()).hexdigest() for name in files},
            'faces': {name: face(font) for name, font in opened.items()},
        })
    data = {'generatedBy': 'packages/core/scripts/text-fonts.py', 'chars': ''.join(CHARS), 'fonts': fonts}
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    (OUTLINES / 'OFL.txt').write_text('\n\n'.join(licences), newline='\n')
    for f in fonts:
        print(f['id'], {n: (sum(w is None for w in x['widths']), sum(len(s) * len(r) for v, r in zip(x['kernRows'], x['kernRowOf']) for s in v.values())) for n, x in f['faces'].items()})
    print(OUT.relative_to(ROOT), OUT.stat().st_size // 1024, 'KB; per face: (letters missing, pairs)')


if __name__ == '__main__':
    main()
