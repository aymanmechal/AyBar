# AyBar — où on en est

Mis à jour le 27 décembre 2026 · Dernière version publiée : **1.0.64** (historique du presse-papiers).

**Prochaine action :** confirmer les trois actions ci-dessous avec Ayman sur sa version installée.
La remise à niveau concerne les guides et la vérification locale. Pas de nouvelle version à publier.

## À vérifier sur Windows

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
| Tests unitaires sans fenêtre | 4 réussis | 4 réussis |
| Interface, captures et installeur | Dernière version validée sur GitHub | Voir les [résultats Windows et Linux du dernier passage sur main](https://github.com/aymanmechal/AyBar/actions/workflows/ci.yml?query=branch%3Amain) |

## Pour reprendre

Lire les [consignes](AGENTS.md) et le [plan validé](PLAN.md). Ne pas lancer AyBar ni les tests visuels sur le PC d’Ayman sans son accord.
