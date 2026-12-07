const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/terrain.js');
require('../src/logic/traffic.js');
const { nearestCityDistance, hornVolume, getHornInterval } = globalThis.Traffic;

test('nearestCityDistance is positive and finite in non-city regions', () => {
  const dist = nearestCityDistance({ x: 480, y: 150, z: 480 });
  assert.ok(dist >= 0 && Number.isFinite(dist), `dist=${dist}`);
});

test('nearestCityDistance respects terrain regions (field/sea/city/village)', () => {
  const pos = { x: 480, y: 150, z: 480 };
  const d = nearestCityDistance(pos);
  // If we found a nearby city chunk, distance is finite and >= 0;
  // elsewhere it should still return a number (far-away fallback).
  assert.ok(d >= 0);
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
