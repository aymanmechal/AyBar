# AyBar — Cahier des charges

Objectif : remplacer la barre des tâches Windows sans rien perdre, avec une identité propre (couleur iris, ton chaleureux et bref) et des widgets compacts.

Légende : ✅ fait et testé · 🟡 fait mais pas testé en réel, ou partiel · ❌ à faire

## 1. Apps et fenêtres (le cœur d'une barre des tâches)

| # | Exigence | État |
|---|----------|------|
| 1.1 | Les apps épinglées dans la barre Windows sont reprises automatiquement | ✅ |
| 1.2 | Les fenêtres ouvertes sont regroupées par app (exe ou AppUserModelID pour le Store) | ✅ |
| 1.3 | Clic : ouvre l'app si elle est fermée, la ramène si elle est derrière, **la réduit si elle est déjà devant** (toutes ses fenêtres) | ✅ |
| 1.4 | Maj+clic ou clic molette : nouvelle fenêtre | ✅ (Maj+clic testé sur la CI Windows : 3 fenêtres Bloc-notes) |
| 1.5 | Ctrl+clic : passe à la fenêtre suivante de l'app | ✅ (testé sur la CI Windows : passe par les 3 fenêtres) |
| 1.6 | Aperçu au survol : miniature réelle, titre, **réduire, agrandir/restaurer, fermer** ; clic molette pour fermer ; badge « Réduite » | ✅ |
| 1.7 | Indicateurs : ouverte, au premier plan, nombre de fenêtres (points) | ✅ |
| 1.8 | Clic droit : ouvrir / nouvelle fenêtre, épingler / désépingler, ajouter à un dossier, emplacement du fichier, réduire, fermer, **forcer l'arrêt** | ✅ |
| 1.9 | Glisser-déposer : réordonner, épingler (déposer parmi les épingles), désépingler (tirer vers le haut) | ✅ |
| 1.10 | Dossiers d'apps dans la rangée d'apps : une app rangée quitte les épingles ; lâcher une app sur un dossier l'y range ; **maintenir une app sur une autre crée un dossier** ; couleur au choix (panneau ou clic droit) ; renommer, réordonner dans le dossier, tirer une app hors du panneau la remet dans le dock ; supprimer un dossier remet ses apps | ✅ tout testé · 🟡 déposer un .exe / .lnk de l'Explorateur sur un dossier |
| 1.11 | Liste de raccourcis au clic droit : fichiers récents de l'app (dossiers récents pour l'Explorateur), navigation privée pour les navigateurs | ✅ · apps du Store (Photos…) sans récents |
| 1.12 | Glisser un fichier sur une icône : l'ouvre avec cette app ; rester dessus ramène sa fenêtre devant ; lâcher un .exe / .lnk à côté des icônes l'épingle | ✅ · 🟡 épingler par dépôt |
| 1.13 | Dock personnalisable : clic droit sur le dock > « Personnaliser le dock… » (widgets qui frémissent, glisser pour déplacer, tirer hors du dock ou « − » pour retirer, galerie pour ajouter par glisser ou clic, taille / position / forme / style) ; Alt + glisser à tout moment ; widgets « Espace » et « Séparateur » | ✅ |
| 1.16 | Menu contextuel qui se ferme avec Échap ou un clic ailleurs | ✅ |
| 1.13 | Icône qui demande l'attention : rebond façon Dock, halo et point orange jusqu'à l'ouverture de l'app (signal `HSHELL_FLASH`, le même que la barre Windows) | ✅ |
| 1.14 | Barre de progression et badges dans l'icône (téléchargement, messages non lus) | ❌ API réservée à la barre Windows |
| 1.15 | Win+1…9 | 🟡 géré par Windows, suit l'ordre de la barre Windows |

## 2. Boutons système

| # | Exigence | État |
|---|----------|------|
| 2.1 | Démarrer, Recherche | ✅ |
| 2.2 | Vue des tâches (bureaux virtuels) | ✅ |
| 2.3 | Afficher le bureau | ✅ widget `desktop` (pas dans la barre par défaut), ou coin droit du dock au choix (Réglages → Coin droit : Verrou / Bureau) |

## 3. Zone de notification (coin système)

