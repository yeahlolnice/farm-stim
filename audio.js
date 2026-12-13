/* Sprout Rush - synthesized WebAudio sound effects (SR.audio). No audio files. */
(function () {
  'use strict';
  window.SR = window.SR || {};

  var ctx = null, master = null, comp = null, noiseBuf = null;
  var silentPlayed = false;
  var enabled = true;
  var MAX_VOICES = 12;
  var MIN_GAP = 0.025;          // seconds between same-name sounds
  var AUTO_GAP = 0.16;          // auto harvests: ~6/s total
  var voices = [];              // end times (ctx time) of live sounds
  var lastPlay = Object.create(null);
  var lastAuto = -1;

  // C major pentatonic, semitone offsets
  var PENT = [0, 2, 4, 7, 9];
  function pent(n) { n = Math.max(0, Math.floor(n)); return 12 * Math.floor(n / 5) + PENT[n % 5]; }
  function hz(base, semis) { return base * Math.pow(2, semis / 12); }

  var C4 = 261.63, G4 = 392.0, C5 = 523.25, C6 = 1046.5;

  // ---------- low level helpers (all take absolute ctx times) ----------
  function osc(type, f0, t0, dur, vol, o) {
    o = o || {};
    var a = o.a === undefined ? 0.004 : o.a;
    var ox = ctx.createOscillator();
    var g = ctx.createGain();
    ox.type = type;
    ox.frequency.setValueAtTime(f0, t0);
    if (o.f1) ox.frequency.exponentialRampToValueAtTime(o.f1, t0 + (o.slide || dur));
    var tail = ox, nodes = [ox, g];
    if (o.lp) {
      var f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = 0.7;
      ox.connect(f); f.connect(g); nodes.push(f);
    } else ox.connect(g);
    var lfo = null, lg = null;
    if (o.vib) {
      lfo = ctx.createOscillator(); lg = ctx.createGain();
      lfo.frequency.value = o.vib; lg.gain.value = o.vibDepth || f0 * 0.04;
      lfo.connect(lg); lg.connect(ox.frequency);
      lfo.start(t0); lfo.stop(t0 + dur + 0.05);
      nodes.push(lfo, lg);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    g.connect(master);
    ox.onended = function () {
      for (var i = 0; i < nodes.length; i++) { try { nodes[i].disconnect(); } catch (e) {} }
    };
    ox.start(t0);
    ox.stop(t0 + dur + 0.03);
    return t0 + dur + 0.03;
  }

  function noise(t0, dur, vol, o) {
    o = o || {};
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    var f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.f0 || 1000, t0);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t0 + dur);
    var g = ctx.createGain();
    var a = o.a === undefined ? 0.01 : o.a;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.onended = function () {
      try { src.disconnect(); f.disconnect(); g.disconnect(); } catch (e) {}
    };
    src.start(t0, Math.random() * 0.8);
    src.stop(t0 + dur + 0.03);
    return t0 + dur + 0.03;
  }

  // a soft bell-ish note: sine fundamental + quiet triangle octave
  function bell(f, t0, dur, vol) {
    var e = osc('sine', f, t0, dur, vol, { a: 0.005 });
    var e2 = osc('triangle', f * 2, t0, dur * 0.6, vol * 0.28, { a: 0.003, lp: 6000 });
    return Math.max(e, e2);
  }

  // ---------- sound recipes: (t, opts) -> end time ----------
  var S = {};

  S.plant = function (t) {
    var e = osc('sine', 330, t, 0.1, 0.32, { f1: 130, slide: 0.08 });
    var e2 = noise(t, 0.07, 0.12, { type: 'lowpass', f0: 1400, f1: 400, a: 0.004 });
    return Math.max(e, e2);
  };

  S.harvest = function (t, o) {
    var combo = Math.max(0, +o.combo || 0);
    var idx = combo <= 12 ? combo : 10 + ((combo - 10) % 5);   // climbs 2+ octaves then loops the top
    var f = hz(C4 * 1.5, pent(idx));                           // starts ~G4
    if (o.auto) {
      // quiet, soft, lower, no sparkle
      return osc('sine', hz(C4, pent(combo % 5)) * 1.0, t, 0.09, 0.07, { f1: hz(C4, pent(combo % 5)) * 0.8, slide: 0.07, a: 0.004 });
    }
    var e = osc('triangle', f * 1.6, t, 0.13, 0.34, { f1: f, slide: 0.035, a: 0.002, lp: 5000 });
    var e2 = osc('sine', f * 2, t, 0.1, 0.12, { a: 0.002 });
    var e3 = noise(t, 0.04, 0.07, { type: 'highpass', f0: 3000, a: 0.002 });
    var end = Math.max(e, e2, e3);
    if (combo >= 8) end = Math.max(end, osc('sine', f * 3, t + 0.02, 0.12, 0.07 + Math.min(combo, 30) * 0.002, { a: 0.003 }));
    return end;
  };

  S.gold = function (t) {
    var end = t, base = C6;
    for (var i = 0; i < 6; i++) {
      var f = hz(base, pent(i));
      end = Math.max(end, bell(f, t + i * 0.055, 0.28, 0.17));
    }
    end = Math.max(end, osc('sine', hz(base, pent(7)), t + 0.34, 0.4, 0.1, { a: 0.01 }));
    return end;
  };

  S.boost = function (t) {
    var e = osc('sine', 340, t, 0.16, 0.3, { f1: 880, slide: 0.12, a: 0.006 });
    var e2 = osc('sine', 560, t + 0.075, 0.12, 0.17, { f1: 1150, slide: 0.09, a: 0.005 });
    var e3 = noise(t, 0.12, 0.05, { type: 'bandpass', f0: 800, f1: 2200, q: 3 });
    return Math.max(e, e2, e3);
  };

  S.buy = function (t, o) {
    var streak = Math.max(0, +o.streak || 0);
    var idx = streak <= 12 ? streak : 8 + ((streak - 8) % 5);
    var f = hz(G4, pent(idx));
    var e = bell(f, t, 0.2, 0.26);
    var e2 = bell(hz(G4, pent(idx + 2)), t + 0.065, 0.3, 0.24);
    return Math.max(e, e2);
  };

  S.deny = function (t) {
    return osc('sine', 190, t, 0.15, 0.3, { f1: 120, slide: 0.12, a: 0.004, lp: 700 });
  };

  S.unlock = function (t) {
    var notes = [0, 4, 7, 12], end = t, i;
    for (i = 0; i < notes.length; i++) {
      var last = i === notes.length - 1;
      var f = hz(C5, notes[i]);
      var d = last ? 0.5 : 0.14;
      var tt = t + i * 0.1;
      end = Math.max(end, osc('triangle', f, tt, d, 0.24, { lp: 4500 }));
      end = Math.max(end, osc('sine', f * 2, tt, d * 0.8, 0.1));
    }
    return end;
  };

  S.levelup = function (t) {
    var end = t, notes = [0, 4, 7];
    for (var i = 0; i < notes.length; i++) end = Math.max(end, bell(hz(C5 * 1.5, notes[i]), t + i * 0.07, 0.22, 0.22));
    end = Math.max(end, bell(hz(C5 * 1.5, 12), t + 0.21, 0.5, 0.2));
    return end;
  };

  S.expand = function (t) {
    var e = noise(t, 0.38, 0.2, { type: 'bandpass', f0: 250, f1: 2600, q: 1.2, a: 0.12 });
    var e2 = bell(C6, t + 0.24, 0.35, 0.22);
    var e3 = bell(hz(C6, 7), t + 0.32, 0.5, 0.2);
    return Math.max(e, e2, e3);
  };

  S.bee = function (t) {
    var e = osc('sawtooth', 190, t, 0.26, 0.09, { f1: 230, slide: 0.24, lp: 650, a: 0.05, vib: 38, vibDepth: 14 });
    var e2 = osc('sine', 380, t, 0.24, 0.04, { a: 0.06, vib: 38, vibDepth: 20 });
    return Math.max(e, e2);
  };

  S.beeCatch = function (t) {
    var e = osc('sine', 380, t, 0.34, 0.24, { f1: 1700, slide: 0.3, a: 0.01 });
    var end = e;
    for (var i = 0; i < 4; i++) end = Math.max(end, bell(hz(C6, pent(i + 2)), t + 0.12 + i * 0.06, 0.25, 0.13));
    return end;
  };

  S.buff_end = function (t) {
    var e = bell(hz(C5, 7), t, 0.2, 0.17);
    var e2 = bell(C5, t + 0.1, 0.3, 0.15);
    return Math.max(e, e2);
  };

  S.prestige = function (t) {
    var seq = [0, 4, 7, 12, 16, 19, 24], end = t, i;
    for (i = 0; i < seq.length; i++) {
      end = Math.max(end, bell(hz(C5, seq[i]), t + i * 0.09, 0.45, 0.2));
    }
    var ct = t + 0.7;      // final held chord
    var chord = [12, 16, 19, 24];
    for (i = 0; i < chord.length; i++) {
      end = Math.max(end, osc('triangle', hz(C5, chord[i]), ct, 0.85, 0.15, { a: 0.02, lp: 4500 }));
    }
    end = Math.max(end, osc('sine', hz(C5, -12), ct, 0.85, 0.2, { a: 0.02 }));
    end = Math.max(end, noise(t + 0.6, 0.9, 0.05, { type: 'highpass', f0: 6000, a: 0.1 }));
    for (i = 0; i < 4; i++) end = Math.max(end, bell(hz(C6 * 2, pent(i + 1)), t + 0.75 + i * 0.12, 0.3, 0.08));
    return end;
  };

  S.coin = function (t) {
    var e = osc('sine', 1760, t, 0.05, 0.1, { a: 0.002 });
    var e2 = osc('sine', 2350, t + 0.03, 0.07, 0.08, { a: 0.002 });
    return Math.max(e, e2);
  };

  S.tab = function (t) {
    return osc('triangle', 820, t, 0.035, 0.1, { f1: 620, a: 0.002 });
  };

  S.offline = function (t) {
    var notes = [7, 4, 7, 12, 16], end = t;
    for (var i = 0; i < notes.length; i++) {
      var last = i === notes.length - 1;
      end = Math.max(end, bell(hz(C5, notes[i]), t + i * 0.12, last ? 0.6 : 0.22, 0.2));
    }
    return end;
  };

  // ---------- public API ----------
  function ensureCtx() {
    if (ctx) return true;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.75;
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 24;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.15;
      master.connect(comp);
      comp.connect(ctx.destination);
      // shared noise buffer (1 s, mono)
      var len = ctx.sampleRate | 0;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return true;
    } catch (e) {
      ctx = null; master = null; comp = null; noiseBuf = null;
      return false;
    }
  }

  // Browsers only let audio start inside certain gestures, and which ones differs: iOS Safari wants
  // touchend/click, Chrome on Android does not count a touch pointerdown. A refused resume() fails
  // silently, so keep trying on every kind of gesture until the context is really running, and arm
  // again whenever it stops (iOS "interrupted" after a call, a backgrounded tab, etc.).
  var GESTURES = ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown'];
  var armed = false;
  function arm() {
    if (armed) return;
    armed = true;
    for (var i = 0; i < GESTURES.length; i++) window.addEventListener(GESTURES[i], unlock, { capture: true, passive: true });
  }
  function disarm() {
    if (!armed) return;
    armed = false;
    for (var i = 0; i < GESTURES.length; i++) window.removeEventListener(GESTURES[i], unlock, { capture: true });
  }
  function running() { return !!ctx && ctx.state === 'running'; }

  function unlock() {
    try {
      if (!ensureCtx()) return;
      if (!ctx.__srWatch) {
        ctx.__srWatch = true;
        ctx.addEventListener('statechange', function () { if (running()) disarm(); else arm(); });
      }
      if (running()) { disarm(); return; }
      // iOS: starting a buffer inside the gesture is what actually unlocks output.
      var b = ctx.createBuffer(1, 1, 22050);
      var s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(ctx.destination);
      s.onended = function () { try { s.disconnect(); } catch (e) {} };
      s.start(0);
      silentPlayed = true;
      if (ctx.resume) {
        var p = ctx.resume();
        if (p && p.then) p.then(function () { if (running()) disarm(); }, function () {});
      }
    } catch (e) { /* never throw */ }
  }
  arm();
  document.addEventListener('visibilitychange', function () { if (!document.hidden && ctx && !running()) arm(); });

  function play(name, opts) {
    try {
      if (!enabled || !ctx || !master) return;
      var fn = S[name];
      if (typeof fn !== 'function' || !Object.prototype.hasOwnProperty.call(S, name)) return;
      if (!running()) {            // not unlocked yet, or iOS "interrupted" / tab resumed
        arm();
        if (ctx.resume) {
          // The tap that unlocks audio is usually the tap that wants this sound: play it if the
          // resume lands quickly, otherwise drop it so a burst of stale sounds never piles up.
          var asked = Date.now();
          var p = ctx.resume();
          if (p && p.then) p.then(function () { if (running() && Date.now() - asked < 250) play(name, opts); }, function () {});
        }
        return;
      }
      opts = opts || {};
      var now = ctx.currentTime;
      if (lastPlay[name] !== undefined && now - lastPlay[name] < MIN_GAP) return;
      if (name === 'harvest' && opts.auto) {
        if (now - lastAuto < AUTO_GAP) return;
        lastAuto = now;
      }
      // drop finished voices, cap the rest
      var n = 0;
      for (var i = 0; i < voices.length; i++) if (voices[i] > now) voices[n++] = voices[i];
      voices.length = n;
      if (n >= MAX_VOICES) return;
      lastPlay[name] = now;
      var end = fn(now + 0.005, opts);
      voices.push(typeof end === 'number' ? end : now + 0.5);
    } catch (e) { /* never throw */ }
  }

  function setEnabled(v) {
    enabled = !!v;
    api.enabled = enabled;
    try {
      if (master && ctx) {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(enabled ? 0.75 : 0, ctx.currentTime, 0.01);
      }
    } catch (e) {}
  }

  // For debugging from the console: SR.audio.status()
  function status() { return { context: ctx ? ctx.state : 'not created', enabled: enabled, waitingForGesture: armed }; }

  var api = { unlock: unlock, setEnabled: setEnabled, play: play, status: status, enabled: true };
  SR.audio = api;
})();
