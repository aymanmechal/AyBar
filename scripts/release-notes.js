// Texte de la release GitHub d'une version, tiré de src/renderer/js/changelog.js (même liste que Réglages → À propos).
// Usage : node scripts/release-notes.js 1.0.24 [fichier.md]   (Markdown sur la sortie ou dans le fichier, en UTF-8 ;
//         code 1 si la version n'a pas d'entrée datée)
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function changelog() {
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'changelog.js'), 'utf8'), box);
  return box.window.AyChangelog;
}

// Ce qui manque à l'entrée de cette version pour être publiée ('' si rien)
function missing(version) {
  const e = changelog().find((x) => x.version === version);
  if (!e) return `aucune entrée ${version} dans src/renderer/js/changelog.js`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return `l'entrée ${version} de src/renderer/js/changelog.js n'a pas de date (AAAA-MM-JJ)`;
  if (!e.items.length) return `l'entrée ${version} de src/renderer/js/changelog.js est vide`;
  return '';
}

function notes(version) {
  const e = changelog().find((x) => x.version === version);
  const [y, m, d] = e.date.split('-').map(Number);
  const day = new Date(y, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  return [`Publiée le ${day}.`, '', ...e.items.map((i) => `- ${i}`), '',
    `Installe AyBar-Setup-${version}.exe. Les versions déjà installées se mettent à jour toutes seules.`].join('\n');
}

if (require.main === module) {
  const version = process.argv[2];
  const why = version ? missing(version) : 'usage : node scripts/release-notes.js <version>';
  if (why) { console.error(why); process.exit(1); }
  if (process.argv[3]) fs.writeFileSync(process.argv[3], notes(version) + '\n');
  else process.stdout.write(notes(version) + '\n');
}
module.exports = { missing };
