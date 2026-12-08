const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/sphere.js');
require('../src/logic/physics.js');
const S = globalThis.Sphere;
const { createPlane, updatePlane, posOf, CRUISE_SPEED, MIN_ALTITUDE, PITCH_TARGET, ROLL_TARGET, MIN_SPEED, MAX_SPEED } = globalThis.Physics;

test('createPlane returns a state with all fields', () => {
  const s = createPlane();
  assert.ok(s.dir && typeof s.dir.x === 'number', 'dir must be a vector');
  assert.ok(Math.abs(S.len(s.dir) - 1) < 1e-9, 'dir must be unit');
  assert.strictEqual(typeof s.alt, 'number');
  assert.strictEqual(s.alt, 150);
  assert.ok(Math.abs(S.dot(s.fwd, s.dir)) < 1e-9, 'fwd must be tangent');
  assert.ok(Math.abs(S.len(s.fwd) - 1) < 1e-9, 'fwd must be unit');
  assert.strictEqual(typeof s.heading, 'number');
  assert.strictEqual(typeof s.pitch, 'number');
  assert.strictEqual(typeof s.roll, 'number');
  assert.strictEqual(s.speed, CRUISE_SPEED);
});

test('createPlane accepts dir/alt/heading opts', () => {
  const dir = S.normalize({ x: 0.3, y: 0.5, z: -0.8 });
  const s = createPlane({ dir: dir, alt: 220, heading: 1.2 });
  assert.ok(S.dist(s.dir, dir) < 1e-12);
  assert.strictEqual(s.alt, 220);
  assert.ok(Math.abs(S.normalizeAngle(s.heading - 1.2)) < 1e-9);
  // fwd must match tangentForward(dir, heading)
  const expect = S.tangentForward(dir, 1.2);
  assert.ok(S.dist(s.fwd, expect) < 1e-9);
});

test('updatePlane with roll:1 increases heading over time', () => {
  const s = createPlane();
  const before = s.heading;
  updatePlane(s, { pitch: 0, roll: 1 }, 0.1);
  assert.ok(s.heading > before, `heading should increase, got ${s.heading} from ${before}`);
});

test('updatePlane with roll:-1 decreases heading over time', () => {
  const s = createPlane();
  const before = s.heading;
  updatePlane(s, { pitch: 0, roll: -1 }, 0.1);
  assert.ok(s.heading < before, `heading should decrease, got ${s.heading} from ${before}`);
});

test('updatePlane with pitch:1 increases alt over time', () => {
  const s = createPlane();
  const before = s.alt;
  updatePlane(s, { pitch: 1, roll: 0 }, 0.1);
  assert.ok(s.alt > before, `altitude should increase, got ${s.alt} from ${before}`);
});

test('updatePlane with pitch:-1 decreases alt over time', () => {
  const s = createPlane({ alt: 200 });
  const before = s.alt;
  updatePlane(s, { pitch: -1, roll: 0 }, 0.1);
  assert.ok(s.alt < before, `altitude should decrease, got ${s.alt} from ${before}`);
});

test('updatePlane clamps alt at MIN_ALTITUDE', () => {
  const s = createPlane({ alt: 5 });
  for (let i = 0; i < 100; i++) updatePlane(s, { pitch: -1, roll: 0 }, 0.1);
  assert.ok(s.alt >= MIN_ALTITUDE, `altitude should not go below MIN_ALTITUDE, got ${s.alt}`);
});

test('state.speed approaches CRUISE_SPEED when no speed control', () => {
  const s = createPlane({ speed: 90 });
  updatePlane(s, { pitch: 0, roll: 0, speed: 0 }, 0.1);
  assert.ok(s.speed < 90, `speed should decrease toward cruise, got ${s.speed}`);
  assert.ok(s.speed > 60, `speed should not overshoot below cruise, got ${s.speed}`);
});

test('speed increases toward MAX_SPEED when speed control is +1', () => {
  const s = createPlane({ speed: 60 });
  updatePlane(s, { pitch: 0, roll: 0, speed: 1 }, 0.1);
  assert.ok(s.speed > 60, `speed should increase toward max, got ${s.speed}`);
});

test('speed decreases toward MIN_SPEED when speed control is -1', () => {
  const s = createPlane({ speed: 60 });
  updatePlane(s, { pitch: 0, roll: 0, speed: -1 }, 0.1);
  assert.ok(s.speed < 60, `speed should decrease toward min, got ${s.speed}`);
});

test('speed never exceeds MAX_SPEED or drops below MIN_SPEED', () => {
  const s = createPlane({ speed: 60 });
  for (let i = 0; i < 100; i++) updatePlane(s, { pitch: 0, roll: 0, speed: 1 }, 0.1);
  assert.ok(s.speed <= MAX_SPEED, `speed should not exceed max, got ${s.speed}`);
  for (let i = 0; i < 100; i++) updatePlane(s, { pitch: 0, roll: 0, speed: -1 }, 0.1);
  assert.ok(s.speed >= MIN_SPEED, `speed should not drop below min, got ${s.speed}`);
});

