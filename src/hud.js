// DOM HUD — reads window.__game.state and updates the DOM.
(function () {
  function el(id) { return document.getElementById(id); }

  function update(state) {
    if (!state) return;
    // GPS device (score / rings / streak)
    var score = el('hud-score');
    if (score) score.textContent = state.score;
    var rings = el('hud-rings');
    if (rings) rings.textContent = 'Rings: ' + state.ringsPassed;
    var streak = el('hud-streak');
    if (streak) streak.textContent = 'Streak: ' + state.streak;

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
      ring.style.transform = 'rotate(' + (-bearing) + 'deg) translate(0, -30px)';
    }

    // Speedometer
    var speed = el('hud-speed');
    if (speed) speed.innerHTML = Math.round(state.speed) + ' <small>m/s</small>';
    var fill = el('speed-fill');
    if (fill) fill.style.width = Math.min(100, (state.speed / 330) * 100) + '%';

    // FPS counter
    var fps = el('fps');
    if (fps) fps.textContent = (state.fps || 0) + ' FPS';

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
