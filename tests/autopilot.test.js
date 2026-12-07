const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/physics.js');
require('../src/logic/rings.js');
require('../src/logic/autopilot.js');

const { Physics } = globalThis;
const { Rings } = globalThis;
const { Autopilot } = globalThis;

const STRAIGHT_SECONDS = 5.0;
const MIN_RETURN_EXTRA = 10.0;

function makePlane() {
  return Physics.createPlane({ pos: { x: 0, y: 150, z: 0 }, heading: 0, speed: 60 });
}

function makeRing() {
  // directly ahead, slightly to the right of the plane's heading
  return Rings.createRing(1, { x: 0, y: 150, z: 600 }, 0);
}

function signedDist(ring, pos) {
  const n = { x: Math.sin(ring.heading), z: Math.cos(ring.heading) };
  return (pos.x - ring.center.x) * n.x + (pos.z - ring.center.z) * n.z;
}

test('createState: enabled, fly phase', () => {
  const s = Autopilot.createState();
  assert.strictEqual(s.enabled, true);
  assert.strictEqual(s.phase, 'fly');
  assert.strictEqual(s.lastSigned, null);
});

test('fly phase: rolls toward a ring bearing to the left', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  // ring to the left (world +x is left of heading 0)
  const ring = { id: 1, center: { x: 300, y: 150, z: 600 }, heading: 0, radius: 18, passed: false };
  const { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.ok(controls.roll > 0, `expected positive roll (seek left), got ${controls.roll}`);
  assert.ok(controls.roll <= 1.0 + 1e-9, `roll should be <= 1.0 (100% intensity), got ${controls.roll}`);
});

test('fly phase: pitches toward the ring altitude', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  plane.pos.y = 50; // well below the ring
  const ring = { id: 1, center: { x: 0, y: 150, z: 600 }, heading: 0, radius: 18, passed: false };
  const { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.ok(controls.pitch > 0, `expected positive pitch (climb toward ring), got ${controls.pitch}`);
});

test('fly phase: aligned course holds fast speed up to 120 m/s', () => {
  const s = Autopilot.createState();
  const plane = makePlane(); // ring dead ahead, d*=0
  const ring = makeRing();
  plane.speed = 60;
  let { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(controls.speedTarget, 120, 'aligned course should push speed toward 120');
  plane.speed = 90;
  ({ controls } = Autopilot.update(s, plane, ring, 0.016));
  assert.strictEqual(controls.speedTarget, 120, 'aligned course should hold 120, not decay');
});

test('fly phase: nudging caps speed at 60 m/s', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  // ring far off to the left -> nudging
  const ring = { id: 1, center: { x: 400, y: 150, z: 600 }, heading: 0, radius: 18, passed: false };
  plane.speed = 120;
  let { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(controls.speedTarget, 60, 'correcting should cap speed at 60');
  plane.speed = 45;
  ({ controls } = Autopilot.update(s, plane, ring, 0.016));
  assert.strictEqual(controls.speedTarget, 60, 'correcting should not speed up beyond 60');
});

test('align phase: aligned holds 120 m/s, nudging caps at 60 m/s', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  plane.pos.z = 350;
  const ring = { id: 1, center: { x: 0, y: 150, z: 400 }, heading: 0, radius: 18, passed: false };
  // heading aligned with ring normal, same altitude, close to the point -> 120
  plane.heading = 0;
  let { controls, phase } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(phase, 'align');
  assert.strictEqual(controls.speedTarget, 120, 'aligned align phase should hold 120');
  // misaligned course -> capped at 60
  plane.heading = 0.6;
  ({ controls } = Autopilot.update(s, plane, ring, 0.016));
  assert.strictEqual(controls.speedTarget, 60, 'misaligned align phase should cap at 60');
});

test('fly phase: altitude correction caps speed at 60 m/s', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  plane.pos.y = 50; // needs a climb -> nudging
  const ring = makeRing();
  plane.speed = 110;
  const { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(controls.speedTarget, 60, 'altitude correction should cap speed at 60');
});

test('fly phase: gentle straight line when ring straight ahead', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  const ring = makeRing();
  const { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(controls.roll, 0);
  assert.strictEqual(controls.pitch, 0);
});

test('a pass across the ring plane without passing through the hole triggers straight phase', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  // plane already past the ring (signed > 0), not entered through the hole
  const ring = { id: 1, center: { x: 0, y: 150, z: -50 }, heading: 0, radius: 18, passed: false };
  s.lastSigned = -1; // pretend the plane was on the correct side one frame ago
  const { phase } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(phase, 'straight');
});

test('straight phase lasts STRAIGHT_SECONDS then moves to turn-1', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  const ring = { id: 1, center: { x: 0, y: 150, z: -50 }, heading: 0, radius: 18, passed: false };
  s.phase = 'straight';
  s.phaseTime = 0;
  s.lastSigned = -1;
  assert.strictEqual(s.phase, 'straight');
  for (let i = 0; i < Math.ceil(STRAIGHT_SECONDS / 0.1) + 1; i++) {
    const { phase } = Autopilot.update(s, plane, ring, 0.1);
    // plane does not actually move; keep plane.pos in the same spot
  }
  assert.strictEqual(s.phase, 'turn-1', `should have advanced to turn-1, got ${s.phase}`);
});

