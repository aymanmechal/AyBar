'use strict';
// Petits utilitaires sans état
const path = require('path');

const norm = (p) => path.resolve(p).toLowerCase();          // chemin comparable
const norm2 = (p) => String(p || '').toLowerCase();        // texte comparable
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const expandEnv = (s) => (s || '').replace(/%([^%]+)%/g, (_, k) => process.env[k] || process.env[k.toUpperCase()] || '');
const timeout = (ms) => new Promise((r) => setTimeout(r, ms));
// Arguments d'une ligne de commande : un argument peut contenir un morceau entre guillemets (--profile-directory="Profile 1")
const splitArgs = (s) => (String(s || '').match(/(?:[^\s"]+|"[^"]*")+/g) || []).map((a) => a.replace(/"/g, ''));

// Commande PowerShell ponctuelle : lancée hors du fil principal (voir proc.js)
const { psOut } = require('./proc');

module.exports = { norm, norm2, uid, expandEnv, timeout, splitArgs, psOut };
