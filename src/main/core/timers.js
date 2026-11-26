'use strict';
// Minuteries de fond : toutes enregistrées ici pour être arrêtées d'un coup à la fermeture
const list = [];
function every(ms, fn) { const t = setInterval(fn, ms); list.push(t); return t; }
function stopAll() { list.splice(0).forEach(clearInterval); }
module.exports = { every, stopAll };
