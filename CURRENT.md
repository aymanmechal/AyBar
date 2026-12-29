# AyBar — où on en est

Mis à jour le 29 décembre 2026 · Dernière version publiée : **1.0.66** (passage à AyBar 2).

**Prochaine action :** Ayman passe à AyBar 2 depuis la bulle de la 1.0.66. La suite se fait dans le dépôt
[AyBar-2](https://github.com/aymanmechal/AyBar-2) ; AyBar 1 ne reçoit plus que des corrections.

## À vérifier sur Windows

### Version 1.0.66

Le vrai passage est vert sur GitHub, retour compris. Voir [CDC, point 8.326](docs/CDC.md).

- [ ] Bulle « AyBar 2 est là » → « Découvrir » → « Passer à AyBar 2 » : mêmes apps, même ordre, sur les deux écrans.

### Version 1.0.65

Testée sur GitHub avec une souris simulée. Voir [CDC, points 8.321 à 8.323](docs/CDC.md).

- [ ] Passer la souris sur les apps : elles grossissent sans saccade. Lancer une app : son icône saute jusqu'à la fenêtre.
- [ ] Ajouter « En ce moment » (clic droit → Personnaliser), changer le volume, lancer un minuteur, tourner la molette dessus.
- [ ] Choisir l'accent « Couleur du fond d'écran », puis changer de fond : la couleur suit en une minute au plus.

### Version 1.0.64

La lecture a été vérifiée sur un vrai PC, les interactions seulement en simulation.
Windows Server sur GitHub laisse l’historique désactivé. Voir [CDC, points 8.319 et 8.320](docs/CDC.md).

- [ ] Si l’historique est désactivé, vérifier le bouton « Activer » du panneau.
- [ ] Copier un texte de test, puis un autre. Sélectionner le premier dans AyBar et vérifier le collage.
- [ ] Supprimer uniquement cette entrée de test et vérifier sa disparition dans Win+V.

Noter le résultat dans le CDC. En cas d’échec, préciser l’action et le résultat observé ici.

## État de référence

| Contrôle | Avant | Après la remise à niveau |
| --- | --- | --- |
| Analyse du code et architecture | OK | OK avec `npm run check:local` |
| Tests unitaires sans fenêtre | 4 réussis | 7 réussis (1.0.65) |
| Interface, captures et installeur | Dernière version validée sur GitHub | Voir les [résultats Windows et Linux du dernier passage sur main](https://github.com/aymanmechal/AyBar/actions/workflows/ci.yml?query=branch%3Amain) |

## Pour reprendre

Lire les [consignes](AGENTS.md) et le [plan validé](PLAN.md). Ne pas lancer AyBar ni les tests visuels sur le PC d’Ayman sans son accord.
