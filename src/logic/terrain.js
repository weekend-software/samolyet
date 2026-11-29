// Pure terrain logic — no Three.js dependency.
(function () {
  const FIELD_SIZE = 120;
  const CHUNK_FIELDS = 16;
  const CHUNK_COUNT = 3;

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

  globalThis.Terrain = {
    FIELD_SIZE: FIELD_SIZE,
    CHUNK_FIELDS: CHUNK_FIELDS,
    CHUNK_COUNT: CHUNK_COUNT,
    fieldColor: fieldColor,
    chunkOrigin: chunkOrigin,
    visibleChunks: visibleChunks,
    chunkFieldCount: chunkFieldCount
  };
})();
