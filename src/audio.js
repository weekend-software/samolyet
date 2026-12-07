// Audio — Web Audio API engine hum and effect sounds.
// Lazy-initialised on the first user gesture (browser autoplay policy).
// The engine hum is kept quiet and smooth so it never gets annoying.
(function () {
  var ctx = null;
  var engineOsc = null;
  var engineGain = null;
  var engineFilter = null;
  var enabled = false;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();

    // Engine: triangle oscillator -> lowpass -> gentle gain -> speakers.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'triangle';
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 500;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();

    enabled = true;
    return true;
  }

  // t: 0 (idle/slow) .. 1 (cruise/max). Drives pitch and loudness so the tone
  // rises as the plane speeds up and falls as it slows down.
  function setEngineSpeed(t) {
    if (!enabled) return;
    t = Math.max(0, Math.min(1, t || 0));
    var now = ctx.currentTime;
    // Pitch rises with speed: ~60 Hz idle -> ~250 Hz at max.
    var freq = 60 + t * 190;
    engineOsc.frequency.setTargetAtTime(freq, now, 0.1);
    engineFilter.frequency.setTargetAtTime(400 + t * 1400, now, 0.1);
    // Keep it a quiet background hum; never harsh.
    var gain = 0.03 + t * 0.03;
    engineGain.gain.setTargetAtTime(gain, now, 0.15);
  }

  // A bright two-tone "ding-dong" victory chime.
  function playDingDong() {
    if (!enabled) return;
    var now = ctx.currentTime;
    var notes = [880, 659];
    for (var i = 0; i < 2; i++) {
      var t = now + i * 0.18;
      var osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.10, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.32);
    }
  }

  // One short gull scream: a squeal that slides down, band-passed so it reads
  // as a bird rather than a raw oscillator.
  function scheduleGullCry(start, volume) {
    var osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    var osc2 = ctx.createOscillator();
    osc2.type = 'square';
    var filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1900;
    filt.Q.value = 3;
    var g = ctx.createGain();
    g.gain.value = 0;
    osc.connect(filt);
    osc2.connect(filt);
    filt.connect(g);
    g.connect(ctx.destination);

    osc.frequency.setValueAtTime(1500, start);
    osc.frequency.linearRampToValueAtTime(2400, start + 0.05);
    osc.frequency.linearRampToValueAtTime(900, start + 0.30);
    osc2.frequency.setValueAtTime(1520, start);
    osc2.frequency.linearRampToValueAtTime(2380, start + 0.05);
    osc2.frequency.linearRampToValueAtTime(950, start + 0.30);

    var peak = 0.055 + 0.05 * Math.max(0, Math.min(1, volume));
    g.gain.linearRampToValueAtTime(peak, start + 0.03);
    g.gain.linearRampToValueAtTime(0.0001, start + 0.34);

    osc.start(start);
    osc2.start(start);
    osc.stop(start + 0.36);
    osc2.stop(start + 0.36);
  }

  // A gull call is usually a quick double scream. `volume` is 0..1.
  function playGull(volume) {
    if (!enabled) return;
    var v = volume == null ? 0.6 : Math.max(0, Math.min(1, volume));
    var start = ctx.currentTime;
    scheduleGullCry(start + 0.02, v);
    scheduleGullCry(start + 0.24, v * 0.7);
  }

  // A two-tone traffic horn: short beeps of square tone through a lowpass.
  // `volume` is 0..1.
  function playHorn(volume) {
    if (!enabled) return;
    var v = volume == null ? 0.5 : Math.max(0, Math.min(1, volume));
    if (v <= 0) return;
    var now = ctx.currentTime;
    for (var pair = 0; pair < 2; pair++) {
      var osc = ctx.createOscillator();
      osc.type = pair === 0 ? 'square' : 'sawtooth';
      var filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 700;
      var g = ctx.createGain();
      g.gain.value = 0;
      osc.connect(filt);
      filt.connect(g);
      g.connect(ctx.destination);
      osc.frequency.setValueAtTime(pair === 0 ? 220 : 277, now);
      var start = now + pair * 0.01;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(0.05 + 0.10 * v, start + 0.04);
      g.gain.linearRampToValueAtTime(0.001, start + 0.32);
      osc.start(start);
      osc.stop(start + 0.34);
    }
  }

  // A fast-beeping "mayday" alarm: short triple-beep of a chattering tone.
  function playMayday() {
    if (!enabled) return;
    var now = ctx.currentTime;
    for (var i = 0; i < 3; i++) {
      var t = now + i * 0.18;
      var osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1180, t);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.06, t + 0.02);
      g.gain.linearRampToValueAtTime(0.001, t + 0.11);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    }
  }

  // Short buzzer-like "bzzt"/"bzzzzt" tone: pulsed square through a lowpass.
  function buzzyBzzt(start, dur, pulses, volume) {
    var osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(90, start);
    var filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 320;
    var g = ctx.createGain();
    g.gain.value = 0;
    var step = dur / pulses;
    for (var i = 0; i < pulses; i++) {
      var ts = start + i * step;
      g.gain.setValueAtTime(0, ts);
      g.gain.linearRampToValueAtTime(0.06 * volume, ts + 0.03);
      g.gain.linearRampToValueAtTime(0.001, ts + step * 0.8);
    }
    osc.connect(filt);
    filt.connect(g);
    g.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  // A "bzzzzt" buzz, then low mumbling syllables, then a final "bzzt" —
  // the sound of a radio tower announcement.
  function playRadioComms() {
    if (!enabled) return;
    var now = ctx.currentTime;
    // bzzzzt
    buzzyBzzt(now, 0.34, 3, 1.2);
    // mumbling syllables
    var t = now + 0.42;
    var syllables = 3 + Math.floor(Math.random() * 3);
    for (var i = 0; i < syllables; i++) {
      var syl = 0.14 + Math.random() * 0.12;
      var freq = 140 + Math.random() * 140;
      var osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.linearRampToValueAtTime(freq * (0.8 + Math.random() * 0.35), t + syl);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.075, t + 0.03);
      g.gain.linearRampToValueAtTime(0.001, t + syl);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + syl + 0.02);
      t += syl + 0.05 + Math.random() * 0.04;
    }
    // final bzzt
    buzzyBzzt(t + 0.02, 0.14, 2, 1.0);
  }

  // A low, rolling thunder rumble: filtered noise burst + low sine.
  function playThunder() {
    if (!enabled) return;
    var now = ctx.currentTime;
    var bufferSize = Math.floor(ctx.sampleRate * 1.2);
    var buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    var noise = ctx.createBufferSource();
    noise.buffer = buffer;
    var filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 120;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    noise.connect(filt);
    filt.connect(g);
    g.connect(ctx.destination);
    noise.start(now);

    var osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(48, now);
    osc.frequency.linearRampToValueAtTime(32, now + 1.2);
    var og = ctx.createGain();
    og.gain.setValueAtTime(0.18, now);
    og.gain.linearRampToValueAtTime(0.001, now + 1.2);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.25);
  }


  // A rare, deep ship horn — a low "туу-уу" for large vessels.
  // `volume` is 0..1.
  function playShipHorn(volume) {
    if (!enabled) return;
    var v = volume == null ? 0.5 : Math.max(0, Math.min(1, volume));
    if (v <= 0) return;
    var now = ctx.currentTime;
    var osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(96, now);
    osc.frequency.setValueAtTime(110, now + 0.12);
    osc.frequency.linearRampToValueAtTime(92, now + 0.95);
    var filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 320;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.16 * v, now + 0.09);
    g.gain.setValueAtTime(0.16 * v, now + 0.75);
    g.gain.linearRampToValueAtTime(0.001, now + 1.05);
    osc.connect(filt);
    filt.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.1);
  }

  // A small pleasure boat's "party" jingle — a happy ascending arpeggio.
  // `volume` is 0..1.
  function playPleasureJingle(volume) {
    if (!enabled) return;
    var v = volume == null ? 0.5 : Math.max(0, Math.min(1, volume));
    if (v <= 0) return;
    var now = ctx.currentTime;
    var notes = [659, 784, 988, 1319];
    for (var i = 0; i < notes.length; i++) {
      var t = now + i * 0.14;
      var osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.09 * v, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.20);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    }
  }

  function suspend() { if (ctx && ctx.state === 'running') ctx.suspend(); }
  function resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); }

  globalThis.Sound = {
    init: function () { return ensureContext(); },
    setEngineSpeed: setEngineSpeed,
    playGull: playGull,
    playThunder: playThunder,
    playHorn: playHorn,
    playDingDong: playDingDong,
    playMayday: playMayday,
    playRadioComms: playRadioComms,
    playShipHorn: playShipHorn,
    playPleasureJingle: playPleasureJingle,
    suspend: suspend,
    resume: resume,
    isReady: function () { return enabled; }
  };
})();
