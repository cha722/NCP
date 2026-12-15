/* Décodage QR en arrière-plan (jsQR) : ne bloque jamais l'écran.
 * jsQR ne lit qu'un QR à la fois et échoue quand plusieurs sont visibles :
 * on analyse donc aussi des bandes verticales qui se chevauchent
 * (élèves qui arrivent ensemble devant la caméra). */
importScripts('vendor/jsQR.js');

var STRIPS = [
  [[0, 0.5], [0.25, 0.5], [0.5, 0.5]],          // 2 élèves côte à côte
  [[0, 0.36], [0.32, 0.36], [0.64, 0.36]]       // 3 élèves côte à côte
];
var round = 0, tmp = null;
var OPT = { inversionAttempts: 'dontInvert' };

function crop(px, w, h, x0, cw) {
  var n = cw * h * 4;
  if (!tmp || tmp.length !== n) tmp = new Uint8ClampedArray(n);
  for (var y = 0; y < h; y++) tmp.set(px.subarray((y * w + x0) * 4, (y * w + x0 + cw) * 4), y * cw * 4);
  return tmp;
}

self.onmessage = function (e) {
  var d = e.data, w = d.w, h = d.h, px = new Uint8ClampedArray(d.buf), found = {}, codes = [];
  function add(r) { if (r && r.data && !found[r.data]) { found[r.data] = 1; codes.push(r.data); } }
  add(self.jsQR(px, w, h, OPT));
  if (d.strips) {
    round = (round + 1) % STRIPS.length;
    var set = STRIPS[round];
    for (var i = 0; i < set.length; i++) {
      var x0 = Math.round(set[i][0] * w), cw = Math.min(w - x0, Math.round(set[i][1] * w));
      add(self.jsQR(crop(px, w, h, x0, cw), cw, h, OPT));
    }
  }
  self.postMessage({ id: d.id, codes: codes });
};
