const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/physics.js');
const { createPlane, updatePlane, CRUISE_SPEED, MIN_ALTITUDE, PITCH_TARGET, ROLL_TARGET, MIN_SPEED, MAX_SPEED } = globalThis.Physics;

test('createPlane returns a state with all fields', () => {
  const s = createPlane();
  assert.ok(s.pos && typeof s.pos.x === 'number' && typeof s.pos.y === 'number' && typeof s.pos.z === 'number');
  assert.strictEqual(typeof s.heading, 'number');
  assert.strictEqual(typeof s.pitch, 'number');
  assert.strictEqual(typeof s.roll, 'number');
  assert.strictEqual(s.speed, CRUISE_SPEED);
});

test('updatePlane with roll:1 increases heading over time', () => {
  const s = createPlane();
  const before = s.heading;
  updatePlane(s, { pitch: 0, roll: 1 }, 0.1);
  assert.ok(s.heading > before, `heading should increase, got ${s.heading} from ${before}`);
});

test('updatePlane with pitch:1 increases pos.y over time', () => {
  const s = createPlane();
  const before = s.pos.y;
  updatePlane(s, { pitch: 1, roll: 0 }, 0.1);
  assert.ok(s.pos.y > before, `altitude should increase, got ${s.pos.y} from ${before}`);
});

test('updatePlane with pitch:-1 decreases pos.y over time', () => {
  const s = createPlane({ pos: { x: 0, y: 200, z: 0 } });
  const before = s.pos.y;
  updatePlane(s, { pitch: -1, roll: 0 }, 0.1);
  assert.ok(s.pos.y < before, `altitude should decrease, got ${s.pos.y} from ${before}`);
});

test('updatePlane clamps pos.y at MIN_ALTITUDE', () => {
  const s = createPlane({ pos: { x: 0, y: 5, z: 0 } });
  for (let i = 0; i < 100; i++) updatePlane(s, { pitch: -1, roll: 0 }, 0.1);
  assert.ok(s.pos.y >= MIN_ALTITUDE, `altitude should not go below MIN_ALTITUDE, got ${s.pos.y}`);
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

test('pos.x/pos.z advance along heading at speed', () => {
  const s = createPlane({ pos: { x: 0, y: 150, z: 0 }, heading: 0 });
  updatePlane(s, { pitch: 0, roll: 0 }, 0.1);
  // heading 0 => forward is +z (cos(0)=1), x stays ~0
  assert.ok(Math.abs(s.pos.x) < 0.001, `x should stay ~0, got ${s.pos.x}`);
  assert.ok(s.pos.z > 0, `z should advance, got ${s.pos.z}`);
  // speed * dt = 6 units in 0.1s
  assert.ok(Math.abs(s.pos.z - CRUISE_SPEED * 0.1) < 0.5, `z should advance ~6, got ${s.pos.z}`);
});
