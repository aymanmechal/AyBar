'use strict';
// Bus d'événements interne : une couche basse (dock) annonce un fait, les fonctionnalités qui en ont besoin réagissent.
// Le dock n'importe jamais une fonctionnalité.
//   'dock:loaded' (BrowserWindow)  un dock vient de (re)charger son interface : renvoyer les données
//   'wake'                         sortie de veille : relancer les sondages tout de suite
//   'dock:gone' (BrowserWindow)    le rendu d'un dock a planté (rechargé ensuite)
//   'explorer:restarted'           Explorer a redémarré : AppBars et barre Windows à redéclarer
//   'dock:dead'                    le rendu du dock principal plante sans cesse : rendre la barre Windows
//   'dock:mainfs' (bool)           écran principal en plein écran depuis 3 s, ou de nouveau libre (dock/away.js)
//   'dock:secfs' (clé, bool)       un écran secondaire passe en plein écran ou en sort, sans délai (dock/away.js)
//   'app:restart'                  « Redémarrer AyBar » : arrêt normal puis relance (main.js)
const EventEmitter = require('events');
const bus = new EventEmitter();
bus.setMaxListeners(50);
module.exports = bus;
