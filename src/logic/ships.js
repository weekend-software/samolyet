// Pure ship logic — no Three.js dependency.
// Ships live in deterministic groups of one sea tile, parked in place with a
// gentle rocking animation, in tile-local tangent coordinates (e = east-ish
// metres, n = north-ish metres from the tile centre). The renderer converts
// those offsets onto the sphere; the sky/audio layers use them to schedule
// rare whistles.
(function () {
  const SHIPS_MIN = 0;
  const SHIPS_MAX = 2;
  const MIN_SEPARATION = 60;       // meters between any two ships in a tile
  const TILE_EXTENT = 80;          // safe radius inside any tile (pentagon inradius)
  const VALID_TYPES = ['bulk', 'passenger', 'pleasure'];
  const MAX_COLOR_INDEX = 6;       // 7 plane colors (0x7dd3fc .. 0xfacc15)
  const TYPE_WEIGHTS = { bulk: 3, passenger: 2, pleasure: 2 };
  const TYPE_TOTAL = TYPE_WEIGHTS.bulk + TYPE_WEIGHTS.passenger + TYPE_WEIGHTS.pleasure;
  const MAX_ATTEMPTS = 24;

  function hash2(a, b, salt) {
    let h = (a * 73856093) ^ (b * 19349663) ^ ((salt | 0) * 83492791);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    h = h ^ (h >>> 15);
    return h >>> 0;
  }

  function fraction(h, shift) {
    return ((h >>> shift) % 1000) / 1000;
  }

  function pickType(h) {
    const pick = h % TYPE_TOTAL;
    if (pick < TYPE_WEIGHTS.bulk) return 'bulk';
    if (pick < TYPE_WEIGHTS.bulk + TYPE_WEIGHTS.passenger) return 'passenger';
    return 'pleasure';
  }

  function shipsForTile(tileId) {
    const h0 = hash2(tileId, tileId * 7 + 3, 0);
    const count = SHIPS_MIN + (h0 % (SHIPS_MAX - SHIPS_MIN + 1)); // 0..2

    const ships = [];
    const placed = [];
    for (let i = 0; i < count; i++) {
      let found = null;
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const hi = hash2(tileId * 131 + i * 17 + attempt * 1013, tileId * 197 + i * 31 + attempt * 7, i + attempt);
        // uniform-ish point in a disk of radius TILE_EXTENT
        const ca = fraction(hi, 11) * Math.PI * 2;
        const cr = TILE_EXTENT * Math.sqrt(fraction(hi, 3));
        const e = Math.cos(ca) * cr;
        const n = Math.sin(ca) * cr;
        let ok = true;
        for (let j = 0; j < placed.length; j++) {
          const dx = placed[j].e - e;
          const dn = placed[j].n - n;
          if (Math.hypot(dx, dn) < MIN_SEPARATION) { ok = false; break; }
        }
        if (ok) { found = { e: e, n: n, h: hi }; break; }
      }
      if (!found) {
        // Deterministic fallback: opposite side of the tile centre at 60 m,
        // which is always >= MIN_SEPARATION from any earlier ship.
        const prev = placed.length ? placed[placed.length - 1] : { e: 0, n: 0 };
        const l = Math.hypot(prev.e, prev.n);
        const ux = l > 1e-6 ? -prev.e / l : 1;
        const un = l > 1e-6 ? -prev.n / l : 0;
        const hi = hash2(tileId * 131 + i * 41, tileId * 197 + i * 7, i + 999);
        found = { e: ux * MIN_SEPARATION, n: un * MIN_SEPARATION, h: hi };
      }
      placed.push({ e: found.e, n: found.n });

      const h = found.h;
      ships.push({
        e: found.e,
        n: found.n,
        heading: fraction(h, 7) * Math.PI * 2,
        type: pickType(h),
        colorIndex: h % (MAX_COLOR_INDEX + 1),
        bobSpeed: 0.5 + fraction(h, 9) * 0.8,
        bobAmp: 0.4 + fraction(h, 13) * 0.8,
        rollAmp: 0.02 + fraction(h, 15) * 0.04,
        rollSpeed: 0.4 + fraction(h, 21) * 0.5,
        pitchAmp: 0.02 + fraction(h, 23) * 0.03,
        pitchSpeed: 0.3 + fraction(h, 25) * 0.4,
        phase: fraction(h, 27) * Math.PI * 2
      });
    }

    return ships;
  }

  globalThis.Ships = {
    SHIPS_MIN: SHIPS_MIN,
    SHIPS_MAX: SHIPS_MAX,
    MIN_SEPARATION: MIN_SEPARATION,
    TILE_EXTENT: TILE_EXTENT,
    VALID_TYPES: VALID_TYPES,
    MAX_COLOR_INDEX: MAX_COLOR_INDEX,
    TYPE_WEIGHTS: TYPE_WEIGHTS,
    shipsForTile: shipsForTile
  };
})();