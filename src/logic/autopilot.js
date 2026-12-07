// Pure autopilot logic — no Three.js dependency.
// The autopilot holds the plane at 60 m/s, then flies it to a point
// APPROACH_DIST meters before the ring, then nudges (full-intensity, never
// decaying) so the plane enters the ring perpendicular to its plane
// (heading aligned with the ring normal). Speed is held at MAX_FAST_SPEED
// (120 m/s) while the course is already aligned; whenever the plane is being
// nudged (heading/altitude correction) the speed is reduced back to
// SPEED_TARGET (60 m/s). If the approach point is missed, the same logic
// keeps trying to hit the ring.
// When the plane passes the ring's plane without entering the hole, it runs
// an "overshoot recovery": straight 5s, wide 180° turn, straight until
// ≥10s on the correct side, then a second 180° turn back toward the ring.
(function () {
  const STICK = 1.0;           // steering intensity (100%)
  const SPEED_TARGET = 60;     // m/s (floor / nudging speed)
  const MAX_FAST_SPEED = 120;  // m/s (hold when course is aligned)
  const ALIGN_SPEED_DEADZONE_DEG = 8; // alignment tolerance for fast speed
  const APPROACH_DIST = 50;    // meters before ring plane: target approach point
  const ALIGN_ENTER_DIST = 25; // distance to approach point that switches to align
  const ALIGN_DEADZONE_DEG = 2;
  const ALIGN_DY_DEADZONE = 4; // meters
  const STRAIGHT_SECONDS = 5.0;
  const CORRECT_SIDE_SECONDS = 10.0;
  const MAX_TURN_SECONDS = 20.0;
  const TURN_TOLERANCE = 0.08;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function signedDistance(ring, pos) {
    const n = { x: Math.sin(ring.heading), z: Math.cos(ring.heading) };
    return (pos.x - ring.center.x) * n.x + (pos.z - ring.center.z) * n.z;
  }

  function ringNormal(ring) {
    return { x: Math.sin(ring.heading), y: 0, z: Math.cos(ring.heading) };
  }

  function approachPoint(ring) {
    const n = ringNormal(ring);
    return {
      x: ring.center.x - n.x * APPROACH_DIST,
      y: ring.center.y,
      z: ring.center.z - n.z * APPROACH_DIST
    };
  }

  function dist3(a, b) {
    const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  // Full-intensity steering: magnitude does NOT decay with the size of the
  // error. Only a tiny deadzone is applied to avoid jitter.
  function fullIntensity(v, deadzone) {
    if (Math.abs(v) <= deadzone) return 0;
    return Math.sign(v) * STICK;
  }

  function createState(opts) {
    opts = opts || {};
    return {
      enabled: true,
      phase: 'fly',
      phaseTime: 0,
      lastSigned: null,
      correctSideAt: null,
      turnStartHeading: 0,
      speedTarget: opts.speedTarget != null ? opts.speedTarget : SPEED_TARGET,
      maxFastSpeed: opts.maxFastSpeed != null ? opts.maxFastSpeed : MAX_FAST_SPEED
    };
  }

  function reset(state) {
    state.phase = 'fly';
    state.phaseTime = 0;
    state.lastSigned = null;
    state.correctSideAt = null;
    state.turnStartHeading = 0;
    return state;
  }

  function setEnabled(state, val) {
    state.enabled = !!val;
    return state;
  }

  function speedHoldControls(plane, target) {
    target = target != null ? target : SPEED_TARGET;
    if (plane.speed > target + 10) return -1;
    if (plane.speed < target - 10) return 1;
    return 0;
  }

  // Speed target used while chasing the ring. Full 120 m/s hold while the
  // course is aligned; 60 m/s whenever a correction is needed.
  function speedTargetFor(state, hdgErrDeg, dy) {
    const aligned = Math.abs(hdgErrDeg) <= ALIGN_SPEED_DEADZONE_DEG && Math.abs(dy) <= ALIGN_DY_DEADZONE;
    return aligned ? state.maxFastSpeed : state.speedTarget;
  }

  function emptyControls() {
    return { pitch: 0, roll: 0, speed: 0 };
  }

  function update(state, plane, ring, dt) {
    if (!state.enabled || !ring) {
      return { controls: emptyControls(), phase: state.phase, enabled: !!state.enabled };
    }
    state.phaseTime += dt;
    const signed = signedDistance(ring, plane.pos);
    const phase = state.phase;
    let controls = emptyControls();

    if (phase === 'fly') {
      const pt = approachPoint(ring);
      const distToPoint = dist3(plane.pos, pt);
      const passedPoint = signed >= -APPROACH_DIST && signed < 0;
      if (passedPoint || distToPoint < ALIGN_ENTER_DIST) {
        // Reached (or missed) the 50m approach point: switch to align and
        // try to enter the ring at 90° to its plane.
        state.phase = 'align';
        const headingErr = normalizeAngle(ring.heading - plane.heading) * 180 / Math.PI;
        const dy = ring.center.y - plane.pos.y;
        controls = {
          pitch: fullIntensity(dy, ALIGN_DY_DEADZONE),
          roll: fullIntensity(headingErr, ALIGN_DEADZONE_DEG),
          speedTarget: speedTargetFor(state, headingErr, dy)
        };
      } else {
        // Steer toward the 50m-before-ring point with full intensity.
        const dx = pt.x - plane.pos.x;
        const dz = pt.z - plane.pos.z;
        const bearingDeg = normalizeAngle(Math.atan2(dx, dz) - plane.heading) * 180 / Math.PI;
        const dy = pt.y - plane.pos.y;
        controls = {
          pitch: fullIntensity(dy, ALIGN_DY_DEADZONE),
          roll: fullIntensity(bearingDeg, ALIGN_DEADZONE_DEG),
          speedTarget: speedTargetFor(state, bearingDeg, dy)
        };
        // Miss: crossed the ring's plane toward the wrong side without a pass.
        if (state.lastSigned != null && state.lastSigned < 0 && signed >= 0) {
          state.phase = 'straight';
          state.phaseTime = 0;
          controls = { pitch: 0, roll: 0, speed: speedHoldControls(plane, state.speedTarget) };
        }
      }
    } else if (phase === 'align') {
      // Align heading with the ring normal, stay on the ring's altitude.
      const headingErr = normalizeAngle(ring.heading - plane.heading) * 180 / Math.PI;
      const dy = ring.center.y - plane.pos.y;
      controls = {
        pitch: fullIntensity(dy, ALIGN_DY_DEADZONE),
        roll: fullIntensity(headingErr, ALIGN_DEADZONE_DEG),
        speedTarget: speedTargetFor(state, headingErr, dy)
      };
      // Crossed the ring's plane: either it passes (game advances the ring
      // and calls reset) or it missed — recover.
      if (state.lastSigned != null && state.lastSigned < 0 && signed >= 0) {
        state.phase = 'straight';
        state.phaseTime = 0;
        controls = { pitch: 0, roll: 0, speed: speedHoldControls(plane, state.speedTarget) };
      }
    } else if (phase === 'straight') {
      controls = { pitch: 0, roll: 0, speed: speedHoldControls(plane, state.speedTarget) };
      if (state.phaseTime >= STRAIGHT_SECONDS) {
        state.phase = 'turn-1';
        state.phaseTime = 0;
        state.turnStartHeading = plane.heading;
      }
    } else if (phase === 'turn-1' || phase === 'turn-2') {
      const delta = Math.abs(normalizeAngle(plane.heading - state.turnStartHeading));
      if (delta >= Math.PI - TURN_TOLERANCE || state.phaseTime >= MAX_TURN_SECONDS) {
        if (phase === 'turn-1') {
          state.phase = 'return-straight';
          state.phaseTime = 0;
          state.correctSideAt = null;
        } else {
          state.phase = 'fly';
          state.phaseTime = 0;
          state.lastSigned = null;
        }
        controls = { pitch: 0, roll: 0, speed: speedHoldControls(plane, state.speedTarget) };
      } else {
        controls = { pitch: 0, roll: 0.8, speed: speedHoldControls(plane, state.speedTarget) };
      }
    } else if (phase === 'return-straight') {
      controls = { pitch: 0, roll: 0, speed: speedHoldControls(plane, state.speedTarget) };
      if (signed < 0 && state.correctSideAt == null) {
        state.correctSideAt = state.phaseTime;
      }
      const straightDone = state.phaseTime >= 5.0;
      const alreadyEnough = state.correctSideAt != null && (state.phaseTime - state.correctSideAt) >= CORRECT_SIDE_SECONDS;
      if (straightDone && alreadyEnough) {
        state.phase = 'turn-2';
        state.phaseTime = 0;
        state.turnStartHeading = plane.heading;
      }
    }

    state.lastSigned = signed;
    return { controls: controls, phase: state.phase, enabled: true };
  }

  globalThis.Autopilot = {
    STICK,
    SPEED_TARGET,
    MAX_FAST_SPEED,
    APPROACH_DIST,
    STRAIGHT_SECONDS,
    CORRECT_SIDE_SECONDS,
    MAX_TURN_SECONDS,
    createState,
    reset,
    setEnabled,
    update
  };
})();
