// Pure seagull logic — no Three.js dependency.
// Gulls live in deterministic flocks, one per sea tile, and circle lazily
// above the water in tile-local tangent coordinates (e = east-ish metres,
// n = north-ish metres from the tile centre). The renderer converts those
// offsets onto the sphere; the audio layer uses the flock centre to decide
// whether a cry is audible.
(function () {
  const GULLS_PER_FLOCK_MIN = 3;
  const GULLS_PER_FLOCK_MAX = 6;
  const ALTITUDE_MIN = 45;
  const ALTITUDE_MAX = 130;
  const ORBIT_RADIUS_MIN = 22;
  const ORBIT_RADIUS_MAX = 70;
  const ORBIT_SPEED_MIN = 0.12; // rad/s
  const ORBIT_SPEED_MAX = 0.35;
  // Horizontal squash of the orbit so it reads as an ellipse, not a circle.
  const ORBIT_Z_SQUASH = 0.72;
  // Safe reach inside ANY tile (smallest pentagon inradius ~80 m after the
  // rim inset), so flocks never hover over neighbouring land.
  const TILE_REACH = 80;

  function hash2(a, b, salt) {
    let h = (a * 73856093) ^ (b * 19349663) ^ ((salt | 0) * 83492791);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    h = h ^ (h >>> 15);
    return h >>> 0;
  }

  function fraction(h, shift) {
    return ((h >>> shift) % 1000) / 1000;
  }

  // Build the deterministic flock that belongs to one tile id.
  function flockForTile(tileId) {
    const h = hash2(tileId, tileId * 7 + 3, 0);
    const count = GULLS_PER_FLOCK_MIN + (h % (GULLS_PER_FLOCK_MAX - GULLS_PER_FLOCK_MIN + 1));

    const birds = [];
    let sumE = 0;
    let sumN = 0;
    let sumAlt = 0;
    for (let i = 0; i < count; i++) {
      const hi = hash2(tileId * 131 + i, tileId * 197 + i * 17, i + 1);
      const radius = ORBIT_RADIUS_MIN + fraction(hi, 21) * (ORBIT_RADIUS_MAX - ORBIT_RADIUS_MIN);
      // Keep the whole orbit inside the tile so gulls never hover over land.
      const span = Math.max(0, TILE_REACH - radius);
      const ca = fraction(hi, 11) * Math.PI * 2;
      const cr = span * fraction(hi, 3);
      const e = Math.cos(ca) * cr;
      const n = Math.sin(ca) * cr;
      const alt = ALTITUDE_MIN + fraction(hi, 19) * (ALTITUDE_MAX - ALTITUDE_MIN);
      const speed = ORBIT_SPEED_MIN + fraction(hi, 5) * (ORBIT_SPEED_MAX - ORBIT_SPEED_MIN);
      birds.push({
        e: e,
        n: n,
        alt: alt,
        radius: radius,
        speed: speed,
        dir: (hi & 1) ? 1 : -1,
        phase: fraction(hi, 7) * Math.PI * 2,
        flapSpeed: 7 + fraction(hi, 2) * 6,
        bobSpeed: 0.8 + fraction(hi, 9) * 1.2,
        bobAmp: 0.6 + fraction(hi, 13) * 1.5
      });
      sumE += e;
      sumN += n;
      sumAlt += alt;
    }

    return {
      tileId: tileId,
      center: { e: sumE / count, n: sumN / count, alt: sumAlt / count },
      birds: birds
    };
  }

  // Position of one gull at time t (seconds) along its orbit, in tile-local
  // metres plus a facing heading (radians) and wing-flap phase.
  function birdPosition(bird, t) {
    const angle = bird.phase + t * bird.speed * bird.dir;
    const e = bird.e + Math.cos(angle) * bird.radius;
    const n = bird.n + Math.sin(angle) * bird.radius * ORBIT_Z_SQUASH;
    const ve = -Math.sin(angle) * bird.radius * bird.speed * bird.dir;
    const vn = Math.cos(angle) * bird.radius * ORBIT_Z_SQUASH * bird.speed * bird.dir;
    const alt = bird.alt + Math.sin(t * bird.bobSpeed + bird.phase) * bird.bobAmp;
    return {
      e: e,
      n: n,
      alt: alt,
      heading: Math.atan2(ve, vn),
      flap: Math.sin(t * bird.flapSpeed + bird.phase * 1.7)
    };
  }

  globalThis.Birds = {
    GULLS_PER_FLOCK_MIN: GULLS_PER_FLOCK_MIN,
    GULLS_PER_FLOCK_MAX: GULLS_PER_FLOCK_MAX,
    ALTITUDE_MIN: ALTITUDE_MIN,
    ALTITUDE_MAX: ALTITUDE_MAX,
    ORBIT_RADIUS_MIN: ORBIT_RADIUS_MIN,
    ORBIT_RADIUS_MAX: ORBIT_RADIUS_MAX,
    TILE_REACH: TILE_REACH,
    flockForTile: flockForTile,
    birdPosition: birdPosition
  };
})();