# Travailler sur AyBar (pour une IA ou un dev)

AyBar remplace la barre des tâches de Windows (Electron, sans framework). Dépôt public :
`github.com/aymanmechal/AyBar`. Le site est à côté : `../aybar-site` (dossier `Bureau\Projets\AyBar\`).

## À lire d'abord

1. `docs/ARCHITECTURE.md` : les couches, les règles qui gardent la barre fluide, comment ajouter une fonctionnalité.
2. `docs/CDC.md` : ce qui est fait, testé ou à faire, et l'historique des versions publiées.
3. `README.md` : ce que voit l'utilisateur (en anglais, avec « En bref » en français).

## L'auteur

- Ayman. Il écrit en français familier : **réponds en français**, court et clair, sans jargon inutile.
- Il teste sur son vrai PC (Ryzen 5 5600X, RX 590, deux écrans : le principal à (0,0), le second à gauche).
  AyBar est sa vraie barre des tâches : une erreur la casse pour lui tout de suite.
- Dis ce que tu as vraiment testé et ce que tu n'as pas pu tester (un clic réel dans le dock, par exemple).

## Règles

- **Interface en français**, tutoiement, boutons qui disent leur action, pas d'émoji.
- **DA « Ay »** (`../../ma-da/DA.md`) : fond pêche `#FBE2D3`, corail `#FF6B45` en accent, jamais de texte blanc sur le corail.
- **Léger avant tout** : AyBar tourne pendant les jeux. Rien de bloquant dans le fil principal, minuteries par
  `timers.every`, commandes par `core/proc.js` (voir ARCHITECTURE).
- **Aucune fenêtre de console visible** : toute commande lancée a `windowsHide: true`.
- **Pas de télémétrie.** Les seules connexions sont listées dans « Privacy » du README : ne pas en ajouter sans le dire.
- Aucun fichier source de plus de 600 lignes : découpe plutôt que de tasser.
- Ne touche pas aux réglages d'Ayman (`%APPDATA%\AyBar\config.json`) sans le dire, sauf si c'est la demande.

## Commandes

```powershell
npm ci
npm start               # lance AyBar depuis les sources (quitte d'abord l'AyBar installé)
npm run check           # ESLint + scripts/check-arch.js + scripts/unit.js + scripts/smoke.js : doit passer avant tout commit
node scripts/unit.js    # tests sans fenêtre
npm run restore-taskbar # rend la barre Windows si AyBar est tombé
```

## Tickets

Les tickets sont les issues GitHub du dépôt. Quand un ticket est fini, ferme-le :
- mets `closes #N` dans le message du commit poussé sur main : GitHub le ferme tout seul ;
- sinon, ferme-le à la main (`gh issue close N --comment "<ce qui a été fait, version X.Y.Z>"`) ;
- vérifie ensuite qu'il est bien fermé.

## Publier une version

1. Monter `version` dans `package.json`.
2. Ajouter l'entrée en tête de `src/renderer/js/changelog.js` (date du jour, phrases courtes, ce que l'utilisateur voit).
   C'est le texte de la release GitHub et de Réglages → À propos.
3. `npm run check`, puis un commit : `<ce qui change> ; version X.Y.Z`.
4. `git tag vX.Y.Z` puis `git push` et `git push --tags`. Le workflow « Publication » construit l'installeur et le
   publie. Les AyBar installés se mettent à jour seuls (vérification toutes les 4 h).
5. Vérifier que les workflows « Publication » et « CI » finissent en succès.
6. Mettre à jour `docs/CDC.md` (version publiée), commit `CDC : X.Y.Z publiée`, push.

Pour installer tout de suite chez Ayman : `AyBar-Setup-X.Y.Z.exe /S` depuis la release. Relance AyBar par
`explorer.exe "<chemin>\AyBar.exe"`, jamais depuis une console : sinon, fermer cette console ferme AyBar.
