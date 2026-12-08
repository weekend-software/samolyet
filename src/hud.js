// DOM HUD — reads window.__game.state and updates the DOM.
(function () {
  function el(id) { return document.getElementById(id); }

  var D = 20; // Constant distance between major ticks in pixels

  function getPosition(h) {
    if (h < 100) return h * (D / 10);
    if (h < 1000) return (100 * (D / 10)) + (h - 100) * (D / 100);
    return (100 * (D / 10)) + (900 * (D / 100)) + (h - 1000) * (D / 1000);
  }

  function generateScale() {
    var scale = el('alt-scale');
    if (!scale) return;
    var html = '';
    // Segment 1: 0-100m (every 10m)
    for (var i = 0; i <= 100; i += 10) {
      html += '<div class="scale-tick" style="top: ' + (-getPosition(i)) + 'px"><span class="scale-num">' + i + '</span></div>';
    }
    // Segment 2: 100-1000m (every 100m)
    for (var i = 200; i <= 1000; i += 100) {
      html += '<div class="scale-tick" style="top: ' + (-getPosition(i)) + 'px"><span class="scale-num">' + i + '</span></div>';
    }
    // Segment 3: 1000-10000m (every 1000m)
    for (var i = 2000; i <= 10000; i += 1000) {
      html += '<div class="scale-tick" style="top: ' + (-getPosition(i)) + 'px"><span class="scale-num">' + i + '</span></div>';
    }
    scale.innerHTML = '<div id="next-ring-marker" class="next-ring-marker"></div>' + html;
  }

  function formatDistance(m) {
    if (m < 1000) return Math.round(m) + ' m';
    return (m / 1000).toFixed(2) + ' km';
  }

  function formatTime(sec) {
    var s = Math.floor(sec % 60);
    var m = Math.floor(sec / 60);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function update(state) {
    if (!state) return;
    // GPS device — the plane's coordinates on the sphere (lat / lon / alt)
    var S = globalThis.Sphere;
    var latEl = el('hud-lat');
    var lonEl = el('hud-lon');
    var altEl = el('hud-alt');
    if (state.dir && S && typeof S.latLonOf === 'function') {
      var ll = S.latLonOf(state.dir);
      if (latEl) latEl.textContent = Math.abs(ll.lat).toFixed(1) + '° ' + (ll.lat >= 0 ? 'N' : 'S');
      if (lonEl) lonEl.textContent = Math.abs(ll.lon).toFixed(1) + '° ' + (ll.lon >= 0 ? 'E' : 'W');
    }
    if (altEl) altEl.textContent = Math.round(state.altitude) + ' m';

    // Tablet — score, next-ring multiplier and flight stats
    var top = el('hud-top');
    if (top) {
      var ts = state.topScore || { score: 0, streak: 0 };
      top.textContent = ts.score;
    }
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
    if (rings) rings.textContent = state.ringsPassed;
    var streak = el('hud-streak');
    if (streak) {
      var sm = Math.round(streakMult * 10) / 10;
      streak.textContent = state.streak + ' (×' + sm.toFixed(1) + ')';
    }
    var dist = el('hud-dist');
    if (dist) dist.textContent = formatDistance(state.distance || 0);
    var time = el('hud-time');
    if (time) time.textContent = formatTime(state.flightTime || 0);

    // Altimeter
    var scale = el('alt-scale');
    var nextMarker = el('next-ring-marker');
    if (scale) {
      // We want the tick at getPosition(state.altitude) to be at 85px.
      // Since ticks are at -getPosition(h), we want -getPosition(state.altitude) + Y = 85.
      // So Y = 85 + getPosition(state.altitude).
      var Y = 85 + getPosition(state.altitude);
      scale.style.transform = 'translateY(' + Y + 'px)';
    }
    if (nextMarker && scale && state.nextRing) {
      var nextH = state.nextRing.alt;
      // Marker is inside the translated scale, so its track-coord is
      // Y - getPosition(nextH). Clamp it to the visible track (0..170px)
      // so the ring altitude is always visible even when out of range.
      var trackCoord = 85 + getPosition(state.altitude) - getPosition(nextH);
      var clamped = Math.max(2, Math.min(166, trackCoord));
      nextMarker.style.top = (clamped - (85 + getPosition(state.altitude))) + 'px';
      nextMarker.style.opacity = (clamped !== trackCoord) ? '0.35' : '0.9';
      nextMarker.style.display = 'block';
    } else if (nextMarker) {
      nextMarker.style.display = 'none';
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

    // Radio tablet — persistent device: standby text when idle, the message
    // when one arrives.
    var radioText = el('radio-text');
    if (radioText) {
      if (state.notification) {
        radioText.textContent = state.notification;
        radioText.classList.remove('standby');
      } else {
        radioText.textContent = '· · · scanning · · ·';
        radioText.classList.add('standby');
      }
    }

    // Crash message
    var crash = el('hud-crash');
    if (crash) {
      crash.textContent = state.crashed ? 'Crashed! Respawning...' : '';
      crash.style.display = state.crashed ? 'block' : 'none';
    }
  }

  generateScale();
  window.__hud = { update: update };
})();
