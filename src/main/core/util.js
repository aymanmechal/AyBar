'use strict';
// Petits utilitaires sans état
const path = require('path');

const norm = (p) => path.resolve(p).toLowerCase();          // chemin comparable
const norm2 = (p) => String(p || '').toLowerCase();        // texte comparable
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const expandEnv = (s) => (s || '').replace(/%([^%]+)%/g, (_, k) => process.env[k] || process.env[k.toUpperCase()] || '');
const timeout = (ms) => new Promise((r) => setTimeout(r, ms));

// Commande PowerShell ponctuelle : lancée hors du fil principal (voir proc.js)
const { psOut } = require('./proc');

module.exports = { norm, norm2, uid, expandEnv, timeout, psOut };
