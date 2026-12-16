/* Course CPF – suivi des tours par QR code (format 4ème C : 3 courses × 4 tours, temps et place).
 * 100 % navigateur, hors connexion, données en localStorage. */
(function () {
  'use strict';

  // ================================================================== état
  var KEY = 'cpfCourse.v2';
  var QR_PREFIX = 'CPF:';
  var DEFAULTS = { classe: '', tours: 4, nbCourses: 3, cooldown: 8, sound: true, dates: [] };
  var STATUTS = [
    ['', 'Présent'], ['ABS', 'ABS'], ['EXC', 'Excusé'], ['EXCS', 'Excusé ★'], ['DISP', 'Dispensé'], ['DISQ', 'Disqualifié']
  ];
  var state = load();

  function seedState() {
    var S = window.SEED_4EC, s = { settings: Object.assign({}, DEFAULTS), students: [], sessions: [], history: {}, nextId: 1, ui: {} };
    if (!S) return s;
    s.settings.classe = S.classe;
    s.settings.dates = S.dates.slice();
    S.eleves.forEach(function (e, i) {
      var id = 'E' + pad3(s.nextId++);
      s.students.push({ id: id, nom: e[0], prenom: e[1], groupe: e[2], sexe: e[3], ordre: i });
      var h = S.historique[e[0] + ' ' + e[1]];
      if (h) {
        s.history[id] = {};
        h.forEach(function (v, k) { if (v) s.history[id][S.dates[k]] = v; });
      }
    });
    return s;
  }
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = null; }
    if (!s || typeof s !== 'object' || !Array.isArray(s.students)) s = seedState();
    s.settings = Object.assign({}, DEFAULTS, s.settings || {});
    s.sessions = s.sessions || []; s.history = s.history || {}; s.ui = s.ui || {}; s.nextId = s.nextId || 1;
    return s;
  }
  var saveTimer = null;
  function save(now) {
    clearTimeout(saveTimer);
    var w = function () { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Mémoire pleine : exportez une sauvegarde'); } };
    if (now) w(); else saveTimer = setTimeout(w, 40);
  }
  window.addEventListener('pagehide', function () { save(true); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') save(true); });

  // ================================================================== utilitaires
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function pad3(n) { return ('000' + n).slice(-3); }
  function fmt(ms) { // m:ss
    if (ms == null || isNaN(ms)) return '';
    var s = Math.round(ms / 1000);
    return Math.floor(s / 60) + ':' + pad(s % 60);
  }
  function fmtLive(ms) { var s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + pad(s % 60); }
  function parseTime(str) { // "1:58" / "1.58" / "118" -> ms
    str = String(str || '').trim().replace(',', '.');
    if (!str) return null;
    var m = str.match(/^(\d{1,2})[:.'h](\d{1,2})$/);
    if (m) return (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) * 1000;
    if (/^\d+$/.test(str)) return parseInt(str, 10) * 1000;
    return null;
  }
  var JOURS = ['DIMANCHE', 'LUNDI', 'MARDI', 'MERCREDI', 'JEUDI', 'VENDREDI', 'SAMEDI'];
  function dObj(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function dFR(iso) { var p = iso.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function dJour(iso) { return JOURS[dObj(iso).getDay()]; }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseFRDate(s) {
    var m = String(s).trim().match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
    if (!m) return null;
    var y = m[3].length === 2 ? '20' + m[3] : m[3];
    return y + '-' + pad(+m[2]) + '-' + pad(+m[1]);
  }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }
  var coll = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });
  var byId = {};
  function reindex() { byId = {}; state.students.forEach(function (s) { byId[s.id] = s; }); }
  function fullName(s) { return s.prenom ? s.prenom + ' ' + s.nom : s.nom; }
  function groups() {
    var g = {}; state.students.forEach(function (s) { g[s.groupe || '?'] = 1; });
    return Object.keys(g).sort(coll.compare);
  }
  function studentsOfGroup(g) {
    return state.students.filter(function (s) { return (s.groupe || '?') === g; }).sort(function (a, b) { return (a.ordre || 0) - (b.ordre || 0); });
  }
  function sortFiche(list) {
    return list.slice().sort(function (a, b) { return coll.compare(a.groupe || '?', b.groupe || '?') || (a.ordre || 0) - (b.ordre || 0); });
  }
  function sortAlpha(list) {
    return list.slice().sort(function (a, b) { return coll.compare(a.nom, b.nom) || coll.compare(a.prenom || '', b.prenom || ''); });
  }
  function accord(word, s) {
    if (!s) return word;
    if (s.sexe === 'F') return word + 'e';
    if (s.sexe === 'M') return word;
    return word + '(e)';
  }
  function statutText(st, s) {
    if (!st || !st.code) return '';
    var t = { ABS: 'ABS', EXC: accord('Excusé', s), EXCS: accord('Excusé', s) + ' ★', DISP: accord('Dispensé', s), DISQ: 'Disqualifié' }[st.code] || st.code;
    return t + (st.note ? ' (' + st.note + ')' : '');
  }

  // ================================================================== séances / courses
  function activeSession() {
    var id = state.ui.session;
    for (var i = 0; i < state.sessions.length; i++) if (state.sessions[i].id === id) return state.sessions[i];
    return null;
  }
  function sessionByDate(iso) {
    var r = null; state.sessions.forEach(function (s) { if (s.date === iso) r = s; }); return r;
  }
  function newSession(iso) {
    iso = iso || todayISO();
    var ex = sessionByDate(iso);
    if (ex) { state.ui.session = ex.id; state.ui.course = 1; save(); return ex; }
    var s = { id: uid(), date: iso, courses: [], statuts: {} };
    state.sessions.push(s);
    state.sessions.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    if (state.settings.dates.indexOf(iso) < 0) { state.settings.dates.push(iso); state.settings.dates.sort(); }
    state.ui.session = s.id; state.ui.course = 1; state.ui.sel = [];
    save(true);
    return s;
  }
  function ensureSession() { return activeSession() || newSession(); }
  function getCourse(sess, n, create) {
    if (!sess) return null;
    var c = sess.courses[n - 1];
    if (!c && create) {
      for (var i = sess.courses.length; i < n; i++) sess.courses[i] = { n: i + 1, waves: [], laps: [], manual: {} };
      c = sess.courses[n - 1];
    }
    return c || null;
  }
  function curN() { return state.ui.course || 1; }
  function waveById(c, id) { for (var i = 0; i < c.waves.length; i++) if (c.waves[i].id === id) return c.waves[i]; return null; }
  function waveOfGroup(c, g) {
    if (!c) return null;
    for (var i = c.waves.length - 1; i >= 0; i--) if (c.waves[i].groups.indexOf(g) >= 0) return c.waves[i];
    return null;
  }
  function runningWaves() {
    var out = [];
    state.sessions.forEach(function (sess) {
      sess.courses.forEach(function (c) { if (c) c.waves.forEach(function (w) { if (!w.end) out.push({ sess: sess, c: c, w: w }); }); });
    });
    return out;
  }
  function lapsOf(c, sid) {
    var w = waveOfGroup(c, (byId[sid] || {}).groupe || '?');
    var arr = [];
    c.laps.forEach(function (l) { if (l.sid === sid && (!w || l.w === w.id)) arr.push(l); });
    arr.sort(function (a, b) { return a.t - b.t; });
    return arr;
  }
  function statutOf(sess, sid) { return sess && sess.statuts[sid] && sess.statuts[sid].code ? sess.statuts[sid] : null; }

  // résultat d'un élève dans une course
  function result(sess, n, sid) {
    var c = getCourse(sess, n, false), T = state.settings.tours;
    var r = { ticks: 0, time: null, manual: false, running: false, laps: [] };
    if (!c) return r;
    var laps = lapsOf(c, sid);
    r.laps = laps;
    r.ticks = Math.min(laps.length, T);
    if (c.manual && c.manual[sid] != null) { r.time = c.manual[sid]; r.manual = true; return r; }
    var w = waveOfGroup(c, (byId[sid] || {}).groupe || '?');
    if (laps.length >= T) {
      var lw = waveById(c, laps[T - 1].w) || w;
      if (lw) r.time = laps[T - 1].t - lw.start;
    } else if (w && !w.end) r.running = true;
    return r;
  }
  function total(sess, sid) {
    var sum = 0, k = 0;
    for (var n = 1; n <= state.settings.nbCourses; n++) { var r = result(sess, n, sid); if (r.time != null) { sum += r.time; k++; } }
    return { sum: k ? sum : null, k: k };
  }
  // place dans le groupe : plus de courses terminées d'abord, puis temps total le plus petit
  function places(sess) {
    var out = {};
    groups().forEach(function (g) {
      var arr = studentsOfGroup(g).filter(function (s) { return !statutOf(sess, s.id); })
        .map(function (s) { var t = total(sess, s.id); return { id: s.id, k: t.k, sum: t.sum }; })
        .filter(function (x) { return x.k > 0; });
      arr.sort(function (a, b) { return (b.k - a.k) || (a.sum - b.sum); });
      arr.forEach(function (x, i) {
        var prev = arr[i - 1];
        out[x.id] = (prev && prev.k === x.k && Math.round(prev.sum / 1000) === Math.round(x.sum / 1000)) ? out[prev.id] : i + 1;
      });
    });
    return out;
  }
  function placeTxt(p) { return p ? (p === 1 ? '1er' : p + 'e') : ''; }
  // place d'arrivée dans la course (dans le groupe)
  function finishRank(sess, n, sid) {
    var s = byId[sid]; if (!s) return null;
    var me = result(sess, n, sid); if (me.time == null) return null;
    var rank = 1;
    studentsOfGroup(s.groupe || '?').forEach(function (o) {
      if (o.id === sid) return;
      var r = result(sess, n, o.id);
      if (r.time != null && r.time < me.time) rank++;
    });
    return rank;
  }

  // ================================================================== son / vibration / flash
  var audioCtx = null;
  function unlockAudio() {
    if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; } }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  }
  function beep(freq, dur, vol) {
    if (!state.settings.sound || !audioCtx) return;
    try {
      var o = audioCtx.createOscillator(), g = audioCtx.createGain(), t0 = audioCtx.currentTime;
      o.type = 'square'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.15, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g); g.connect(audioCtx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { /* */ }
  }
  function vibrate(p) { if (state.settings.sound && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* */ } } }
  // Ticket de passage : s'empile sur la vidéo (plusieurs élèves peuvent passer en même temps)
  var TK_MS = { ok: 1700, fin: 2600, err: 1900, dup: 900 };
  function ticket(kind, o) {
    var box = $('tickets'), el = document.createElement('div'), segs = '';
    el.className = 'tk ' + kind;
    if (o.T) {
      for (var i = 0; i < o.T; i++) segs += '<i class="' + (i < o.lap ? 'on' : '') + (i === o.lap - 1 && kind !== 'dup' ? ' new' : '') + '"></i>';
      segs = '<div class="tk-segs">' + segs + '</div>';
    }
    el.innerHTML = '<div class="tk-tag">' + (kind === 'fin' ? '<span>' + esc(o.tag || '') + '</span>' : esc(o.tag || '')) + '</div>' +
      '<div class="tk-body"><div class="tk-name">' + esc(o.name) + '</div>' + (o.sub ? '<div class="tk-sub">' + esc(o.sub) + '</div>' : '') + segs + '</div>' +
      '<div class="tk-main">' + esc(o.main || '') + '</div>';
    box.insertBefore(el, box.firstChild);
    var maxT = document.body.classList.contains('fixed-mode') ? 4 : 2;
    while (box.children.length > maxT) box.removeChild(box.lastChild);
    setTimeout(function () { el.classList.add('out'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320); }, TK_MS[kind] || 1500);
    if (kind !== 'dup') { var p = $('pulse'); p.className = 'pulse'; void p.offsetWidth; p.className = 'pulse ' + kind; }
  }
  function feed(kind, tag, name, extra) {
    var ol = $('feed'), li = document.createElement('li');
    li.className = kind;
    li.innerHTML = '<span class="ft">' + esc(tag) + '</span><span class="fn">' + esc(name) + '</span><span class="fx">' + esc(extra) + '</span>';
    ol.insertBefore(li, ol.firstChild);
    while (ol.children.length > 6) ol.removeChild(ol.lastChild);
  }

  function titleCase(x) { return String(x || '').toLowerCase().replace(/(^|[\s-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  function addFromCard(id, g, nom, prenom) {
    var n = parseInt(id.replace(/\D/g, ''), 10) || 0;
    state.students.push({ id: id, groupe: g || '?', nom: titleCase(nom), prenom: titleCase(prenom || ''), sexe: '', ordre: n });
    if (state.nextId <= n) state.nextId = n + 1;
    reindex(); save(true);
    toast('Élève ajouté depuis sa carte : ' + titleCase((prenom ? prenom + ' ' : '') + nom));
    setTimeout(renderAll, 0);
  }

  // ================================================================== enregistrement d'un tour
  var lastSeen = {};
  var hotRow = null;

  function recordLap(sid, src) {
    var s = byId[sid];
    if (!s) {
      if (!state.students.length) ticket('err', { name: 'Classe non chargée', sub: 'Importez le fichier de la classe, ou réimprimez les cartes', main: '!' });
      else ticket('err', { name: 'Carte d\'un autre élève', sub: 'Réimprimez les cartes depuis l\'onglet QR codes', main: '?' });
      beep(200, 0.25); return;
    }
    var sess = activeSession();
    var name = fullName(s), tag = 'G' + (s.groupe || '?');
    // course en cours pour son groupe (course sélectionnée d'abord, sinon n'importe quelle vague en cours)
    var c = getCourse(sess, curN(), false), w = waveOfGroup(c, s.groupe || '?');
    if (!w || w.end) {
      var rw = runningWaves().filter(function (x) { return x.sess === sess && x.w.groups.indexOf(s.groupe || '?') >= 0; })[0];
      if (rw) { c = rw.c; w = rw.w; }
    }
    if (!w || w.end) { // groupe absent d'un départ « toute la classe » (élève ajouté par sa carte) : il le rejoint
      var aw = runningWaves().filter(function (x) { return x.sess === sess && x.w.all && !waveOfGroup(x.c, s.groupe || '?'); })[0];
      if (aw) { aw.w.groups.push(s.groupe || '?'); c = aw.c; w = aw.w; }
    }
    if (statutOf(sess, sid)) {
      ticket('err', { tag: tag, name: name, sub: 'Ne court pas aujourd\'hui', main: statutText(statutOf(sess, sid), s) });
      beep(200, 0.25); vibrate([60, 50, 60]); return;
    }
    if ((!w || w.end) && !runningWaves().some(function (x) { return x.sess === sess; })) {
      ticket('dup', { tag: tag, name: name, main: 'Carte OK · Départ ?' });
      beep(900, 0.05, 0.08); return;
    }
    if (!w || w.end) {
      ticket('err', { tag: tag, name: name, sub: 'Groupe ' + s.groupe + ' : appuyez sur Départ', main: 'Pas parti' });
      beep(200, 0.25); vibrate([60, 50, 60]); return;
    }
    var T = state.settings.tours, now = Date.now();
    var laps = lapsOf(c, sid);
    if (laps.length >= T) {
      var r0 = result(sess, c.n, sid);
      ticket('dup', { tag: tag, name: name, main: 'Arrivé · ' + fmt(r0.time) });
      beep(400, 0.05, 0.08); return;
    }
    var last = laps[laps.length - 1];
    var cd = (src === 'manuel' ? 2 : state.settings.cooldown) * 1000;
    if (last && now - last.t < cd) {
      ticket('dup', { tag: tag, name: name, main: 'Déjà compté · ' + Math.ceil((cd - (now - last.t)) / 1000) + ' s' });
      beep(400, 0.05, 0.08); return;
    }
    c.laps.push({ id: uid(), sid: sid, t: now, w: w.id, src: src || 'qr' });
    var nLap = laps.length + 1;
    var lapTime = now - (last ? last.t : w.start);
    if (nLap >= T) {
      var r = result(sess, c.n, sid), rk = finishRank(sess, c.n, sid);
      ticket('fin', { tag: tag, name: name, sub: 'Arrivée · ' + placeTxt(rk) + ' du groupe', main: fmt(r.time), lap: T, T: T });
      beep(1568, 0.08); setTimeout(function () { beep(2093, 0.14); }, 90); vibrate([40, 40, 80]);
      feed('fin', tag, name, 'Arrivée ' + fmt(r.time) + ' · ' + placeTxt(rk));
      checkWaveDone(c, w);
    } else {
      ticket('ok', { tag: tag, name: name, sub: 'Tour en ' + fmt(lapTime), main: nLap + '/' + T, lap: nLap, T: T });
      beep(1320, 0.07); vibrate(40);
      feed('ok', tag, name, 'Tour ' + nLap + '/' + T + ' · ' + fmt(lapTime));
    }
    save();
    hotRow = sid;
    renderLive();
  }

  function checkWaveDone(c, w) {
    var sess = activeSession();
    var all = state.students.filter(function (s) { return w.groups.indexOf(s.groupe || '?') >= 0 && !statutOf(sess, s.id); });
    var done = all.every(function (s) { return lapsOf(c, s.id).length >= state.settings.tours; });
    if (done) {
      w.end = Date.now();
      setTimeout(function () { toast('Groupe ' + w.groups.join(', ') + ' : tout le monde est arrivé'); }, 300);
      renderCourseCard();
    }
  }

  function onCode(text) {
    var now = performance.now();
    text = String(text || '').trim();
    var seen = lastSeen[text];
    lastSeen[text] = now;
    if (seen && now - seen < 1500) return; // même carte encore devant la caméra
    var id, g = null, nom = null, prenom = '';
    if (/^E\d+(:|$)/.test(text)) { var a = text.split(':'); id = a[0]; if (a.length >= 3) { g = a[1]; nom = a.slice(2).join(' '); } }
    else if (text.indexOf(QR_PREFIX) === 0) { var b = text.slice(QR_PREFIX.length).split(':'); id = b[0]; if (b.length >= 3) { g = b[1]; nom = b[2]; prenom = b[3] || ''; } }
    else { ticket('err', { name: 'QR non reconnu', sub: 'Ce n\'est pas une carte élève', main: '?' }); beep(200, 0.15); return; }
    if (!byId[id] && nom) addFromCard(id, g, nom, prenom);
    recordLap(id, 'qr');
  }

  // ================================================================== scanner
  var Scanner = {
    stream: null, detector: null, running: false, busy: false, facing: 'environment', torchOn: false,
    pool: null, canvas: null, ctx: null, _alt: 0, _id: 0, _calm: 0, fps: 0, _fc: 0, _ft: 0,

    start: async function () {
      unlockAudio();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast('Caméra indisponible : ouvrez le site en https://'); return;
      }
      this.stop(true);
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: this.facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } }
        });
      } catch (e) { toast('Accès caméra refusé (' + (e && e.name || e) + ')'); return; }
      var v = $('video');
      v.srcObject = this.stream;
      try { await v.play(); } catch (e) { /* */ }
      var track = this.stream.getVideoTracks()[0];
      try {
        var caps = track.getCapabilities ? track.getCapabilities() : {};
        if (caps.focusMode && caps.focusMode.indexOf('continuous') >= 0) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
        $('btn-torch').classList.toggle('hidden', !caps.torch);
        this.caps = caps; this.track = track;
        this.blurOK = !!(caps.exposureMode && caps.exposureMode.indexOf('manual') >= 0 && caps.exposureTime);
        $('btn-blur').classList.toggle('hidden', !this.blurOK);
        if (this.blurOK) await this.setBlur(state.ui.antiflou !== false);
      } catch (e) { /* */ }
      // ZXing en arrière-plan d'abord (rapide, testé) ; lecteur natif du téléphone seulement sans Web Workers
      if (!this.detector && !window.Worker && 'BarcodeDetector' in window) {
        try {
          var f = await window.BarcodeDetector.getSupportedFormats();
          if (f.indexOf('qr_code') >= 0) this.detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        } catch (e) { this.detector = null; }
      }
      if (!this.detector && !this.pool) {
        var self = this, nW = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
        this.pool = [];
        try {
          for (var k = 0; k < nW; k++) (function () {
            var wk = { w: new Worker('scan-worker.js'), busy: false, t: 0 };
            wk.w.onmessage = function (e) {
              if (e.data.ready) { if (e.data.ready === 'zxing') self.engine = 'ZXing'; return; }
              wk.busy = false; self._fc++; if (e.data.fx) self._fx = (self._fx || 0) + 1; for (var i = 0; i < e.data.codes.length; i++) onCode(e.data.codes[i]); self.pump(); };
            wk.w.onerror = function () { wk.dead = true; wk.busy = false; };
            self.pool.push(wk);
          })();
        } catch (e) { this.pool = []; }
      }
      if (!this.canvas) { this.canvas = document.createElement('canvas'); this.ctx = this.canvas.getContext('2d', { willReadFrequently: true }); }
      $('scan-placeholder').classList.add('hidden');
      $('btn-cam-stop').classList.remove('hidden');
      $('btn-cam-switch').classList.remove('hidden');
      $('btn-fixed').classList.remove('hidden');
      this.running = true; this.busy = false;
      this.schedule();
      requestWakeLock();
    },
    stop: function (quiet) {
      this.running = false;
      this.queue.forEach(function (x) { if (x && x.close) x.close(); }); this.queue = [];
      if (this.stream) this.stream.getTracks().forEach(function (t) { t.stop(); });
      this.stream = null; this.torchOn = false;
      $('video').srcObject = null;
      if (!quiet) {
        $('scan-placeholder').classList.remove('hidden');
        $('btn-cam-stop').classList.add('hidden'); $('btn-cam-switch').classList.add('hidden'); $('btn-torch').classList.add('hidden');
        $('btn-blur').classList.add('hidden'); $('btn-fixed').classList.add('hidden'); setFixed(false);
        $('scan-engine').textContent = '';
      }
    },
    schedule: function () {
      var self = this, v = $('video');
      if (!self.running) return;
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(function () { self.tick(); });
      else requestAnimationFrame(function () { self.tick(); });
    },
    // Chaque image de la caméra est capturée (aucune n'est sautée) puis analysée en parallèle :
    // quand un élève passe en courant, il n'y a que 4-5 images utiles, il faut toutes les lire.
    queue: [], detBusy: false, _n: 0,
    tick: function () {
      var v = $('video'), self = this;
      if (!this.running) return;
      if (v.readyState >= 2 && v.videoWidth) {
        var now = performance.now();
        if (now - this._ft > 1000) {
          this.fps = this._fc; this._fc = 0; this._ft = now;
          // anti-flou adaptatif : autant de passes « défloutage » que le téléphone peut suivre sans perdre d'image
          if (this._drop > 0) { this.deb = Math.max(1, (this.deb || 2) - 1); this._calm = 0; }
          else if (this._idle > 10 && ++this._calm >= 2) { this.deb = Math.min(4, (this.deb || 2) + 1); this._calm = 0; }
          this._drop = 0; this._idle = 0;
          $('scan-engine').textContent = (this.detector ? 'Lecteur natif' : 'Lecteur ' + (this.engine || 'jsQR') + ' ×' + Math.max(1, this.livePool().length)) + ' · ' + this.fps + ' images/s analysées' + (this.engine === 'ZXing' ? ' · anti-flou ×' + (this.deb || 2) : '');
        }
        try {
          if (this.detector) {
            if (this.queue.length < 4 && window.createImageBitmap) {
              createImageBitmap(v).then(function (bm) { self.push(bm); }).catch(function () {});
            } else if (!window.createImageBitmap) this.push(v);
          } else {
            this.push(this.grab(v));
          }
        } catch (e) { /* image ratée */ }
      }
      this.schedule();
    },
    push: function (item) {
      this.queue.push(item);
      while (this.queue.length > 6) { var old = this.queue.shift(); this._drop = (this._drop || 0) + 1; if (old && old.close) old.close(); }
      if (this.queue.length === 1 && this.livePool().some(function (w) { return !w.busy; })) this._idle = (this._idle || 0) + 1;
      this.pump();
    },
    pump: function () {
      var self = this;
      if (this.detector) {
        if (this.detBusy || !this.queue.length) return;
        var bm = this.queue.shift(); this.detBusy = true;
        this.detector.detect(bm).then(function (codes) {
          self._fc++;
          for (var i = 0; i < codes.length; i++) onCode(codes[i].rawValue);
        }).catch(function () {}).then(function () { if (bm && bm.close) bm.close(); self.detBusy = false; self.pump(); });
        return;
      }
      var pool = this.livePool(), now = performance.now();
      if (!pool.length) { // pas de lecteur en arrière-plan : on lit la dernière image tout de suite
        var it = this.queue.pop(); this.queue.length = 0;
        if (it) { var r = window.jsQR(it.data, it.w, it.h, { inversionAttempts: 'dontInvert' }); this._fc++; if (r && r.data) onCode(r.data); }
        return;
      }
      for (var k = 0; k < pool.length && this.queue.length; k++) {
        var wk = pool[k];
        if (wk.busy && now - wk.t > 2500) { wk.dead = true; continue; }
        if (wk.busy) continue;
        var f = this.queue.shift();
        wk.busy = true; wk.t = now;
        wk.w.postMessage({ id: ++this._id, w: f.w, h: f.h, buf: f.data.buffer, strips: f.strips, deblur: this.engine === 'ZXing' ? (this.deb || 2) : 0, k: this._id }, [f.data.buffer]);
      }
    },
    livePool: function () { return (this.pool || []).filter(function (w) { return !w.dead; }); },
    // image entière en haute résolution (960 px : en dessous, un QR flou n'est plus lisible) ;
    // une image sur 4 : recherche de plusieurs QR (élèves qui arrivent ensemble)
    grab: function (v) {
      var maxS = this.engine === 'ZXing' ? 1280 : 960; // ZXing est assez rapide pour la pleine résolution
      var vw = v.videoWidth, vh = v.videoHeight, sc = Math.min(1, maxS / Math.max(vw, vh)), w = Math.round(vw * sc), h = Math.round(vh * sc);
      if (this.canvas.width !== w) this.canvas.width = w;
      if (this.canvas.height !== h) this.canvas.height = h;
      this.ctx.drawImage(v, 0, 0, w, h);
      var img = this.ctx.getImageData(0, 0, w, h);
      this._n = (this._n + 1) % 4;
      return { data: img.data, w: w, h: h, strips: this._n === 0 };
    },
    // Anti-flou : temps de pose court (≈1/500 s) pour lire les QR d'élèves qui courent
    setBlur: async function (on) {
      if (!this.blurOK || !this.track) return;
      var c = this.caps, adv;
      try {
        if (on) {
          var et = Math.max(c.exposureTime.min, Math.min(c.exposureTime.max, 20)); // unités de 100 µs → 2 ms
          adv = { exposureMode: 'manual', exposureTime: et };
          if (c.iso && c.iso.max) adv.iso = Math.max(c.iso.min || 0, Math.min(c.iso.max, 1600));
        } else adv = { exposureMode: 'continuous' };
        await this.track.applyConstraints({ advanced: [adv] });
        this.blurOn = on;
      } catch (e) { this.blurOn = false; }
      $('btn-blur').textContent = 'Anti-flou : ' + (this.blurOn ? 'activé' : 'désactivé');
      $('btn-blur').classList.toggle('primary', !!this.blurOn);
    },
    switchCam: function () { this.facing = this.facing === 'environment' ? 'user' : 'environment'; this.start(); },
    toggleTorch: async function () {
      if (!this.stream) return;
      try { this.torchOn = !this.torchOn; await this.stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: this.torchOn }] }); }
      catch (e) { toast('Lampe non disponible'); }
    }
  };

  var wakeLock = null;
  async function requestWakeLock() {
    try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', function () { wakeLock = null; }); } } catch (e) { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && Scanner.running) requestWakeLock(); });

  // ================================================================== départ / arrêt
  function groupState(c, g) {
    var w = waveOfGroup(c, g);
    if (!w) return 'todo';
    return w.end ? 'done' : 'run';
  }
  function startWave() {
    unlockAudio();
    var sel = (state.ui.sel || []).filter(function (g) { return groups().indexOf(g) >= 0; });
    var sess = ensureSession();
    var c = getCourse(sess, curN(), true);
    var all = false;
    if (!sel.length) {
      sel = groups().filter(function (g) { return groupState(c, g) === 'todo'; });
      all = sel.length === groups().length; // départ de toute la classe : un élève ajouté en scannant sa carte rejoint la course
    }
    if (!groups().length) { all = true; sel = []; if (c.waves.some(function (w) { return !w.end; })) { toast('Course déjà lancée'); return; } }
    else if (!sel.length) { toast('Choisissez le(s) groupe(s) qui partent'); return; }
    var redo = sel.filter(function (g) { return groupState(c, g) !== 'todo'; });
    if (redo.length && !confirm('Groupe ' + redo.join(', ') + ' : refaire la course ' + c.n + ' ? Les tours déjà scannés de ces élèves seront effacés.')) return;
    if (redo.length) {
      var ids = state.students.filter(function (s) { return redo.indexOf(s.groupe || '?') >= 0; }).map(function (s) { return s.id; });
      c.laps = c.laps.filter(function (l) { return ids.indexOf(l.sid) < 0; });
      ids.forEach(function (id) { delete c.manual[id]; });
      c.waves.forEach(function (w) { if (!w.end) { w.groups = w.groups.filter(function (g) { return redo.indexOf(g) < 0; }); } });
    }
    c.waves.push({ id: uid(), groups: sel, all: all, start: Date.now(), end: null });
    state.ui.sel = [];
    lastSeen = {};
    save(true);
    beep(880, 0.12); setTimeout(function () { beep(1760, 0.3); }, 150); vibrate(200);
    requestWakeLock();
    renderAll();
    toast('Départ course ' + c.n + (sel.length ? ' · groupe ' + sel.join(', ') : ''));
    setTimeout(function () { $('scanner').scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 150);
  }
  function stopWave(wid) {
    var sess = activeSession(); if (!sess) return;
    sess.courses.forEach(function (c) {
      var w = c && waveById(c, wid);
      if (w && !w.end && confirm('Arrêter la course ' + c.n + ' du groupe ' + w.groups.join(', ') + ' ? (les élèves pas arrivés n\'auront pas de temps)')) {
        w.end = Date.now(); save(true); renderAll();
      }
    });
  }

  // ================================================================== rendu : onglet course
  function renderSessionSelect() {
    var sel = $('session-select'), act = activeSession();
    var opts = state.sessions.slice().reverse().map(function (s) {
      return '<option value="' + s.id + '"' + (act && act.id === s.id ? ' selected' : '') + '>Séance du ' + dJour(s.date).toLowerCase() + ' ' + dFR(s.date) + '</option>';
    });
    if (!act) opts.unshift('<option value="" selected>Nouvelle séance (aujourd\'hui ' + dFR(todayISO()) + ')</option>');
    sel.innerHTML = opts.join('');
  }

  function renderCourseCard() {
    var sess = activeSession(), N = state.settings.nbCourses, cur = curN();
    var c = getCourse(sess, cur, false);
    var h = '';
    for (var n = 1; n <= N; n++) {
      var cc = getCourse(sess, n, false), st = 'à faire', cls = '';
      if (cc && cc.waves.length) {
        var gs = groups(), done = gs.every(function (g) { return groupState(cc, g) === 'done'; }),
          run = gs.some(function (g) { return groupState(cc, g) === 'run'; });
        st = run ? 'en cours' : (done ? 'terminée' : 'en partie');
        if (run) cls = ' running';
      }
      h += '<button data-course="' + n + '" class="' + (n === cur ? 'active' : '') + cls + '">Course ' + n + '<span class="st">' + st + '</span></button>';
    }
    $('course-pick').innerHTML = h;
    var sel = state.ui.sel || [];
    $('group-chips').innerHTML = groups().map(function (g) {
      var gs = groupState(c, g), w = waveOfGroup(c, g);
      var sm = gs === 'run' ? '<small data-since="' + w.start + '"></small>' : '<small>' + (gs === 'done' ? 'terminé' : 'prêt') + '</small>';
      return '<button data-g="' + esc(g) + '" class="lane ' + gs + (sel.indexOf(g) >= 0 ? ' sel' : '') + '"><b>G' + esc(g) + '</b>' + sm + '</button>';
    }).join('') + '<button data-g="*" class="lane all"><b>Tous</b></button>';
    var todo = groups().filter(function (g) { return groupState(c, g) === 'todo'; });
    var startG = sel.length ? sel : todo;
    var noClass = !groups().length, noClassRun = noClass && c && c.waves.some(function (w) { return !w.end; });
    if (noClass && !noClassRun) startG = ['*'];
    var btn = $('btn-start');
    var anyRun = groups().some(function (g) { return groupState(c, g) === 'run'; }) || noClassRun;
    btn.textContent = noClass ? (noClassRun ? 'Course ' + cur + ' en cours' : 'Départ · toute la classe') : startG.length ? 'Départ · ' + (startG.length === groups().length ? 'tous les groupes' : 'G' + startG.join(' G'))
      : (anyRun ? 'Course ' + cur + ' en cours' : 'Course ' + cur + ' terminée');
    btn.disabled = !startG.length;
    var sub = '';
    if (!startG.length && !anyRun && cur < N) sub = '<button class="btn next" data-course="' + (cur + 1) + '">Course ' + (cur + 1) + ' →</button>';
    else if (!startG.length && !anyRun && cur === N) sub = 'Séance terminée : imprimez la fiche dans l\'onglet <b>Résultats</b>.';
    else if (anyRun) sub = 'Pour faire recommencer un groupe : touchez-le, puis Départ.';
    $('chrono-sub').innerHTML = sub;
    $('hdr-title').textContent = 'Course · ' + (state.settings.classe || '');
    $('hdr-sub').textContent = sess ? 'Séance du ' + dFR(sess.date) + ' · ' + state.settings.tours + ' tours × ' + N + ' courses' : state.settings.tours + ' tours × ' + N + ' courses';
    updateChrono();
  }

  function updateChrono() {
    var sess = activeSession(), cur = curN();
    var rw = runningWaves().filter(function (x) { return x.sess === sess; });
    var el = $('chrono'), lb = $('chrono-label'), txt;
    if (!rw.length) {
      var c = getCourse(sess, cur, false);
      var done = c && c.waves.length && groups().every(function (g) { return groupState(c, g) === 'done'; });
      el.className = 'chrono'; txt = '0:00';
      lb.textContent = done ? 'Course ' + cur + ' terminée' : 'Course ' + cur + ' · prêt';
    } else {
      var w = rw.reduce(function (a, b) { return a.w.start > b.w.start ? a : b; });
      el.className = 'chrono running';
      txt = fmtLive(Date.now() - w.w.start);
      lb.textContent = 'Course ' + w.c.n + ' · G' + w.w.groups.join(' G') + ' en course';
    }
    if (el.textContent !== txt) el.textContent = txt;
    $('hud-chrono').textContent = rw.length ? txt : '';
    $('hud-course').textContent = 'Course ' + cur;
    var now = Date.now();
    document.querySelectorAll('[data-since]').forEach(function (e) { e.textContent = fmtLive(now - (+e.getAttribute('data-since'))); });
  }
  setInterval(updateChrono, 250);

  function setFixed(on) {
    document.body.classList.toggle('fixed-mode', on);
    try {
      if (on && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(function () {});
      if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
    } catch (e) { /* */ }
  }

  function dots(n, T) { var s = ''; for (var i = 0; i < T; i++) s += '<i class="' + (i < n ? 'on' : '') + '"></i>'; return '<span class="dots">' + s + '</span>'; }

  function renderLive() {
    var sess = activeSession(), n = curN(), c = getCourse(sess, n, false), T = state.settings.tours;
    $('live-title').textContent = 'Course ' + n + ' en direct';
    if (!c || !c.waves.length) {
      $('live').innerHTML = '<p class="muted">Choisissez le(s) groupe(s), appuyez sur <b>Départ</b>, puis scannez chaque élève à chaque passage. Au ' + T + 'e tour, son temps est enregistré.</p>';
      $('journal').innerHTML = ''; return;
    }
    var html = '';
    groups().forEach(function (g) {
      var w = waveOfGroup(c, g); if (!w) return;
      html += '<div class="lg"><div class="lg-head"><b>Groupe ' + esc(g) + '</b>' +
        (w.end ? '<span class="pill grey">terminé</span>' : '<span class="pill green">en course <span data-since="' + w.start + '"></span></span> <button class="btn small ghost" data-stop="' + w.id + '">■ Arrêter</button>') + '</div>';
      studentsOfGroup(g).forEach(function (s) {
        var st = statutOf(sess, s.id), r = result(sess, n, s.id);
        var right = st ? '<span class="muted small">' + esc(statutText(st, s)) + '</span>'
          : (r.time != null ? '<b class="t">' + fmt(r.time) + '</b> <span class="pl">' + placeTxt(finishRank(sess, n, s.id)) + '</span>'
            : (w.end ? '<span class="muted">–</span>' : '<span class="muted small">en course</span>'));
        html += '<div class="lr' + (s.id === hotRow ? ' hot' : '') + (st ? ' off' : '') + '"><button class="lr-name" data-man="' + s.id + '" title="Ajouter un tour à la main">' + esc(fullName(s)) + '</button>' +
          (st ? '' : dots(r.ticks, T)) + '<span class="lr-r">' + right + '</span></div>';
      });
      html += '</div>';
    });
    $('live').innerHTML = html + '<p class="muted small">Carte abîmée ? Touchez le nom de l\'élève pour compter un tour.</p>';
    hotRow = null;
    // journal
    var laps = c.laps.slice().sort(function (a, b) { return b.t - a.t; });
    $('journal').innerHTML = laps.length ? laps.slice(0, 200).map(function (l) {
      var s = byId[l.sid], w = waveById(c, l.w);
      return '<div class="journal-item"><span><b>' + (w ? fmt(l.t - w.start) : '') + '</b> · ' + esc(s ? fullName(s) : '?') + (l.src === 'manuel' ? ' <span class="muted small">(manuel)</span>' : '') +
        '</span><button class="btn small ghost" data-undo="' + l.id + '">Annuler</button></div>';
    }).join('') : '<p class="muted">Aucun passage.</p>';
  }

  // ================================================================== rendu : résultats
  function renderResults() {
    var sess = activeSession(), N = state.settings.nbCourses, T = state.settings.tours;
    if (!sess) { $('res-title').textContent = 'Résultats'; $('res-table').innerHTML = '<p class="muted">Aucune séance. Lancez une course dans l\'onglet Course.</p>'; return; }
    $('res-title').textContent = 'Résultats · ' + dJour(sess.date).toLowerCase() + ' ' + dFR(sess.date);
    var f = ($('res-filter').value || '').toLowerCase();
    var pl = places(sess);
    var h = '<div class="tbl-wrap"><table class="tbl res"><thead><tr><th>Élève</th><th>Statut</th>';
    for (var n = 1; n <= N; n++) h += '<th>Course ' + n + '</th>';
    h += '<th class="num">Total</th><th class="num">Place</th></tr></thead><tbody>';
    var lastG = null;
    sortFiche(state.students).forEach(function (s) {
      if (f && (fullName(s) + ' ' + s.nom).toLowerCase().indexOf(f) < 0) return;
      if (s.groupe !== lastG) { lastG = s.groupe; h += '<tr class="grow"><td colspan="' + (N + 4) + '">Groupe ' + esc(s.groupe) + '</td></tr>'; }
      var st = sess.statuts[s.id] || {};
      h += '<tr><td>' + esc(fullName(s)) + '</td><td><select data-statut="' + s.id + '">' + STATUTS.map(function (o) {
        return '<option value="' + o[0] + '"' + ((st.code || '') === o[0] ? ' selected' : '') + '>' + esc(o[0] ? accord(o[1].replace(' ★', ''), s) + (o[0] === 'EXCS' ? ' ★' : '') : o[1]) + '</option>';
      }).join('') + '</select>' + (st.code ? '<input class="note" data-note="' + s.id + '" placeholder="note" value="' + esc(st.note || '') + '">' : '') + '</td>';
      for (var n2 = 1; n2 <= N; n2++) {
        var r = result(sess, n2, s.id);
        h += '<td class="rc">' + dots(r.ticks, T) + '<input class="mini' + (r.manual ? ' man' : '') + '" data-time="' + s.id + '" data-n="' + n2 + '" inputmode="numeric" placeholder="m:ss" value="' + fmt(r.time) + '"' + (st.code ? ' disabled' : '') + '></td>';
      }
      var t = total(sess, s.id);
      h += '<td class="num"><b>' + (st.code ? '' : fmt(t.sum)) + '</b></td><td class="num">' + placeTxt(pl[s.id]) + '</td></tr>';
    });
    $('res-table').innerHTML = h + '</tbody></table></div>';
  }

  // ================================================================== rendu : élèves
  function renderEleves() {
    $('nb-eleves').textContent = state.students.length;
    var f = ($('eleves-filter').value || '').toLowerCase();
    var h = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nom</th><th>Prénom</th><th>Groupe</th><th>F/M</th><th></th></tr></thead><tbody>';
    sortFiche(state.students).forEach(function (s) {
      if (f && (s.nom + ' ' + s.prenom + ' ' + s.groupe).toLowerCase().indexOf(f) < 0) return;
      h += '<tr><td><input class="cell" data-edit="nom" data-id="' + s.id + '" value="' + esc(s.nom) + '"></td>' +
        '<td><input class="cell" data-edit="prenom" data-id="' + s.id + '" value="' + esc(s.prenom || '') + '"></td>' +
        '<td><input class="cell xs" data-edit="groupe" data-id="' + s.id + '" value="' + esc(s.groupe || '') + '"></td>' +
        '<td><select data-edit="sexe" data-id="' + s.id + '"><option value=""></option><option' + (s.sexe === 'F' ? ' selected' : '') + '>F</option><option' + (s.sexe === 'M' ? ' selected' : '') + '>M</option></select></td>' +
        '<td><button class="btn small ghost" data-del="' + s.id + '">Supprimer</button></td></tr>';
    });
    $('eleves-table').innerHTML = h + '</tbody></table></div>';
  }
  function importText(txt) {
    var added = 0;
    String(txt || '').split(/\r?\n/).forEach(function (line) {
      line = line.trim(); if (!line) return;
      var p = line.split(line.indexOf(';') >= 0 ? ';' : (line.indexOf('\t') >= 0 ? '\t' : ',')).map(function (x) { return x.trim(); });
      if (!p[0] || /^nom$/i.test(p[0])) return;
      var maxO = state.students.reduce(function (m, s) { return Math.max(m, s.ordre || 0); }, 0);
      state.students.push({ id: 'E' + pad3(state.nextId++), nom: p[0], prenom: p[1] || '', groupe: p[2] || '?', sexe: (p[3] || '').toUpperCase().slice(0, 1), ordre: maxO + 1 });
      added++;
    });
    reindex(); save(true); renderAll();
    toast(added + ' élève(s) ajouté(s)');
  }

  // ================================================================== QR codes
  var qrCache = {};
  // Contenu du QR : E001:1:DUPONT ALEX (id, groupe, nom) — 20 caractères max en majuscules sans accents :
  // QR version 1 (21×21, les plus gros carrés possibles) = le seul lisible quand l'élève passe en courant.
  // La carte marche même sans la liste importée (l'élève est ajouté au premier scan).
  function qrNorm(x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').replace(/\s+/g, ' ').trim(); }
  function qrPayload(s) {
    var t = s.id + ':' + qrNorm(s.groupe) + ':' + qrNorm(s.nom + ' ' + (s.prenom || ''));
    return t.slice(0, 20).trim(); // capacité de la version 1 (niveau M)
  }
  function qrSvg(text) {
    if (qrCache[text]) return qrCache[text];
    var qr = window.qrcode(1, 'M');
    try { qr.addData(text, 'Alphanumeric'); qr.make(); } catch (e) { qr = window.qrcode(0, 'M'); qr.addData(text); qr.make(); }
    var n = qr.getModuleCount(), q = 4, size = n + q * 2, d = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) {
      var s0 = c; while (c + 1 < n && qr.isDark(r, c + 1)) c++;
      d += 'M' + (s0 + q) + ' ' + (r + q) + 'h' + (c - s0 + 1) + 'v1h-' + (c - s0 + 1) + 'z';
    }
    return (qrCache[text] = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges"><rect width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>');
  }
  function qrList() { var g = $('qr-group').value; return sortFiche(state.students).filter(function (s) { return !g || s.groupe === g; }); }
  function renderQR() {
    var sel = $('qr-group'), cur = sel.value;
    sel.innerHTML = '<option value="">Tous les élèves</option>' + groups().map(function (g) { return '<option value="' + esc(g) + '"' + (g === cur ? ' selected' : '') + '>Groupe ' + esc(g) + '</option>'; }).join('');
    $('qr-preview').innerHTML = qrList().map(function (s) {
      return '<div class="qr-card">' + qrSvg(qrPayload(s)) + '<div class="n">' + esc(fullName(s)) + '</div><div class="g">Groupe ' + esc(s.groupe) + '</div></div>';
    }).join('');
  }
  function printQR() {
    var per = +$('qr-layout').value, list = qrList(), h = '';
    for (var i = 0; i < list.length; i += per) {
      h += '<div class="page"><div class="qr-sheet l' + per + '">';
      list.slice(i, i + per).forEach(function (s) {
        h += '<div class="qr-cell"><img class="qc-logo" src="img/logo-cpf.png" alt="">' + qrSvg(qrPayload(s)) +
          '<div class="qc-name">' + esc(fullName(s)) + '</div><div class="qc-info">Groupe ' + esc(s.groupe) + ' · ' + esc(state.settings.classe) + '</div></div>';
      });
      h += '</div></div>';
    }
    doPrint(h, 'portrait', 'QR codes ' + state.settings.classe);
  }

  // ================================================================== fiches imprimables
  function pHead(sub, sub2) {
    return '<div class="p-head"><img src="img/logo-cpf.png" alt="CPF"><div class="p-title"><h1>COURSE · ' + esc(state.settings.classe) + '</h1><div>' + esc(sub) + '</div>' + (sub2 ? '<div class="p-sub2">' + esc(sub2) + '</div>' : '') + '</div></div>';
  }

  // Fiche par groupes (vierge si sess = null, sinon remplie)
  function ficheGroupes(sess) {
    var N = state.settings.nbCourses, T = state.settings.tours, gs = groups(), pages = Math.ceil(gs.length / 4) || 1;
    var pl = sess ? places(sess) : {};
    var sub = N + ' courses · ' + T + ' tours · temps et classement individuels';
    var sub2 = sess ? 'Séance du ' + dJour(sess.date).toLowerCase() + ' ' + dFR(sess.date) : '';
    var html = '';
    for (var p = 0; p < pages; p++) {
      html += '<div class="page fiche">' + pHead(sub, sub2) + '<div class="fg-grid">';
      gs.slice(p * 4, p * 4 + 4).forEach(function (g) {
        var list = studentsOfGroup(g);
        html += '<div class="fg"><div class="fg-bar"><b>GROUPE ' + esc(g) + '</b><span>' + list.length + ' élève' + (list.length > 1 ? 's' : '') + '</span></div>';
        html += '<table class="fgt"><colgroup><col class="c-name"><col class="c-place">';
        for (var n = 1; n <= N; n++) { for (var k = 0; k < T; k++) html += '<col class="c-box">'; html += '<col class="c-time">'; }
        html += '</colgroup><thead><tr><th rowspan="2" class="l">ÉLÈVE</th><th rowspan="2">PLACE</th>';
        for (n = 1; n <= N; n++) html += '<th colspan="' + (T + 1) + '" class="cn">COURSE ' + n + '</th>';
        html += '</tr><tr>';
        for (n = 1; n <= N; n++) { for (k = 1; k <= T; k++) html += '<th class="tn">' + k + '</th>'; html += '<th class="tt">TEMPS</th>'; }
        html += '</tr></thead><tbody>';
        list.forEach(function (s) {
          var st = sess && statutOf(sess, s.id);
          html += '<tr><td class="l nm">' + esc(fullName(s)) + '</td><td><div class="bx pl">' + (sess && !st ? placeTxt(pl[s.id]) : '') + '</div></td>';
          if (st) {
            html += '<td colspan="' + (N * (T + 1)) + '" class="stt">' + esc(statutText(st, s)) + '</td>';
          } else {
            for (var n2 = 1; n2 <= N; n2++) {
              var r = sess ? result(sess, n2, s.id) : { ticks: 0, time: null };
              for (var k2 = 0; k2 < T; k2++) html += '<td><div class="bx ck' + (k2 < r.ticks ? ' on' : '') + '">' + (k2 < r.ticks ? '✓' : '') + '</div></td>';
              html += '<td><div class="bx tm">' + fmt(r.time) + '</div></td>';
            }
          }
          html += '</tr>';
        });
        html += '</tbody></table></div>';
      });
      html += '</div><div class="p-foot"><span>Cocher les ' + T + ' tours, noter le temps (min:s) et la place (1er, 2e, 3e…).' + (sess ? ' Place = classement dans le groupe sur le temps total des ' + N + ' courses.' : '') + '</span><span>' + esc(state.settings.classe) + ' · Page ' + (p + 1) + '/' + pages + '</span></div></div>';
    }
    return html;
  }

  function suiviDates() {
    var d = {};
    state.settings.dates.forEach(function (x) { d[x] = 1; });
    state.sessions.forEach(function (s) { d[s.date] = 1; });
    Object.keys(state.history).forEach(function (id) { Object.keys(state.history[id]).forEach(function (x) { d[x] = 1; }); });
    return Object.keys(d).sort();
  }
  function suiviCell(s, iso) {
    var h = state.history[s.id];
    if (h && h[iso] != null && h[iso] !== '') return { v: h[iso], manual: true };
    var sess = sessionByDate(iso);
    if (!sess) return { v: '' };
    var st = statutOf(sess, s.id);
    if (st) return { v: statutText(st, s) };
    var t = total(sess, s.id);
    return { v: t.sum != null ? fmt(t.sum) : '' };
  }
  function isTime(v) { return /^\d{1,2}:\d{2}$/.test(String(v).trim()); }

  function ficheSuivi() {
    var dates = suiviDates(), per = 8, pages = Math.ceil(dates.length / per) || 1, list = sortAlpha(state.students), html = '';
    for (var p = 0; p < pages; p++) {
      var ds = dates.slice(p * per, p * per + per);
      html += '<div class="page suivi"><div class="p-head"><img src="img/logo-cpf.png" alt="CPF"><div class="p-title"><h1>COURSE · ' + esc(state.settings.classe) + '</h1><div>Suivi des temps totaux</div><div class="p-sub2">Somme des temps par séance · min:s</div></div></div>';
      html += '<table class="st"><thead><tr><th class="l">NOM ET PRÉNOM</th>' + ds.map(function (d) { return '<th><small>' + dJour(d) + '</small><br>' + dFR(d) + '</th>'; }).join('');
      for (var e = ds.length; e < per; e++) html += '<th></th>';
      html += '</tr></thead><tbody>';
      list.forEach(function (s) {
        html += '<tr><td class="l"><b>' + esc(s.nom) + '</b> ' + esc(s.prenom || '') + '</td>';
        ds.forEach(function (d) { var c = suiviCell(s, d); html += '<td class="' + (isTime(c.v) ? 'tv' : 'sv') + '">' + esc(c.v) + '</td>'; });
        for (var e2 = ds.length; e2 < per; e2++) html += '<td></td>';
        html += '</tr>';
      });
      html += '</tbody></table><div class="p-note">Total = somme des ' + state.settings.nbCourses + ' chronos renseignés de la séance. Case vide : chrono manquant.</div>' +
        '<div class="p-foot"><span>' + esc(state.settings.classe) + ' · ' + list.length + ' élèves</span><span>Page ' + (p + 1) + '/' + pages + '</span></div></div>';
    }
    return html;
  }

  function doPrint(html, orient, title) {
    $('page-style').textContent = '@page { size: A4 ' + orient + '; margin: ' + (orient === 'portrait' ? '10mm' : '9mm') + '; }';
    var area = $('print-area');
    area.className = orient;
    area.innerHTML = html;
    var old = document.title; document.title = title || old;
    var imgs = Array.prototype.slice.call(area.querySelectorAll('img'));
    Promise.all(imgs.map(function (im) { return im.complete ? 1 : new Promise(function (r) { im.onload = im.onerror = r; }); })).then(function () {
      setTimeout(function () { window.print(); document.title = old; }, 80);
    });
  }
  function printKind(kind, sess) {
    sess = sess || activeSession();
    if (kind === 'vierge') doPrint(ficheGroupes(null), 'landscape', 'Course ' + state.settings.classe + ' fiche vierge');
    else if (kind === 'remplie') {
      if (!sess) { toast('Aucune séance'); return; }
      doPrint(ficheGroupes(sess), 'landscape', 'Course ' + state.settings.classe + ' ' + dFR(sess.date).replace(/\//g, '-'));
    } else if (kind === 'suivi') doPrint(ficheSuivi(), 'portrait', 'Course ' + state.settings.classe + ' suivi totaux ' + dFR(todayISO()).replace(/\//g, '-'));
  }

  function exportCSV(sess) {
    var N = state.settings.nbCourses, pl = places(sess);
    var head = ['Groupe', 'Nom', 'Prénom', 'Statut'];
    for (var n = 1; n <= N; n++) head.push('Course ' + n + ' tours', 'Course ' + n + ' temps');
    head.push('Total', 'Place');
    var rows = [head];
    sortFiche(state.students).forEach(function (s) {
      var st = statutOf(sess, s.id), row = [s.groupe, s.nom, s.prenom, st ? statutText(st, s) : ''];
      for (var n2 = 1; n2 <= N; n2++) { var r = result(sess, n2, s.id); row.push(r.ticks, fmt(r.time)); }
      row.push(st ? '' : fmt(total(sess, s.id).sum), placeTxt(pl[s.id]));
      rows.push(row);
    });
    var csv = '﻿' + rows.map(function (r) { return r.map(function (v) { v = String(v == null ? '' : v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';'); }).join('\r\n');
    download('course-' + state.settings.classe.replace(/\s+/g, '') + '-' + sess.date + '.csv', csv, 'text/csv;charset=utf-8');
  }
  function download(name, content, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: type })); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ================================================================== rendu : fiches
  function renderFiches() {
    $('fiches-list').innerHTML = state.sessions.slice().reverse().map(function (s) {
      var nb = s.courses.filter(function (c) { return c && c.waves.length; }).length;
      return '<div class="card"><div class="row between wrap gap"><div><b>Séance du ' + dJour(s.date).toLowerCase() + ' ' + dFR(s.date) + '</b><div class="muted small">' + nb + ' course(s) sur ' + state.settings.nbCourses + '</div></div>' +
        '<div class="row gap wrap"><button class="btn primary small" data-fact="remplie" data-s="' + s.id + '">Fiche remplie</button>' +
        '<button class="btn small" data-fact="csv" data-s="' + s.id + '">Excel</button>' +
        '<button class="btn small" data-fact="open" data-s="' + s.id + '">Ouvrir</button>' +
        '<button class="btn small ghost" data-fact="del" data-s="' + s.id + '">Supprimer</button></div></div></div>';
    }).join('');
    var dates = suiviDates();
    var h = '<div class="tbl-wrap"><table class="tbl suivi-ed"><thead><tr><th>Nom et prénom</th>' + dates.map(function (d) { return '<th>' + dFR(d).slice(0, 5) + '</th>'; }).join('') + '</tr></thead><tbody>';
    sortAlpha(state.students).forEach(function (s) {
      h += '<tr><td><b>' + esc(s.nom) + '</b> ' + esc(s.prenom || '') + '</td>';
      dates.forEach(function (d) {
        var c = suiviCell(s, d);
        h += '<td><input class="sc' + (c.manual ? ' man' : '') + '" data-sid="' + s.id + '" data-d="' + d + '" value="' + esc(c.v) + '" title="' + esc(c.v) + '"></td>';
      });
      h += '</tr>';
    });
    $('suivi-table').innerHTML = h + '</tbody></table></div>';
  }

  // ================================================================== réglages
  function renderSettings() {
    var s = state.settings;
    $('set-classe').value = s.classe; $('set-tours').value = s.tours; $('set-nb').value = s.nbCourses;
    $('set-cooldown').value = s.cooldown; $('set-sound').checked = !!s.sound;
    $('set-dates').value = s.dates.map(dFR).join('\n');
  }

  function renderAll() {
    reindex();
    $('no-students').classList.toggle('hidden', state.students.length > 0);
    renderSessionSelect(); renderCourseCard(); renderLive(); renderResults(); renderEleves();
    if ($('tab-fiches').classList.contains('active')) renderFiches();
    if ($('tab-qr').classList.contains('active')) renderQR();
  }
  function switchTab(name) {
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('active', t.id === 'tab-' + name); });
    if (name === 'qr') renderQR();
    if (name === 'fiches') renderFiches();
    if (name === 'resultats') renderResults();
    window.scrollTo(0, 0);
  }

  // ================================================================== événements
  function bind() {
    $('tabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) switchTab(b.dataset.tab); });
    document.addEventListener('click', function (e) {
      var p = e.target.closest('[data-print]'); if (p) printKind(p.dataset.print);
    });

    $('session-select').addEventListener('change', function (e) {
      if (!e.target.value) { state.ui.session = null; } else { state.ui.session = e.target.value; state.ui.course = 1; }
      state.ui.sel = []; save(); renderAll();
    });
    $('btn-new-session').addEventListener('click', function () {
      var d = prompt('Date de la séance (jj/mm/aaaa) :', dFR(todayISO()));
      if (d == null) return;
      var iso = parseFRDate(d); if (!iso) { toast('Date invalide'); return; }
      newSession(iso); renderAll(); renderSettings(); toast('Séance du ' + dFR(iso));
    });
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-course]'); if (!b) return;
      state.ui.course = +b.dataset.course; state.ui.sel = []; save(); renderCourseCard(); renderLive();
    });
    $('group-chips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-g]'); if (!b) return;
      var g = b.dataset.g, sel = state.ui.sel || [];
      if (g === '*') sel = sel.length === groups().length ? [] : groups().slice();
      else sel = sel.indexOf(g) >= 0 ? sel.filter(function (x) { return x !== g; }) : sel.concat([g]);
      state.ui.sel = sel; renderCourseCard();
    });
    $('btn-start').addEventListener('click', startWave);

    $('btn-cam').addEventListener('click', function () { Scanner.start(); });
    $('btn-cam-stop').addEventListener('click', function () { Scanner.stop(); });
    $('btn-cam-switch').addEventListener('click', function () { Scanner.switchCam(); });
    $('btn-torch').addEventListener('click', function () { Scanner.toggleTorch(); });
    $('btn-blur').addEventListener('click', function () { var on = !Scanner.blurOn; state.ui.antiflou = on; save(); Scanner.setBlur(on); });
    $('btn-fixed').addEventListener('click', function () { setFixed(true); });
    $('btn-exit-fixed').addEventListener('click', function () { setFixed(false); });
    $('btn-journal').addEventListener('click', function () { $('journal').classList.toggle('hidden'); });

    $('live').addEventListener('click', function (e) {
      var st = e.target.closest('[data-stop]'); if (st) { stopWave(st.dataset.stop); return; }
      var m = e.target.closest('[data-man]');
      if (m) { unlockAudio(); var s = byId[m.dataset.man]; if (s && confirm('Compter un tour pour ' + fullName(s) + ' ?')) recordLap(m.dataset.man, 'manuel'); }
    });
    $('journal').addEventListener('click', function (e) {
      var b = e.target.closest('[data-undo]'); if (!b) return;
      var c = getCourse(activeSession(), curN(), false); if (!c) return;
      if (!confirm('Annuler ce passage ?')) return;
      c.laps = c.laps.filter(function (l) { return l.id !== b.dataset.undo; });
      save(true); renderAll(); $('journal').classList.remove('hidden'); toast('Passage annulé');
    });

    // résultats
    $('res-filter').addEventListener('input', renderResults);
    $('res-table').addEventListener('change', function (e) {
      var sess = activeSession(); if (!sess) return;
      var t = e.target;
      if (t.dataset.statut) {
        if (t.value) sess.statuts[t.dataset.statut] = { code: t.value, note: (sess.statuts[t.dataset.statut] || {}).note || '' };
        else delete sess.statuts[t.dataset.statut];
        // un élève qui ne court plus peut terminer une vague
        sess.courses.forEach(function (c) { if (c) c.waves.forEach(function (w) { if (!w.end && w.groups.indexOf((byId[t.dataset.statut] || {}).groupe) >= 0) checkWaveDone(c, w); }); });
      } else if (t.dataset.note) {
        if (sess.statuts[t.dataset.note]) sess.statuts[t.dataset.note].note = t.value.trim();
      } else if (t.dataset.time) {
        var c = getCourse(sess, +t.dataset.n, true), v = t.value.trim();
        if (!v) delete c.manual[t.dataset.time];
        else { var ms = parseTime(v); if (ms == null) { toast('Format : 1:58'); renderResults(); return; } c.manual[t.dataset.time] = ms; }
      }
      save(true); renderResults(); renderLive();
    });

    // fiches
    $('fiches-list').addEventListener('click', function (e) {
      var b = e.target.closest('[data-fact]'); if (!b) return;
      var sess = state.sessions.filter(function (s) { return s.id === b.dataset.s; })[0]; if (!sess) return;
      var a = b.dataset.fact;
      if (a === 'remplie') printKind('remplie', sess);
      else if (a === 'csv') exportCSV(sess);
      else if (a === 'open') { state.ui.session = sess.id; state.ui.course = 1; save(); renderAll(); switchTab('resultats'); }
      else if (a === 'del' && confirm('Supprimer la séance du ' + dFR(sess.date) + ' et tous ses temps ?')) {
        state.sessions = state.sessions.filter(function (s) { return s !== sess; });
        if (state.ui.session === sess.id) state.ui.session = null;
        save(true); renderAll(); renderFiches();
      }
    });
    $('suivi-table').addEventListener('change', function (e) {
      var t = e.target; if (!t.dataset.sid) return;
      var h = state.history[t.dataset.sid] = state.history[t.dataset.sid] || {};
      var v = t.value.trim();
      var sess = sessionByDate(t.dataset.d);
      if (!v || (sess && v === suiviCellAuto(byId[t.dataset.sid], t.dataset.d))) delete h[t.dataset.d];
      else h[t.dataset.d] = v;
      save(true); renderFiches();
    });
    function suiviCellAuto(s, d) { var keep = state.history[s.id] && state.history[s.id][d]; if (keep != null) delete state.history[s.id][d]; var v = suiviCell(s, d).v; if (keep != null) state.history[s.id][d] = keep; return v; }

    // QR
    $('qr-group').addEventListener('change', renderQR);
    $('btn-print-qr').addEventListener('click', printQR);

    // élèves
    $('btn-import').addEventListener('click', function () { importText($('import-text').value); $('import-text').value = ''; });
    $('eleves-filter').addEventListener('input', renderEleves);
    $('eleves-table').addEventListener('change', function (e) {
      var s = byId[e.target.dataset.id], f = e.target.dataset.edit; if (!s || !f) return;
      var v = e.target.value.trim();
      if (f === 'nom' && !v) { e.target.value = s.nom; return; }
      s[f] = v; save(true); renderAll();
    });
    $('eleves-table').addEventListener('click', function (e) {
      var b = e.target.closest('[data-del]'); if (!b) return;
      var s = byId[b.dataset.del];
      if (s && confirm('Supprimer ' + fullName(s) + ' ?')) { state.students = state.students.filter(function (x) { return x !== s; }); save(true); renderAll(); }
    });

    // réglages
    function bindNum(id, key, min) {
      $(id).addEventListener('change', function (e) {
        var v = parseInt(e.target.value, 10);
        if (isNaN(v) || v < min) { renderSettings(); return; }
        state.settings[key] = v; save(true); renderAll(); toast('Enregistré');
      });
    }
    bindNum('set-tours', 'tours', 1); bindNum('set-nb', 'nbCourses', 1); bindNum('set-cooldown', 'cooldown', 1);
    $('set-classe').addEventListener('change', function (e) { state.settings.classe = e.target.value.trim(); save(true); renderAll(); });
    $('set-sound').addEventListener('change', function (e) { state.settings.sound = e.target.checked; save(true); });
    $('set-dates').addEventListener('change', function (e) {
      var ds = e.target.value.split(/\r?\n/).map(parseFRDate).filter(Boolean);
      state.settings.dates = ds.filter(function (d, i) { return ds.indexOf(d) === i; }).sort();
      save(true); renderSettings(); toast('Dates enregistrées');
    });
    $('btn-export').addEventListener('click', function () {
      download('course-' + (state.settings.classe || 'cpf').replace(/\s+/g, '') + '-sauvegarde-' + todayISO() + '.json', JSON.stringify(state), 'application/json');
    });
    document.querySelectorAll('.import-file').forEach(function (inp) { inp.addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var d = JSON.parse(r.result); if (!d || !Array.isArray(d.students)) throw 0;
          if (state.students.length && !confirm('Remplacer les données de cet appareil par ce fichier ?')) return;
          localStorage.setItem(KEY, JSON.stringify(d)); state = load(); renderSettings(); renderAll(); toast('Sauvegarde importée');
        } catch (err) { toast('Fichier invalide'); }
      };
      r.readAsText(f); e.target.value = '';
    }); });
    $('btn-reset').addEventListener('click', function () {
      if (!confirm('Effacer TOUS les élèves et résultats de cet appareil ?') || !confirm('Vraiment ? (pensez à exporter une sauvegarde)')) return;
      state = { settings: Object.assign({}, DEFAULTS), students: [], sessions: [], history: {}, nextId: 1, ui: {} };
      save(true); renderSettings(); renderAll();
    });
    window.addEventListener('beforeunload', function (e) { if (runningWaves().length) { e.preventDefault(); e.returnValue = ''; } });
  }

  // ================================================================== mot de passe (simple verrou d'accès)
  var PASSWORD = 'CPF4C';                  // à changer ici si besoin (majuscules/minuscules indifférentes)
  var LOCK_KEY = 'cpfCourse.unlocked';
  function isUnlocked() { try { return localStorage.getItem(LOCK_KEY) === '1'; } catch (e) { return false; } }
  function showLock(on) {
    $('lock').classList.toggle('hidden', !on);
    $('app').classList.toggle('hidden', on);
    if (on) setTimeout(function () { $('lock-pw').focus(); }, 50);
  }
  $('lock-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $('lock-pw').value.trim();
    if (v.toUpperCase() === PASSWORD.toUpperCase()) {
      try { localStorage.setItem(LOCK_KEY, '1'); } catch (err) { /* */ }
      $('lock-pw').value = ''; $('lock-err').textContent = '';
      showLock(false);
    } else {
      $('lock-err').textContent = 'Mot de passe incorrect';
      var l = $('lock'); l.classList.remove('shake'); void l.offsetWidth; l.classList.add('shake');
      $('lock-pw').select();
    }
  });
  $('btn-lock').addEventListener('click', function () {
    if (!confirm('Verrouiller le site sur cet appareil ? (le mot de passe sera redemandé)')) return;
    Scanner.stop();
    try { localStorage.removeItem(LOCK_KEY); } catch (e) { /* */ }
    showLock(true);
  });
  showLock(!isUnlocked());

  // ================================================================== démarrage
  reindex();
  if (!activeSession()) { var td = sessionByDate(todayISO()); if (td) state.ui.session = td.id; }
  bind(); renderSettings(); renderAll();
  window.__course = { state: function () { return state; }, onCode: onCode, lap: recordLap };
})();
