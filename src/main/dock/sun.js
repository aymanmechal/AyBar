'use strict';
// Lever et coucher du soleil, calculés sur place (équations simplifiées de la NOAA, à une ou deux minutes près, sans réseau)
const RAD = Math.PI / 180;

// day : date locale (seuls l'année, le mois et le jour comptent) ; renvoie { rise, set } en ms, ou { polar: 'day' | 'night' }
function times(day, lat, lon) {
  const start = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  const g = (2 * Math.PI / 365) * ((start - Date.UTC(day.getFullYear(), 0, 1)) / 864e5 - lon / 360);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosH = Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl)) - Math.tan(lat * RAD) * Math.tan(decl);
  if (cosH > 1) return { polar: 'night' };
  if (cosH < -1) return { polar: 'day' };
  const ha = Math.acos(cosH) / RAD;
  const at = (min) => Math.round(start + min * 60e3);
  return { rise: at(720 - 4 * (lon + ha) - eq), set: at(720 - 4 * (lon - ha) - eq) };
}

module.exports = { times };