test('pitch approaches its target smoothly (never exceeds, monotonic)', () => {
  const s = createPlane();
  updatePlane(s, { pitch: 1, roll: 0 }, 0.01);
  assert.ok(s.pitch > 0 && s.pitch <= PITCH_TARGET, `pitch should be in (0, target], got ${s.pitch}`);
  const p1 = s.pitch;
  updatePlane(s, { pitch: 1, roll: 0 }, 0.01);
  assert.ok(s.pitch >= p1, `pitch should not decrease, got ${s.pitch} from ${p1}`);
});

test('roll approaches its target smoothly (never exceeds, monotonic)', () => {
  const s = createPlane();
  updatePlane(s, { pitch: 0, roll: 1 }, 0.01);
  assert.ok(s.roll > 0 && s.roll <= ROLL_TARGET, `roll should be in (0, target], got ${s.roll}`);
  const r1 = s.roll;
  updatePlane(s, { pitch: 0, roll: 1 }, 0.01);
  assert.ok(s.roll >= r1, `roll should not decrease, got ${s.roll} from ${r1}`);
});

test('posOf places the plane at RADIUS + alt along dir', () => {
  const s = createPlane({ dir: { x: 0, y: 0, z: 1 }, alt: 150 });
  const p = posOf(s);
  assert.deepStrictEqual(p, { x: 0, y: 0, z: S.RADIUS + 150 });
});

test('flying straight traces a great circle: arc advanced equals speed*dt', () => {
  const s = createPlane({ dir: { x: 0, y: 0, z: 1 }, alt: 150, heading: 0 });
  const dir0 = s.dir;
  const dt = 0.1;
  updatePlane(s, { pitch: 0, roll: 0 }, dt);
  // dir stays unit and tangent fwd stays unit/tangent
  assert.ok(Math.abs(S.len(s.dir) - 1) < 1e-9);
  assert.ok(Math.abs(S.len(s.fwd) - 1) < 1e-9);
  assert.ok(Math.abs(S.dot(s.fwd, s.dir)) < 1e-9);
  // angular step = speed*dt/(RADIUS+alt)
  const expectAngle = (CRUISE_SPEED * dt) / (S.RADIUS + 150);
  assert.ok(Math.abs(S.angleBetween(dir0, s.dir) - expectAngle) < 1e-9);
  // chord distance between positions ~ speed*dt for small angles
  const d = S.dist(posOf(createPlane({ dir: dir0, alt: 150 })), posOf(s));
  assert.ok(Math.abs(d - CRUISE_SPEED * dt) < 0.01, `chord should be ~${CRUISE_SPEED * dt}, got ${d}`);
});

test('circumnavigation: flying straight at MAX_SPEED returns to the start', () => {
  const s = createPlane({ alt: 150, speed: MAX_SPEED });
  const dir0 = s.dir;
  const T = (2 * Math.PI * (S.RADIUS + 150)) / MAX_SPEED; // one full great circle
  const dt = 0.05;
  const steps = Math.round(T / dt);
  for (let i = 0; i < steps; i++) updatePlane(s, { pitch: 0, roll: 0, speed: 1 }, dt);
  assert.ok(Math.abs(S.len(s.dir) - 1) < 1e-6, 'dir must stay unit');
  assert.ok(S.angleBetween(s.dir, dir0) < 0.02, `should return near start, angle=${S.angleBetween(s.dir, dir0)}`);
});

test('pole crossing stays finite (start at north pole, fly straight)', () => {
  const s = createPlane({ dir: { x: 0, y: 1, z: 0 }, alt: 150, heading: 0, speed: 120 });
  for (let i = 0; i < 600; i++) {
    updatePlane(s, { pitch: 0, roll: 0 }, 0.05);
    assert.ok(Number.isFinite(s.dir.x) && Number.isFinite(s.dir.y) && Number.isFinite(s.dir.z), 'dir finite');
    assert.ok(Number.isFinite(s.fwd.x) && Number.isFinite(s.fwd.y) && Number.isFinite(s.fwd.z), 'fwd finite');
    assert.ok(Number.isFinite(s.heading), 'heading finite');
  }
  assert.ok(Math.abs(S.len(s.dir) - 1) < 1e-6);
  assert.ok(Math.abs(S.dot(s.fwd, s.dir)) < 1e-6);
});

test('max climbing rate is increased', () => {
  const s = createPlane({ alt: 100, speed: 90, pitch: 0.45 });
  const before = s.alt;
  updatePlane(s, { pitch: 1, roll: 0, speed: 1 }, 0.1);
  const dy = s.alt - before;
  assert.ok(dy > 2.5, `climbing should increase, got ${dy}`);
});

