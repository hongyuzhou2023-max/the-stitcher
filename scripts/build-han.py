"""Rebuild the optional Chinese UI font subset with fonttools[woff].
Run from the repository root with the original Noto Sans SC variable TTF.
Source: https://github.com/google/fonts/tree/main/ofl/notosanssc
"""
from hashlib import sha256
from pathlib import Path
import re
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

source = Path(sys.argv[1])
if sha256(source.read_bytes()).hexdigest() != 'a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da':
    raise ValueError('Expected NotoSansSC[wght].ttf version 2.004 from Google Fonts')

out = Path('src/fonts/stitcher-han.woff2')
chars = set()
for path in ['src/i18n/messages.ts', 'src/components/Onboarding.tsx', 'scripts/build-studio.mjs',
             'scripts/release-notes.mjs', '.local-studio/editor.html', '.local-studio/editor.js']:
    if Path(path).exists():
        chars.update(ord(c) for c in re.findall(r'[\u3400-\u9fff]', Path(path).read_text(encoding='utf-8')))
# Keep the studio character set available in a public checkout without private source files.
if out.exists():
    chars.update(TTFont(out).getBestCmap())

font = TTFont(source, recalcTimestamp=False)
options = subset.Options()
options.layout_features = []
options.hinting = False
options.drop_tables += ['BASE', 'vmtx', 'vhea', 'GSUB', 'GDEF', 'GPOS']
subsetter = subset.Subsetter(options)
subsetter.populate(unicodes=sorted(chars))
subsetter.subset(font)
instantiateVariableFont(font, {'wght': (300, 400, 800)}, inplace=True)
assert set(font.getBestCmap()) == chars

# Preserve the one-em advance and optical center. Balance only near-square shapes
# around their geometric mean, leaving intentionally long or narrow strokes alone.
for name in sorted(set(font.getBestCmap().values())):
    g = font['glyf'][name]
    assert not g.isComposite() and font['hmtx'][name][0] == font['head'].unitsPerEm
    ratio = (g.xMax - g.xMin) / (g.yMax - g.yMin)
    if not 0.86 <= ratio <= 1.17:
        continue
    k = min(1.065, max(0.935, ratio ** 0.5))
    x, y = (g.xMax + g.xMin) / 2, (g.yMax + g.yMin) / 2
    for i, (a, b) in enumerate(g.coordinates):
        g.coordinates[i] = (round((a - x) / k + x), round((b - y) * k + y))
    g.recalcBounds(font['glyf'])
    font['hmtx'][name] = (font['head'].unitsPerEm, g.xMin)
    for variation in font['gvar'].variations[name]:
        # Exclude the four phantom points for horizontal and vertical metrics.
        for i, point in enumerate(variation.coordinates[:-4]):
            if point:
                variation.coordinates[i] = (round(point[0] / k), round(point[1] * k))

# Include the attribution and license in standalone copies as well.
license_text = (out.parent / 'OFL.txt').read_text(encoding='utf-8')
names = {1: 'Stitcher Han', 2: 'Regular', 3: '1.000;StitcherHan-Regular',
         4: 'Stitcher Han Regular', 5: 'Version 1.000', 6: 'StitcherHan-Regular',
         10: 'Chinese UI subset derived from Noto Sans SC 2.004 with optically balanced glyphs.',
         13: license_text, 14: 'https://openfontlicense.org/',
         16: 'Stitcher Han', 17: 'Regular', 25: 'StitcherHan'}
for index, value in names.items():
    font['name'].setName(value, index, 3, 1, 1033)
font.flavor = 'woff2'
font.save(out)
print(f'Embedded Han font: {len(chars)} characters, {out.stat().st_size} bytes')
