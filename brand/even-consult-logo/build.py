# Even Consult logo v2: Outfit Light outlined to paths; the "o" of consult is the G2 lens (a hairline pill)
# with one green line inside: the lens is listening. Monochrome everywhere else.
# usage: python build.py <out dir>   (needs font/Outfit.ttf from Google Fonts, OFL)
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen

here = Path(__file__).parent
out = Path(sys.argv[1])
WEIGHT = 300
font = instantiateVariableFont(TTFont(here / 'font' / 'Outfit.ttf'), {'wght': WEIGHT})
gs = font.getGlyphSet()
cmap = font.getBestCmap()
upm = font['head'].unitsPerEm


def bounds(ch):
    bp = BoundsPen(gs); gs[cmap[ord(ch)]].draw(bp); return bp.bounds


xh = bounds('x')[3]
stem = bounds('l')[2] - bounds('l')[0]
ob = bounds('o')
over = -ob[1]                      # the o's overshoot below the baseline
TRACK = -6                         # a hair tight, in font units


def path(ch):
    p = SVGPathPen(gs); gs[cmap[ord(ch)]].draw(p); return p.getCommands()


def word(text, x, ink, grey, accent, lens=True):
    """returns (svg, advance) for a lowercase word laid out from x on baseline 0 (font units, y up)"""
    parts = []
    for ch in text:
        if ch == ' ':
            x += font['hmtx'][cmap[ord(' ')]][0] * 0.9
            continue
        color = ink
        if ch == 'o' and lens:
            h = xh + 2 * over
            w = h * 1.62
            sb = font['hmtx'][cmap[ord('o')]][1]
            x0 = x + sb
            sw = stem * 0.98
            x0 += 14
            parts.append(f'<rect x="{x0 + sw / 2:.1f}" y="{-over + sw / 2:.1f}" width="{w - sw:.1f}" height="{h - sw:.1f}" rx="{(h - sw) * 0.40:.1f}" fill="none" stroke="{ink}" stroke-width="{sw:.1f}"/>')
            ly = -over + h / 2
            parts.append(f'<line x1="{x0 + h * 0.36:.1f}" y1="{ly:.1f}" x2="{x0 + h * 0.36 + w * 0.34:.1f}" y2="{ly:.1f}" stroke="{accent}" stroke-width="{sw * 0.9:.1f}" stroke-linecap="round"/>')
            x = x0 + w + sb + 14 + TRACK
            continue
        g = cmap[ord(ch)]
        parts.append(f'<path d="{path(ch)}" fill="{color}" transform="translate({x:.1f} 0)"/>')
        x += font['hmtx'][g][0] + TRACK
    return '\n'.join(parts), x


ink_start = [0]


def lockup(ink, grey, accent, bg=None):
    # "even" in a quieter tone, "consult" in ink with the lens
    ev, x1 = word('even', 0, grey, grey, accent, lens=False)
    x1 += font['hmtx'][cmap[ord(' ')]][0] * 0.95
    co, x2 = word('consult', x1, ink, grey, accent)
    pad = 60
    top = xh + 260                 # room for ascenders (t, l)
    h = top + 60
    vb = f'{-pad} {-top} {x2 + 2 * pad:.0f} {h:.0f}'
    body = f'<g transform="scale(1 -1)">{ev}\n{co}</g>'
    # scale(1,-1) flips y: font units are y-up
    bgrect = f'<rect x="{-pad}" y="{-top}" width="{x2 + 2 * pad:.0f}" height="{h:.0f}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{(x2 + 2 * pad) / 2:.0f}" height="{h / 2:.0f}" aria-label="Even Consult">{bgrect}{body}</svg>'


def mark(ink, accent, size=None, bg=None, radius=0):
    h = 300.0
    w = h * 1.62
    sw = 22.0
    inner = f'<rect x="{sw / 2}" y="{sw / 2}" width="{w - sw}" height="{h - sw}" rx="{(h - sw) * 0.40}" fill="none" stroke="{ink}" stroke-width="{sw}"/><line x1="{h * 0.36}" y1="{h / 2}" x2="{h * 0.36 + w * 0.34}" y2="{h / 2}" stroke="{accent}" stroke-width="{sw * 0.95}" stroke-linecap="round"/>'
    if bg:
        S = 1024
        k = 0.56 * S / w
        return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}" width="512" height="512" aria-label="Even Consult"><defs><radialGradient id="g" cx="28%" cy="20%" r="100%"><stop offset="0" stop-color="#2c4a37"/><stop offset="0.6" stop-color="#16271d"/><stop offset="1" stop-color="#0c1510"/></radialGradient></defs><rect width="{S}" height="{S}" rx="{radius}" fill="url(#g)"/><g transform="translate({(S - w * k) / 2:.1f} {(S - h * k) / 2:.1f}) scale({k:.4f})">{inner}</g></svg>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 {w + 12} {h + 12}" width="{(w + 12) / 2:.0f}" height="{(h + 12) / 2:.0f}" aria-label="Even Consult">{inner}</svg>'


INK, GREY, GREEN = '#111314', '#8d9296', '#24b24f'
PAPER, MUTE, NEON = '#f3f3ef', '#9ea59d', '#7dff6e'
(out / 'lockup.svg').write_text(lockup(INK, GREY, GREEN))
(out / 'lockup-dark.svg').write_text(lockup(PAPER, MUTE, NEON))
(out / 'mark.svg').write_text(mark(INK, GREEN))
(out / 'mark-dark.svg').write_text(mark(PAPER, NEON))
(out / 'app-icon.svg').write_text(mark('#f3f3ef', NEON, bg=True, radius=232))
print('x-height', xh, 'stem', stem, 'upm', upm)
