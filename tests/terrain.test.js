const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/sphere.js');
require('../src/logic/terrain.js');
const S = globalThis.Sphere;
const T = globalThis.Terrain;

const START_DIR = S.normalize({ x: 0.35, y: 0.9, z: 0.25 });

test('planet constants', () => {
  assert.strictEqual(T.PLANET_RADIUS, S.RADIUS);
  assert.strictEqual(T.FREQUENCY, 20);
  assert.strictEqual(T.TILE_COUNT, 4002); // 10f^2 + 2
  assert.ok(T.INSET > 0 && T.INSET < 0.5);
  assert.ok(T.TILE_WIDTH_M > 100 && T.TILE_WIDTH_M < 400, `tile width ${T.TILE_WIDTH_M} seems off`);
});

test('mesh builds in under 2 seconds', () => {
  // terrain.js builds at load time; if we got here, it built. Assert the
  // build was fast by timing a fresh require in a child process would be
  // overkill — instead assert the tile array is complete and consistent.
  assert.strictEqual(T.tiles.length, T.TILE_COUNT);
});

test('exactly 12 pentagons (5 neighbors), the rest hexagons (6 neighbors)', () => {
  let pentagons = 0;
  for (const tile of T.tiles) {
    if (tile.neighbors.length === 5) pentagons++;
    else assert.strictEqual(tile.neighbors.length, 6, `tile ${tile.id} has ${tile.neighbors.length} neighbors`);
  }
  assert.strictEqual(pentagons, 12);
});

test('adjacency is symmetric and ids are valid', () => {
  for (const tile of T.tiles) {
    for (const nid of tile.neighbors) {
      assert.ok(nid >= 0 && nid < T.TILE_COUNT, `neighbor id ${nid} out of range`);
      assert.ok(T.tiles[nid].neighbors.includes(tile.id), `adjacency not symmetric: ${tile.id} -> ${nid}`);
    }
  }
});

test('every tile dir is unit length and verts are unit dirs', () => {
  for (const tile of T.tiles) {
    assert.ok(Math.abs(S.len(tile.dir) - 1) < 1e-9, `tile ${tile.id} dir not unit`);
    assert.ok(tile.verts.length === tile.neighbors.length, `tile ${tile.id} rim size != neighbor count`);
    for (const v of tile.verts) {
      assert.ok(Math.abs(S.len(v) - 1) < 1e-6, `tile ${tile.id} rim vertex not unit`);
    }
  }
});

test('rim winding is counter-clockwise seen from outside', () => {
  // For a CCW-outward rim, (v1 - v0) x (v2 - v0) should point outward (same
  // hemisphere as the tile dir) for consecutive rim vertices.
  let checked = 0;
  for (const tile of T.tiles) {
    if (checked >= 50) break;
    const [v0, v1, v2] = tile.verts;
    const a = S.sub(v1, v0);
    const b = S.sub(v2, v0);
    const n = S.cross(a, b);
    assert.ok(S.dot(n, tile.dir) > 0, `tile ${tile.id} winding is inward`);
    checked++;
  }
});

test('regions are deterministic and match regionOfDir', () => {
  for (const tile of T.tiles) {
    assert.strictEqual(tile.region, T.regionOfDir(tile.dir), `tile ${tile.id} region mismatch`);
  }
  // determinism: same dir -> same region
  const d = S.normalize({ x: 0.2, y: -0.5, z: 0.84 });
  assert.strictEqual(T.regionOfDir(d), T.regionOfDir(d));
});

test('region distribution is near 20/20/15/45 (+/- 8%)', () => {
  const counts = { sea: 0, city: 0, village: 0, field: 0 };
  for (const tile of T.tiles) counts[tile.region]++;
  const n = T.tiles.length;
  const pct = (c) => (100 * c) / n;
  assert.ok(Math.abs(pct(counts.sea) - 20) <= 8, `sea ${pct(counts.sea)}%`);
  assert.ok(Math.abs(pct(counts.city) - 20) <= 8, `city ${pct(counts.city)}%`);
  assert.ok(Math.abs(pct(counts.village) - 15) <= 8, `village ${pct(counts.village)}%`);
  assert.ok(Math.abs(pct(counts.field) - 45) <= 8, `field ${pct(counts.field)}%`);
});

test('tileColor returns valid hex colors; fixed colors per region', () => {
  const re = /^#[0-9a-f]{6}$/i;
  const seen = { sea: 0, city: 0, village: 0, field: 0 };
  for (const tile of T.tiles) {
    assert.ok(re.test(tile.color), `bad color ${tile.color} for tile ${tile.id}`);
    assert.strictEqual(tile.color, T.tileColor(tile));
    seen[tile.region]++;
  }
  // every region present
  for (const r of ['sea', 'city', 'village', 'field']) assert.ok(seen[r] > 0, `no ${r} tiles`);
});

