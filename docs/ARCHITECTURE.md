# Architecture d'AyBar

AyBar = un processus principal Electron (Node) + une fenêtre de rendu par écran (HTML/JS, sans framework)
+ deux hôtes Windows permanents (`aybar-native.exe`, ou PowerShell en secours) qui parlent en JSON.

```
            rendu (src/renderer)                      processus principal (src/main)
 ┌───────────────────────────────┐  IPC   ┌──────────────────────────────────────────────┐
 │ core.js : registre, panneaux  │◄──────►│ preload.js (window.ay)                        │
 │ widgets/*.js : 1 fichier/widget│       │ features/  apps · claude · calendar · system  │
 └───────────────────────────────┘        │ dock/      fenêtre, AppBar, souris, plein écran│
                                          │ app/       tray, mises à jour                  │
                                          │ platform/  native.js ─► aybar-native.exe (JSON)│
                                          │ core/      config, état, log, bus, proc        │
                                          └──────────────────────────────────────────────┘
```

## Les couches (processus principal)

| Couche | Rôle | Peut importer |
|---|---|---|
| `core/` | socle sans métier : `log`, `config` (+ `cfg.events`), `state`, `constants`, `util`, `timers`, `bus`, `proc`, `profile` | `core` |
| `platform/` | pont Windows : `native.js` (hôtes `helper` et `sys`), `taskbar.js`, `shortcut.js` (.lnk en cache), scripts `.ps1`, `native/host.cs` | `core`, `platform` |
| `dock/` | la fenêtre du dock : écrans, AppBar (espace réservé), plein écran, souris, maximisé, thème, veille | `core`, `platform`, `dock` |
| `features/` | **une fonctionnalité = un dossier**, qui déclare elle-même ses canaux IPC | tout sauf `app` |
| `app/` | icône de notification, mises à jour | tout sauf `features` |
| `main.js` | démarrage et arrêt **uniquement** | tout |

Le dock n'importe jamais une fonctionnalité : il annonce un fait sur le **bus** (`core/bus.js`), les
fonctionnalités réagissent :

- `dock:loaded` (fenêtre) : un dock vient de (re)charger son interface, il faut lui renvoyer les données ;
- `wake` : sortie de veille, on relance les sondages.

## Règles qui gardent la barre fluide

1. **Rien de bloquant dans le fil principal.** Il gère aussi la souris et les clics : s'il est bloqué, la
   barre ne répond plus.
   - Les commandes ponctuelles (`reg`, `netsh`, `taskkill`, PowerShell…) passent par `core/proc.js`
     (`run`, `psOut`). Elles tournent dans un worker, car créer un processus sous Windows peut prendre plusieurs
     secondes.
   - Les appels Win32 passent par les hôtes permanents (`native.call`, `native.sys.call`). Les appels lents
     (média, réseau) vont sur `sys`, jamais sur l'hôte de la liste des fenêtres.
   - Les lectures synchrones coûteuses sont mises en cache (`platform/shortcut.js`) ou découpées en morceaux
     (`await setImmediate` toutes les 30 ms).
2. **Les réglages sont réactifs.**
   - `cfg.update(patch)` enregistre et émet `change(patch, avant)`.
   - Chaque module écoute `cfg.events.on('change')` pour les options qui le concernent. On n'ajoute rien dans
     `main.js`.
3. **Les minuteries passent par `timers.every`.** Elles sont toutes arrêtées à la fermeture, et `power.idle()`
   met les sondages en pause pendant la veille ou le plein écran.
4. **La fermeture rend toujours la barre Windows**, y compris après une erreur ou un signal d'arrêt
   (`before-quit` dans `main.js`).

## Ajouter une fonctionnalité

1. Créer `src/main/features/<nom>/index.js` avec ses `ipcMain.handle('<nom>:…')`, puis l'importer dans `main.js`
   (`require('./features/<nom>')`).
2. Exposer les canaux dans `preload.js` (`window.ay.…`).
3. Créer le widget `src/renderer/js/widgets/<nom>.js` (`AY.register({ id, render, panel })`), l'ajouter dans
   `index.html` et, si besoin, dans `FOLD_ORDER` (repli sur petit écran).
4. Lancer `npm run check`.

## Garde-fous (`npm run check`)

- **ESLint** : 0 erreur, 0 avertissement.
- **`scripts/check-arch.js`** :
  - chaque canal IPC a un émetteur et un récepteur ;
  - les appels `module.fonction` visent des fonctions réellement exportées ;
  - les couches sont respectées ;
  - aucune commande n'est lancée en direct dans le fil principal.
- **`scripts/smoke.js`** :
  - lance l'app ;
  - capture le dock et les panneaux agenda, claude, status, settings, timer et todos ;
  - échoue si le journal contient une erreur.

## Diagnostic

- `AYBAR_PROFILE=1` écrit dans `aybar.log` :
  - les blocages de la boucle d'événements (plus de 300 ms) ;
  - les appels Electron synchrones lents (plus de 150 ms) ;
  - le temps passé dans `fs` et `readShortcutLink`.

  Il enregistre aussi un profil CPU des 12 premières secondes (`%APPDATA%\aybar\main.cpuprofile`, à ouvrir
  dans les DevTools de Chrome).
- Les appels natifs de plus de 1,5 s sont notés « appel lent » avec le temps d'attente et le temps de
  traitement.
- `AYBAR_TEST_SCREEN=1366x768` simule un petit écran.
