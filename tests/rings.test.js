const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/rings.js');
const { RING_RADIUS, BASE_POINTS, STREAK_BONUS, createRing, generateNextRing, checkRingPass, ringScore, createRingSet, advanceRing, bearingTo } = globalThis.Rings;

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
  assert.strictEqual(ringScore(1), Math.round((BASE_POINTS + STREAK_BONUS) * 1.08));
  assert.strictEqual(ringScore(3), Math.round((BASE_POINTS + 3 * STREAK_BONUS) * 1.24));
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

test('speedMultiplier anchors: 30->0.2, 60->1.0, 300->5.0, 330->10.0', () => {
  const { speedMultiplier } = globalThis.Rings;
  assert.strictEqual(speedMultiplier(30), 0.2);
  assert.strictEqual(speedMultiplier(60), 1.0);
  assert.strictEqual(speedMultiplier(300), 5.0);
  assert.strictEqual(speedMultiplier(330), 10.0);
});

test('speedMultiplier clamps outside the range', () => {
  const { speedMultiplier } = globalThis.Rings;
  assert.strictEqual(speedMultiplier(0), 0.2);
  assert.strictEqual(speedMultiplier(330 + 100), 10.0);
});

test('speedMultiplier interpolates piecewise', () => {
  const { speedMultiplier } = globalThis.Rings;
  // midpoint of 60..300 is (1 + 5)/2 = 3
  const mid = speedMultiplier(180);
  assert.ok(Math.abs(mid - 3.0) < 1e-9, `expected ~3.0, got ${mid}`);
});

test('ringScore scales base+streak by the speed multiplier', () => {
  assert.strictEqual(ringScore(0, 60), 100);   // 60 m/s -> 100%
  assert.strictEqual(ringScore(0, 300), 500);   // 300 m/s -> 500%
  assert.strictEqual(ringScore(0, 330), 1000);  // 330 m/s -> 1000%
  assert.strictEqual(ringScore(0, 30), 20);     // 30 m/s -> 20%
  assert.strictEqual(ringScore(2, 60), Math.round(150 * 1.16));    // 2-ring streak => x1.16 streak multiplier
  assert.strictEqual(ringScore(0), 100);        // no speed -> 100%
});

test('streakMultiplier: +8% per ring, caps at x5 at 50 in a row', () => {
  const { streakMultiplier } = globalThis.Rings;
  assert.strictEqual(streakMultiplier(0), 1);
  assert.strictEqual(streakMultiplier(1), 1.08);
  assert.strictEqual(streakMultiplier(25), 3.0);
  assert.strictEqual(streakMultiplier(50), 5.0);
  assert.strictEqual(streakMultiplier(100), 5.0, 'capped at x5');
});

test('ringScore applies streak multiplier on top of the speed multiplier', () => {
  // streak 50 => x5, at 60 m/s => speed x1.0: (100 + 25*50) * 1.0 * 5 = 2250... wait 100+1250=1350*5=6750
  const s50 = ringScore(50, 60);
  assert.strictEqual(s50, Math.round((100 + 25 * 50) * 5.0));
  // streak 0 -> x1 (no extra bonus)
  assert.strictEqual(ringScore(0, 60), 100);
  // high streak at low speed: (100 + 25*50) * 0.2 (30 m/s) * 5 = 1350 * 1 = 1350
  assert.strictEqual(ringScore(50, 30), Math.round((100 + 25 * 50) * 0.2 * 5.0));
});
