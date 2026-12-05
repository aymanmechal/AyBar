# AyBar · charte de marque

Ce qu'il faut savoir pour que tout ce qui porte le nom AyBar se ressemble.

## Direction

**Suisse, fonctionnelle : encre, papier et un seul jaune plat ; filets fins, angles vifs, presque rien qui bouge.**
Une barre des tâches se regarde cent fois par jour du coin de l'œil : elle doit se lire tout de suite et se faire oublier.

Violations délibérées (ce qu'on refuse de faire « comme tout le monde ») :

1. **Aucun dégradé, aucun violet.** L'accent est un jaune de signalisation plat (`#ffcc00`), posé sur de l'encre. Le thème
   Iris (violet) reste un choix dans Réglages → Accent, ce n'est plus l'identité.
2. **Angles vifs pour ce qui contient, rond seulement pour ce qui bascule.** Dock 6 px, panneaux et tuiles 4 px, boutons 3 px ;
   interrupteurs, pastilles de couleur et bouton de lecture sont ronds. Pas de « coins très arrondis partout ».
3. **Opaque par défaut.** Le style par défaut est Solide : pas de flou, pas de reflet, un filet d'1 px autour du dock et des
   panneaux. Glass et Liquid Glass restent proposés pour ceux qui veulent voir leur fond d'écran.
4. **La barre jaune apparaît sans animation.** Le widget dont le panneau est ouvert porte une barre jaune de 16 × 3 px,
   collée au bord de l'écran, qui s'affiche d'un coup (0 ms). C'est la même barre que dans le logo.

## Style principal : Pêche

Depuis la version 1.0.25, le style par défaut d'AyBar est **Pêche** (`src/renderer/styles/themes/peche.css`), tiré de la
direction artistique personnelle d'Ayman : fond pêche `#FBE2D3` et surfaces crème `#FFF6EF` en clair, brun encre
`#1C1512` / `#261D18` en sombre, un seul accent corail (`#FF6B45` / `#FF7650`) avec un texte foncé `#2A1004` posé dessus,
jamais blanc. Titres et gros chiffres en Bricolage Grotesque, texte en Instrument Sans (fichiers dans `src/renderer/fonts/`,
licence OFL jointe, rien n'est chargé sur Internet). Boutons à coins de 10 px, panneaux de 12 px, ombres brunes décalées
vers le bas, verre dépoli seulement pour les bulles.

Le reste de cette charte vaut toujours pour la marque (nom, ton, logo) et pour Solide, qui reste proposé avec les autres
styles. Les utilisateurs d'avant passent une fois sur Pêche à la mise à jour ; leur mode clair / sombre et leur accent
sont gardés, et l'ancien style se rechoisit dans Réglages → Apparence.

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

| Rôle | Valeur | Token (`src/renderer/styles/tokens.css`) |
|---|---|---|
| Encre : carré du logo, fond du dock Solide, texte sur le jaune | `#141414` | `--ink` |
| Papier : « A » du logo, fond clair du style Solide | `#f2f0ea` | `--paper` |
| Jaune AyBar : barre du logo, accent sur fond sombre | `#ffcc00` | `--brand` |
| Jaune assombri : accent et texte sur fond clair | `#6b5000` | `--brand-light` |
| États (sombre) | `#30d158` / `#ff9f0a` / `#ff453a` | `--good` / `--warn` / `--bad` |

- Le jaune AyBar est l'accent par défaut des styles Solide, Glass et Liquid Glass. Les autres styles gardent leur accent.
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
  (ou l'inverse), leur texte secondaire passe sous 4,5. C'est le prix du verre, et la raison pour laquelle Solide est
  le style par défaut.

## Typographie

- Une seule famille, celle de Windows : `--font` (Segoe UI Variable Text) et `--font-num` (Segoe UI Variable Display)
  pour les chiffres et les titres. C'est voulu : une barre des tâches doit avoir l'air d'appartenir au système.
  La hiérarchie vient de la taille et de la graisse, pas d'une deuxième police.
- Chiffres tabulaires partout (`font-variant-numeric: tabular-nums`) : rien ne bouge quand une valeur change.
- Titres de panneau : 15 px, graisse 650. En-têtes de section : 10,5 px en capitales espacées. Texte courant : 12-13 px.
  Numéros d'étape (accueil) : 15 px gras, en jaune, sans pastille.

## Formes

- Rayons : dock `--radius` (6 px), tuiles `--tile-r` (4 px), panneaux `--r-panel` (4 px), boutons et champs `--r-ctl` (3 px),
  infobulles `--r-sm` (2 px). Ronds : interrupteurs, pastilles d'accent, bouton de lecture, anneaux de mesure.
  Liquid Glass, Catppuccin, Pop et Clay gardent leurs formes rondes (16 / 9 / 7 px) : ce sont des styles au choix, pas l'identité.
- Ombres : une seule, courte, sous les panneaux (`0 12px 32px`). Pas d'ombre colorée, pas de halo derrière le logo.

## Icônes

- Lucide (licence ISC), trait de 2 px (2,2 px en dessous de 14 px, 1,6 px au-dessus de 28 px).
- Les logos d'autres services (Claude, Discord…) restent dans leurs couleurs et ne sont jamais mélangés au logo AyBar.

## Mouvement

- Peu et court. Panneau : fondu et 4 px de glissement en `--t-fast` (0,12 s), sans zoom. Changement d'état : `--t-base` (0,2 s).
- `--spring` est réservé aux confirmations : case cochée, interrupteur. Rien d'autre ne rebondit.
- Pas de fondu sur les états vides, pas d'animation d'entrée sur l'accueil ni sur À propos.
- Survol : changement de fond, anneau de la couleur du texte ou couleurs inversées (bouton principal). Jamais d'agrandissement
  ni d'ombre portée. `transition: all` interdit : on nomme les propriétés.
- Aucune animation en boucle au repos. Mode économie, veille et « moins d'animations » du système coupent tout (`perf.css`).

## Logo

- Le signe : un **A sans barre transversale** (papier, pieds coupés à l'horizontale) au-dessus d'**une barre jaune**,
  sur un **carré encre** à angles vifs. Le A, c'est Ay ; la barre jaune, c'est la barre (et celle sous le widget ouvert).
- Fichiers (sources dans `assets/`, regénérés par `scripts/brand-assets.py`, dessinés à la main, sans police ni dégradé) :
  - `logo.svg` : le signe ;
  - `wordmark.svg` (lettres encre, pour fond clair) et `wordmark-on-dark.svg` (lettres papier, pour fond sombre) :
    le mot-symbole AyBar d'un seul trait, « Bar » souligné de la barre jaune ;
  - `icon.png` (1024 px), `icon.ico` (16 à 256 px ; dessin calé sur la grille de 16 px jusqu'à 32 px), `tray.png` (32 px).
    Le carré encre sert de fond : l'icône se lit sur une barre des tâches claire comme sombre.
- Dans l'app : `Icons.aybar(taille)` et `Icons.wordmark(hauteur)` affichent ces fichiers (le mot-symbole suit le mode clair
  ou sombre), jamais une copie redessinée.
- Règles :
  - marge libre d'au moins un quart de la largeur du signe autour de lui ;
  - taille minimale : 16 px pour le signe, 14 px de haut pour le mot-symbole ;
  - ne pas changer les couleurs, ne pas arrondir les coins, ne pas ajouter d'ombre, de halo ni de dégradé ;
  - le mot-symbole se pose à droite du signe ou dessous, jamais au-dessus.