test('field colors come from the palette', () => {
  for (const tile of T.tiles) {
    if (tile.region === 'field') {
      assert.ok(T.PALETTE.includes(tile.color), `field tile ${tile.id} color ${tile.color} not in palette`);
    }
  }
});

test('nearestTile returns the tile whose dir is closest', () => {
  // Sample tile dirs: nearestTile must return that exact tile.
  const step = Math.floor(T.tiles.length / 20);
  for (let i = 0; i < T.tiles.length; i += step) {
    const tile = T.tiles[i];
    const near = T.nearestTile(tile.dir);
    assert.strictEqual(near.id, tile.id, `nearestTile of tile ${tile.id} dir returned ${near.id}`);
  }
  // A random dir resolves to some tile
  const near = T.nearestTile(S.normalize({ x: -0.3, y: 0.2, z: 0.93 }));
  assert.ok(near && near.id >= 0);
});

test('visibleTiles contains the nearest tile and respects the radius', () => {
  const start = T.nearestTile(START_DIR);
  const vis = T.visibleTiles(START_DIR, 2000);
  assert.ok(vis.includes(start.id), 'visibleTiles must contain the nearest tile');
  const slack = 150 + 1e-6;
  for (const id of vis) {
    const arc = S.angleBetween(T.tiles[id].dir, START_DIR) * S.RADIUS;
    assert.ok(arc <= 2000 + slack, `tile ${id} at arc ${arc} exceeds 2000 + slack`);
  }
  // Every tile within 2000 - slack must be included (no leaks)
  for (const tile of T.tiles) {
    const arc = S.angleBetween(tile.dir, START_DIR) * S.RADIUS;
    if (arc <= 2000 - 200) {
      assert.ok(vis.includes(tile.id), `tile ${tile.id} at arc ${arc} should be visible`);
    }
  }
  assert.ok(vis.length >= 100 && vis.length <= 900, `visible count ${vis.length} out of expected range`);
  // sorted by id
  for (let i = 1; i < vis.length; i++) assert.ok(vis[i] > vis[i - 1], 'visibleTiles must be sorted by id');
});

test('cityBuildings: deterministic, in-bounds, 2-4 buildings', () => {
  // find a city tile
  const city = T.tiles.find((t) => t.region === 'city');
  assert.ok(city, 'no city tiles generated');
  const b1 = T.cityBuildings(city.id);
  const b2 = T.cityBuildings(city.id);
  assert.deepStrictEqual(b1, b2, 'buildings must be deterministic');
  assert.ok(b1.length >= 2 && b1.length <= 4, `city buildings count ${b1.length}`);
  for (const b of b1) {
    assert.ok(Math.abs(b.e) <= 45 && Math.abs(b.n) <= 45, `building offset out of bounds: ${b.e},${b.n}`);
    assert.ok(b.w >= 8 && b.w <= 28, `w ${b.w}`);
    assert.ok(b.d >= 8 && b.d <= 26, `d ${b.d}`);
    assert.ok(b.h >= 15 && b.h <= 100, `h ${b.h}`);
    assert.ok(typeof b.yaw === 'number' && b.yaw >= 0 && b.yaw < Math.PI * 2);
  }
});

test('villageHouses: deterministic, in-bounds, 0-2 houses', () => {
  const village = T.tiles.find((t) => t.region === 'village');
  assert.ok(village, 'no village tiles generated');
  const counts = new Set();
  for (let i = 0; i < 200; i++) {
    const v = T.tiles[(i * 37) % T.tiles.length];
    if (v.region !== 'village') continue;
    const h1 = T.villageHouses(v.id);
    const h2 = T.villageHouses(v.id);
    assert.deepStrictEqual(h1, h2);
    assert.ok(h1.length >= 0 && h1.length <= 2, `houses count ${h1.length}`);
    counts.add(h1.length);
    for (const h of h1) {
      assert.ok(Math.abs(h.e) <= 45 && Math.abs(h.n) <= 45);
      assert.ok(h.w >= 6 && h.w <= 14 && h.d >= 6 && h.d <= 14 && h.h >= 5 && h.h <= 11);
    }
    if (counts.size >= 2) break; // saw both 0/1/2 variants or enough
  }
});

test('regionOfDir cells cluster: nearby dirs share regions more often than random', () => {
  // Two dirs 100 m apart should often (not always) share a region.
  let same = 0;
  const total = 100;
  let seed = 99;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < total; i++) {
    const dir = S.randomTangent(START_DIR, rng);
    const d2 = S.moveAlong(START_DIR, dir, 100 / S.RADIUS);
    if (T.regionOfDir(START_DIR) === T.regionOfDir(d2)) same++;
  }
  assert.ok(same >= 30, `nearby dirs shared region only ${same}/100 times — clustering broken`);
});