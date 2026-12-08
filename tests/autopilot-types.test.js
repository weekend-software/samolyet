const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/sphere.js');
require('../src/logic/physics.js');
require('../src/logic/rings.js');
require('../src/logic/autopilot.js');
const S = globalThis.Sphere;
const { Physics, Rings, Autopilot } = globalThis;

const START_DIR = { x: 0, y: 0, z: 1 };
const NORTH = { x: 0, y: 1, z: 0 };
const LEFT = { x: -1, y: 0, z: 0 };

function makePlane(opts) {
  return Physics.createPlane(Object.assign({ dir: START_DIR, alt: 150, heading: 0, speed: 60 }, opts || {}));
}

function ringAhead(distM, tangentDir) {
  const dir = S.moveAlong(START_DIR, tangentDir, distM / S.RADIUS);
  return Rings.createRing(1, dir, 150, S.parallelTransport(START_DIR, tangentDir, dir));
}

test('createState without opts keeps classic 60/120 targets', () => {
  const s = Autopilot.createState();
  assert.strictEqual(s.speedTarget, 60);
  assert.strictEqual(s.maxFastSpeed, 120);
});

test('fighter profile: createState stores 90/180 targets', () => {
  const s = Autopilot.createState({ speedTarget: 90, maxFastSpeed: 180 });
  assert.strictEqual(s.speedTarget, 90);
  assert.strictEqual(s.maxFastSpeed, 180);
});

test('fighter: aligned course holds 180 m/s', () => {
  const s = Autopilot.createState({ speedTarget: 90, maxFastSpeed: 180 });
  const plane = makePlane({ type: 'fighter', speed: 120 });
  const ring = ringAhead(600, NORTH);
  let { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(controls.speedTarget, 180, 'aligned course should hold 180');
});

test('fighter: nudging caps at 90 m/s', () => {
  const s = Autopilot.createState({ speedTarget: 90, maxFastSpeed: 180 });
  const plane = makePlane({ type: 'fighter', speed: 150 });
  const ring = ringAhead(600, LEFT);
  let { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(controls.speedTarget, 90, 'correcting should cap at 90');
});