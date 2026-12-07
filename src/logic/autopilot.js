// Pure autopilot logic — no Three.js dependency.
// The autopilot holds the plane at 60 m/s and steers toward the next ring.
// When the plane passes the ring's plane without entering the hole, it runs
// an "overshoot recovery": straight 5s, wide 180° turn, straight until
// ≥10s on the correct side, then a second 180° turn back toward the ring.
(function () {
  const STICK = 1.0;           // steering intensity (100%)
  const SPEED_TARGET = 60;     // m/s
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

  function createState() {
    return {
      enabled: true,
      phase: 'fly',
      phaseTime: 0,
      lastSigned: null,
      correctSideAt: null,
      turnStartHeading: 0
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

  function speedHoldControls(plane) {
    if (plane.speed > 70) return -1;
    if (plane.speed < 50) return 1;
    return 0;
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
      // 100%-intensity steering toward the ring (horizontal roll + vertical pitch)
      const dx = ring.center.x - plane.pos.x;
      const dz = ring.center.z - plane.pos.z;
      const bearingDeg = normalizeAngle(Math.atan2(dx, dz) - plane.heading) * 180 / Math.PI;
      const dy = ring.center.y - plane.pos.y;
      controls = {
        pitch: clamp(dy / 60, -1, 1) * STICK,
        roll: clamp(bearingDeg / 45, -1, 1) * STICK,
        speed: speedHoldControls(plane)
      };
      // Miss: crossed the ring's plane toward the wrong side without a pass
      if (state.lastSigned != null && state.lastSigned < 0 && signed >= 0) {
        state.phase = 'straight';
        state.phaseTime = 0;
        controls = { pitch: 0, roll: 0, speed: speedHoldControls(plane) };
      }
    } else if (phase === 'straight') {
      controls = { pitch: 0, roll: 0, speed: speedHoldControls(plane) };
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
        controls = { pitch: 0, roll: 0, speed: speedHoldControls(plane) };
      } else {
        controls = { pitch: 0, roll: 0.8, speed: speedHoldControls(plane) };
      }
    } else if (phase === 'return-straight') {
      controls = { pitch: 0, roll: 0, speed: speedHoldControls(plane) };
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
    STRAIGHT_SECONDS,
    CORRECT_SIDE_SECONDS,
    MAX_TURN_SECONDS,
    createState,
    reset,
    setEnabled,
    update
  };
})();