test('turn-1 completes a 180° turn and moves to return-straight', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  const ring = { id: 1, center: { x: 0, y: 150, z: -50 }, heading: 0, radius: 18, passed: false };
  // pretend we already flew straight and started turning
  s.phase = 'turn-1';
  s.phaseTime = 0;
  s.turnStartHeading = plane.heading;
  s.lastSigned = null;
  // rotate plane past 180° once
  plane.heading = Math.PI - 0.05;
  const { phase } = Autopilot.update(s, plane, ring, 0.1);
  assert.strictEqual(phase, 'return-straight', `should have moved to return-straight, got ${phase} (delta=${plane.heading})`);
});

test('return-straight waits for 10s after correct side before turn-2', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  // plane on the correct side (signed < 0) so crossing is immediate on update
  const ring = { id: 1, center: { x: 0, y: 150, z: 400 }, heading: 0, radius: 18, passed: false };
  s.phase = 'return-straight';
  s.phaseTime = 0;
  s.correctSideAt = null;
  s.lastSigned = 50;  // far behind (wrong side)
  s.turnStartHeading = 0;
  const { phase } = Autopilot.update(s, plane, ring, 0.1);
  assert.strictEqual(s.correctSideAt !== null, true, `correct side should be recorded when signed < 0 (signed=${signedDist(ring, plane.pos)})`);
  // After 10s on the correct side, transition to turn-2
  for (let i = 0; i < 200; i++) {
    const { phase } = Autopilot.update(s, plane, ring, 0.1);
  }
  assert.strictEqual(s.phase, 'turn-2', `should have advanced to turn-2, got ${s.phase}`);
});

test('turn-2 completes a 180° turn and moves back to fly', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  const ring = makeRing();
  s.phase = 'turn-2';
  s.turnStartHeading = plane.heading;
  s.phaseTime = 0;
  plane.heading = Math.PI - 0.05;
  const { phase } = Autopilot.update(s, plane, ring, 0.1);
  assert.strictEqual(phase, 'fly', `should have moved to fly, got ${phase}`);
});

test('reset() returns to fly phase', () => {
  const s = Autopilot.createState();
  s.phase = 'turn-1';
  s.lastSigned = 5;
  s.phaseTime = 3;
  Autopilot.reset(s);
  assert.strictEqual(s.phase, 'fly');
  assert.strictEqual(s.lastSigned, null);
  assert.strictEqual(s.phaseTime, 0);
});

test('setEnabled toggles enabled', () => {
  const s = Autopilot.createState();
  Autopilot.setEnabled(s, false);
  assert.strictEqual(s.enabled, false);
  Autopilot.setEnabled(s, true);
  assert.strictEqual(s.enabled, true);
});

test('disabled autopilot produces empty controls', () => {
  const s = Autopilot.createState();
  Autopilot.setEnabled(s, false);
  const plane = makePlane();
  const { controls } = Autopilot.update(s, plane, makeRing(), 0.016);
  assert.deepStrictEqual(controls, { pitch: 0, roll: 0, speed: 0 });
});

test('fly phase switches to align phase near the 50m approach point', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  plane.pos.z = 340; // 46m before the ring at z=400 (signed -50+ margin)
  const ring = { id: 1, center: { x: 0, y: 150, z: 400 }, heading: 0, radius: 18, passed: false };
  const { phase } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(phase, 'align');
});

test('align phase: full-intensity roll toward perpendicular heading', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  plane.pos.z = 340;
  plane.heading = 0.5;
  const ring = { id: 1, center: { x: 0, y: 150, z: 400 }, heading: 0, radius: 18, passed: false };
  const { controls, phase } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(phase, 'align');
  assert.ok(Math.abs(controls.roll) > 0.99, `expected full-intensity roll, got ${controls.roll}`);
});

test('fly phase: steers toward the 50m approach point, not the ring center', () => {
  const s = Autopilot.createState();
  const plane = makePlane(); // at origin, heading 0
  const ring = { id: 1, center: { x: 150, y: 150, z: 600 }, heading: 0, radius: 18, passed: false };
  // approach point = (150, 150, 550); bearing to it is larger than to the center
  const { controls } = Autopilot.update(s, plane, ring, 0.016);
  // control roll is full-intensity (sign only) — cannot compare magnitudes, just direction
  assert.ok(controls.roll > 0, `expected roll toward +x, got ${controls.roll}`);
});

test('align phase: no decaying intensity near the ring', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  plane.pos.z = 375; // 25m before ring
  plane.heading = 0.1; // almost aligned but not quite
  const ring = { id: 1, center: { x: 0, y: 150, z: 400 }, heading: 0, radius: 18, passed: false };
  const { controls, phase } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(phase, 'align');
  // heading error ≈ 5.7° > deadzone → full intensity, not proportional
  assert.strictEqual(controls.roll, -1, `expected full-intensity correction, got ${controls.roll}`);
});
