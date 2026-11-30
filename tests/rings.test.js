const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/rings.js');
const { RING_RADIUS, BASE_POINTS, STREAK_BONUS, createRing, generateNextRing, checkRingPass, ringScore, createRingSet, advanceRing, bearingTo, autoTurnRoll } = globalThis.Rings;

test('createRing returns a ring with all fields', () => {
  const r = createRing(1, { x: 0, y: 150, z: 300 }, 0);
  assert.strictEqual(r.id, 1);
  assert.deepStrictEqual(r.center, { x: 0, y: 150, z: 300 });
  assert.strictEqual(r.heading, 0);
  assert.strictEqual(r.radius, RING_RADIUS);
  assert.strictEqual(r.passed, false);
});

test('generateNextRing produces a ring ahead of prev', () => {
  const prev = createRing(1, { x: 0, y: 150, z: 300 }, 0);
  const rng = () => 0.5;
  const next = generateNextRing(prev, rng);
  const delta = { x: next.center.x - prev.center.x, y: 0, z: next.center.z - prev.center.z };
  const prevForward = { x: Math.sin(prev.heading), y: 0, z: Math.cos(prev.heading) };
  const dot = delta.x * prevForward.x + delta.z * prevForward.z;
  assert.ok(dot > 0, `next ring should be ahead of prev, dot=${dot}`);
});

test('checkRingPass is true for a plane crossing the center', () => {
  const ring = createRing(1, { x: 0, y: 150, z: 300 }, 0);
  // plane flying along +z (heading 0), crossing the ring plane at z=300
  const prevPos = { x: 0, y: 150, z: 295 };
  const currPos = { x: 0, y: 150, z: 305 };
  assert.strictEqual(checkRingPass(prevPos, currPos, ring), true);
});

test('checkRingPass is false for a plane crossing off-center', () => {
  const ring = createRing(1, { x: 0, y: 150, z: 300 }, 0);
  // plane crossing the ring plane but far off-center (100m to the side)
  const prevPos = { x: 100, y: 150, z: 295 };
  const currPos = { x: 100, y: 150, z: 305 };
  assert.strictEqual(checkRingPass(prevPos, currPos, ring), false);
});

test('checkRingPass is false for a plane that never crosses', () => {
  const ring = createRing(1, { x: 0, y: 150, z: 300 }, 0);
  const prevPos = { x: 0, y: 150, z: 100 };
  const currPos = { x: 0, y: 150, z: 200 };
  assert.strictEqual(checkRingPass(prevPos, currPos, ring), false);
});

test('ringScore increases with streak', () => {
  assert.strictEqual(ringScore(0), BASE_POINTS);
  assert.strictEqual(ringScore(1), BASE_POINTS + STREAK_BONUS);
  assert.strictEqual(ringScore(3), BASE_POINTS + 3 * STREAK_BONUS);
  assert.ok(ringScore(5) > ringScore(0));
});

test('createRingSet starts with one ring', () => {
  const set = createRingSet();
  assert.strictEqual(set.rings.length, 1);
  assert.ok(set.rings[0].center);
});

test('advanceRing replaces the passed ring with a fresh one ahead', () => {
  const set = createRingSet();
  const firstId = set.rings[0].id;
  advanceRing(set, () => 0.5);
  assert.strictEqual(set.rings.length, 1);
  assert.notStrictEqual(set.rings[0].id, firstId);
  // new ring should be ahead of the old position
  assert.ok(set.rings[0].center.z > 300, `new ring should be ahead, got z=${set.rings[0].center.z}`);
});

test('bearingTo returns 0 for a ring straight ahead', () => {
  const ring = createRing(1, { x: 0, y: 150, z: 300 }, 0);
  const pos = { x: 0, y: 150, z: 0 };
  assert.strictEqual(bearingTo(ring, pos, 0), 0);
});

test('bearingTo returns positive for a ring to the right', () => {
  const ring = createRing(1, { x: 50, y: 150, z: 300 }, 0);
  const pos = { x: 0, y: 150, z: 0 };
  assert.ok(bearingTo(ring, pos, 0) > 0);
});

test('bearingTo returns negative for a ring to the left', () => {
  const ring = createRing(1, { x: -50, y: 150, z: 300 }, 0);
  const pos = { x: 0, y: 150, z: 0 };
  assert.ok(bearingTo(ring, pos, 0) < 0);
});

test('bearingTo accounts for heading', () => {
  const ring = createRing(1, { x: 50, y: 150, z: 300 }, 0);
  const pos = { x: 0, y: 150, z: 0 };
  const b = bearingTo(ring, pos, 0.5);
  assert.ok(b < 0, `expected negative bearing, got ${b}`);
});

