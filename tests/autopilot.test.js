const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/sphere.js');
require('../src/logic/physics.js');
require('../src/logic/rings.js');
require('../src/logic/autopilot.js');
const S = globalThis.Sphere;
const { Physics, Rings, Autopilot } = globalThis;

const STRAIGHT_SECONDS = 5.0;
const START_DIR = { x: 0, y: 0, z: 1 }; // equatorial point; north = +y, left = -x

function makePlane(opts) {
  return Physics.createPlane(Object.assign({ dir: START_DIR, alt: 150, heading: 0, speed: 60 }, opts || {}));
}

// Ring `distM` meters along tangent `tangentDir` from the start, at `alt`.
function ringFromStart(distM, tangentDir, alt, normalHeading) {
  const dir = S.moveAlong(START_DIR, tangentDir, distM / S.RADIUS);
  const normal = normalHeading != null ? S.tangentForward(dir, normalHeading) : S.parallelTransport(START_DIR, tangentDir, dir);
  return Rings.createRing(1, dir, alt != null ? alt : 150, normal);
}

const NORTH = { x: 0, y: 1, z: 0 };
const LEFT = { x: -1, y: 0, z: 0 }; // up x north at START_DIR
const RIGHT = { x: 1, y: 0, z: 0 };

test('createState: enabled, fly phase', () => {
  const s = Autopilot.createState();
  assert.strictEqual(s.enabled, true);
  assert.strictEqual(s.phase, 'fly');
  assert.strictEqual(s.lastSigned, null);
});

test('fly phase: rolls toward a ring bearing to the left', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  // ring 600 m to the left
  const ring = ringFromStart(600, LEFT);
  const { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.ok(controls.roll > 0, `expected positive roll (seek left), got ${controls.roll}`);
  assert.ok(controls.roll <= 1.0 + 1e-9, `roll should be <= 1.0 (100% intensity), got ${controls.roll}`);
});

test('fly phase: pitches toward the ring altitude', () => {
  const s = Autopilot.createState();
  const plane = makePlane({ alt: 50 }); // well below the ring
  const ring = ringFromStart(600, NORTH, 150);
  const { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.ok(controls.pitch > 0, `expected positive pitch (climb toward ring), got ${controls.pitch}`);
});

test('fly phase: aligned course holds fast speed up to 120 m/s', () => {
  const s = Autopilot.createState();
  const plane = makePlane(); // ring dead ahead
  const ring = ringFromStart(600, NORTH);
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
  const ring = ringFromStart(600, LEFT);
  plane.speed = 120;
  let { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(controls.speedTarget, 60, 'correcting should cap speed at 60');
  plane.speed = 45;
  ({ controls } = Autopilot.update(s, plane, ring, 0.016));
  assert.strictEqual(controls.speedTarget, 60, 'correcting should not speed up beyond 60');
});

test('align phase: aligned holds 120 m/s, nudging caps at 60 m/s', () => {
  const s = Autopilot.createState();
  // plane just before the ring plane (signed distance in [-50, 0)) -> align
  const plane = makePlane();
  const ringDir = S.moveAlong(START_DIR, NORTH, 600 / S.RADIUS);
  const planeDir = S.moveAlong(START_DIR, NORTH, 590 / S.RADIUS); // 10 m short
  const p = Physics.createPlane({ dir: planeDir, alt: 150, heading: S.headingFromFwd(planeDir, S.parallelTransport(START_DIR, NORTH, planeDir)), speed: 60 });
  const ring = Rings.createRing(1, ringDir, 150, S.tangentForward(ringDir, 0));
  let { controls, phase } = Autopilot.update(s, p, ring, 0.016);
  assert.strictEqual(phase, 'align');
  assert.strictEqual(controls.speedTarget, 120, 'aligned align phase should hold 120');
  // misaligned course -> capped at 60
  const p2 = Physics.createPlane({ dir: planeDir, alt: 150, heading: 0.6, speed: 60 });
  ({ controls } = Autopilot.update(s, p2, ring, 0.016));
  assert.strictEqual(controls.speedTarget, 60, 'misaligned align phase should cap at 60');
});

test('fly phase: altitude correction caps speed at 60 m/s', () => {
  const s = Autopilot.createState();
  const plane = makePlane({ alt: 50 }); // needs a climb -> nudging
  const ring = ringFromStart(600, NORTH, 150);
  plane.speed = 110;
  const { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(controls.speedTarget, 60, 'altitude correction should cap speed at 60');
});

test('fly phase: gentle straight line when ring straight ahead', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  const ring = ringFromStart(600, NORTH);
  const { controls } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(controls.roll, 0);
  assert.strictEqual(controls.pitch, 0);
});

test('a pass across the ring plane without passing through the hole triggers straight phase', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  // plane already past the ring plane (signed > 0): ring behind the plane
  const ring = ringFromStart(-600, NORTH); // 600 m "behind" (south)
  s.lastSigned = -1; // pretend the plane was on the correct side one frame ago
  const { phase } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(phase, 'straight');
});

test('straight phase lasts STRAIGHT_SECONDS then moves to turn-1', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  const ring = ringFromStart(-600, NORTH);
  s.phase = 'straight';
  s.phaseTime = 0;
  s.lastSigned = -1;
  assert.strictEqual(s.phase, 'straight');
  for (let i = 0; i < Math.ceil(STRAIGHT_SECONDS / 0.1) + 1; i++) {
    Autopilot.update(s, plane, ring, 0.1);
  }
  assert.strictEqual(s.phase, 'turn-1', `should have advanced to turn-1, got ${s.phase}`);
});

