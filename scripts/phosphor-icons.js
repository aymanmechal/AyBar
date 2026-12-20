// Génère le tableau des icônes d'AyBar (src/renderer/js/icons.js, entre les marqueurs « phosphor ») depuis Phosphor
// (licence MIT, https://phosphoricons.com). Seules les icônes listées ici sont embarquées.
// Usage : npm pack @phosphor-icons/core && tar xzf phosphor-icons-core-*.tgz && node scripts/phosphor-icons.js package
// Ajouter une icône : une ligne « clé: 'nom-phosphor' » ci-dessous (nom en -fill = style Fill), puis relancer.
'use strict';
const fs = require('fs');
const path = require('path');

// headoff (casque barré) est dessiné à la main dans icons.js, après le bloc généré.
const ICONS = {
  // Barre, panneaux et réglages
  search: 'magnifying-glass', settings: 'gear-six', plus: 'plus', minus: 'minus', x: 'x', check: 'check',
  checksq: 'check-square', chevL: 'caret-left', chevR: 'caret-right', up: 'caret-up', down: 'caret-down', arrowUp: 'arrow-up',
  arrowDown: 'arrow-down', edit: 'pencil-simple', trash: 'trash', refresh: 'arrows-clockwise', link: 'link',
  external: 'arrow-square-out', copy: 'copy', download: 'download-simple', clipboard: 'clipboard', lock: 'lock',
  unlock: 'lock-open', pin: 'push-pin', grip: 'dots-six-vertical', grid: 'squares-four', sliders: 'sliders', eyeoff: 'eye-slash',
  power: 'power', logout: 'sign-out', userplus: 'user-plus', circle: 'circle', bell: 'bell', flag: 'flag', flagFill: 'flag-fill',
  taskview: 'browsers', maximize: 'square', expand: 'arrows-out-simple', folder: 'folder', desktop: 'monitor', deck: 'grid-nine',
  globe: 'globe', earth: 'globe-hemisphere-west', contrast: 'circle-half', sparkles: 'sparkle', star4: 'sparkle', cube: 'cube',
  calculator: 'calculator', scissors: 'scissors', fileSearch: 'file-magnifying-glass',
  // Système, son et réseau
  cpu: 'cpu', gpu: 'graphics-card', ram: 'memory', disk: 'hard-drive', battery: 'battery-empty', bolt: 'lightning', boltFill: 'lightning-fill',
  gauge: 'gauge', activity: 'pulse', thermo: 'thermometer-simple', vol0: 'speaker-none', vol1: 'speaker-low',
  vol2: 'speaker-high', volx: 'speaker-x', mic: 'microphone', micoff: 'microphone-slash', headphones: 'headphones',
  speaker: 'speaker-hifi', ethernet: 'network', wifi1: 'wifi-low', wifi2: 'wifi-medium',
  wifi3: 'wifi-high', wifioff: 'wifi-slash', bluetooth: 'bluetooth', plane: 'airplane', mouse: 'mouse', keyboard: 'keyboard',
  gamepad: 'game-controller', phone: 'device-mobile', watch: 'watch',
  // Temps, agenda et météo
  timer: 'clock-countdown', stopwatch: 'timer', clock: 'clock', calendar: 'calendar-blank', calclock: 'calendar-dots',
  cake: 'cake', hourglass: 'hourglass', coffee: 'coffee', location: 'map-pin', drop: 'drop', wind: 'wind', sun: 'sun',
  moon: 'moon', cloudsun: 'cloud-sun', cloudmoon: 'cloud-moon', cloud: 'cloud', fog: 'cloud-fog', rain: 'cloud-rain',
  snow: 'cloud-snow', storm: 'cloud-lightning', sunrise: 'sun-horizon', sunset: 'moon-stars',
  // Médias
  play: 'play', pause: 'pause', reset: 'arrow-counter-clockwise', playFill: 'play-fill', pauseFill: 'pause-fill',
  skip: 'skip-forward', skipBack: 'skip-back', repeat: 'repeat', spRepeat: 'repeat', spRepeat1: 'repeat-once',
  spShuffle: 'shuffle', music: 'music-notes', image: 'image', monitorPlay: 'monitor-play',
  // Notes, extraits, Claude, Discord, foot
  note: 'note', clipList: 'clipboard-text', clipPaste: 'clipboard', chat: 'chat-circle', send: 'arrow-up', stop: 'stop',
  compose: 'note-pencil', star: 'star', starFill: 'star-fill', gauge2: 'chart-line-up', hangup: 'phone-disconnect',
  ball: 'soccer-ball', ndUndo: 'arrow-u-up-left', ndRedo: 'arrow-u-up-right', ndBrush: 'paint-brush', ndEraser: 'eraser',
  ndFill: 'paint-bucket', ndPick: 'eyedropper', ndLine: 'line-segment', ndRect: 'rectangle', ndEllipse: 'circle',
  // Raccourcis (bibliothèque)
  dkKeys: 'keyboard', dkPad: 'game-controller', dkCamera: 'camera', dkTerm: 'terminal', dkText: 'text-t', dkMulti: 'stack',
  dkRec: 'record', dkCut: 'scissors', dkCalc: 'calculator', dkChat: 'chat-centered', dkMail: 'envelope-simple', dkCode: 'code',
  dkHome: 'house', dkLive: 'broadcast', dkPrev: 'skip-back', dkPic: 'image',
};
// grandes icônes des écrans vides : dessinées aussi en Duotone (Icons.duo)
const DUO = ['checksq', 'music', 'clipList', 'calendar'];

const pkg = process.argv[2];
if (!pkg || !fs.existsSync(path.join(pkg, 'assets', 'regular'))) {
  console.error('Donne le dossier du paquet @phosphor-icons/core (celui qui contient assets/regular).');
  process.exit(1);
}
const paths = (file) => [...fs.readFileSync(file, 'utf8').matchAll(/<path[^>]*>/g)].map(([tag]) => ({ tag, d: / d="([^"]+)"/.exec(tag)[1] }));
const one = (file) => {
  const p = paths(file);
  if (p.length !== 1) throw new Error(`${file} : ${p.length} tracés, un seul attendu`);
  return p[0].d;
};

const P = {}, D = {};
for (const [key, name] of Object.entries(ICONS)) {
  const weight = name.endsWith('-fill') ? 'fill' : 'regular';
  P[key] = one(path.join(pkg, 'assets', weight, name + '.svg'));
}
for (const key of DUO) {
  const back = paths(path.join(pkg, 'assets', 'duotone', ICONS[key] + '-duotone.svg')).find((p) => p.tag.includes('opacity'));
  D[key] = back.d;
}

const list = (o) => Object.entries(o).map(([k, d]) => `    ${k}: '${d}', // ${ICONS[k]}`).join('\n');
const block = `  // <phosphor> généré par scripts/phosphor-icons.js (Phosphor ${JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'), 'utf8')).version}, Regular, viewBox 256)
  const P = {
${list(P)}
  };
  // fond des versions Duotone
  const DUO = {
${list(D)}
  };
  // </phosphor>`;
const file = path.join(__dirname, '..', 'src', 'renderer', 'js', 'icons.js');
const src = fs.readFileSync(file, 'utf8');
const re = /  \/\/ <phosphor>[\s\S]*?\/\/ <\/phosphor>/;
if (!re.test(src)) { console.error('Marqueurs <phosphor> introuvables dans icons.js'); process.exit(1); }
fs.writeFileSync(file, src.replace(re, () => block));
console.log(`${Object.keys(P).length} icônes, ${Object.keys(D).length} en Duotone`);
