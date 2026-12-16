/* Lecture des QR en arrière-plan (ne bloque jamais l'écran).
 * Moteur principal : ZXing (WebAssembly, vendor/zxing_reader.wasm, servi par le site lui-même) :
 * environ 4 fois plus rapide que jsQR et lit plusieurs QR dans la même image.
 * Secours : jsQR (+ bandes verticales pour plusieurs élèves à la fois). */
importScripts('vendor/jsQR.js');

var zx = null, zxReady = false;
try {
  importScripts('vendor/zxing-reader.js');
  zx = self.ZXingWASM;
  zx.prepareZXingModule({
    overrides: { locateFile: function (path) { return new URL('vendor/' + path, self.location.href).href; } },
    fireImmediately: true
  }).then(function () { zxReady = true; self.postMessage({ ready: 'zxing' }); })
    .catch(function () { zx = null; self.postMessage({ ready: 'jsqr' }); });
} catch (e) { zx = null; self.postMessage({ ready: 'jsqr' }); }

var ZX_OPT = { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 4 };
var STRIPS = [[[0, 0.5], [0.25, 0.5], [0.5, 0.5]], [[0, 0.36], [0.32, 0.36], [0.64, 0.36]]];
var round = 0, tmp = null, OPT = { inversionAttempts: 'dontInvert' };

function crop(px, w, h, x0, cw) {
  var n = cw * h * 4;
  if (!tmp || tmp.length !== n) tmp = new Uint8ClampedArray(n);
  for (var y = 0; y < h; y++) tmp.set(px.subarray((y * w + x0) * 4, (y * w + x0 + cw) * 4), y * cw * 4);
  return tmp;
}
function jsqrDecode(px, w, h, strips) {
  var found = {}, codes = [];
  function add(r) { if (r && r.data && !found[r.data]) { found[r.data] = 1; codes.push(r.data); } }
  add(self.jsQR(px, w, h, OPT));
  if (strips) {
    round = (round + 1) % STRIPS.length;
    STRIPS[round].forEach(function (s) {
      var x0 = Math.round(s[0] * w), cw = Math.min(w - x0, Math.round(s[1] * w));
      add(self.jsQR(crop(px, w, h, x0, cw), cw, h, OPT));
    });
  }
  return codes;
}

self.onmessage = function (e) {
  var d = e.data, px = new Uint8ClampedArray(d.buf);
  if (zx && zxReady) {
    var img = typeof ImageData !== 'undefined' ? new ImageData(px, d.w, d.h) : { data: px, width: d.w, height: d.h, colorSpace: 'srgb' };
    zx.readBarcodes(img, ZX_OPT).then(function (res) {
      var codes = [];
      for (var i = 0; i < res.length; i++) if (res[i].isValid && res[i].text) codes.push(res[i].text);
      self.postMessage({ id: d.id, codes: codes, engine: 'zxing' });
    }).catch(function () {
      self.postMessage({ id: d.id, codes: jsqrDecode(px, d.w, d.h, d.strips), engine: 'jsqr' });
    });
  } else {
    self.postMessage({ id: d.id, codes: jsqrDecode(px, d.w, d.h, d.strips), engine: 'jsqr' });
  }
};
