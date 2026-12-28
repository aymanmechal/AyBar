'use strict';
// Configuration : %APPDATA%/aybar/config.json
// `config` est un objet STABLE (jamais réaffecté) : chaque module peut le garder en référence.
// Modifier : `update(patch)` (enregistre + événement 'change'), ou muter puis `save()`.
// Événements : 'change' (patch, avant) pour réagir à une option ; 'saved' (config) pour la renvoyer aux docks.
const path = require('path');
const EventEmitter = require('events');
const { app } = require('electron');
const { DOCK_H } = require('./constants');
const { writeJson, readJson } = require('./util');

const DEFAULT_CONFIG = {
  position: 'bottom',          // 'bottom' | 'top'
  appLabels: false,            // titre de la fenêtre à côté de l'icône (Windows : « Ne jamais combiner »)
  layout: 'pill',              // 'pill' (centrée) | 'left' (pilule à gauche) | 'full'
  style: 'peche',              // 'peche' (style Ay) | 'glass' | 'liquid' | 'solid' | 'midnight' | 'pop' | 'mocha' | 'terminal' | 'clay'
  mode: 'auto',                // 'auto' (suit Windows) | 'light' | 'dark' | 'hours' (clair de dayStart à nightStart) | 'sun' (clair du lever au coucher)
  dayStart: '07:00',           // mode 'hours' : début du jour (HH:MM)
  nightStart: '20:00',         // mode 'hours' : début de la nuit (HH:MM)
  sunPos: null,                // mode 'sun' : { lat, lon, name } arrondis au centième (sans position : les heures ci-dessus)
  size: 'medium',              // 'small' | 'medium' | 'large'
  accent: '',                  // couleur d'accent ('' = celle du style, 'wallpaper' = celle du fond d'écran)
  accentWall: '',              // couleur trouvée dans le fond d'écran (dock/wallpaper.js ; '' : aucune couleur franche)
  fx: 'full',                  // effets de la barre à la souris : 'full' (loupe, lumière, saut) | 'calm' (lumière) | 'off'
  taskbarMode: 'hide',         // 'hide' | 'autohide' | 'off'
  reserveSpace: true,          // les fenêtres maximisées s'arrêtent au-dessus du dock
  hideOnFullscreen: true,      // caché en plein écran, réapparaît en touchant le bord
  revealInFullscreen: true,    // plein écran : le dock sort en laissant la souris au bord (non en mode Jeu)
  expandOnMax: true,           // une fenêtre maximisée : le dock s'étend sur toute la largeur (plus d'espaces vides)
  autoHide: false,             // masquage automatique (coin droit du dock ou Ctrl+Alt+B), révélé en touchant le bord
  autoHideScreens: {},         // clé d'écran secondaire -> masquage automatique (verrou du coin de cette barre)
  launchAtLogin: false,
  eco: 'auto',                 // mode économie : 'auto' (PC ≤ 8 Go ou sur batterie) | 'on' | 'off'
  boost: false,                // Boost : plan Performances élevées, mode Jeu Windows, apps de fond fermées (features/system/boost.js)
  boostPower: true,            // Boost : plan Performances élevées (sauf si un plan performances est déjà actif)
  boostGameMode: true,         // Boost : mode Jeu Windows activé s'il était coupé (remis comme avant à l'arrêt)
  boostApps: true,             // Boost : ferme les apps de boostKill
  boostKill: [],               // apps de fond fermées par le Boost (noms d'exécutables, ex. 'OneDrive.exe')
  startupOff: {},              // services passés en Manuel par AyBar ('svc:<nom>' -> 'auto' | 'delayed', mode à remettre)
  startupExpert: false,        // Apps au démarrage : Windows, pilotes et sécurité peuvent aussi être coupés (avec confirmation)
  city: '',                    // vide = localisation automatique (IP)
  cornerAction: 'lock',        // coin droit du dock : 'lock' (verrou) | 'desktop' (afficher le bureau)
  eventReminder: 10,           // rappel des événements : minutes avant (0 = pas de rappel)
  calendarRefresh: 5,          // calendriers en ligne relus toutes les N minutes (léger : rien n'est retéléchargé s'ils n'ont pas changé)
  agendaDest: 'local',         // nouveaux événements : 'local' (AyBar, ce PC) | 'icloud' (calendrier iCloud choisi)
  nextEvent: 72,               // prochain événement sous l'heure et dans la tuile Agenda : jusqu'à N heures (0 = jamais)
  quietCals: [],               // calendriers « pas mis en avant » (adresse iCal ou iCloud, 'icloud-contacts') : jamais dans le prochain événement
  welcomed: false,             // accueil en trois étapes déjà montré (version installée, installation neuve seulement)
  seenVersion: '',             // dernière version dont la bulle « AyBar X installée » a été montrée (nouveautés)
  v2Later: 0,                  // passage à AyBar 2 proposé : 0 = à proposer, date (ms) = pas avant, -1 = plus jamais
  newsRead: '',                // dernière version dont les nouveautés ont été ouvertes (point sur Réglages d'ici là)
  clockSeconds: false,         // horloge du dock avec les secondes
  clock12h: false,             // format 12 h (3:05 PM)
  mediaView: 'video',          // panneau Média : 'video' (aperçu en direct de la fenêtre qui joue) | 'image' (pochette ou image fixe)
  spotifyPins: [],             // panneau Média, mode Spotify : liens épinglés { uri, type, name, art (petite pochette JPEG) }
  calendars: [],               // [{ name, url, color, off }] liens iCal secrets (Google, Outlook, iCloud) ; off : décoché
  deckButtons: [],             // widget Raccourcis : [{ id, label, icon ('' = auto, 'lib:<nom>', image data:), color, steps: [{ type, value, wait }] }]
  deckBar: 0,                  // widget Raccourcis : nombre de boutons (0 à 4) posés directement dans la barre principale
  deckBarSecondary: 0,         // idem pour un écran secondaire qui n'a pas encore son propre réglage
  deckBarScreens: {},          // clé de l'écran secondaire -> nombre de boutons dans sa barre
  footTeams: [],               // widget Foot : [{ id, name, abbr, league, color, logo, remind (min, 0 = non), agenda, goals, final, nospoil, fotmob }] (ESPN)
  footNoSpoil: false,          // widget Foot : anti-spoil pour toutes les équipes (scores masqués, alertes « But ! » et score final coupées)
  moveOn: true,                // widget Bouger : rappel de se lever (notification douce)
  moveEvery: 50,               // widget Bouger : rappel après N minutes assis (20 à 180)
  moveFrom: 8,                 // widget Bouger : heures actives, de moveFrom h à moveTo h (pas de rappel en dehors)
  moveTo: 22,
  screenDayEnd: 0,             // Temps d'écran : heure où finit la journée (0 = minuit, 1 à 6 : la nuit compte pour la veille)
  screenLateAsked: false,      // Temps d'écran : la proposition « finir la journée à 4 h » a déjà eu une réponse
  screenCats: {},              // Temps d'écran : exe (nom en minuscules, sans .exe) -> catégorie choisie à la main
  screenLimits: {},            // Temps d'écran : exe -> limite douce en minutes par jour (une notification, rien n'est bloqué)
  claudeAlert: 80,             // % d'utilisation Claude déclenchant une alerte (0 = jamais)
  claudeChain: false,          // relancer la session de 5 h dès qu'elle finit (un « ok » avec Haiku)
  claudeDirs: [],              // dossiers de config Claude Code ajoutés à la main
  claudeHidden: [],            // dossiers détectés mais masqués
  claudeNames: {},             // dossier -> nom affiché
  claudeMain: '',              // dossier du compte montré dans la tuile ('' : les deux plus disponibles)
  disks: [],                   // lettres affichées ([] = toutes)
  notesDir: '',                // dossier où les notes (.md) sont enregistrées ('' = Documents)
  drawDir: '',                 // dossier des dessins (.png) ('' = celui des notes)
  pins: [],                    // apps épinglées dans AyBar : { id, type:'app', path, name } | { id, type:'folder', name, color, apps:[{ path, name } | sous-dossier] }
  hiddenPins: [],              // épingles de la barre Windows retirées depuis AyBar (.lnk)
  pinOrder: [],                // ordre de la rangée d'apps épinglées
  appNames: {},                // clé de l'app (exe en minuscules ou « aumid:… ») -> nom choisi (clic droit > Renommer…)
  // Ordre par défaut (conventions Windows 11 / macOS) :
  //  gauche  : Démarrer, Recherche, Vue des tâches, apps (comme la barre Windows)
  //  milieu  : infos et outils (météo, Claude, CPU, RAM, disques, focus, lecture, todos)
  //  droite  : zone de notification (notes, ^ langue Wi-Fi son, batterie collée au son), puis calendrier / heure, réglages
  widgets: ['start', 'search', 'taskview', 'apps', 'weather', 'claude', 'cpu', 'ram', 'storage', 'timer', 'media', 'todos', 'notes', 'status', 'battery', 'agenda', 'clock', 'settings'],
  multiDock: true,             // un dock compact sur chaque écran secondaire
  appsPerScreen: true,         // chaque dock montre les fenêtres de son écran (les épingles partout)
  profile: 'global',            // mode actuel (Global / Dev / Jeu), voir src/main/core/modes.js
  profiles: {},                  // barre enregistrée de chaque mode
  iconWidgets: [],               // widgets en icône seule dans la barre principale (pied du panneau ou clic droit)
  iconWidgetsSecondary: [],      // idem pour un écran secondaire qui n'a pas encore son propre réglage
  iconWidgetsScreens: {},        // clé de l'écran secondaire -> widgets en icône seule dans sa barre
  folderAppsOutside: false,      // une app ouverte rangée dans un dossier s'affiche aussi hors du dossier
  widgetsSecondary: ['start', 'search', 'taskview', 'apps', 'clock', 'settings'], // barre d'un écran secondaire qui n'a pas encore la sienne
  widgetsScreens: {},          // barre propre à chaque écran secondaire : clé de l'écran (« 1920,0 », voir dock/windows.js monKey) -> widgets
  savedBars: [],               // barres enregistrées (mode personnalisation) : [{ id, title, created (ms), widgets, iconWidgets, deckBar }]
  fsBarScreens: {},            // clé de l'écran secondaire -> id d'une barre enregistrée, montrée quand l'écran principal est en plein écran
  toastScreen: 'auto',         // bulles d'AyBar : 'auto' (écran principal, un autre s'il est en plein écran), '' (principal) ou clé d'écran
  cinema: false,               // mode cinéma : un écran en plein écran depuis 3 s -> les autres s'éteignent ou s'assombrissent (features/cinema)
  cinemaScreens: {},           // réglages par écran : clé de l'écran (monKey) -> { film: 'on' | 'dim' | 'black', dim: 10 à 95 }
  cinemaShade: 'black',        // écrans sans réglage, pendant un film : 'black' (noir complet) | 'dim' (assombris)
  cinemaWake: 'click',         // les écrans se rallument : 'click' (clic dessus) | 'mouse' (dès que la souris arrive dessus)
  cinemaDim: 70,               // écrans sans réglage : force de l'assombrissement, en % de noir
  cinemaThrough: true,         // assombris et utilisables : les clics passent à travers le voile (retiré depuis le widget)
  airpodsPause: false,         // pause quand un écouteur AirPods quitte l'oreille, reprise quand il y revient (features/system/airpods)
  discordSolo: [],             // « Rien que Discord » en cours : apps coupées par AyBar, à rallumer
};
const STYLES = ['peche', 'glass', 'liquid', 'solid', 'midnight', 'pop', 'mocha', 'terminal', 'clay'];
const MODES = ['auto', 'light', 'dark', 'hours', 'sun'];
const FX = ['full', 'calm', 'off'];
const isTime = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
function cleanPos(p) {
  if (!p || typeof p !== 'object') return null;
  const lat = Number(p.lat), lon = Number(p.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, name: typeof p.name === 'string' ? p.name.slice(0, 60) : '' };
}
// Barre enregistrée : seulement des identifiants de widgets et le nombre de boutons Raccourcis (aucune donnée privée)
function cleanBar(b) {
  if (!b || typeof b !== 'object' || !Array.isArray(b.widgets)) return null;
  const title = typeof b.title === 'string' ? b.title.trim().slice(0, 40) : '';
  const widgets = b.widgets.filter((x) => typeof x === 'string' && x);
  if (!title || !widgets.length) return null;
  return {
    id: typeof b.id === 'string' && b.id ? b.id : 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title, created: Number(b.created) || Date.now(), widgets,
    iconWidgets: (Array.isArray(b.iconWidgets) ? b.iconWidgets : []).filter((x) => widgets.includes(x)),
    deckBar: Math.min(4, Math.max(0, Math.round(Number(b.deckBar)) || 0)),
  };
}
const configPath = () => path.join(app.getPath('userData'), 'config.json');
const config = { ...DEFAULT_CONFIG };
const events = new EventEmitter();
events.setMaxListeners(50);

