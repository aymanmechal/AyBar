# Architecture d'AyBar

AyBar = un processus principal Electron (Node) + une fenêtre de rendu par écran (HTML/JS, sans framework)
+ deux hôtes Windows permanents (`aybar-native.exe`, ou PowerShell en secours) qui parlent en JSON.

```
            rendu (src/renderer)                      processus principal (src/main)
 ┌────────────────────────────────┐  IPC  ┌──────────────────────────────────────────────────┐
 │ js/core/   noyau + briques     │◄─────►│ preload.js (window.ay) : seul passage            │
 │ js/widgets/ une famille/fichier│       │ features/  apps · media · claude · ai · discord   │
 │ styles/    CSS du noyau        │       │            notes · calendar · screentime · system │
 └────────────────────────────────┘       │ dock/      fenêtre, AppBar, souris, plein écran   │
                                          │ app/       réglages, session, sauvegarde, MAJ     │
                                          │ platform/  native.js ─► aybar-native.exe (JSON)   │
                                          │ core/      config, état, log, bus, proc           │
                                          └──────────────────────────────────────────────────┘
```

## Les couches (processus principal)

| Couche | Rôle | Peut importer |
|---|---|---|
| `core/` | socle sans métier : `log`, `config` (+ `cfg.events`), `state`, `constants`, `paths`, `util`, `timers`, `bus`, `proc`, `profile`, `modes` | `core` |
| `platform/` | pont Windows : `native.js` (hôtes `helper` et `sys`), `taskbar.js`, `shortcut.js` (.lnk en cache), scripts `.ps1`, `native/host.cs`, faux helper et helper Linux | `core`, `platform` (journal : `console.error`, jamais `core/log`) |
| `dock/` | la fenêtre du dock : écrans, AppBar (espace réservé), plein écran, souris, maximisé, veille ; `wallpaper` : accent tiré du fond d'écran (`config.accentWall`) ; `theme` : seul à décider du mode clair / sombre (Windows, forcé, heures saisies ou lever / coucher du soleil calculé par `sun`) ; `menu` : menu du clic droit (fenêtre `renderer/menu.html` réutilisée, au style actif) | `core`, `platform`, `dock` |
| `features/` | **une fonctionnalité = un dossier** (ou un fichier de `features/system/`), qui déclare elle-même ses canaux IPC | tout sauf `app` |
| `app/` | réglages (`config:get/set`), démarrage avec la session, sauvegarde, icône de notification, mises à jour, dépannage, idées et bugs (`feedback` : ticket GitHub pré-rempli, ouvert dans le navigateur) | tout sauf `features` |
| `main.js` | démarrage, arrêt et branchements entre couches (événements des helpers, barre Windows) **uniquement** | tout |

- Canaux IPC : seulement dans `dock/`, `features/` et `app/`, dans le module qui possède le canal.
- Une fonctionnalité peut en appeler une autre directement (`media` lit les icônes de `apps/pins`, `notes` et `ai`
  utilisent `claude/chat`).
- Le dock n'importe jamais une fonctionnalité : il annonce un fait sur le **bus** (`core/bus.js`), les
  fonctionnalités réagissent :
  - `dock:loaded` (fenêtre) : un dock vient de (re)charger son interface, il faut lui renvoyer les données ;
  - `wake` : sortie de veille, on relance les sondages.

| `features/` | Contenu |
|---|---|
| `apps/` | apps épinglées et dossiers (`pins`), fenêtres ouvertes (`windows`), menus et listes de raccourcis (`menus`) |
| `media/` | sessions de lecture, commandes, aperçu en direct (`index`) ; images fixes et aperçu Twitch (`images`) |
| `system/` | un fichier par sujet : `status` (son, clavier, réseau), `tray` (icônes cachées), `bluetooth`, `radios`, `stats`, `boost`, `brightness`, `awake`, `clip`, `shell` (touches Windows, ouvrir), `extras` (corbeille, thème, processus) |
| `claude/`, `ai/`, `discord/`, `notes/`, `calendar/`, `screentime/` | une fonctionnalité chacun |
| `whatsapp/` | mini WhatsApp : fenêtre sans cadre au-dessus du dock, barre d'AyBar (`wa.html`) + WhatsApp Web réduit au zoom pour ses 748 px minimum (session à part `persist:whatsapp`, bac à sable, navigation limitée à web.whatsapp.com, permissions : notifications, micro, presse-papiers) |
| `foot/` | équipes suivies (widget Foot) : ESPN sans clé (`espn`), cache disque, direct, rappels ; ses matchs sont ajoutés à l'agenda par `calendar/` |
| `lueur/` | widget Lueur (LED RGB) : API locale de l'app Lueur (`127.0.0.1:6743` seulement) : état, mode, ambiance, couleur, luminosité, rôle des appareils, aperçu des LED ; commandes en liste fermée ; sondage en pause pendant la veille du dock, lancement de `Lueur.exe` |
| `move/` | widget Bouger : temps assis (inactivité de Windows), rappel doux hors plein écran et dans les heures actives, pauses du jour |
| `deck/` | boutons du widget Raccourcis : exécution des actions d'un bouton (`index`), noms de touches → codes Windows (`keys`) |

