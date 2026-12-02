# Logo AyBar : écrit assets/logo.svg et les deux mots-symboles, puis en tire icon.png, icon.ico et tray.png.
# Outil de marque, hors dépendances du projet. Lancement (Linux) :
#   uv venv /tmp/venv-marque && VIRTUAL_ENV=/tmp/venv-marque uv pip install cairosvg pillow
#   cd / && /tmp/venv-marque/bin/python <dépôt>/scripts/brand-assets.py
# Charte : docs/BRAND.md. Couleurs plates, aucun dégradé, angles vifs.
import io
import os
import re

import cairosvg
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ASSETS = os.path.join(ROOT, 'assets')
INK, PAPER, SIGNAL = '#141414', '#f2f0ea', '#ffcc00'  # --ink / --paper / --brand de tokens.css


def mark(small=False):
    """Le signe : un « A » sans barre transversale (papier, pieds coupés à l'horizontale) au-dessus de la barre jaune,
    sur un carré encre. small : calé sur la grille de 16 px (1 px = 16 unités), jambages plus épais, pour 16-32 px."""
    if small:
        top, base, xl, foot, bar = 32, 176, 40, 56, (16, 192, 224, 48)
    else:
        top, base, xl, foot, bar = 52, 172, 62, 42, (48, 192, 160, 28)
    xr = 256 - xl
    inner = base - (base - top) * foot / (128 - xl)  # sommet intérieur : côtés intérieurs parallèles aux côtés extérieurs
    pts = [(xl, base), (128, top), (xr, base), (xr - foot, base), (128, inner), (xl + foot, base)]
    bx, by, bw, bh = bar
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <rect width="256" height="256" fill="{INK}"/>
  <path d="M{' L'.join(f'{x:g} {y:g}' for x, y in pts)} Z" fill="{PAPER}"/>
  <rect x="{bx}" y="{by}" width="{bw}" height="{bh}" fill="{SIGNAL}"/>
</svg>
"""


# Mot-symbole : lettres d'un seul trait, dessinées ici, sans police. Ligne de base 30, capitales 6, bas de casse 14.
# Bouts droits et angles vifs ; la barre jaune souligne « Bar », comme dans le signe.
SW = 4.4
LETTERS = [  # (tracé avec x relatif à 0, largeur du dessin)
    ('M0 30 L9 6 L18 30 M3.4 21 H14.6', 18),                                   # A
    ('M0 14 L7 30 M13 14 L4 38', 13),                                            # y
    ('M0 6 V30 M0 6 H6 A5.75 5.75 0 0 1 6 17.5 H0 M0 17.5 H7 A6.25 6.25 0 0 1 7 30 H0', 13.25),  # B
    ('M16 14 V30 M16 22 A8 8 0 1 0 16 22.01', 16),                              # a (rond + fût)
    ('M0 14 V30 M0 21 A7 7 0 0 1 7 14', 7),                                      # r
]
GAPS = [4.2, 5.2, 5.6, 5.4]  # approches (espace entre deux dessins), réglées à l'œil


def shift(cmd, args, dx):
    n = [float(v) for v in args.split()]
    if cmd in 'MLH':
        n[0] += dx
    elif cmd == 'A':
        n[5] += dx
    return ' '.join(f'{v:g}' for v in n) + ' '


def wordmark(color):
    x, parts, starts = SW / 2 + 1, [], []
    for i, (d, w) in enumerate(LETTERS):
        starts.append(x)
        parts.append(re.sub(r'([MLHA])([^MLHAV]*)', lambda m: m.group(1) + shift(m.group(1), m.group(2), x), d))
        x += w + (GAPS[i] + SW if i < len(GAPS) else 0)
    width = round(x + SW / 2 + 1, 2)
    bar_x = starts[2] - SW / 2
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} 42" width="{round(width * 3)}" height="126">
  <path d="{' '.join(parts)}" fill="none" stroke="{color}" stroke-width="{SW}" stroke-linecap="square" stroke-linejoin="miter"/>
  <rect x="{bar_x:g}" y="35" width="{round(width - 1 - bar_x, 2):g}" height="4" fill="{SIGNAL}"/>
</svg>
"""


def png(svg, size):
    return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=svg.encode(), output_width=size, output_height=size))).convert('RGBA')


def main():
    big, small = mark(), mark(small=True)
    files = {'logo.svg': big, 'wordmark.svg': wordmark(INK), 'wordmark-on-dark.svg': wordmark(PAPER)}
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