function write() { writeJson(configPath(), config, true); }
function save() {
  try { write(); } catch (e) { console.error('config', e); }
  events.emit('saved', config);
}
function update(patch) {
  patch = { ...patch };
  if ('style' in patch && !STYLES.includes(patch.style)) delete patch.style; // style inconnu : ignoré (pas de dock sans thème)
  if ('mode' in patch && !MODES.includes(patch.mode)) delete patch.mode;
  if ('fx' in patch && !FX.includes(patch.fx)) delete patch.fx;
  if ('cinemaShade' in patch && !['black', 'dim'].includes(patch.cinemaShade)) delete patch.cinemaShade;
  if ('cinemaWake' in patch && !['click', 'mouse'].includes(patch.cinemaWake)) delete patch.cinemaWake;
  for (const k of ['dayStart', 'nightStart']) if (k in patch && !isTime(patch[k])) delete patch[k];
  if ('sunPos' in patch && patch.sunPos !== null) { const p = cleanPos(patch.sunPos); if (p) patch.sunPos = p; else delete patch.sunPos; }
  const prev = { ...config };
  Object.assign(config, patch);
  try { write(); } catch (e) { console.error('config', e); }
  events.emit('change', patch, prev);
  events.emit('saved', config);
  return config;
}

// Migrations des anciennes configs (au lancement et à l'import d'une sauvegarde) : renvoie une config complète
function migrate(saved) {
  const config = { ...DEFAULT_CONFIG, ...saved };
  config.widgets = [...(config.widgets || DEFAULT_CONFIG.widgets)];
  config.seenWidgets = [...(config.seenWidgets || [])];
  if (!DOCK_H[config.size]) config.size = 'medium';
  // White / Black sont devenus le style « Solide » en clair / sombre
  if (config.style === 'white' || config.style === 'black') { config.mode = config.style === 'white' ? 'light' : 'dark'; config.style = 'solid'; }
  if (!STYLES.includes(config.style)) config.style = 'peche';
  if (!MODES.includes(config.mode)) config.mode = 'auto';
  if (!FX.includes(config.fx)) config.fx = 'full';
  for (const k of ['dayStart', 'nightStart']) if (!isTime(config[k])) config[k] = DEFAULT_CONFIG[k];
  config.sunPos = cleanPos(config.sunPos);
  if (!['pill', 'left', 'full'].includes(config.layout)) config.layout = 'pill';
  let changed = false;
  // Ay (clé 'peche') devient le style principal : chaque config passe dessus une seule fois (mode clair / sombre et accent gardés ;
  // l'ancien style se choisit de nouveau dans Réglages ou en personnalisant le dock)
  if (!config.seenWidgets.includes('style@peche')) { config.seenWidgets.push('style@peche'); config.style = 'peche'; changed = true; }
  // Nouveaux widgets : ajoutés une seule fois aux configs existantes (l'utilisateur peut ensuite les retirer)
  const NEW = { claude: 'cpu', timer: 'todos', agenda: 'clock', status: 'agenda', media: 'todos', taskview: 'apps', discord: 'cpu' }; // id -> inséré avant
  for (const [id, before] of Object.entries(NEW)) {
    if (config.seenWidgets.includes(id)) continue;
    config.seenWidgets.push(id); changed = true;
    if (config.widgets.includes(id)) continue;
    const i = config.widgets.indexOf(before);
    config.widgets.splice(i < 0 ? Math.max(config.widgets.length - 1, 0) : i, 0, id);
  }
  // Pomodoro fusionné dans la tuile Minuteur (Focus / Minuteur / Chrono)
  if (config.widgets.includes('pomodoro')) {
    const i = config.widgets.indexOf('pomodoro');
    if (config.widgets.includes('timer')) config.widgets.splice(i, 1); else config.widgets[i] = 'timer';
    changed = true;
  }
  // Écrans secondaires : l'engrenage des réglages y est par défaut, pour personnaliser facilement (une seule fois)
  if (!config.seenWidgets.includes('settings@secondary')) {
    config.seenWidgets.push('settings@secondary'); changed = true;
    config.widgetsSecondary = [...(config.widgetsSecondary || DEFAULT_CONFIG.widgetsSecondary)];
    if (!config.widgetsSecondary.includes('settings')) config.widgetsSecondary.push('settings');
  }
  if (!Array.isArray(config.pins)) config.pins = [];
  const byScreen = (scr) => (scr && typeof scr === 'object' && !Array.isArray(scr) ? Object.fromEntries(Object.entries(scr).filter(([, l]) => Array.isArray(l))) : {});
  config.widgetsScreens = byScreen(config.widgetsScreens);
  config.iconWidgetsScreens = byScreen(config.iconWidgetsScreens);
  config.savedBars = (Array.isArray(config.savedBars) ? config.savedBars : []).map(cleanBar).filter(Boolean);
  if (!config.fsBarScreens || typeof config.fsBarScreens !== 'object' || Array.isArray(config.fsBarScreens)) config.fsBarScreens = {};
  // L'icône seule était commune à toutes les barres : les écrans secondaires gardent ce qu'ils montraient (une seule fois)
  if (!config.deckBarScreens || typeof config.deckBarScreens !== 'object' || Array.isArray(config.deckBarScreens)) config.deckBarScreens = {};
  // Les boutons Raccourcis dans la barre étaient communs à tous les écrans : les écrans secondaires gardent ce qu'ils montraient
  if (saved.deckBarSecondary === undefined && config.deckBar) { config.deckBarSecondary = config.deckBar; changed = true; }
  if (!Array.isArray(saved.iconWidgetsSecondary)) { config.iconWidgetsSecondary = [...(Array.isArray(config.iconWidgets) ? config.iconWidgets : [])]; changed = true; }
  if (saved.installedOnce && saved.welcomed === undefined) { config.welcomed = true; changed = true; } // déjà installé avant l'accueil
  // Accueil en trois étapes : seulement pour une installation neuve (aucune config enregistrée), jamais à une mise à jour
  if (!config.seenWidgets.includes('welcome@steps')) {
    config.seenWidgets.push('welcome@steps'); changed = true;
    if (Object.keys(saved).length) config.welcomed = true;
  }
  // La batterie se place juste après le groupe son / Wi-Fi (comme Windows 11 et macOS), une seule fois
  if (!config.seenWidgets.includes('battery@tray')) {
    config.seenWidgets.push('battery@tray', 'battery@right'); changed = true;
    const l = config.widgets, i = l.indexOf('battery');
    if (i >= 0) {
      l.splice(i, 1);
      let at = ['status', 'audio', 'network', 'lang', 'tray'].map((x) => l.indexOf(x)).filter((x) => x >= 0);
      if (at.length) l.splice(Math.max(...at) + 1, 0, 'battery');
      else { at = ['agenda', 'clock', 'settings'].map((x) => l.indexOf(x)).filter((x) => x >= 0); l.splice(at.length ? Math.min(...at) : l.length, 0, 'battery'); }
    }
  }
  // (ancienne règle, gardée pour les configs qui ne l'ont pas encore vue)
  if (!config.seenWidgets.includes('battery@right')) {
    config.seenWidgets.push('battery@right'); changed = true;
    const l = config.widgets, i = l.indexOf('battery');
    if (i >= 0) {
      l.splice(i, 1);
      const at = ['status', 'tray', 'lang', 'audio', 'network', 'notif', 'agenda', 'clock', 'settings'].map((x) => l.indexOf(x)).filter((x) => x >= 0);
      l.splice(at.length ? Math.min(...at) : l.length, 0, 'battery');
    }
  }
  // Les dossiers d'apps vivent maintenant dans la rangée d'apps : l'ancien widget « pins » disparaît
  for (const k of ['widgets', 'widgetsSecondary']) {
    if (Array.isArray(config[k]) && config[k].includes('pins')) { config[k] = config[k].filter((x) => x !== 'pins'); changed = true; }
  }
  return { config, changed };
}
function load() {
  const r = migrate(readJson(configPath()) || {});
  Object.assign(config, r.config);
  if (r.changed) { try { write(); } catch {} }
  events.emit('loaded');
}

// Toutes les listes de widgets qui peuvent être à l'écran : barre principale, écrans secondaires et leurs barres « plein écran »
function barsInUse() {
  const fs = Object.values(config.fsBarScreens || {}).map((id) => (config.savedBars || []).find((b) => b.id === id)).filter(Boolean).map((b) => b.widgets);
  return [config.widgets, config.widgetsSecondary, ...Object.values(config.widgetsScreens || {}), ...fs].filter(Array.isArray);
}

// couleur d'accent à afficher ('' : celle du style)
const accent = () => (config.accent === 'wallpaper' ? config.accentWall : config.accent) || '';

module.exports = { config, accent, events, load, migrate, save, update, barsInUse, DEFAULT_CONFIG, STYLES };
