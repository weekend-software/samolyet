const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/sphere.js');
require('../src/logic/storms.js');
const S = globalThis.Sphere;
const { createState, update, MAX_CELLS, MIN_SPAWN_GAP, MAX_SPAWN_GAP, MIN_LIFE, MAX_LIFE, CELL_MIN_RADIUS, CELL_MAX_RADIUS, MIN_SPAWN_DIST, MAX_SPAWN_DIST } = globalThis.Storms;

const planeDir = S.normalize({ x: 0.3, y: 0.8, z: -0.5 });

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
  update(s, 0.6, rng, planeDir);
  assert.strictEqual(s.cells.length, 1);
  const cell = s.cells[0];
  assert.ok(Math.abs(S.len(cell.dir) - 1) < 1e-9, 'cell dir must be unit');
  const dist = S.angleBetween(cell.dir, planeDir) * S.RADIUS;
  assert.ok(dist >= MIN_SPAWN_DIST - 1 && dist <= MAX_SPAWN_DIST + 1, `dist ${dist}`);
  assert.ok(cell.radius >= CELL_MIN_RADIUS && cell.radius <= CELL_MAX_RADIUS);
  assert.ok(cell.life >= MIN_LIFE && cell.life <= MAX_LIFE);
  assert.strictEqual(cell.age, 0);
  assert.strictEqual(s.cells.length <= MAX_CELLS, true);
});

test('storm cells are static on the surface (dir never changes)', () => {
  const s = createState();
  const rng = rngFactory([0.2, 0.5, 0.5, 0.5, 0.9]);
  s.nextSpawnIn = 0.1;
  update(s, 0.2, rng, planeDir);
  const dir0 = { x: s.cells[0].dir.x, y: s.cells[0].dir.y, z: s.cells[0].dir.z };
  // move the "plane" somewhere else entirely; the cell must not follow
  const newPlaneDir = S.normalize({ x: -0.7, y: 0.1, z: 0.7 });
  for (let i = 0; i < 5; i++) update(s, 1, rng, newPlaneDir);
  assert.deepStrictEqual(s.cells[0].dir, dir0);
});

test('cells younger than life are kept (no premature removal)', () => {
  let s = createState();
  const rng = rngFactory([0.1, 0.5, 0.5, 0.5, 0.5]);
  s.nextSpawnIn = 0.5;
  update(s, 0.6, rng, planeDir);
  assert.strictEqual(s.cells.length, 1);
  s = update(s, 0.4 * MIN_LIFE, rng, planeDir); // age 0.6 + 12 = 12.6 < min life 30
  assert.strictEqual(s.cells.length, 1);
  assert.ok(s.cells[0].age >= 12);
});

test('spawn gap is regenerated even when a cell spawn is blocked by the cap', () => {
  const rng = rngFactory([0.2, 0.3, 0.4, 0.5, 0.9]);
  let s = createState();
  s.nextSpawnIn = 0.1;
  s = update(s, 0.2, rng, planeDir);
  s.nextSpawnIn = 0.1;
  s = update(s, 0.2, rng, planeDir);
  assert.strictEqual(s.cells.length, MAX_CELLS);
  // cap blocks the next spawn but must still regenerate the gap timer
  s.nextSpawnIn = 0.1;
  s = update(s, 0.2, rng, planeDir);
  assert.strictEqual(s.cells.length, MAX_CELLS);
  assert.ok(s.nextSpawnIn >= MIN_SPAWN_GAP && s.nextSpawnIn <= MAX_SPAWN_GAP,
    `nextSpawnIn ${s.nextSpawnIn} should be regenerated in [${MIN_SPAWN_GAP}, ${MAX_SPAWN_GAP}]`);
});

test('cells past maxLife are pruned', () => {
  let s = createState();
  const rng = rngFactory([0.1, 0.5, 0.5, 0.5, 0.9]); // high life -> 39s
  s.nextSpawnIn = 0.1;
  update(s, 0.2, rng, planeDir);
  assert.strictEqual(s.cells.length, 1);
  s.nextSpawnIn = 1000; // prevent new spawns during pruning
  for (let i = 0; i < 5; i++) s = update(s, 10, rng, planeDir); // age > MAX_LIFE
  assert.strictEqual(s.cells.length, 0);
});

test('maxCells cap is respected', () => {
  let s = createState();
  const rng = rngFactory([0.2, 0.4, 0.3, 0.3, 0.3]);
  for (let i = 0; i < 10; i++) {
    s.nextSpawnIn = 0.1;
    s = update(s, 0.2, rng, planeDir);
  }
  assert.ok(s.cells.length <= MAX_CELLS, `expected <= ${MAX_CELLS}, got ${s.cells.length}`);
});