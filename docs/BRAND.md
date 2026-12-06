# AyBar · charte de marque

Ce qu'il faut savoir pour que tout ce qui porte le nom AyBar se ressemble.

## Direction

**Chaude et précise : fond pêche (ou brun encre), un seul corail plat au bon endroit, coins doux, presque rien qui bouge.**
C'est la direction artistique personnelle d'Ayman, appelée **Ay** (`/home/ayman/Documents/DA/DA.md`). Une barre des tâches
se regarde cent fois par jour du coin de l'œil : elle doit se lire tout de suite et se faire oublier.

Violations délibérées (ce qu'on refuse de faire « comme tout le monde ») :

1. **Aucun dégradé, aucun violet, aucun blanc clinique.** L'accent est un corail plat (`#FF6B45`), posé sur du pêche ou du
   brun. Le texte posé sur le corail est foncé (`#2A1004`), jamais blanc. Le thème Iris (violet) reste un choix dans
   Réglages → Accent, ce n'est pas l'identité.
2. **Le caractère est dans les titres, pas dans les décorations.** Titres et gros chiffres en Bricolage Grotesque 700,
   le reste en Instrument Sans. Pas d'icône décorative, pas d'emoji.
3. **Opaque par défaut.** Le dock et les panneaux du style Ay sont pleins ; le verre dépoli est réservé aux bulles.
   Glass et Liquid Glass restent proposés pour ceux qui veulent voir leur fond d'écran.
4. **La barre de l'accent apparaît sans animation.** Le widget dont le panneau est ouvert porte une barre de 16 × 3 px,
   collée au bord de l'écran, qui s'affiche d'un coup (0 ms). C'est la barre corail du logo.

## Style principal : Ay

Depuis la version 1.0.25, le style par défaut d'AyBar est **Ay** (appelé « Pêche » en 1.0.25 ; la clé interne reste
`peche` : `src/renderer/styles/themes/peche.css`, `style: 'peche'` dans la config). Fond pêche `#FBE2D3` et surfaces crème
`#FFF6EF` en clair, brun encre `#1C1512` / `#261D18` en sombre, un seul accent corail (`#FF6B45` / `#FF7650`) avec un texte
foncé `#2A1004` posé dessus. Titres et gros chiffres en Bricolage Grotesque, texte en Instrument Sans (fichiers dans
`src/renderer/fonts/`, licence OFL jointe, rien n'est chargé sur Internet). Boutons à coins de 10 px, panneaux de 12 px,
ombres brunes décalées vers le bas, verre dépoli seulement pour les bulles.

**Solide** (encre `#141414`, papier `#f2f0ea`, jaune `#ffcc00`, angles vifs) était l'identité d'avant 1.0.25. Il reste
proposé avec les autres styles ; ses règles sont plus bas (Couleurs, Formes). Les utilisateurs d'avant sont passés une
fois sur Ay à la mise à jour ; leur mode clair / sombre et leur accent sont gardés.

## Nom

- **AyBar**, en un mot, A et B majuscules. Jamais « Aybar », « AYBAR » ni « Ay Bar ».
- Ce qu'on dit d'AyBar : **« Une barre des tâches pour Windows, faite par Ayman. »** Pas de slogan.
  Quand il faut convaincre, on donne des chiffres mesurés (mémoire, temps d'ouverture d'un panneau, nombre de widgets)
  avec la date et la machine de la mesure.

## Ton de voix

- Français simple, tutoiement, phrases courtes. On dit ce qui se passe, pas comment c'est codé.
- Pas de « Oups ! », pas d'emoji dans l'interface, pas de triplets (« Plus vite. Plus simple. Plus calme. »),
  pas de tirets de pause, pas de « fluide », « sans effort », « intuitif », « seamless ».
- Un bouton dit son action : « La masquer », « Fermer l'accueil », « Régler », « Mettre à jour ». Jamais « OK » ni « Valider ».
- Un état vide dit pourquoi c'est vide et quoi faire ; un message d'erreur dit ce qui a échoué et ce qu'AyBar fait ensuite
  (ex. « Lecture impossible pour le moment · nouvel essai dans 5 s »).
- On ne se compare à aucun autre produit.

## Couleurs

Marque (logo, mot-symbole, style Ay) :

| Rôle | Valeur |
|---|---|
| Brun encre : carré du logo, mot-symbole sur fond clair | `#2B1B14` |
| Pêche : « A » du logo, fond clair du style Ay | `#FBE2D3` |
| Crème : carré du logo en version claire, surfaces | `#FFF6EF` |
| Crème encre : mot-symbole sur fond sombre | `#F4E9DE` |
| Corail : barre du logo, accent du style Ay (`#FF7650` en sombre) | `#FF6B45` |

Style Solide (et accent par défaut de Glass et Liquid Glass) :

| Rôle | Valeur | Token (`src/renderer/styles/tokens.css`) |
|---|---|---|
| Encre : fond du dock Solide sombre, texte sur le jaune | `#141414` | `--ink` |
| Papier : fond clair du style Solide | `#f2f0ea` | `--paper` |
| Jaune : accent sur fond sombre | `#ffcc00` | `--brand` |
| Jaune assombri : accent et texte sur fond clair | `#6b5000` | `--brand-light` |
| États (sombre) | `#30d158` / `#ff9f0a` / `#ff453a` | `--good` / `--warn` / `--bad` |

- Le jaune n'est plus la couleur de la marque : c'est l'accent par défaut de Solide, Glass et Liquid Glass.
  Le style Ay redéfinit `--brand` en corail. Les autres styles gardent leur accent.
- Neutres : ceux de chaque style (`--fg`, `--fg2`, `--fg3`, `--panel`, `--row`). Pas de gris « en dur ».
- Contrastes vérifiés (WCAG 2.1, calculés sur les tokens, ligne de panneau sur fond d'écran noir puis blanc) :

| Style · mode | `--fg` | `--fg2` | `--fg3` | accent / panneau | texte / accent |
|---|---|---|---|---|---|
| Solide · sombre | 14,3 / 14,3 | 7,0 / 7,0 | 4,8 / 4,8 | 11,7 / 11,7 | 12,2 / 12,2 |
| Solide · clair | 18,4 / 18,4 | 6,8 / 6,8 | 5,2 / 5,2 | 7,0 / 7,0 | 7,6 / 7,6 |
| Glass · sombre | 15,2 / 10,7 | 7,1 / 5,5 | 5,8 / 4,6 | 11,4 / 8,2 | 12,2 / 12,2 |
| Glass · clair | 17,2 / 18,5 | 5,5 / 5,6 | 4,8 / 4,9 | 5,4 / 7,1 | 7,6 / 7,6 |
| Liquid Glass · sombre | 16,5 / 3,0 | 9,1 / 2,3 | 4,5 / 1,7 | 12,8 / 2,2 | 12,2 / 12,2 |
| Liquid Glass · clair | 11,1 / 19,4 | 4,5 / 5,5 | 2,5 / 2,7 | 2,4 / 7,4 | 7,6 / 7,6 |

  AA demande 4,5 pour le texte. Glass et surtout Liquid Glass sont translucides : sur un fond d'écran clair en mode sombre
  (ou l'inverse), leur texte secondaire passe sous 4,5. C'est le prix du verre, et la raison pour laquelle le style par
  défaut (Ay) est opaque. Ay : tous les textes passent AA en clair comme en sombre (voir la DA d'Ayman).

## Typographie

- Style Ay et marque : Bricolage Grotesque 700 (approche -0,025 em) pour les titres, les gros chiffres et le mot-symbole ;
  Instrument Sans pour le texte (400), les libellés (500) et les boutons (600).
- Les autres styles gardent la police de Windows : `--font` (Segoe UI Variable Text) et `--font-num` (Segoe UI Variable
  Display) pour les chiffres et les titres.
- Chiffres tabulaires partout (`font-variant-numeric: tabular-nums`) : rien ne bouge quand une valeur change.
- Titres de panneau : 15 px, graisse 650. En-têtes de section : 10,5 px en capitales espacées. Texte courant : 12-13 px.
  Numéros d'étape (accueil) : 15 px gras, couleur de l'accent, sans pastille.

## Formes

- Style Ay : dock 16 px, tuiles 11 px, panneaux 12 px, boutons et champs 10 px, petits éléments 6 px. Pas de coin vif,
  pas de bouton en pilule (pilule réservée aux étiquettes et pastilles).
- Style Solide : dock `--radius` (6 px), tuiles `--tile-r` (4 px), panneaux `--r-panel` (4 px), boutons et champs `--r-ctl`
  (3 px), infobulles `--r-sm` (2 px). Ronds : interrupteurs, pastilles d'accent, bouton de lecture, anneaux de mesure.
  Liquid Glass, Catppuccin, Pop et Clay gardent leurs formes rondes (16 / 9 / 7 px).
- Ombres : Ay, brunes et décalées vers le bas, seulement pour ce qui flotte ; Solide, une seule courte sous les panneaux
  (`0 12px 32px`). Jamais d'ombre colorée ni de halo derrière le logo.

## Icônes

- Phosphor (licence MIT, `src/renderer/js/LICENSE-phosphor.txt`), embarquées en SVG dans `src/renderer/js/icons.js` : seules
  les icônes utilisées, générées par `scripts/phosphor-icons.js`. Rien n'est chargé sur Internet.
- Regular partout (un peu plus épais sous 16 px pour rester net). Bold sur les coches et dans les boutons pleins ;
  les styles Terminal et Pop dessinent tout en Bold. Duotone à la couleur d'accent pour les icônes des états vides.
- Une icône seule a une infobulle et un `aria-label`. Pas d'emoji ni de caractère Unicode à la place d'une icône.
- Les logos d'autres services (Claude, Discord…) restent dans leurs couleurs et ne sont jamais mélangés au logo AyBar.

## Mouvement

- Peu et court. Panneau : fondu et 4 px de glissement en `--t-fast` (0,12 s), sans zoom. Changement d'état : `--t-base` (0,2 s).
- `--spring` est réservé aux confirmations : case cochée, interrupteur. Seule autre exception, demandée par Ayman :
  le passage d'une étape à l'autre de l'accueil (14 px, 0,22 s).
- Pas de fondu sur les états vides, pas d'animation d'entrée sur l'accueil ni sur À propos.
- Survol : changement de fond, anneau de la couleur du texte ou couleurs inversées (bouton principal). Jamais d'agrandissement
  ni d'ombre portée. `transition: all` interdit : on nomme les propriétés.
- Aucune animation en boucle au repos. Mode économie, veille et « moins d'animations » du système coupent tout (`perf.css`).

## Logo

- **Système Ay :** un A fixe (la « Tente bombée » : jambes légèrement bombées vers l'extérieur, bouts ronds) et **un seul élément corail par projet**, au socle (sous le A) ou au cœur
  (dans le creux du A). Source : `/home/ayman/Documents/DA/logo-systeme.html`.
- **Le signe d'AyBar :** le A pêche (`#FBE2D3`), trait de 38 / 256 à bouts et angles arrondis, remonté de 14 / 256,
  au-dessus d'**une barre corail** (`#FF6B45`, 140 × 22, bouts ronds) en socle, sur un **carré brun encre** (`#2B1B14`)
  aux coins doux (rayon 58 / 256, soit 23 %). Le A, c'est Ay ; la barre, c'est la barre des tâches (et celle sous le
  widget ouvert).
- **Version claire** (fond sombre où le brun disparaît) : carré crème `#FFF6EF`, A brun `#2B1B14`, même barre corail.
- Fichiers (sources dans `assets/`, regénérés par `scripts/brand-assets.py`, couleurs plates, aucun dégradé) :
  - `logo.svg` : le signe ;
  - `wordmark.svg` (lettres brun encre `#2B1B14`, pour fond clair) et `wordmark-on-dark.svg` (lettres crème `#F4E9DE`,
    pour fond sombre) : « AyBar » en Bricolage Grotesque 700, converti en tracés (aucune police dans le SVG) ;
  - `icon.png` (1024 px), `icon.ico` (16 à 256 px), `tray.png` (32 px), transparents hors des coins arrondis.
    De 16 à 32 px, une variante calée sur la grille de 16 px : trait plus épais, barre plus haute (2 px pleins à 16 px).
- Dans l'app : `Icons.aybar(taille)` et `Icons.wordmark(hauteur)` affichent ces fichiers (le mot-symbole suit le mode clair
  ou sombre), jamais une copie redessinée.
- Règles :
  - marge libre d'au moins un quart de la largeur du signe autour de lui ;
  - taille minimale : 16 px pour le signe, 14 px de haut pour le mot-symbole ;
  - ne pas changer les couleurs ni le tracé du A, ne pas ajouter d'ombre, de halo ni de dégradé, ne pas remettre de coins vifs ;
  - un seul élément corail : pas de deuxième barre, pas de point en plus ;
  - le mot-symbole se pose à droite du signe ou dessous, jamais au-dessus.
