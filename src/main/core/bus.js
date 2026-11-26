'use strict';
// Bus d'événements interne : une couche basse (dock) annonce un fait, les fonctionnalités qui en ont besoin réagissent.
// Le dock n'importe jamais une fonctionnalité.
//   'dock:loaded' (BrowserWindow)  un dock vient de (re)charger son interface : renvoyer les données
//   'wake'                         sortie de veille : relancer les sondages tout de suite
const EventEmitter = require('events');
const bus = new EventEmitter();
bus.setMaxListeners(50);
module.exports = bus;
