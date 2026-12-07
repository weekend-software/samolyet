// Audio — Web Audio API engine hum + pilot-yawn SFX.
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

  // A single yawn: an "ahhh" that rises then falls. Soft and voiced.
  function playYawn() {
    if (!enabled) return;
    var now = ctx.currentTime;
    var osc = ctx.createOscillator();
    osc.type = 'triangle';
    var g = ctx.createGain();
    g.gain.value = 0;
    var filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 900;
    osc.connect(filt);
    filt.connect(g);
    g.connect(ctx.destination);

    var t = now + 0.02;
    osc.frequency.setValueAtTime(170, t);
    osc.frequency.linearRampToValueAtTime(250, t + 0.18);
    osc.frequency.linearRampToValueAtTime(130, t + 0.62);
    g.gain.linearRampToValueAtTime(0.11, t + 0.22);
    g.gain.linearRampToValueAtTime(0.001, t + 0.66);
    osc.start(t);
    osc.stop(t + 0.7);
  }

  function suspend() { if (ctx && ctx.state === 'running') ctx.suspend(); }
  function resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); }

  globalThis.Sound = {
    init: function () { return ensureContext(); },
    setEngineSpeed: setEngineSpeed,
    playYawn: playYawn,
    suspend: suspend,
    resume: resume,
    isReady: function () { return enabled; }
  };
})();