test('state.speed stays at the minimal value when no speed control', () => {
  const s = createPlane({ speed: 30 });
  const before = s.speed;
  updatePlane(s, { pitch: 0, roll: 0, speed: 0 }, 0.1);
  assert.strictEqual(s.speed, before, `speed should stay at min, got ${s.speed}`);
});

test('state.speed falls back to cruise from higher values', () => {
  const s = createPlane({ speed: 45 });
  const before = s.speed;
  updatePlane(s, { pitch: 0, roll: 0, speed: 0 }, 0.1);
  assert.ok(s.speed > before, `speed should drift toward cruise, got ${s.speed}`);
});

test('MAX_SPEED is 330 m/s', () => {
  assert.strictEqual(MAX_SPEED, 330);
});

test('speed reaches the max in ~1 minute of full gain', () => {
  const s = createPlane({ speed: 60 });
  for (let i = 0; i < 620; i++) updatePlane(s, { pitch: 0, roll: 0, speed: 1 }, 0.1);
  assert.ok(s.speed >= 320, `speed should reach ~max in 60s, got ${s.speed}`);
});

test('speed gain is f(speed): fast at low speed, slow near max', () => {
  const low = createPlane({ speed: 60 });
  updatePlane(low, { pitch: 0, roll: 0, speed: 1 }, 0.1);
  const lowGain = low.speed - 60;
  const high = createPlane({ speed: 300 });
  updatePlane(high, { pitch: 0, roll: 0, speed: 1 }, 0.1);
  const highGain = high.speed - 300;
  assert.ok(lowGain > highGain * 2, `low-speed gain (${lowGain}) should be much larger than high-speed gain (${highGain})`);
});

test('altitude drops slowly when flying slower than 60 m/s', () => {
  const s = createPlane({ alt: 150, speed: 30 });
  const before = s.alt;
  for (let i = 0; i < 10; i++) updatePlane(s, { pitch: 0, roll: 0, speed: 0 }, 0.1);
  const drop = before - s.alt;
  assert.ok(drop > 0, `altitude should drop, got ${drop}`);
  assert.ok(drop < 5, `drop should be slow (< 5 m over 1s), got ${drop}`);
});

test('slow drop rate is significantly lower than manual altitude gain', () => {
  const dropPlane = createPlane({ alt: 150, speed: 30 });
  const before = dropPlane.alt;
  for (let i = 0; i < 10; i++) updatePlane(dropPlane, { pitch: 0, roll: 0, speed: 0 }, 0.1);
  const slowDrop = (before - dropPlane.alt) / 1.0;
  const climbPlane = createPlane({ alt: 150, speed: 60 });
  const climbBefore = climbPlane.alt;
  for (let i = 0; i < 10; i++) updatePlane(climbPlane, { pitch: 1, roll: 0, speed: 0 }, 0.1);
  const manualGain = (climbPlane.alt - climbBefore) / 1.0;
  assert.ok(slowDrop < manualGain * 0.25, `slow drop (${slowDrop}) should be much lower than manual gain (${manualGain})`);
});

test('no slow drop at speed >= 60 m/s', () => {
  const s = createPlane({ alt: 150, speed: 60 });
  const before = s.alt;
  for (let i = 0; i < 10; i++) updatePlane(s, { pitch: 0, roll: 0, speed: 0 }, 0.1);
  assert.ok(Math.abs(s.alt - before) < 1e-6, `altitude should not drop at 60 m/s, got ${s.alt - before}`);
});

test('speedTarget controls approach a target speed smoothly', () => {
  const s = createPlane({ speed: 60 });
  updatePlane(s, { pitch: 0, roll: 0, speedTarget: 120 }, 0.1);
  assert.ok(s.speed > 60 && s.speed <= 120, `should approach 120, got ${s.speed}`);
  for (let i = 0; i < 200; i++) updatePlane(s, { pitch: 0, roll: 0, speedTarget: 120 }, 0.1);
  assert.ok(Math.abs(s.speed - 120) < 0.5, `should settle at ~120, got ${s.speed}`);
  updatePlane(s, { pitch: 0, roll: 0, speedTarget: 60 }, 0.1);
  assert.ok(s.speed < 120, `should slow toward 60, got ${s.speed}`);
});

test('speedTarget is clamped between MIN and MAX', () => {
  const s = createPlane({ speed: 60 });
  for (let i = 0; i < 200; i++) updatePlane(s, { pitch: 0, roll: 0, speedTarget: 500 }, 0.1);
  assert.ok(s.speed <= MAX_SPEED, `should not exceed MAX, got ${s.speed}`);
  for (let i = 0; i < 200; i++) updatePlane(s, { pitch: 0, roll: 0, speedTarget: 0 }, 0.1);
  assert.ok(s.speed >= MIN_SPEED, `should not drop below MIN, got ${s.speed}`);
});