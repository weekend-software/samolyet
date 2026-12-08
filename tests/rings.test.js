const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/sphere.js');
require('../src/logic/rings.js');
const S = globalThis.Sphere;
const { RING_RADIUS, BASE_POINTS, STREAK_BONUS, createRing, generateNextRing, checkRingPass, ringScore, createRingSet, advanceRing, bearingTo } = globalThis.Rings;

// Helper: a ring at a surface direction with a tangent normal.
function ringAt(id, dir, alt, heading) {
  const normal = S.tangentForward(dir, heading);
  return createRing(id, dir, alt, normal);
}

test('createRing returns a ring with all fields', () => {
  const dir = { x: 0, y: 0, z: 1 };
  const r = createRing(1, dir, 150, { x: 1, y: 0, z: 0 });
  assert.strictEqual(r.id, 1);
  assert.ok(Math.abs(S.len(r.dir) - 1) < 1e-12);
  assert.strictEqual(r.alt, 150);
  assert.ok(Math.abs(S.dot(r.normal, r.dir)) < 1e-12, 'normal must be tangent');
  assert.deepStrictEqual(r.center, S.posAt(dir, 150));
  assert.strictEqual(r.radius, RING_RADIUS);
  assert.strictEqual(r.passed, false);
});

test('generateNextRing produces a ring ahead of prev', () => {
  const dir = { x: 0, y: 0, z: 1 };
  const prev = ringAt(1, dir, 150, 0); // normal = north = +y at this dir
  const rng = () => 0.5;
  const next = generateNextRing(prev, rng);
  // chord from prev center to next center must have a positive component along prev normal
  const delta = S.sub(next.center, prev.center);
  assert.ok(S.dot(delta, prev.normal) > 0, `next ring should be ahead of prev, dot=${S.dot(delta, prev.normal)}`);
  // arc distance along the surface >= 400 m
  const arc = S.angleBetween(prev.dir, next.dir) * S.RADIUS;
  assert.ok(arc >= 399, `arc distance should be >= 400, got ${arc}`);
  assert.ok(next.id === 2);
  assert.ok(next.alt >= 80 && next.alt <= 220, `alt out of range: ${next.alt}`);
});

test('generateNextRing spawns the next ring at least 400m away for any rng', () => {
  const prev = ringAt(1, { x: 0, y: 0, z: 1 }, 150, 0);
  for (const r of [0, 0.25, 0.5, 0.75, 1]) {
    const next = generateNextRing(prev, () => r);
    const arc = S.angleBetween(prev.dir, next.dir) * S.RADIUS;
    assert.ok(arc >= 399, `distance should be >= 400 for rng=${r}, got ${arc}`);
  }
});

test('generateNextRing stays on the planet for many steps', () => {
  let ring = ringAt(1, S.normalize({ x: 0.3, y: 0.8, z: -0.5 }), 120, 0.4);
  let seed = 12345;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) {
    ring = generateNextRing(ring, rng);
    assert.ok(Math.abs(S.len(ring.dir) - 1) < 1e-9, `dir unit at ${ring.id}`);
    assert.ok(Math.abs(S.len(ring.normal) - 1) < 1e-9, `normal unit at ${ring.id}`);
    assert.ok(Math.abs(S.dot(ring.normal, ring.dir)) < 1e-9, `normal tangent at ${ring.id}`);
    assert.ok(Number.isFinite(ring.center.x) && Number.isFinite(ring.center.y) && Number.isFinite(ring.center.z));
    assert.ok(ring.alt >= 80 && ring.alt <= 220);
  }
});

