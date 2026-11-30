const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/terrain.js');
const { fieldColor, chunkOrigin, visibleChunks, chunkFieldCount, chunkRegion, cityBuildings, villageHouses, FIELD_SIZE, CHUNK_FIELDS, CHUNK_COUNT } = globalThis.Terrain;

test('fieldColor is deterministic for same (ix, iz)', () => {
  assert.strictEqual(fieldColor(3, 7), fieldColor(3, 7));
  assert.strictEqual(fieldColor(-2, 5), fieldColor(-2, 5));
});

test('fieldColor returns a hex color string', () => {
  const c = fieldColor(0, 0);
  assert.match(c, /^#[0-9a-f]{6}$/i, `color should be hex, got ${c}`);
});

test('different coords give different colors (at least one of 10 sampled pairs)', () => {
  const colors = new Set();
  for (let i = 0; i < 10; i++) colors.add(fieldColor(i, i * 3));
  assert.ok(colors.size >= 2, `expected at least 2 distinct colors, got ${colors.size}`);
});

test('chunkOrigin returns the chunk index containing pos', () => {
  const size = CHUNK_FIELDS * FIELD_SIZE;
  assert.deepStrictEqual(chunkOrigin({ x: 0, z: 0 }), { ix: 0, iz: 0 });
  assert.deepStrictEqual(chunkOrigin({ x: size - 1, z: size - 1 }), { ix: 0, iz: 0 });
  assert.deepStrictEqual(chunkOrigin({ x: size, z: size }), { ix: 1, iz: 1 });
  assert.deepStrictEqual(chunkOrigin({ x: -1, z: -1 }), { ix: -1, iz: -1 });
});

test('visibleChunks returns CHUNK_COUNT^2 entries centered on the containing chunk', () => {
  const pos = { x: 0, z: 0 };
  const chunks = visibleChunks(pos);
  assert.strictEqual(chunks.length, CHUNK_COUNT * CHUNK_COUNT);
  const origin = chunkOrigin(pos);
  const set = new Set(chunks.map(c => `${c.ix},${c.iz}`));
  const half = Math.floor(CHUNK_COUNT / 2);
  for (let dx = -half; dx <= half; dx++) {
    for (let dz = -half; dz <= half; dz++) {
      assert.ok(set.has(`${origin.ix + dx},${origin.iz + dz}`), `missing chunk ${origin.ix + dx},${origin.iz + dz}`);
    }
  }
});

test('chunkFieldCount returns CHUNK_FIELDS * CHUNK_FIELDS', () => {
  assert.strictEqual(chunkFieldCount(), CHUNK_FIELDS * CHUNK_FIELDS);
});

test('chunkRegion returns a valid region type', () => {
  const valid = new Set(['field', 'sea', 'city', 'village']);
  for (let i = -10; i <= 10; i++) {
    for (let j = -10; j <= 10; j++) {
      assert.ok(valid.has(chunkRegion(i, j)), `invalid region ${chunkRegion(i, j)}`);
    }
  }
});

test('chunkRegion is deterministic', () => {
  assert.strictEqual(chunkRegion(3, 7), chunkRegion(3, 7));
  assert.strictEqual(chunkRegion(-4, 2), chunkRegion(-4, 2));
});

test('chunkRegion produces a mix of regions across samples', () => {
  const regions = new Set();
  for (let i = 0; i < 40; i++) regions.add(chunkRegion(i, i * 3));
  assert.ok(regions.size >= 2, `expected at least 2 distinct regions, got ${regions.size}`);
});

test('cityBuildings returns deterministic buildings within the chunk', () => {
  const size = CHUNK_FIELDS * FIELD_SIZE;
  const a = cityBuildings(2, 3, 10);
  const b = cityBuildings(2, 3, 10);
  assert.strictEqual(a.length, 10);
  assert.deepStrictEqual(a, b);
  for (const building of a) {
    assert.ok(building.x >= 0 && building.x < size, `x out of bounds: ${building.x}`);
    assert.ok(building.z >= 0 && building.z < size, `z out of bounds: ${building.z}`);
    assert.ok(building.w >= 8 && building.w <= 27, `width out of range: ${building.w}`);
    assert.ok(building.h >= 15 && building.h <= 99, `height out of range: ${building.h}`);
  }
});


test('villageHouses returns deterministic houses within the chunk', () => {
  const size = CHUNK_FIELDS * FIELD_SIZE;
  const a = villageHouses(2, 3, 10);
  const b = villageHouses(2, 3, 10);
  assert.strictEqual(a.length, 10);
  assert.deepStrictEqual(a, b);
  for (const house of a) {
    assert.ok(house.x >= 0 && house.x < size, `x out of bounds: ${house.x}`);
    assert.ok(house.z >= 0 && house.z < size, `z out of bounds: ${house.z}`);
    assert.ok(house.w >= 6 && house.w <= 13, `width out of range: ${house.w}`);
    assert.ok(house.h >= 5 && house.h <= 10, `height out of range: ${house.h}`);
  }
});
