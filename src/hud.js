// DOM HUD — reads window.__game.state and updates the DOM.
(function () {
  function el(id) { return document.getElementById(id); }

  function update(state) {
    if (!state) return;
    var score = el('hud-score');
    if (score) score.textContent = state.score;
    var rings = el('hud-rings');
    if (rings) rings.textContent = 'Rings: ' + state.ringsPassed;
    var streak = el('hud-streak');
    if (streak) streak.textContent = 'Streak: ' + state.streak;
    var alt = el('hud-alt');
    if (alt) alt.textContent = 'Altitude: ' + Math.round(state.altitude) + 'm';
    var speed = el('hud-speed');
    if (speed) speed.textContent = 'Speed: ' + Math.round(state.speed) + ' m/s';
    var arrow = el('hud-arrow');
    if (arrow) {
      var angle = state.arrowAngle || 0;
      arrow.style.transform = 'rotate(' + (-angle) + 'deg)';
    }
    var crash = el('hud-crash');
    if (crash) {
      crash.textContent = state.crashed ? 'Crashed! Respawning...' : '';
      crash.style.display = state.crashed ? 'block' : 'none';
    }
  }

  window.__hud = { update: update };
})();
