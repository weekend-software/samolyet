const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/sphere.js');
require('../src/logic/terrain.js');
require('../src/logic/traffic.js');
const S = globalThis.Sphere;
const T = globalThis.Terrain;
const { nearestCityDistance, hornVolume, getHornInterval } = globalThis.Traffic;

test('nearestCityDistance is non-negative (finite or Infinity)', () => {
  const dir = S.normalize({ x: 0.35, y: 0.9, z: 0.25 });
  const dist = nearestCityDistance(dir);
  assert.ok(dist >= 0, `dist=${dist}`);
  assert.ok(Number.isFinite(dist) || dist === Infinity, `dist=${dist}`);
});

test('a plane standing on a city tile has ~zero distance to a city', () => {
  const cityTile = T.tiles.find((t) => t.region === 'city');
  assert.ok(cityTile, 'no city tiles on the planet');
  const dist = nearestCityDistance(cityTile.dir);
  assert.ok(dist >= 0 && dist < 1, `expected ~0 on a city tile, got ${dist}`);
});

test('nearestCityDistance grows away from cities', () => {
  // A sea tile far from any city tile within the scan radius should report a
  // larger distance than a city tile itself.
  const cityTile = T.tiles.find((t) => t.region === 'city');
  const seaTile = T.tiles.find((t) => t.region === 'sea');
  assert.ok(cityTile && seaTile);
  const dCity = nearestCityDistance(cityTile.dir);
  const dSea = nearestCityDistance(seaTile.dir);
  assert.ok(dCity < dSea || dSea === Infinity, `city ${dCity} should be nearer than sea ${dSea}`);
});

test('hornVolume is 0 beyond the audible radius', () => {
  assert.strictEqual(hornVolume(2000), 0);
  assert.strictEqual(hornVolume(Infinity), 0);
});

test('hornVolume is in 0..1 and stronger when closer', () => {
  const near = hornVolume(150);
  const far = hornVolume(700);
  assert.ok(near > far);
  assert.ok(near > 0 && near <= 1);
  assert.ok(far > 0 && far < 0.6);
});

test('getHornInterval returns a value within [MIN_INTERVAL, MAX_INTERVAL]', () => {
  for (let i = 0; i < 20; i++) {
    const v = getHornInterval(Math.random);
    assert.ok(v >= globalThis.Traffic.MIN_INTERVAL && v <= globalThis.Traffic.MAX_INTERVAL);
  }
});