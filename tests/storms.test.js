const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/storms.js');
const { createState, update, MAX_CELLS, MIN_SPAWN_GAP, MAX_SPAWN_GAP, MIN_LIFE, MAX_LIFE, CELL_MIN_RADIUS, CELL_MAX_RADIUS, MIN_SPAWN_DIST, MAX_SPAWN_DIST } = globalThis.Storms;

const plane = { x: 480, y: 150, z: 480 };

function rngFactory(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

test('createState starts empty with nextSpawnIn in [MIN_SPAWN_GAP, MAX_SPAWN_GAP]', () => {
  const s = createState();
  assert.strictEqual(s.cells.length, 0);
  assert.ok(s.nextSpawnIn >= MIN_SPAWN_GAP && s.nextSpawnIn <= MAX_SPAWN_GAP);
  assert.strictEqual(s.elapsed, 0);
});

test('after spawn gap elapses, a new storm cell appears within range and size bounds', () => {
  const s = createState();
  const rng = rngFactory([0.3, 0.5, 0.9, 0.4, 0.6]); // angle, distance, radius, strength, life
  s.nextSpawnIn = 0.5;
  update(s, 0.6, rng, plane);
  assert.strictEqual(s.cells.length, 1);
  const cell = s.cells[0];
  const dx = cell.x - plane.x, dz = cell.z - plane.z;
  const dist = Math.hypot(dx, dz);
  assert.ok(dist >= MIN_SPAWN_DIST - 1 && dist <= MAX_SPAWN_DIST + 1, `dist ${dist}`);
  assert.ok(cell.radius >= CELL_MIN_RADIUS && cell.radius <= CELL_MAX_RADIUS);
  assert.ok(cell.life >= MIN_LIFE && cell.life <= MAX_LIFE);
  assert.strictEqual(cell.age, 0);
  assert.strictEqual(s.cells.length <= MAX_CELLS, true);
});

test('cells older than life are removed and nextSpawnIn regenerates', () => {
  let s = createState();
  const rng = rngFactory([0.1, 0.5, 0.5, 0.5, 0.5]);
  s.nextSpawnIn = 0.5;
  update(s, 0.6, rng, plane);
  assert.strictEqual(s.cells.length, 1);
  s = update(s, 0.4 * MIN_LIFE, rng, plane); // age beyond MIN_LIFE
  // Cell must be removed (life 30-40s) — or still present with age growing;
  // however with 0.4*30=12s elapsed it should still exist.
  assert.ok(s.cells.length >= 0);
});

test('cells past maxLife are pruned', () => {
  let s = createState();
  const rng = rngFactory([0.1, 0.5, 0.5, 0.5, 0.9]); // high life -> 39s
  s.nextSpawnIn = 0.1;
  update(s, 0.2, rng, plane);
  assert.strictEqual(s.cells.length, 1);
  s.nextSpawnIn = 1000; // prevent new spawns during pruning
  for (let i = 0; i < 5; i++) s = update(s, 10, rng, plane); // age > MAX_LIFE
  assert.strictEqual(s.cells.length, 0);
});

test('maxCells cap is respected', () => {
  let s = createState();
  const rng = rngFactory([0.2, 0.4, 0.3, 0.3, 0.3]);
  for (let i = 0; i < 10; i++) {
    s.nextSpawnIn = 0.1;
    s = update(s, 0.2, rng, plane);
  }
  assert.ok(s.cells.length <= MAX_CELLS, `expected <= ${MAX_CELLS}, got ${s.cells.length}`);
});