| # | Exigence | État |
|---|----------|------|
| 3.1 | Flèche des icônes cachées : clics gauche, droit, double et molette transmis à l'app | ✅ |
| 3.2 | Son : volume à la molette, mélangeur par app, micro, niveaux en direct | ✅ |
| 3.3 | Changement de périphérique audio | 🟡 |
| 3.4 | Réseau : Wi-Fi, signal, débit, IP | ✅ · 🟡 interrupteurs Wi-Fi et Bluetooth (à tester sur un PC avec radios) · Avion : raccourci vers les Paramètres (Windows n'offre pas de moyen officiel de le basculer) |
| 3.5 | Langue du clavier | ✅ |
| 3.6 | Notifications / Ne pas déranger | ✅ |
| 3.7 | Horloge, calendrier et agenda liés | ✅ |
| 3.8 | Batterie | ✅ |
| 3.9 | Lecture en cours (média) | ✅ · 🟡 sans lecture en cours |

## 4. Comportement de la barre

| # | Exigence | État |
|---|----------|------|
| 4.1 | Cache la barre Windows et la recache aussitôt si elle réapparaît (gardien) | ✅ |
| 4.2 | Rend la barre Windows en quittant, même après un plantage (`npm run restore-taskbar`) | ✅ |
| 4.3 | Réserve son espace : les fenêtres agrandies s'arrêtent au-dessus | ✅ |
| 1.13b | **Glisser un widget** directement pour le déplacer (un clic ouvre toujours son panneau). Retirer en le tirant hors du dock : seulement en mode Personnaliser (ou Alt) | ✅ |
| 1.13c | **Ordre par défaut** (Windows 11 / macOS) : apps à gauche ; infos et outils au milieu ; zone de notification à droite (notes, ^ langue Wi-Fi son, **batterie collée au son**, calendrier / heure, réglages). Batterie en pile horizontale + %, largeur fixe | ✅ |
| 1.14b | **8 styles**, chacun en clair et en sombre : Glass, Liquid Glass (Apple 2025), Solide (ex-White/Black), Midnight, **Pop** (néo-brutalisme coloré), Catppuccin (Latte/Mocha), Terminal (chasse fixe), Clay (relief pastel) | ✅ |
| 1.14c | **Mode Auto / Clair / Sombre** : Auto suit le mode système de Windows (celui de la barre des tâches) en direct ; infobulles, panneaux et menus clic droit natifs suivent | ✅ |
| 4.4 | Se cache en plein écran, revient au bord de l'écran (dock révélé cliquable : fenêtre déplacée hors écran au lieu d'être cachée). Vidéo plein écran d'un navigateur (YouTube) comprise : fenêtre sans cadre qui couvre l'écran, même « maximisée » pour Windows | ✅ testé sur la CI Windows avec Chrome (maximisé : dock gardé ; plein écran : rangé ; Échap : revenu) |
| 4.4b | **Barre pleine largeur** quand une fenêtre est maximisée sur l'écran : le fond s'étire jusqu'aux bords et le contenu se répartit comme la barre de menus du Mac : apps Windows (Démarrer, Recherche, Vue des tâches, apps) à gauche, système (notes, son / Wi-Fi, calendrier, horloge, réglages) à droite, widgets du milieu centrés sur l'écran. Chaque widget glisse vers sa place ; redevient pilule sinon. Option « S'étendre avec une fenêtre maximisée » | ✅ |
| 4.4c | **Verrou du dock** (coin droit, cadenas au survol) : clic = verrouillé (toujours affiché) / déverrouillé (masquage automatique, les apps maximisées prennent tout l'écran, toucher le bas révèle le dock). Aussi Ctrl+Alt+B, menu clic droit, Réglages. Gardé entre deux lancements | ✅ |
| 4.5 | Position en haut ou en bas, taille, style | ✅ |
| 4.6 | Ne bouge pas quand le texte change (largeurs fixes) | ✅ |
| 4.6b | **Clics jamais bloqués** : le processus principal décide seul si la fenêtre capte la souris (curseur dans une zone cliquable réelle : dock, panneau, aperçu, galerie, verrou). Un glisser perdu (bouton relâché sans événement) est annulé ; plus de « bas de l'écran mort » | ✅ |
| 4.6c | **Écrans étroits / zoom Windows** : fenêtre jamais plus haute que l'écran ; le dock resserre ses tuiles puis replie les widgets secondaires en icône (média, disques, minuteur, todos, météo, RAM, CPU…), l'heure reste entière. Testé en 1024×640, 1280×720, 1366×768, 1536×864 (`AYBAR_TEST_SCREEN`) | ✅ |
| 4.6d | Verrou du coin droit : zone de clic de 44 px collée au bord (loi de Fitts), même si le relais souris d'Electron ne marche pas | ✅ |
| 4.7 | Lancement au démarrage de Windows | ✅ entrée de démarrage vérifiée sur la CI Windows (version de dev) ; un « Désactivé » du Gestionnaire des tâches est respecté |
| 4.8 | **Plusieurs écrans** : un dock compact sur chaque écran secondaire (Démarrer, Recherche, Vue des tâches, Apps, Épingles, Horloge), chacun avec les fenêtres de son écran, sa bande réservée et son masquage en plein écran (rangé hors de l'écran comme le dock principal). Options dans Réglages → Comportement | 🟡 testé avec un écran simulé (`AYBAR_FAKE_SECONDARY=1`), pas sur un vrai 2ᵉ écran |
| 4.9 | Sortie de veille et branchement d'un écran | 🟡 |

## 5. Widgets

| # | Widget | État |
|---|--------|------|
| 5.1 | Limites Claude, 1 à N comptes nommés : carte par compte (session, semaine, Opus/Sonnet), heure exacte de retour + compte à rebours, marqueur de temps écoulé, prévision « à ce rythme », compte le plus disponible, renommer / retirer / reconnecter | ✅ |
| 5.1b | Mini chat Claude dans le panneau (via la CLI Claude Code du compte choisi, réponse en direct, Haiku / Sonnet / Opus, fil gardé, copier, arrêter) | ✅ |
| 5.2 | Météo, CPU, RAM, stockage (tous les disques) | ✅ |
| 5.2b | Panneaux détaillés CPU / RAM (graphique 2 min, moyenne, pic, applis les plus gourmandes + fin de tâche), Stockage (anneau par disque), Batterie (autonomie) ; mis à jour sans recharger | ✅ |
| 5.3 | Focus, minuteur et chronomètre dans une seule case | ✅ |
| 5.4 | Todos, notes | ✅ |
| 5.5 | Corbeille, thème, horloges du monde, processus, capture, presse-papiers | ✅ corbeille lue et vidée par appel Windows direct (testé sur la CI) · ✅ bascule de thème (registre, tuile et dock testés sur la CI) |
| 5.6 | **Luminosité** (écran du portable par WMI, écrans externes par DDC/CI ; curseur par écran, molette sur la tuile), **temps d'écran** (app au premier plan toutes les 5 s, sans compter l'inactivité ni la session verrouillée ; par app, par heure, 7 jours ; gardé 30 jours), **limites des autres IA**, une tuile par IA : ChatGPT (session 5 h et semaine, lues dans les journaux de Codex CLI, sans réseau), Gemini (quota du jour Pro et Flash, avec la connexion de Gemini CLI ; comptes Workspace et Code Assist seulement, Google refuse les comptes perso depuis juin 2026), Cursor (forfait du mois, avec la session de l'app Cursor), **timeline du jour** (barre de la journée avec événements, échéances et repère « maintenant ») | 🟡 testé en simulé ; commandes Windows (luminosité, premier plan) vérifiées par la CI ; pas testé sur un vrai écran ni avec de vrais comptes Codex, Gemini ou Cursor · ❌ Copilot, Antigravity |

## 6. Légèreté (joueurs, streamers)
| # | Exigence | État |
|---|---|---|
| 6.1 | Au repos : environ 1 % du processeur ou moins, environ 85 Mo de mémoire au total | ✅ mesuré |
| 6.2 | Veille quand la barre est rangée (jeu plein écran, masquage) ou la session verrouillée : rendu, animations et sondages en pause, priorité basse, mémoire rendue au système | ✅ ~0,1 % CPU |
| 6.3 | Les alarmes (minuteur, Pomodoro, rappels d'agenda et de todos) sonnent même en veille | ✅ |
| 6.4 | Aucune écriture dans la page si la valeur affichée n'a pas changé (pas de redessin inutile) | ✅ |
| 6.5 | Les helpers tournent en priorité basse ; la Wi-Fi est lue toutes les 30 s par `netsh` directement | ✅ |
| 6.6 | Petit programme natif (`aybar-native.exe`, ~6 Mo chacun) à la place des 2 PowerShell (~70 Mo), compilé au 1er lancement avec le compilateur fourni par Windows ; repli PowerShell si échec | ✅ |
| 6.7 | Mode économie (Auto / Oui / Non) : sans flou ni animations, mises à jour espacées. Auto = PC de 8 Go ou moins, ou sur batterie | ✅ ~0,2 % CPU, ~70 Mo |
| 6.8 | Fenêtre réduite à la hauteur du dock au repos | ❌ testé puis abandonné : aucun gain mesurable, et un clignotement à l'agrandissement |
| 6.9 | Le fil principal n'est jamais bloqué : commandes ponctuelles lancées dans un worker (`core/proc.js`), raccourcis `.lnk` mis en cache. Démarrage : espace réservé en ~1 s (avant ~5 s), apps épinglées en moins de 3,5 s (avant 7 à 15 s) | ✅ mesuré (`AYBAR_PROFILE=1`) |

## 7. Qualité du code
| # | Exigence | État |
|---|---|---|
| 7.1 | Architecture en couches (`core`, `platform`, `dock`, `features`, `app`), une fonctionnalité = un dossier : voir `docs/ARCHITECTURE.md` | ✅ |
| 7.2 | `npm run check` : ESLint (0 avertissement), `check-arch` (IPC, exports, couches, lancements de processus), test de fumée avec captures | ✅ |
| 7.3 | Rendu découpé : noyau `js/core/` (7 modules) et `styles/` (un fichier par style) | ✅ |
| 7.4 | `npm run test:ui` : test d'interaction avec la vraie souris (panneaux, menu, glisser, verrou), la barre ne vole jamais les clics | ✅ |

## 8. Ergonomie et données
| # | Fonction | État |
|---|---|---|
| 8.1 | Premier lancement (version installée) : les Réglages s'ouvrent sur un mot d'accueil (barre Windows masquée avec bouton « La garder », démarrage avec Windows, gestes clés), une seule fois | ✅ vérifié en simulé (section affichée) ; pas montré en version de dev ni sur la CI |
| 8.2 | Dock au clavier : Ctrl+Alt+Espace, ←/→ (ou Tab) pour choisir un widget ou une app (une étape par app, widgets repliés compris), Entrée pour l'ouvrir (focus dans le panneau), touche Menu ou Maj+F10 pour le clic droit, Échap pour revenir puis sortir | ✅ testé avec le vrai clavier sur la CI Windows |
| 8.10 | Narrateur : chaque widget et chaque app a un nom lu à voix haute (« Code · 2 fenêtres ») ; interrupteurs avec `role="switch"` | ✅ vérifié en simulé ; pas écouté avec le vrai Narrateur |
| 8.11 | Exécuter en tant qu'administrateur : Ctrl+Maj+clic sur une app ou clic droit (comme Windows) | ✅ lancement testé sur la CI Windows (déjà administrateur : la demande UAC n'y apparaît pas) |
| 8.14 | Raccourcis de la barre Windows cachée : Win+T (apps au clavier), Win+B (icônes cachées), Win+Alt+D (calendrier) viennent sur AyBar (crochet clavier du helper tant que la barre Windows est cachée ; Windows refuse de les céder autrement) | 🟡 test Win+T (deux appuis, puis T seul laissé à l'app) sur la CI Windows en cours |
| 8.15 | Noms des fenêtres : option qui affiche le titre de la fenêtre active à côté de l'icône des apps ouvertes ; largeur fixe (le dock ne bouge pas quand un titre change) ; s'il manque de place, les noms raccourcissent puis disparaissent avant de replier les widgets | ✅ vérifié en simulé (largeurs mesurées) |
| 8.16 | Aperçu du bureau au survol du coin (Aero Peek) | ❌ volontairement pas fait : seule une fonction cachée de Windows (non documentée, change selon les versions) le permet ; le clic sur le coin affiche le bureau |
| 8.17 | Écran tactile : appui long = clic droit (fourni par Windows/Chromium), toucher le bord pour révéler le dock masqué | 🟡 non testable sur la CI (pas d'écran tactile) |
| 8.18 | AyBar tué (« Fin de tâche ») ou planté : le helper voit son entrée fermée et rend lui-même la barre Windows (état d'origine) ; fermeture lente : nouvel essai synchrone avant de quitter ; désinstallation sans fichier d'état : le réglage « masquer automatiquement » reste tel quel | ✅ CI Windows (robust-test scénario 10, run 46246129816) : hôte du helper lancé hors du « job » de Node, qui tuait tout avec AyBar |
| 8.19 | Données écrites sur le disque à la fermeture et à l'arrêt de Windows (tâches, notes, événements) | ✅ code (flushStorageData) ; arrêt réel de Windows non testable sur la CI |
| 8.20 | Installeur / désinstalleur : attendent la vraie fin d'AyBar (15 s max) au lieu d'un délai fixe ; installeur compilé sur la CI | ✅ CI Windows (scripts/install-test.py, run 46248784167) : installation silencieuse, raccourcis, version installée lancée (dock, hôte natif, barre cachée), --quit, désinstallation ; installeur téléchargeable (artefact AyBar-installeur) |
| 8.21 | Messages clairs : app épinglée introuvable (désinstallée ou déplacée), météo hors ligne, dock fermé après plusieurs plantages d'affichage ; l'accueil revient s'il a été fermé tout de suite | ✅ vérifié en simulé (lancement introuvable) |
| 8.22 | « Lancer au démarrage » : si Windows l'a désactivé (Gestionnaire des tâches → Démarrage), Réglages le dit avec un lien vers Paramètres → Applications de démarrage | ✅ CI Windows (robust-test scénario 5, `blocked:true` lu par Réglages) |
| 8.23 | PowerShell bloqué (antivirus, règle d'entreprise) : après 5 démarrages ratés, une notification l'explique et AyBar réessaie une fois par minute au lieu de relancer sans fin | ✅ vérifié sous Node (12 appels → 5 essais, 1 notification) ; blocage réel non testé |
| 8.24 | Mises à jour : messages distincts (aucune version publiée, hors ligne, téléchargement échoué ou bloqué 10 min), « Rechercher des mises à jour » du menu de l'icône répond par une notification, bouton « Mettre à jour » qui revient avec la raison s'il échoue, AyBar relancé si l'installation échoue | ✅ publication par tag vX.Y.Z (release.yml : construction puis `gh release create`) ; CI : la 1.0.4 installée interroge GitHub → statut « latest » (run 46260340139) |
| 8.25 | Barre pleine largeur (fenêtre maximisée) : les widgets ne sont plus réduits en icônes alors qu'il reste de la place (la largeur du contenu est comparée à celle de la barre) | ✅ vérifié en local (11 widgets réduits → 0) |
| 8.26 | Clic droit sur un widget → « en icône seule » : le widget reste en icône même quand la place ne manque pas (réglage `iconWidgets`) | ✅ vérifié en local |
| 8.27 | Apps ouvertes rangées dans un dossier : par défaut elles restent dans le dossier (point sur le dossier, aperçu au survol, clic dans le dossier = ramène la fenêtre) ; Réglages → « Apps ouvertes hors de leur dossier » pour les montrer aussi dans le dock | ✅ vérifié en local (Spotify dans un dossier : 1 seule icône) |
| 8.28 | Widgets en icône seule « vivants » : Stockage = anneau + Go libres, Minuteur/Focus/Chrono = anneau du temps qui tourne, Claude/ChatGPT/Gemini/Cursor = anneau de la limite, Lecture en cours = icône lecture/pause (clic = pause/lecture) | ✅ vérifié en local |
| 8.29 | Icônes cachées : icônes blanches foncées sur fond clair, icônes noires éclaircies sur fond sombre (selon le fond réel du style) | ✅ vérifié en local (faux helper : icône blanche, noire, couleur) |
| 8.30 | Écrans secondaires : engrenage des réglages présent par défaut (ajouté une fois aux configs existantes) | ✅ vérifié (migrate) |
| 8.31 | Noms des fenêtres : le titre ne déborde plus sur l'icône (coupé par « … »), le point est sous l'icône ; les noms ne sont cachés qu'en dernier recours | ✅ vérifié en local (mesures) |
| 8.32 | Modes Global / Dev / Jeu : chaque mode garde ses widgets, ses widgets en icône seule et son économie ; choix dans Réglages, clic droit sur le dock et icône AyBar | ✅ vérifié en local |
| 8.33 | Jeux : en plein écran, le dock ne sort qu'après 0,7 s de souris immobile au bord (la caméra de LoL balaie le bord) ; en mode Jeu il ne sort pas (Ctrl+Alt+Espace) ; crochet clavier retiré pendant le jeu ; mémoire rendue au plus une fois par 5 min | 🟡 local OK ; vrai jeu non testable en CI |
| 8.34 | Moins de processus lancés : thème relu toutes les 60 s (jamais si clair/sombre forcé), épingles Windows toutes les 10 min, Wi-Fi (netsh) toutes les 5 min hors panneau, liste des fenêtres en secours toutes les 1,5 s (le shell signale aussi les titres), Claude interrogé seulement si son widget est dans la barre | ✅ |
| 8.35 | Veille : les minuteries des widgets sont vraiment arrêtées (0 réveil pendant un jeu), reprise 0,6 s après le réveil | ✅ vérifié en local |
| 8.36 | Plein écran sans le focus : sur n'importe quel écran (principal ou sur le côté), une vidéo ou un jeu sans cadre qui couvre l'écran garde le dock de cet écran caché, même quand on clique sur un autre écran ; il revient si une autre fenêtre passe devant sur cet écran | 🟡 compile en CI Windows ; 2e écran non testable en CI |
| 8.37 | Vraie mise à jour automatique : 1.0.4 publiée → trouve 1.0.5, la télécharge, l'installe (bouton « Mettre à jour ») et AyBar redémarre en 1.0.5 ; testé après chaque publication (workflow « Mise à jour réelle ») | ✅ CI Windows run 46270141487 |
| 8.38 | Finitions (revue « comme Apple ») : un seul accueil (écran principal), plus de double section « Dock », aides justes selon position/coin, réglage « Le faire revenir au bord » (plein écran), Réglages qui suivent les changements faits ailleurs, « Quitter » qui ne reste pas armé, « Jamais »/« Non » au lieu de « Off », connexion Claude sans notifications en double ni fausse « annulée », alerte Claude et rappels d'événements une seule fois (même après rechargement), relancer AyBar ouvre ses Réglages, clic sur l'icône AyBar = Réglages, « Ouvrir » d'une app disparue prévient, installeurs jamais épinglés d'office, menu « pleine largeur » caché quand sans effet, mise à jour prête notifiée une fois puis installée pendant une absence (20 min, jamais en jeu), nouvel essai 10 min après une erreur réseau | ✅ local (Xvfb) |
| 8.39 | Finitions visuelles (25 points) : panneau placé à sa largeur finale (plus de débord en changeant de panneau), Lecture/Pause visible en clair, texte lisible sur les accents clairs (--accent-fg selon la luminance), Agenda visible en personnalisation, confirmations « Fin de tâche » stables, Pomodoro remis à zéro chaque jour, plus d'infobulles doubles, retour visible Wi-Fi/Bluetooth refusés, couleurs météo/réseau en clair, décimales et « % » à la française, vocabulaire unifié (« Tâches », « Apps »), horloges du monde en 12 h, actions au clavier (focus visible, Entrée) | ✅ local (Xvfb) |
| 8.40 | Mise à jour réelle 1.0.5 → 1.0.6 sur Windows (update-test, run 46291171093) ; CI lot-robustesse verte (run 46290058010) | ✅ CI Windows |
| 8.41 | Widget replié avec anneau (Claude, Stockage, IA, Minuteur) : l'icône du widget au centre de l'anneau, la valeur au survol | ✅ local (Xvfb) |
| 8.42 | Chat rapide Claude : Claude Code trouvé même installé après le lancement d'AyBar ou hors du PATH (PATH relu dans le registre + ~\.local\bin, npm, scoop, WinGet, Volta, bun, nvm) ; absent → message clair et bouton « Installer Claude Code » (installeur officiel dans PowerShell) | robust-test sc11 (CI Windows) ; installation réelle non testée |
| 8.43 | Import d'une sauvegarde faite dans un autre mode : la barre de la sauvegarde est gardée ; raccourci Ctrl+Alt+B / Ctrl+Alt+Espace déjà pris par une autre app : prévenu une fois ; calendrier en panne : une ligne de journal par 15 min ; « Recharger le dock » réservé à la version de dev ; commentaires remis d'aplomb | ✅ local (Xvfb) ; raccourci pris : non testable en CI |
| 8.44 | Réglages ouverts : « Vérifier » montre la recherche, le téléchargement puis « Mettre à jour » sans fermer/rouvrir (le panneau ne se fige plus quand un bouton a le focus, seulement pendant la saisie) | ✅ local (Xvfb) |
| 8.45 | Boost (Réglages → Performances, automatique en mode Jeu) : plan « Performances élevées », mode Jeu de Windows, apps de fond choisies fermées ; tout revient en l'arrêtant, en quittant AyBar ou au lancement suivant après un plantage ; sans droits administrateur | ✅ CI Windows à vérifier (robust-test, scénario 12) |
| 8.46 | v1.0.8 : chat Claude (sc11), Boost (sc12) verts en CI Windows (run 46318433011) ; mise à jour réelle 1.0.7 → 1.0.8 (run 46319660846) | ✅ CI Windows |
| 8.47 | Boost : choix dans les Réglages (plan, mode Jeu Windows, apps de fond) ; plan déjà orienté performances (Élevées, Optimales, constructeur) laissé tel quel ; seul ce qui a été changé est remis | ✅ local · plan déjà perf : non testé en CI |
| 8.52 | Identité AyBar : couleur signature « iris » (accent par défaut de Glass, Liquid et Solid, aussi au choix dans Accent), logo SVG identique à l'icône (accueil, Réglages → À propos), rayons communs (tokens), accueil en 3 étapes avec salutation selon l'heure, salutation dans l'infobulle de l'horloge, états vides plus vivants, petites animations (coche, états vides, logo) coupées en économie et avec « moins d'animations » du système ; README sans mention d'inspiration | ✅ local (Xvfb, clair et sombre) · rendu Segoe UI à vérifier CI Windows |
| 8.60 | Widget **Garder éveillé** (galerie → Système) : l'écran reste allumé et le PC ne se met pas en veille pendant 30 min, 1 h, 2 h, 4 h ou sans limite (comme PowerToys Awake) ; tasse colorée + point quand actif, anneau du temps restant en icône seule ; arrêt automatique à la fin, à la fermeture d'AyBar | ✅ local (Xvfb : activation, fin de durée) · à vérifier CI Windows (robust-test scénario 20, `powercfg /requests`) |
| 8.61 | Widget **Extraits épinglés** (galerie → Productivité) : textes collés souvent (adresse, IBAN, signature) ; clic = copié, panneau refermé pour Ctrl+V ; « Épingler le presse-papiers », retrait avec « Annuler », doublons remontés en tête, 30 au plus ; bouton vers l'historique Windows (Win+V) ; compris dans l'export des données | ✅ local (Xvfb : ajout, épinglage, copie relue) · à vérifier CI Windows (robust-test scénario 21, presse-papiers accentué) |
| 8.62 | Widget **Calcul rapide** (galerie → Productivité) : une ligne pour calculer (+ − × ÷ ^ %, « 15 % de 80 », « 200 + 10 % », parenthèses, √, sin/cos en degrés, π) ou convertir (« 2,5 km en mi », « 20 °C en °F », « 4 Go en Mo », durées, masses, volumes, surfaces, vitesses) ; résultat en direct à la française, Entrée copie, 6 derniers calculs | ✅ local (Xvfb) + contrôles du moteur dans `scripts/smoke.js` |
| 8.48 | Jauges (CPU, RAM, tâches…) : une petite variation est posée sans animation, et les variables CSS des widgets repliés ne sont réécrites que si elles changent. Mesure en simulé (Linux, Xvfb, 30 s au repos, barre affichée) : ~23–26 % → ~2,5–5 % de processeur, 180–220 → 20–35 images dessinées | ✅ local (Xvfb) |
| 8.49 | Barre Windows cachée : plus de rappel du gardien toutes les 3 s (il n'est réarmé qu'au redémarrage du helper), le crochet clavier n'est plus reposé à chaque rappel ; le contrôle de chaque seconde garde la barre d'Explorer trouvée et ne relit l'état « masquage automatique » qu'au changement de barre (Explorer relancé) ou toutes les 10 s | à vérifier CI Windows (scénario 2 ; relevé processeur Explorer/AyBar au scénario 13) |
| 8.50 | Liste des fenêtres : AppUserModelID gardé par fenêtre une fois trouvé (P6) ; dock plein largeur : pas d'appel « zoomed » au helper quand aucun dock ne peut s'étendre | à vérifier CI Windows (compilation C# vérifiée en local avec .NET 8) |
| 8.51 | P10 (réduire la fenêtre du dock) non repris : déjà essayé et abandonné (§6.8, pas de gain mesurable, clignotement) | non testable ici |
| 8.13 | Alignement du dock : centrée, à gauche (comme Windows 11 « Alignement : à gauche ») ou pleine largeur | ✅ vérifié en simulé (position mesurée) |
| 8.12 | Plusieurs écrans : rappels, minuteur et Pomodoro sonnent et notifient une seule fois (dock principal) | ✅ |
| 8.3 | Supprimer une tâche, effacer les terminées, supprimer un événement : bandeau « Annuler » pendant 5 s (remet seulement ce qui a été supprimé, sans défaire le reste) | ✅ vérifié en simulé |
| 8.4 | « Forcer l'arrêt » et « Quitter AyBar » demandent une confirmation | ✅ |
| 8.5 | Réglages → Données (confirmation avant de remplacer, résultat affiché sous les boutons) : exporter / importer réglages, tâches, notes et événements dans un fichier JSON ; à l'import, les anciennes versions sont migrées, et ce qui est propre à l'autre PC (comptes Claude, disques, apps absentes) est laissé de côté | ✅ test Windows avec les vraies boîtes de dialogue |
| 8.6 | Horloge : secondes et format 12 h en option, numéro de semaine dans l'infobulle ; rappel des événements au choix (Off, 5 à 30 min) | ✅ vérifié en simulé |
| 8.7 | Ville météo vérifiée à la saisie (« ✓ Paris · Île-de-France » ou « Ville introuvable ») ; ajout de calendrier avec message d'erreur clair, doublon refusé | ✅ vérifié en simulé |
| 8.8 | Réglages et temps d'écran jamais perdus : écriture atomique, copie `.bak`, fichier abîmé mis de côté en `.corrupt` | ✅ testé (fichier tronqué → copie de secours) |
| 8.9 | Galerie « Personnaliser le dock » : les 8 styles et le mode Clair / Sombre ; un style inconnu est refusé | ✅ |
| 8.56 | Linux : vrai helper (`platform/linux-helper.js`, même protocole que le faux) choisi sous Linux sans `AYBAR_FAKE` ; commandes du système quand elles existent, sinon valeur vide (rien d'inventé) | ✅ vérifié sous Xvfb : dock lancé, journal « helper du système », liste des fenêtres lue ; ⚠️ jamais testé dans une vraie session de bureau |
| 8.57 | Linux X11 : fenêtres ouvertes (`_NET_CLIENT_LIST`, titre, classe, exécutable par `/proc`, active, maximisées) ; activer / réduire / fermer par `wmctrl` ou `xdotool` | 🟡 lecture vérifiée sous Xvfb avec une liste posée à la main (pas de gestionnaire de fenêtres) ; actions non testées : `wmctrl` et `xdotool` absents sur la machine de test |
| 8.58 | Linux : fenêtre du dock de type `dock` et espace réservé (`_NET_WM_STRUT_PARTIAL`) | ✅ propriétés vérifiées avec `xprop` sous Xvfb ; ⚠️ effet réel dépendant du gestionnaire de fenêtres, non vérifié ; Wayland : seules les fenêtres XWayland |
| 8.59 | Linux : son par `pactl` (PulseAudio / PipeWire : sorties, micros, volume, muet, appareil par défaut, volume par app) ; niveaux (crêtes) non fournis | ✅ testé avec un serveur PulseAudio privé (sorties factices) |
| 8.60 | Linux : média MPRIS (titre, artiste, lecture / pause, suivant) par `busctl --user` | ✅ testé avec un faux lecteur MPRIS sur un bus D-Bus privé |
| 8.61 | Linux : réseau (`/sys/class/net`, `ip -j`), clavier (`setxkbmap`, première disposition = active), luminosité du portable (`/sys/class/backlight`, réglage par logind), corbeille XDG (`gio trash --empty`), disques (`df`, point de montage à la place de la lettre) | 🟡 lecture vérifiée sur la machine de test ; réglage de luminosité et vidage de la corbeille non testés (pour ne pas toucher la vraie session) ; écrans externes (DDC) et zone de notification non pris en charge |
| 8.62 | Test de fumée et CI Linux restent en mode simulé (`AYBAR_FAKE=1` forcé hors Windows par `smoke.js`) | ✅ |
| 8.63 | Paquets Linux : cibles AppImage et deb dans `build.linux` (cible Windows inchangée) | 🟡 AppImage construit et lancé (version dépaquetée) sous Xvfb ; .deb construit aussi (`dist/AyBar-1.0.8-amd64.deb`, contient le helper), non installé ; mises à jour automatiques absentes du paquet (dépendances d'`electron-updater` non trouvées par electron-builder, erreur rattrapée au lancement) |
| 8.64 | v1.0.9 : CI Windows 46327818856 verte (Explorer 0,05 % de CPU barre cachée sur 30 s, Garder éveillé, Extraits) ; paquets Linux publiés ; mise à jour réelle 1.0.8 → 1.0.9 (run 46329420319) | ✅ CI Windows · Linux : pas testé sur un vrai bureau |
| 8.70 | Revue qualité (Boost, accueil, Garder éveillé, Extraits, Calcul, chat Claude) : Boost dans sa propre section avec un texte qui dit ce qu'il fait et « Actif · changement au prochain Boost » ; interrupteurs nommés pour le lecteur d'écran (ligne `ui.row` et accueil) ; lignes cliquables des Réglages au clavier avec Espace ; « Démarrer avec Windows » partout ; Calcul sans rouge pendant la saisie (« 12 + ») ; chat Claude : « pas installé » en texte normal, bouton Installer aussi quand Claude Code manque au lancement, message de fin d'installation juste ; actions des comptes Claude visibles au clavier ; bouton Copier visible au focus ; Extraits : même nom partout, infobulle sans « clic pour copier » ; Garder éveillé : arrêt en bouton normal (pas rouge), puces avec `aria-pressed` | ✅ local (captures simulées clair/sombre, mesures DOM : aucun débordement ni texte tronqué) · installeur Claude Code et Boost réel : à vérifier CI Windows |
| 8.71 | Iris en sombre : #9486ff (texte 5,6:1 sur le panneau) et texte foncé #17142b sur les fonds iris (6,1:1) ; clair inchangé (blanc sur #5e4cf0, 5,6:1) | ✅ local |
| 8.72 | v1.0.10 publiée (QA, iris AA en sombre, Linux 2e lot, gardien de barre sous verrou) ; CI 46394710213 verte ; mise à jour réelle 1.0.9 → 1.0.10 verte (run 46397151809) | ✅ CI Windows · barre après --quit : intermittent, à surveiller · Linux : pas testé sur un vrai bureau |
| 8.73 | Claude : compte principal (étoile sur la carte, config `claudeMain`) affiché seul dans la tuile (session + semaine) et dans l'anneau replié ; info-bulle et chat le mettent en premier ; ré-cliquer l'étoile revient aux deux comptes les plus disponibles | ✅ local (capture : tuile bob 60 %/70 %, étoile active, retour à l'affichage auto) |
| 8.74 | Processus actifs réparé : relevé par l'hôte système (GetProcessTimes, écart depuis l'appel précédent, regroupé par nom, titre lu une fois par chemin) au lieu d'un PowerShell lancé toutes les 2,5 s (Get-Process + Description, lent, souvent en échec) ; message clair si la lecture échoue ; aussi sous Linux (/proc, SIGKILL) | scénario 22 robust-test (programme gourmand en tête puis arrêté) ; ✅ local Linux |
| 8.65 | Linux : plein écran lu dans `_NET_WM_STATE_FULLSCREEN` (`fullscreen` sur l'écran principal, même sans le focus ; `covered-mons` pour les docs secondaires) : le dock se range devant un jeu / une vidéo plein écran et revient après | ✅ local (Xvfb, `scripts/linux-test.py` : fenêtre xmessage vue dans le dock, rangé puis revenu) · ⚠️ pas testé dans une vraie session de bureau ; Wayland : seules les fenêtres XWayland |
| 8.66 | Linux : interface sans ce qui n'existe que sous Windows (Boost, « Barre Windows », thème / capture / presse-papiers Win+V / processus, liens `ms-settings:`, Gestionnaire des tâches, « Ce PC »…) ; textes neutres (« Super », « le système », « Session », « Vue d'ensemble », « Applications ») ; indicateur `ay.platform` exposé par le preload | ✅ local (Xvfb : textes du dock et des Réglages relus) · à vérifier CI Windows (rien ne doit changer sous Windows) |
| 8.67 | Linux : démarrage avec la session par `~/.config/autostart/aybar.desktop` (XDG ; réécrit si le chemin change, « désactivé » lu dans `Hidden` / `X-GNOME-Autostart-enabled`) ; `desktopName` / `executableName` = `aybar` (WM_CLASS « aybar ») | ✅ local (fichier écrit en dev et par la version empaquetée, WM_CLASS relu avec `xprop`) · ⚠️ pas testé à une vraie ouverture de session |
| 8.68 | Linux : mises à jour — AppImage par electron-updater (`latest-linux.yml`) ; .deb : « Mise à jour : télécharge le nouveau .deb » + bouton vers la page des versions dans Réglages → À propos | 🟡 cas .deb vérifié (version dépaquetée sous Xvfb) ; mise à jour réelle de l'AppImage non testée |
| 8.69 | CI Linux : paquet lancé avec le vrai helper face à une vraie fenêtre (`scripts/linux-test.py` sous `xvfb-run` : fenêtre dans la liste du dock, plein écran rangé puis revenu, journal sans erreur) | ✅ local · à vérifier sur la CI GitHub |
| 8.75 | Plusieurs écrans : chaque écran secondaire a sa propre barre (`widgetsScreens`, clé = position physique de l'écran, la même que pour les fenêtres par écran). Un écran sans barre propre prend `widgetsSecondary` : une config d'avant s'affiche à l'identique tant qu'on ne modifie rien. Barres secondaires communes à tous les modes (Global / Dev / Jeu) ; exportées dans la sauvegarde (sur un autre PC les clés ne correspondent à rien : `widgetsSecondary` s'applique) | ✅ local (`smoke.js`, 3 écrans simulés) · à vérifier CI Windows · non testable en CI : vrais écrans multiples (la clé change si on change l'écran principal ou la disposition : l'écran reprend `widgetsSecondary`) |
| 8.76 | Personnaliser le dock : « Copier la barre de… » (si plusieurs écrans) liste les autres barres (« Écran principal », « Écran 2 · à gauche · 1280×1024 »…, numérotées de gauche à droite) et remplace celle de cet écran ; « Annuler » 5 s ; clavier : focus sur le 1er choix, Échap referme la liste | ✅ local (`smoke.js` : copie de l'écran 2 vers l'écran 3, Annuler proposé ; mesures DOM de la liste, focus) |
| 8.77 | Test 3 écrans : `AYBAR_FAKE_SECONDARY=2` simule deux écrans secondaires (à gauche 1280×1024, à droite) ; `smoke.js` lance un dossier de données à part (`--user-data-dir`) avec une config d'avant et vérifie 3 docks, listes séparées, copie, config principale intacte. Pas de scénario dans `ui-test.py` / `robust-test.py` : la machine Windows de la CI n'a qu'un écran | ✅ local · à vérifier CI Windows (`--user-data-dir`) · non testable en CI : vrais écrans multiples |
| 8.78 | Verrou du coin sur chaque barre : chaque écran secondaire a son masquage automatique (`autoHideScreens`, clé d'écran), rangé hors de l'écran et révélé en touchant le bord de SON écran ; panneau ouvert = reste affiché ; Ctrl+Alt+B reste pour la barre principale | smoke « 3 écrans » (verrou présent, clic propre à l'écran 3) ✅ local · masquage réel des barres secondaires : non testable en CI (un seul écran) |
| 8.80 | Média, plusieurs sources : l'hôte natif / `system.ps1` renvoient toutes les sessions de lecture de Windows (`{current, sessions:[{id, app, exe, titre, artiste, playing, pos/dur/at, canNext/canPrev, art}]}`, id = AUMID + « #2 »… pour plusieurs onglets, pochette en cache par session) ; commandes sur la source visée (`media-cmd` `{cmd, id}`). Le widget suit la source choisie (tant qu'elle existe), sinon celle qui joue (de préférence celle affichée), sinon la courante de Windows ; mise en pause depuis AyBar = gardée 60 s. Panneau : liste des sources (pochette + logo de l'app + état, égaliseur si elle joue), clic = suivre, bouton = lecture/pause de cette source. Logo de l'app (exe du processus / fenêtre de l'app / AUMID du Store) en pastille sur l'image (tuile et panneau). Clic droit : Lecture/Pause, Suivant, Précédent, sous-menu « Source » ; replié : clic = lecture/pause (inchangé) | ✅ local (mode simulé : 3 sources dont 2 vidéos 16:9, mesures DOM, choix / lecture-pause par ligne, actions du clic droit, mode replié ; `smoke.js` ouvre le panneau Média) · à vérifier CI Windows (`robust-test.py` 23 : forme de la réponse `media`, hôte natif et PowerShell) · non testable en CI : vraies sessions (Spotify, onglets Chrome/Edge/Firefox, AUMID d'app du Store) |
| 8.81 | Média, vidéo : source vidéo (miniature large, ou navigateur dont la fenêtre est sur YouTube / Twitch / Vimeo / Dailymotion) = zone 16:9 (miniature entière sur fond flou) au lieu du carré ; sous Windows, aperçu EN DIRECT de la fenêtre qui joue (miniature DWM dans une petite fenêtre de l'hôte « système », toujours au-dessus, DPI par écran, coins arrondis), qui suit le panneau (sondé toutes les 300 ms, renvoyé si la position change), disparaît si la source est réduite ou fermée (la miniature fixe reprend la place) et à la fermeture du panneau ; clic sur l'aperçu = ramène la fenêtre. Commande `media-preview` dans `system.ps1`, `native/host.cs`, `fake-helper.js` (Linux : null) | ✅ local (mode simulé : zone 16:9 mesurée, état « aperçu » reçu) · à vérifier CI Windows (`robust-test.py` 23 : fenêtre Tk verte, pixel lu dans la zone, retiré quand la source est réduite et à la fermeture) · non testable en CI : rendu sur un vrai navigateur (YouTube/Twitch), écrans à 125/150 % |
| 8.82 | v1.0.11 publiée : processus actifs, une barre et un verrou par écran, Claude principal, clic droit à actions, Média (sources, logo, aperçu vidéo DWM), barre Windows rendue avec insistance à la fermeture | CI 46407152724 ✅ ; publication 46409516174 (6 fichiers) ✅ ; test de mise à jour 1.0.10→1.0.11 (run 46409968647) ✅ |

## Priorités suivantes
1. Tester sur un vrai 2ᵉ écran (4.8).
2. Tester en réel les widgets 5.6 : luminosité (portable et écran externe), temps d'écran, limites ChatGPT (Codex CLI), Gemini (Gemini CLI) et Cursor.
3. Si besoin : limites Copilot (connexion GitHub à ajouter) et Antigravity.
