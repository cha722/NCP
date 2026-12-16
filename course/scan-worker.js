/* Lecture des QR en arrière-plan (ne bloque jamais l'écran).
 * Moteur principal : ZXing (WebAssembly, vendor/zxing_reader.wasm, servi par le site lui-même) :
 * environ 4 fois plus rapide que jsQR et lit plusieurs QR dans la même image.
 * Anti-flou de mouvement : si rien n'est lu, l'image (demi-résolution) est « défloutée »
 * horizontalement (déconvolution de Wiener, flou de déplacement d'un coureur) avec une
 * échelle de longueurs de flou, puis relue. Mesuré : cartes lisibles jusqu'à ~4 cases de flou
 * au lieu de ~1,5 sans correction.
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

/* ---------- Déconvolution de Wiener horizontale (2 lignes par FFT, noyau symétrique) ---------- */
// longueurs de flou testées, en pixels de l'image demi-résolution (≈ 10 à 44 px en pleine résolution)
var LADDER = [5, 6.5, 8, 10, 12, 14, 16, 18, 20, 22], WK = 0.008;
var F = { N: 0 }, filters = {}, gray = null, dout = null;
function fftSetup(N) {
  if (F.N === N) return;
  var LOG = Math.round(Math.log2(N)), i, b, r;
  F = { N: N, rev: new Uint32Array(N), cs: new Float32Array(N / 2), sn: new Float32Array(N / 2), re: new Float32Array(N), im: new Float32Array(N) };
  for (i = 0; i < N; i++) { r = 0; for (b = 0; b < LOG; b++) r |= ((i >> b) & 1) << (LOG - 1 - b); F.rev[i] = r; }
  for (i = 0; i < N / 2; i++) { F.cs[i] = Math.cos(2 * Math.PI * i / N); F.sn[i] = -Math.sin(2 * Math.PI * i / N); }
  filters = {};
}
function fft(re, im, inv) {
  var N = F.N, rev = F.rev, cs = F.cs, sn = F.sn, i, j, t, len, h, st, k, a, b, wr, wi, xr, xi;
  for (i = 0; i < N; i++) { j = rev[i]; if (i < j) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (len = 2; len <= N; len <<= 1) {
    h = len >> 1; st = N / len;
    for (i = 0; i < N; i += len) for (k = 0; k < h; k++) {
      wr = cs[k * st]; wi = inv ? -sn[k * st] : sn[k * st]; a = i + k; b = a + h;
      xr = re[b] * wr - im[b] * wi; xi = re[b] * wi + im[b] * wr;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
    }
  }
}
function wiener(L) {
  if (filters[L]) return filters[L];
  var N = F.N, hr = new Float32Array(N), hi = new Float32Array(N), g = new Float32Array(N), a = L / 2, k, i, w, m;
  for (k = -Math.ceil(a); k <= Math.ceil(a); k++) { w = Math.max(0, Math.min(k + 0.5, a) - Math.max(k - 0.5, -a)); hr[(k + N) % N] = w / L; }
  fft(hr, hi, false);
  for (i = 0; i < N; i++) { m = hr[i] * hr[i] + hi[i] * hi[i]; g[i] = hr[i] / (m + WK) / N; }
  return (filters[L] = g);
}
// image RGBA -> gris demi-résolution
function toGray(px, w, h, ds) {
  var W = Math.floor(w / ds), H = Math.floor(h / ds) & ~1, x, y, i, o;
  if (!gray || gray.length !== W * H) gray = new Float32Array(W * H);
  if (ds === 2) {
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      i = (2 * y * w + 2 * x) * 4; o = i + w * 4;
      gray[y * W + x] = (px[i + 1] + px[i + 5] + px[o + 1] + px[o + 5]) * 0.25;
    }
  } else {
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) gray[y * W + x] = px[(y * w + x) * 4 + 1];
  }
  return { W: W, H: H };
}
function deblur(W, H, L) {
  var N = F.N, g = wiener(L), re = F.re, im = F.im, half = W + ((N - W) >> 1), x, y, xx, i, o, v, r0, r1;
  if (!dout || dout.length !== W * H * 4) { dout = new Uint8ClampedArray(W * H * 4); dout.fill(255); }
  for (y = 0; y < H; y += 2) {
    r0 = y * W; r1 = r0 + W;
    for (x = 0; x < N; x++) { xx = x < W ? x : (x < half ? W - 1 : 0); re[x] = gray[r0 + xx]; im[x] = gray[r1 + xx]; }
    fft(re, im, false);
    for (i = 0; i < N; i++) { re[i] *= g[i]; im[i] *= g[i]; }
    fft(re, im, true);
    for (x = 0; x < W; x++) {
      o = (r0 + x) * 4; v = re[x]; dout[o] = dout[o + 1] = dout[o + 2] = v;
      o += W * 4; v = im[x]; dout[o] = dout[o + 1] = dout[o + 2] = v;
    }
  }
  return dout;
}
function deblurPass(px, w, h, k, n) {
  var ds = w >= 800 ? 2 : 1, dim = toGray(px, w, h, ds), N = 1;
  while (N < dim.W + 64) N <<= 1;
  fftSetup(N);
  var idx = [], j;
  for (j = 0; j < n; j++) idx.push((k * n + j) % LADDER.length);
  function next(j) {
    if (j >= idx.length) return Promise.resolve([]);
    var L = LADDER[idx[j]] * 2 / ds, out = deblur(dim.W, dim.H, L);
    var img = typeof ImageData !== 'undefined' ? new ImageData(out, dim.W, dim.H) : { data: out, width: dim.W, height: dim.H, colorSpace: 'srgb' };
    return zx.readBarcodes(img, ZX_OPT).then(function (res) {
      var codes = [];
      for (var i = 0; i < res.length; i++) if (res[i].isValid && res[i].text) codes.push(res[i].text);
      return codes.length ? codes : next(j + 1);
    });
  }
  return next(0);
}

self.onmessage = function (e) {
  var d = e.data, px = new Uint8ClampedArray(d.buf);
  if (zx && zxReady) {
    var img = typeof ImageData !== 'undefined' ? new ImageData(px, d.w, d.h) : { data: px, width: d.w, height: d.h, colorSpace: 'srgb' };
    zx.readBarcodes(img, ZX_OPT).then(function (res) {
      var codes = [];
      for (var i = 0; i < res.length; i++) if (res[i].isValid && res[i].text) codes.push(res[i].text);
      if (codes.length || !d.deblur) return { codes: codes, fx: 0 };
      return deblurPass(px, d.w, d.h, d.k || 0, d.deblur).then(function (c) { return { codes: c, fx: c.length ? 1 : 0 }; });
    }).then(function (r) {
      self.postMessage({ id: d.id, codes: r.codes, engine: 'zxing', fx: r.fx });
    }).catch(function () {
      self.postMessage({ id: d.id, codes: jsqrDecode(px, d.w, d.h, d.strips), engine: 'jsqr' });
    });
  } else {
    self.postMessage({ id: d.id, codes: jsqrDecode(px, d.w, d.h, d.strips), engine: 'jsqr' });
  }
};
