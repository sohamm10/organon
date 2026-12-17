(function () {
  'use strict';

  /* Text, word timings and voice loudness come from js/narration-data.js, colours from js/themes.js.
     Chapter 0 is the opening, 1 to 10 are the aphorisms, 11 is the close. */
  var CHAPTERS = window.ORGANON_CHAPTERS, THEMES = window.ORGANON_THEMES, LAST = 11;
  function sceneFor(n) { return n < 1 || n > 10 ? 9 : n; }

  /* =====================================================================
     DOM references, preferences and small helpers
     ===================================================================== */
  var $ = function (id) { return document.getElementById(id); };
  var reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var state = { scene: -1, fallback: false, reduced: !!(reduceQuery && reduceQuery.matches) };

  var els = {};
  ['gl', 'labels', 'panel', 'readout', 'stage', 'controls', 'fallback', 'fallbackTitle', 'fallbackBody', 'aphorism', 'aphNum',
    'aphTitle', 'aphQuote', 'aphPlain', 'brandCount', 'coverActions', 'beginBtn', 'browseBtn', 'prevBtn', 'nextBtn', 'playBtn',
    'playLabel', 'playIcon', 'replayBtn', 'themeBtn', 'audioBtn', 'themePop', 'audioPop', 'themeList', 'seek', 'clock', 'numbers',
    'voiceBtn', 'voiceVol', 'soundBtn', 'musicVol', 'autoBtn', 'rates', 'status', 'picKey'].forEach(function (id) { els[id] = $(id); });
  els.canvas = els.gl;

  var PREFS = 'organon-prefs';
  var prefs = { theme: 'plum', voice: true, voiceVol: 100, music: true, musicVol: 70, rate: 1, auto: true };
  try {
    var stored = JSON.parse(window.localStorage.getItem(PREFS) || '{}');
    for (var pk in prefs) if (typeof stored[pk] === typeof prefs[pk]) prefs[pk] = stored[pk];
  } catch (e) { /* storage unavailable or damaged: defaults are fine */ }
  function savePrefs() { try { window.localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (e) { /* not fatal */ } }

  var ICON_PLAY = '<svg viewBox="0 0 16 16" focusable="false"><path d="M5.2 3.2v9.6L12.6 8z" fill="currentColor" stroke="none"/></svg>';
  var ICON_PAUSE = '<svg viewBox="0 0 16 16" focusable="false"><path d="M5.6 3.4v9.2M10.4 3.4v9.2"/></svg>';

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function hexRgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }

  /* =====================================================================
     Text: every word is a span, so the page can follow the voice
     ===================================================================== */
  var words = [];        /* { el, t } for the chapter on screen, in spoken order */
  var lit = -2;

  function fill(el, text, times, quoted) {
    el.textContent = '';
    var parts = text.replace(/'/g, '’').split(' ');
    parts.forEach(function (w, i) {
      var s = document.createElement('span');
      s.className = 'w';
      s.textContent = (quoted && i === 0 ? '“' : '') + w + (quoted && i === parts.length - 1 ? '”' : '');
      el.appendChild(s);
      if (i < parts.length - 1) el.appendChild(document.createTextNode(' '));
      words.push({ el: s, t: times[i] });
    });
  }

  function updateText(n, animate) {
    var c = CHAPTERS[n], cover = n === 0 || n === LAST;
    words = []; lit = -2;
    document.body.classList.toggle('is-cover', cover);
    els.aphNum.hidden = cover;
    els.aphNum.textContent = '§ ' + n;
    fill(els.aphTitle, c.title, c.t[0]);
    fill(els.aphQuote, c.text, c.t[1], c.kind === 'quote');
    fill(els.aphPlain, c.plain, c.t[2]);
    els.aphQuote.className = 'aph-quote ' + (c.kind === 'quote' ? 'is-quote' : 'is-paraphrase');
    els.coverActions.hidden = !cover;
    els.beginBtn.textContent = n === 0 ? 'Begin with the voice' : 'Listen again';
    els.browseBtn.textContent = n === 0 ? 'Explore freely' : 'Back to \u00a7 1';
    var named = cover ? [] : (SCENE_LABELS[n] || []).map(function (l) { return l.text; });
    els.picKey.hidden = !named.length;
    els.picKey.textContent = n === 10 ? 'In the picture: left, the material organism alone; right, animated by the vital principle.'
      : 'In the picture: ' + named.join(', ') + '.';
    els.brandCount.textContent = cover ? '' : n + ' / 10';
    els.readout.scrollTop = 0;
    els.aphorism.classList.remove('is-entering');
    if (animate && !state.reduced) {
      void els.aphorism.offsetWidth;   /* restart the entrance */
      els.aphorism.classList.add('is-entering');
    }
  }

  /* light the words already spoken and keep the current one in view */
  function followWords(time) {
    var k = -1;
    while (k + 1 < words.length && words[k + 1].t <= time + 0.06) k++;
    if (k === lit) return;
    for (var i = 0; i < words.length; i++) {
      words[i].el.classList.toggle('on', i <= k);
      words[i].el.classList.toggle('now', i === k);
    }
    lit = k;
    if (k < 0) return;
    var a = words[k].el.getBoundingClientRect(), b = els.readout.getBoundingClientRect();
    if (a.bottom > b.bottom - 34 || a.top < b.top) {
      els.readout.scrollTo({ top: els.readout.scrollTop + a.top - b.top - b.height * 0.35, behavior: state.reduced ? 'auto' : 'smooth' });
    }
  }

  var numberButtons = [];
  function buildNumberButtons() {
    for (var n = 1; n <= 10; n++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ctl btn-num';
      b.textContent = String(n);
      b.title = 'Aphorism ' + n + ': ' + CHAPTERS[n].title;
      b.setAttribute('aria-label', b.title);
      b.addEventListener('click', goScene.bind(null, n, undefined));
      els.numbers.appendChild(b);
      numberButtons.push(b);
    }
  }

  function updateControls(n) {
    numberButtons.forEach(function (b, i) {
      if (i + 1 === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    els.prevBtn.disabled = n === 0;
    els.nextBtn.disabled = n === LAST;
    var b = numberButtons[clamp(n, 1, 10) - 1], box = els.numbers;
    if (box.scrollWidth > box.clientWidth) box.scrollLeft = b.offsetLeft - box.offsetLeft - (box.clientWidth - b.offsetWidth) / 2;
  }

  function parseSceneHash(hash) {
    if (hash === '#end') return LAST;
    var m = /^#a?([1-9]|10)$/i.exec(hash || '');
    return m ? parseInt(m[1], 10) : 0;
  }
  function writeHash(n) {
    var h = n === 0 ? '' : (n === LAST ? '#end' : '#a' + n);
    if (window.location.hash === h) return;
    try { window.history.replaceState(null, '', h || window.location.pathname + window.location.search); }
    catch (err) { /* some pages may refuse: the address just stays as it was */ }
  }

  /* =====================================================================
     Fallback (when Three.js or WebGL is unavailable)
     ===================================================================== */
  function enterFallback(reason) {
    state.fallback = true;
    document.body.classList.add('no-webgl');
    els.fallback.hidden = false;
    els.fallbackTitle.textContent = reason === 'three' ? 'The Three.js library could not be loaded.'
      : (reason === 'webgl' ? 'WebGL is not available in this browser.' : 'The particle figure could not be drawn here.');
    els.fallbackBody.textContent = 'The 3D scenes are switched off, but the text and the narration still work.';
  }
  function hideFallback() {
    els.fallback.hidden = true;
    document.body.classList.remove('no-webgl');
    state.fallback = false;
  }

  /* =====================================================================
     SOUND
     Everything is synthesised with the Web Audio API: no audio files.
     Each scene has a chord and a texture; short cues follow the animation.
     Disease is heard as close, beating dissonance; health as open consonance.
     Browsers only allow audio after a click or key press, so it starts then.
     ===================================================================== */
  var sound = (function () {
    var AC = window.AudioContext || window.webkitAudioContext;
    var DUCKED = 0.34, ducked = false, echo, alt = false, nextChord = 0, nextNote = 0, step = 3;
    var ctx = null, master, bus, wet, analyser, bedGain, bedFilter, roughGain, airGain, airFilter;
    var voices = [], roughOsc = [];
    var on = false, wanted = prefs.music, scene = 1, prevT = 0, prevScene = 0, suspendTimer = 0;

    /* chord in Hz, rough = dissonance, air = breath noise, cut = filter brightness, bed = level */
    var MOOD = {
      1:  { chord: [98, 146.83, 196, 246.94],      rough: 0.0,  air: 0.10, cut: 900,  bed: 1.0 },
      2:  { chord: [110, 164.81, 220, 277.18],     rough: 0.18, air: 0.10, cut: 1000, bed: 0.8 },
      3:  { chord: [98, 146.83, 220, 293.66],      rough: 0.08, air: 0.06, cut: 850,  bed: 0.8 },
      4:  { chord: [130.81, 196, 261.63, 329.63],  rough: 0.05, air: 0.28, cut: 1200, bed: 0.9 },
      5:  { chord: [55, 82.41, 110, 130.81],       rough: 0.22, air: 0.05, cut: 420,  bed: 1.3 },
      6:  { chord: [146.83, 220, 293.66, 440],     rough: 0.0,  air: 0.05, cut: 700,  bed: 0.4 },
      7:  { chord: [110, 164.81, 196, 261.63],     rough: 0.12, air: 0.05, cut: 800,  bed: 0.7 },
      8:  { chord: [130.81, 196, 293.66, 392],     rough: 0.0,  air: 0.08, cut: 1200, bed: 0.8 },
      9:  { chord: [130.81, 196, 329.63, 493.88],  rough: 0.0,  air: 0.18, cut: 1700, bed: 1.1 },
      10: { chord: [65.41, 98, 130.81, 164.81],    rough: 0.0,  air: 0.12, cut: 650,  bed: 0.7 }
    };
    var SCALE = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99, 880];

    /* the bass moves between two roots under the same upper notes, in semitones */
    var BASS = { 1: -3, 2: -3, 3: -3, 4: -3, 5: -3, 6: -3, 7: -4, 8: -3, 9: -3, 10: -3 };
    function target() { return 1.1 * Math.pow(prefs.musicVol / 70, 1.5) * (ducked ? DUCKED : 1); }

    function glide(param, value, seconds) { param.setTargetAtTime(value, ctx.currentTime, seconds); }

    function panner(pan) {
      if (!ctx.createStereoPanner) return ctx.createGain();
      var p = ctx.createStereoPanner();
      p.pan.value = clamp(pan || 0, -1, 1);
      return p;
    }

    function noiseBuffer(seconds, decay) {
      var len = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, len, ctx.sampleRate);
      for (var c = 0; c < 2; c++) {
        var d = b.getChannelData(c);
        for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (decay ? Math.pow(1 - i / len, decay) : 1);
      }
      return b;
    }

    function build() {
      ctx = new AC();
      ctx.onstatechange = function () { paint(); if (running()) { applyMood(0.3); level(); } };
      master = ctx.createGain(); master.gain.value = 0;
      var limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -12; limiter.ratio.value = 8;
      analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
      bus = ctx.createGain();
      wet = ctx.createGain(); wet.gain.value = 0.5;
      var verb = ctx.createConvolver(); verb.buffer = noiseBuffer(2.4, 2.2);
      bus.connect(limiter); bus.connect(verb); verb.connect(wet); wet.connect(limiter);
      limiter.connect(master); master.connect(analyser); analyser.connect(ctx.destination);

      /* a soft echo for the harp notes */
      echo = ctx.createGain(); echo.gain.value = 0.5;
      var line = ctx.createDelay(1.5), back = ctx.createGain(), dull = ctx.createBiquadFilter();
      line.delayTime.value = 0.52; back.gain.value = 0.42; dull.type = 'lowpass'; dull.frequency.value = 1500;
      echo.connect(line); line.connect(dull); dull.connect(back); back.connect(line); dull.connect(bus);

      bedGain = ctx.createGain(); bedGain.gain.value = 0;
      bedFilter = ctx.createBiquadFilter(); bedFilter.type = 'lowpass'; bedFilter.frequency.value = 600;
      bedFilter.connect(bedGain); bedGain.connect(bus);
      roughGain = ctx.createGain(); roughGain.gain.value = 0; roughGain.connect(bus);

      for (var i = 0; i < 4; i++) {
        var pan = panner([-0.3, 0.3, -0.6, 0.6][i]), g = ctx.createGain();
        g.gain.value = [0.085, 0.06, 0.042, 0.026][i];
        g.connect(pan); pan.connect(bedFilter);
        var pair = [];
        for (var k = 0; k < 2; k++) {
          var o = ctx.createOscillator();
          o.type = 'triangle'; o.frequency.value = MOOD[scene].chord[i]; o.detune.value = k ? 4 : -4;
          o.connect(g); o.start(); pair.push(o);
        }
        voices.push(pair);
        /* slow swell, different for every voice, so the bed never sits still */
        var lfo = ctx.createOscillator(), depth = ctx.createGain();
        lfo.frequency.value = 0.06 + i * 0.023; depth.gain.value = g.gain.value * 0.35;
        lfo.connect(depth); depth.connect(g.gain); lfo.start();
      }
      for (var r = 0; r < 2; r++) {
        var ro = ctx.createOscillator(), rf = ctx.createBiquadFilter();
        ro.type = 'sawtooth'; ro.frequency.value = r ? 104 : 98;
        rf.type = 'lowpass'; rf.frequency.value = 480;
        ro.connect(rf); rf.connect(roughGain); ro.start(); roughOsc.push(ro);
      }
      var air = ctx.createBufferSource(); air.buffer = noiseBuffer(4, 0); air.loop = true;
      airFilter = ctx.createBiquadFilter(); airFilter.type = 'bandpass'; airFilter.frequency.value = 520; airFilter.Q.value = 0.8;
      airGain = ctx.createGain(); airGain.gain.value = 0;
      air.connect(airFilter); airFilter.connect(airGain); airGain.connect(bus); air.start();
    }

    /* one short voice; every node is released when its oscillator ends */
    function tone(freq, o) {
      var t = ctx.currentTime + 0.01 + (o.delay || 0), dur = o.dur || 1.6;
      var osc = ctx.createOscillator(), g = ctx.createGain(), p = panner(o.pan);
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.slide || dur));
      if (o.panTo !== undefined && p.pan) {
        p.pan.setValueAtTime(o.pan || 0, t);
        p.pan.linearRampToValueAtTime(o.panTo, t + dur);
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(o.gain || 0.08, t + (o.attack || 0.008));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g); g.connect(p); p.connect(bus); if (o.echo) p.connect(echo);
      osc.start(t); osc.stop(t + dur + 0.05);
      osc.onended = function () { osc.disconnect(); g.disconnect(); p.disconnect(); };
    }

    function bell(freq, gain, pan, delay) {
      tone(freq, { gain: gain, pan: pan, dur: 2.4, delay: delay });
      tone(freq * 2.76, { gain: gain * 0.22, pan: pan, dur: 0.9, delay: delay });
    }
    function chime(freqs, gain, gap) {
      for (var i = 0; i < freqs.length; i++) bell(freqs[i], gain, -0.4 + 0.8 * i / Math.max(1, freqs.length - 1), i * gap);
    }
    function heart(gain, pan) {
      tone(72, { to: 42, slide: 0.12, gain: gain, pan: pan, dur: 0.32 });
      tone(62, { to: 38, slide: 0.12, gain: gain * 0.7, pan: pan, dur: 0.3, delay: 0.26 });
    }

    /* true when a cycle of this period passes the given moment in this frame */
    function hit(a, b, period, at) { return Math.floor((b - at) / period) > Math.floor((a - at) / period); }

    function applyMood(seconds) {
      var m = MOOD[scene], i, root = m.chord[0] * (alt ? Math.pow(2, BASS[scene] / 12) : 1);
      glide(voices[0][0].frequency, root, seconds); glide(voices[0][1].frequency, root, seconds);
      for (i = 1; i < 4; i++) { glide(voices[i][0].frequency, m.chord[i], seconds); glide(voices[i][1].frequency, m.chord[i], seconds); }
      glide(roughOsc[0].frequency, m.chord[0], seconds); glide(roughOsc[1].frequency, m.chord[0] * 1.06, seconds);
      glide(bedFilter.frequency, m.cut, seconds);
      glide(bedGain.gain, m.bed, seconds);
      glide(airGain.gain, m.air * 0.12, seconds);
      glide(airFilter.frequency, 520, seconds);
      glide(roughGain.gain, m.rough * 0.07, seconds);
    }

    /* called once per rendered frame with the scene clock and morph position */
    function tick(n, t, mix, reduced) {
      if (!on || !ctx || ctx.state !== 'running') { prevScene = n; prevT = t; return; }
      var a = (n === prevScene && t >= prevT) ? prevT : t, b = t, i;
      prevScene = n; prevT = t;
      if (reduced !== tick.reduced) { tick.reduced = reduced; applyMood(0.3); }
      var clock = ctx.currentTime;
      if (clock > nextChord) { nextChord = clock + 10; alt = !alt; applyMood(1.4); }
      if (clock > nextNote) {                   /* a wandering harp line from the notes of the chord */
        nextNote = clock + (Math.random() < 0.3 ? 0.9 : 1.8 + Math.random() * 1.6);
        step = clamp(step + Math.floor(Math.random() * 5) - 2, 0, 5);
        var f = MOOD[n].chord[1 + step % 3] * (step > 2 ? 4 : 2);
        while (f > 1050) f /= 2;
        tone(f, { type: 'triangle', gain: n === 5 || n === 10 ? 0.02 : 0.034, attack: 0.012, dur: 2.6, pan: Math.random() - 0.5, echo: true });
      }
      if (reduced) return;                      /* still picture: steady bed only */
      if (n === 1) {                            /* broken figure grates, then resolves as it gathers */
        glide(roughGain.gain, 0.085 * (1 - mix), 0.12);
        glide(bedGain.gain, 0.35 + 0.65 * mix, 0.15);
        if (tick.low && mix > 0.97) { tick.low = false; chime([392, 493.88, 587.33], 0.05, 0.14); }
        if (mix < 0.2) tick.low = true;
      } else if (n === 2) {                     /* light travels the short arc from sickness to health */
        if (hit(a, b, 4.6, 0.25)) tone(277.18, { to: 554.37, slide: 3.9, gain: 0.05, attack: 0.5, dur: 4.2, pan: -0.7, panTo: 0.7 });
        if (hit(a, b, 4.6, 4.2)) chime([554.37, 659.25, 880], 0.04, 0.09);
      } else if (n === 3) {                     /* two notes approach and lock into one chord */
        if (hit(a, b, 6.6, 0.9)) {
          tone(233.08, { to: 293.66, slide: 1.6, gain: 0.055, attack: 0.3, dur: 2.0, pan: -0.8, panTo: 0 });
          tone(392, { to: 293.66, slide: 1.6, gain: 0.05, attack: 0.3, dur: 2.0, pan: 0.8, panTo: 0 });
        }
        if (hit(a, b, 6.6, 2.55)) { chime([293.66, 440, 587.33], 0.06, 0.03); tone(98, { to: 73.4, gain: 0.12, dur: 0.6 }); }
      } else if (n === 5) {                     /* from the surface down to the root */
        for (i = 0; i < 4; i++) {
          if (hit(a, b, 8, 0.8 + i * 1.1)) tone([220, 164.81, 110, 55][i], { type: 'triangle', gain: [0.07, 0.08, 0.11, 0.17][i], dur: 2 + i * 0.6, pan: [-0.4, 0.3, -0.2, 0][i] });
        }
      } else if (n === 6) {                     /* speculation clears, then three plain observations */
        glide(airGain.gain, 0.05 * (1 - clamp(((t % 9.5) - 0.9) / 4.3, 0, 1)) + 0.004, 0.1);
        glide(airFilter.frequency, 420 + 260 * Math.sin(t * 2.3), 0.1);
        for (i = 0; i < 3; i++) if (hit(a, b, 9.5, 5.0 + i * 0.9)) bell([440, 587.33, 739.99][i], 0.055, [-0.5, 0.5, -0.1][i]);
      } else if (n === 7) {                     /* scattered signs, then one chord */
        for (i = 0; i < 9; i++) if (hit(a, b, 12, 0.5 + i * 0.4)) bell(SCALE[(i * 7) % 10], 0.03, ((i * 37) % 17) / 8.5 - 1);
        if (hit(a, b, 12, 4.3)) chime([220, 329.63, 440, 523.25, 659.25], 0.045, 0.02);
      } else if (n === 8) {                     /* each symptom leaves on a rising, fading note */
        var u = t % 11.5;
        for (i = 0; i < 8; i++) if (hit(a, b, 11.5, 1.8 + i * 0.74)) tone(SCALE[i], { to: SCALE[i] * 1.5, gain: 0.05 - i * 0.004, dur: 1.5, pan: Math.sin(i * 2.4) * 0.7 });
        glide(roughGain.gain, 0.035 * clamp(1 - u / 8, 0, 1), 0.2);
      } else if (n === 9) {                     /* an even, interlocking pulse around the body */
        var order = [0, 2, 4, 5, 7, 5, 4, 2];
        for (i = 0; i < 8; i++) if (hit(a, b, 5.6, i * 0.7)) tone(SCALE[order[i]], { gain: 0.042, attack: 0.04, dur: 2.2, pan: Math.sin(i * Math.PI / 4) * 0.8 });
        if (hit(a, b, 1.4, 0.1)) heart(0.1, 0);
      } else if (n === 10) {                    /* left: a dull knock, no answer. right: pulse and breath */
        if (hit(a, b, 8, 0.5)) tone(58, { type: 'triangle', to: 50, gain: 0.16, dur: 0.22, pan: -0.9 });
        for (i = 0; i < 4; i++) if (hit(a, b, 8, 2.4 + i * 1.2)) heart(0.13, 0.7);
        if (hit(a, b, 8, 2.4)) for (i = 0; i < 3; i++) tone([261.63, 329.63, 392][i], { gain: 0.04, attack: 1.4, dur: 5, pan: 0.75 });
      }
    }

    /* a mote glances off the dome in scene 4 */
    function ping(x) {
      if (!on || !ctx || ctx.state !== 'running') return;
      bell(SCALE[4 + Math.floor(Math.random() * 6)] * 2, 0.022, clamp(x / 2.5, -1, 1));
    }

    function setScene(n) {
      scene = n; tick.low = false; alt = false;
      if (ctx) nextChord = ctx.currentTime + 10;
      if (!running()) return;                   /* asleep in a hidden tab: nothing may queue up */
      applyMood(0.7);
      tone(MOOD[n].chord[2], { gain: 0.05, attack: 0.25, dur: 2.2 });
    }

    function paint() {
      els.soundBtn.setAttribute('aria-checked', wanted ? 'true' : 'false');
    }

    /* a refused resume leaves the button reading as off; the next tap tries again */
    function resume() {
      var q = ctx.resume();
      if (q && q.then) q.then(paint, paint);
    }

    function set(next, remember) {
      if (!AC) return;
      if (next && !ctx) { try { build(); } catch (e) { ctx = null; AC = null; els.soundBtn.hidden = true; return; } }
      on = next; wanted = next;
      if (remember) { prefs.music = next; savePrefs(); }
      window.clearTimeout(suspendTimer);
      if (on) {
        resume();
        applyMood(0.5);
        glide(master.gain, target(), 0.35);
      } else if (ctx) {
        glide(master.gain, 0, 0.08);
        suspendTimer = window.setTimeout(function () { if (!on) ctx.suspend(); }, 600);
      }
      paint();
    }

    function running() { return on && !!ctx && ctx.state === 'running'; }
    function toggle() { set(!wanted, true); }
    function level() { if (on && ctx) glide(master.gain, target(), 0.25); }
    function duck(yes) { if (yes !== ducked) { ducked = yes; level(); } }

    /* first real interaction starts the sound, unless it was turned off earlier */
    function firstGesture(e) {
      if (!wanted || (on && ctx && ctx.state === 'running')) return;
      if (e.target && e.target.closest && e.target.closest('#soundBtn')) return;
      if (e.type === 'keydown' && (e.ctrlKey || e.metaKey || e.altKey || /^(m|Tab|Escape|Shift)$/i.test(e.key))) return;
      set(true, false);
    }

    function init() {
      if (!AC) { els.soundBtn.hidden = true; return; }
      els.soundBtn.addEventListener('click', toggle);
      window.addEventListener('pointerup', firstGesture);
      window.addEventListener('keydown', firstGesture);
      document.addEventListener('visibilitychange', function () {
        if (!ctx || !on) return;
        if (document.hidden) ctx.suspend(); else resume();
      });
      paint();
    }

    function probe() {
      if (!ctx) return { on: on, state: 'none', rms: 0, peak: 0 };
      var d = new Float32Array(analyser.fftSize), s = 0, pk = 0;
      analyser.getFloatTimeDomainData(d);
      for (var i = 0; i < d.length; i++) { s += d[i] * d[i]; pk = Math.max(pk, Math.abs(d[i])); }
      return { on: on, state: ctx.state, rms: Math.sqrt(s / d.length), peak: pk };
    }

    return { level: level, duck: duck, init: init, toggle: toggle, setScene: setScene, tick: tick, ping: ping, probe: probe };
  })();

  /* =====================================================================
     NARRATION
     A plain <audio> element, one file per chapter. The voice is never routed
     through Web Audio (browsers mute that for pages opened from disk), so the
     figure reacts to a loudness curve measured beforehand.
     ===================================================================== */
  var player = (function () {
    var audio = new Audio(), ahead = new Audio();
    var playing = false, broken = false, loaded = -1, waited = 0, last = 0, raf = 0, gap = 0, seeking = false, pending = -1, wasVoiced = true;
    var SILENT_SECONDS = 12;
    audio.preload = 'auto'; ahead.preload = 'auto';

    function url(n) { return 'voice/' + (n < 10 ? '0' : '') + n + '.mp3'; }
    function voiced() { return prefs.voice && !broken; }
    function length() { return voiced() ? CHAPTERS[state.scene].dur : SILENT_SECONDS; }
    function now() { return voiced() ? (loaded === state.scene ? (pending >= 0 ? pending : audio.currentTime) : 0) : waited; }
    function speaking() { return playing && voiced() && loaded === state.scene && !audio.paused && !audio.ended; }
    function settings() {
      audio.defaultPlaybackRate = audio.playbackRate = prefs.rate;
      audio.volume = clamp(prefs.voiceVol / 100, 0, 1);
    }

    function load(n) {
      if (loaded === n) return;
      loaded = n; pending = -1; audio.src = url(n); settings();
    }

    function start() {
      window.clearTimeout(gap); gap = 0;
      if (voiced()) {
        load(state.scene);
        if (audio.ended) audio.currentTime = 0;
        settings();
        var q = audio.play();
        if (q && q.catch) q.catch(function (e) { if (e && e.name === 'NotAllowedError') { set(false); els.status.textContent = 'Press Play to continue.'; } });
        if (state.scene < LAST) { var u = url(state.scene + 1); if (ahead.getAttribute('src') !== u) ahead.src = u; }
      } else if (waited >= SILENT_SECONDS) waited = 0;
      last = performance.now();
      if (!raf) raf = window.requestAnimationFrame(loop);
    }

    function set(next) {
      playing = !!next;
      if (playing) { broken = false; start(); }
      else { window.clearTimeout(gap); gap = 0; audio.pause(); }
      paint();
    }

    function finished() {
      if (!playing || gap) return;
      if (!prefs.auto || state.scene === LAST) { set(false); return; }
      gap = window.setTimeout(function () { gap = 0; if (playing) goScene(state.scene + 1); }, 900);
    }

    function loop(t) {
      raf = 0;
      if (!playing) return;
      if (!voiced()) {
        if (!document.hidden) waited += clamp((t - last) / 1000, 0, 0.5);
        if (waited >= SILENT_SECONDS) finished();
      }
      last = t;
      paintClock();
      if (playing) raf = window.requestAnimationFrame(loop);
    }

    function fmt(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + s % 60; }
    function paintClock() {
      var d = length(), t = Math.min(now(), d);
      if (!seeking) els.seek.value = String(Math.round(1000 * t / d));
      els.seek.style.setProperty('--done', (els.seek.value / 10) + '%');
      els.seek.setAttribute('aria-valuetext', fmt(t) + ' of ' + fmt(d));
      els.clock.textContent = fmt(t) + ' / ' + fmt(d);
      var reading = playing && voiced();
      document.body.classList.toggle('is-reading', reading);
      if (reading) followWords(now());
    }
    function paint() {
      els.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      els.playBtn.title = (playing ? 'Pause' : 'Play') + ' (space)';
      els.playBtn.classList.toggle('is-playing', playing);
      els.playLabel.textContent = playing ? 'Pause' : 'Play';
      els.playIcon.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
      els.seek.disabled = !voiced();
      sound.duck(playing && voiced());
      paintClock();
    }

    audio.addEventListener('ended', finished);
    audio.addEventListener('playing', function () { els.status.textContent = ''; });
    audio.addEventListener('loadedmetadata', function () { if (pending >= 0) { audio.currentTime = pending; pending = -1; } });
    /* paused or resumed from a headset, the lock screen or by a phone call */
    audio.addEventListener('pause', function () { if (playing && voiced() && audio.paused && !audio.ended && !gap && loaded === state.scene) set(false); });
    audio.addEventListener('play', function () { if (!playing && !audio.paused) set(true); });
    audio.addEventListener('error', function () {
      if (broken || loaded < 0) return;
      broken = true; loaded = -1; waited = 0;
      els.status.textContent = 'The narration could not be loaded, so this part is shown without it.';
      if (playing) start();
      paint();
    });

    return {
      set: set,
      toggle: function () { set(!playing); },
      playing: function () { return playing; },
      speaking: speaking,
      /* a new chapter is on screen: speak it if the tour is running, otherwise rewind */
      chapter: function () {
        window.clearTimeout(gap); gap = 0; waited = 0; broken = false; pending = -1; seeking = false;
        audio.pause();
        if (loaded === state.scene) audio.currentTime = 0; else loaded = -1;
        if (playing) start();
        paint();
      },
      replay: function () { waited = 0; lit = -2; if (loaded === state.scene) audio.currentTime = 0; set(true); },
      fixedVolume: (function () { var a = new Audio(); a.volume = 0.5; return Math.abs(a.volume - 0.5) > 0.01; })(),
      seek: function (f, done) {
        seeking = !done;
        if (!voiced()) { seeking = false; return; }
        window.clearTimeout(gap); gap = 0;
        load(state.scene);
        var to = Math.min(f * CHAPTERS[state.scene].dur, CHAPTERS[state.scene].dur - 0.1);
        if (audio.readyState < 1) pending = to; else audio.currentTime = to;
        if (done && playing && audio.paused) start();
        paintClock();
      },
      refresh: function () {           /* voice, volume or speed changed */
        settings();
        if (playing) {
          if (!voiced() && wasVoiced) { audio.pause(); waited = 0; }
          if (!gap) start();
        }
        wasVoiced = voiced();
        paint();
      },
      energy: function () {
        if (!speaking()) return 0;
        var e = CHAPTERS[state.scene].env, p = audio.currentTime * 20, i = Math.floor(p);
        var a = e.charCodeAt(i) - 48 || 0, b = e.charCodeAt(i + 1) - 48 || 0;
        return clamp((a + (b - a) * (p - i)) / 9, 0, 1);
      },
      probe: function () {
        return { playing: playing, speaking: speaking(), time: audio.currentTime, src: audio.currentSrc.split('/').pop(),
          rate: audio.playbackRate, volume: audio.volume, broken: broken, lit: lit };
      }
    };
  })();

  /* =====================================================================
     Navigation
     ===================================================================== */
  var engine = null;

  function goScene(n, opts) {
    opts = opts || {};
    n = parseInt(n, 10);
    if (!(n >= 0 && n <= LAST) || n === state.scene) return state.scene;
    state.scene = n;
    els.aphorism.setAttribute('aria-live', opts.initial || player.playing() ? 'off' : 'polite');
    updateText(n, !opts.initial);
    updateControls(n);
    if (!opts.skipHash) writeHash(n);
    sound.setScene(sceneFor(n));
    if (engine) engine.go(sceneFor(n), { initial: !!opts.initial });
    player.chapter();
    return state.scene;
  }

  /* =====================================================================
     Themes and the two option panels
     ===================================================================== */
  function applyTheme(id, instant) {
    var t = THEMES.filter(function (x) { return x.id === id; })[0] || THEMES[0], root = document.documentElement;
    prefs.theme = t.id;
    ['bg', 'glow', 'ink', 'life', 'ill'].forEach(function (k) { root.style.setProperty('--' + k, hexRgb(t[k]).join(', ')); });
    root.style.colorScheme = t.light ? 'light' : 'dark';
    root.classList.toggle('is-light', t.light);
    document.querySelector('meta[name="theme-color"]').content = t.bg;
    Array.prototype.forEach.call(els.themeList.children, function (b) {
      var mine = b.getAttribute('data-id') === t.id;
      b.setAttribute('aria-checked', mine ? 'true' : 'false');
      b.tabIndex = mine ? 0 : -1;
    });
    if (engine) engine.setTheme(t, instant || state.reduced);
  }

  function buildThemes() {
    THEMES.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'swatch';
      b.setAttribute('role', 'radio'); b.setAttribute('data-id', t.id);
      b.style.background = 'radial-gradient(circle at 68% 40%, ' + t.glow + ', ' + t.bg + ' 78%)';
      b.style.color = t.ink;
      b.innerHTML = '<i style="background:' + t.life + '"></i><i style="background:' + t.ill + '"></i><span></span>';
      b.lastChild.textContent = t.name;
      b.addEventListener('click', function () { applyTheme(t.id); savePrefs(); });
      els.themeList.appendChild(b);
    });
    els.themeList.addEventListener('keydown', function (e) {
      var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      var list = Array.prototype.slice.call(els.themeList.children), i = list.indexOf(document.activeElement);
      var b = list[(i + d + list.length) % list.length];
      b.focus(); b.click();
    });
  }

  var closePops = [];
  function popover(btn, pop, focusTarget) {
    function open(yes, refocus) {
      if (yes) closePops.forEach(function (f) { f(); });
      pop.hidden = !yes;
      btn.setAttribute('aria-expanded', yes ? 'true' : 'false');
      if (yes) focusTarget().focus({ preventScroll: true });
      else if (refocus) btn.focus();
    }
    closePops.push(function () { open(false); });
    pop.addEventListener('focusout', function (e) { if (e.relatedTarget && !pop.contains(e.relatedTarget) && e.relatedTarget !== btn) open(false); });
    btn.addEventListener('click', function () { open(pop.hidden); });
    document.addEventListener('pointerdown', function (e) { if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) open(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pop.hidden) open(false, true); });
  }

  function paintOptions() {
    els.voiceBtn.setAttribute('aria-checked', prefs.voice ? 'true' : 'false');
    els.autoBtn.setAttribute('aria-checked', prefs.auto ? 'true' : 'false');
    els.voiceVol.value = prefs.voiceVol; els.musicVol.value = prefs.musicVol;
    [els.voiceVol, els.musicVol].forEach(function (r) { r.style.setProperty('--done', r.value + '%'); });
    Array.prototype.forEach.call(els.rates.children, function (b) {
      b.setAttribute('aria-pressed', parseFloat(b.getAttribute('data-rate')) === prefs.rate ? 'true' : 'false');
    });
  }
  function setPref(k, v) { prefs[k] = v; savePrefs(); paintOptions(); }
  function toggleVoice() { setPref('voice', !prefs.voice); player.refresh(); }

  /* =====================================================================
     THREE.JS ENGINE
     One particle figure, ten compositions, all geometry procedural.
     ===================================================================== */
  var SCENE_LABELS = {
    2: [
      { text: 'Sick state', pos: [-4.0, 0.10, 0.20], tone: 'verm' },
      { text: 'Health', pos: [2.15, 2.58, 0.00], tone: 'turq' }
    ],
    3: [
      { text: 'What is to be cured', pos: [-2.0094, 1.4668, 0.12], tone: 'verm', prio: 2 },
      { text: 'What is curative', pos: [2.0094, 1.4668, 0.12], tone: 'turq', prio: 2 },
      { text: 'Dose', pos: [1.5699, -1.8318, 0.12], tone: 'bone', prio: 1 },
      { text: 'Repetition', pos: [-1.5699, -1.8318, 0.12], tone: 'bone', prio: 1 },
      { text: 'Obstacles to recovery', pos: [-2.5485, 0.1020, 0.12], tone: 'verm', prio: 1 },
      { text: 'Choice of remedy', pos: [2.5485, -0.0620, 0.12], tone: 'turq', prio: 2 }
    ],
    5: [
      { text: 'Exciting cause', pos: [-1.05, -1.98, 0.14], tone: 'verm', prio: 3 },
      { text: 'Fundamental cause (chronic miasm)', pos: [0.28, -4.40, 0.08], tone: 'verm', prio: 3 },
      { text: 'Constitution', pos: [-1.95, 3.05, 0.00], tone: 'turq', prio: 1 },
      { text: 'Character', pos: [-1.95, 2.35, 0.00], tone: 'turq', prio: 1 },
      { text: 'Occupation', pos: [-1.95, 1.65, 0.00], tone: 'bone', prio: 1 },
      { text: 'Mode of living', pos: [-1.95, 0.95, 0.00], tone: 'bone', prio: 1 },
      { text: 'Habits', pos: [1.95, 3.05, 0.00], tone: 'turq', prio: 1 },
      { text: 'Relations', pos: [1.95, 2.35, 0.00], tone: 'turq', prio: 1 },
      { text: 'Age', pos: [1.95, 1.65, 0.00], tone: 'bone', prio: 1 }
    ],
    6: [
      { text: 'Felt by the patient', pos: [-1.00, -1.60, 0.25], tone: 'verm', prio: 2 },
      { text: 'Observed by the physician', pos: [-0.56, 0.92, 0.25], tone: 'turq', prio: 3 },
      { text: 'Noticed by those around', pos: [1.58, 1.48, 0.25], tone: 'bone', prio: 2 }
    ],
    10: [
      { text: 'Material organism alone', pos: [-1.72, -2.64, 0.00], tone: 'bone', prio: 2 },
      { text: 'Animated by the vital principle', pos: [1.72, -2.64, 0.00], tone: 'turq', prio: 2 }
    ]
  };

  var VIEWS = {
    1:  { tx: 0.00, ty: -0.12, hw: 2.35, hh: 2.92 },
    2:  { tx: -0.72, ty: 0.00, hw: 4.45, hh: 2.80 },
    3:  { tx: 0.00, ty: 0.34, hw: 3.55, hh: 3.46 },
    4:  { tx: 0.00, ty: 0.00, hw: 3.20, hh: 2.95 },
    5:  { tx: 0.00, ty: -0.58, hw: 3.65, hh: 4.15 },
    6:  { tx: 0.00, ty: 0.10, hw: 3.45, hh: 3.05 },
    7:  { tx: 0.12, ty: 0.00, hw: 3.82, hh: 2.95 },
    8:  { tx: 0.00, ty: -0.03, hw: 2.45, hh: 2.95 },
    9:  { tx: 0.00, ty: 0.00, hw: 2.85, hh: 2.95 },
    10: { tx: 0.00, ty: 0.02, hw: 3.65, hh: 2.95 }
  };

  function createEngine() {
    if (typeof THREE === 'undefined') throw { code: 'three', message: 'Three.js did not load' };

    /* ---------- WebGL probe ---------- */
    var probeCanvas = document.createElement('canvas');
    var probeGL = null;
    try {
      probeGL = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl') || probeCanvas.getContext('experimental-webgl');
    } catch (probeErr) { probeGL = null; }
    if (!probeGL) throw { code: 'webgl', message: 'WebGL is not available' };

    if (THREE.ColorManagement) THREE.ColorManagement.enabled = false;
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: els.canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance'
      });
    } catch (rendererErr) {
      throw { code: 'webgl', message: rendererErr && rendererErr.message ? rendererErr.message : 'WebGL renderer failed' };
    }
    if ('outputColorSpace' in renderer && THREE.LinearSRGBColorSpace) renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = false;

    var scene3 = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(34, 1, 0.1, 140);
    scene3.add(camera);

    /* =================================================================
       Small maths and palette helpers
       ================================================================= */
    var TAU = Math.PI * 2;
    var backdrop = window.createBackdrop(THREE, { coarse: Math.min(window.innerWidth, window.innerHeight) < 600 });
    var LOOP8 = 11.5;
    var pixelRatio = 1;

    var PAL = {
      bone: [0.953, 0.906, 0.855],
      turq: [0.561, 0.878, 0.831],
      verm: [1.000, 0.310, 0.212],
      ground: [0.124, 0.118, 0.111]
    };
    var HEX = { bone: 0xf3e7da, turq: 0x8fe0d4, verm: 0xff4f36 };

    /* Every colour in the scenes is a mix of three base colours: bone, turq, verm. One matrix turns that
       mix into the colours of the chosen theme, so scenes and shaders never need to know about themes.
       Dark themes add light; light themes lay ink, where a dim colour becomes a thin wash. */
    var skin = { uMap: { value: new THREE.Matrix3() }, uLight: { value: 0 } };
    var skinFrom = new THREE.Matrix3(), skinTo = new THREE.Matrix3(), skinT = 1, skinLight = false, skinMats = [];
    var baseInverse = new THREE.Matrix3().set(PAL.bone[0], PAL.turq[0], PAL.verm[0], PAL.bone[1], PAL.turq[1], PAL.verm[1], PAL.bone[2], PAL.turq[2], PAL.verm[2]).invert();
    var SKIN_GLSL = [
      'uniform mat3 uMap; uniform float uLight;',
      'vec4 skinned(vec3 c, float a) {',
      '  if (uLight < 0.5) return vec4(max(uMap * c, 0.0) * a, a);',
      '  float k = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);',
      '  a = min(1.0, a * k * 1.25);',
      '  return vec4(clamp(uMap * (c / max(k, 0.001)), 0.0, 1.0) * a, a);',
      '}'].join('\n') + '\n';
    function applyBlend(m) {
      m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation;
      m.blendSrc = m.blendSrcAlpha = THREE.OneFactor;
      m.blendDst = m.blendDstAlpha = skinLight ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor;
    }
    function skinMat(m) {
      if (skinMats.indexOf(m) >= 0) return;
      skinMats.push(m); applyBlend(m);
      if (m.isShaderMaterial) return;
      m.onBeforeCompile = function (sh) {
        sh.uniforms.uMap = skin.uMap; sh.uniforms.uLight = skin.uLight;
        sh.fragmentShader = SKIN_GLSL + sh.fragmentShader.replace('#include <premultiplied_alpha_fragment>', 'gl_FragColor = skinned(gl_FragColor.rgb, gl_FragColor.a);');
      };
      m.customProgramCacheKey = function () { return 'organon-skin'; };
    }
    function setLight(light) {
      skinLight = light; skin.uLight.value = light ? 1 : 0;
      skinMats.forEach(applyBlend);
    }
    function setTheme(t, instant) {
      function c(h) { return hexRgb(h).map(function (v) { return v / 255; }); }
      var a = c(t.ink), b = c(t.life), v = c(t.ill);
      skinFrom.copy(skin.uMap.value);
      skinTo.set(a[0], b[0], v[0], a[1], b[1], v[1], a[2], b[2], v[2]).multiply(baseInverse);
      skinT = instant ? 1 : 0;
      es.light = t.light;
      if (instant) { skin.uMap.value.copy(skinTo); setLight(t.light); }
      backdrop.setTheme(t.id, instant);
    }
    function stepTheme(dt) {
      if (skinT >= 1) return;
      skinT = Math.min(1, skinT + dt / 0.7);
      for (var i = 0; i < 9; i++) skin.uMap.value.elements[i] = skinFrom.elements[i] + (skinTo.elements[i] - skinFrom.elements[i]) * skinT;
      if (skinT > 0.5 && skinLight !== es.light) setLight(es.light);
    }

    function mul3(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }
    function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
    function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function fract(x) { return x - Math.floor(x); }
    function hashJS(n) { return fract(Math.sin(n * 127.1) * 43758.5453123); }
    function v3(a) { return new THREE.Vector3(a[0], a[1], a[2]); }

    function mulberry32(a) {
      return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        var t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    /* rotation: X, then Y, then Z */
    function rotVec(v, rot) {
      var x = v[0], y = v[1], z = v[2], c, s, t;
      c = Math.cos(rot[0]); s = Math.sin(rot[0]);
      t = y * c - z * s; z = y * s + z * c; y = t;
      c = Math.cos(rot[1]); s = Math.sin(rot[1]);
      t = x * c + z * s; z = -x * s + z * c; x = t;
      c = Math.cos(rot[2]); s = Math.sin(rot[2]);
      t = x * c - y * s; y = x * s + y * c; x = t;
      return [x, y, z];
    }

    /* =================================================================
       The particle figure: sampled volumes/surfaces of ellipsoids and
       tapered capsules for every major part of a standing body.
       ================================================================= */
    var REGION_COUNTS = [
      720, 190, 1720, 860,            /* head, neck, ribcage, pelvis */
      510, 510, 460, 460, 240, 240,   /* upper arms, lower arms, hands */
      700, 700, 560, 560, 285, 285    /* thighs, shins, feet */
    ];
    var N = 0;
    for (var rc = 0; rc < REGION_COUNTS.length; rc++) N += REGION_COUNTS[rc];

    var UPRIGHT = [
      { type: 'ellipsoid', c: [0, 1.95, 0], r: [0.31, 0.385, 0.33], rot: [0, 0, 0], shell: 0.86 },
      { type: 'capsule', p0: [0, 1.47, 0], p1: [0, 1.65, 0], r0: 0.135, r1: 0.12, shell: 0.70 },
      { type: 'ellipsoid', c: [0, 0.93, 0], r: [0.60, 0.62, 0.335], rot: [0, 0, 0], shell: 0.64 },
      { type: 'ellipsoid', c: [0, 0.17, 0], r: [0.48, 0.365, 0.33], rot: [0, 0, 0], shell: 0.66 },
      { type: 'arm', sc: [-0.615, 1.335, 0], sr: [0.19, 0.185, 0.205], p0: [-0.64, 1.31, 0.0], p1: [-0.915, 0.48, 0.03], r0: 0.20, r1: 0.15, shoulderShare: 0.34, shell: 0.70 },
      { type: 'arm', sc: [0.615, 1.335, 0], sr: [0.19, 0.185, 0.205], p0: [0.64, 1.31, 0.0], p1: [0.915, 0.48, 0.03], r0: 0.20, r1: 0.15, shoulderShare: 0.34, shell: 0.70 },
      { type: 'capsule', p0: [-0.915, 0.48, 0.03], p1: [-1.055, -0.35, 0.10], r0: 0.15, r1: 0.098, shell: 0.72 },
      { type: 'capsule', p0: [0.915, 0.48, 0.03], p1: [1.055, -0.35, 0.10], r0: 0.15, r1: 0.098, shell: 0.72 },
      { type: 'ellipsoid', c: [-1.085, -0.55, 0.14], r: [0.105, 0.205, 0.078], rot: [0.08, 0, -0.12], shell: 0.78 },
      { type: 'ellipsoid', c: [1.085, -0.55, 0.14], r: [0.105, 0.205, 0.078], rot: [0.08, 0, 0.12], shell: 0.78 },
      { type: 'capsule', p0: [-0.255, -0.10, 0.0], p1: [-0.295, -1.12, 0.035], r0: 0.27, r1: 0.185, shell: 0.68 },
      { type: 'capsule', p0: [0.255, -0.10, 0.0], p1: [0.295, -1.12, 0.035], r0: 0.27, r1: 0.185, shell: 0.68 },
      { type: 'capsule', p0: [-0.295, -1.12, 0.035], p1: [-0.305, -2.07, 0.0], r0: 0.175, r1: 0.103, shell: 0.70 },
      { type: 'capsule', p0: [0.295, -1.12, 0.035], p1: [0.305, -2.07, 0.0], r0: 0.175, r1: 0.103, shell: 0.70 },
      { type: 'ellipsoid', c: [-0.305, -2.205, 0.15], r: [0.145, 0.10, 0.315], rot: [0.05, -0.16, 0], shell: 0.74 },
      { type: 'ellipsoid', c: [0.305, -2.205, 0.15], r: [0.145, 0.10, 0.315], rot: [0.05, 0.16, 0], shell: 0.74 }
    ];

    /* collapsed, kneeling-forward pose used only as the "from" state of scene 1 */
    var SLUMPED = [
      { type: 'ellipsoid', c: [0.10, -0.20, 0.67], r: [0.31, 0.37, 0.32], rot: [0.45, 0.10, 0.25], shell: 0.86 },
      { type: 'capsule', p0: [0.03, -0.64, 0.48], p1: [0.07, -0.48, 0.60], r0: 0.13, r1: 0.12, shell: 0.70 },
      { type: 'ellipsoid', c: [0.10, -1.12, 0.20], r: [0.55, 0.57, 0.34], rot: [0.62, 0, 0.18], shell: 0.64 },
      { type: 'ellipsoid', c: [0, -1.72, 0.02], r: [0.48, 0.35, 0.36], rot: [0.15, 0, 0.05], shell: 0.66 },
      { type: 'arm', sc: [-0.46, -0.97, 0.47], sr: [0.215, 0.22, 0.215], p0: [-0.52, -1.04, 0.46], p1: [-0.88, -1.60, 0.50], r0: 0.195, r1: 0.15, shoulderShare: 0.34, shell: 0.70 },
      { type: 'arm', sc: [0.58, -0.93, 0.39], sr: [0.215, 0.22, 0.215], p0: [0.58, -1.00, 0.40], p1: [0.94, -1.50, 0.46], r0: 0.195, r1: 0.15, shoulderShare: 0.34, shell: 0.70 },
      { type: 'capsule', p0: [-0.88, -1.60, 0.50], p1: [-0.92, -2.12, 0.62], r0: 0.15, r1: 0.098, shell: 0.72 },
      { type: 'capsule', p0: [0.94, -1.50, 0.46], p1: [0.82, -2.00, 0.78], r0: 0.15, r1: 0.098, shell: 0.72 },
      { type: 'ellipsoid', c: [-0.92, -2.25, 0.66], r: [0.11, 0.19, 0.075], rot: [0.10, 0, -0.05], shell: 0.78 },
      { type: 'ellipsoid', c: [0.78, -2.12, 0.88], r: [0.11, 0.19, 0.075], rot: [0.50, 0.20, 0.15], shell: 0.78 },
      { type: 'capsule', p0: [-0.25, -1.72, 0.05], p1: [-0.38, -2.00, 0.42], r0: 0.26, r1: 0.18, shell: 0.68 },
      { type: 'capsule', p0: [0.25, -1.72, 0.05], p1: [0.36, -2.02, 0.42], r0: 0.26, r1: 0.18, shell: 0.68 },
      { type: 'capsule', p0: [-0.38, -2.00, 0.42], p1: [-0.36, -2.12, -0.24], r0: 0.17, r1: 0.10, shell: 0.70 },
      { type: 'capsule', p0: [0.36, -2.02, 0.42], p1: [0.32, -2.14, -0.22], r0: 0.17, r1: 0.10, shell: 0.70 },
      { type: 'ellipsoid', c: [-0.38, -2.19, -0.48], r: [0.145, 0.09, 0.27], rot: [0.10, -0.20, 0], shell: 0.74 },
      { type: 'ellipsoid', c: [0.32, -2.21, -0.48], r: [0.145, 0.09, 0.27], rot: [0.10, 0.20, 0], shell: 0.74 }
    ];

    function sampleEllipsoid(spec, count, rng, out, start) {
      var shell = spec.shell === undefined ? 0.72 : spec.shell;
      for (var k = 0; k < count; k++) {
        var p = start + k;
        var z = 2 * rng() - 1;
        var ang = rng() * TAU;
        var rr = Math.sqrt(Math.max(0, 1 - z * z));
        var ux = rr * Math.cos(ang), uy = rr * Math.sin(ang), uz = z;
        var rad = rng() < shell ? (0.86 + 0.14 * rng()) : Math.cbrt(rng()) * 0.86;
        var x = ux * spec.r[0] * rad, y = uy * spec.r[1] * rad, zz = uz * spec.r[2] * rad;
        if (spec.rot) { var rv = rotVec([x, y, zz], spec.rot); x = rv[0]; y = rv[1]; zz = rv[2]; }
        out[p * 3] = spec.c[0] + x;
        out[p * 3 + 1] = spec.c[1] + y;
        out[p * 3 + 2] = spec.c[2] + zz;
      }
    }

    function sampleCapsule(spec, count, rng, out, start) {
      var ax = spec.p1[0] - spec.p0[0], ay = spec.p1[1] - spec.p0[1], az = spec.p1[2] - spec.p0[2];
      var len = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
      ax /= len; ay /= len; az /= len;
      var ux, uy, uz;
      if (Math.abs(az) < 0.9) { ux = ay; uy = -ax; uz = 0; }
      else { ux = 0; uy = az; uz = -ay; }
      var ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;
      var vx = ay * uz - az * uy, vy = az * ux - ax * uz, vz = ax * uy - ay * ux;
      var shell = spec.shell === undefined ? 0.72 : spec.shell;
      for (var k = 0; k < count; k++) {
        var p = start + k;
        var t = rng();
        var rad = spec.r0 + (spec.r1 - spec.r0) * t;
        var rf = rng() < shell ? (0.85 + 0.15 * rng()) : Math.cbrt(rng()) * 0.85;
        var phi = rng() * TAU;
        var c = Math.cos(phi) * rad * rf, s = Math.sin(phi) * rad * rf;
        out[p * 3] = spec.p0[0] + (spec.p1[0] - spec.p0[0]) * t + ux * c + vx * s;
        out[p * 3 + 1] = spec.p0[1] + (spec.p1[1] - spec.p0[1]) * t + uy * c + vy * s;
        out[p * 3 + 2] = spec.p0[2] + (spec.p1[2] - spec.p0[2]) * t + uz * c + vz * s;
      }
    }

    function sampleRegion(spec, count, rng, out, start) {
      if (spec.type === 'ellipsoid') {
        sampleEllipsoid(spec, count, rng, out, start);
      } else if (spec.type === 'capsule') {
        sampleCapsule(spec, count, rng, out, start);
      } else if (spec.type === 'arm') {
        var nShoulder = Math.round(count * (spec.shoulderShare || 0.32));
        sampleEllipsoid({ c: spec.sc, r: spec.sr, rot: spec.srot, shell: spec.shell || 0.70 }, nShoulder, rng, out, start);
        sampleCapsule({ p0: spec.p0, p1: spec.p1, r0: spec.r0, r1: spec.r1, shell: spec.shell || 0.72 }, count - nShoulder, rng, out, start + nShoulder);
      }
    }

    function buildFigurePositions(pose, rng) {
      var out = new Float32Array(N * 3);
      var start = 0;
      for (var i = 0; i < pose.length; i++) {
        sampleRegion(pose[i], REGION_COUNTS[i], rng, out, start);
        start += REGION_COUNTS[i];
      }
      return out;
    }

    var BASE = buildFigurePositions(UPRIGHT, mulberry32(0x51A7E1));
    var SLUMP_BASE = buildFigurePositions(SLUMPED, mulberry32(0x51A7E2));

    var seeds = new Float32Array(N);
    var rnd2 = new Float32Array(N);
    var rnd3 = new Float32Array(N);
    (function () {
      var r = mulberry32(0x5EED5EED);
      for (var i = 0; i < N; i++) {
        seeds[i] = r();
        rnd2[i] = r();
        rnd3[i] = r();
      }
    })();

    function healthColor(i, turqRatio, brightness) {
      var base = seeds[i] < turqRatio ? PAL.turq : PAL.bone;
      var b = brightness * (0.55 + 0.45 * rnd2[i]);
      return [base[0] * b, base[1] * b, base[2] * b];
    }
    function healthSize(i, mul) { return (2.7 + rnd3[i] * 1.25) * (mul || 1); }

    /* =================================================================
       Target states for the particle figure, one per scene
       ================================================================= */
    function makeHealthy(ox, oy, turqRatio, brightness, sizeMul) {
      var pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
      for (var i = 0; i < N; i++) {
        var j = i * 3;
        pos[j] = BASE[j] + ox; pos[j + 1] = BASE[j + 1] + oy; pos[j + 2] = BASE[j + 2];
        var c = healthColor(i, turqRatio, brightness);
        col[j] = c[0]; col[j + 1] = c[1]; col[j + 2] = c[2];
        size[i] = healthSize(i, sizeMul);
      }
      return { pos: pos, col: col, size: size };
    }

    function buildSlumpedState() {
      var pos = new Float32Array(SLUMP_BASE);
      var col = new Float32Array(N * 3), size = new Float32Array(N);
      for (var i = 0; i < N; i++) {
        var j = i * 3, s = seeds[i], c;
        if (s > 0.89) {
          /* broken-off, scattered vermilion fragments around the collapsed figure */
          var h1 = hashJS(i * 0.731 + 1.3), h2 = hashJS(i * 1.137 + 2.7), h3 = hashJS(i * 0.419 + 5.1), h4 = hashJS(i * 0.917 + 7.3);
          var a = h1 * TAU, rad = 0.95 + h2 * 1.35;
          pos[j] = Math.cos(a) * rad * 0.94;
          pos[j + 1] = -2.46 + h3 * 2.35 + 0.22 * (h4 - 0.5);
          pos[j + 2] = 0.05 + Math.sin(a) * rad * 0.48 + (h4 - 0.5) * 0.46;
          c = h1 < 0.74 ? mul3(PAL.verm, 0.62 + 0.38 * h4) : mul3(PAL.bone, 0.34 + 0.22 * h4);
          size[i] = 2.2 + 2.4 * h2;
        } else {
          var hb = hashJS(i * 0.517 + 3.1);
          if (s > 0.835) c = mul3(PAL.verm, 0.50 + 0.35 * hb);
          else c = mul3(s > 0.42 ? PAL.bone : PAL.turq, 0.38 + 0.28 * hb);
          size[i] = 2.35 + 1.05 * hb;
        }
        col[j] = c[0]; col[j + 1] = c[1]; col[j + 2] = c[2];
      }
      return { pos: pos, col: col, size: size };
    }

    var scatterIndexList = [];
    function scatterIndex(k) { return (k * 331 + 137) % N; }
    for (var si = 0; si < 26; si++) scatterIndexList.push(scatterIndex(si));

    var S6_MARKERS = [
      [-0.22, 1.62, 0.24], [0.24, 1.42, 0.26], [-0.42, 0.90, 0.22], [0.22, 0.35, 0.33],
      [0.98, -0.18, 0.18], [-1.02, -0.92, 0.14], [-0.25, -0.95, 0.20], [0.34, -1.65, 0.12],
      [-0.06, 0.02, 0.33], [0.38, -2.15, 0.26], [0.54, 1.28, 0.16]
    ];

    var targetCache = {};
    var slumpedCache = null;

    function getSlumped() {
      if (!slumpedCache) slumpedCache = buildSlumpedState();
      return slumpedCache;
    }

    function getTarget(n) {
      if (targetCache[n]) return targetCache[n];
      var t = null, i, j, k;
      if (n === 1) {
        t = makeHealthy(0, 0, 0.30, 0.95, 1.0);
      } else if (n === 2) {
        t = makeHealthy(2.15, -0.05, 0.36, 0.96, 1.0);
      } else if (n === 3) {
        t = makeHealthy(0, -0.04, 0.32, 0.87, 0.98);
      } else if (n === 4) {
        t = makeHealthy(0, -0.03, 0.50, 0.93, 1.0);
      } else if (n === 5) {
        t = makeHealthy(0, 1.06, 0.30, 0.90, 0.98);
      } else if (n === 6) {
        /* dim body, only surface changes glow vermilion */
        t = makeHealthy(0.35, -0.35, 0.08, 0.58, 0.95);
        for (i = 0; i < N; i++) {
          j = i * 3;
          var hit = false;
          for (k = 0; k < S6_MARKERS.length; k++) {
            var m = S6_MARKERS[k];
            var dx = BASE[j] - m[0], dy = BASE[j + 1] - m[1], dz = BASE[j + 2] - m[2];
            if (dx * dx + dy * dy + dz * dz < 0.18 * 0.18) { hit = true; break; }
          }
          if (hit) {
            var kk = 0.78 + 0.22 * rnd2[i];
            t.col[j] = PAL.verm[0] * kk; t.col[j + 1] = PAL.verm[1] * kk; t.col[j + 2] = PAL.verm[2] * kk;
            t.size[i] = 4.5 + 1.3 * rnd2[i];
          }
        }
      } else if (n === 7) {
        t = makeHealthy(-2.20, 0.0, 0.28, 0.92, 1.0);
        /* symptom points on the figure: the same places from which the constellation stars lift */
        for (k = 0; k < scatterIndexList.length; k++) {
          var idx = scatterIndexList[k];
          var jj = idx * 3;
          t.col[jj] = PAL.verm[0] * 0.94; t.col[jj + 1] = PAL.verm[1] * 0.94; t.col[jj + 2] = PAL.verm[2] * 0.94;
          t.size[idx] = 5.3;
          var mx = BASE[jj], my = BASE[jj + 1], mz = BASE[jj + 2];
          for (i = 0; i < N; i++) {
            if (i === idx) continue;
            var j2 = i * 3;
            var ax = BASE[j2] - mx, ay2 = BASE[j2 + 1] - my, az2 = BASE[j2 + 2] - mz;
            if (ax * ax + ay2 * ay2 + az2 * az2 < 0.075 * 0.075) {
              t.col[j2] = PAL.verm[0] * 0.82; t.col[j2 + 1] = PAL.verm[1] * 0.82; t.col[j2 + 2] = PAL.verm[2] * 0.82;
              t.size[i] = 4.9;
            }
          }
        }
      } else if (n === 8) {
        t = makeHealthy(0, 0, 0.45, 0.95, 1.0);
        for (i = 0; i < N; i++) {
          if (seeds[i] > 0.955) {
            j = i * 3;
            var s8 = 0.75 + 0.25 * rnd2[i];
            t.col[j] = PAL.verm[0] * s8; t.col[j + 1] = PAL.verm[1] * s8; t.col[j + 2] = PAL.verm[2] * s8;
            t.size[i] = 4.8 + 1.4 * rnd2[i];
            t.pos[j] += (hashJS(i * 0.37 + 0.11) - 0.5) * 0.045;
            t.pos[j + 1] += (hashJS(i * 0.73 + 0.53) - 0.5) * 0.045;
            t.pos[j + 2] += (hashJS(i * 0.29 + 0.97) - 0.5) * 0.045;
          }
        }
      } else if (n === 9) {
        t = makeHealthy(0, 0, 0.58, 0.98, 1.04);
      } else if (n === 10) {
        t = makeHealthy(1.72, -0.02, 0.55, 1.0, 1.0);
      }
      targetCache[n] = t;
      return t;
    }

    /* =================================================================
       GPU morph buffers: aFrom / aTo + colour and size morph pairs
       ================================================================= */
    var buf = {
      posFrom: new Float32Array(N * 3), posTo: new Float32Array(N * 3),
      colFrom: new Float32Array(N * 3), colTo: new Float32Array(N * 3),
      sizeFrom: new Float32Array(N), sizeTo: new Float32Array(N)
    };
    var attrFrom = new THREE.BufferAttribute(buf.posFrom, 3).setUsage(THREE.DynamicDrawUsage);
    var attrTo = new THREE.BufferAttribute(buf.posTo, 3).setUsage(THREE.DynamicDrawUsage);
    var attrColFrom = new THREE.BufferAttribute(buf.colFrom, 3).setUsage(THREE.DynamicDrawUsage);
    var attrColTo = new THREE.BufferAttribute(buf.colTo, 3).setUsage(THREE.DynamicDrawUsage);
    var attrSizeFrom = new THREE.BufferAttribute(buf.sizeFrom, 1).setUsage(THREE.DynamicDrawUsage);
    var attrSizeTo = new THREE.BufferAttribute(buf.sizeTo, 1).setUsage(THREE.DynamicDrawUsage);

    var figGeo = new THREE.BufferGeometry();
    figGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BASE), 3));
    figGeo.setAttribute('aFrom', attrFrom);
    figGeo.setAttribute('aTo', attrTo);
    figGeo.setAttribute('aColorFrom', attrColFrom);
    figGeo.setAttribute('aColorTo', attrColTo);
    figGeo.setAttribute('aSizeFrom', attrSizeFrom);
    figGeo.setAttribute('aSizeTo', attrSizeTo);
    figGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    var PARTICLE_VERT = [
      'attribute vec3 aFrom;',
      'attribute vec3 aTo;',
      'attribute vec3 aColorFrom;',
      'attribute vec3 aColorTo;',
      'attribute float aSizeFrom;',
      'attribute float aSizeTo;',
      'attribute float aSeed;',
      'uniform float uMix;',
      'uniform float uTime;',
      'uniform float uPixelRatio;',
      'uniform float uCamDist;',
      'uniform float uSizeScale;',
      'uniform float uOpacity;',
      'uniform float uLift;',
      'uniform float uEnergy;',
      'uniform vec3 uPtr;',
      'varying vec3 vColor;',
      'varying float vAlpha;',
      'float h11(float n) { return fract(sin(n * 127.1) * 43758.5453123); }',
      'void main() {',
      '  vec3 pos = mix(aFrom, aTo, uMix);',
      '  vec3 col = mix(aColorFrom, aColorTo, uMix);',
      '  float size = mix(aSizeFrom, aSizeTo, uMix);',
      '  float seed = aSeed;',
      '  vec2 away = pos.xy - uPtr.xy;',
      '  float push = exp(-dot(away, away) * 5.0) * uPtr.z;',
      '  pos.xy += normalize(away + 0.0001) * push * (0.10 + 0.16 * seed);',
      '  pos.z += push * 0.35 * (seed - 0.3);',
      '  size *= 1.0 + uEnergy * 0.22 * fract(seed * 7.13) + push * 0.4;',
      '  col *= 1.0 + uEnergy * 0.30;',
      '  float tt = uTime;',
      '  float breath = sin(tt * 1.1 + seed * 6.2831) * 0.5 + 0.5;',
      '  pos += vec3(sin(tt * 0.61 + seed * 21.0), cos(tt * 0.53 + seed * 17.0), sin(tt * 0.47 + seed * 13.0)) * (0.004 + 0.0035 * breath);',
      '  pos.x *= 1.0 + 0.0045 * sin(tt * 1.1 + 0.6);',
      '  pos.z *= 1.0 + 0.0065 * sin(tt * 1.1 + 0.6);',
      '  float sym = smoothstep(0.10, 0.32, aColorTo.r - max(aColorTo.g, aColorTo.b)) * uLift;',
      '  if (sym > 0.001) {',
      '    float t0 = 1.6 + h11(seed + 1.7) * 5.2;',
      '    float lt = clamp((tt - t0) / 1.65, 0.0, 1.0);',
      '    float le = lt * lt * (3.0 - 2.0 * lt);',
      '    vec3 dr = vec3((h11(seed * 3.1 + 0.2) - 0.5) * 1.55, 0.6 + h11(seed * 5.7 + 0.9) * 1.55, (h11(seed * 7.3 + 0.4) - 0.5) * 1.0);',
      '    pos += dr * le * sym;',
      '    pos.x += sin(lt * 5.0 + seed * 30.0) * 0.08 * lt * sym;',
      '    float sizeFade = 1.0 - smoothstep(0.42, 1.0, lt);',
      '    size *= mix(1.0, sizeFade, sym);',
      '    col = mix(col, vec3(1.0, 0.42, 0.28), 0.35 * lt * sym);',
      '    col *= 1.0 + 0.25 * sin(lt * 3.14159) * sym;',
      '  }',
      '  float alpha = 0.86 + 0.14 * sin(tt * 1.7 + seed * 40.0);',
      '  if (sym > 0.001) {',
      '    float t0b = 1.6 + h11(seed + 1.7) * 5.2;',
      '    float ltb = clamp((tt - t0b) / 1.65, 0.0, 1.0);',
      '    alpha *= mix(1.0, 1.0 - smoothstep(0.50, 1.0, ltb), sym);',
      '    alpha *= mix(1.0, smoothstep(0.0, 0.7, tt), sym);',
      '  }',
      '  alpha *= uOpacity;',
      '  col *= 0.92 + 0.16 * breath;',
      '  vec4 mv = modelViewMatrix * vec4(pos, 1.0);',
      '  gl_Position = projectionMatrix * mv;',
      '  gl_PointSize = max(1.0, size * uPixelRatio * uSizeScale * (uCamDist / max(1.0, -mv.z)));',
      '  gl_PointSize = min(gl_PointSize, 72.0 * uPixelRatio);',
      '  vColor = col;',
      '  vAlpha = alpha;',
      '}'
    ].join('\n');

    var PARTICLE_FRAG = [
      SKIN_GLSL,
      'varying vec3 vColor;',
      'varying float vAlpha;',
      'void main() {',
      '  vec2 c = gl_PointCoord - 0.5;',
      '  float d = dot(c, c) * 4.0;',
      '  if (d > 1.0) discard;',
      '  float core = exp(-d * 5.5);',
      '  float halo = (1.0 - d);',
      '  halo *= halo;',
      '  float a = (core * 0.95 + halo * 0.16) * vAlpha;',
      '  gl_FragColor = skinned(vColor, a);',
      '}'
    ].join('\n');

    var particleMat = new THREE.ShaderMaterial({
      uniforms: {
        uMix: { value: 1 },
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uCamDist: { value: 12 },
        uSizeScale: { value: 1.2 },
        uOpacity: { value: 1.0 },
        uLift: { value: 0.0 }, uEnergy: { value: 0.0 }, uPtr: { value: new THREE.Vector3(0, 0, 0) },
        uMap: skin.uMap, uLight: skin.uLight
      },
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneFactor
    });

    var figurePoints = new THREE.Points(figGeo, particleMat);
    figurePoints.frustumCulled = false;
    scene3.add(figurePoints);
    skinMat(particleMat);

    /* the same points drawn again, large and faint: a glow that swells with the voice */
    var haloUniforms = {};
    for (var hk in particleMat.uniforms) haloUniforms[hk] = particleMat.uniforms[hk];
    haloUniforms.uSizeScale = { value: 5.0 }; haloUniforms.uOpacity = { value: 0.05 };
    var haloMat = new THREE.ShaderMaterial({
      uniforms: haloUniforms, vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG,
      transparent: true, depthTest: false, depthWrite: false
    });
    var haloPoints = new THREE.Points(figGeo, haloMat);
    haloPoints.frustumCulled = false; haloPoints.renderOrder = -1;
    scene3.add(haloPoints);
    skinMat(haloMat);

    function markAttrsDirty() {
      attrFrom.needsUpdate = true; attrTo.needsUpdate = true;
      attrColFrom.needsUpdate = true; attrColTo.needsUpdate = true;
      attrSizeFrom.needsUpdate = true; attrSizeTo.needsUpdate = true;
    }

    function writeFromTo(a, b) {
      buf.posFrom.set(a.pos); buf.posTo.set(b.pos);
      buf.colFrom.set(a.col); buf.colTo.set(b.col);
      buf.sizeFrom.set(a.size); buf.sizeTo.set(b.size);
    }

    function captureCurrentToFrom(curMix, sceneId, sceneT, liftOn) {
      var m = curMix;
      var pf = buf.posFrom, pt = buf.posTo, cf = buf.colFrom, ct = buf.colTo, sf = buf.sizeFrom, st = buf.sizeTo;
      var doLift = !!liftOn && sceneId === 8 && sceneT !== null;
      var tNow = doLift ? (sceneT % LOOP8) : 0;
      var i, j;
      for (i = 0; i < N; i++) {
        j = i * 3;
        var x = pf[j] + (pt[j] - pf[j]) * m;
        var y = pf[j + 1] + (pt[j + 1] - pf[j + 1]) * m;
        var z = pf[j + 2] + (pt[j + 2] - pf[j + 2]) * m;
        var r = cf[j] + (ct[j] - cf[j]) * m;
        var g = cf[j + 1] + (ct[j + 1] - cf[j + 1]) * m;
        var b = cf[j + 2] + (ct[j + 2] - cf[j + 2]) * m;
        var sz = sf[i] + (st[i] - sf[i]) * m;
        if (doLift) {
          var dr = ct[j] - Math.max(ct[j + 1], ct[j + 2]);
          if (dr > 0.10) {
            var sym = smooth(0.10, 0.32, dr);
            var seed = seeds[i];
            var t0 = 1.6 + hashJS(seed + 1.7) * 5.2;
            var lt = clamp((tNow - t0) / 1.65, 0, 1);
            var le = lt * lt * (3 - 2 * lt);
            x += ((hashJS(seed * 3.1 + 0.2) - 0.5) * 1.55) * le * sym;
            y += (0.6 + hashJS(seed * 5.7 + 0.9) * 1.55) * le * sym;
            z += ((hashJS(seed * 7.3 + 0.4) - 0.5) * 1.0) * le * sym;
            x += Math.sin(lt * 5.0 + seed * 30.0) * 0.08 * lt * sym;
            sz *= 1 + ((1 - smooth(0.42, 1.0, lt)) - 1) * sym;
            var warm = 0.35 * lt * sym;
            r += (1.0 - r) * warm; g += (0.42 - g) * warm; b += (0.28 - b) * warm;
            /* additive blending: black is invisible, so faded symptoms stay gone during the exit */
            var seen = 1 + ((1 - smooth(0.50, 1.0, lt)) * smooth(0, 0.7, tNow) - 1) * sym;
            r *= seen; g *= seen; b *= seen;
          }
        }
        pf[j] = x; pf[j + 1] = y; pf[j + 2] = z;
        cf[j] = r; cf[j + 1] = g; cf[j + 2] = b;
        sf[i] = sz;
      }
    }

    /* =================================================================
       Extras: shared materials and helpers
       ================================================================= */
    function makeExtraGlowMaterial(baseOpacity) {
      var mat = new THREE.ShaderMaterial({
        uniforms: {
          uPixelRatio: { value: pixelRatio },
          uCamDist: { value: 12 },
          uSizeScale: { value: 1.0 },
          uOpacity: { value: baseOpacity }, uMap: skin.uMap, uLight: skin.uLight
        },
        vertexShader: [
          'attribute vec3 aColor;',
          'attribute float aSize;',
          'uniform float uPixelRatio;',
          'uniform float uCamDist;',
          'uniform float uSizeScale;',
          'varying vec3 vColor;',
          'void main() {',
          '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
          '  gl_Position = projectionMatrix * mv;',
          '  gl_PointSize = max(1.0, aSize * uPixelRatio * uSizeScale * (uCamDist / max(1.0, -mv.z)));',
          '  gl_PointSize = min(gl_PointSize, 64.0 * uPixelRatio);',
          '  vColor = aColor;',
          '}'
        ].join('\n'),
        fragmentShader: [
          SKIN_GLSL,
          'uniform float uOpacity;',
          'varying vec3 vColor;',
          'void main() {',
          '  vec2 c = gl_PointCoord - 0.5;',
          '  float d = dot(c, c) * 4.0;',
          '  if (d > 1.0) discard;',
          '  float core = exp(-d * 4.8);',
          '  float halo = (1.0 - d);',
          '  halo *= halo;',
          '  float a = (core * 0.90 + halo * 0.20) * uOpacity;',
          '  gl_FragColor = skinned(vColor, a);',
          '}'
        ].join('\n'),
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneFactor
      });
      mat.userData.isExtraGlow = true;
      mat.userData.baseOpacity = baseOpacity;
      return mat;
    }

    function makeGlowPoints(posArr, colArr, sizeArr, baseOpacity) {
      var g = new THREE.BufferGeometry();
      /* typed arrays are kept by reference so CPU-animated motes can update them in place */
      var posF = posArr instanceof Float32Array ? posArr : new Float32Array(posArr);
      var colF = colArr instanceof Float32Array ? colArr : new Float32Array(colArr);
      var sizeF = sizeArr instanceof Float32Array ? sizeArr : new Float32Array(sizeArr);
      g.setAttribute('position', new THREE.BufferAttribute(posF, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aColor', new THREE.BufferAttribute(colF, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aSize', new THREE.BufferAttribute(sizeF, 1));
      var p = new THREE.Points(g, makeExtraGlowMaterial(baseOpacity));
      p.frustumCulled = false;
      return p;
    }

    function toVecArray(points) {
      var res = [];
      for (var i = 0; i < points.length; i++) {
        var p = points[i];
        res.push(p && p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2]));
      }
      return res;
    }

    function makeLineObj(points, colorHex, opacity, mode) {
      var g = new THREE.BufferGeometry();
      var arr, i;
      if (points.length && typeof points[0] === 'number') {
        /* flat [x, y, z, x, y, z, ...] list */
        arr = new Float32Array(points);
      } else {
        arr = new Float32Array(points.length * 3);
        for (i = 0; i < points.length; i++) {
          var p = points[i];
          var x = p.isVector3 ? p.x : p[0], y = p.isVector3 ? p.y : p[1], z = p.isVector3 ? p.z : p[2];
          arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
        }
      }
      g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      var mat = new THREE.LineBasicMaterial({
        color: colorHex, transparent: true, opacity: opacity,
        blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false
      });
      mat.userData.baseOpacity = opacity;
      var Ctor = mode === 'loop' ? THREE.LineLoop : (mode === 'segments' ? THREE.LineSegments : THREE.Line);
      var o = new Ctor(g, mat);
      o.frustumCulled = false;
      return o;
    }

    function makeDashedLine(points, colorHex, opacity, dash, gap) {
      var g = new THREE.BufferGeometry().setFromPoints(toVecArray(points));
      var mat = new THREE.LineDashedMaterial({
        color: colorHex, transparent: true, opacity: opacity, dashSize: dash, gapSize: gap,
        blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false
      });
      mat.userData.baseOpacity = opacity;
      var o = new THREE.Line(g, mat);
      o.computeLineDistances();
      o.frustumCulled = false;
      return o;
    }

    function collectFadeMats(group) {
      var mats = [];
      group.traverse(function (o) {
        if (!o.material) return;
        var list = Array.isArray(o.material) ? o.material : [o.material];
        for (var i = 0; i < list.length; i++) {
          var m = list[i];
          if (mats.indexOf(m) !== -1) continue;
          if (m.userData.baseOpacity === undefined) {
            m.userData.baseOpacity = m.userData.isExtraGlow ? m.uniforms.uOpacity.value : m.opacity;
          }
          if (!m.transparent) m.transparent = true;
          mats.push(m);
        }
      });
      return mats;
    }

    function setGroupFade(ex, presence) {
      for (var i = 0; i < ex.fadeMats.length; i++) {
        var m = ex.fadeMats[i];
        var op = m.userData.baseOpacity * presence;
        if (m.userData.isExtraGlow) m.uniforms.uOpacity.value = op;
        else m.opacity = op;
      }
    }

    /* =================================================================
       Scene extras — one lazy builder per scene
       ================================================================= */
    function buildExtras2() {
      var group = new THREE.Group();

      /* sick state, left: a knot of vermilion particles and tangled dim rings */
      var knotGroup = new THREE.Group();
      knotGroup.position.set(-4.0, -0.55, 0.12);
      group.add(knotGroup);
      var kPos = [], kCol = [], kSize = [];
      var kr = mulberry32(0x2202);
      for (var i = 0; i < 400; i++) {
        var a = kr() * TAU, ring = Math.floor(kr() * 4), R = 0.24 + ring * 0.115, rr = 0.075;
        var pR = R + rr * Math.cos(3 * a + ring * 1.7);
        var x = pR * Math.cos(a) * 0.82 + (kr() - 0.5) * 0.10;
        var y = pR * Math.sin(a) * 0.62 + (kr() - 0.5) * 0.10;
        var z = rr * Math.sin(3 * a + ring * 1.7) * 1.7 + (kr() - 0.5) * 0.16;
        kPos.push(x, y, z);
        var kc = kr() < 0.68 ? mul3(PAL.verm, 0.55 + 0.45 * kr()) : mul3(PAL.bone, 0.22 + 0.26 * kr());
        kCol.push(kc[0], kc[1], kc[2]);
        kSize.push(2.6 + 3.1 * kr());
      }
      knotGroup.add(makeGlowPoints(kPos, kCol, kSize, 0.92));
      for (var kl = 0; kl < 3; kl++) {
        var lp = [], lr = 0.34 + kl * 0.14;
        for (var q = 0; q < 64; q++) {
          var aa = (q / 64) * TAU, rad = lr * (1 + 0.18 * Math.sin(aa * 3 + kl * 1.9));
          lp.push([Math.cos(aa) * rad * 1.05, Math.sin(aa) * rad * 0.82, 0.12 * Math.sin(aa * 2 + kl)]);
        }
        var ringLine = makeLineObj(lp, HEX.verm, 0.24 + kl * 0.05, 'loop');
        ringLine.rotation.z = kl * 1.1;
        knotGroup.add(ringLine);
      }

      /* long, harsh, tangled route A: sharp jagged polyline */
      var A = [
        [-3.62, -0.45, 0.16], [-4.30, 0.15, 0.10], [-4.55, -0.25, 0.22], [-4.10, 0.70, 0.05], [-4.45, 1.15, 0.18],
        [-3.65, 0.90, 0.24], [-3.85, 0.15, 0.10], [-3.30, -0.35, 0.20], [-3.75, -1.05, 0.08], [-3.10, -1.35, 0.22],
        [-2.95, -0.55, 0.12], [-3.20, 0.25, 0.25], [-2.55, 0.80, 0.08], [-2.85, 1.35, 0.20], [-2.15, 1.25, 0.06],
        [-2.35, 0.45, 0.22], [-1.95, -0.15, 0.12], [-2.35, -0.95, 0.24], [-1.65, -1.35, 0.10], [-1.45, -0.55, 0.20],
        [-1.85, 0.30, 0.06], [-1.20, 0.95, 0.22], [-1.25, 0.15, 0.12], [-0.95, -0.70, 0.20], [-0.35, -1.10, 0.08],
        [-0.35, -0.15, 0.22], [-0.70, 0.60, 0.10], [0.05, 0.85, 0.24], [0.25, 0.15, 0.06], [0.50, -0.35, 0.20],
        [0.85, 0.25, 0.12], [1.15, 0.10, 0.22]
      ];
      group.add(makeLineObj(A, HEX.bone, 0.45, 'line'));
      var tickPos = [];
      for (var ai = 1; ai < A.length - 1; ai += 2) {
        var p0 = A[ai], ta = hashJS(ai * 1.91 + 0.4) * TAU, tl = 0.11 + 0.1 * hashJS(ai * 0.73 + 1.1);
        tickPos.push(p0[0], p0[1], p0[2], p0[0] + Math.cos(ta) * tl, p0[1] + Math.sin(ta) * tl, p0[2]);
      }
      group.add(makeLineObj(tickPos, HEX.bone, 0.27, 'segments'));

      /* long, tangled, dim route B: looping, hesitant curve */
      var Bw = [
        [-3.62, -0.45, 0.18], [-4.42, -0.95, 0.12], [-4.05, -1.55, 0.22], [-3.25, -1.15, 0.08], [-3.65, -0.35, 0.20],
        [-3.20, 0.35, 0.10], [-2.55, 0.10, 0.22], [-2.90, -0.65, 0.08], [-3.00, -1.45, 0.20], [-2.15, -1.55, 0.10],
        [-1.85, -0.75, 0.22], [-2.45, -0.10, 0.08], [-2.30, 0.75, 0.20], [-1.55, 1.15, 0.10], [-0.95, 0.60, 0.22],
        [-1.50, -0.05, 0.08], [-1.65, -0.95, 0.20], [-0.80, -0.95, 0.10], [-0.35, -0.30, 0.22], [-0.75, 0.45, 0.08],
        [0.00, 1.00, 0.20], [0.55, 0.55, 0.10], [0.15, -0.05, 0.22], [-0.05, -0.85, 0.08], [0.60, -0.65, 0.20],
        [0.85, -0.20, 0.10], [1.15, 0.05, 0.22]
      ];
      var curveB = new THREE.CatmullRomCurve3(toVecArray(Bw), false, 'catmullrom', 0.45);
      var bPts = curveB.getPoints(360).map(function (p) { return [p.x, p.y, p.z]; });
      group.add(makeLineObj(bPts, HEX.bone, 0.25, 'line'));

      /* short, smooth, bright arc: the ideal route */
      var arc = new THREE.CubicBezierCurve3(
        new THREE.Vector3(-3.56, -0.50, 0.20),
        new THREE.Vector3(-2.25, 1.72, 0.42),
        new THREE.Vector3(0.05, 1.34, 0.56),
        new THREE.Vector3(1.22, 0.26, 0.30)
      );
      var arcCoreMat = new THREE.MeshBasicMaterial({ color: HEX.turq, transparent: true, opacity: 0.86, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
      arcCoreMat.userData.baseOpacity = 0.86;
      var arcCore = new THREE.Mesh(new THREE.TubeGeometry(arc, 96, 0.022, 6, false), arcCoreMat);
      arcCore.frustumCulled = false;
      group.add(arcCore);
      var arcGlowMat = new THREE.MeshBasicMaterial({ color: HEX.turq, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
      arcGlowMat.userData.baseOpacity = 0.16;
      var arcGlow = new THREE.Mesh(new THREE.TubeGeometry(arc, 72, 0.074, 6, false), arcGlowMat);
      arcGlow.frustumCulled = false;
      group.add(arcGlow);
      var arcHaloMat = new THREE.MeshBasicMaterial({ color: HEX.turq, transparent: true, opacity: 0.055, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
      arcHaloMat.userData.baseOpacity = 0.055;
      var arcHalo = new THREE.Mesh(new THREE.TubeGeometry(arc, 56, 0.15, 6, false), arcHaloMat);
      arcHalo.frustumCulled = false;
      group.add(arcHalo);

      var beadPos = [], beadCol = [], beadSize = [];
      for (var bi = 0; bi < 44; bi++) {
        var tb = (bi + 0.5) / 44, pb = arc.getPointAt(tb);
        beadPos.push(pb.x, pb.y, pb.z);
        var bb = bi % 5 === 4 ? PAL.bone : PAL.turq;
        var kb = 0.55 + 0.4 * Math.sin(tb * Math.PI);
        beadCol.push(bb[0] * kb, bb[1] * kb, bb[2] * kb);
        beadSize.push(2.8 + 1.9 * hashJS(bi * 2.3 + 0.7));
      }
      group.add(makeGlowPoints(beadPos, beadCol, beadSize, 0.82));

      /* the travelling light on the arc */
      var orbGroup = new THREE.Group();
      group.add(orbGroup);
      var orbCoreMat = new THREE.MeshBasicMaterial({ color: HEX.bone, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
      orbCoreMat.userData.baseOpacity = 1;
      var orbHaloMat = new THREE.MeshBasicMaterial({ color: HEX.turq, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
      orbHaloMat.userData.baseOpacity = 0.22;
      var orbCore = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 10), orbCoreMat);
      orbCore.frustumCulled = false;
      var orbHalo = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 10), orbHaloMat);
      orbHalo.frustumCulled = false;
      orbGroup.add(orbCore, orbHalo);
      var TRAIL_N = 12;
      var trailPos = new Float32Array(TRAIL_N * 3);
      var trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3).setUsage(THREE.DynamicDrawUsage));
      var trailMat = new THREE.LineBasicMaterial({ color: HEX.turq, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
      trailMat.userData.baseOpacity = 0.38;
      var trailLine = new THREE.Line(trailGeo, trailMat);
      trailLine.frustumCulled = false;
      group.add(trailLine);

      function update(t, reduced) {
        var kt = reduced ? 1.2 : t;
        knotGroup.scale.setScalar(1 + 0.035 * Math.sin(kt * 1.3));
        knotGroup.rotation.z = reduced ? 0 : Math.sin(kt * 0.45) * 0.06;
        arcCoreMat.userData.baseOpacity = 0.78 + 0.10 * Math.sin(kt * 1.5);
        var ot = reduced ? 0.55 : ((t / 4.6) % 1);
        var fade = smooth(0, 0.09, ot) * (1 - smooth(0.90, 1, ot));
        var pt = arc.getPointAt(clamp(ot, 0.0001, 0.9999));
        orbGroup.position.copy(pt);
        var sc = reduced ? 1 : (0.8 + 0.32 * Math.sin(ot * Math.PI));
        orbGroup.scale.setScalar(Math.max(0.001, sc * fade));
        orbCoreMat.userData.baseOpacity = 1.0 * fade;
        orbHaloMat.userData.baseOpacity = 0.22 * fade;
        for (var k = 0; k < TRAIL_N; k++) {
          var tt = clamp(ot - k * 0.018, 0.0001, 0.9999);
          var p = arc.getPointAt(tt);
          trailPos[k * 3] = p.x; trailPos[k * 3 + 1] = p.y; trailPos[k * 3 + 2] = p.z;
        }
        trailGeo.attributes.position.needsUpdate = true;
        trailMat.userData.baseOpacity = 0.38 * fade;
        trailLine.visible = fade > 0.01;
      }

      return { group: group, update: update };
    }
    function buildExtras3() {
      var group = new THREE.Group();

      /* faint elliptical ring carrying the six knowledge nodes */
      var guidePts = [];
      for (var gi = 0; gi < 180; gi++) {
        var ga = (gi / 180) * TAU;
        guidePts.push([2.55 * Math.cos(ga), 0.02 + 2.35 * Math.sin(ga), 0.0]);
      }
      group.add(makeLineObj(guidePts, HEX.bone, 0.13, 'loop'));

      var nodeDeg = [142, 38, -2, -52, -128, 178];
      var nPos = [], nCol = [], nSize = [];
      for (var ni = 0; ni < nodeDeg.length; ni++) {
        var na = nodeDeg[ni] * Math.PI / 180;
        nPos.push(2.55 * Math.cos(na), 0.02 + 2.35 * Math.sin(na), 0.12);
        nCol.push(PAL.turq[0] * 0.95, PAL.turq[1] * 0.95, PAL.turq[2] * 0.95);
        nSize.push(8.4);
      }
      group.add(makeGlowPoints(nPos, nCol, nSize, 0.95));

      /* matching interlocking halves: left = disease (vermilion), right = remedy (turquoise) */
      var OUTLINE3 = [
        [0.00, 0.62], [-0.20, 0.56], [-0.18, 0.38], [-0.40, 0.44], [-0.50, 0.20], [-0.38, 0.04],
        [-0.58, -0.06], [-0.48, -0.30], [-0.26, -0.32], [-0.22, -0.54], [0.00, -0.62]
      ];
      var SPOKES = [1, 3, 5, 7, 9];
      function makeHalf(sign, isDisease) {
        var g = new THREE.Group();
        var core = isDisease ? PAL.verm : PAL.turq;
        var lineHex = isDisease ? HEX.verm : HEX.turq;
        var linePts = [], i;
        for (i = 0; i < OUTLINE3.length - 1; i++) {
          var a = OUTLINE3[i], b = OUTLINE3[i + 1];
          linePts.push([sign * a[0], a[1], 0], [sign * b[0], b[1], 0]);
        }
        var hub = [sign * 0.06, 0.0, 0];
        for (i = 0; i < SPOKES.length; i++) {
          var sv = OUTLINE3[SPOKES[i]];
          linePts.push([hub[0], hub[1], 0], [sign * sv[0], sv[1], 0]);
        }
        var line = makeLineObj(linePts, lineHex, 0.52, 'segments');
        g.add(line);

        var rng = mulberry32(isDisease ? 0x3331 : 0x3332);
        var pos = [], col = [], size = [];
        function addPt(x, y, z) {
          pos.push(sign * x + (rng() - 0.5) * 0.018, y + (rng() - 0.5) * 0.018, z + (rng() - 0.5) * 0.06);
          var b = 0.62 + 0.36 * rng();
          var cc = (rng() < 0.24 && isDisease) ? mul3(PAL.bone, b * 0.8) : mul3(core, b);
          col.push(cc[0], cc[1], cc[2]);
          size.push(3.2 + 2.1 * rng());
        }
        for (i = 0; i < OUTLINE3.length - 1; i++) {
          var a2 = OUTLINE3[i], b2 = OUTLINE3[i + 1];
          for (var s = 0; s < 5; s++) {
            var t = s / 5;
            addPt(a2[0] + (b2[0] - a2[0]) * t, a2[1] + (b2[1] - a2[1]) * t, 0);
          }
        }
        for (i = 0; i < SPOKES.length; i++) {
          var sv2 = OUTLINE3[SPOKES[i]];
          for (var s2 = 1; s2 < 5; s2++) {
            var t2 = s2 / 5;
            addPt(hub[0] * (1 - t2) + sv2[0] * t2, hub[1] * (1 - t2) + sv2[1] * t2, 0);
          }
        }
        for (i = 0; i < 8; i++) addPt(0.06 + (rng() - 0.5) * 0.12, (rng() - 0.5) * 0.16, 0.02);
        var pts = makeGlowPoints(pos, col, size, 0.92);
        g.add(pts);
        return { group: g, line: line, pts: pts };
      }

      var left = makeHalf(-1, true);
      var right = makeHalf(1, false);
      group.add(left.group);
      group.add(right.group);

      var sepX = 1.88, sepY = 0.70, sepZ = 0.28, lockY = 3.03, lockZ = 0.32;
      var T3 = 6.6;

      function update(t, reduced) {
        var c = 0, u = 0, pulse = 0;
        if (reduced) {
          c = 1; u = 4.0; pulse = 0;
        } else {
          u = t % T3;
          if (u < 0.9) c = 0;
          else if (u < 2.55) c = easeInOut((u - 0.9) / 1.65);
          else if (u < 4.55) c = 1;
          else if (u < 6.0) c = 1 - easeInOut((u - 4.55) / 1.45);
          else c = 0;
          if (c > 0.995) pulse = Math.sin(clamp((u - 2.55) / 1.2, 0, 1) * Math.PI);
        }
        var xOff = sepX * (1 - c);
        var yPos = sepY + (lockY - sepY) * c + Math.sin(Math.PI * c) * 0.20;
        var zPos = sepZ + (lockZ - sepZ) * c;
        left.group.position.set(-xOff, yPos, zPos);
        right.group.position.set(xOff, yPos, zPos);
        var tilt = (1 - c) * 0.28;
        left.group.rotation.z = -tilt;
        right.group.rotation.z = tilt;
        var kt = reduced ? 1.5 : t;
        var sc = 1 + 0.055 * pulse + 0.008 * Math.sin(kt * 1.6);
        left.group.scale.setScalar(sc);
        right.group.scale.setScalar(sc);
        var lo = 0.48 + 0.25 * pulse;
        left.line.material.userData.baseOpacity = lo;
        right.line.material.userData.baseOpacity = lo;
        var po = 0.86 + 0.13 * pulse;
        left.pts.material.userData.baseOpacity = po;
        right.pts.material.userData.baseOpacity = po;
      }

      return { group: group, update: update };
    }
    function buildExtras4() {
      var group = new THREE.Group();
      var R = 2.30, WALL_TOP = 0.22, BASE_Y = -2.36;

      function domeR(y) {
        if (y <= WALL_TOP) return R;
        var dy = y - WALL_TOP;
        return Math.sqrt(Math.max(0.0001, R * R - dy * dy));
      }

      /* translucent glass-like lathe surface */
      var prof = [new THREE.Vector2(R, BASE_Y), new THREE.Vector2(R, -1.0), new THREE.Vector2(R, 0.0), new THREE.Vector2(R, WALL_TOP)];
      var capSteps = 16;
      for (var a = 1; a <= capSteps; a++) {
        var ang = (a / capSteps) * Math.PI / 2;
        prof.push(new THREE.Vector2(Math.cos(ang) * R, WALL_TOP + Math.sin(ang) * R));
      }
      var latheMat = new THREE.MeshBasicMaterial({
        color: HEX.turq, transparent: true, opacity: 0.05, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false
      });
      latheMat.userData.baseOpacity = 0.05;
      var lathe = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), latheMat);
      lathe.frustumCulled = false;
      group.add(lathe);

      /* meridians, with two paler highlight ribs */
      var merOffset = Math.PI / 2 - 0.52;
      for (var m = 0; m < 8; m++) {
        var az = merOffset + (m / 8) * TAU;
        var linePts = [], k;
        for (k = 0; k <= 8; k++) {
          var y = BASE_Y + (WALL_TOP - BASE_Y) * (k / 8);
          linePts.push([Math.cos(az) * R, y, Math.sin(az) * R]);
        }
        for (k = 1; k <= 16; k++) {
          var ca = (k / 16) * Math.PI / 2;
          var rr = Math.cos(ca) * R, yy = WALL_TOP + Math.sin(ca) * R;
          linePts.push([Math.cos(az) * rr, yy, Math.sin(az) * rr]);
        }
        var bright = (m === 0 || m === 7);
        group.add(makeLineObj(linePts, bright ? HEX.bone : HEX.turq, bright ? 0.20 : 0.11, 'line'));
      }

      /* cap latitude rings, equator and base rim */
      var capAngles = [Math.PI / 8, Math.PI / 4, 3 * Math.PI / 8];
      for (var ci = 0; ci < capAngles.length; ci++) {
        var rad = Math.cos(capAngles[ci]) * R, yc = WALL_TOP + Math.sin(capAngles[ci]) * R, ring = [];
        for (var ri = 0; ri < 96; ri++) {
          var ra = (ri / 96) * TAU;
          ring.push([Math.cos(ra) * rad, yc, Math.sin(ra) * rad]);
        }
        group.add(makeLineObj(ring, HEX.turq, 0.10, 'loop'));
      }
      var eq = [], rim = [], rim2 = [];
      for (var ei = 0; ei < 128; ei++) {
        var ea = (ei / 128) * TAU, ce = Math.cos(ea), se = Math.sin(ea);
        eq.push([ce * R, WALL_TOP, se * R]);
        rim.push([ce * R, BASE_Y, se * R]);
        rim2.push([ce * (R - 0.035), BASE_Y, se * (R - 0.035)]);
      }
      group.add(makeLineObj(eq, HEX.turq, 0.12, 'loop'));
      group.add(makeLineObj(rim, HEX.bone, 0.32, 'loop'));
      group.add(makeLineObj(rim2, HEX.turq, 0.19, 'loop'));

      /* disturbing motes approaching the dome, sliding off and departing */
      var NM = 16;
      var mr = mulberry32(0x40404);
      var moteData = [];
      var mPos = new Float32Array(NM * 3), mCol = new Float32Array(NM * 3), mSize = new Float32Array(NM);
      var tPos = new Float32Array(NM * 6), tCol = new Float32Array(NM * 6);
      for (var mi = 0; mi < NM; mi++) {
        var side = mi % 2 === 0 ? 1 : -1;
        var az0 = side * (0.62 + (Math.floor(mi / 2) / (NM / 2 - 1)) * 0.95 + (mr() - 0.5) * 0.15);
        var y0 = -1.25 + mr() * 2.9;
        var speed = 0.13 + mr() * 0.055;
        var phase = mr();
        var dir = (mi % 3 === 0) ? -1 : 1;
        var isVerm = mr() < 0.72;
        var col;
        if (isVerm) col = mul3(PAL.verm, 0.72 + 0.28 * mr());
        else col = mul3(mix3(PAL.bone, PAL.ground, 0.58), 0.85);
        var size = 5.6 + mr() * 3.2;
        moteData.push({ az0: az0, y0: y0, speed: speed, phase: phase, dir: dir, col: col, size: size });
        mCol[mi * 3] = col[0]; mCol[mi * 3 + 1] = col[1]; mCol[mi * 3 + 2] = col[2];
        mSize[mi] = size;
      }
      var motesPts = makeGlowPoints(mPos, mCol, mSize, 0.95);
      group.add(motesPts);
      var trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3).setUsage(THREE.DynamicDrawUsage));
      trailGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3).setUsage(THREE.DynamicDrawUsage));
      var trailMat = new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.54, blending: THREE.AdditiveBlending,
        depthTest: false, depthWrite: false
      });
      trailMat.userData.baseOpacity = 0.54;
      var trails = new THREE.LineSegments(trailGeo, trailMat);
      trails.frustumCulled = false;
      group.add(trails);

      function computeMote(md, p, out) {
        var L = 1.55, y, az, r, e;
        if (p < 0.45) {
          var u = p / 0.45;
          y = md.y0 + 0.10 * Math.sin(u * Math.PI);
          r = domeR(y) + 0.10 + L * (1 - easeInOut(u));
          az = md.az0 + 0.08 * md.dir * u;
        } else if (p < 0.68) {
          var u2 = (p - 0.45) / 0.23;
          e = easeInOut(u2);
          az = md.az0 + 0.08 * md.dir + md.dir * 0.55 * e;
          y = md.y0 + 0.30 * e;
          r = domeR(y) + 0.10;
        } else {
          var u3 = (p - 0.68) / 0.32;
          e = u3 * u3;
          az = md.az0 + 0.08 * md.dir + md.dir * (0.55 + 0.75 * e);
          y = md.y0 + 0.30 + 0.18 * e;
          r = domeR(Math.min(y, WALL_TOP + R - 0.12)) + 0.10 + L * e;
        }
        out[0] = Math.sin(az) * r;
        out[1] = y;
        out[2] = Math.cos(az) * r;
      }

      var tmpA = [0, 0, 0], tmpB = [0, 0, 0];
      function update(t, reduced) {
        var kt = reduced ? 1.2 : t;
        latheMat.userData.baseOpacity = 0.042 + 0.014 * Math.sin(kt * 0.9);
        for (var m = 0; m < NM; m++) {
          var md = moteData[m];
          var p = reduced ? fract(md.phase + 0.23 + m * 0.137) : fract(md.phase + t * md.speed);
          computeMote(md, p, tmpA);
          if (!reduced && t > 1.2 && md.last < 0.45 && p >= 0.45 && p < 0.6) sound.ping(tmpA[0]);
          md.last = p;
          mPos[m * 3] = tmpA[0]; mPos[m * 3 + 1] = tmpA[1]; mPos[m * 3 + 2] = tmpA[2];
          var edge = smooth(0.02, 0.10, p) * (1 - smooth(0.90, 0.98, p));
          var boost = edge * (0.50 + 0.72 * Math.exp(-Math.pow((p - 0.56) / 0.24, 2)));
          mCol[m * 3] = md.col[0] * boost; mCol[m * 3 + 1] = md.col[1] * boost; mCol[m * 3 + 2] = md.col[2] * boost;
          var p2 = p > 0.028 ? p - 0.028 : p;
          if (p < 0.03) p2 = p;
          computeMote(md, p2, tmpB);
          var o = m * 6;
          tPos[o] = tmpA[0]; tPos[o + 1] = tmpA[1]; tPos[o + 2] = tmpA[2];
          tPos[o + 3] = tmpB[0]; tPos[o + 4] = tmpB[1]; tPos[o + 5] = tmpB[2];
          var tb = boost * 0.62;
          tCol[o] = md.col[0] * tb; tCol[o + 1] = md.col[1] * tb; tCol[o + 2] = md.col[2] * tb;
          tCol[o + 3] = md.col[0] * tb * 0.18; tCol[o + 4] = md.col[1] * tb * 0.18; tCol[o + 5] = md.col[2] * tb * 0.18;
        }
        motesPts.geometry.attributes.position.needsUpdate = true;
        motesPts.geometry.attributes.aColor.needsUpdate = true;
        trailGeo.attributes.position.needsUpdate = true;
        trailGeo.attributes.color.needsUpdate = true;
      }

      return { group: group, update: update };
    }
    function buildExtras5() {
      var group = new THREE.Group();
      var GY = -1.26;

      /* ground surface line and small hatch ticks */
      var groundPts = [], hatch = [], i;
      for (i = 0; i <= 40; i++) {
        var gx = -2.65 + 5.3 * (i / 40);
        groundPts.push([gx, GY + 0.012 * Math.sin(i * 1.7), 0.02]);
      }
      group.add(makeLineObj(groundPts, HEX.bone, 0.30, 'line'));
      for (i = 0; i < 14; i++) {
        var hx = -2.35 + i * 0.36;
        if (Math.abs(hx) < 0.34) continue;
        hatch.push([hx, GY - 0.015, 0.02], [hx + 0.03, GY + 0.085, 0.02]);
      }
      group.add(makeLineObj(hatch, HEX.bone, 0.16, 'segments'));

      /* root system, built from cubic curves and rendered as one draw-range line mesh */
      var segs = [];
      function pushSamples(samples) {
        for (var k = 0; k < samples.length - 1; k++) {
          var a = samples[k], b = samples[k + 1];
          segs.push({
            ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z,
            key: GY - (a.y + b.y) * 0.5
          });
        }
      }
      function addBranch(p0, c1, c2, p3, steps) {
        var curve = new THREE.CubicBezierCurve3(v3(p0), v3(c1), v3(c2), v3(p3));
        var pts = curve.getPoints(steps);
        pushSamples(pts);
        return pts;
      }
      function subFrom(pts, idx, end, lift1, lift2, steps) {
        var p = pts[Math.min(idx, pts.length - 2)];
        var dx = end[0] - p.x, dy = end[1] - p.y, dz = end[2] - p.z;
        var c1 = [p.x + dx * 0.3, p.y + dy * 0.15 + (lift1 || 0), p.z + dz * 0.3];
        var c2 = [p.x + dx * 0.7, p.y + dy * 0.65 + (lift2 || 0), p.z + dz * 0.7];
        addBranch([p.x, p.y, p.z], c1, c2, end, steps || 8);
      }

      var mainPts = [
        [0.00, GY, 0.00], [0.05, -1.62, 0.04], [0.12, -2.02, -0.03], [0.08, -2.48, 0.03],
        [0.17, -2.92, -0.02], [0.12, -3.32, 0.04], [0.22, -3.76, -0.03], [0.26, -4.10, 0.02], [0.28, -4.40, 0.00]
      ];
      var mainCurve = new THREE.CatmullRomCurve3(toVecArray(mainPts), false, 'catmullrom', 0.4);
      pushSamples(mainCurve.getPoints(30));

      var bExc = addBranch([0.05, -1.62, 0.04], [-0.26, -1.52, 0.10], [-0.72, -1.58, 0.12], [-1.05, -1.98, 0.14], 12);
      var bRU = addBranch(mainPts[2], [0.55, -2.05, 0.05], [1.25, -2.25, 0.15], [1.52, -2.78, 0.10], 12);
      var bLM = addBranch(mainPts[3], [-0.45, -2.55, 0.10], [-1.05, -2.48, 0.03], [-1.40, -2.95, 0.05], 12);
      var bRM = addBranch(mainPts[4], [0.55, -3.02, -0.05], [1.05, -3.02, -0.10], [1.35, -3.55, -0.08], 12);
      var bLD = addBranch(mainPts[5], [-0.45, -3.46, 0.08], [-0.88, -3.42, 0.00], [-1.10, -3.82, 0.05], 12);
      var bRL = addBranch(mainPts[6], [0.45, -3.78, 0.00], [0.72, -3.74, 0.05], [0.82, -4.02, -0.04], 10);
      var bLU = addBranch(mainPts[2], [-0.15, -2.12, 0.12], [-0.55, -2.18, 0.15], [-0.75, -2.55, 0.14], 10);

      subFrom(bRU, 6, [1.95, -2.34, 0.10], 0.15, 0.08, 8);
      subFrom(bRU, 10, [1.78, -3.05, 0.00], 0.05, -0.08, 8);
      subFrom(bLM, 6, [-1.95, -2.74, 0.02], 0.12, 0.00, 8);
      subFrom(bRM, 5, [1.90, -3.26, -0.04], 0.10, -0.05, 8);
      subFrom(bLD, 5, [-1.82, -3.55, 0.06], 0.10, 0.00, 8);
      subFrom(bRL, 5, [1.35, -4.10, 0.00], 0.05, -0.05, 7);
      subFrom(bLU, 5, [-1.35, -2.42, 0.08], 0.08, 0.00, 7);
      subFrom(bExc, 5, [-0.62, -2.22, 0.02], -0.04, -0.05, 7);
      subFrom(bExc, 8, [-1.38, -1.86, 0.04], -0.05, -0.04, 7);

      segs.sort(function (a, b) { return a.key - b.key; });
      var rootPos = new Float32Array(segs.length * 6);
      var rootCol = new Float32Array(segs.length * 6);
      var rootBase = mix3(PAL.bone, PAL.turq, 0.28);
      for (i = 0; i < segs.length; i++) {
        var sgm = segs[i], o = i * 6;
        rootPos[o] = sgm.ax; rootPos[o + 1] = sgm.ay; rootPos[o + 2] = sgm.az;
        rootPos[o + 3] = sgm.bx; rootPos[o + 4] = sgm.by; rootPos[o + 5] = sgm.bz;
        var dn = clamp(sgm.key / 3.2, 0, 1);
        var bc = mix3(rootBase, PAL.ground, 0.16 * dn);
        var br = 0.66 - 0.22 * dn;
        rootCol[o] = bc[0] * br; rootCol[o + 1] = bc[1] * br; rootCol[o + 2] = bc[2] * br;
        rootCol[o + 3] = bc[0] * br * 0.9; rootCol[o + 4] = bc[1] * br * 0.9; rootCol[o + 5] = bc[2] * br * 0.9;
      }
      var rootGeo = new THREE.BufferGeometry();
      rootGeo.setAttribute('position', new THREE.BufferAttribute(rootPos, 3));
      rootGeo.setAttribute('color', new THREE.BufferAttribute(rootCol, 3));
      var rootMat = new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending,
        depthTest: false, depthWrite: false
      });
      rootMat.userData.baseOpacity = 0.72;
      var rootLine = new THREE.LineSegments(rootGeo, rootMat);
      rootLine.frustumCulled = false;
      rootGeo.setDrawRange(0, 0);
      group.add(rootLine);
      var rootTotal = segs.length;

      /* small luminous beads at root tips */
      var tipCoords = [
        [-1.05, -1.98, 0.14], [1.52, -2.78, 0.10], [-1.40, -2.95, 0.05], [1.35, -3.55, -0.08],
        [-1.10, -3.82, 0.05], [0.82, -4.02, -0.04], [-0.75, -2.55, 0.14], [1.95, -2.34, 0.10],
        [1.78, -3.05, 0.00], [-1.95, -2.74, 0.02], [1.90, -3.26, -0.04], [-1.82, -3.55, 0.06],
        [1.35, -4.10, 0.00], [-1.35, -2.42, 0.08], [-0.62, -2.22, 0.02], [-1.38, -1.86, 0.04]
      ];
      var tp = [], tc = [], ts = [];
      for (i = 0; i < tipCoords.length; i++) {
        tp.push(tipCoords[i][0], tipCoords[i][1], tipCoords[i][2]);
        var cc = i % 3 === 0 ? PAL.turq : PAL.bone;
        tc.push(cc[0] * 0.62, cc[1] * 0.62, cc[2] * 0.62);
        ts.push(2.6 + 1.1 * hashJS(i * 1.7 + 0.9));
      }
      var tipsPts = makeGlowPoints(tp, tc, ts, 0.48);
      group.add(tipsPts);

      function makeMarker(pos, radii, pointSize, colorHex, pointColor) {
        var g = new THREE.Group();
        g.position.set(pos[0], pos[1], pos[2]);
        for (var k = 0; k < radii.length; k++) {
          var pts = [];
          for (var q = 0; q < 56; q++) {
            var a = (q / 56) * TAU;
            pts.push([Math.cos(a) * radii[k], Math.sin(a) * radii[k], 0]);
          }
          var op = [0.62, 0.34, 0.16][k] || 0.2;
          g.add(makeLineObj(pts, colorHex, op, 'loop'));
        }
        g.add(makeGlowPoints([0, 0, 0], [pointColor[0], pointColor[1], pointColor[2]], [pointSize], 0.95));
        return g;
      }
      var excGroup = makeMarker([-1.05, -1.98, 0.14], [0.10, 0.19], 8.8, HEX.verm, mul3(PAL.verm, 0.95));
      var fundGroup = makeMarker([0.28, -4.40, 0.08], [0.13, 0.24, 0.35], 11.0, HEX.verm, mul3(PAL.verm, 0.95));
      group.add(excGroup);
      group.add(fundGroup);

      var excMats = collectFadeMats(excGroup);
      var fundMats = collectFadeMats(fundGroup);
      var excBase = excMats.map(function (m) { return m.userData.baseOpacity; });
      var fundBase = fundMats.map(function (m) { return m.userData.baseOpacity; });
      var tipsBase = tipsPts.material.userData.baseOpacity;

      function update(t, reduced) {
        var kt = reduced ? 2.0 : t;
        var grow = reduced ? 1 : easeInOut(clamp((t - 0.25) / 4.0, 0, 1));
        var count = Math.floor(rootTotal * grow);
        rootGeo.setDrawRange(0, count * 2);
        var ge = reduced ? 1 : smooth(0.10, 0.30, grow);
        var gf = reduced ? 1 : smooth(0.76, 0.97, grow);
        var gt = reduced ? 1 : smooth(0.15, 0.75, grow);
        for (var a = 0; a < excMats.length; a++) excMats[a].userData.baseOpacity = excBase[a] * ge;
        for (var b = 0; b < fundMats.length; b++) fundMats[b].userData.baseOpacity = fundBase[b] * gf;
        tipsPts.material.userData.baseOpacity = tipsBase * gt;
        excGroup.scale.setScalar(reduced ? 1 : 1 + 0.07 * Math.sin(kt * 2.4) * ge);
        fundGroup.scale.setScalar(reduced ? 1 : 1 + 0.06 * Math.sin(kt * 1.8 + 1.0) * gf);
      }

      return { group: group, update: update };
    }
    function buildExtras6() {
      var group = new THREE.Group();

      /* large eye/lens drawn in lines, looking towards the figure */
      var eye = new THREE.Group();
      eye.position.set(-1.95, 1.55, 0.20);
      eye.rotation.set(0.04, -0.10, -0.10);
      group.add(eye);
      var EW = 1.12, EHup = 0.50, EHlo = 0.38;
      var outline = [], q, u, x, s;
      var halfN = 52;
      for (q = 0; q <= halfN; q++) {
        u = q / halfN; x = -EW + 2 * EW * u; s = Math.max(0, 1 - (x / EW) * (x / EW));
        outline.push([x, EHup * Math.pow(s, 0.62), 0]);
      }
      for (q = 1; q <= halfN; q++) {
        u = q / halfN; x = EW - 2 * EW * u; s = Math.max(0, 1 - (x / EW) * (x / EW));
        outline.push([x, -EHlo * Math.pow(s, 0.72), 0]);
      }
      eye.add(makeLineObj(outline, HEX.bone, 0.64, 'loop'));
      var outlineGlow = outline.map(function (p) { return [p[0] * 1.045, p[1] * 1.09, -0.01]; });
      eye.add(makeLineObj(outlineGlow, HEX.turq, 0.19, 'loop'));

      var ix = 0.24, iy = -0.07;
      function circlePts(cx, cy, r, n) {
        var pts = [];
        for (var c = 0; c < n; c++) { var a = (c / n) * TAU; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0.012]); }
        return pts;
      }
      eye.add(makeLineObj(circlePts(ix, iy, 0.33, 64), HEX.turq, 0.52, 'loop'));
      eye.add(makeLineObj(circlePts(ix, iy, 0.265, 56), HEX.turq, 0.30, 'loop'));
      eye.add(makeLineObj(circlePts(ix, iy, 0.12, 40), HEX.bone, 0.58, 'loop'));
      var spokes = [];
      for (q = 0; q < 14; q++) {
        var sa = (q / 14) * TAU + 0.12;
        spokes.push([ix + Math.cos(sa) * 0.145, iy + Math.sin(sa) * 0.145, 0.014], [ix + Math.cos(sa) * 0.315, iy + Math.sin(sa) * 0.315, 0.014]);
      }
      eye.add(makeLineObj(spokes, HEX.turq, 0.27, 'segments'));

      var ep = [], ec = [], esz = [];
      for (q = 0; q < 64; q++) {
        var oi = Math.floor(q * outline.length / 64);
        ep.push(outline[oi][0], outline[oi][1], 0.02);
        var ecol = q % 4 === 0 ? PAL.turq : PAL.bone;
        ec.push(ecol[0] * 0.88, ecol[1] * 0.88, ecol[2] * 0.88);
        esz.push(3.2 + 1.5 * hashJS(q * 1.31 + 0.8));
      }
      for (q = 0; q < 30; q++) {
        var ia = (q / 30) * TAU;
        ep.push(ix + Math.cos(ia) * 0.33, iy + Math.sin(ia) * 0.33, 0.03);
        ec.push(PAL.turq[0] * 0.8, PAL.turq[1] * 0.8, PAL.turq[2] * 0.8);
        esz.push(3.0 + 1.0 * hashJS(q * 0.7 + 0.2));
      }
      ep.push(ix - 0.085, iy + 0.11, 0.04);
      ec.push(PAL.bone[0], PAL.bone[1], PAL.bone[2]);
      esz.push(7.5);
      eye.add(makeGlowPoints(ep, ec, esz, 0.9));

      /* those around: two small cool observers, upper right */
      function addObserver(cx, cy, r) {
        var g = new THREE.Group();
        g.position.set(cx, cy, 0.25);
        var pts = circlePts(0, 0, r, 36);
        for (var k = 0; k < pts.length; k++) pts[k][2] = 0;
        g.add(makeLineObj(pts, HEX.bone, 0.46, 'loop'));
        g.add(makeLineObj(circlePts(0, 0, r * 0.36, 20).map(function (p) { return [p[0], p[1], 0]; }), HEX.turq, 0.34, 'loop'));
        g.add(makeGlowPoints([0, 0, 0.02], [PAL.bone[0] * 0.85, PAL.bone[1] * 0.85, PAL.bone[2] * 0.85], [5.2], 0.9));
        group.add(g);
      }
      addObserver(2.46, 2.14, 0.15);
      addObserver(2.88, 1.80, 0.105);
      group.add(makeLineObj([[2.58, 2.04, 0.22], [2.79, 1.91, 0.22]], HEX.bone, 0.22, 'line'));

      /* three sight lines */
      var rayPhys = makeDashedLine([[-1.22, 1.45, 0.28], [0.57, 0.00, 0.33]], HEX.turq, 0.80, 0.075, 0.058);
      var rayAround = makeDashedLine([[2.30, 2.02, 0.28], [0.89, 0.93, 0.27]], HEX.bone, 0.56, 0.060, 0.052);
      var rayFelt = makeDashedLine([[0.36, -0.24, 0.34], [-0.86, -1.47, 0.26]], HEX.verm, 0.62, 0.050, 0.042);
      group.add(rayPhys, rayAround, rayFelt);

      function ringGroup(pos, radius, colorHex, opacity, pointColor, pointSize) {
        var g = new THREE.Group();
        g.position.set(pos[0], pos[1], pos[2]);
        var pts = [];
        for (var c = 0; c < 48; c++) { var a = (c / 48) * TAU; pts.push([Math.cos(a) * radius, Math.sin(a) * radius, 0]); }
        g.add(makeLineObj(pts, colorHex, opacity, 'loop'));
        g.add(makeGlowPoints([0, 0, 0.01], [pointColor[0], pointColor[1], pointColor[2]], [pointSize], 0.9));
        group.add(g);
        return g;
      }
      var physRing = ringGroup([0.57, 0.00, 0.33], 0.15, HEX.turq, 0.5, mul3(PAL.turq, 0.9), 5.8);
      var aroundRing = ringGroup([0.89, 0.93, 0.27], 0.12, HEX.bone, 0.4, mul3(PAL.bone, 0.9), 5.2);
      var feltRing = ringGroup([-0.67, -1.27, 0.30], 0.115, HEX.verm, 0.66, mul3(PAL.verm, 0.95), 6.2);

      /* speculative cloud swirl above the figure; it dissolves */
      var swirl = new THREE.Group();
      swirl.position.set(0.90, 2.28, 0.04);
      group.add(swirl);
      var armMats = [];
      for (var arm = 0; arm < 4; arm++) {
        var sp = [], rot = arm * TAU / 3 + 0.3, len = arm === 3 ? 2.4 * Math.PI : 3.0 * Math.PI;
        var rBase = arm === 3 ? 0.05 : 0.06, rStep = arm === 3 ? 0.055 : 0.068;
        var offX = arm === 3 ? 0.12 : 0, offY = arm === 3 ? 0.06 : 0;
        for (var sq = 0; sq < 72; sq++) {
          var th = 0.4 + (len - 0.4) * (sq / 71), r = rBase + rStep * th, aa = th + (arm === 3 ? 1.1 : rot);
          sp.push([r * Math.cos(aa) + offX, r * Math.sin(aa) * 0.68 + offY, 0.06 * Math.sin(aa * 2 + arm)]);
        }
        var armLine = makeLineObj(sp, HEX.bone, 0.22, 'line');
        swirl.add(armLine);
        armMats.push(armLine.material);
      }
      var mr = mulberry32(0x60606);
      var cp = [], cc = [], csz = [];
      for (var ci = 0; ci < 190; ci++) {
        var ca = ci % 4 === 0 ? 3 : (ci % 3);
        var crot = ca === 3 ? 1.1 : ca * TAU / 3 + 0.3;
        var clen = ca === 3 ? 2.2 * Math.PI : 2.9 * Math.PI;
        var cth = 0.3 + mr() * clen;
        var cr = (ca === 3 ? 0.05 : 0.06) + (ca === 3 ? 0.055 : 0.066) * cth + (mr() - 0.5) * 0.12;
        var can = cth + crot;
        var coffX = ca === 3 ? 0.12 : 0, coffY = ca === 3 ? 0.06 : 0;
        cp.push(cr * Math.cos(can) + coffX + (mr() - 0.5) * 0.08, cr * Math.sin(can) * 0.68 + coffY + (mr() - 0.5) * 0.08, (mr() - 0.5) * 0.12);
        var cbase = mr() < 0.24 ? PAL.turq : PAL.bone, ck = 0.34 + 0.36 * mr();
        cc.push(cbase[0] * ck, cbase[1] * ck, cbase[2] * ck);
        csz.push(2.4 + 2.0 * mr());
      }
      var swirlPts = makeGlowPoints(cp, cc, csz, 0.80);
      swirl.add(swirlPts);

      function update(t, reduced) {
        var kt = reduced ? 1.0 : t;
        eye.scale.setScalar(reduced ? 1 : 1 + 0.006 * Math.sin(kt * 0.9));
        physRing.scale.setScalar(reduced ? 1 : 1 + 0.07 * Math.sin(kt * 2.1));
        aroundRing.scale.setScalar(reduced ? 1 : 1 + 0.05 * Math.sin(kt * 1.8 + 1.0));
        feltRing.scale.setScalar(reduced ? 1 : 1 + 0.08 * Math.sin(kt * 2.6 + 0.5));
        if (reduced) {
          swirl.visible = false;
          return;
        }
        var cycle = t % 9.5;
        var fadeIn = smooth(0, 0.75, cycle);
        var dissolve = smooth(0.9, 5.2, cycle);
        var op = fadeIn * (1 - dissolve);
        swirl.visible = op > 0.003;
        if (swirl.visible) {
          var sc = 1 + 0.58 * dissolve;
          swirl.scale.set(sc, sc * (1 - 0.12 * dissolve), 1);
          swirl.rotation.z = 0.2 + cycle * 0.10;
          for (var i = 0; i < armMats.length; i++) armMats[i].userData.baseOpacity = 0.22 * op;
          swirlPts.material.userData.baseOpacity = 0.80 * op;
        }
      }

      return { group: group, update: update };
    }
    function buildExtras7() {
      var group = new THREE.Group();
      var AXIS = 1.35, AXZ = 0.24;

      /* left half of a head-and-shoulders portrait; its mirror completes the single outline */
      var STARS = [
        [0.00, 2.22], [0.25, 2.14], [0.47, 1.92], [0.60, 1.60], [0.64, 1.25], [0.55, 0.92],
        [0.39, 0.66], [0.22, 0.46], [0.16, 0.22], [0.34, 0.08], [0.72, -0.06], [1.06, -0.28],
        [1.13, -0.85], [1.18, -1.42], [1.10, -2.05], [0.00, -2.05],
        [0.26, 1.38], [0.12, 1.06], [0.41, 0.30], [0.60, -0.72], [0.24, -1.24], [0.48, -1.72], [0.10, 1.80],
        [0.00, 1.62], [0.00, 0.42], [0.00, -0.80]
      ];
      var LINES7 = [
        [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11],
        [11, 12], [12, 13], [13, 14], [14, 15],
        [0, 23], [23, 16], [16, 17], [17, 7], [22, 2], [22, 23], [16, 22],
        [23, 24], [24, 25], [25, 15], [24, 9], [9, 18], [18, 10], [18, 19], [19, 25], [19, 20], [20, 21], [19, 11]
      ];
      var NS = STARS.length;
      var axisFlag = [], mirrorIndex = [], total = NS, k;
      for (k = 0; k < NS; k++) {
        axisFlag.push(Math.abs(STARS[k][0]) < 1e-4);
        mirrorIndex.push(-1);
      }
      for (k = 0; k < NS; k++) {
        if (!axisFlag[k]) { mirrorIndex[k] = total; total++; }
      }

      var posArr = new Float32Array(total * 3), colArr = new Float32Array(total * 3), sizeArr = new Float32Array(total);
      var targetCol = [], startCol = [], startPos = [], targetPos = [];
      for (k = 0; k < NS; k++) {
        var tc;
        if (k < 16) tc = (k % 4 === 3) ? mul3(PAL.bone, 0.95) : mul3(PAL.turq, 0.95);
        else if (k >= 23) tc = mul3(PAL.bone, 0.92);
        else tc = (k % 3 === 0) ? mul3(PAL.turq, 0.92) : mul3(PAL.bone, 0.9);
        targetCol.push(tc);
        startCol.push(mul3(PAL.verm, 0.95));
        var idx = scatterIndexList[k];
        startPos.push([BASE[idx * 3] - 2.20, BASE[idx * 3 + 1], BASE[idx * 3 + 2] * 0.85 + 0.16]);
        targetPos.push([AXIS + STARS[k][0], STARS[k][1], AXZ + ((k % 3) - 1) * 0.04]);
        var ssz = k < 16 ? 8.3 : 5.9;
        sizeArr[k] = ssz;
        if (mirrorIndex[k] >= 0) sizeArr[mirrorIndex[k]] = ssz;
      }

      var starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3).setUsage(THREE.DynamicDrawUsage));
      starGeo.setAttribute('aColor', new THREE.BufferAttribute(colArr, 3).setUsage(THREE.DynamicDrawUsage));
      starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizeArr, 1));
      var starMat = makeExtraGlowMaterial(0.95);
      var stars = new THREE.Points(starGeo, starMat);
      stars.frustumCulled = false;
      group.add(stars);

      var lineEntries = [], li;
      for (li = 0; li < LINES7.length; li++) {
        var la = LINES7[li][0], lb = LINES7[li][1];
        lineEntries.push({ a: la, b: lb, mirror: false });
        if (!(axisFlag[la] && axisFlag[lb])) lineEntries.push({ a: la, b: lb, mirror: true });
      }
      var lineArr = new Float32Array(lineEntries.length * 6);
      var lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(lineArr, 3).setUsage(THREE.DynamicDrawUsage));
      var lineMat = new THREE.LineBasicMaterial({
        color: HEX.turq, transparent: true, opacity: 0.46, blending: THREE.AdditiveBlending,
        depthTest: false, depthWrite: false
      });
      lineMat.userData.baseOpacity = 0.46;
      var lineMesh = new THREE.LineSegments(lineGeo, lineMat);
      lineMesh.frustumCulled = false;
      group.add(lineMesh);

      var axisLine = makeDashedLine([[AXIS, -2.32, 0.03], [AXIS, 2.42, 0.03]], HEX.bone, 0.17, 0.055, 0.062);
      group.add(axisLine);

      var mainTmp = new Float32Array(NS * 3);
      function mainAt(kk, p, out, off) {
        var delay = (kk / NS) * 0.34 + hashJS(kk * 1.73 + 0.4) * 0.10;
        var e = easeInOut(clamp((p - delay) / 0.56, 0, 1));
        var s = startPos[kk], t = targetPos[kk];
        var sn = Math.sin(Math.PI * e);
        out[off] = s[0] + (t[0] - s[0]) * e + (hashJS(kk * 2.3 + 0.9) - 0.5) * 0.55 * sn;
        out[off + 1] = s[1] + (t[1] - s[1]) * e + 0.42 * sn;
        out[off + 2] = s[2] + (t[2] - s[2]) * e + 0.28 * sn;
        return e;
      }

      function update(t, reduced) {
        var p, cycleOp;
        if (reduced) {
          p = 1; cycleOp = 1;
        } else {
          var cycle = t % 12.0;
          if (cycle >= 10.0) { group.visible = false; return; }
          p = easeInOut(clamp((cycle - 0.35) / 3.9, 0, 1));
          cycleOp = smooth(0, 0.45, cycle) * (1 - smooth(9.2, 9.95, cycle));
        }
        group.visible = true;
        var e, mi;
        for (k = 0; k < NS; k++) {
          e = mainAt(k, p, mainTmp, k * 3);
          posArr[k * 3] = mainTmp[k * 3]; posArr[k * 3 + 1] = mainTmp[k * 3 + 1]; posArr[k * 3 + 2] = mainTmp[k * 3 + 2];
          var c = mix3(startCol[k], targetCol[k], smooth(0.15, 0.9, e));
          colArr[k * 3] = c[0]; colArr[k * 3 + 1] = c[1]; colArr[k * 3 + 2] = c[2];
          mi = mirrorIndex[k];
          if (mi >= 0) {
            var ms = easeInOut(clamp((p - 0.12) / 0.88, 0, 1));
            var grow = 0.15 + 0.85 * ms;
            posArr[mi * 3] = AXIS + (AXIS - mainTmp[k * 3]) * grow;
            posArr[mi * 3 + 1] = mainTmp[k * 3 + 1];
            posArr[mi * 3 + 2] = mainTmp[k * 3 + 2];
            colArr[mi * 3] = c[0]; colArr[mi * 3 + 1] = c[1]; colArr[mi * 3 + 2] = c[2];
          }
        }
        for (li = 0; li < lineEntries.length; li++) {
          var ent = lineEntries[li];
          var va = ent.mirror ? (mirrorIndex[ent.a] >= 0 ? mirrorIndex[ent.a] : ent.a) : ent.a;
          var vb = ent.mirror ? (mirrorIndex[ent.b] >= 0 ? mirrorIndex[ent.b] : ent.b) : ent.b;
          var o = li * 6;
          lineArr[o] = posArr[va * 3]; lineArr[o + 1] = posArr[va * 3 + 1]; lineArr[o + 2] = posArr[va * 3 + 2];
          lineArr[o + 3] = posArr[vb * 3]; lineArr[o + 4] = posArr[vb * 3 + 1]; lineArr[o + 5] = posArr[vb * 3 + 2];
        }
        starGeo.attributes.position.needsUpdate = true;
        starGeo.attributes.aColor.needsUpdate = true;
        lineGeo.attributes.position.needsUpdate = true;
        starMat.userData.baseOpacity = 0.95 * cycleOp;
        lineMat.userData.baseOpacity = 0.46 * cycleOp * smooth(0.52, 1, p);
        axisLine.material.userData.baseOpacity = 0.17 * cycleOp;
        stars.visible = cycleOp > 0.001;
        lineMesh.visible = cycleOp > 0.001;
        axisLine.visible = cycleOp > 0.001;
      }

      return { group: group, update: update };
    }
    function buildExtras8() {
      var group = new THREE.Group();
      var ringData = [];
      var dims = [[1.00, 0.55, 0.28], [1.40, 0.72, 0.17], [1.85, 0.92, 0.09]];
      for (var k = 0; k < 3; k++) {
        var pts = [], rx = dims[k][0], rz = dims[k][1];
        for (var i = 0; i < 96; i++) {
          var a = (i / 96) * TAU;
          pts.push([Math.cos(a) * rx, -2.335 - k * 0.012, Math.sin(a) * rz]);
        }
        var line = makeLineObj(pts, HEX.turq, dims[k][2], 'loop');
        group.add(line);
        ringData.push({ line: line, base: dims[k][2], phase: k * 1.15 });
      }

      var halo = [];
      for (var h = 0; h < 128; h++) {
        var ha = (h / 128) * TAU;
        halo.push([Math.cos(ha) * 2.20, 0.03 + Math.sin(ha) * 2.42, -0.55]);
      }
      var haloLine = makeLineObj(halo, HEX.turq, 0.075, 'loop');
      group.add(haloLine);

      function update(t, reduced) {
        var kt = reduced ? 0 : t;
        for (var r = 0; r < ringData.length; r++) {
          var rd = ringData[r];
          var ps = reduced ? 1 : 1 + 0.045 * Math.sin(kt * 0.9 - rd.phase);
          rd.line.scale.set(ps, 1, ps);
          rd.line.material.userData.baseOpacity = rd.base * (reduced ? 1 : 0.86 + 0.14 * Math.sin(kt * 0.9 - rd.phase));
        }
        var hs = reduced ? 1 : 1 + 0.009 * Math.sin(kt * 0.7);
        haloLine.scale.set(hs, hs, 1);
        haloLine.material.userData.baseOpacity = 0.075;
      }

      return { group: group, update: update };
    }
    function buildExtras9() {
      var group = new THREE.Group();
      var beltRadii = [1.95, 2.15, 2.35], beltOps = [0.16, 0.22, 0.13];
      var BX = 0.10, BZ = 0.06, BY = 0.02;

      /* torus belt around the waist / torso */
      var belt = new THREE.Group();
      belt.position.y = BY;
      belt.rotation.x = BX;
      belt.rotation.z = BZ;
      group.add(belt);
      for (var b = 0; b < beltRadii.length; b++) {
        var bpts = [];
        for (var bi = 0; bi < 140; bi++) {
          var ba = (bi / 140) * TAU, br = beltRadii[b];
          bpts.push([Math.cos(ba) * br, 0, Math.sin(ba) * br]);
        }
        belt.add(makeLineObj(bpts, HEX.turq, beltOps[b], 'loop'));
      }

      /* two large tilted meridian orbits passing in front of and behind the figure */
      function orbitPoint(op, theta, out, off) {
        var x = op.R * Math.cos(theta), y = op.R * Math.sin(theta), z = 0;
        var x1 = x * Math.cos(op.rotY) + z * Math.sin(op.rotY);
        var z1 = -x * Math.sin(op.rotY) + z * Math.cos(op.rotY);
        var x2 = x1 * Math.cos(op.rotZ) - y * Math.sin(op.rotZ);
        var y2 = x1 * Math.sin(op.rotZ) + y * Math.cos(op.rotZ);
        out[off] = x2; out[off + 1] = y2; out[off + 2] = z1;
      }
      var orbitParams = [
        { rotY: 0.62, rotZ: 0.10, R: 2.45, op: 0.27, color: HEX.turq },
        { rotY: -0.62, rotZ: -0.10, R: 2.45, op: 0.21, color: HEX.bone }
      ];
      for (var oi = 0; oi < orbitParams.length; oi++) {
        var opts = orbitParams[oi], optsPts = [], tmpP = [0, 0, 0];
        for (var oq = 0; oq < 220; oq++) {
          orbitPoint(opts, (oq / 220) * TAU, tmpP, 0);
          optsPts.push([tmpP[0], tmpP[1], tmpP[2]]);
        }
        group.add(makeLineObj(optsPts, opts.color, opts.op, 'loop'));
      }

      /* two slow helices winding up through the field */
      function helixR(y) { return 1.28 + 0.16 * Math.sin((y + 2.2) * 1.3); }
      var helixTurns = 2.25;
      for (var hi = 0; hi < 2; hi++) {
        var hpts = [], hoff = hi * Math.PI;
        for (var hq = 0; hq < 180; hq++) {
          var hu = hq / 179, hy = -2.22 + 4.48 * hu, ha = hu * TAU * helixTurns + hoff, hr = helixR(hy);
          hpts.push([Math.cos(ha) * hr, hy, Math.sin(ha) * hr]);
        }
        group.add(makeLineObj(hpts, hi === 0 ? HEX.turq : HEX.bone, hi === 0 ? 0.085 : 0.065, 'line'));
      }

      /* flowing motes */
      var moteData = [];
      var mm = mulberry32(0x90909);
      function addMote(kind, ring, phase, omega, dir, color, size) {
        moteData.push({ kind: kind, ring: ring, phase: phase, omega: omega, dir: dir, color: color, size: size });
      }
      var s, j;
      for (s = 0; s < 3; s++) {
        for (j = 0; j < 70; j++) {
          var c1 = s === 1 ? (mm() < 0.6 ? PAL.bone : PAL.turq) : (mm() < 0.78 ? PAL.turq : PAL.bone);
          addMote(0, s, mm(), 0.68, 1, mul3(c1, 0.66 + 0.34 * mm()), 3.1 + 2.1 * mm());
        }
      }
      for (var o2 = 0; o2 < 2; o2++) {
        for (j = 0; j < 115; j++) {
          var c2 = mm() < 0.7 ? PAL.turq : PAL.bone;
          addMote(1, o2, mm(), 0.58, o2 === 0 ? 1 : -1, mul3(c2, 0.66 + 0.34 * mm()), 3.3 + 2.4 * mm());
        }
      }
      for (var h2 = 0; h2 < 2; h2++) {
        for (j = 0; j < 55; j++) {
          var c3 = mm() < 0.62 ? PAL.turq : PAL.bone;
          addMote(2, h2, mm(), 0.075 + 0.02 * mm(), 1, mul3(c3, 0.6 + 0.36 * mm()), 2.9 + 2.0 * mm());
        }
      }
      var NM9 = moteData.length;
      var mPos9 = new Float32Array(NM9 * 3), mCol9 = new Float32Array(NM9 * 3), mSize9 = new Float32Array(NM9);
      for (j = 0; j < NM9; j++) {
        mCol9[j * 3] = moteData[j].color[0]; mCol9[j * 3 + 1] = moteData[j].color[1]; mCol9[j * 3 + 2] = moteData[j].color[2];
        mSize9[j] = moteData[j].size;
      }
      var motes9 = makeGlowPoints(mPos9, mCol9, mSize9, 0.92);
      group.add(motes9);

      function beltPoint(radius, theta, out, off) {
        var x = radius * Math.cos(theta), z = radius * Math.sin(theta), y = 0;
        var c1 = Math.cos(BX), s1 = Math.sin(BX);
        var y1 = y * c1 - z * s1, z1 = y * s1 + z * c1;
        var c2 = Math.cos(BZ), s2 = Math.sin(BZ);
        out[off] = x * c2 - y1 * s2;
        out[off + 1] = x * s2 + y1 * c2 + BY;
        out[off + 2] = z1;
      }

      function computeMote(md, t, out, off) {
        if (md.kind === 0) {
          beltPoint(beltRadii[md.ring], md.phase * TAU + t * 0.68, out, off);
        } else if (md.kind === 1) {
          orbitPoint(orbitParams[md.ring], md.phase * TAU + md.dir * t * md.omega, out, off);
        } else {
          var u = fract(md.phase + t * md.omega);
          var y = -2.22 + 4.48 * u, ang = u * TAU * helixTurns + md.ring * Math.PI;
          var r = helixR(y);
          out[off] = Math.cos(ang) * r; out[off + 1] = y; out[off + 2] = Math.sin(ang) * r;
        }
      }

      var tmp9 = new Float32Array(3);
      function update(t, reduced) {
        var kt = reduced ? 1.5 : t;
        for (var m = 0; m < NM9; m++) {
          var md = moteData[m];
          computeMote(md, kt, tmp9, 0);
          mPos9[m * 3] = tmp9[0]; mPos9[m * 3 + 1] = tmp9[1]; mPos9[m * 3 + 2] = tmp9[2];
          if (md.kind === 2) {
            var uu = fract(md.phase + kt * md.omega);
            var edge = smooth(0, 0.12, uu) * (1 - smooth(0.88, 1, uu));
            mCol9[m * 3] = md.color[0] * edge; mCol9[m * 3 + 1] = md.color[1] * edge; mCol9[m * 3 + 2] = md.color[2] * edge;
          }
        }
        motes9.geometry.attributes.position.needsUpdate = true;
        motes9.geometry.attributes.aColor.needsUpdate = true;
        var sc = reduced ? 1 : 1 + 0.008 * Math.sin(t * 1.3);
        group.scale.setScalar(sc);
        motes9.material.userData.baseOpacity = reduced ? 0.92 : 0.86 + 0.10 * Math.sin(t * 1.3);
      }

      return { group: group, update: update };
    }
    function buildExtras10() {
      var group = new THREE.Group();
      var LX = -1.72, LY = -0.02, CX = 1.72, CY = -0.02;

      /* left: the same material organism, grey, inert and motionless */
      var grey = mix3(PAL.bone, PAL.ground, 0.62);
      var greyLight = mix3(PAL.bone, PAL.ground, 0.46);
      var ip = [], ic = [], isz = [];
      for (var i = 0; i < N; i++) {
        if (seeds[i] < 0.52) {
          var j = i * 3;
          ip.push(BASE[j] + LX, BASE[j + 1] + LY, BASE[j + 2]);
          var gcol = (i % 7 === 0) ? greyLight : grey;
          var gb = 0.78 + 0.22 * rnd2[i];
          ic.push(gcol[0] * gb, gcol[1] * gb, gcol[2] * gb);
          isz.push(2.7 + 1.15 * rnd3[i]);
        }
      }
      var inert = makeGlowPoints(ip, ic, isz, 0.82);
      group.add(inert);

      /* thin divider between the two comparisons */
      group.add(makeDashedLine([[0, -2.82, 0.04], [0, 2.74, 0.04]], HEX.bone, 0.24, 0.065, 0.075));

      /* right: the same body animated by light */
      var halo1 = [], halo2 = [];
      for (var h = 0; h < 110; h++) {
        var ha = (h / 110) * TAU;
        halo1.push([CX + Math.cos(ha) * 1.05, -2.33, Math.sin(ha) * 0.55]);
        halo2.push([CX + Math.cos(ha) * 1.38, -2.33, Math.sin(ha) * 0.72]);
      }
      var haloLine1 = makeLineObj(halo1, HEX.turq, 0.30, 'loop');
      var haloLine2 = makeLineObj(halo2, HEX.turq, 0.14, 'loop');
      group.add(haloLine1, haloLine2);

      /* vertical streams of light around the animated body */
      var streamColors = [HEX.turq, HEX.bone, HEX.turq, HEX.bone];
      var streamOps = [0.17, 0.10, 0.14, 0.08];
      for (var s = 0; s < 4; s++) {
        var angBase = s * TAU / 4 + 0.4;
        var spts = [];
        for (var q = 0; q < 72; q++) {
          var yy = -2.46 + 4.86 * (q / 71);
          var rad = 0.76 + 0.10 * Math.sin(yy * 1.6 + s * 1.3);
          var ang = angBase + 0.32 * Math.sin(yy * 1.05 + s * 1.7);
          spts.push([CX + rad * Math.cos(ang), yy + CY, rad * 0.55 * Math.sin(ang)]);
        }
        group.add(makeLineObj(spts, streamColors[s], streamOps[s], 'line'));
      }

      /* rising motes of light, each dimming at the ends of its path */
      var NM10 = 130;
      var mr = mulberry32(0xA10A);
      var md = [], mPos = new Float32Array(NM10 * 3), mCol = new Float32Array(NM10 * 3), mSize = new Float32Array(NM10);
      for (var m = 0; m < NM10; m++) {
        md.push({
          phase: mr(),
          baseAng: mr() * TAU,
          turns: (mr() < 0.5 ? 1 : -1) * (0.7 + mr() * 0.8),
          radius: 0.62 + mr() * 0.36,
          zScale: 0.55 + mr() * 0.2,
          speed: 0.11 + mr() * 0.09,
          color: mr() < 0.72 ? PAL.turq : PAL.bone,
          bright: 0.62 + 0.38 * mr()
        });
        mSize[m] = 2.9 + 2.4 * mr();
      }
      var motes10 = makeGlowPoints(mPos, mCol, mSize, 0.92);
      group.add(motes10);

      function update(t, reduced) {
        var kt = reduced ? 1.2 : t;
        for (var m = 0; m < NM10; m++) {
          var d = md[m];
          var u = fract(d.phase + kt * d.speed);
          var y = -2.32 + 4.72 * u;
          var ang = d.baseAng + u * TAU * d.turns + 0.25 * Math.sin(y * 1.3 + d.phase * 8.0);
          var rad = d.radius + 0.08 * Math.sin(y * 1.5 + d.phase * 7.0);
          mPos[m * 3] = CX + rad * Math.cos(ang);
          mPos[m * 3 + 1] = y + CY;
          mPos[m * 3 + 2] = rad * d.zScale * Math.sin(ang);
          var edge = smooth(0, 0.16, u) * (1 - smooth(0.80, 1, u));
          var k = edge * (0.35 + 0.65 * d.bright);
          mCol[m * 3] = d.color[0] * k; mCol[m * 3 + 1] = d.color[1] * k; mCol[m * 3 + 2] = d.color[2] * k;
        }
        motes10.geometry.attributes.position.needsUpdate = true;
        motes10.geometry.attributes.aColor.needsUpdate = true;
        motes10.material.userData.baseOpacity = 0.92;
        var hs = reduced ? 1 : 1 + 0.028 * Math.sin(t * 1.2);
        haloLine1.scale.set(hs, 1, hs);
        haloLine2.scale.set(reduced ? 1 : 1 + 0.035 * Math.sin(t * 1.2 + 0.7), 1, reduced ? 1 : 1 + 0.035 * Math.sin(t * 1.2 + 0.7));
        haloLine1.material.userData.baseOpacity = reduced ? 0.30 : 0.26 + 0.07 * Math.sin(t * 1.2);
        haloLine2.material.userData.baseOpacity = reduced ? 0.14 : 0.13 + 0.04 * Math.sin(t * 1.2 + 0.7);
      }

      return { group: group, update: update };
    }

    var extraBuilders = {
      2: buildExtras2, 3: buildExtras3, 4: buildExtras4, 5: buildExtras5,
      6: buildExtras6, 7: buildExtras7, 8: buildExtras8, 9: buildExtras9, 10: buildExtras10
    };
    var extras = {};
    var SETTLED_T = { 1: 0, 2: 2.5, 3: 4.0, 4: 1.5, 5: 6.0, 6: 4.0, 7: 5.0, 8: 0, 9: 1.5, 10: 1.2 };

    function ensureExtras(n) {
      if (n in extras) return extras[n];
      var builder = extraBuilders[n];
      if (!builder) { extras[n] = null; return null; }
      var ex = builder();
      if (!ex || !ex.group) { extras[n] = null; return null; }
      if (ex.group.parent !== scene3) scene3.add(ex.group);
      ex.group.visible = false;
      ex.fadeMats = collectFadeMats(ex.group);
      ex.fadeMats.forEach(skinMat);
      if (!ex.update) ex.update = function () {};
      extras[n] = ex;
      return ex;
    }

    /* =================================================================
       Projected HTML labels: clamped to the stage and kept apart
       ================================================================= */
    var labelScenes = {};
    var activeLabelScene = 0;
    var _pv = new THREE.Vector3();
    var _cv = new THREE.Vector3();

    function ensureLabelScene(n) {
      if (labelScenes[n]) return labelScenes[n];
      var specs = SCENE_LABELS[n] || [];
      var nodes = [];
      for (var i = 0; i < specs.length; i++) {
        var s = specs[i];
        var el = document.createElement('div');
        el.className = 'scene-label tone-' + (s.tone || 'turq');
        var dot = document.createElement('span');
        dot.className = 'label-dot';
        el.appendChild(dot);
        var txt = document.createElement('span');
        txt.className = 'label-text';
        txt.textContent = s.text;
        el.appendChild(txt);
        els.labels.appendChild(el);
        nodes.push({
          el: el, text: s.text, pos: new THREE.Vector3(s.pos[0], s.pos[1], s.pos[2]),
          w: 0, h: 0, idx: i, prio: s.prio || 0
        });
      }
      labelScenes[n] = { nodes: nodes };
      return labelScenes[n];
    }

    function measureLabels() {
      for (var k in labelScenes) {
        if (!Object.prototype.hasOwnProperty.call(labelScenes, k)) continue;
        var ns = labelScenes[k].nodes;
        for (var i = 0; i < ns.length; i++) {
          ns[i].w = ns[i].el.offsetWidth;
          ns[i].h = ns[i].el.offsetHeight;
        }
      }
    }

    function hideAllLabels() {
      for (var k in labelScenes) {
        if (!Object.prototype.hasOwnProperty.call(labelScenes, k)) continue;
        var ns = labelScenes[k].nodes;
        for (var i = 0; i < ns.length; i++) ns[i].el.classList.remove('is-visible');
      }
    }

    function updateLabels(showAllowed) {
      if (!activeLabelScene) return;
      var sceneLabels = ensureLabelScene(activeLabelScene);
      var ns = sceneLabels.nodes;
      if (!ns.length) return;
      var st = es.stageRect;
      if (!showAllowed || window.innerWidth < 800 || !st) {
        for (var h = 0; h < ns.length; h++) ns[h].el.classList.remove('is-visible');
        return;
      }
      var pad = 10;
      var placed = [];
      var order = ns.slice().sort(function (a, b) { return (b.prio - a.prio) || (a.idx - b.idx); });
      for (var q = 0; q < order.length; q++) {
        var node = order[q], el = node.el;
        if (!node.w || !node.h) { node.w = el.offsetWidth; node.h = el.offsetHeight; }
        var w = node.w || 140, h = node.h || 28;
        _cv.copy(node.pos).applyMatrix4(camera.matrixWorldInverse);
        if (_cv.z > -0.2) { el.classList.remove('is-visible'); continue; }
        _pv.copy(node.pos).project(camera);
        var px = st.x + (_pv.x * 0.5 + 0.5) * st.w;
        var py = st.y + (-_pv.y * 0.5 + 0.5) * st.h;
        if (_pv.z > 1 || px < st.x - 2 || px > st.x + st.w + 2 || py < st.y - 2 || py > st.y + st.h + 2) {
          el.classList.remove('is-visible');
          continue;
        }
        var hx = w * 0.45 + 8, vy = h + 8;
        var cands = [
          [0, 0], [0, -vy], [0, vy], [-hx, 0], [hx, 0],
          [-hx, -vy], [hx, -vy], [-hx, vy], [hx, vy],
          [0, -2 * vy], [0, 2 * vy], [-hx * 1.5, 0], [hx * 1.5, 0],
          [-hx * 1.5, -vy], [hx * 1.5, -vy], [-hx * 1.5, vy], [hx * 1.5, vy],
          [0, -3 * vy], [0, 3 * vy], [-hx, -2 * vy], [hx, -2 * vy], [-hx, 2 * vy], [hx, 2 * vy]
        ];
        var minX = st.x + pad + w * 0.5, maxX = st.x + st.w - pad - w * 0.5;
        var minY = st.y + pad + h * 0.5, maxY = st.y + st.h - pad - h * 0.5;
        if (maxX < minX) { minX = maxX = st.x + st.w * 0.5; }
        if (maxY < minY) { minY = maxY = st.y + st.h * 0.5; }
        var best = null, bestOverlap = Infinity;
        for (var c = 0; c < cands.length; c++) {
          var cx = clamp(px + cands[c][0], minX, maxX);
          var cy = clamp(py + cands[c][1], minY, maxY);
          var r = { x1: cx - w * 0.5 - 4, y1: cy - h * 0.5 - 3, x2: cx + w * 0.5 + 4, y2: cy + h * 0.5 + 3 };
          var overlap = 0;
          for (var p = 0; p < placed.length; p++) {
            var pr = placed[p];
            var ox = Math.min(r.x2, pr.x2) - Math.max(r.x1, pr.x1);
            var oy = Math.min(r.y2, pr.y2) - Math.max(r.y1, pr.y1);
            if (ox > 0 && oy > 0) overlap += ox * oy + 1;
          }
          if (overlap === 0) { best = { x: cx, y: cy, r: r }; bestOverlap = 0; break; }
          if (overlap < bestOverlap) { bestOverlap = overlap; best = { x: cx, y: cy, r: r }; }
        }
        placed.push(best.r);
        el.style.transform = 'translate3d(' + best.x.toFixed(1) + 'px,' + best.y.toFixed(1) + 'px,0) translate(-50%,-50%)';
        if (!el.classList.contains('is-visible')) el.classList.add('is-visible');
      }
    }

    /* =================================================================
       Engine state, camera fit and drag-to-orbit
       ================================================================= */
    var TAN_HALF = Math.tan(34 * Math.PI / 360);
    var es = {
      scene: 0, sceneT: 0, mix: 1, morphProgress: 1, transition: null, presence: 0, uLift: 0,
      s1: { mode: 'hold', t: 0, holdDur: 1.8, dur: 2.5, lowDur: 1.15 },
      cam: { x: 0, y: 0, r: 12 },
      orbit: { yaw: 0, pitch: 0, tYaw: 0, tPitch: 0, dragging: false, pointerId: null, lastX: 0, lastY: 0 },
      stageRect: { x: 0, y: 0, w: 1, h: 1 },
      stageH: 1, stageW: 1, W: 1, H: 1, pr: 1, q: 1, dt: 0.016, frames: 0, slow: 0.016,
      clock: 0, energy: 0, light: false, ptr: { x: 0, y: 0, sx: 0, sy: 0, on: 0, want: 0, seen: false }
    };

    function fitFor(sceneId, aspect) {
      var v = VIEWS[sceneId] || VIEWS[1];
      var a = Math.max(0.2, aspect);
      var rH = v.hh / TAN_HALF;
      var rW = v.hw / (TAN_HALF * a);
      return { x: v.tx, y: v.ty, r: Math.max(rH, rW) * 1.06 };
    }

    function snapCamera() {
      if (!es.scene) return;
      var f = fitFor(es.scene, camera.aspect);
      es.cam.x = f.x; es.cam.y = f.y; es.cam.r = f.r;
      if (!es.orbit.dragging) { es.orbit.tYaw = 0; es.orbit.tPitch = 0; }
      if (state.reduced && !es.orbit.dragging) { es.orbit.yaw = 0; es.orbit.pitch = 0; }
      applyCamera();
    }

    function applyCamera() {
      var o = es.orbit;
      /* a slow sway keeps the depth of the picture visible */
      var yaw = o.yaw + (state.reduced || o.dragging ? 0 : Math.sin(es.clock * 0.23) * 0.07);
      var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch);
      camera.position.set(es.cam.x + sy * cp * es.cam.r, es.cam.y + sp * es.cam.r, cy * cp * es.cam.r);
      camera.lookAt(es.cam.x, es.cam.y, 0);
      camera.updateMatrixWorld();
    }

    function updateCamera(dt) {
      var f = fitFor(es.scene, camera.aspect);
      var k = state.reduced ? 1 : (1 - Math.exp(-dt * 3.2));
      es.cam.x += (f.x - es.cam.x) * k;
      es.cam.y += (f.y - es.cam.y) * k;
      es.cam.r += (f.r - es.cam.r) * k;
      var o = es.orbit;
      if (state.reduced) {
        o.yaw = o.tYaw; o.pitch = o.tPitch;
      } else {
        var dk = 1 - Math.exp(-dt * (o.dragging ? 14 : 2.6));
        o.yaw += (o.tYaw - o.yaw) * dk;
        o.pitch += (o.tPitch - o.pitch) * dk;
        if (!o.dragging) {
          if (Math.abs(o.tYaw) < 1e-5 && Math.abs(o.yaw) < 1e-4) o.yaw = 0;
          if (Math.abs(o.tPitch) < 1e-5 && Math.abs(o.pitch) < 1e-4) o.pitch = 0;
        }
      }
      applyCamera();
    }

    /* pointer: particles part around it, and the world behind shifts a little */
    var ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hitAt = new THREE.Vector3(), front = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    window.addEventListener('pointermove', function (e) {
      es.ptr.x = e.clientX; es.ptr.y = e.clientY; es.ptr.seen = true;
      es.ptr.want = e.target === els.canvas && !es.orbit.dragging ? 1 : 0;
    });
    document.documentElement.addEventListener('pointerleave', function () { es.ptr.want = 0; es.ptr.seen = false; });
    window.addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') { es.ptr.want = 0; es.ptr.seen = false; } });
    function stepPointer(dt) {
      var p = es.ptr, k = 1 - Math.exp(-dt * 4), st = es.stageRect, u = particleMat.uniforms.uPtr.value;
      p.on += ((state.reduced ? 0 : p.want) - p.on) * k;
      p.sx += ((p.seen ? (p.x / es.W) * 2 - 1 : 0) - p.sx) * k; p.sy += ((p.seen ? (p.y / es.H) * 2 - 1 : 0) - p.sy) * k;
      if (p.on > 0.01) {
        ndc.set((p.x - st.x) / st.w * 2 - 1, 1 - (p.y - st.y) / st.h * 2);
        ray.setFromCamera(ndc, camera);
        if (ray.ray.intersectPlane(front, hitAt)) { u.x = hitAt.x; u.y = hitAt.y; }
      }
      u.z = p.on;
    }

    function endDrag(e) {
      var o = es.orbit;
      if (!o.dragging) return;
      if (e && e.pointerId !== undefined && o.pointerId !== null && e.pointerId !== o.pointerId) return;
      o.dragging = false;
      o.pointerId = null;
      o.tYaw = 0; o.tPitch = 0;
      if (state.reduced) { o.yaw = 0; o.pitch = 0; applyCamera(); }
      document.body.classList.remove('is-dragging');
    }

    els.canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var o = es.orbit;
      if (o.dragging) return;
      o.dragging = true;
      o.pointerId = e.pointerId;
      o.lastX = e.clientX; o.lastY = e.clientY;
      try { els.canvas.setPointerCapture(e.pointerId); } catch (err) { /* not fatal */ }
      document.body.classList.add('is-dragging');
      e.preventDefault();
    });
    els.canvas.addEventListener('pointermove', function (e) {
      var o = es.orbit;
      if (!o.dragging || (o.pointerId !== null && e.pointerId !== o.pointerId)) return;
      var dx = e.clientX - o.lastX, dy = e.clientY - o.lastY;
      o.lastX = e.clientX; o.lastY = e.clientY;
      o.tYaw = clamp(o.tYaw - dx * 0.0052, -1.12, 1.12);
      o.tPitch = clamp(o.tPitch + dy * 0.0034, -0.42, 0.58);
      if (state.reduced) { o.yaw = o.tYaw; o.pitch = o.tPitch; applyCamera(); }
      e.preventDefault();
    });
    els.canvas.addEventListener('pointerup', endDrag);
    els.canvas.addEventListener('pointercancel', endDrag);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    els.canvas.addEventListener('lostpointercapture', function () { if (es.orbit.dragging) endDrag(); });
    window.addEventListener('blur', function () { if (es.orbit.dragging) endDrag(); });
    els.canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    /* =================================================================
       Scene changes and the shared update loop
       ================================================================= */
    function resetS1() {
      es.s1 = { mode: 'hold', t: 0, holdDur: 1.8, dur: 2.5, lowDur: 1.15 };
    }

    function setS1BasePose() {
      writeFromTo(getSlumped(), getTarget(1));
      markAttrsDirty();
    }

    function updateS1Loop(dt) {
      var s = es.s1;
      s.t += dt;
      if (s.mode === 'hold') {
        if (s.t >= s.holdDur) {
          setS1BasePose();
          es.mix = 1;           /* both poses are the upright body at mix 1, so this reset is invisible */
          s.mode = 'down'; s.t = 0;
        }
      } else if (s.mode === 'down') {
        var p = clamp(s.t / s.dur, 0, 1);
        es.mix = 1 - easeInOut(p);
        if (p >= 1) { es.mix = 0; s.mode = 'low'; s.t = 0; }
      } else if (s.mode === 'low') {
        es.mix = 0;
        if (s.t >= s.lowDur) { s.mode = 'up'; s.t = 0; }
      } else if (s.mode === 'up') {
        var p2 = clamp(s.t / s.dur, 0, 1);
        es.mix = easeInOut(p2);
        if (p2 >= 1) { es.mix = 1; s.mode = 'hold'; s.t = 0; s.holdDur = 2.0; }
      }
    }

    function go(n, opts) {
      opts = opts || {};
      var initial = !!opts.initial || es.scene === 0;
      ensureExtras(n);
      ensureLabelScene(n);
      var target = getTarget(n);
      var id;

      if (initial) {
        hideAllLabels();
        es.scene = n; es.sceneT = 0; es.uLift = n === 8 ? 1 : 0;
        if (!state.reduced && n === 1) {
          writeFromTo(getSlumped(), target);
          es.mix = 0; es.morphProgress = 0; es.presence = 0;
          es.transition = { t: 0, dur: 3.0 };
        } else {
          writeFromTo(target, target);
          es.mix = 1; es.morphProgress = 1; es.presence = state.reduced ? 1 : 0;
          es.transition = null;
        }
        markAttrsDirty();
        resetS1();
        es.orbit.tYaw = 0; es.orbit.tPitch = 0;
        if (state.reduced) { es.orbit.yaw = 0; es.orbit.pitch = 0; }
        snapCamera();
        activeLabelScene = n;
        for (id in extras) if (extras[id]) extras[id].group.visible = false;
        return;
      }

      /* capture whatever is on screen right now, then morph to the new target */
      captureCurrentToFrom(es.mix, es.scene, es.sceneT, es.uLift > 0.5);
      if (state.reduced) {
        buf.posFrom.set(target.pos); buf.posTo.set(target.pos);
        buf.colFrom.set(target.col); buf.colTo.set(target.col);
        buf.sizeFrom.set(target.size); buf.sizeTo.set(target.size);
        es.mix = 1; es.transition = null; es.morphProgress = 1; es.presence = 1;
      } else {
        buf.posTo.set(target.pos); buf.colTo.set(target.col); buf.sizeTo.set(target.size);
        es.mix = 0; es.transition = { t: 0, dur: 1.85 }; es.morphProgress = 0; es.presence = 0;
      }
      markAttrsDirty();
      es.scene = n; es.sceneT = 0; es.uLift = n === 8 ? 1 : 0;
      resetS1();
      hideAllLabels();
      activeLabelScene = n;
      for (id in extras) if (extras[id]) extras[id].group.visible = false;
      es.orbit.dragging = false; es.orbit.pointerId = null; es.orbit.tYaw = 0; es.orbit.tPitch = 0;
      document.body.classList.remove('is-dragging');
      /* arrive with a small turn of the camera, from alternate sides */
      if (!state.reduced) { es.orbit.yaw = clamp(es.orbit.yaw + (n % 2 ? 0.55 : -0.55), -0.9, 0.9); es.cam.r *= 1.12; }
      if (state.reduced) { es.orbit.yaw = 0; es.orbit.pitch = 0; snapCamera(); }
    }

    function settleCurrent() {
      var tgt = getTarget(es.scene);
      buf.posFrom.set(tgt.pos); buf.posTo.set(tgt.pos);
      buf.colFrom.set(tgt.col); buf.colTo.set(tgt.col);
      buf.sizeFrom.set(tgt.size); buf.sizeTo.set(tgt.size);
      markAttrsDirty();
      es.mix = 1; es.morphProgress = 1; es.presence = 1; es.transition = null;
      resetS1();
      es.orbit.tYaw = 0; es.orbit.tPitch = 0; es.orbit.yaw = 0; es.orbit.pitch = 0;
      es.orbit.dragging = false; es.orbit.pointerId = null;
      document.body.classList.remove('is-dragging');
      snapCamera();
    }

    function setReduced(flag) {
      if (flag) {
        settleCurrent();
      } else {
        es.sceneT = 0;
        if (es.scene === 1) resetS1();
      }
    }

    function step(dt) {
      var reduced = state.reduced;
      es.sceneT += dt; es.clock += dt;
      es.energy += (player.energy() - es.energy) * (1 - Math.exp(-dt * 11));
      particleMat.uniforms.uEnergy.value = reduced ? 0 : es.energy;
      haloMat.uniforms.uOpacity.value = (skinLight ? 0.022 : 0.026) + (reduced ? 0 : es.energy * 0.045);
      stepTheme(dt); stepPointer(dt);
      /* points shrink with the figure, so a small figure does not burn out to white */
      pixelRatio = es.pr * clamp(es.stageH / (2 * TAN_HALF * es.cam.r) / 112, 0.42, 1.5);
      if (reduced) {
        es.mix = 1; es.morphProgress = 1; es.presence = 1; es.transition = null;
      } else if (es.transition) {
        es.transition.t += dt;
        var p = clamp(es.transition.t / es.transition.dur, 0, 1);
        es.morphProgress = p;
        es.mix = easeInOut(p);
        es.presence = smooth(0.2, 0.8, p);
        if (p >= 1) {
          es.mix = 1; es.morphProgress = 1; es.presence = 1; es.transition = null;
          if (es.scene === 1) resetS1();
        }
      } else {
        es.presence = Math.min(1, es.presence + dt / 0.75);
        if (es.scene === 1) updateS1Loop(dt);
      }

      updateCamera(dt);

      var u = particleMat.uniforms;
      u.uMix.value = es.mix;
      u.uPixelRatio.value = pixelRatio;
      u.uCamDist.value = es.cam.r;
      if (reduced) u.uTime.value = es.scene === 8 ? 80.0 : 1.0;
      else u.uTime.value = es.scene === 8 ? (es.sceneT % LOOP8) : es.sceneT;
      u.uLift.value = es.scene === 8 ? 1.0 : 0.0;

      var exTime = reduced ? (SETTLED_T[es.scene] || 0) : es.sceneT;
      for (var id in extras) {
        if (!Object.prototype.hasOwnProperty.call(extras, id)) continue;
        var ex = extras[id];
        if (!ex) continue;
        if (parseInt(id, 10) === es.scene) {
          ex.group.visible = true;
          ex.update(exTime, reduced);
          setGroupFade(ex, es.presence);
          for (var mi = 0; mi < ex.fadeMats.length; mi++) {
            var mm = ex.fadeMats[mi];
            if (mm.userData.isExtraGlow) {
              mm.uniforms.uPixelRatio.value = pixelRatio;
              mm.uniforms.uCamDist.value = es.cam.r;
              mm.uniforms.uSizeScale.value = 1.0;
            }
          }
        } else {
          ex.group.visible = false;
        }
      }

      var labelsAllowed = window.innerWidth >= 800 && es.morphProgress >= 0.66 && (reduced || es.presence >= 0.55);
      updateLabels(labelsAllowed);
      sound.tick(es.scene, es.sceneT, es.mix, reduced);
    }

    function render() {
      var W = es.W, H = es.H;
      if (W < 2 || H < 2) return;
      var st = es.stageRect;
      var vx = st.x, vy = H - st.y - st.h, vw = Math.max(1, st.w), vh = Math.max(1, st.h);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, W, H);
      renderer.setScissor(0, 0, W, H);
      renderer.clear(true, true, true);
      backdrop.setCentre((st.x + st.w * 0.5) / W, (st.y + st.h * 0.46) / H);
      backdrop.render(renderer, es.clock, es.dt, { energy: state.reduced ? 0 : es.energy, px: state.reduced ? 0 : es.ptr.sx, py: state.reduced ? 0 : es.ptr.sy, aspect: W / H, reduced: state.reduced });
      renderer.setViewport(vx, vy, vw, vh);
      renderer.setScissor(vx, vy, vw, vh);
      renderer.setScissorTest(true);
      renderer.render(scene3, camera);
      renderer.setScissorTest(false);
    }

    /* =================================================================
       Layout, resize observer, render loop and pause-on-hidden
       ================================================================= */
    function layout() {
      var W = Math.max(1, window.innerWidth), H = Math.max(1, window.innerHeight);
      var pr = Math.min(2, Math.max(1, window.devicePixelRatio || 1)) * es.q;
      if (W !== es.W || H !== es.H || pr !== es.pr) {
        es.W = W; es.H = H; es.pr = pr;
        renderer.setPixelRatio(pr);
        renderer.setSize(W, H, false);
        pixelRatio = pr;
        particleMat.uniforms.uPixelRatio.value = pr;
        for (var id in extras) {
          if (!Object.prototype.hasOwnProperty.call(extras, id)) continue;
          var ex = extras[id];
          if (!ex) continue;
          for (var i = 0; i < ex.fadeMats.length; i++) {
            var m = ex.fadeMats[i];
            if (m.userData.isExtraGlow) m.uniforms.uPixelRatio.value = pr;
          }
        }
      }
      var rect = els.stage.getBoundingClientRect();
      es.stageRect = { x: rect.left, y: rect.top, w: Math.max(1, rect.width), h: Math.max(1, rect.height) };
      es.stageW = es.stageRect.w; es.stageH = es.stageRect.h;
      /* point size follows the stage height, so small stages do not burn out to white */
      pixelRatio = es.pr * clamp(es.stageH / 660, 0.55, 1.4);
      var aspect = es.stageW / es.stageH;
      if (Math.abs(camera.aspect - aspect) > 1e-5) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
      measureLabels();
      if (es.scene) snapCamera();
    }

    window.addEventListener('resize', layout);
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () { layout(); });
      ro.observe(els.stage);
      ro.observe(els.controls);
    }
    if (document.fonts) {
      if (document.fonts.ready && document.fonts.ready.then) {
        document.fonts.ready.then(function () { measureLabels(); layout(); });
      }
      if (document.fonts.addEventListener) {
        document.fonts.addEventListener('loadingdone', function () { measureLabels(); layout(); });
      }
    }

    var rafId = 0, lastNow = 0, hiddenPause = false;
    function frame(now) {
      rafId = 0;
      if (hiddenPause) return;
      var dt = lastNow ? Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000)) : 0.016;
      lastNow = now;
      es.dt = dt;
      step(dt);
      render();
      /* slow graphics: lower the resolution a step at a time instead of stuttering */
      es.slow = es.slow * 0.97 + dt * 0.03;
      if (++es.frames > 120 && es.slow > 1 / 36 && es.q > 0.55) { es.q *= 0.8; es.frames = 0; layout(); }
      rafId = window.requestAnimationFrame(frame);
    }
    function startLoop() {
      if (hiddenPause || rafId) return;
      lastNow = 0;
      rafId = window.requestAnimationFrame(frame);
    }
    function stopLoop() {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
    }
    function onVisibility() {
      hiddenPause = !!document.hidden;
      if (hiddenPause) stopLoop();
      else startLoop();
    }
    document.addEventListener('visibilitychange', onVisibility);

    els.canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault(); hiddenPause = true; stopLoop(); hideAllLabels(); enterFallback('webgl');
    });
    els.canvas.addEventListener('webglcontextrestored', function () {
      hiddenPause = !!document.hidden; hideFallback(); es.W = 0; layout(); startLoop();
    });

    /* initial sizing and render loop; go() is called immediately afterwards by init() */
    layout();
    startLoop();

    return {
      go: go,
      setTheme: setTheme,
      setReduced: setReduced
    };
  }

  /* =====================================================================
     Initialisation
     ===================================================================== */
  function init() {
    buildNumberButtons();
    buildThemes();
    paintOptions();

    els.prevBtn.addEventListener('click', function () { goScene(state.scene - 1); });
    els.nextBtn.addEventListener('click', function () { goScene(state.scene + 1); });
    els.playBtn.addEventListener('click', player.toggle);
    els.replayBtn.addEventListener('click', player.replay);
    els.beginBtn.addEventListener('click', function () {
      if (!prefs.voice) setPref('voice', true);
      if (state.scene === LAST) goScene(0);
      player.replay();
    });
    els.browseBtn.addEventListener('click', function () { player.set(false); goScene(1); });
    els.seek.addEventListener('input', function () { player.seek(els.seek.value / 1000, false); });
    els.seek.addEventListener('change', function () { player.seek(els.seek.value / 1000, true); });
    els.voiceBtn.addEventListener('click', toggleVoice);
    els.autoBtn.addEventListener('click', function () { setPref('auto', !prefs.auto); });
    els.voiceVol.addEventListener('input', function () { setPref('voiceVol', +els.voiceVol.value); player.refresh(); });
    els.musicVol.addEventListener('input', function () { setPref('musicVol', +els.musicVol.value); sound.level(); });
    els.rates.addEventListener('click', function (e) {
      var r = parseFloat(e.target.getAttribute('data-rate'));
      if (r) { setPref('rate', r); player.refresh(); }
    });
    popover(els.themeBtn, els.themePop, function () { return els.themeList.querySelector('[aria-checked="true"]'); });
    popover(els.audioBtn, els.audioPop, function () { return els.voiceBtn; });
    if (player.fixedVolume) els.voiceVol.style.visibility = 'hidden';   /* iPhone and iPad: the side buttons set the voice */
    sound.init();

    window.addEventListener('keydown', function (e) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      var tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input') return;
      var k = e.key.toLowerCase();
      if (k === 'arrowleft') { e.preventDefault(); goScene(state.scene - 1); }
      else if (k === 'arrowright') { e.preventDefault(); goScene(state.scene + 1); }
      else if (k === ' ' && tag !== 'button') { e.preventDefault(); if (!e.repeat) player.toggle(); }
      else if (k === 'm' && !e.repeat) sound.toggle();
      else if (k === 'v' && !e.repeat) toggleVoice();
    });
    window.addEventListener('hashchange', function () { goScene(parseSceneHash(window.location.hash), { skipHash: true }); });

    if (reduceQuery && reduceQuery.addEventListener) {
      reduceQuery.addEventListener('change', function () {
        state.reduced = !!reduceQuery.matches;
        if (engine) engine.setReduced(state.reduced);
      });
    }

    try {
      if (typeof THREE === 'undefined') throw { code: 'three' };
      engine = createEngine();
      hideFallback();
    } catch (err) {
      engine = null;
      if (window.console) console.warn('Organon particle stage unavailable:', err && err.message ? err.message : err);
      enterFallback(err && (err.code === 'three' || err.code === 'webgl') ? err.code : 'other');
    }

    applyTheme(prefs.theme, true);
    goScene(parseSceneHash(window.location.hash), { initial: true, skipHash: true });

    window.__organon = {
      go: function (n) { return goScene(n); },
      current: function () { return state.scene; },
      theme: function (id) { applyTheme(id); },
      sound: sound.probe, voice: player.probe, ready: true
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