test('checkRingPass is false for a plane crossing exactly at the radius edge', () => {
  const ring = createRing(1, { x: 0, y: 150, z: 300 }, 0);
  const prevPos = { x: RING_RADIUS, y: 150, z: 295 };
  const currPos = { x: RING_RADIUS, y: 150, z: 305 };
  assert.strictEqual(checkRingPass(prevPos, currPos, ring), false);
});

test('generateNextRing spawns the next ring farther away', () => {
  const prev = createRing(1, { x: 0, y: 150, z: 300 }, 0);
  for (const r of [0, 0.25, 0.5, 0.75, 1]) {
    const next = generateNextRing(prev, () => r);
    const dx = next.center.x - prev.center.x;
    const dz = next.center.z - prev.center.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    assert.ok(dist >= 400, `distance should be >= 400, got ${dist}`);
  }
});

test('autoTurnRoll returns 0 when the ring is within range', () => {
  const ring = createRing(1, { x: 0, y: 150, z: 200 }, 0);
  const pos = { x: 0, y: 150, z: 0 };
  assert.strictEqual(autoTurnRoll(ring, pos, 0), 0);
});

test('autoTurnRoll returns 0 for a null ring', () => {
  assert.strictEqual(autoTurnRoll(null, { x: 0, y: 150, z: 0 }, 0), 0);
});

test('autoTurnRoll steers toward a ring far ahead', () => {
  const ring = createRing(1, { x: 0, y: 150, z: 800 }, 0);
  const pos = { x: 0, y: 150, z: 0 };
  const roll = autoTurnRoll(ring, pos, 0);
  assert.strictEqual(roll, 0, `ring straight ahead should give ~0 roll, got ${roll}`);
});

test('autoTurnRoll turns toward a far ring off to the side', () => {
  // world +x appears on screen left (camera looks along +z), so a ring at
  // world +x is to the plane's left and should give a positive roll (seek left)
  const ring = createRing(1, { x: 300, y: 150, z: 600 }, 0);
  const pos = { x: 0, y: 150, z: 0 };
  const roll = autoTurnRoll(ring, pos, 0);
  assert.ok(roll > 0, `ring to the left should give positive roll (seek left), got ${roll}`);
  const rightRing = createRing(1, { x: -300, y: 150, z: 600 }, 0);
  const rightRoll = autoTurnRoll(rightRing, pos, 0);
  assert.ok(rightRoll < 0, `ring to the right should give negative roll (seek right), got ${rightRoll}`);
});

test('autoTurnRoll rate increases with distance', () => {
  const pos = { x: 0, y: 150, z: 0 };
  const near = createRing(1, { x: 0, y: 150, z: 400 }, 0);
  const far = createRing(1, { x: 0, y: 150, z: 700 }, 0);
  // both straight ahead -> roll ~0; instead use lateral offset so bearing is the same
  const nearSide = createRing(1, { x: 200, y: 150, z: 400 }, 0);
  const farSide = createRing(1, { x: 200, y: 150, z: 700 }, 0);
  const nearRoll = Math.abs(autoTurnRoll(nearSide, pos, 0));
  const farRoll = Math.abs(autoTurnRoll(farSide, pos, 0));
  assert.ok(farRoll > nearRoll, `far ring should give a stronger turn rate (${farRoll} vs ${nearRoll})`);
});

test('autoTurnRoll clamps to [-1, 1]', () => {
  const ring = createRing(1, { x: 1000, y: 150, z: 100 }, 0);
  const pos = { x: 0, y: 150, z: 0 };
  const roll = autoTurnRoll(ring, pos, 0);
  assert.ok(Math.abs(roll) <= 1, `roll should be clamped, got ${roll}`);
});

test('autoTurnRoll returns 0 when the player is manually steering', () => {
  const ring = createRing(1, { x: 300, y: 150, z: 600 }, 0);
  const pos = { x: 0, y: 150, z: 0 };
  assert.strictEqual(autoTurnRoll(ring, pos, 0, true), 0, 'manual steering must not be overridden');
});

test('autoTurnRoll returns 0 when the ring is just a few degrees away', () => {
  // ring straight ahead-ish (~2 degrees bearing), far enough to trigger the auto-turn
  const dist = 600;
  const bearingRad = 2 * Math.PI / 180;
  const ring = createRing(1, { x: Math.sin(bearingRad) * dist, y: 150, z: Math.cos(bearingRad) * dist }, 0);
  const pos = { x: 0, y: 150, z: 0 };
  assert.strictEqual(autoTurnRoll(ring, pos, 0), 0, 'plane nearly aligned should tune to normal');
});

test('autoTurnRoll is non-zero when the ring is far and off to the side', () => {
  const ring = createRing(1, { x: 300, y: 150, z: 600 }, 0);
  const pos = { x: 0, y: 150, z: 0 };
  assert.notStrictEqual(autoTurnRoll(ring, pos, 0), 0);
});
