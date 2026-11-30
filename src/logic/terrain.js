// Pure terrain logic — no Three.js dependency.
(function () {
  const FIELD_SIZE = 120;
  const CHUNK_FIELDS = 8;
  const CHUNK_COUNT = 5;

  const PALETTE = [
    '#4a8c3f', '#5aa049', '#6cb35a', // greens
    '#d9c24a', '#e0b84a', '#e8a94a', // yellows/oranges
    '#8a5a3b', '#a06a45', '#c99a5a', // browns/tans
    '#3f7a5a', '#2f5a4a', '#7aa04a'  // deeper greens/teals
  ];

  function hash2(ix, iz) {
    let h = (ix * 73856093) ^ (iz * 19349663);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    h = h ^ (h >>> 15);
    return Math.abs(h);
  }

  function fieldColor(ix, iz) {
    const idx = hash2(ix, iz) % PALETTE.length;
    return PALETTE[idx];
  }

  function chunkOrigin(pos) {
    const size = CHUNK_FIELDS * FIELD_SIZE;
    return {
      ix: Math.floor(pos.x / size),
      iz: Math.floor(pos.z / size)
    };
  }

  function visibleChunks(pos) {
    const origin = chunkOrigin(pos);
    const out = [];
    const half = Math.floor(CHUNK_COUNT / 2);
    for (let dx = -half; dx <= half; dx++) {
      for (let dz = -half; dz <= half; dz++) {
        out.push({ ix: origin.ix + dx, iz: origin.iz + dz });
      }
    }
    return out;
  }

  function chunkFieldCount() {
    return CHUNK_FIELDS * CHUNK_FIELDS;
  }

  // Region type for a chunk — deterministic, clustered into areas of
  // same-type chunks via a coarse grid (3x3 chunks per area).
  // ~20% sea, ~20% city, ~15% village, rest fields.
  function chunkRegion(ix, iz) {
    const cx = Math.floor(ix / 3);
    const cz = Math.floor(iz / 3);
    const h = hash2(cx, cz) % 100;
    if (h < 20) return 'sea';
    if (h < 40) return 'city';
    if (h < 55) return 'village';
    return 'field';
  }

  // Deterministic house layout for a village chunk (chunk-local meters).
  function villageHouses(ix, iz, count) {
    const size = CHUNK_FIELDS * FIELD_SIZE;
    const out = [];
    for (let i = 0; i < count; i++) {
      const h = hash2(ix * 1000 + i + 5000, iz * 1000 + i * 7 + 5000);
      const fx = (h % 1000) / 1000;
      const fz = (h % 997) / 997;
      const w = 6 + (h % 8);
      const d = 6 + (h % 8);
      const bh = 5 + (h % 6);
      out.push({ x: fx * size, z: fz * size, w: w, d: d, h: bh });
    }
    return out;
  }

  // Deterministic building layout for a city chunk (chunk-local meters).
  function cityBuildings(ix, iz, count) {
    const size = CHUNK_FIELDS * FIELD_SIZE;
    const out = [];
    for (let i = 0; i < count; i++) {
      const h = hash2(ix * 1000 + i, iz * 1000 + i * 7);
      const fx = (h % 1000) / 1000;
      const fz = (h % 997) / 997;
      const w = 8 + (h % 20);
      const d = 8 + (h % 18);
      const bh = 15 + (h % 85);
      out.push({ x: fx * size, z: fz * size, w: w, d: d, h: bh });
    }
    return out;
  }

  globalThis.Terrain = {
    FIELD_SIZE: FIELD_SIZE,
    CHUNK_FIELDS: CHUNK_FIELDS,
    CHUNK_COUNT: CHUNK_COUNT,
    fieldColor: fieldColor,
    chunkOrigin: chunkOrigin,
    visibleChunks: visibleChunks,
    chunkFieldCount: chunkFieldCount,
    chunkRegion: chunkRegion,
    cityBuildings: cityBuildings,
    villageHouses: villageHouses
  };
})();
