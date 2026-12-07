// Pure seagull logic — no Three.js dependency.
// Gulls live in deterministic flocks, one per sea chunk, and circle lazily
// above the water. The renderer asks for each bird's position at time t; the
// audio layer uses the flock centre to decide whether a cry is audible.
(function () {
  const DEFAULT_CHUNK_SIZE = 960; // matches CHUNK_FIELDS * FIELD_SIZE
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

  function hash2(ix, iz, salt) {
    let h = (ix * 73856093) ^ (iz * 19349663) ^ ((salt | 0) * 83492791);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    h = h ^ (h >>> 15);
    return h >>> 0;
  }

  function fraction(h, shift) {
    return ((h >>> shift) % 1000) / 1000;
  }

  // Build the deterministic flock that belongs to one chunk. `chunkSize` is in
  // metres; callers pass Terrain.CHUNK_FIELDS * Terrain.FIELD_SIZE.
  function flockForChunk(ix, iz, chunkSize) {
    chunkSize = chunkSize || DEFAULT_CHUNK_SIZE;
    const originX = ix * chunkSize;
    const originZ = iz * chunkSize;
    const h = hash2(ix, iz, 0);
    const count = GULLS_PER_FLOCK_MIN + (h % (GULLS_PER_FLOCK_MAX - GULLS_PER_FLOCK_MIN + 1));

    const birds = [];
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    for (let i = 0; i < count; i++) {
      const hi = hash2(ix * 131 + i, iz * 197 + i * 17, i + 1);
      const radius = ORBIT_RADIUS_MIN + fraction(hi, 21) * (ORBIT_RADIUS_MAX - ORBIT_RADIUS_MIN);
      // Keep the whole orbit inside the chunk so gulls never hover over land.
      const margin = radius + 8;
      const span = Math.max(1, chunkSize - margin * 2);
      const cx = originX + margin + fraction(hi, 3) * span;
      const cz = originZ + margin + fraction(hi, 11) * span;
      const y = ALTITUDE_MIN + fraction(hi, 19) * (ALTITUDE_MAX - ALTITUDE_MIN);
      const speed = ORBIT_SPEED_MIN + fraction(hi, 5) * (ORBIT_SPEED_MAX - ORBIT_SPEED_MIN);
      birds.push({
        cx: cx,
        cz: cz,
        y: y,
        radius: radius,
        speed: speed,
        dir: (hi & 1) ? 1 : -1,
        phase: fraction(hi, 7) * Math.PI * 2,
        flapSpeed: 7 + fraction(hi, 2) * 6,
        bobSpeed: 0.8 + fraction(hi, 9) * 1.2,
        bobAmp: 0.6 + fraction(hi, 13) * 1.5
      });
      sumX += cx;
      sumY += y;
      sumZ += cz;
    }

    return {
      ix: ix,
      iz: iz,
      chunkSize: chunkSize,
      center: { x: sumX / count, y: sumY / count, z: sumZ / count },
      birds: birds
    };
  }

  // Position of one gull at time t (seconds) along its orbit.
  // Returns world position, facing heading (radians) and wing-flap phase.
  function birdPosition(bird, t) {
    const angle = bird.phase + t * bird.speed * bird.dir;
    const x = bird.cx + Math.cos(angle) * bird.radius;
    const z = bird.cz + Math.sin(angle) * bird.radius * ORBIT_Z_SQUASH;
    const vx = -Math.sin(angle) * bird.radius * bird.speed * bird.dir;
    const vz = Math.cos(angle) * bird.radius * ORBIT_Z_SQUASH * bird.speed * bird.dir;
    const y = bird.y + Math.sin(t * bird.bobSpeed + bird.phase) * bird.bobAmp;
    return {
      x: x,
      y: y,
      z: z,
      heading: Math.atan2(vx, vz),
      flap: Math.sin(t * bird.flapSpeed + bird.phase * 1.7)
    };
  }

  globalThis.Birds = {
    DEFAULT_CHUNK_SIZE: DEFAULT_CHUNK_SIZE,
    GULLS_PER_FLOCK_MIN: GULLS_PER_FLOCK_MIN,
    GULLS_PER_FLOCK_MAX: GULLS_PER_FLOCK_MAX,
    ALTITUDE_MIN: ALTITUDE_MIN,
    ALTITUDE_MAX: ALTITUDE_MAX,
    flockForChunk: flockForChunk,
    birdPosition: birdPosition
  };
})();
