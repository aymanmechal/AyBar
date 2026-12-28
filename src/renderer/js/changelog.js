// Nouveautés de chaque version : seule source des notes, lue par Réglages → À propos (rendu) et par
// scripts/release-notes.js (texte de la release GitHub). La version de package.json doit y avoir son entrée
// (vérifié par scripts/check-arch.js). Phrases courtes, en français simple, ce que l'utilisateur voit.
// { version: 'X.Y.Z', date: 'AAAA-MM-JJ' ('' tant qu'elle n'est pas publiée), items: [...] } ; la plus récente en premier.
window.AyChangelog = [
  {
    version: '1.0.66', date: '2026-12-28',
    items: [
      'AyBar 2 est là : la même idée, réécrite de zéro, avec environ 4 fois moins de mémoire. Elle est encore en alpha, donc rien ne change sans ton accord.',
      'Un guide te montre ce qui change et ce qui te suit, puis fait le passage à ta place : il installe AyBar 2, ferme AyBar et lui laisse la place.',
      'Pas maintenant ? « Plus tard » le repousse de trois jours, « Ne plus me le proposer » l\'arrête. Le guide reste dans Réglages → À propos. Tes réglages d\'AyBar 1 ne sont pas touchés, tu peux revenir quand tu veux.',
    ],
  },
  {
    version: '1.0.65', date: '2026-12-28',
    items: [
      'Nouveau widget « En ce moment » (clic droit sur la barre → Personnaliser, catégorie Productivité) : une seule tuile qui montre ce qui compte maintenant. Alarme, volume qui change, minuteur, événement proche, musique, tâche en retard, sinon la date. La molette passe au sujet suivant.',
      'Son panneau réunit la musique, un minuteur en un clic, le prochain événement et tes tâches. Écris « Dentiste demain 15h » : AyBar comprend la date et te le rappelle à l\'heure.',
      'La barre réagit à la souris : les apps grossissent sous le pointeur, une lumière le suit, et l\'icône d\'une app saute jusqu\'à ce que sa fenêtre s\'ouvre.',
      'Tu préfères plus calme ? Réglages → Apparence → Effets à la souris : Tous, Lumière ou Aucun. Le mode économie les coupe tout seul.',
      'Nouvel accent « Couleur du fond d\'écran » (dernière pastille de Réglages → Apparence → Accent) : la barre prend la couleur de ton image et la suit quand tu en changes.',
    ],
  },
  {
    version: '1.0.64', date: '2026-12-25',
    items: [
      'Le widget « Extraits épinglés » devient « Historique du presse-papiers » : tout ce que tu as copié récemment, textes et images, est là sans rien ajouter à la main. Un clic recopie, Ctrl+V colle.',
      'L\'épingle garde un texte en haut de la liste, même après un redémarrage. Tes extraits déjà épinglés y sont toujours. La corbeille efface un élément de l\'historique.',
      'C\'est le même historique que Win+V : AyBar le lit dans Windows et n\'en garde pas de copie. S\'il est désactivé, un bouton l\'active.',
    ],
  },
  {
    version: '1.0.63', date: '2026-12-22',
    items: [
      'Mode cinéma : « Assombri » marche de nouveau. Le bouton de chaque écran le mettait toujours au noir.',
      'Mode cinéma refait, écran par écran : un plan de tes écrans, et pour chacun Allumé, Assombri ou Noir, avec une réglette pour l\'intensité. Chaque écran a aussi son réglage « Pendant un film ».',
      'Le mode cinéma automatique marche aussi quand le film est sur un autre écran que le principal. Un écran qui est lui-même en plein écran n\'est plus éteint.',
      'Nouveau widget AirPods (catégorie Son et musique) : batterie de chaque écouteur et du boîtier, connexion en un clic. En option, la lecture se met en pause quand tu enlèves un écouteur.',
      'Les niveaux des AirPods s\'affichent aussi dans Réseau → Appareils Bluetooth.',
      'Clic droit → « Exécuter en tant qu\'administrateur » marche maintenant pour les apps rangées dans un dossier et pour les apps du Store qui le permettent (Terminal, par exemple).',
      'Son, réseau et icônes cachées : ils ne se bloquent plus plusieurs secondes quand une app de musique ou la carte graphique met du temps à répondre.',
    ],
  },
  {
    version: '1.0.62', date: '2026-12-20',
    items: [
      'Le widget Recherche cherche maintenant dans AyBar : tes apps (épinglées, menu Démarrer, Store) et tous tes fichiers, dès la première lettre, grâce à Everything. Sans Everything, il ouvre la recherche de Windows comme avant.',
      'Everything n\'est pas installé ? Le bouton « Installer Everything » le télécharge sur voidtools.com et l\'installe. Windows te demande l\'autorisation une seule fois.',
      'Dans le panneau Recherche, « Recherche Windows » ouvre toujours celle de Windows.',
      'Juste après son installation, Everything prend quelques secondes pour lister tes fichiers : le panneau te le dit et réessaie tout seul.',
    ],
  },
  {
    version: '1.0.61', date: '2026-12-20',
    items: [
      'Personnaliser la barre est rangé en trois onglets : Widgets, Barres et Apparence. Le haut du panneau dit quel écran tu modifies, et dans quel mode.',
      'L\'onglet Barres réunit tout ce qui touche aux barres : le mode (Global, Dev, Jeu), tes barres enregistrées, la barre d\'un autre écran et ce que fait la barre avec une fenêtre agrandie ou un jeu en plein écran.',
      'La barre affichée sur l\'écran est marquée « sur cet écran » dans la liste, et cochée au clic droit sur la barre. Le clic droit propose aussi « Enregistrer cette barre… ».',
      'Sur un autre écran, la barre plein écran se crée et se modifie depuis l\'onglet Barres. Un bandeau rappelle que tu la modifies, et « Revenir à la barre habituelle » te ramène.',
      'Mettre une barre depuis le clic droit affiche une notification avec Annuler.',
    ],
  },
  {
    version: '1.0.60', date: '2026-12-20',
    items: [
      'Nouveau widget GPU (catégorie PC et réseau) : la charge de ta carte graphique en anneau, comme CPU et RAM. Son panneau montre le graphique des 2 dernières minutes, la mémoire vidéo et les apps qui utilisent le plus la carte.',
      'Nouveau widget Everything (catégorie Productivité) : cherche n\'importe quel fichier ou dossier du PC dès la première lettre, avec le logiciel gratuit Everything. Entrée ouvre le fichier, Ctrl+Entrée ouvre son dossier.',
      'Si Everything est fermé, un bouton le lance. S\'il n\'est pas installé, un lien mène à sa page de téléchargement.',
    ],
  },
  {
    version: '1.0.59', date: '2026-12-20',
    items: [
      'Nouvelle rubrique dans les Réglages : Idées et bugs. Écris ton idée ou ton bug, puis « Envoyer sur GitHub » : la page s\'ouvre avec ton texte déjà rempli, tu relis et tu valides.',
      'Pour un bug, AyBar peut joindre les infos techniques : version, système, écrans et dernières erreurs du journal, sans ton nom ni tes dossiers. « Voir ce qui sera envoyé » te montre tout avant.',
      'Un lien ouvre la liste des idées et bugs déjà envoyés, pour suivre les réponses.',
    ],
  },
  {
    version: '1.0.58', date: '2026-12-19',
    items: [
      'Calcul rapide devient la Calculatrice, avec deux modes : Simple (un pavé de touches) et Complet. Elle se souvient du dernier choisi.',
      'Mode Complet : fonctions scientifiques, degrés ou radians, statistiques (moy(12; 15; 9), médiane, écart type), pgcd, combinaisons, nombre au hasard.',
      'Sous le résultat, ses autres écritures : fraction, multiple de π, hexadécimal, binaire, autres unités. Un clic les copie.',
      'Variables : écris « tva = 20 » puis Entrée, et réutilise tva dans tes calculs. « ans » reprend le dernier résultat.',
      'Dates : « jusqu\'à noël », « âge 14/07/1989 », « entre 01/03 et 15/04 », « dans 90 jours », avec les jours ouvrés.',
      'Nouvelles conversions : énergie, puissance, pression, angles, débit internet (« 1 Gbit/s en Mo/s »), durées (« 5000 s en hms »), bases et chiffres romains (« 255 en hex », « 2026 en romain »).',
      'Flèches haut et bas : tes calculs récents. Après Entrée, taper + ou × continue depuis le résultat.',
      'Deux fenêtres côte à côte qui remplissent l\'écran comptent maintenant comme une fenêtre plein écran : la barre s\'étire sur toute la largeur.',
      'Icône seule ou Normal : un widget que tu remets en Normal le reste, même si la barre manque de place (les autres se réduisent à sa place). Si un widget est réduit faute de place, son panneau te le dit.',
      'Plein écran (vidéo, jeu) : les widgets ne glissent plus quand la barre se cache puis revient.',
    ],
  },
  {
    version: '1.0.57', date: '2026-12-19',
    items: [
      'Discord : les pastilles restent. Une pastille arrivée reste sur l\'icône jusqu\'à ce que tu ouvres Discord, même s\'il la retire avant. « Effacer » (panneau ou clic droit) l\'enlève à la main.',
      'Discord Phoenix reconnu : son nombre de mentions s\'affiche, et « Afficher » le ramène depuis la zone de notification au lieu de lancer une deuxième app Discord. Fermé, il est relancé par Sunbird s\'il est installé.',
      'Deux Discord ouverts en même temps : la pastille de l\'un n\'efface plus celle de l\'autre.',
      'Les réglages des pastilles ont leur page : panneau Discord, puis « Pastilles ». Mentions et messages privés, messages sans mention et vocal se règlent chacun à part : afficher, forme (chiffre, point ou anneau), couleur.',
      'Aussi dans cette page : taille, « Garder jusqu\'à ce que tu ouvres Discord » et un petit rebond quand une pastille arrive, avec un aperçu en direct.',
      'Pastilles plus nettes : rondes, découpées dans l\'icône de Discord, quel que soit le fond.',
    ],
  },
  {
    version: '1.0.56', date: '2026-12-18',
    items: [
      'Discord : plus de pastille pour les messages sans mention. Seuls tes messages privés et les mentions en mettent une, en rouge avec le chiffre.',
      'Discord : une couleur, un sens. Rouge en haut à droite : à lire. Vert en bas à gauche : tu es en vocal. Micro ou casque coupé : l\'icône s\'affiche dans la pastille verte.',
      'Nouvelle section « Pastilles » dans le panneau Discord : choisis lesquelles s\'affichent (mentions, messages sans mention, vocal), leurs couleurs, le chiffre ou un point seul, et leur taille.',
    ],
  },
  {
    version: '1.0.55', date: '2026-12-18',
    items: [
      'Claude : nouvelle option « Relancer la session de 5 h » (Réglages, Comptes Claude, désactivée par défaut). Dès qu\'une session finit, AyBar envoie « ok » avec Haiku : la suivante démarre tout de suite, sans trou.',
    ],
  },
  {
    version: '1.0.54', date: '2026-12-18',
    items: [
      'Claude, ChatGPT et Cursor : sous chaque limite, une petite barre grise montre où tu en serais en consommant régulièrement, avec l\'écart (« +28 pts, plus vite que prévu » ou « tu as de la marge »).',
      'Dans la barre, un trait sur chaque jauge marque ce rythme régulier : si la couleur le dépasse, tu consommes plus vite que prévu.',
    ],
  },
  {
    version: '1.0.53', date: '2026-12-18',
    items: [
      'Discord : la bulle des messages non lus s\'affiche enfin sur l\'icône du widget (nombre, « 9+ » ou point), même quand Discord est réduit près de l\'horloge.',
      'Les pastilles que les apps posent sur leur bouton de la barre Windows ne font plus échouer ces apps quand AyBar tourne.',
    ],
  },
  {
    version: '1.0.52', date: '2026-12-18',
    items: [
      'Barre plus légère : une fenêtre cachée qui clignote en boucle (apps Linux, Bureau à distance) ne relance plus la liste des fenêtres chaque seconde.',
      'Le journal de la séance précédente est gardé (aybar.old.log), pour comprendre un souci après un redémarrage.',
    ],
  },
  {
    version: '1.0.51', date: '2026-12-17',
    items: [
      'Dossiers d\'apps : clic droit sur une app d\'un dossier, « Retirer de la barre » l\'enlève en une fois.',
      'Dossiers d\'apps : « Déplacer vers » range une app dans un autre dossier, sans repasser par le dock.',
      'Dossiers d\'apps : « Supprimer le dossier et ses apps » vide la barre d\'un coup.',
    ],
  },
  {
    version: '1.0.50', date: '2026-12-17',
    items: [
      'Notes : les dessins peuvent aller dans un autre dossier que les notes. Dans l\'onglet Dessin, « Changer de dossier » choisit le dossier des dessins.',
      'Lueur : chaque appareil a son curseur de luminosité dans le widget (sous ses rôles).',
    ],
  },
  {
    version: '1.0.49', date: '2026-12-17',
    items: [
      'Mode cinéma : éteins n\'importe quel écran, le principal compris. Il passe au noir. Clique dessus pour le rallumer, ou utilise « Rallumer » dans le widget.',
    ],
  },
  {
    version: '1.0.48', date: '2026-12-15',
    items: [
      'Réveil : simule un lever de soleil avec Lueur. Choisis la durée, les couleurs, la luminosité et le rythme. La lumière peut rester allumée après la sonnerie.',
      'Règle le son et demande une confirmation pour éviter de couper ton réveil par réflexe. Tes anciens réveils ne changent pas.',
      'Tu peux empêcher la veille automatique sans garder les écrans allumés. Laisse AyBar ouvert. Pour la lumière, lance aussi Lueur.',
    ],
  },
  {
    version: '1.0.47', date: '2026-12-15',
    items: [
      'Agenda : les calendriers se relisent toutes les 5 min (2, 5, 15 ou 30 dans Réglages → Agenda). Un calendrier qui n\'a pas changé n\'est pas retéléchargé, et rien ne tourne pendant un jeu.',
      'iCloud dans les deux sens : choisis « iCloud » pour les nouveaux événements (vue Calendriers ou l\'éditeur). L\'ajout rapide y va aussi, et ils arrivent sur ton iPhone.',
      'Un événement iCloud se modifie dans AyBar : titre, jour, heure. Le lieu, les notes et les alertes restent. Les événements qui se répètent se changent encore sur l\'iPhone.',
      'Vue Calendriers : « Envoyer dans iCloud » copie tes événements AyBar déjà créés vers iCloud.',
    ],
  },
  {
    version: '1.0.46', date: '2026-12-15',
    items: [
      'Réglages rangés : un accueil avec 7 rubriques (Apparence, Dock et écrans, Jeu et performances, Agenda, Widgets, Comptes, Aide). Échap ou la flèche pour revenir.',
      'Réglages : une recherche en haut. Tape « plein écran », « accent » ou « Boost » et seules les bonnes lignes restent, widgets compris.',
      'Personnaliser le dock : recherche de widgets, et la grosse catégorie Système est découpée (Barre, Son et musique, Écran, PC et réseau).',
      'Test de débit plus juste : 6 connexions et 6 s par mesure au lieu de 4. Il dure 15 s. Speedtest.net, qui teste un serveur tout proche de ton fournisseur, affiche souvent 5 à 15 % de plus.',
    ],
  },
  {
    version: '1.0.45', date: '2026-12-15',
    items: [
      'Nouveau widget « Rien que Discord » (catégorie Système) : un mini bouton dans le dock. Un clic coupe le son de toutes les autres apps (jeu, musique) pour entendre la conversation, un second remet tout. Il passe en corail tant que c\'est coupé.',
      'Les apps déjà muettes le restent, et le son revient même si tu quittes AyBar entre-temps.',
      'Raccourcis : chaque bouton peut avoir sa touche du clavier (ex. Ctrl+Alt+M), qui le lance de partout, même en jeu. Couper le micro, couper le son, rien que Discord, ou n\'importe quel bouton.',
      'Raccourcis : nouvelles actions AyBar (rien que Discord, mode cinéma, garder éveillé, masquer le dock) et un modèle « Rien que Discord ».',
    ],
  },
  {
    version: '1.0.44', date: '2026-12-14',
    items: [
      'Notes : « Mettre au clair » utilise maintenant Claude Haiku au lieu de Sonnet. C\'est plus rapide et ça prend beaucoup moins de ton quota Claude.',
      'Notes : sans Claude Code ni Codex, tu peux mettre tes notes au clair gratuitement avec Gemini. Crée une clé gratuite sur aistudio.google.com/apikey et colle-la une fois dans le panneau. La clé est chiffrée sur ton PC.',
    ],
  },
  {
    version: '1.0.43', date: '2026-12-14',
    items: [
      'Mode cinéma : c\'est maintenant un widget (catégorie Système), plus une option des Réglages. Ajoute-le au dock pour l\'utiliser.',
      'Bouton « Assombrir maintenant » : les autres écrans passent au noir ou s\'assombrissent tout de suite, sans plein écran, jusqu\'à « Rallumer les écrans ».',
      'Assombris : trois niveaux (Un peu, Moyen, Beaucoup), et l\'option « Les utiliser quand même » : les clics passent à travers, tu travailles sur un écran moins lumineux.',
      'Le mode automatique (film ou jeu en plein écran) reste, avec les mêmes choix.',
    ],
  },
  {
    version: '1.0.42', date: '2026-12-13',
    items: [
      'Lueur : un message reçu dans le mini WhatsApp fait respirer les LED en vert WhatsApp (ta règle WhatsApp dans Lueur), plus dans la couleur d\'AyBar. Il faut Lueur 1.3.2.',
      'Lueur : les autres notifications d\'AyBar ont leur couleur (Foot : celle de l\'équipe ; Agenda, Bouger, Alarme). Dans Lueur → Notifications, « Ajouter une appli » les propose à part (« AyBar · Foot »…) pour changer leur couleur ou les couper.',
    ],
  },
  {
    version: '1.0.41', date: '2026-12-12',
    items: [
      'Mode cinéma (Réglages → Écrans, désactivé par défaut) : quand l\'écran principal est en plein écran depuis 3 s (film, jeu), les autres écrans passent au noir. Un clic dessus les rallume jusqu\'au prochain plein écran.',
      'Mode cinéma : au choix, écrans noirs ou juste assombris, et rallumés au clic ou dès que la souris arrive dessus. Une alarme du minuteur les rallume.',
    ],
  },
  {
    version: '1.0.40', date: '2026-12-11',
    items: [
      'Lueur : chaque appareil a son interrupteur Allumé / Éteint. Un clic l\'éteint vraiment (LED noires, ampoule éteinte) ; il faut Lueur 1.3.0.',
      'Lueur : un appareil éteint par ses horaires l\'indique (« Éteint jusqu\'à 20:00 »).',
      'Lueur : le choix « Éteint » du rôle s\'appelle maintenant « Lueur n\'y touche pas » : l\'appareil garde sa dernière couleur, il ne s\'éteint pas.',
    ],
  },
  {
    version: '1.0.39', date: '2026-12-11',
    items: [
      'Une app réduite revient à sa taille d\'avant quand tu cliques dessus, en grand si elle était agrandie (certaines apps revenaient en petit).',
      'Dossiers : un clic molette sur une app l\'ouvre et le dossier reste ouvert, pour en lancer plusieurs. Il se ferme quand la souris le quitte.',
      'Minuteur : à la fin, une alarme douce sonne et revient jusqu\'à ce que tu cliques sur « Arrêter » (ou « +5 min »). Bulle sur l\'écran visible, notification Windows, tuile qui respire, et les LED Lueur qui respirent aussi si tu le veux.',
      'Nouveau mode Réveil dans le widget minuteur : choisis une heure (une fois, chaque jour ou en semaine), AyBar sonne avec la même alarme douce.',
      'Bulles d\'AyBar (rappels, alarmes, alertes) : choisis leur écran dans Réglages → Écrans. Si l\'écran principal est en plein écran (jeu, film), elles vont toutes seules sur un autre écran.',
      'Barre plein écran : sur un autre écran, personnalise la barre puis « Barres enregistrées » → « Créer une barre plein écran ». Quand l\'écran principal reste en plein écran plus de 3 s, cette barre prend la place de l\'habituelle (mets-y tous tes widgets), puis revient à la sortie.',
    ],
  },
  {
    version: '1.0.38', date: '2026-12-09',
    items: [
      'Renommer une app dans un dossier marche : « Renommer… » ouvre bien le champ du nom, et le nouveau nom s\'affiche tout de suite dans le dossier.',
    ],
  },
  {
    version: '1.0.37', date: '2026-12-09',
    items: [
      'Les apps et les dossiers de la barre sont revenus : en 1.0.36, une erreur au démarrage empêchait leur affichage (rien n\'était effacé).',
    ],
  },
  {
    version: '1.0.36', date: '2026-12-09',
    items: [
      'Renommer une app : clic droit sur son icône dans la barre ou dans un dossier, puis « Renommer… ». Le nouveau nom s\'affiche partout (infobulle, dossier, menus). « Remettre » redonne le nom d\'origine.',
    ],
  },
  {
    version: '1.0.35', date: '2026-12-09',
    items: [
      'Applis web installées (Instagram, TikTok, YouTube… depuis Chrome, Edge ou Brave) : elles ont leur propre icône dans la barre. Le point ne s\'allume plus quand Chrome est ouvert sur un autre site, et un clic ramène bien leur fenêtre au lieu de Chrome.',
    ],
  },
  {
    version: '1.0.34', date: '2026-12-09',
    items: [
      'Lueur : le bouton « Ouvrir Lueur » n\'ouvre plus plusieurs fenêtres. Chaque ouverture du panneau ajoutait un écouteur de clic en plus ; et AyBar ne relance plus Lueur s\'il vient d\'être lancé.',
    ],
  },
  {
    version: '1.0.33', date: '2026-12-09',
    items: [
      'WhatsApp refait : une vraie fenêtre au-dessus de la barre, avec sa barre de titre aux couleurs d\'AyBar (déplacer, garder au-dessus, recharger, cacher). La page s\'adapte à la taille de la fenêtre : plus de zoom trop gros ni de défilement sur les côtés.',
      'WhatsApp : redimensionne la fenêtre et déplace-la où tu veux, elle y reste jusqu\'au prochain redémarrage d\'AyBar.',
    ],
  },
  {
    version: '1.0.32', date: '2026-12-09',
    items: [
      'Mini WhatsApp : un clic sur la tuile ouvre WhatsApp au-dessus de la barre, pour lire et répondre sans quitter ce que tu fais. Connecte-toi une fois avec le QR code ; la pastille compte les discussions non lues.',
      'Widget Téléphone retiré.',
    ],
  },
  {
    version: '1.0.31', date: '2026-12-09',
    items: [
      'Widget Lueur refait : un aperçu en direct de tes bandes LED autour de l\'écran, le mode (écran, couleur fixe, éteint), l\'ambiance, Ciné tout seul en plein écran, la source (PC ou vidéo TikTok), la couleur avec des pastilles ou ta propre teinte, et la luminosité.',
      'Lueur : choisis pour chaque appareil (souris, manette, bandes…) s\'il suit l\'écran, prend la couleur fixe ou reste éteint, et active ou coupe les notifications lumineuses.',
      'Lueur : la tuile montre en petit les couleurs de tes LED, et un point rouge si OpenRGB est déconnecté. Les effets ne sont plus dans le widget.',
    ],
  },
  {
    version: '1.0.30', date: '2026-12-08',
    items: [
      'Une app que tu lances s\'ajoute à la fin de la barre : les autres icônes ne bougent plus.',
      'La barre ne saute plus quand une autre app fait croire à un redémarrage d\'Explorer : l\'espace réservé n\'est refait que s\'il a vraiment été perdu.',
      '« Noms des fenêtres » marche aussi pour les apps rangées dans un dossier.',
      'Glisser une app dans un dossier de plusieurs lignes est fluide, et tu peux la sortir directement vers la barre.',
      'La croix de la barre ferme aussi les apps réduites ou têtues. Si une app refuse, AyBar te le dit et propose « Forcer l\'arrêt ».',
      'Des dossiers dans les dossiers : dans un dossier ouvert, maintiens une app sur une autre (3 niveaux au plus).',
      'Nouveau mode Jour / nuit : clair le jour et sombre la nuit, selon tes heures (07:00 et 20:00 par défaut) ou selon le lever et le coucher du soleil, calculés sur ton PC.',
      'Nouveau widget Lueur : allume ou éteins tes LED, change l\'ambiance et la luminosité, lance ou arrête un effet. Si Lueur est fermé, un bouton le lance.',
      'Nouveau widget Bouger : il montre depuis combien de temps tu es assis et te rappelle doucement de te lever (toutes les 50 min, réglable), jamais la nuit ni en plein écran. Tu peux noter tes pas du jour.',
      'Nouveaux widgets WhatsApp et Téléphone (Lien avec le mobile, iPhone ou Android) : non-lus, derniers messages et appels manqués lus dans les notifications de Windows. Rien n\'est enregistré ni envoyé, et tu peux masquer le texte des messages.',
    ],
  },
  {
    version: '1.0.29', date: '2026-12-07',
    items: [
      'Réglages → À propos : « Site » ouvre maintenant le site d\'AyBar.',
    ],
  },
  {
    version: '1.0.28', date: '2026-12-07',
    items: [
      'Trois styles changent de nom : Glass devient Givre, Liquid Glass devient Eau, Midnight devient Nuit. Ton style reste le même.',
      'Discord : la sourdine montre un casque barré, comme dans Discord.',
    ],
  },
  {
    version: '1.0.27', date: '2026-12-06',
    items: [
      'Les menus du clic droit (apps, dossiers, dock, icône d\'AyBar dans la zone de notification) prennent les couleurs de ton style, en clair comme en sombre, au lieu du gris de Windows. Ils se pilotent aussi au clavier : flèches, Entrée, Échap.',
      'Nouvelles icônes partout dans AyBar (dock, panneaux, Réglages, menus), plus fines et toutes du même dessin. Les logos des apps ne changent pas.',
      'Premier lancement refait : à l\'installation, un accueil en trois étapes t\'aide à choisir clair ou sombre et le style, tes écrans, puis des widgets de départ (Essentiel, Travail, Jeu). Tu peux passer chaque étape, et le revoir dans Réglages → À propos → « Revoir l\'accueil ».',
    ],
  },
  {
    version: '1.0.26', date: '2026-12-05',
    items: [
      'Nouveau logo : un A pêche sur un carré brun aux coins doux, avec une barre corail en dessous. Il change aussi sur l\'icône de l\'app et dans la zone de notification.',
      'Le style Pêche s\'appelle maintenant Ay. Rien ne change pour toi : tes couleurs et tes réglages restent les mêmes.',
    ],
  },
  {
    version: '1.0.25', date: '2026-12-05',
    items: [
      'Nouveau style Pêche, devenu le style principal : fond pêche (ou brun en mode sombre), boutons corail et nouvelles polices. Ton mode clair, sombre ou auto et ton accent sont gardés. Pour revenir à ton ancien style : Réglages → Apparence, puis choisis-le dans la liste.',
    ],
  },
  {
    version: '1.0.24', date: '2026-12-05',
    items: [
      'Nouveautés dans AyBar : après une mise à jour, une petite bulle te dit ce qui a changé. La liste reste dans Réglages → À propos → Nouveautés.',
      'Raccourcis : le nombre de boutons posés dans la barre se règle écran par écran (« Dans cette barre »).',
      'Barres enregistrées : en mode personnalisation, enregistre une barre sous un nom (« Jeu », « Travail »), remets-la sur n\'importe quel écran, ou partage-la en fichier .aybar.',
      'Dessin : pot de peinture pour remplir une zone, pipette, trait droit, rectangle et cercle (Maj pour un trait bien droit ou un cercle parfait), Rétablir avec Ctrl+Y.',
      'Réglages → Mon compte AyBar : exporte tout (réglages, barres, tâches, notes, événements) dans un fichier, et importe-le sur ton nouveau PC.',
      'La place réservée à la barre en bas de l\'écran revient toute seule si Windows la perd au démarrage : les fenêtres ne passent plus dessous.',
      'Mode sombre : les listes à choix (ex. « Rappels des matchs » du Foot) sont enfin lisibles.',
    ],
  },
  {
    version: '1.0.23', date: '2026-12-04',
    items: [
      'Nouveau widget Raccourcis, façon Stream Deck : des boutons qui lancent une app, un lien, un raccourci clavier ou un texte tout prêt.',
      'Temps d\'écran plus complet : moyenne par jour, comparaison avec la semaine d\'avant, catégories (Jeux, Réseaux sociaux…) et limites douces.',
      'Temps d\'écran : « Ma journée se termine à » pour que tes soirées après minuit comptent pour la veille.',
      'Notes : choisis le dossier où elles sont enregistrées, le titre devient le nom du fichier, et un onglet Dessin.',
      'Apps lancées au démarrage du PC : tu vois ce qui ralentit le démarrage et tu peux le couper, puis le remettre.',
      'Icône seule réglable barre par barre quand tu as plusieurs écrans.',
      'La barre se recolle toute seule au bord de l\'écran si Windows la déplace au démarrage.',
      'Réglages → Dépannage : Redémarrer AyBar, Replacer la barre, ouvrir le journal et copier les infos à envoyer en cas de souci.',
    ],
  },
  {
    version: '1.0.22', date: '2026-12-04',
    items: [
      'Réseau : test de débit en 10 secondes, lancé seulement quand tu cliques.',
      'Réseau : tes adresses IP sont masquées par défaut, pratique en stream ou en partage d\'écran.',
      'Prochain événement sous l\'heure : Non, 12 h, 3 jours ou 7 jours, et tu peux en cacher certains.',
      'Foot : mode anti-spoil, aucun score tant que tu n\'as pas cliqué sur « Voir le score ».',
      'Réglettes de volume plus faciles : tu peux continuer à glisser même en sortant de la barre.',
      'Horloge : les secondes, si tu les affiches, sont plus petites et plus discrètes.',
      'Panneau Discord plus aéré, et Spotify n\'affiche plus que la pochette.',
    ],
  },
  {
    version: '1.0.21', date: '2026-12-02',
    items: [
      'Nouveau widget Foot : tes équipes, le match en direct, les rappels avant le coup d\'envoi et les matchs dans l\'agenda.',
      'Tâches en icône seule : une pastille montre combien il en reste, en rouge s\'il y en a en retard.',
      'Spotify : un clic sur une playlist lance vraiment la lecture.',
    ],
  },
  {
    version: '1.0.20', date: '2026-12-02',
    items: [
      'Panneaux plus aérés : plus de marge, lignes et boutons plus grands, panneaux 10 % plus larges.',
      'Horloge : le prochain événement de ton agenda s\'affiche sous l\'heure.',
      'Discord : la tuile montre un micro ou un casque rouge quand tu es coupé en vocal.',
    ],
  },
  {
    version: '1.0.19', date: '2026-12-02',
    items: [
      'Agenda : les anniversaires de tes contacts iCloud arrivent tout seuls.',
      'Agenda : plusieurs calendriers iCloud à la fois, chacun avec sa couleur.',
      'Spotify est reconnu même installé depuis le Microsoft Store.',
      'Panneau Discord refait, plus simple.',
    ],
  },
  {
    version: '1.0.18', date: '2026-12-02',
    items: [
      'Agenda : connecte Google, iCloud ou Outlook en 3 étapes, avec événements répétés, anniversaires et rappels.',
      'Média : mode Spotify avec de grosses commandes, faciles à viser.',
      'Dossiers d\'apps : ferme une app ouverte directement depuis le dossier.',
      'Panneaux plus rapides à l\'ouverture, et un panneau où tu écris ne se ferme plus quand tu vas copier quelque chose ailleurs.',
      'Gemini : une barre de recherche directement dans le dock.',
      'Plusieurs écrans avec des échelles différentes : les barres ont enfin toutes la bonne hauteur.',
      'Nouvelle identité : logo encre et jaune, style Solide par défaut.',
    ],
  },
  {
    version: '1.0.17', date: '2026-12-01',
    items: [
      'Nouveau logo et Réglages → À propos.',
      'Les 31 panneaux relus un par un : textes coupés, marges et contrastes corrigés.',
      'Notes : un lien vers le fichier juste après « Enregistrer sous ».',
    ],
  },
  {
    version: '1.0.16', date: '2026-11-30',
    items: [
      'Rangement du code d\'AyBar pour les prochaines nouveautés, rien ne change pour toi.',
      'Widget Son : plus d\'erreur sur un PC sans carte son.',
    ],
  },
  {
    version: '1.0.15', date: '2026-11-30',
    items: [
      'IA en un clic : Gemini, ChatGPT (Codex), Claude et Cursor avec leurs limites d\'utilisation.',
      'Recherche avec le mode IA de Google.',
      'Le minuteur reste à jour sur tes autres écrans pendant un jeu en plein écran.',
    ],
  },
  {
    version: '1.0.14', date: '2026-11-30',
    items: [
      'Notes : copie de secours, « Enregistrer sous » et « Mettre au clair ».',
      'Bluetooth dans le panneau Réseau.',
      'Nouveau widget Discord, avec le vocal.',
    ],
  },
];
