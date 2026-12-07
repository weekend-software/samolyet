const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/ships.js');
const {
  shipsForChunk,
  DEFAULT_CHUNK_SIZE,
  SHIPS_MIN,
  SHIPS_MAX,
  MIN_SEPARATION,
  VALID_TYPES,
  MAX_COLOR_INDEX
} = globalThis.Ships;

test('shipsForChunk is deterministic for the same chunk', () => {
  assert.deepStrictEqual(shipsForChunk(3, 5), shipsForChunk(3, 5));
  assert.deepStrictEqual(shipsForChunk(-4, 2), shipsForChunk(-4, 2));
});

test('ship count stays within 0..4', () => {
  for (let i = -6; i <= 6; i++) {
    const ships = shipsForChunk(i, i * 3);
    assert.ok(
      ships.length >= SHIPS_MIN && ships.length <= SHIPS_MAX,
      `chunk (${i},${i * 3}) has ${ships.length} ships`
    );
  }
});

test('ships have valid types, colorIndex and finite fields', () => {
  for (let i = -4; i <= 4; i++) {
    for (const ship of shipsForChunk(i, i + 1)) {
      assert.ok(VALID_TYPES.includes(ship.type), `bad type ${ship.type}`);
      assert.ok(ship.colorIndex >= 0 && ship.colorIndex <= MAX_COLOR_INDEX, `bad colorIndex ${ship.colorIndex}`);
      assert.ok(Number.isFinite(ship.heading), 'heading must be finite');
      assert.ok(Number.isFinite(ship.bobAmp) && ship.bobAmp > 0, 'bobAmp must be positive');
      assert.ok(Number.isFinite(ship.rollAmp) && ship.rollAmp > 0, 'rollAmp must be positive');
      assert.ok(Number.isFinite(ship.pitchAmp) && ship.pitchAmp > 0, 'pitchAmp must be positive');
      assert.ok(Number.isFinite(ship.phase), 'phase must be finite');
    }
  }
});

test('ship positions stay within 10%..90% of the chunk', () => {
  const size = DEFAULT_CHUNK_SIZE;
  for (let i = -4; i <= 4; i++) {
    const cx = 2, cz = -1;
    const ships = shipsForChunk(cx, cz, size);
    const originX = cx * size, originZ = cz * size;
    for (const ship of ships) {
      const fx = ship.x - originX, fz = ship.z - originZ;
      assert.ok(fx >= size * 0.10 - 1e-6 && fx <= size * 0.90 + 1e-6, `x out of band: ${fx}`);
      assert.ok(fz >= size * 0.10 - 1e-6 && fz <= size * 0.90 + 1e-6, `z out of band: ${fz}`);
    }
  }
});

test('ships are separated by at least MIN_SEPARATION', () => {
  for (let i = -4; i <= 4; i++) {
    for (let j = -4; j <= 4; j++) {
      const ships = shipsForChunk(i, j);
      for (let a = 0; a < ships.length; a++) {
        for (let b = a + 1; b < ships.length; b++) {
          const d = Math.hypot(ships[a].x - ships[b].x, ships[a].z - ships[b].z);
          assert.ok(d >= MIN_SEPARATION - 1e-6, `ships ${a},${b} too close: ${d}`);
        }
      }
    }
  }
});

test('different chunks produce different ship sets', () => {
  const a = shipsForChunk(1, 2);
  const b = shipsForChunk(8, -5);
  assert.notDeepStrictEqual(a, b);
});

test('all ship positions are absolute world coordinates', () => {
  const size = DEFAULT_CHUNK_SIZE;
  const ships = shipsForChunk(2, -3, size);
  const originX = 2 * size, originZ = -3 * size;
  for (const ship of ships) {
    assert.ok(ship.x >= originX && ship.x <= originX + size, 'x outside chunk');
    assert.ok(ship.z >= originZ && ship.z <= originZ + size, 'z outside chunk');
  }
});
