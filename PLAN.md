# Plan de remise à niveau d’AyBar

Validé le 27 décembre 2026. Pour le travail en cours et les vérifications restantes, voir [CURRENT.md](CURRENT.md).

## But

Reprendre le projet sans relire tout son historique et vérifier le code sans interrompre le bureau d’Ayman.
L’application, ses réglages et ses tests visuels restent inchangés.

## Organisation retenue

```text
CURRENT.md                état actuel et prochaine action
PLAN.md                   décisions et périmètre de la remise à niveau
AGENTS.md + CLAUDE.md     consignes communes aux assistants
README.md                 installation, développement et publication
docs/ARCHITECTURE.md      organisation du code et règles techniques
docs/CDC.md               exigences, essais et historique des versions
```

## Étapes validées

| Étape | Risque | Vérification | État |
| --- | --- | --- | --- |
| 1. Donner un point de reprise dans `CURRENT.md` | Faible | Version comparée à `package.json` et au CDC | Fait |
| 2. Séparer le plan de l’historique | Faible | Liens entre les documents, CDC intact | Fait |
| 3. Centraliser les consignes dans `AGENTS.md` | Faible | `CLAUDE.md` renvoie uniquement à ces consignes | Fait |
| 4. Actualiser les guides et protéger les fichiers `.env` | Faible | Commandes comparées aux scripts, règles Git testées, modèle sans valeurs | Fait |
| 5. Ajouter `npm run check:local` | Faible | Même analyse et mêmes tests unitaires ; `npm run check` garde les tests visuels | Fait |

## Hors périmètre

Un découpage de `scripts/smoke.js` ou `src/main/platform/system.ps1` demanderait des essais dédiés sur Windows.
Ne l’envisager que si une modification précise le justifie, avec l’accord d’Ayman.
