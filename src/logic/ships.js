// Pure ship logic — no Three.js dependency.
// Ships live in deterministic flocks of one sea chunk, parked in place with a
// gentle rocking animation. The renderer asks for each ship's placement at
// build time; the sky/audio layers use it to schedule rare whistles.
(function () {
  const DEFAULT_CHUNK_SIZE = 960; // matches CHUNK_FIELDS * FIELD_SIZE
  const SHIPS_MIN = 0;
  const SHIPS_MAX = 4;
  const MIN_SEPARATION = 60;       // meters between any two ships in a chunk
  const MARGIN_PCT = 0.10;         // keep ships inside [10%, 90%] of the chunk
  const VALID_TYPES = ['bulk', 'passenger', 'pleasure'];
  const MAX_COLOR_INDEX = 6;       // 7 plane colors (0x7dd3fc .. 0xfacc15)
  const TYPE_WEIGHTS = { bulk: 3, passenger: 2, pleasure: 2 };
  const TYPE_TOTAL = TYPE_WEIGHTS.bulk + TYPE_WEIGHTS.passenger + TYPE_WEIGHTS.pleasure;
  const MAX_ATTEMPTS = 16;

  function hash2(ix, iz, salt) {
    let h = (ix * 73856093) ^ (iz * 19349663) ^ ((salt | 0) * 83492791);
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

  function shipsForChunk(ix, iz, chunkSize) {
    chunkSize = chunkSize || DEFAULT_CHUNK_SIZE;
    const originX = ix * chunkSize;
    const originZ = iz * chunkSize;
    const h0 = hash2(ix, iz, 0);
    const count = h0 % (SHIPS_MAX + 1); // 0..4

    const min = MARGIN_PCT * chunkSize;
    const max = chunkSize - min;
    const span = max - min;

    const ships = [];
    const placed = [];
    for (let i = 0; i < count; i++) {
      var found = null;
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const hi = hash2(ix * 131 + i * 17 + attempt * 1013, iz * 197 + i * 31 + attempt * 7, i + attempt);
        const fx = min + fraction(hi, 3) * span;
        const fz = min + fraction(hi, 11) * span;
        let ok = true;
        for (let j = 0; j < placed.length; j++) {
          const dx = placed[j].fx - fx;
          const dz = placed[j].fz - fz;
          if (Math.hypot(dx, dz) < MIN_SEPARATION) { ok = false; break; }
        }
        if (ok) { found = { fx: fx, fz: fz, h: hi, attempt: attempt }; break; }
      }
      if (!found) {
        // Fallback: accept a closer spot rather than drop the ship.
        const hi = hash2(ix * 131 + i * 41, iz * 197 + i * 7, i + 999);
        const fx = min + fraction(hi, 3) * span;
        const fz = min + fraction(hi, 11) * span;
        found = { fx: fx, fz: fz, h: hi, attempt: -1 };
      }
      placed.push({ fx: found.fx, fz: found.fz });

      const h = found.h;
      ships.push({
        x: originX + found.fx,
        z: originZ + found.fz,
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
    DEFAULT_CHUNK_SIZE: DEFAULT_CHUNK_SIZE,
    SHIPS_MIN: SHIPS_MIN,
    SHIPS_MAX: SHIPS_MAX,
    MIN_SEPARATION: MIN_SEPARATION,
    MARGIN_PCT: MARGIN_PCT,
    VALID_TYPES: VALID_TYPES,
    MAX_COLOR_INDEX: MAX_COLOR_INDEX,
    TYPE_WEIGHTS: TYPE_WEIGHTS,
    shipsForChunk: shipsForChunk
  };
})();