test('checkRingPass is true for a plane crossing the center', () => {
  // Ring at dir z, alt 150: center = (0, 0, 4350). Heading pi/2 => normal = east = up x north = -x.
  // Ring plane: x = 0 (vertical, like the flat game). In-plane axes: y and z.
  const ring2 = ringAt(1, { x: 0, y: 0, z: 1 }, 150, Math.PI / 2);
  const prevPos = { x: 10, y: 0, z: 4350 };
  const currPos = { x: -10, y: 0, z: 4350 };
  assert.strictEqual(checkRingPass(prevPos, currPos, ring2), true, 'crossing through the center should pass');
  // off-center by 100 m laterally (along z, an in-plane axis)
  const prevPos2 = { x: 10, y: 0, z: 4450 };
  const currPos2 = { x: -10, y: 0, z: 4450 };
  assert.strictEqual(checkRingPass(prevPos2, currPos2, ring2), false, 'crossing 100m off-center should miss');
});

test('checkRingPass is false when never crossing', () => {
  const ring = ringAt(1, { x: 0, y: 0, z: 1 }, 150, Math.PI / 2);
  const prevPos = { x: 10, y: 0, z: 4350 };
  const currPos = { x: 20, y: 0, z: 4350 };
  assert.strictEqual(checkRingPass(prevPos, currPos, ring), false);
});

test('checkRingPass is false at the radius edge', () => {
  const ring = ringAt(1, { x: 0, y: 0, z: 1 }, 150, Math.PI / 2);
  // normal = -x; in-plane axes: y (vertical) and z. Offset 17 m along z (< 18 radius) passes,
  // offset 19 m along z misses.
  const near = { x: 10, y: 0, z: 4350 + 17 };
  const nearNext = { x: -10, y: 0, z: 4350 + 17 };
  assert.strictEqual(checkRingPass(near, nearNext, ring), true);
  const far = { x: 10, y: 0, z: 4350 + 19 };
  const farNext = { x: -10, y: 0, z: 4350 + 19 };
  assert.strictEqual(checkRingPass(far, farNext, ring), false);
});

test('bearingTo: 0 dead ahead, positive to the left, negative to the right', () => {
  // Plane at dir z, alt 150, heading 0 (facing north = +y).
  const dir = { x: 0, y: 0, z: 1 };
  const pos = S.posAt(dir, 150); // (0, 0, 4350)
  const fwd = S.tangentForward(dir, 0); // +y
  // Ring dead ahead: 600 m north along the surface => dir rotated toward +y
  const aheadDir = S.moveAlong(dir, fwd, 600 / S.RADIUS);
  const ahead = ringAt(1, aheadDir, 150, 0);
  assert.ok(Math.abs(bearingTo(ahead, pos, dir, fwd)) < 1, `dead ahead should be ~0, got ${bearingTo(ahead, pos, dir, fwd)}`);
  // Ring to the left (heading +pi/2 from the plane's frame = up x north side):
  // at dir z: north=+y, east(up x north) = z x y = -x. Left of facing +y is up x fwd = z x y = -x.
  const leftDir = S.moveAlong(dir, { x: -1, y: 0, z: 0 }, 600 / S.RADIUS);
  const left = ringAt(1, leftDir, 150, 0);
  assert.ok(bearingTo(left, pos, dir, fwd) > 30, `left ring should be positive, got ${bearingTo(left, pos, dir, fwd)}`);
  // Ring to the right
  const rightDir = S.moveAlong(dir, { x: 1, y: 0, z: 0 }, 600 / S.RADIUS);
  const right = ringAt(1, rightDir, 150, 0);
  assert.ok(bearingTo(right, pos, dir, fwd) < -30, `right ring should be negative, got ${bearingTo(right, pos, dir, fwd)}`);
});

