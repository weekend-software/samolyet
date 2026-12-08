const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/ships.js');
const {
  shipsForTile,
  SHIPS_MIN,
  SHIPS_MAX,
  MIN_SEPARATION,
  VALID_TYPES,
  MAX_COLOR_INDEX,
  TILE_EXTENT
} = globalThis.Ships;

test('shipsForTile is deterministic for the same tile', () => {
  assert.deepStrictEqual(shipsForTile(3), shipsForTile(3));
  assert.deepStrictEqual(shipsForTile(4001), shipsForTile(4001));
});

test('ship count stays within 0..2', () => {
  for (let i = 0; i < 40; i++) {
    const ships = shipsForTile(i * 89);
    assert.ok(
      ships.length >= SHIPS_MIN && ships.length <= SHIPS_MAX,
      `tile ${i * 89} has ${ships.length} ships`
    );
  }
});

test('ships have valid types, colorIndex and finite fields', () => {
  for (let i = 0; i < 40; i++) {
    for (const ship of shipsForTile(i * 53 + 1)) {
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

test('ship positions stay within the tile extent', () => {
  for (let i = 0; i < 40; i++) {
    for (const ship of shipsForTile(i * 71 + 3)) {
      assert.ok(Math.abs(ship.e) <= TILE_EXTENT, `e out of band: ${ship.e}`);
      assert.ok(Math.abs(ship.n) <= TILE_EXTENT, `n out of band: ${ship.n}`);
    }
  }
});

test('ships are separated by at least MIN_SEPARATION', () => {
  for (let i = 0; i < 60; i++) {
    const ships = shipsForTile(i * 37 + 11);
    for (let a = 0; a < ships.length; a++) {
      for (let b = a + 1; b < ships.length; b++) {
        const d = Math.hypot(ships[a].e - ships[b].e, ships[a].n - ships[b].n);
        assert.ok(d >= MIN_SEPARATION - 1e-6, `ships ${a},${b} too close: ${d}`);
      }
    }
  }
});

test('different tiles produce different ship sets', () => {
  // find two tiles with ships and compare
  let a = null, b = null;
  for (let i = 1; i < 500 && (!a || !b); i++) {
    const ships = shipsForTile(i);
    if (ships.length > 0) {
      if (!a) a = ships;
      else if (i > 100) b = ships;
    }
  }
  assert.ok(a && b, 'need two tiles with ships');
  assert.notDeepStrictEqual(a, b);
});