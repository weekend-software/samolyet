const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/sphere.js');
require('../src/logic/physics.js');
const { createPlane, updatePlane, MAX_SPEED } = globalThis.Physics;

test('createPlane stores type and modifiers', () => {
  const jet = createPlane({ type: 'jet' });
  const bi = createPlane({ type: 'biplane' });
  const f = createPlane({ type: 'fighter' });
  assert.strictEqual(jet.type, 'jet');
  assert.strictEqual(jet.maneuver, 1.0);
  assert.strictEqual(jet.accel, 1.0);
  assert.strictEqual(jet.maxSpeed, MAX_SPEED);
  assert.strictEqual(bi.maneuver, 1.5);
  assert.strictEqual(bi.accel, 1.0);
  assert.strictEqual(bi.maxSpeed, 150);
  assert.strictEqual(f.maneuver, 1.0);
  assert.strictEqual(f.accel, 2.0);
  assert.strictEqual(f.maxSpeed, MAX_SPEED);
});

test('biplane turns 50% faster than jet', () => {
  const jet = createPlane({ type: 'jet', heading: 0, roll: 0.5 });
  const bi = createPlane({ type: 'biplane', heading: 0, roll: 0.5 });
  updatePlane(jet, { pitch: 0, roll: 1, speed: 0 }, 0.1);
  updatePlane(bi, { pitch: 0, roll: 1, speed: 0 }, 0.1);
  assert.ok(bi.heading > jet.heading, `biplane heading ${bi.heading} should beat jet ${jet.heading}`);
});

test('biplane does not exceed 150 m/s', () => {
  const bi = createPlane({ type: 'biplane', speed: 100 });
  for (let i = 0; i < 200; i++) updatePlane(bi, { pitch: 0, roll: 0, speed: 1 }, 0.1);
  assert.ok(bi.speed <= 150 + 1e-6, `biplane speed ${bi.speed} exceeded 150`);
});

test('fighter accelerates 100% faster than jet', () => {
  const jet = createPlane({ type: 'jet', speed: 60 });
  const f = createPlane({ type: 'fighter', speed: 60 });
  updatePlane(jet, { pitch: 0, roll: 0, speed: 1 }, 0.1);
  updatePlane(f, { pitch: 0, roll: 0, speed: 1 }, 0.1);
  const jGain = jet.speed - 60;
  const fGain = f.speed - 60;
  assert.ok(fGain > jGain * 1.5, `fighter gain ${fGain} should outpace jet ${jGain} by ~2x`);
});

test('unknown type falls back to jet modifiers', () => {
  const s = createPlane({ type: 'spaceship' });
  assert.strictEqual(s.maneuver, 1.0);
  assert.strictEqual(s.accel, 1.0);
  assert.strictEqual(s.maxSpeed, MAX_SPEED);
});
