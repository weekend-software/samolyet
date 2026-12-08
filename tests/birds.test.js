const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/birds.js');
const {
  flockForTile,
  birdPosition,
  GULLS_PER_FLOCK_MIN,
  GULLS_PER_FLOCK_MAX,
  ALTITUDE_MIN,
  ALTITUDE_MAX,
  ORBIT_RADIUS_MIN,
  ORBIT_RADIUS_MAX,
  TILE_REACH
} = globalThis.Birds;

test('flockForTile is deterministic for the same tile', () => {
  assert.deepStrictEqual(flockForTile(3), flockForTile(3));
  assert.deepStrictEqual(flockForTile(4001), flockForTile(4001));
});

test('flock size stays within the configured range', () => {
  for (let i = 0; i < 40; i++) {
    const flock = flockForTile(i * 97);
    assert.ok(
      flock.birds.length >= GULLS_PER_FLOCK_MIN && flock.birds.length <= GULLS_PER_FLOCK_MAX,
      `flock at ${i * 97} has ${flock.birds.length} birds`
    );
  }
});

test('bird orbits stay inside the tile (reach within the hex inradius)', () => {
  for (let i = 0; i < 40; i++) {
    const flock = flockForTile(i * 131 + 7);
    for (const bird of flock.birds) {
      // center + orbit radius + margin must fit inside the tile reach
      const reach = Math.hypot(bird.e, bird.n) + bird.radius;
      assert.ok(reach <= TILE_REACH, `bird orbit reach ${reach} exceeds tile reach ${TILE_REACH}`);
      assert.ok(bird.radius >= ORBIT_RADIUS_MIN && bird.radius <= ORBIT_RADIUS_MAX, `radius ${bird.radius}`);
    }
  }
});

test('gulls fly within the configured altitude band', () => {
  for (let i = 0; i < 20; i++) {
    const flock = flockForTile(i + 3);
    for (const bird of flock.birds) {
      assert.ok(
        bird.alt >= ALTITUDE_MIN && bird.alt <= ALTITUDE_MAX,
        `altitude ${bird.alt} outside [${ALTITUDE_MIN}, ${ALTITUDE_MAX}]`
      );
    }
  }
});

test('birdPosition orbits its center and stays in the altitude band', () => {
  const flock = flockForTile(11);
  for (const bird of flock.birds) {
    for (let t = 0; t <= 20; t += 0.5) {
      const p = birdPosition(bird, t);
      const de = p.e - bird.e;
      const dn = p.n - bird.n;
      assert.ok(Math.hypot(de, dn) <= bird.radius + 1e-6, `bird left its orbit at t=${t}`);
      assert.ok(p.alt >= ALTITUDE_MIN - bird.bobAmp - 1e-6, `bird too low at t=${t}: ${p.alt}`);
      assert.ok(p.alt <= ALTITUDE_MAX + bird.bobAmp + 1e-6, `bird too high at t=${t}: ${p.alt}`);
      assert.ok(Number.isFinite(p.heading), 'heading must be finite');
      assert.ok(Number.isFinite(p.flap), 'flap must be finite');
    }
  }
});

test('birdPosition moves over time', () => {
  const bird = flockForTile(5).birds[0];
  const a = birdPosition(bird, 0);
  const b = birdPosition(bird, 1.5);
  assert.ok(Math.hypot(a.e - b.e, a.n - b.n) > 0.5, 'bird should move between samples');
});

test('different tiles produce different flocks', () => {
  const a = flockForTile(1);
  const b = flockForTile(2);
  assert.notDeepStrictEqual(a.birds, b.birds);
});

test('flock center sits inside the tile', () => {
  const flock = flockForTile(17);
  assert.ok(Math.hypot(flock.center.e, flock.center.n) <= TILE_REACH);
  assert.ok(flock.center.alt >= ALTITUDE_MIN && flock.center.alt <= ALTITUDE_MAX);
});