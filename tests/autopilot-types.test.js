const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/physics.js');
require('../src/logic/rings.js');
require('../src/logic/autopilot.js');

const { Physics } = globalThis;
const { Rings } = globalThis;
const { Autopilot } = globalThis;

function makePlane(opts) {
  return Physics.createPlane(Object.assign({ pos: { x: 0, y: 150, z: 0 }, heading: 0, speed: 60 }, opts || {}));
}

function makeRing() {
  return Rings.createRing(1, { x: 0, y: 150, z: 600 }, 0);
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
  const ring = makeRing();
  let { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(controls.speedTarget, 180, 'aligned course should hold 180');
});

test('fighter: nudging caps at 90 m/s', () => {
  const s = Autopilot.createState({ speedTarget: 90, maxFastSpeed: 180 });
  const plane = makePlane({ type: 'fighter', speed: 150 });
  const ring = { id: 1, center: { x: 400, y: 150, z: 600 }, heading: 0, radius: 18, passed: false };
  let { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(controls.speedTarget, 90, 'correcting should cap at 90');
});
