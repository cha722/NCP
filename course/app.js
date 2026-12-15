/* Course CPF Beyrouth – suivi des tours par QR code.
 * Tout fonctionne dans le navigateur, sans serveur. Données en localStorage. */
(function () {
  'use strict';

  // ------------------------------------------------------------------ state
  var KEY = 'cpfCourse.v1';
  var QR_PREFIX = 'CPF:';
  var DEFAULT_SETTINGS = {
    classe: '', prof: '', lapDist: 200, duree: 12, nbCourses: 3,
    cooldown: 20, autostop: true, sound: true
  };
  var state = load();

  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = null; }
    if (!s || typeof s !== 'object') s = {};
    s.settings = Object.assign({}, DEFAULT_SETTINGS, s.settings || {});
    s.students = Array.isArray(s.students) ? s.students : [];
    s.sessions = Array.isArray(s.sessions) ? s.sessions : [];
    s.nextId = s.nextId || 1;
    return s;
  }
  var saveTimer = null;
  function save(now) {
    clearTimeout(saveTimer);
    if (now) { localStorage.setItem(KEY, JSON.stringify(state)); return; }
    saveTimer = setTimeout(function () { localStorage.setItem(KEY, JSON.stringify(state)); }, 50);
  }
  window.addEventListener('pagehide', function () { save(true); });

  // ------------------------------------------------------------------ helpers
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtClock(ms) {
    var neg = ms < 0; ms = Math.abs(ms);
    var s = Math.floor(ms / 1000), m = Math.floor(s / 60);
    return (neg ? '-' : '') + pad(m) + ':' + pad(s % 60);
  }
  function fmtLap(ms) {
    if (ms == null || isNaN(ms)) return '–';
    var s = Math.round(ms / 1000), m = Math.floor(s / 60);
    return m + ':' + pad(s % 60);
  }
  function fmtNum(x, d) {
    if (x == null || isNaN(x) || !isFinite(x)) return '–';
    return x.toFixed(d == null ? 1 : d).replace('.', ',');
  }
  function fmtDate(ts) {
    return new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function fmtTime(ts) { return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  function studentById(id) {
    for (var i = 0; i < state.students.length; i++) if (state.students[i].id === id) return state.students[i];
    return null;
  }
  function collator() { return new Intl.Collator('fr', { sensitivity: 'base', numeric: true }); }
  function sortStudents(list) {
    var c = collator();
    return list.slice().sort(function (a, b) {
      var ga = a.groupe || '', gb = b.groupe || '';
      if (!ga !== !gb) return ga ? -1 : 1; // élèves sans groupe à la fin
      return c.compare(ga, gb) || c.compare(a.nom, b.nom);
    });
  }
  function groups() {
    var g = {};
    state.students.forEach(function (s) { if (s.groupe) g[s.groupe] = 1; });
    return Object.keys(g).sort(collator().compare);
  }
  function parseNum(v) {
    if (v == null) return null;
    var n = parseFloat(String(v).replace(',', '.'));
    return isNaN(n) ? null : n;
  }

  // ------------------------------------------------------------------ sessions / courses
  function activeSession() {
    var id = state.activeSessionId;
    for (var i = 0; i < state.sessions.length; i++) if (state.sessions[i].id === id) return state.sessions[i];
    return state.sessions[state.sessions.length - 1] || null;
  }
  function newSession() {
    var s = { id: uid(), created: Date.now(), classe: state.settings.classe, courses: [] };
    state.sessions.push(s);
    state.activeSessionId = s.id;
    save();
    return s;
  }
  function currentCourse(sess) {
    sess = sess || activeSession();
    if (!sess || !sess.courses.length) return null;
    return sess.courses[sess.courses.length - 1];
  }
  function runningCourse() {
    var c = currentCourse();
    return c && c.status === 'running' ? c : null;
  }
  function courseElapsed(c) {
    if (!c || !c.start) return 0;
    return (c.end || Date.now()) - c.start;
  }

  // Stats for one student in one course
  function stats(course, sid) {
    var times = [];
    course.laps.forEach(function (l) { if (l.sid === sid) times.push(l.t); });
    times.sort(function (a, b) { return a - b; });
    var lapTimes = times.map(function (t, i) { return t - (i ? times[i - 1] : 0); });
    var n = times.length;
    var extra = (course.extra && course.extra[sid]) || 0;
    var dist = n * course.lapDist + extra;
    var durMs = course.end ? (course.end - course.start) : courseElapsed(course);
    if (course.planned && course.end && course.status === 'done') durMs = Math.min(durMs, course.planned) || durMs;
    var speed = durMs > 0 ? (dist / (durMs / 1000)) * 3.6 : null;
    var st = studentById(sid);
    var vma = st && st.vma ? st.vma : null;
    var best = n ? Math.min.apply(null, lapTimes) : null;
    var worst = n ? Math.max.apply(null, lapTimes) : null;
    var avg = n ? lapTimes.reduce(function (a, b) { return a + b; }, 0) / n : null;
    var sd = null;
    if (n > 1) {
      var v = lapTimes.reduce(function (a, b) { return a + (b - avg) * (b - avg); }, 0) / n;
      sd = Math.sqrt(v);
    }
    return {
      n: n, times: times, lapTimes: lapTimes, extra: extra, dist: dist, speed: speed,
      pctVma: vma && speed ? (speed / vma) * 100 : null,
      best: best, worst: worst, avg: avg, sd: sd, last: n ? times[n - 1] : null
    };
  }

  // ------------------------------------------------------------------ feedback (sound / vibration)
  var audioCtx = null;
  function unlockAudio() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; }
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  }
  function beep(freq, dur, vol) {
    if (!state.settings.sound || !audioCtx) return;
    try {
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.25, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + dur + 0.02);
    } catch (e) { /* ignore */ }
  }
  function vibrate(p) { if (state.settings.sound && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) {} } }

  var flashTimer = null;
  function flash(kind, html, ms) {
    var f = $('flash');
    f.className = 'flash ' + kind + ' show';
    f.innerHTML = html;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { f.classList.remove('show'); }, ms || 900);
  }

  // ------------------------------------------------------------------ lap recording
  var lastSeen = {};       // code -> timestamp it was last seen in frame (silences repeats)
  var lastFlashRow = null;

  function recordLap(sid, source) {
    var st = studentById(sid);
    if (!st) { flash('err', '<div class="f-name">QR inconnu</div><div class="f-sub">Élève supprimé ?</div>'); beep(220, 0.25); return false; }
    var c = runningCourse();
    if (!c) {
      flash('err', '<div class="f-name">' + esc(st.nom) + '</div><div class="f-sub">La course n\'est pas démarrée</div>', 1200);
      beep(220, 0.25); vibrate([60, 60, 60]);
      return false;
    }
    var now = Date.now();
    var t = now - c.start;
    var prev = null;
    for (var i = c.laps.length - 1; i >= 0; i--) if (c.laps[i].sid === sid) { prev = c.laps[i]; break; }
    var cd = (source === 'manuel' ? 3 : state.settings.cooldown) * 1000;
    if (prev && t - prev.t < cd) {
      var s0 = stats(c, sid);
      flash('dup', '<div class="f-name">' + esc(st.nom) + '</div><div class="f-sub">Déjà compté · ' + s0.n + ' tour' + (s0.n > 1 ? 's' : '') + '</div>', 700);
      beep(330, 0.06, 0.12);
      return false;
    }
    var lap = { id: uid(), sid: sid, t: t, src: source || 'qr' };
    c.laps.push(lap);
    save();
    var s = stats(c, sid);
    var lapT = s.lapTimes[s.n - 1];
    flash('ok',
      '<div class="f-name">' + esc(st.nom) + '</div>' +
      '<div class="f-big">Tour ' + s.n + '</div>' +
      '<div class="f-sub">' + fmtLap(lapT) + ' · ' + s.dist + ' m</div>', 900);
    beep(1320, 0.09); vibrate(50);
    $('last-scan').innerHTML = '✅ ' + esc(st.nom) + ' — tour ' + s.n + ' en ' + fmtLap(lapT) + ' (' + fmtClock(t) + ')';
    lastFlashRow = sid;
    renderLive();
    return true;
  }

  function onCode(text) {
    var now = performance.now();
    text = String(text || '').trim();
    var seen = lastSeen[text];
    lastSeen[text] = now;
    if (seen && now - seen < 2000) return; // same code still in front of the camera
    if (text.indexOf(QR_PREFIX) !== 0) {
      flash('err', '<div class="f-name">QR non reconnu</div><div class="f-sub">Ce n\'est pas une carte élève</div>', 900);
      beep(220, 0.2);
      return;
    }
    recordLap(text.slice(QR_PREFIX.length), 'qr');
  }

  function undoLap(lapId) {
    var sess = activeSession();
    if (!sess) return;
    sess.courses.forEach(function (c) {
      var i = c.laps.findIndex(function (l) { return l.id === lapId; });
      if (i >= 0) c.laps.splice(i, 1);
    });
    save(); renderLive(); renderResults();
    toast('Tour supprimé');
  }

  // ------------------------------------------------------------------ scanner
  var Scanner = {
    stream: null, detector: null, running: false, canvas: null, ctx: null, busy: false,
    facing: 'environment', torchOn: false,

    start: async function () {
      unlockAudio();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast('Caméra indisponible : ouvrez le site en https:// (ou localhost).');
        return;
      }
      try {
        this.stop();
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: this.facing },
            width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }
          }
        });
      } catch (e) {
        toast('Accès caméra refusé : ' + (e && e.name ? e.name : e));
        return;
      }
      var v = $('video');
      v.srcObject = this.stream;
      v.setAttribute('playsinline', ''); v.muted = true;
      try { await v.play(); } catch (e) { /* autoplay */ }

      var track = this.stream.getVideoTracks()[0];
      try {
        var caps = track.getCapabilities ? track.getCapabilities() : {};
        var adv = {};
        if (caps.focusMode && caps.focusMode.indexOf('continuous') >= 0) adv.focusMode = 'continuous';
        if (Object.keys(adv).length) await track.applyConstraints({ advanced: [adv] });
        $('btn-torch').classList.toggle('hidden', !caps.torch);
      } catch (e) { /* optional */ }

      if (!this.detector && 'BarcodeDetector' in window) {
        try {
          var fm = await window.BarcodeDetector.getSupportedFormats();
          if (fm.indexOf('qr_code') >= 0) this.detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        } catch (e) { this.detector = null; }
      }
      $('scan-engine').textContent = this.detector ? 'Scan : natif (rapide)' : 'Scan : jsQR';
      if (!this.canvas) {
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
      }
      $('scan-placeholder').classList.add('hidden');
      $('btn-cam-stop').classList.remove('hidden');
      $('btn-cam-switch').classList.remove('hidden');
      this.running = true;
      this.loop();
      requestWakeLock();
    },

    stop: function () {
      this.running = false;
      if (this.stream) this.stream.getTracks().forEach(function (t) { t.stop(); });
      this.stream = null;
      this.torchOn = false;
      $('video').srcObject = null;
      $('scan-placeholder').classList.remove('hidden');
      $('btn-cam-stop').classList.add('hidden');
      $('btn-cam-switch').classList.add('hidden');
      $('btn-torch').classList.add('hidden');
    },

    loop: function () {
      var self = this, v = $('video');
      if (!self.running) return;
      var next = function () {
        if (!self.running) return;
        if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(function () { self.tick(); });
        else requestAnimationFrame(function () { self.tick(); });
      };
      self._next = next;
      next();
    },

    tick: async function () {
      var v = $('video');
      if (!this.running) return;
      if (!this.busy && v.readyState >= 2 && v.videoWidth) {
        this.busy = true;
        try {
          if (this.detector) {
            var codes = await this.detector.detect(v);
            for (var i = 0; i < codes.length; i++) onCode(codes[i].rawValue);
          } else {
            this.scanJsQR(v);
          }
        } catch (e) { /* frame errors are harmless */ }
        this.busy = false;
      }
      this._next();
    },

    // jsQR fallback: alternates full frame (downscaled) and centre crop (sharper) for speed + range
    _alt: 0,
    scanJsQR: function (v) {
      var vw = v.videoWidth, vh = v.videoHeight, sx, sy, sw, sh;
      this._alt = (this._alt + 1) % 2;
      if (this._alt === 0) { sx = 0; sy = 0; sw = vw; sh = vh; }
      else { sw = Math.round(vw * 0.6); sh = Math.round(vh * 0.6); sx = Math.round((vw - sw) / 2); sy = Math.round((vh - sh) / 2); }
      var scale = Math.min(1, 640 / Math.max(sw, sh));
      var w = Math.round(sw * scale), h = Math.round(sh * scale);
      if (this.canvas.width !== w) this.canvas.width = w;
      if (this.canvas.height !== h) this.canvas.height = h;
      this.ctx.drawImage(v, sx, sy, sw, sh, 0, 0, w, h);
      var img = this.ctx.getImageData(0, 0, w, h);
      var res = window.jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
      if (res && res.data) onCode(res.data);
    },

    switchCam: function () {
      this.facing = this.facing === 'environment' ? 'user' : 'environment';
      this.start();
    },

    toggleTorch: async function () {
      if (!this.stream) return;
      var track = this.stream.getVideoTracks()[0];
      try {
        this.torchOn = !this.torchOn;
        await track.applyConstraints({ advanced: [{ torch: this.torchOn }] });
      } catch (e) { toast('Lampe non disponible'); }
    }
  };

  var wakeLock = null;
  async function requestWakeLock() {
    try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', function () { wakeLock = null; }); } } catch (e) { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && (Scanner.running || runningCourse())) requestWakeLock();
  });

  // ------------------------------------------------------------------ course control
  var ticker = null;
  var warnedMinute = false;

  function startCourse() {
    unlockAudio();
    if (!state.students.length) { toast('Ajoutez d\'abord des élèves'); switchTab('eleves'); return; }
    var sess = activeSession() || newSession();
    var cur = currentCourse(sess);
    if (cur && cur.status === 'running') return;
    if (sess.courses.length >= state.settings.nbCourses) {
      if (!confirm('Cette séance a déjà ' + sess.courses.length + ' courses. Commencer une nouvelle séance ?\n(Annuler = ajouter une course de plus à cette séance)')) {
        // continue in same session
      } else {
        sess = newSession();
      }
    }
    var c = {
      n: sess.courses.length + 1, status: 'running', start: Date.now(), end: null,
      planned: Math.round(state.settings.duree * 60000), lapDist: state.settings.lapDist,
      laps: [], extra: {}
    };
    sess.courses.push(c);
    lastSeen = {};
    warnedMinute = false;
    save(true);
    beep(880, 0.15); setTimeout(function () { beep(1320, 0.35); }, 180); vibrate(200);
    requestWakeLock();
    renderAll();
    startTicker();
  }

  function finishCourse(auto) {
    var c = runningCourse();
    if (!c) return;
    if (!auto && !confirm('Terminer la course ' + c.n + ' ?')) return;
    c.end = Date.now();
    c.status = 'done';
    save(true);
    stopTicker();
    beep(660, 0.25); setTimeout(function () { beep(440, 0.6); }, 280); vibrate([300, 100, 300]);
    if (auto) flash('err', '<div class="f-big">FIN</div><div class="f-sub">Temps écoulé – course ' + c.n + ' terminée</div>', 2500);
    renderAll();
    var rc = $('results-card');
    if (rc) setTimeout(function () { rc.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 400);
  }

  function startTicker() { stopTicker(); ticker = setInterval(updateChrono, 200); updateChrono(); }
  function stopTicker() { clearInterval(ticker); ticker = null; updateChrono(); }

  function updateChrono() {
    var c = currentCourse();
    var el = $('chrono'), sub = $('chrono-sub');
    el.className = 'chrono';
    if (!c || c.status !== 'running') {
      if (c && c.status === 'done') {
        el.textContent = fmtClock(c.end - c.start);
        sub.textContent = 'Course terminée à ' + fmtTime(c.end);
      } else {
        el.textContent = '00:00';
        sub.textContent = 'Durée prévue : ' + (state.settings.duree ? state.settings.duree + ' min' : 'libre') + ' · tour = ' + state.settings.lapDist + ' m';
      }
      return;
    }
    var e = Date.now() - c.start;
    el.textContent = fmtClock(e);
    el.classList.add('running');
    if (c.planned) {
      var rem = c.planned - e;
      sub.textContent = 'Reste ' + fmtClock(Math.max(0, rem)) + ' · tour = ' + c.lapDist + ' m';
      if (rem <= 60000 && rem > 0) {
        el.classList.add('ending');
        if (!warnedMinute) { warnedMinute = true; beep(990, 0.2); setTimeout(function () { beep(990, 0.2); }, 260); toast('Dernière minute !'); }
      }
      if (rem <= 0) {
        el.classList.add('over');
        if (state.settings.autostop) finishCourse(true);
      }
    } else {
      sub.textContent = 'Durée libre · tour = ' + c.lapDist + ' m';
    }
  }

  // ------------------------------------------------------------------ rendering: course tab
  function renderSessionSelect() {
    var sel = $('session-select');
    var act = activeSession();
    if (!state.sessions.length) {
      sel.innerHTML = '<option>Aucune séance – appuyez sur Départ</option>';
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    sel.innerHTML = state.sessions.slice().reverse().map(function (s, i) {
      var num = state.sessions.length - i;
      return '<option value="' + s.id + '"' + (act && act.id === s.id ? ' selected' : '') + '>Séance ' + num + ' · ' +
        fmtDate(s.created) + ' (' + s.courses.length + '/' + state.settings.nbCourses + ')</option>';
    }).join('');
  }

  function renderCourseHeader() {
    var sess = activeSession();
    var c = currentCourse(sess);
    var nb = state.settings.nbCourses;
    var label = $('course-label'), st = $('course-state');
    var running = c && c.status === 'running';
    var nextN = !c ? 1 : (running ? c.n : c.n + 1);
    if (running) {
      label.textContent = 'Course ' + c.n + ' / ' + nb;
      st.textContent = 'En cours'; st.className = 'pill green';
    } else if (c && c.status === 'done') {
      label.textContent = 'Course ' + c.n + ' / ' + nb;
      st.textContent = 'Terminée'; st.className = 'pill orange';
    } else {
      label.textContent = 'Course 1 / ' + nb;
      st.textContent = 'Prête'; st.className = 'pill grey';
    }
    var sessFull = sess && sess.courses.length >= nb && !running;
    $('btn-start').textContent = sessFull ? '▶ Nouvelle séance – Course 1' : '▶ Départ course ' + nextN;
    $('btn-start').classList.toggle('hidden', !!running);
    $('btn-stop').classList.toggle('hidden', !running);
    $('no-students').classList.toggle('hidden', state.students.length > 0);
    $('hdr-sub').textContent = (state.settings.classe ? state.settings.classe + ' · ' : '') + (running ? 'Course ' + c.n + ' en cours' : 'Suivi des tours par QR code');
  }

  function renderLive() {
    var c = currentCourse();
    var box = $('sub-live');
    if (!c) {
      box.innerHTML = '<p class="muted">Appuyez sur <b>Départ</b> pour lancer la course, puis scannez les QR codes à chaque tour.</p>';
      $('sub-journal').innerHTML = '';
      renderManuel();
      return;
    }
    var rows = state.students.map(function (s) { return { s: s, st: stats(c, s.id) }; });
    rows.sort(function (a, b) { return (b.st.n - a.st.n) || ((a.st.last || 0) - (b.st.last || 0)) || collator().compare(a.s.nom, b.s.nom); });
    var html = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>Élève</th><th>Gr.</th><th class="num">Tours</th><th class="num">Dist.</th><th class="num">Dernier tour</th><th class="num">Passage</th></tr></thead><tbody>';
    rows.forEach(function (r, i) {
      html += '<tr' + (r.s.id === lastFlashRow ? ' class="flashrow"' : '') + '><td>' + (i + 1) + '</td><td>' + esc(r.s.nom) + '</td><td>' +
        (r.s.groupe ? '<span class="grp">' + esc(r.s.groupe) + '</span>' : '') + '</td><td class="num"><b>' + r.st.n +
        '</b></td><td class="num">' + r.st.dist + ' m</td><td class="num">' + fmtLap(r.st.n ? r.st.lapTimes[r.st.n - 1] : null) +
        '</td><td class="num">' + (r.st.last != null ? fmtClock(r.st.last) : '–') + '</td></tr>';
    });
    html += '</tbody></table></div>';
    box.innerHTML = html;
    lastFlashRow = null;

    // journal
    var laps = c.laps.slice().sort(function (a, b) { return b.t - a.t; });
    var count = {};
    c.laps.slice().sort(function (a, b) { return a.t - b.t; }).forEach(function (l) { count[l.sid] = (count[l.sid] || 0) + 1; l._n = count[l.sid]; });
    $('sub-journal').innerHTML = laps.length ? laps.map(function (l) {
      var s = studentById(l.sid);
      return '<div class="journal-item"><span><b>' + fmtClock(l.t) + '</b> · ' + esc(s ? s.nom : '?') + ' — tour ' + l._n +
        (l.src === 'manuel' ? ' <span class="muted small">(manuel)</span>' : '') + '</span>' +
        '<button class="btn small ghost" data-undo="' + l.id + '">✕ annuler</button></div>';
    }).join('') : '<p class="muted">Aucun tour enregistré.</p>';
    renderManuel();
  }

  function renderManuel() {
    var c = currentCourse();
    var f = ($('manuel-filter').value || '').toLowerCase();
    $('manuel-grid').innerHTML = sortStudents(state.students).filter(function (s) {
      return !f || s.nom.toLowerCase().indexOf(f) >= 0 || (s.groupe || '').toLowerCase().indexOf(f) >= 0;
    }).map(function (s) {
      var n = c ? stats(c, s.id).n : 0;
      return '<button data-sid="' + s.id + '"><span>' + esc(s.nom) + (s.groupe ? '<br><span class="muted small">' + esc(s.groupe) + '</span>' : '') + '</span><b>' + n + '</b></button>';
    }).join('');
  }

  function renderResults() {
    var c = currentCourse();
    var card = $('results-card');
    if (!c || c.status !== 'done') { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    var sess = activeSession();
    card.querySelector('h2').textContent = 'Résultats – course ' + c.n;
    var html = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Élève</th><th>Gr.</th><th class="num">Tours</th><th class="num">+ mètres</th><th class="num">Distance</th><th class="num">Vitesse</th></tr></thead><tbody>';
    sortStudents(state.students).forEach(function (s) {
      var st = stats(c, s.id);
      html += '<tr><td>' + esc(s.nom) + '</td><td>' + (s.groupe ? '<span class="grp">' + esc(s.groupe) + '</span>' : '') +
        '</td><td class="num">' + st.n + '</td><td class="num"><input class="mini" type="number" min="0" step="10" inputmode="numeric" data-extra="' + s.id + '" value="' + (st.extra || '') + '" placeholder="0"></td>' +
        '<td class="num" data-dist="' + s.id + '">' + st.dist + ' m</td><td class="num" data-speed="' + s.id + '">' + fmtNum(st.speed) + ' km/h</td></tr>';
    });
    html += '</tbody></table></div>';
    $('results-table').innerHTML = html;
    $('btn-print-session').classList.toggle('hidden', sess.courses.filter(function (x) { return x.status === 'done'; }).length < 2);
    $('btn-print-session').textContent = sess.courses.length >= state.settings.nbCourses ? '📑 Fiche de la séance complète (PDF)' : '📑 Fiche de la séance jusqu\'ici (PDF)';
  }

  // ------------------------------------------------------------------ rendering: élèves
  function renderEleves() {
    $('nb-eleves').textContent = state.students.length;
    var f = ($('eleves-filter').value || '').toLowerCase();
    var list = sortStudents(state.students).filter(function (s) {
      return !f || (s.nom + ' ' + (s.groupe || '') + ' ' + (s.classe || '')).toLowerCase().indexOf(f) >= 0;
    });
    if (!state.students.length) { $('eleves-table').innerHTML = '<p class="muted">Aucun élève pour l\'instant.</p>'; return; }
    var html = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nom</th><th>Groupe</th><th>Classe</th><th>VMA (km/h)</th><th></th></tr></thead><tbody>';
    list.forEach(function (s) {
      html += '<tr><td><input class="cell" data-edit="nom" data-id="' + s.id + '" value="' + esc(s.nom) + '"></td>' +
        '<td><input class="cell" style="min-width:60px" data-edit="groupe" data-id="' + s.id + '" value="' + esc(s.groupe || '') + '"></td>' +
        '<td><input class="cell" style="min-width:70px" data-edit="classe" data-id="' + s.id + '" value="' + esc(s.classe || '') + '"></td>' +
        '<td><input class="cell" style="min-width:60px" inputmode="decimal" data-edit="vma" data-id="' + s.id + '" value="' + (s.vma != null ? String(s.vma).replace('.', ',') : '') + '"></td>' +
        '<td><button class="btn small ghost" data-del="' + s.id + '" title="Supprimer">🗑️</button></td></tr>';
    });
    html += '</tbody></table></div>';
    $('eleves-table').innerHTML = html;
  }

  function importText(txt) {
    var lines = String(txt || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var added = 0, skipped = 0;
    var existing = {};
    state.students.forEach(function (s) { existing[s.nom.toLowerCase()] = 1; });
    lines.forEach(function (line, idx) {
      var parts;
      if (line.indexOf(';') >= 0) parts = line.split(';');
      else if (line.indexOf('\t') >= 0) parts = line.split('\t');
      else if (line.indexOf(',') >= 0) parts = line.split(',');
      else parts = [line];
      parts = parts.map(function (p) { return p.trim().replace(/^"|"$/g, ''); });
      var nom = parts[0];
      if (!nom) return;
      if (idx === 0 && /^(nom|name|élève|eleve)$/i.test(nom)) return; // header line
      if (existing[nom.toLowerCase()]) { skipped++; return; }
      existing[nom.toLowerCase()] = 1;
      state.students.push({
        id: 'E' + pad3(state.nextId++),
        nom: nom, groupe: parts[1] || '', classe: parts[2] || state.settings.classe || '',
        vma: parseNum(parts[3])
      });
      added++;
    });
    save(true);
    renderAll();
    toast(added + ' élève(s) ajouté(s)' + (skipped ? ' · ' + skipped + ' déjà présent(s)' : ''));
  }
  function pad3(n) { return ('000' + n).slice(-3); }

  // ------------------------------------------------------------------ QR codes
  var qrCache = {};
  function qrSvg(text) {
    if (qrCache[text]) return qrCache[text];
    var qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    var n = qr.getModuleCount(), q = 4, size = n + q * 2;
    var d = '';
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (qr.isDark(r, c)) {
          var start = c;
          while (c + 1 < n && qr.isDark(r, c + 1)) c++;
          d += 'M' + (start + q) + ' ' + (r + q) + 'h' + (c - start + 1) + 'v1h-' + (c - start + 1) + 'z';
        }
      }
    }
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges">' +
      '<rect width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
    qrCache[text] = svg;
    return svg;
  }

  function qrStudents() {
    var g = $('qr-group').value;
    return sortStudents(state.students).filter(function (s) { return !g || s.groupe === g; });
  }

  function renderQR() {
    var sel = $('qr-group'), cur = sel.value;
    sel.innerHTML = '<option value="">Tous les élèves</option>' + groups().map(function (g) {
      return '<option' + (g === cur ? ' selected' : '') + '>' + esc(g) + '</option>';
    }).join('');
    var list = qrStudents();
    $('qr-preview').innerHTML = list.length ? list.map(function (s) {
      return '<div class="qr-card">' + qrSvg(QR_PREFIX + s.id) + '<div class="n">' + esc(s.nom) + '</div><div class="g">' +
        esc([s.groupe, s.classe].filter(Boolean).join(' · ')) + '</div></div>';
    }).join('') : '<div class="card muted">Aucun élève.</div>';
  }

  function printQR() {
    var per = parseInt($('qr-layout').value, 10);
    var list = qrStudents();
    if (!list.length) { toast('Aucun élève'); return; }
    var html = '';
    for (var i = 0; i < list.length; i += per) {
      html += '<div class="page"><div class="qr-sheet l' + per + '">';
      list.slice(i, i + per).forEach(function (s) {
        html += '<div class="qr-cell"><img class="qc-logo" src="img/logo-cpf.png" alt="">' + qrSvg(QR_PREFIX + s.id) +
          '<div class="qc-name">' + esc(s.nom) + '</div><div class="qc-info">' + esc([s.groupe ? 'Groupe ' + s.groupe : '', s.classe].filter(Boolean).join(' · ')) + '</div></div>';
      });
      html += '</div></div>';
    }
    doPrint(html, 'QR codes');
  }

  // ------------------------------------------------------------------ printable fiches
  function sessionNumber(sess) { return state.sessions.indexOf(sess) + 1; }

  function pHead(title, sub) {
    return '<div class="p-head"><img src="img/logo-cpf.png" alt="CPF"><div class="p-title"><h1>' + esc(title) + '</h1><div>' + esc(sub || '') + '</div></div></div>';
  }
  function pMeta(sess, extra) {
    var st = state.settings;
    var items = [];
    if (st.classe || sess.classe) items.push('<span><b>Classe :</b> ' + esc(sess.classe || st.classe) + '</span>');
    if (st.prof) items.push('<span><b>Professeur :</b> ' + esc(st.prof) + '</span>');
    items.push('<span><b>Séance ' + sessionNumber(sess) + ' :</b> ' + esc(fmtDate(sess.created)) + '</span>');
    return '<div class="p-meta">' + items.concat(extra || []).join('') + '</div>';
  }

  function ficheCourseHTML(sess, c) {
    var hasVma = state.students.some(function (s) { return s.vma; });
    var dur = c.end ? (c.planned ? Math.min(c.end - c.start, c.planned) : c.end - c.start) : courseElapsed(c);
    var rows = sortStudents(state.students).map(function (s) { return { s: s, st: stats(c, s.id) }; });
    // rank by distance
    var ranked = rows.slice().sort(function (a, b) { return b.st.dist - a.st.dist; });
    var rank = {}; ranked.forEach(function (r, i) { rank[r.s.id] = (i > 0 && r.st.dist === ranked[i - 1].st.dist) ? rank[ranked[i - 1].s.id] : i + 1; });

    var html = '<div class="page">' + pHead('Fiche de course n°' + c.n, 'Course de durée · CPF Beyrouth') +
      pMeta(sess, [
        '<span><b>Départ :</b> ' + fmtTime(c.start) + '</span>',
        '<span><b>Durée :</b> ' + fmtClock(dur) + '</span>',
        '<span><b>Tour :</b> ' + c.lapDist + ' m</span>',
        '<span><b>Élèves :</b> ' + rows.length + '</span>'
      ]);
    html += '<table class="ptbl"><thead><tr><th>Rg</th><th>Élève</th><th>Gr.</th><th class="num">Tours</th><th class="num">+m</th><th class="num">Distance</th><th class="num">Vitesse</th>' +
      (hasVma ? '<th class="num">%VMA</th>' : '') + '<th class="num">Meilleur</th><th class="num">Moyen</th><th class="num">Écart-type</th><th>Temps de chaque tour</th></tr></thead><tbody>';
    var lastGroup = null, gacc = null;
    function groupTotal() {
      if (!gacc || !lastGroup) return '';
      return '<tr class="grp-total"><td></td><td>Total groupe ' + esc(lastGroup) + ' (' + gacc.k + ')</td><td></td><td class="num">' + gacc.n + '</td><td></td><td class="num">' + gacc.d + ' m</td><td class="num">' + fmtNum(gacc.v / gacc.k) + '</td>' + (hasVma ? '<td></td>' : '') + '<td colspan="4">moyenne / élève : ' + Math.round(gacc.d / gacc.k) + ' m</td></tr>';
    }
    rows.forEach(function (r) {
      var g = r.s.groupe || '';
      if (g !== lastGroup) { html += groupTotal(); lastGroup = g; gacc = { n: 0, d: 0, v: 0, k: 0 }; }
      gacc.n += r.st.n; gacc.d += r.st.dist; gacc.v += r.st.speed || 0; gacc.k++;
      html += '<tr><td class="num">' + rank[r.s.id] + '</td><td>' + esc(r.s.nom) + '</td><td>' + esc(g) + '</td><td class="num">' + r.st.n +
        '</td><td class="num">' + (r.st.extra || '') + '</td><td class="num"><b>' + r.st.dist + ' m</b></td><td class="num">' + fmtNum(r.st.speed) + '</td>' +
        (hasVma ? '<td class="num">' + (r.st.pctVma ? Math.round(r.st.pctVma) + ' %' : '–') + '</td>' : '') +
        '<td class="num">' + fmtLap(r.st.best) + '</td><td class="num">' + fmtLap(r.st.avg) + '</td><td class="num">' + (r.st.sd != null ? fmtNum(r.st.sd / 1000) + ' s' : '–') +
        '</td><td class="laps">' + r.st.lapTimes.map(fmtLap).join(' · ') + '</td></tr>';
    });
    html += groupTotal();
    html += '</tbody></table>';
    var tot = rows.reduce(function (a, r) { return a + r.st.dist; }, 0);
    html += '<div class="p-foot">Distance totale de la classe : <b>' + tot + ' m</b> · moyenne : ' + (rows.length ? Math.round(tot / rows.length) : 0) +
      ' m / élève. Vitesse = distance ÷ durée de la course. Écart-type = régularité (plus il est petit, plus l\'allure est régulière).</div>';
    html += '<div class="p-signs"><div class="p-box">Observations du professeur :</div><div class="p-box">Remarques :</div></div>';
    html += '</div>';
    return html;
  }

  function ficheSessionHTML(sess) {
    var courses = sess.courses.filter(function (c) { return c.status === 'done'; });
    var hasVma = state.students.some(function (s) { return s.vma; });
    var html = '<div class="page">' + pHead('Fiche de séance', 'Bilan des ' + courses.length + ' courses · CPF Beyrouth') +
      pMeta(sess, ['<span><b>Tour :</b> ' + (courses[0] ? courses[0].lapDist : state.settings.lapDist) + ' m</span>']);
    html += '<table class="ptbl"><thead><tr><th>Élève</th><th>Gr.</th>';
    courses.forEach(function (c) { html += '<th class="num">C' + c.n + ' tours</th><th class="num">C' + c.n + ' dist.</th><th class="num">C' + c.n + ' km/h</th>'; });
    html += '<th class="num">Total</th><th class="num">Vit. moy.</th>' + (hasVma ? '<th class="num">%VMA moy.</th>' : '') + '<th class="num">Progression</th></tr></thead><tbody>';
    var lastGroup = null, gacc = null;
    function gt() {
      if (!gacc || !lastGroup) return '';
      var cells = '';
      gacc.c.forEach(function (x) { cells += '<td class="num">' + x.n + '</td><td class="num">' + x.d + '</td><td></td>'; });
      return '<tr class="grp-total"><td>Total groupe ' + esc(lastGroup) + '</td><td></td>' + cells + '<td class="num">' + gacc.tot + ' m</td><td></td>' + (hasVma ? '<td></td>' : '') + '<td></td></tr>';
    }
    sortStudents(state.students).forEach(function (s) {
      var g = s.groupe || '';
      if (g !== lastGroup) { html += gt(); lastGroup = g; gacc = { tot: 0, c: courses.map(function () { return { n: 0, d: 0 }; }) }; }
      var tot = 0, sp = 0, spk = 0, pv = 0, pvk = 0, first = null, lastD = null;
      html += '<tr><td>' + esc(s.nom) + '</td><td>' + esc(g) + '</td>';
      courses.forEach(function (c, i) {
        var st = stats(c, s.id);
        tot += st.dist; if (st.speed != null) { sp += st.speed; spk++; } if (st.pctVma) { pv += st.pctVma; pvk++; }
        if (first == null) first = st.dist; lastD = st.dist;
        gacc.c[i].n += st.n; gacc.c[i].d += st.dist;
        html += '<td class="num">' + st.n + '</td><td class="num">' + st.dist + '</td><td class="num">' + fmtNum(st.speed) + '</td>';
      });
      gacc.tot += tot;
      var prog = (courses.length > 1 && first) ? ((lastD - first) / first) * 100 : null;
      html += '<td class="num"><b>' + tot + ' m</b></td><td class="num">' + fmtNum(spk ? sp / spk : null) + '</td>' +
        (hasVma ? '<td class="num">' + (pvk ? Math.round(pv / pvk) + ' %' : '–') + '</td>' : '') +
        '<td class="num">' + (prog == null ? '–' : (prog > 0 ? '+' : '') + Math.round(prog) + ' %') + '</td></tr>';
    });
    html += gt();
    html += '</tbody></table>';
    html += '<div class="p-foot">Distances en mètres. Progression = évolution de la distance entre la première et la dernière course de la séance.</div>';
    html += '<div class="p-signs"><div class="p-box">Bilan de la séance :</div><div class="p-box">Objectifs pour la prochaine séance :</div></div>';
    html += '</div>';
    return html;
  }

  function chartSVG(sess, s) {
    var courses = sess.courses.filter(function (c) { return c.status === 'done'; });
    var series = courses.map(function (c) { return stats(c, s.id).lapTimes; });
    var all = [].concat.apply([], series);
    if (!all.length) return '';
    var W = 640, H = 200, L = 46, R = 12, T = 14, B = 28;
    var maxN = Math.max.apply(null, series.map(function (x) { return x.length; }));
    var mn = Math.min.apply(null, all), mx = Math.max.apply(null, all);
    var pad5 = Math.max(5000, (mx - mn) * 0.15); mn = Math.max(0, mn - pad5); mx += pad5;
    var X = function (i) { return L + (maxN > 1 ? (i / (maxN - 1)) * (W - L - R) : (W - L - R) / 2); };
    var Y = function (v) { return T + (1 - (v - mn) / (mx - mn)) * (H - T - B); };
    var colors = ['#0f6db5', '#f26a21', '#2a9a47', '#c99a00', '#8e44ad', '#d63a2f'];
    var svg = '<svg class="p-chart" viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" font-family="Arial" font-size="10">';
    for (var k = 0; k <= 4; k++) {
      var v = mn + (mx - mn) * k / 4, y = Y(v);
      svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="#e5e9ef"/><text x="' + (L - 6) + '" y="' + (y + 3) + '" text-anchor="end" fill="#666">' + fmtLap(v) + '</text>';
    }
    for (var i = 0; i < maxN; i++) svg += '<text x="' + X(i) + '" y="' + (H - 10) + '" text-anchor="middle" fill="#666">' + (i + 1) + '</text>';
    series.forEach(function (ser, ci) {
      if (!ser.length) return;
      var col = colors[ci % colors.length];
      svg += '<polyline fill="none" stroke="' + col + '" stroke-width="2" points="' + ser.map(function (v, i) { return X(i) + ',' + Y(v); }).join(' ') + '"/>';
      ser.forEach(function (v, i) { svg += '<circle cx="' + X(i) + '" cy="' + Y(v) + '" r="3" fill="' + col + '"/>'; });
      svg += '<rect x="' + (L + 8 + ci * 80) + '" y="2" width="10" height="10" fill="' + col + '"/><text x="' + (L + 22 + ci * 80) + '" y="11" fill="#333">Course ' + courses[ci].n + '</text>';
    });
    svg += '<text x="' + (W - R) + '" y="' + (H - 1) + '" text-anchor="end" fill="#999">n° du tour</text></svg>';
    return svg;
  }

  function ficheEleveHTML(sess, s) {
    var courses = sess.courses.filter(function (c) { return c.status === 'done'; });
    var html = '<div class="page">' + pHead('Fiche élève', s.nom) +
      pMeta(sess, [
        s.groupe ? '<span><b>Groupe :</b> ' + esc(s.groupe) + '</span>' : '',
        s.vma ? '<span><b>VMA :</b> ' + fmtNum(s.vma) + ' km/h</span>' : ''
      ]);
    html += '<table class="ptbl"><thead><tr><th>Course</th><th class="num">Tours</th><th class="num">Distance</th><th class="num">Vitesse</th>' +
      (s.vma ? '<th class="num">%VMA</th>' : '') + '<th class="num">Meilleur tour</th><th class="num">Tour moyen</th><th class="num">Écart-type</th><th>Temps de chaque tour</th></tr></thead><tbody>';
    courses.forEach(function (c) {
      var st = stats(c, s.id);
      html += '<tr><td>Course ' + c.n + ' (' + fmtClock(c.planned ? Math.min(c.end - c.start, c.planned) : c.end - c.start) + ')</td><td class="num">' + st.n + '</td><td class="num"><b>' + st.dist + ' m</b></td><td class="num">' + fmtNum(st.speed) + ' km/h</td>' +
        (s.vma ? '<td class="num">' + (st.pctVma ? Math.round(st.pctVma) + ' %' : '–') + '</td>' : '') +
        '<td class="num">' + fmtLap(st.best) + '</td><td class="num">' + fmtLap(st.avg) + '</td><td class="num">' + (st.sd != null ? fmtNum(st.sd / 1000) + ' s' : '–') + '</td><td class="laps">' + st.lapTimes.map(fmtLap).join(' · ') + '</td></tr>';
    });
    html += '</tbody></table>';
    var ch = chartSVG(sess, s);
    if (ch) html += '<div class="p-h2">Temps de chaque tour</div>' + ch;
    html += '<div class="p-signs"><div class="p-box">Mon ressenti (essoufflement, fatigue, allure) :</div><div class="p-box">Appréciation du professeur :</div></div>';
    html += '</div>';
    return html;
  }

  function doPrint(html, title) {
    var area = $('print-area');
    area.innerHTML = html;
    var old = document.title;
    document.title = title || old;
    // wait for images (logo) before printing
    var imgs = Array.prototype.slice.call(area.querySelectorAll('img'));
    Promise.all(imgs.map(function (im) { return im.complete ? 1 : new Promise(function (r) { im.onload = im.onerror = r; }); })).then(function () {
      setTimeout(function () {
        window.print();
        document.title = old;
      }, 60);
    });
  }

  function printCourse(sess, c) {
    doPrint(ficheCourseHTML(sess, c), 'Fiche course ' + c.n + ' - séance ' + sessionNumber(sess));
  }
  function printSession(sess, withEleves) {
    var html = ficheSessionHTML(sess);
    if (withEleves) sortStudents(state.students).forEach(function (s) { html += ficheEleveHTML(sess, s); });
    doPrint(html, 'Fiche séance ' + sessionNumber(sess));
  }
  function printAllCourses(sess) {
    var html = sess.courses.filter(function (c) { return c.status === 'done'; }).map(function (c) { return ficheCourseHTML(sess, c); }).join('');
    html += ficheSessionHTML(sess);
    sortStudents(state.students).forEach(function (s) { html += ficheEleveHTML(sess, s); });
    doPrint(html, 'Dossier complet séance ' + sessionNumber(sess));
  }

  function exportCSV(sess) {
    var rows = [['Seance', 'Date', 'Course', 'Eleve', 'Groupe', 'Classe', 'Tours', 'Metres en plus', 'Distance (m)', 'Vitesse (km/h)', '%VMA', 'Meilleur tour (s)', 'Tour moyen (s)', 'Temps des tours (s)']];
    sess.courses.forEach(function (c) {
      sortStudents(state.students).forEach(function (s) {
        var st = stats(c, s.id);
        rows.push([sessionNumber(sess), new Date(sess.created).toLocaleDateString('fr-FR'), c.n, s.nom, s.groupe || '', s.classe || '', st.n, st.extra || 0, st.dist,
          fmtNum(st.speed, 2), st.pctVma ? Math.round(st.pctVma) : '', st.best ? fmtNum(st.best / 1000, 1) : '', st.avg ? fmtNum(st.avg / 1000, 1) : '',
          st.lapTimes.map(function (x) { return fmtNum(x / 1000, 1); }).join(' | ')]);
      });
    });
    var csv = '﻿' + rows.map(function (r) { return r.map(function (v) { v = String(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';'); }).join('\r\n');
    download('seance-' + sessionNumber(sess) + '.csv', csv, 'text/csv;charset=utf-8');
  }

  function download(name, content, type) {
    var blob = new Blob([content], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ------------------------------------------------------------------ rendering: fiches
  function renderFiches() {
    var box = $('fiches-list');
    if (!state.sessions.length) { box.innerHTML = '<div class="card muted">Aucune séance enregistrée. Les fiches apparaîtront ici après la première course.</div>'; return; }
    box.innerHTML = state.sessions.slice().reverse().map(function (sess) {
      var num = sessionNumber(sess);
      var done = sess.courses.filter(function (c) { return c.status === 'done'; });
      var h = '<div class="card session-item"><div class="row between wrap gap"><div><h3>Séance ' + num + ' · ' + esc(fmtDate(sess.created)) + '</h3>' +
        '<div class="muted small">' + sess.courses.length + ' course(s) sur ' + state.settings.nbCourses + (sess.classe ? ' · ' + esc(sess.classe) : '') + '</div></div>' +
        '<div class="row gap wrap">' +
        (done.length ? '<button class="btn orange small" data-act="session" data-s="' + sess.id + '">📑 Fiche de séance</button>' +
          '<button class="btn blue small" data-act="eleves" data-s="' + sess.id + '">👤 Fiches élèves</button>' +
          '<button class="btn small" data-act="all" data-s="' + sess.id + '">📚 Tout imprimer</button>' +
          '<button class="btn small" data-act="csv" data-s="' + sess.id + '">⬇️ Excel (CSV)</button>' : '') +
        '<button class="btn small ghost" data-act="delsess" data-s="' + sess.id + '">🗑️</button></div></div>';
      sess.courses.forEach(function (c, i) {
        var nb = state.students.filter(function (s) { return stats(c, s.id).n > 0; }).length;
        h += '<div class="course-line"><span><b>Course ' + c.n + '</b> · ' + fmtTime(c.start) + ' · ' + (c.status === 'done' ? fmtClock(c.end - c.start) : '<span class="pill green">en cours</span>') +
          ' · ' + c.laps.length + ' tours scannés · ' + nb + ' élèves</span><span class="row gap">' +
          (c.status === 'done' ? '<button class="btn small blue" data-act="course" data-s="' + sess.id + '" data-c="' + i + '">📄 Fiche course ' + c.n + '</button>' : '') +
          '<button class="btn small ghost" data-act="delcourse" data-s="' + sess.id + '" data-c="' + i + '">🗑️</button></span></div>';
      });
      return h + '</div>';
    }).join('');
  }

  // ------------------------------------------------------------------ settings
  function renderSettings() {
    var s = state.settings;
    $('set-classe').value = s.classe; $('set-prof').value = s.prof; $('set-lap').value = s.lapDist;
    $('set-duree').value = s.duree; $('set-nb').value = s.nbCourses; $('set-cooldown').value = s.cooldown;
    $('set-autostop').checked = !!s.autostop; $('set-sound').checked = !!s.sound;
  }

  function renderAll() {
    renderSessionSelect(); renderCourseHeader(); updateChrono(); renderLive(); renderResults();
    renderEleves(); renderFiches();
    if ($('tab-qr').classList.contains('active')) renderQR();
  }

  // ------------------------------------------------------------------ tabs
  function switchTab(name) {
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('active', t.id === 'tab-' + name); });
    if (name === 'qr') renderQR();
    if (name === 'fiches') renderFiches();
    if (name === 'eleves') renderEleves();
    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------------ events
  function bind() {
    $('tabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) switchTab(b.dataset.tab); });
    document.querySelectorAll('.subtabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('.subtabs button').forEach(function (x) { x.classList.toggle('active', x === b); });
        document.querySelectorAll('.sub').forEach(function (x) { x.classList.toggle('active', x.id === 'sub-' + b.dataset.sub); });
      });
    });

    $('btn-start').addEventListener('click', startCourse);
    $('btn-stop').addEventListener('click', function () { finishCourse(false); });
    $('btn-new-session').addEventListener('click', function () {
      if (runningCourse()) { toast('Terminez d\'abord la course en cours'); return; }
      newSession(); renderAll(); toast('Nouvelle séance créée');
    });
    $('session-select').addEventListener('change', function (e) {
      if (runningCourse()) { toast('Terminez d\'abord la course en cours'); renderSessionSelect(); return; }
      state.activeSessionId = e.target.value; save(); renderAll();
    });

    $('btn-cam').addEventListener('click', function () { Scanner.start(); });
    $('btn-cam-stop').addEventListener('click', function () { Scanner.stop(); });
    $('btn-cam-switch').addEventListener('click', function () { Scanner.switchCam(); });
    $('btn-torch').addEventListener('click', function () { Scanner.toggleTorch(); });

    $('manuel-grid').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-sid]'); if (!b) return;
      unlockAudio();
      recordLap(b.dataset.sid, 'manuel');
    });
    $('manuel-filter').addEventListener('input', renderManuel);
    $('sub-journal').addEventListener('click', function (e) {
      var b = e.target.closest('[data-undo]'); if (b && confirm('Supprimer ce tour ?')) undoLap(b.dataset.undo);
    });

    $('results-table').addEventListener('input', function (e) {
      var sid = e.target.dataset.extra; if (!sid) return;
      var c = currentCourse(); if (!c) return;
      var v = Math.max(0, parseNum(e.target.value) || 0);
      c.extra = c.extra || {};
      if (v) c.extra[sid] = v; else delete c.extra[sid];
      save();
      var st = stats(c, sid);
      var d = document.querySelector('[data-dist="' + sid + '"]'), sp = document.querySelector('[data-speed="' + sid + '"]');
      if (d) d.textContent = st.dist + ' m';
      if (sp) sp.textContent = fmtNum(st.speed) + ' km/h';
    });
    $('btn-print-course').addEventListener('click', function () { var s = activeSession(), c = currentCourse(s); if (c) printCourse(s, c); });
    $('btn-print-session').addEventListener('click', function () { var s = activeSession(); if (s) printSession(s, true); });

    // élèves
    $('btn-import').addEventListener('click', function () { importText($('import-text').value); $('import-text').value = ''; });
    $('import-file').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader(); r.onload = function () { importText(r.result); }; r.readAsText(f, 'utf-8');
      e.target.value = '';
    });
    $('eleves-filter').addEventListener('input', renderEleves);
    $('eleves-table').addEventListener('change', function (e) {
      var id = e.target.dataset.id, f = e.target.dataset.edit; if (!id || !f) return;
      var s = studentById(id); if (!s) return;
      var v = e.target.value.trim();
      if (f === 'nom' && !v) { e.target.value = s.nom; return; }
      s[f] = f === 'vma' ? parseNum(v) : v;
      save(); renderCourseHeader(); renderLive(); renderResults();
    });
    $('eleves-table').addEventListener('click', function (e) {
      var b = e.target.closest('[data-del]'); if (!b) return;
      var s = studentById(b.dataset.del);
      if (s && confirm('Supprimer ' + s.nom + ' ?')) {
        state.students = state.students.filter(function (x) { return x.id !== s.id; });
        save(); renderAll();
      }
    });

    // QR
    $('qr-group').addEventListener('change', renderQR);
    $('btn-print-qr').addEventListener('click', printQR);

    // fiches
    $('fiches-list').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var sess = state.sessions.find(function (s) { return s.id === b.dataset.s; }); if (!sess) return;
      var act = b.dataset.act, ci = parseInt(b.dataset.c, 10);
      if (act === 'course') printCourse(sess, sess.courses[ci]);
      else if (act === 'session') printSession(sess, false);
      else if (act === 'eleves') doPrint(sortStudents(state.students).map(function (s) { return ficheEleveHTML(sess, s); }).join(''), 'Fiches élèves');
      else if (act === 'all') printAllCourses(sess);
      else if (act === 'csv') exportCSV(sess);
      else if (act === 'delcourse') {
        if (sess.courses[ci].status === 'running') { toast('Course en cours'); return; }
        if (confirm('Supprimer la course ' + sess.courses[ci].n + ' et tous ses tours ?')) {
          sess.courses.splice(ci, 1); sess.courses.forEach(function (c, i) { c.n = i + 1; }); save(true); renderAll();
        }
      } else if (act === 'delsess') {
        if (sess.courses.some(function (c) { return c.status === 'running'; })) { toast('Course en cours'); return; }
        if (confirm('Supprimer toute la séance ' + sessionNumber(sess) + ' ?')) {
          state.sessions = state.sessions.filter(function (s) { return s !== sess; });
          if (state.activeSessionId === sess.id) state.activeSessionId = null;
          save(true); renderAll();
        }
      }
    });

    // settings
    function bindSet(id, key, num) {
      $(id).addEventListener('change', function (e) {
        var v = e.target.type === 'checkbox' ? e.target.checked : (num ? parseNum(e.target.value) : e.target.value.trim());
        if (num && (v == null || v < 0)) { renderSettings(); return; }
        if (key === 'nbCourses') v = Math.max(1, Math.round(v));
        if (key === 'lapDist' && !v) { renderSettings(); return; }
        state.settings[key] = v; save(); renderAll();
        toast('Réglage enregistré');
      });
    }
    bindSet('set-classe', 'classe'); bindSet('set-prof', 'prof'); bindSet('set-lap', 'lapDist', true);
    bindSet('set-duree', 'duree', true); bindSet('set-nb', 'nbCourses', true); bindSet('set-cooldown', 'cooldown', true);
    bindSet('set-autostop', 'autostop'); bindSet('set-sound', 'sound');

    $('btn-export').addEventListener('click', function () {
      download('course-cpf-sauvegarde-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(state, null, 1), 'application/json');
    });
    $('import-backup').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var d = JSON.parse(r.result);
          if (!d || !Array.isArray(d.students)) throw new Error('format');
          if (!confirm('Remplacer toutes les données de cet appareil par cette sauvegarde ?')) return;
          localStorage.setItem(KEY, JSON.stringify(d));
          state = load(); renderSettings(); renderAll(); toast('Sauvegarde importée');
        } catch (err) { toast('Fichier de sauvegarde invalide'); }
      };
      r.readAsText(f); e.target.value = '';
    });
    $('btn-reset').addEventListener('click', function () {
      if (!confirm('Effacer TOUS les élèves, séances et résultats de cet appareil ?')) return;
      if (!confirm('Vraiment ? Cette action est définitive (pensez à exporter une sauvegarde).')) return;
      localStorage.removeItem(KEY); state = load(); renderSettings(); renderAll(); toast('Données effacées');
    });

    window.addEventListener('beforeunload', function (e) {
      if (runningCourse()) { e.preventDefault(); e.returnValue = ''; }
    });
  }

  // ------------------------------------------------------------------ init
  bind();
  renderSettings();
  renderAll();
  if (runningCourse()) startTicker(); // resume after accidental reload: the chrono continues

  // test hook (used by automated checks)
  window.__course = { state: function () { return state; }, onCode: onCode };
})();
