// Pure plane physics — no Three.js dependency.
(function () {
  const CRUISE_SPEED = 60;
  const MIN_SPEED = 30;
  const MAX_SPEED = 330;
  const SPEED_FALLBACK = 0.5;
  // Speed gain is f(speed): easy to reach lower values, slow near the max.
  // d(speed)/dt = SPEED_GAIN_RATE * sqrt(MAX_SPEED - speed), which reaches
  // MAX_SPEED from cruise in ~60 seconds.
  const SPEED_GAIN_RATE = 0.55;
  const SPEED_APPROACH = 3.0;
  const PITCH_TARGET = 0.45;
  const CLIMB_FACTOR = 0.8;
  const ROLL_TARGET = 0.55;
  const TURN_RATE = 0.55;
  const APPROACH = 3.0;
  const MIN_ALTITUDE = 1;
  // Slowly drop altitude when flying slower than SLOW_SPEED. The drop rate is
  // significantly lower than manual altitude gain.
  const SLOW_SPEED = 60;
  const SLOW_DROP_RATE = 2.5; // m/s
  // Free fall (pass-out): accelerates downward like a loose body, capping at
  // MAX_FALL_SPEED. Used instead of the slow stall drop.
  const FREE_FALL_ACCEL = 12; // m/s^2
  const MAX_FALL_SPEED = 55; // m/s

  // Type-specific modifiers: maneuverability (turn/approach/climb),
  // acceleration (speed gain) and top-speed cap.
  const TYPE_MODIFIERS = {
    jet: { maneuver: 1.0, accel: 1.0, maxSpeed: MAX_SPEED },
    biplane: { maneuver: 1.5, accel: 1.0, maxSpeed: 150 },
    fighter: { maneuver: 1.0, accel: 2.0, maxSpeed: MAX_SPEED }
  };

  function typeModifiers(type) {
    return TYPE_MODIFIERS[type] || TYPE_MODIFIERS.jet;
  }

  function createPlane(opts) {
    opts = opts || {};
    var type = opts.type || 'jet';
    var modifiers = typeModifiers(type);
    return {
      pos: Object.assign({ x: 0, y: 150, z: 0 }, opts.pos || {}),
      heading: opts.heading != null ? opts.heading : 0,
      pitch: opts.pitch != null ? opts.pitch : 0,
      roll: opts.roll != null ? opts.roll : 0,
      speed: opts.speed != null ? opts.speed : CRUISE_SPEED,
      type: type,
      maxSpeed: opts.maxSpeed != null ? opts.maxSpeed : modifiers.maxSpeed,
      maneuver: modifiers.maneuver,
      accel: modifiers.accel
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
    var type = state.type || 'jet';
    var maneuver = state.maneuver != null ? state.maneuver : typeModifiers(type).maneuver;
    var accel = state.accel != null ? state.accel : typeModifiers(type).accel;
    var maxSpeed = state.maxSpeed != null ? state.maxSpeed : typeModifiers(type).maxSpeed;
    const pitchTarget = (controls.pitch || 0) * PITCH_TARGET;
    const rollTarget = (controls.roll || 0) * ROLL_TARGET;
    const rate = APPROACH * maneuver * dt;
    state.pitch = approach(state.pitch, pitchTarget, rate);
    state.roll = approach(state.roll, rollTarget, rate);
    state.heading += state.roll * TURN_RATE * maneuver * dt;
    // speed control: an explicit speedTarget (e.g. from the autopilot) is
    // approached smoothly. Otherwise I increases toward MAX, K decreases
    // toward MIN, neither falls back to CRUISE
    if (controls.speedTarget != null && isFinite(controls.speedTarget)) {
      var target = Math.max(MIN_SPEED, Math.min(maxSpeed, controls.speedTarget));
      if (target > state.speed) {
        const remaining = maxSpeed - state.speed;
        const gainRate = SPEED_GAIN_RATE * accel * Math.sqrt(remaining);
        state.speed = Math.min(target, state.speed + gainRate * dt);
      } else {
        state.speed = approach(state.speed, target, SPEED_APPROACH * dt);
      }
    } else if (controls.speed > 0) {
      const remaining = maxSpeed - state.speed;
      if (remaining > 0) {
        const gainRate = SPEED_GAIN_RATE * accel * Math.sqrt(remaining);
        state.speed = Math.min(maxSpeed, state.speed + gainRate * dt);
      }
    } else if (controls.speed < 0) {
      state.speed = approach(state.speed, MIN_SPEED, SPEED_APPROACH * dt);
    } else if (state.speed <= MIN_SPEED + 1) {
      // at the minimal value, stay there instead of falling back to cruise
      state.speed = Math.max(MIN_SPEED, state.speed);
    } else {
      // fallback to cruise from higher values
      state.speed = approach(state.speed, CRUISE_SPEED, SPEED_FALLBACK * dt);
    }
    state.pos.y += state.pitch * state.speed * CLIMB_FACTOR * maneuver * dt;
    // slowly drop altitude when flying slower than SLOW_SPEED
    if (state.speed < SLOW_SPEED) {
      state.pos.y -= SLOW_DROP_RATE * dt;
    }
    // free fall (pass-out): a body accelerating down, capped at MAX_FALL_SPEED
    if (controls.freeFall) {
      state.fallSpeed = Math.min((state.fallSpeed || 0) + FREE_FALL_ACCEL * dt, MAX_FALL_SPEED);
      state.pos.y -= state.fallSpeed * dt;
    } else {
      state.fallSpeed = 0;
    }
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
    CLIMB_FACTOR: CLIMB_FACTOR,
    ROLL_TARGET: ROLL_TARGET,
    TURN_RATE: TURN_RATE,
    APPROACH: APPROACH,
    MIN_ALTITUDE: MIN_ALTITUDE,
    SLOW_SPEED: SLOW_SPEED,
    SLOW_DROP_RATE: SLOW_DROP_RATE,
    FREE_FALL_ACCEL: FREE_FALL_ACCEL,
    MAX_FALL_SPEED: MAX_FALL_SPEED,
    SPEED_GAIN_RATE: SPEED_GAIN_RATE,
    typeModifiers: typeModifiers,
    TYPE_MODIFIERS: TYPE_MODIFIERS
  };
})();
