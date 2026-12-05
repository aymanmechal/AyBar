# Logo AyBar (système Ay : le A « Tente » fixe + un élément corail par projet ; pour AyBar, une barre en socle).
# Écrit assets/logo.svg et les deux mots-symboles, puis en tire icon.png, icon.ico et tray.png.
# Outil de marque, hors dépendances du projet. Lancement (Linux) :
#   uv venv /tmp/venv-marque && VIRTUAL_ENV=/tmp/venv-marque uv pip install cairosvg pillow fonttools brotli uharfbuzz
#   cd / && /tmp/venv-marque/bin/python <dépôt>/scripts/brand-assets.py
# Charte : docs/BRAND.md. Couleurs plates, aucun dégradé.
import io
import os

import cairosvg
import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ASSETS = os.path.join(ROOT, 'assets')
FONT = os.path.join(ROOT, 'src', 'renderer', 'fonts', 'BricolageGrotesque-latin.woff2')
BROWN, PEACH, CORAL = '#2B1B14', '#FBE2D3', '#FF6B45'  # DA Ay : encre, fond pêche, corail
INK_LIGHT, INK_DARK = '#2B1B14', '#F4E9DE'  # encre du mot-symbole sur fond clair / sombre


def mark(small=False):
    """Le signe : carré brun aux coins doux (rayon 23 %), A « Tente » pêche à bouts ronds, barre corail en socle.
    small : variante pour 16-32 px (1 px = 16 unités à 16 px) : trait plus épais, barre plus haute, mêmes proportions."""
    if small:
        a, sw, bar = 'M60 152 Q72 80 128 42 Q184 80 196 152', 48, (48, 192, 160, 32)  # barre sur 2 px pleins à 16 px
    else:
        a, sw, bar = 'M66 164 Q78 82 128 42 Q178 82 190 164', 38, (58, 204, 140, 22)  # tracé de la DA (M66 178 Q78 96 128 56 Q178 96 190 178) remonté de 14
    bx, by, bw, bh = bar
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <rect width="256" height="256" rx="58" fill="{BROWN}"/>
  <path d="{a}" fill="none" stroke="{PEACH}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="{bx}" y="{by}" width="{bw}" height="{bh}" rx="{bh / 2:g}" fill="{CORAL}"/>
</svg>
"""


def wordmark(color, text='AyBar', wght=700, opsz=40, tracking=-0.03):
    """« AyBar » en Bricolage Grotesque 700, converti en tracés (crénage de la police, approche -0,03 em comme
    les titres de la DA) : le SVG n'a besoin d'aucune police."""
    font = TTFont(FONT)
    font.flavor = None
    buf = io.BytesIO()
    font.save(buf)
    hbfont = hb.Font(hb.Face(buf.getvalue()))
    hbfont.set_variations({'wght': wght, 'opsz': opsz})
    upem = font['head'].unitsPerEm
    run = hb.Buffer()
    run.add_str(text)
    run.guess_segment_properties()
    hb.shape(hbfont, run)
    pen, x = SVGPathPen(None, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')), 0
    xs = []
    for info, pos in zip(run.glyph_infos, run.glyph_positions):
        # axe y de la police vers le haut, celui du SVG vers le bas
        hbfont.draw_glyph_with_pen(info.codepoint, TransformPen(pen, (1, 0, 0, -1, x + pos.x_offset, -pos.y_offset)))
        xs.append(x)
        x += pos.x_advance + tracking * upem
    extents = [hbfont.get_glyph_extents(i.codepoint) for i in run.glyph_infos]
    left = min(xs[i] + e.x_bearing for i, e in enumerate(extents))
    right = max(xs[i] + e.x_bearing + e.width for i, e in enumerate(extents))
    top = -max(e.y_bearing for e in extents)
    bottom = -min(e.y_bearing + e.height for e in extents)
    pad = 0.04 * upem
    vb = (left - pad, top - pad, right - left + 2 * pad, bottom - top + 2 * pad)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="{' '.join(f'{v:g}' for v in (round(n) for n in vb))}" width="{round(vb[2] / vb[3] * 42)}" height="42">
  <path d="{pen.getCommands()}" fill="{color}"/>
</svg>
"""


def png(svg, size):
    return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=svg.encode(), output_width=size, output_height=size))).convert('RGBA')


def main():
    big, small = mark(), mark(small=True)
    files = {'logo.svg': big, 'wordmark.svg': wordmark(INK_LIGHT), 'wordmark-on-dark.svg': wordmark(INK_DARK)}
    for name, svg in files.items():
        with open(os.path.join(ASSETS, name), 'w', encoding='utf8') as f:
            f.write(svg)
    png(big, 1024).save(os.path.join(ASSETS, 'icon.png'), optimize=True)
    png(small, 32).save(os.path.join(ASSETS, 'tray.png'), optimize=True)
    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    imgs = [png(small if s <= 32 else big, s) for s in sizes]
    imgs[-1].save(os.path.join(ASSETS, 'icon.ico'), sizes=[(s, s) for s in sizes], append_images=imgs[:-1])


if __name__ == '__main__':
    main()
