// DOM HUD — reads window.__game.state and updates the DOM.
(function () {
  function el(id) { return document.getElementById(id); }

  function update(state) {
    if (!state) return;
    // GPS device (score / rings / streak)
    var score = el('hud-score');
    if (score) score.textContent = state.score;
    var mult = el('hud-multiplier');
    var R = globalThis.Rings;
    var streakMult = 1;
    if (R && typeof R.streakMultiplier === 'function') {
      streakMult = R.streakMultiplier(state.streak);
    }
    if (mult) {
      var speedMult = (R && typeof R.speedMultiplier === 'function')
        ? R.speedMultiplier(state.speed)
        : (state.lastSpeedMultiplier != null ? state.lastSpeedMultiplier : 1);
      var m = speedMult * streakMult;
      mult.textContent = '×' + (Math.round(m * 10) / 10).toFixed(1);
      mult.style.color = m >= 5 ? '#ff8a5c' : (m >= 2 ? '#ffd479' : '#9fd4ff');
    }
    var rings = el('hud-rings');
    if (rings) rings.textContent = 'Rings: ' + state.ringsPassed;
    var streak = el('hud-streak');
    if (streak) {
      var sm = Math.round(streakMult * 10) / 10;
      streak.textContent = 'Streak: ' + state.streak + ' (×' + sm.toFixed(1) + ')';
    }

    // Altimeter
    var alt = el('hud-alt');
    if (alt) alt.textContent = Math.round(state.altitude) + 'm';
    var marker = el('alt-marker');
    if (marker) {
      var t = Math.max(0, Math.min(1, state.altitude / 300));
      marker.style.top = (100 - t * 100) + '%';
    }

    // Compass — dial rotates with heading, ring arrow points at the ring
    var dial = el('compass-dial');
    if (dial) dial.style.transform = 'rotate(' + ((state.heading || 0) * 180 / Math.PI) + 'deg)';
    var ring = el('compass-ring');
    if (ring) {
      var bearing = state.arrowAngle || 0;
      ring.style.transform = 'rotate(' + (-bearing) + 'deg) translate(-4px, -44px)';
    }

    // Autopilot chip
    var chip = el('autopilot-chip');
    if (chip) {
      var on = !!state.autopilotEnabled;
      chip.classList.toggle('on', on);
      var label = chip.querySelector('.auto-label');
      if (label) label.textContent = on ? 'AUTOPILOT ON' : 'AUTOPILOT OFF';
    }

    // Speedometer
    var speed = el('hud-speed');
    if (speed) speed.innerHTML = Math.round(state.speed) + ' <small>m/s</small>';
    var fill = el('speed-fill');
    if (fill) fill.style.width = Math.min(100, (state.speed / 330) * 100) + '%';

    // FPS counter
    var fps = el('fps');
    if (fps) fps.textContent = (state.fps || 0) + ' FPS';

    // Fatigue / pilot stamina meter.
    // Starts full green and drains downward, turning redder as energy is spent.
    var fatFill = el('fatigue-fill');
    var e = Math.max(0, Math.min(100, state.fatigue));
    if (fatFill) {
      fatFill.style.height = e + '%';
      // Hue sweeps from green (140) at full to red (0) at empty.
      var hue = (e / 100) * 140;
      fatFill.style.background =
        'linear-gradient(to bottom, hsl(' + hue + ', 85%, 60%), hsl(' + (hue * 0.85) + ', 80%, 46%))';
    }
    var fatVal = el('hud-fatigue');
    if (fatVal) fatVal.textContent = Math.round(e) + '%';

    // Radio notification
    var radio = el('radio-notification');
    var radioText = el('radio-text');
    if (radio && radioText) {
      if (state.notification) {
        radio.style.display = 'block';
        radioText.textContent = state.notification;
      } else {
        radio.style.display = 'none';
      }
    }

    // Crash message
    var crash = el('hud-crash');
    if (crash) {
      crash.textContent = state.crashed ? 'Crashed! Respawning...' : '';
      crash.style.display = state.crashed ? 'block' : 'none';
    }
  }

  window.__hud = { update: update };
})();
