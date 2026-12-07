const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/birds.js');
const {
  flockForChunk,
  birdPosition,
  DEFAULT_CHUNK_SIZE,
  GULLS_PER_FLOCK_MIN,
  GULLS_PER_FLOCK_MAX,
  ALTITUDE_MIN,
  ALTITUDE_MAX
} = globalThis.Birds;

test('flockForChunk is deterministic for the same chunk', () => {
  assert.deepStrictEqual(flockForChunk(3, 5), flockForChunk(3, 5));
  assert.deepStrictEqual(flockForChunk(-4, 2), flockForChunk(-4, 2));
});

test('flock size stays within the configured range', () => {
  for (let i = -6; i <= 6; i++) {
    const flock = flockForChunk(i, i * 3);
    assert.ok(
      flock.birds.length >= GULLS_PER_FLOCK_MIN && flock.birds.length <= GULLS_PER_FLOCK_MAX,
      `flock at ${i} has ${flock.birds.length} birds`
    );
  }
});

test('bird orbit centers lie inside the chunk', () => {
  const size = DEFAULT_CHUNK_SIZE;
  const flock = flockForChunk(2, -3);
  const originX = 2 * size;
  const originZ = -3 * size;
  for (const bird of flock.birds) {
    assert.ok(bird.cx >= originX && bird.cx <= originX + size, `cx out of chunk: ${bird.cx}`);
    assert.ok(bird.cz >= originZ && bird.cz <= originZ + size, `cz out of chunk: ${bird.cz}`);
    assert.ok(bird.radius > 0, 'orbit radius must be positive');
  }
});

test('gulls fly within the configured altitude band', () => {
  for (let i = 0; i < 20; i++) {
    const flock = flockForChunk(i, i + 7);
    for (const bird of flock.birds) {
      assert.ok(
        bird.y >= ALTITUDE_MIN && bird.y <= ALTITUDE_MAX,
        `altitude ${bird.y} outside [${ALTITUDE_MIN}, ${ALTITUDE_MAX}]`
      );
    }
  }
});

test('birdPosition orbits its center and stays in the altitude band', () => {
  const flock = flockForChunk(1, 1);
  for (const bird of flock.birds) {
    for (let t = 0; t <= 20; t += 0.5) {
      const p = birdPosition(bird, t);
      const dx = p.x - bird.cx;
      const dz = p.z - bird.cz;
      assert.ok(Math.hypot(dx, dz) <= bird.radius + 1e-6, `bird left its orbit at t=${t}`);
      assert.ok(p.y >= ALTITUDE_MIN - bird.bobAmp - 1e-6, `bird too low at t=${t}: ${p.y}`);
      assert.ok(p.y <= ALTITUDE_MAX + bird.bobAmp + 1e-6, `bird too high at t=${t}: ${p.y}`);
      assert.ok(Number.isFinite(p.heading), 'heading must be finite');
      assert.ok(Number.isFinite(p.flap), 'flap must be finite');
    }
  }
});

test('birdPosition moves over time', () => {
  const bird = flockForChunk(5, 5).birds[0];
  const a = birdPosition(bird, 0);
  const b = birdPosition(bird, 1.5);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.5, 'bird should move between samples');
});

test('different chunks produce different flocks', () => {
  const a = flockForChunk(1, 2);
  const b = flockForChunk(8, -5);
  assert.notDeepStrictEqual(a.birds, b.birds);
});

test('flock center sits inside the chunk', () => {
  const size = DEFAULT_CHUNK_SIZE;
  const flock = flockForChunk(-2, 4);
  assert.ok(flock.center.x >= -2 * size && flock.center.x <= -2 * size + size);
  assert.ok(flock.center.z >= 4 * size && flock.center.z <= 4 * size + size);
  assert.ok(flock.center.y >= ALTITUDE_MIN && flock.center.y <= ALTITUDE_MAX);
});
