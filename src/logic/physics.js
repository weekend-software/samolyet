// Pure plane physics — no Three.js dependency.
(function () {
  const CRUISE_SPEED = 60;
  const MIN_SPEED = 30;
  const MAX_SPEED = 90;
  const SPEED_APPROACH = 3.0;
  const SPEED_FALLBACK = 0.5;
  const PITCH_TARGET = 0.45;
  const ROLL_TARGET = 0.55;
  const TURN_RATE = 0.55;
  const APPROACH = 3.0;
  const MIN_ALTITUDE = 1;

  function createPlane(opts) {
    opts = opts || {};
    return {
      pos: Object.assign({ x: 0, y: 150, z: 0 }, opts.pos || {}),
      heading: opts.heading != null ? opts.heading : 0,
      pitch: opts.pitch != null ? opts.pitch : 0,
      roll: opts.roll != null ? opts.roll : 0,
      speed: opts.speed != null ? opts.speed : CRUISE_SPEED
    };
  }

  function approach(current, target, rate) {
    const diff = target - current;
    if (Math.abs(diff) < 1e-6) return target;
    const step = diff * Math.min(1, rate);
    return current + step;
  }

  function updatePlane(state, controls, dt) {
    controls = controls || { pitch: 0, roll: 0, speed: 0 };
    const pitchTarget = (controls.pitch || 0) * PITCH_TARGET;
    const rollTarget = (controls.roll || 0) * ROLL_TARGET;
    const rate = APPROACH * dt;
    state.pitch = approach(state.pitch, pitchTarget, rate);
    state.roll = approach(state.roll, rollTarget, rate);
    state.heading += state.roll * TURN_RATE * dt;
    // speed control: C increases toward MAX, Z decreases toward MIN, neither falls back to CRUISE
    var speedTarget = CRUISE_SPEED;
    var speedRate = SPEED_FALLBACK;
    if (controls.speed > 0) { speedTarget = MAX_SPEED; speedRate = SPEED_APPROACH; }
    else if (controls.speed < 0) { speedTarget = MIN_SPEED; speedRate = SPEED_APPROACH; }
    state.speed = approach(state.speed, speedTarget, speedRate * dt);
    state.pos.y += state.pitch * state.speed * 0.5 * dt;
    if (state.pos.y < MIN_ALTITUDE) state.pos.y = MIN_ALTITUDE;
    state.pos.x += Math.sin(state.heading) * state.speed * dt;
    state.pos.z += Math.cos(state.heading) * state.speed * dt;
    return state;
  }

  globalThis.Physics = {
    createPlane: createPlane,
    updatePlane: updatePlane,
    CRUISE_SPEED: CRUISE_SPEED,
    MIN_SPEED: MIN_SPEED,
    MAX_SPEED: MAX_SPEED,
    PITCH_TARGET: PITCH_TARGET,
    ROLL_TARGET: ROLL_TARGET,
    TURN_RATE: TURN_RATE,
    APPROACH: APPROACH,
    MIN_ALTITUDE: MIN_ALTITUDE
  };
})();
