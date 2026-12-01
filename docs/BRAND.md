# AyBar · charte de marque

Courte et concrète : ce qu'il faut savoir pour que tout ce qui porte le nom AyBar se ressemble.

## Nom et promesse

- **AyBar**, en un mot, A et B majuscules. Jamais « Aybar », « AYBAR » ni « Ay Bar ».
- Promesse : **« Tout ton bureau, dans une barre calme. »**
  En anglais : *“Your whole desktop, in one calm bar.”*
- « Calme » est le mot clé : peu de bruit visuel, rien qui bouge sans raison, presque rien au processeur.

## Ton de voix

- Français simple, tutoiement, phrases courtes. On dit ce qui se passe, pas comment c'est codé.
- Chaleureux sans familiarité : « C'est parti », « Tu as la dernière version », pas de « Oups ! » ni d'emoji dans l'interface.
- Direct : un bouton dit l'action (« Mettre à jour », « La masquer »), un message d'erreur dit quoi faire.
- On ne se compare à aucun autre produit. On décrit ce que fait AyBar.

## Couleurs

| Rôle | Valeur | Token (`src/renderer/styles/tokens.css`) |
|---|---|---|
| Iris, haut du dégradé (violet) | `#cf75ff` | `--brand-1` |
| Iris, bas du dégradé (bleu) | `#5976ff` | `--brand-2` |
| Iris uni sur fond sombre (texte, accent) | `#9486ff` | `--brand` |
| Iris uni sur fond clair | `#5e4cf0` | `--brand-light` |
| Dégradé de marque (barre du widget ouvert) | `--brand-1 → --brand-2` | `--accent-mark` |
| États | `#30d158` / `#ff9f0a` / `#ff453a` | `--good` / `--warn` / `--bad` |

- Iris est l'accent par défaut des styles Glass, Liquid Glass et Solide. Les autres styles gardent leur accent.
- Le dégradé Iris va toujours du violet (en haut ou à gauche) au bleu (en bas ou à droite).
- Neutres : ceux de chaque style (`--fg`, `--fg2`, `--fg3`, `--panel`, `--row`). Pas de gris « en dur ».
- Le dégradé est réservé au logo, au mot-symbole et à la barre de marque. Partout ailleurs, l'accent est une couleur unie.

## Typographie

- Interface : `--font` (Segoe UI Variable Text, puis la police système).
- Chiffres et titres : `--font-num` (Segoe UI Variable Display), chiffres tabulaires (`font-variant-numeric: tabular-nums`)
  pour que rien ne bouge quand une valeur change.
- Titres de panneau : 15 px, graisse 650, approche −0,2 px. Texte courant : 12–13 px.

## Formes

- Rayons : dock `--radius` (15 px), tuiles `--tile-r` (10 px), panneaux `--r-panel` (16 px), contrôles `--r-ctl` (9 px),
  petits éléments `--r-sm` (7 px). Le logo suit la même famille : carré aux coins très arrondis (rayon ≈ 25 % du côté).
- Ombres : douces et longues sous les panneaux, un liseré clair en haut (`--dock-hl`). Jamais d'ombre colorée,
  sauf le halo Iris discret derrière le logo (accueil, À propos).

## Icônes

- Lucide (licence ISC), trait de 2 px (2,2 px en dessous de 14 px, 1,6 px au-dessus de 28 px), bouts arrondis.
- Les logos d'autres services (Claude, Discord…) restent dans leurs couleurs et ne sont jamais mélangés au logo AyBar.

## Mouvement

- Une courbe signature, `--ease` = `cubic-bezier(.22, 1, .36, 1)` : part vite, se pose en douceur.
  Un ressort, `--spring`, pour les petites confirmations (case cochée, interrupteur, logo de l'accueil).
- Trois durées : `--t-fast` 0,12 s (survol, sortie), `--t-base` 0,2 s (changement d'état), `--t-slow` 0,32 s (entrée d'un panneau).
- Ce qui apparaît monte de quelques pixels en fondu ; ce qui part disparaît plus vite qu'il n'est venu.
- Aucune animation en boucle au repos. Mode économie, veille et « moins d'animations » du système coupent tout (`perf.css`).
- Détail signature : le widget dont le panneau est ouvert porte une petite barre en dégradé Iris (14 × 3 px) côté bord
  de l'écran, la même barre que dans le logo.

## Logo

- Le signe : un **A** en chevron posé au-dessus d'**une barre**, en blanc sur le carré Iris. « Ay » au-dessus, « Bar » dessous.
- Fichiers (sources dans `assets/`, regénérés par `scripts/brand-assets.py`) :
  - `logo.svg` : le signe ; `wordmark.svg` : le mot-symbole AyBar, dessiné d'un seul trait en dégradé Iris ;
  - `icon.png` (1024 px), `icon.ico` (16 à 256 px ; dessin renforcé jusqu'à 32 px pour rester net), `tray.png` (32 px).
- Dans l'app : `Icons.aybar(taille)` et `Icons.wordmark(hauteur)` affichent ces fichiers, jamais une copie redessinée.
- Règles :
  - garder une marge libre d'au moins un quart de la largeur du signe autour de lui ;
  - taille minimale : 16 px pour le signe, 14 px de haut pour le mot-symbole ;
  - ne pas changer les couleurs, ne pas déformer, ne pas ajouter d'ombre ni de contour, ne pas faire tourner ;
  - le mot-symbole se pose à droite du signe ou dessous, jamais au-dessus ;
  - sur une photo chargée, utiliser le signe seul (son carré Iris fait le fond).
