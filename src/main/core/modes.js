'use strict';
// Modes : chaque mode garde sa propre barre (widgets, widgets en icône seule, économie, dock révélé ou non en jeu plein écran, Boost).
// Changer de mode = enregistrer la barre actuelle dans le mode quitté, puis remettre celle du mode choisi.
// Il suffit de changer `config.profile` (Réglages, menu du dock, icône AyBar) : le reste se fait ici.
const cfg = require('./config');
const { config } = cfg;
const { log } = require('./log');

const MODES = [['global', 'Global'], ['dev', 'Dev'], ['jeu', 'Jeu']];
// Les barres des écrans secondaires (widgetsSecondary, widgetsScreens, et leurs icônes seules iconWidgetsSecondary,
// iconWidgetsScreens) sont communes à tous les modes.
const KEYS = ['widgets', 'iconWidgets', 'eco', 'revealInFullscreen', 'boost'];
// Première visite d'un mode : une barre prête à l'emploi (modifiable ensuite comme d'habitude)
const PRESETS = {
  dev: { widgets: ['start', 'search', 'taskview', 'apps', 'claude', 'chatgpt', 'cursor', 'cpu', 'ram', 'timer', 'todos', 'notes', 'status', 'battery', 'clock', 'settings'], iconWidgets: [], eco: 'off', revealInFullscreen: true, boost: false },
  jeu: { widgets: ['start', 'apps', 'media', 'discord', 'cpu', 'ram', 'status', 'battery', 'clock', 'settings'], iconWidgets: [], eco: 'on', revealInFullscreen: false, boost: true },
};
const pick = (c) => Object.fromEntries(KEYS.map((k) => [k, Array.isArray(c[k]) ? [...c[k]] : c[k]]));
const nameOf = (id) => (MODES.find(([m]) => m === id) || [, id])[1];

cfg.events.on('change', (patch, prev) => {
  if (!('profile' in patch)) return;
  const from = prev.profile || 'global', to = patch.profile;
  if (from === to || !MODES.some(([m]) => m === to)) return;
  const profiles = { ...(config.profiles || {}), [from]: pick(prev) };
  // barre enregistrée avant l'arrivée du Boost : celui du mode par défaut
  const next = { boost: !!(PRESETS[to] || {}).boost, ...(profiles[to] || PRESETS[to] || pick(prev)) };
  log('mode', from, '->', to);
  cfg.update({ profiles, ...next });
});

const setMode = (id) => cfg.update({ profile: id });
// Entrées de menu (menu du dock, icône AyBar)
const menuItems = () => MODES.map(([id, label]) => ({ label, type: 'radio', checked: (config.profile || 'global') === id, click: () => setMode(id) }));

module.exports = { MODES, setMode, menuItems, nameOf };