test('turn-1 completes a 180° turn and moves to return-straight', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  const ring = ringFromStart(-600, NORTH);
  s.phase = 'turn-1';
  s.phaseTime = 0;
  s.turnStartFwd = { x: plane.fwd.x, y: plane.fwd.y, z: plane.fwd.z };
  s.lastSigned = null;
  // rotate plane past 180° - tolerance once
  plane.fwd = S.turnFwd(plane.dir, plane.fwd, Math.PI - 0.05);
  plane.heading = S.headingFromFwd(plane.dir, plane.fwd);
  const { phase } = Autopilot.update(s, plane, ring, 0.1);
  assert.strictEqual(phase, 'return-straight', `should have moved to return-straight, got ${phase}`);
});

test('return-straight waits for 10s after correct side before turn-2', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  // plane on the correct side (signed < 0): ring ahead
  const ring = ringFromStart(600, NORTH);
  s.phase = 'return-straight';
  s.phaseTime = 0;
  s.correctSideAt = null;
  s.lastSigned = 50; // far behind (wrong side)
  s.turnStartFwd = { x: plane.fwd.x, y: plane.fwd.y, z: plane.fwd.z };
  const { phase } = Autopilot.update(s, plane, ring, 0.1);
  assert.strictEqual(s.correctSideAt !== null, true, 'correct side should be recorded when signed < 0');
  // After 10s on the correct side, transition to turn-2
  for (let i = 0; i < 200; i++) {
    Autopilot.update(s, plane, ring, 0.1);
  }
  assert.strictEqual(s.phase, 'turn-2', `should have advanced to turn-2, got ${s.phase}`);
});

test('turn-2 completes a 180° turn and moves back to fly', () => {
  const s = Autopilot.createState();
  const plane = makePlane();
  const ring = ringFromStart(600, NORTH);
  s.phase = 'turn-2';
  s.turnStartFwd = { x: plane.fwd.x, y: plane.fwd.y, z: plane.fwd.z };
  s.phaseTime = 0;
  plane.fwd = S.turnFwd(plane.dir, plane.fwd, Math.PI - 0.05);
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
  const { controls } = Autopilot.update(s, plane, ringFromStart(600, NORTH), 0.016);
  assert.deepStrictEqual(controls, { pitch: 0, roll: 0, speed: 0 });
});

test('fly phase switches to align phase near the approach point', () => {
  const s = Autopilot.createState();
  // plane 10 m before the ring plane -> signed in [-50, 0) -> passedPoint -> align
  const ringDir = S.moveAlong(START_DIR, NORTH, 600 / S.RADIUS);
  const planeDir = S.moveAlong(START_DIR, NORTH, 590 / S.RADIUS);
  const plane = Physics.createPlane({ dir: planeDir, alt: 150, speed: 60 });
  plane.heading = S.headingFromFwd(planeDir, plane.fwd);
  const ring = Rings.createRing(1, ringDir, 150, S.tangentForward(ringDir, 0));
  const { phase } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(phase, 'align');
});

test('align phase: full-intensity roll toward perpendicular heading', () => {
  const s = Autopilot.createState();
  const ringDir = S.moveAlong(START_DIR, NORTH, 600 / S.RADIUS);
  const planeDir = S.moveAlong(START_DIR, NORTH, 590 / S.RADIUS);
  const plane = Physics.createPlane({ dir: planeDir, alt: 150, heading: 0.5, speed: 60 });
  const ring = Rings.createRing(1, ringDir, 150, S.tangentForward(ringDir, 0));
  const { controls, phase } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(phase, 'align');
  assert.ok(Math.abs(controls.roll) > 0.99, `expected full-intensity roll, got ${controls.roll}`);
});

test('fly phase: steers toward the 50m approach point, not the ring center', () => {
  const s = Autopilot.createState();
  const plane = makePlane(); // at start, heading 0 (north)
  // ring 600 m ahead but offset to the left
  const dirAheadLeft = S.moveAlong(START_DIR, S.normalize(S.add(NORTH, LEFT)), 600 / S.RADIUS);
  const ring2 = Rings.createRing(1, dirAheadLeft, 150, S.parallelTransport(START_DIR, S.normalize(S.add(NORTH, LEFT)), dirAheadLeft));
  const { controls } = Autopilot.update(s, plane, ring2, 0.016);
  assert.ok(controls.roll > 0, `expected roll toward the left ring, got ${controls.roll}`);
});

test('align phase: no decaying intensity near the ring', () => {
  const s = Autopilot.createState();
  const ringDir = S.moveAlong(START_DIR, NORTH, 600 / S.RADIUS);
  const planeDir = S.moveAlong(START_DIR, NORTH, 590 / S.RADIUS);
  // heading error ~5.7 deg > deadzone -> full intensity
  const plane = Physics.createPlane({ dir: planeDir, alt: 150, heading: 0.1, speed: 60 });
  const ring = Rings.createRing(1, ringDir, 150, S.tangentForward(ringDir, 0));
  const { controls, phase } = Autopilot.update(s, plane, ring, 0.016);
  assert.strictEqual(phase, 'align');
  assert.strictEqual(Math.abs(controls.roll), 1, `expected full-intensity correction, got ${controls.roll}`);
});