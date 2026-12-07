// Pure traffic-horn logic — no Three.js dependency.
// Computes distance to the nearest visible city chunk and converts it to a
// horn volume / cadence so horn signals feel like coming from a city block.
(function () {
  const AUDIBLE = 800;
  const MIN_INTERVAL = 5;
  const MAX_INTERVAL = 14;

  function nearestCityDistance(pos) {
    const size = Terrain.CHUNK_FIELDS * Terrain.FIELD_SIZE;
    const chunks = Terrain.visibleChunks(pos);
    let minDist = Infinity;
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      if (Terrain.chunkRegion(c.ix, c.iz) !== 'city') continue;
      const cx = c.ix * size + size / 2;
      const cz = c.iz * size + size / 2;
      const d = Math.hypot(pos.x - cx, pos.z - cz);
      if (d < minDist) minDist = d;
    }
    return minDist;
  }

  function hornVolume(distance) {
    if (!isFinite(distance) || distance > AUDIBLE) return 0;
    const scaled = 1 - distance / AUDIBLE;
    return Math.max(0, Math.min(1, scaled));
  }

  function getHornInterval(rng) {
    return MIN_INTERVAL + rng() * (MAX_INTERVAL - MIN_INTERVAL);
  }

  globalThis.Traffic = {
    AUDIBLE,
    MIN_INTERVAL,
    MAX_INTERVAL,
    nearestCityDistance,
    hornVolume,
    getHornInterval
  };
})();