test('bearingTo: plane heading offset flips the sign', () => {
  const dir = { x: 0, y: 0, z: 1 };
  const pos = S.posAt(dir, 150);
  const fwd0 = S.tangentForward(dir, 0);
  const leftDir = S.moveAlong(dir, { x: -1, y: 0, z: 0 }, 600 / S.RADIUS);
  const left = ringAt(1, leftDir, 150, 0);
  // Plane turned 90 deg left (facing the ring): bearing ~0
  const fwdLeft = S.tangentForward(dir, Math.PI / 2);
  assert.ok(Math.abs(bearingTo(left, pos, dir, fwdLeft)) < 1);
  // Plane turned 90 deg right: ring now ~180 deg away
  const fwdRight = S.tangentForward(dir, -Math.PI / 2);
  const b = bearingTo(left, pos, dir, fwdRight);
  assert.ok(Math.abs(Math.abs(b) - 180) < 1, `expected ~180, got ${b}`);
});

test('createRingSet puts the first ring ahead of the start', () => {
  const startDir = { x: 0, y: 0, z: 1 };
  const set = createRingSet(startDir, 150, 0);
  assert.strictEqual(set.rings.length, 1);
  const r = set.rings[0];
  assert.strictEqual(r.id, 1);
  const delta = S.sub(r.center, S.posAt(startDir, 150));
  assert.ok(S.dot(delta, S.tangentForward(startDir, 0)) > 0, 'first ring should be ahead');
});

test('advanceRing replaces the ring set with the next ring', () => {
  const set = createRingSet({ x: 0, y: 0, z: 1 }, 150, 0);
  const rng = () => 0.5;
  advanceRing(set, rng);
  assert.strictEqual(set.rings.length, 1);
  assert.strictEqual(set.rings[0].id, 2);
});

test('scoring: ringScore base and streak', () => {
  assert.strictEqual(ringScore(0, 60), BASE_POINTS);
  assert.strictEqual(ringScore(1, 60), Math.round((BASE_POINTS + STREAK_BONUS) * 1.08));
  assert.strictEqual(ringScore(3, 60), Math.round((BASE_POINTS + 3 * STREAK_BONUS) * 1.24));
  assert.ok(ringScore(5, 60) > ringScore(0, 60));
  assert.strictEqual(ringScore(2, 60), Math.round(150 * 1.16)); // 2-ring streak => x1.16
  assert.strictEqual(ringScore(0), 100); // no speed -> 100%
});

test('scoring: speed multiplier anchors and interpolation', () => {
  const { speedMultiplier } = globalThis.Rings;
  assert.strictEqual(speedMultiplier(30), 0.2);
  assert.strictEqual(speedMultiplier(60), 1.0);
  assert.strictEqual(speedMultiplier(300), 5.0);
  assert.strictEqual(speedMultiplier(330), 10.0);
  assert.strictEqual(speedMultiplier(15), 0.2); // clamped low
  assert.strictEqual(speedMultiplier(400), 10.0); // clamped high
  assert.strictEqual(speedMultiplier(null), 1);
  const mid = speedMultiplier(180); // midpoint of 60..300 => (1+5)/2
  assert.ok(Math.abs(mid - 3.0) < 1e-9, `expected ~3.0, got ${mid}`);
});

test('scoring: streak multiplier caps at x5', () => {
  const { streakMultiplier } = globalThis.Rings;
  assert.strictEqual(streakMultiplier(0), 1);
  assert.strictEqual(streakMultiplier(1), 1.08);
  assert.strictEqual(streakMultiplier(25), 3.0);
  assert.strictEqual(streakMultiplier(50), 5.0);
  assert.strictEqual(streakMultiplier(100), 5.0, 'capped at x5');
});

test('scoring: combined ringScore', () => {
  // streak 10, speed 300: base 100+250=350, speed x5, streak x1.8 => 3150
  assert.strictEqual(ringScore(10, 300), 3150);
  assert.strictEqual(ringScore(0, 300), 500);
  assert.strictEqual(ringScore(0, 330), 1000);
  assert.strictEqual(ringScore(0, 30), 20);
  assert.strictEqual(ringScore(50, 60), Math.round((100 + 25 * 50) * 5.0));
  assert.strictEqual(ringScore(50, 30), Math.round((100 + 25 * 50) * 0.2 * 5.0));
});