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
    suspend: suspend,
    resume: resume,
    isReady: function () { return enabled; }
  };
})();
