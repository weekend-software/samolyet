// Pure traffic-horn logic — no Three.js dependency.
// Computes the great-circle distance to the nearest visible city tile and
// converts it to a horn volume / cadence so horn signals feel like coming
// from a city block.
(function () {
  const S = globalThis.Sphere;
  const AUDIBLE = 800;
  const MIN_INTERVAL = 5;
  const MAX_INTERVAL = 14;
  const SCAN_RADIUS = 1200; // metres of surface scanned for city tiles

  function nearestCityDistance(dir) {
    const tiles = Terrain.visibleTiles(dir, SCAN_RADIUS);
    let minDist = Infinity;
    for (let i = 0; i < tiles.length; i++) {
      const t = Terrain.tiles[tiles[i]];
      if (t.region !== 'city') continue;
      const d = S.angleBetween(t.dir, dir) * S.RADIUS;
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