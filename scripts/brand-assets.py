# Logo AyBar : écrit assets/logo.svg et assets/wordmark.svg, puis en tire icon.png, icon.ico et tray.png.
# Outil de marque, hors dépendances du projet. Lancement (Linux) :
#   uv venv /tmp/venv-marque && VIRTUAL_ENV=/tmp/venv-marque uv pip install cairosvg pillow
#   cd / && /tmp/venv-marque/bin/python <dépôt>/scripts/brand-assets.py
import io
import os

import cairosvg
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ASSETS = os.path.join(ROOT, 'assets')
IRIS_1, IRIS_2 = '#cf75ff', '#5976ff'  # --brand-1 / --brand-2 de tokens.css


def mark(small=False):
    """Le signe : un « A » (chevron) posé sur la barre, blancs sur le carré Iris.
    small : traits plus épais et marges réduites, pour rester net en 16-32 px."""
    if small:
        sq, rx, stroke, chev, bar = 0, 64, 40, (74, 144, 128, 62, 182), (54, 176, 148, 32)
    else:
        sq, rx, stroke, chev, bar = 8, 60, 30, (80, 144, 128, 66, 176), (64, 176, 128, 28)
    x1, yb, xa, ya, x2 = chev
    bx, by, bw, bh = bar
    side = 256 - 2 * sq
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="iris" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{IRIS_1}"/><stop offset="1" stop-color="{IRIS_2}"/>
    </linearGradient>
    <radialGradient id="sheen" cx=".28" cy="0" r=".95">
      <stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="{sq}" y="{sq}" width="{side}" height="{side}" rx="{rx}" fill="url(#iris)"/>
  <rect x="{sq}" y="{sq}" width="{side}" height="{side}" rx="{rx}" fill="url(#sheen)"/>
  <path d="M{x1} {yb} L{xa} {ya} L{x2} {yb}" fill="none" stroke="#fff" stroke-width="{stroke}" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="{bx}" y="{by}" width="{bw}" height="{bh}" rx="{bh / 2}" fill="#fff"/>
</svg>
"""


# Mot-symbole : lettres d'un seul trait (rond), dessinées ici, sans police. Ligne de base 30, capitales 6, bas de casse 14.
SW = 4.6
LETTERS = [  # (tracé avec x relatif à 0, largeur du dessin)
    ('M0 30 L9 6 L18 30 M3.4 21 H14.6', 18),                                   # A
    ('M0 14 L7 30 M13 14 L4 38', 13),                                            # y
    ('M0 6 V30 M0 6 H6 A5.75 5.75 0 0 1 6 17.5 H0 M0 17.5 H7 A6.25 6.25 0 0 1 7 30 H0', 13.25),  # B
    ('M16 14 V30 M16 22 A8 8 0 1 0 16 22.01', 16),                              # a (rond + fût)
    ('M0 14 V30 M0 21 A7 7 0 0 1 7 14', 7),                                      # r
]
GAPS = [4.2, 5.2, 5.6, 5.4]  # approches (espace entre deux dessins), réglées à l'œil


def wordmark():
    import re
    x, parts = SW / 2 + 1, []
    for i, (d, w) in enumerate(LETTERS):
        shifted = re.sub(r'([MLHA])([^MLHAV]*)', lambda m: m.group(1) + shift(m.group(1), m.group(2), x), d)
        parts.append(shifted)
        x += w + (GAPS[i] + SW if i < len(GAPS) else 0)
    width = round(x + SW / 2 + 1, 2)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} 42" width="{round(width * 3)}" height="126">
  <defs>
    <linearGradient id="iris" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="{IRIS_1}"/><stop offset="1" stop-color="{IRIS_2}"/>
    </linearGradient>
  </defs>
  <path d="{' '.join(parts)}" fill="none" stroke="url(#iris)" stroke-width="{SW}" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
"""


def shift(cmd, args, dx):
    n = [float(v) for v in args.split()]
    if cmd in 'ML':
        n[0] += dx
    elif cmd == 'H':
        n[0] += dx
    elif cmd == 'A':
        n[5] += dx
    return ' '.join(f'{v:g}' for v in n) + ' '


def png(svg, size):
    return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=svg.encode(), output_width=size, output_height=size))).convert('RGBA')


def main():
    big, small = mark(), mark(small=True)
    with open(os.path.join(ASSETS, 'logo.svg'), 'w', encoding='utf8') as f:
        f.write(big)
    with open(os.path.join(ASSETS, 'wordmark.svg'), 'w', encoding='utf8') as f:
        f.write(wordmark())
    png(big, 1024).save(os.path.join(ASSETS, 'icon.png'), optimize=True)
    png(small, 32).save(os.path.join(ASSETS, 'tray.png'), optimize=True)
    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    imgs = [png(small if s <= 32 else big, s) for s in sizes]
    imgs[-1].save(os.path.join(ASSETS, 'icon.ico'), sizes=[(s, s) for s in sizes], append_images=imgs[:-1])


if __name__ == '__main__':
    main()
