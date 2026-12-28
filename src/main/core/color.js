'use strict';
// Couleur dominante d'une image, prête à servir d'accent. Pur calcul : aucun accès à Windows ni à Electron.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function toHsl(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
function toRgb(h, s, l) {
  const f = (n) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}
const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// Pixels BGRA (nativeImage.toBitmap) -> « #rrggbb », ou '' si l'image n'a pas de couleur franche (gris, noir et blanc).
// La teinte la plus présente, pondérée par sa saturation ; éclaircie jusqu'à porter un texte foncé (même règle que l'accent).
const BINS = 24;
function dominant(px) {
  const bins = Array.from({ length: BINS }, () => [0, 0, 0, 0]);
  let total = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    const b = px[i] / 255, g = px[i + 1] / 255, r = px[i + 2] / 255;
    const max = Math.max(r, g, b), sat = max ? (max - Math.min(r, g, b)) / max : 0;
    if (sat < 0.2 || max < 0.15) continue;
    const w = sat * sat * max, n = bins[Math.floor(toHsl(r, g, b)[0] / 360 * BINS) % BINS];
    n[0] += r * w; n[1] += g * w; n[2] += b * w; n[3] += w;
    total += w;
  }
  if (total / (px.length / 4) < 0.02) return '';
  // teintes voisines comptées ensemble : un dégradé à cheval sur deux cases ne perd pas contre un détail
  const near = (i) => [bins[(i + BINS - 1) % BINS], bins[i], bins[(i + 1) % BINS]];
  const weight = (i) => near(i).reduce((s, n) => s + n[3], 0);
  let best = 0;
  for (let i = 1; i < BINS; i++) if (weight(i) > weight(best)) best = i;
  const w = weight(best), [h, s, l0] = toHsl(...[0, 1, 2].map((c) => near(best).reduce((t, n) => t + n[c], 0) / w));
  const sat = clamp(s, 0.5, 0.85);
  let l = clamp(l0, 0.5, 0.7);
  while (l < 0.9 && luma(toRgb(h, sat, l)) < 0.62) l += 0.01;
  return '#' + toRgb(h, sat, l).map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}

module.exports = { dominant, luma };
