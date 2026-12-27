# Travailler sur AyBar (pour une IA ou un dev)

AyBar remplace la barre des tâches de Windows par un dock personnalisable (Electron, sans framework).
Le [dépôt public](https://github.com/aymanmechal/AyBar) contient l’application ; le site est un projet séparé.

## À lire d’abord

1. Commence chaque conversation par `CURRENT.md` : état, prochaine action et essais à confirmer.
2. Consulte seulement ce qui sert à la demande : `PLAN.md` pour le périmètre validé, `docs/ARCHITECTURE.md`
   pour le code, `README.md` pour l’installation, `docs/CDC.md` pour les exigences et l’historique.
3. En fin de tâche, actualise `CURRENT.md` si l’état change : date, prochaine action, résultats et blocages.
   Reste sous 80 lignes. Retire les tâches terminées ; ne recopie pas l’historique du CDC.

## L'auteur

- Ayman. Il écrit en français familier : **réponds en français**, court et clair, sans jargon inutile.
- Il teste sur son vrai PC (Ryzen 5 5600X, RX 590, deux écrans : le principal à (0,0), le second à gauche).
  AyBar est sa vraie barre des tâches : une erreur la casse pour lui tout de suite.
- Dis ce que tu as vraiment testé et ce que tu n'as pas pu tester (un clic réel dans le dock, par exemple).

## Règles

- **Interface en français**, tutoiement, boutons qui disent leur action, pas d'émoji.
- **DA « Ay »** : fond pêche `#FBE2D3`, corail `#FF6B45` en accent, jamais de texte blanc sur le corail.
- **Léger avant tout** : AyBar tourne pendant les jeux. Rien de bloquant dans le fil principal, minuteries par
  `timers.every`, commandes par `core/proc.js` (voir ARCHITECTURE).
- **Aucune fenêtre de console visible** : toute commande lancée a `windowsHide: true`.
- **Pas de télémétrie.** Signale toute nouvelle connexion et documente-la dans « Privacy » du README.

## Où ranger le code

- `src/main/main.js` : démarrage, arrêt et branchements. Réutilise les modules existants.
- `src/main/features/` : une fonctionnalité par dossier ; `src/main/platform/` : échanges avec le système.
- `src/renderer/js/widgets/` : une famille par fichier ; `src/renderer/js/core/` : éléments communs.
- `src/renderer/styles/` : styles. Déclare les nouveaux fichiers de l’interface dans `src/renderer/index.html`.
- Limite de 600 lignes par fichier JavaScript de `src/`. Découpe par rôle plutôt que de tasser.

## Vérifier sans déranger Ayman

```powershell
npm ci --ignore-scripts  # installation minimale pour les contrôles sans fenêtre
npm run check:local      # ESLint, architecture, tests unitaires Node
```

- Avant tout commit, lance `npm run check:local`. Ne modifie pas un test pour masquer un échec.
- Pour vérifier la branche sans ouvrir de fenêtre sur le PC d’Ayman, envoie-la sur GitHub avec son accord.
  Attends la réussite de `npm run check` et des tests Windows et Linux en CI avant l’intégration à `main`.
- **Sur le PC d’Ayman, sans son accord explicite, ne lance ni Electron ni aucun test visuel**, même
  avec `AYBAR_FAKE=1`. Les captures peuvent prendre le focus et les tests d’interface déplacent la souris.
- Utilise la CI GitHub pour `npm run check` (contrôles locaux puis `scripts/smoke.js`), les captures
  et les tests Windows. Les commandes de lancement et de dépannage sont dans `README.md`.
- Ne modifie pas ses réglages ni ses données sans demande explicite. Aucun secret dans le dépôt ;
  `.env.example` ne contient que des noms. AyBar ne charge pas automatiquement les fichiers `.env`.
- Fais seulement les changements demandés. Un commit clair par étape vérifiée. Pas de `push --force`.

## Tickets

Les tickets sont les issues GitHub du dépôt. Quand un ticket est fini, ferme-le :
- mets `closes #N` dans le message du commit poussé sur main : GitHub le ferme tout seul ;
- sinon, ferme-le à la main (`gh issue close N --comment "<ce qui a été fait, version X.Y.Z>"`) ;
- vérifie ensuite qu'il est bien fermé.

## Publier une version

Une modification de documentation ou d’outillage seule ne justifie pas de nouvelle version.
Pour une publication autorisée :

1. Monter `version` dans `package.json` et ajouter les nouveautés datées en tête de `src/renderer/js/changelog.js`.
   Ce texte alimente la publication GitHub et Réglages → À propos.
2. Vérifier localement, créer le commit `<ce qui change> ; version X.Y.Z`, puis l’envoyer sur `main`.
3. Attendre la réussite de la CI sur ce commit avant de poser et d’envoyer **seulement** son tag `vX.Y.Z`.
4. Vérifier le succès de « Publication » et les fichiers disponibles sur GitHub Releases. Les installations
   existantes recherchent les mises à jour toutes les 4 h.
5. Actualiser `CURRENT.md` et `docs/CDC.md` (commit `CDC : X.Y.Z publiée`).

Pour installer tout de suite chez Ayman : `AyBar-Setup-X.Y.Z.exe /S` depuis la release. Relance AyBar par
`explorer.exe "<chemin>\AyBar.exe"`, jamais depuis une console : sinon, fermer cette console ferme AyBar.
