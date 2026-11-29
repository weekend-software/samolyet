const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/terrain.js');
const { fieldColor, chunkOrigin, visibleChunks, chunkFieldCount, FIELD_SIZE, CHUNK_FIELDS, CHUNK_COUNT } = globalThis.Terrain;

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

test('visibleChunks returns 9 entries centered on the containing chunk', () => {
  const pos = { x: 0, z: 0 };
  const chunks = visibleChunks(pos);
  assert.strictEqual(chunks.length, CHUNK_COUNT * CHUNK_COUNT);
  const origin = chunkOrigin(pos);
  const set = new Set(chunks.map(c => `${c.ix},${c.iz}`));
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      assert.ok(set.has(`${origin.ix + dx},${origin.iz + dz}`), `missing chunk ${origin.ix + dx},${origin.iz + dz}`);
    }
  }
});

test('chunkFieldCount returns CHUNK_FIELDS * CHUNK_FIELDS', () => {
  assert.strictEqual(chunkFieldCount(), CHUNK_FIELDS * CHUNK_FIELDS);
});