## Le rendu (src/renderer)

Pas de framework ni de bundler : des scripts classiques chargés **dans l'ordre** par `index.html`
(`icons.js`, le moteur de la Calculatrice : `calc-units.js`, `calc-dates.js` puis `calc-engine.js`, celui d'En ce moment : `now-engine.js`, `changelog.js`, le noyau, les widgets, puis `boot.js`).
`changelog.js` est la seule liste des nouveautés : lue par Réglages → À propos et par `scripts/release-notes.js`
(texte de la release GitHub).

| Fichier `js/core/` | Rôle |
|---|---|
| `base.js` | crée `window.AY` (API publique des widgets : `register`, `bus`, `store`, `fmt`, `esc`, `clamp`…) et `AY._` (noyau interne, noté `K`) |
| `perf.js` | veille du rendu (minuteries suspendues), mode économie, `AY.alarm` |
| `pointer.js` | clic traversant : envoie les zones cliquables au processus principal, filet de sécurité des glisser |
| `panel.js` | panneaux (un seul ouvert, accroché à son widget) et infobulles |
| `dock.js` | montage des widgets, mise en page, repli sur petit écran, mode maximisé |
| `edit.js` | mode personnalisation : glisser les widgets, ajout, suppression |
| `welcome.js` | `AY.welcomeView` : accueil en trois étapes (apparence, écrans, widgets), dessiné dans le panneau Réglages (styles : `styles/welcome.css`) |
| `passage.js` | passage à AyBar 2 : bulle et guide en trois étapes, dessiné dans le panneau Réglages ; téléchargement et bascule dans `app/passage.js` (Windows seulement) |
| `app.js` | démarrage : événements globaux, application de la config, thème clair / sombre |
| `slider.js` | brique `AY.slider` : curseur de volume ou de luminosité (styles : `styles/slider.css`) |
| `sys.js` | `AY.sys` : état du coin système partagé (un seul sondage son / clavier / réseau, icônes cachées) et actions communes |
| `touch.js` | la barre réagit à la souris : lumière, loupe des apps, `AY.hop` (saut au lancement) ; `config.fx`, coupé en mode économie (styles : `styles/touch.css`) |
| `proclist.js` | brique `AY.procList` : liste des apps gourmandes avec fin de tâche (styles : `styles/proclist.css`) |

- Les modules du noyau se parlent uniquement par `K.x` (`const K = AY._`). Chaque module ajoute ses fonctions
  avec `Object.assign(K, { … })`.
- **Un widget n'utilise que `AY`**, jamais `AY._`, et ne lit rien de ce qu'un autre widget publie, sauf les services
  listés dans `SERVICES` (`scripts/check-arch.js` : tâches, limites Claude, agenda, météo, lecture et décompte en cours). Ce qui sert à
  plusieurs widgets va dans `js/core/`.
- La tuile « Système » (`widgets/status.js`) ouvre les panneaux des widgets `tray`, `network` et `audio` par
  `AY.registry` : pas de copie de leur code.
- Icônes : un widget ajoute les siennes avec `Icons.add` ; une icône utilisée par plusieurs fichiers va dans `js/icons.js`.
- CSS : le noyau a ses feuilles dans `styles/` (`tokens`, `base`, `dock`, `panel`, `edit`, `slider`, `proclist`,
  puis un fichier par style dans `styles/themes/`, puis `perf.css`) ; **chaque widget injecte son propre CSS**
  (`document.createElement('style')` en fin de fichier).
- Menu du clic droit : `menu.html` + `menu.css` + `js/menu.js` (page à part, fenêtre de `src/main/dock/menu.js`) ;
  il lit les variables des styles (`--panel`, `--fg`, `--hover`, `--bad`…). Le processus principal décrit le menu
  avec le gabarit de `Menu.buildFromTemplate` (plus `type: 'header'` et `danger: true`).
- **Ajouter un style** : `styles/themes/<nom>.css` (règles sous `body[data-style="<nom>"]`), la balise `<link>` dans
  `index.html` et dans `menu.html`, l'entrée dans `STYLES` (`src/main/core/config.js` et `js/core/base.js`) et sa pastille `.sw-<nom>`
  dans `widgets/settings.js`.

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
   - Chaque module écoute `cfg.events.on('change')` pour les options qui le concernent.
3. **Les minuteries passent par `timers.every`.** Elles sont toutes arrêtées à la fermeture, et `power.idle()`
   met les sondages en pause pendant la veille ou le plein écran.
4. **La fermeture rend toujours la barre Windows**, y compris après une erreur ou un signal d'arrêt
   (`before-quit` dans `main.js`).
5. **La souris ne doit jamais rester bloquée** (`dock/mouse.js`).
   - La fenêtre est traversable par défaut. Elle ne capte la souris qu'au-dessus d'une zone cliquable
     déclarée par le rendu, et le processus principal revérifie cet état toutes les 80 ms.
   - Dock rangé : la fenêtre part hors écran (rien au-dessus d'un jeu), sans relais de la souris.
   - `CalculateNativeWinOcclusion` est désactivé (`main.js`) : sinon, après un rangement, Chromium perdait
     tous les appuis de souris sur le dock révélé.

## Ajouter une fonctionnalité

1. Créer `src/main/features/<nom>/index.js` avec ses `ipcMain.handle('<nom>:…')`, puis l'importer dans `main.js`
   (`require('./features/<nom>')`).
2. Exposer les canaux dans `preload.js` (`window.ay.…`).
3. Créer le widget `src/renderer/js/widgets/<nom>.js` : `AY.register({ id, icon, name, category, render, panel })`,
   son CSS injecté en fin de fichier ; l'ajouter dans `index.html` et, si besoin, dans `FOLD_ORDER`
   (`js/core/dock.js`, repli sur petit écran).
4. Lancer `npm run check:local` sans fenêtre, puis vérifier le rendu en CI.

## Ajouter une commande native (appel Win32)

1. Windows : le code C# et la ligne du `switch` dans `src/main/platform/helper.ps1` (hôte principal) ou
   `system.ps1` (coin système : son, réseau, média…) ; pas de `System.Linq` dans `helper.ps1`.
2. La même ligne `case "<commande>"` dans `src/main/platform/native/host.cs` (hôte compilé).
3. Une réponse inventée dans `src/main/platform/fake-helper.js` (mode simulé, tests).
4. Sous Linux, si la commande y a un sens : `src/main/platform/linux-helper.js`.

`host.cs`, `helper.ps1` et `system.ps1` ne sont compilés que par la CI Windows.

## Garde-fous

`npm run check:local` ne lance pas Electron. `npm run check` reprend ces contrôles puis lance AyBar
pour les tests visuels, même en mode simulé. Réserver cette commande à la CI sur un poste en cours d’utilisation.

### Sans fenêtre (`npm run check:local`)

- **ESLint** : 0 erreur, 0 avertissement.
- **`scripts/check-arch.js`** :
  - chaque canal IPC a un émetteur et un récepteur, et n'est déclaré que dans `dock/`, `features/` ou `app/` ;
  - les appels `module.fonction` visent des fonctions réellement exportées ;
  - les couches sont respectées ; `platform/` n'utilise pas `core/log` ;
  - aucune commande n'est lancée en direct dans le fil principal ;
  - aucun fichier JavaScript de `src/` de plus de 600 lignes ;
  - le rendu passe toujours par `window.ay` et chaque `window.ay.x` existe dans `preload.js` ;
  - les widgets n'utilisent ni `AY._` ni ce qu'un autre widget publie (hors `SERVICES`) ;
  - une icône ajoutée par un fichier n'est utilisée que par lui ;
  - chaque `K.x` du rendu est fourni par un module, et chaque fichier de `js/core/`, `widgets/` et `styles/`
    est chargé par `index.html` ;
  - la version de `package.json` a ses nouveautés, datées, dans `js/changelog.js`.
- **`scripts/unit.js`** : tests Node des modules du processus principal avec écrans et services simulés.

### Avec interface

- **`scripts/smoke.js`** (fin de `npm run check`) :
  - lance l'app ;
  - capture le dock et les panneaux agenda, claude, status, network, settings, timer, todos, brightness, screentime,
    chatgpt, gemini, cursor, timeline, recycle, awake, snippets, calc, media, discord, notes, lueur et move
    (un widget absent du dock y est ajouté en mémoire pour la capture ; faux journal Codex dans `CODEX_HOME`,
    fausse base Cursor avec un jeton expiré, aucun appel réseau) ;
  - échoue si le journal contient une erreur.
- **Test d'interaction** (`npm run test:ui`, `scripts/ui-test.py`) : déplace la vraie souris pendant ~1 min,
  hors `npm run check`, prévu pour un écran 1920x1080.
  Il ouvre et ferme les panneaux, glisse une app, utilise le menu et le verrou (double clic, puis rangé →
  révélé → reverrouillé). Après chaque manip, il vérifie que les clics passent aux autres apps et que la
  barre répond.

## Diagnostic

- `AYBAR_PROFILE=1` écrit dans `aybar.log` :
  - les blocages de la boucle d'événements (plus de 300 ms) ;
  - les appels Electron synchrones lents (plus de 150 ms) ;
  - le temps passé dans `fs` et `readShortcutLink`.

  Il enregistre aussi un profil CPU des 12 premières secondes (`%APPDATA%\aybar\main.cpuprofile`, à ouvrir
  dans les DevTools de Chrome).
- Les appels natifs de plus de 1,5 s sont notés « appel lent » avec le temps d'attente et le temps de
  traitement.
- `AYBAR_FAKE_WALLPAPER=image.png` remplace le fond d'écran lu pour l'accent.
- `AYBAR_TEST_SCREEN=1366x768` simule un petit écran.
- `AYBAR_FAKE_SCREENS=fichier.json` (hors Windows) ajoute des écrans simulés à échelles différentes, branchés / débranchés en modifiant le fichier (voir `platform/fake-shim.js`).
