// Pure ring logic on the sphere — no Three.js dependency.
// A ring lives at a surface direction + altitude, with a tangent normal (the
// direction a plane should fly to enter it perpendicularly). The ring "plane"
// is the 3D plane through the ring center, perpendicular to the normal.
(function () {
  const S = globalThis.Sphere;
  const RING_RADIUS = 18;
  const RING_THICKNESS = 1.5;
  const BASE_POINTS = 100;
  const STREAK_BONUS = 25;
  // Speed multiplier anchors (m/s, factor): linear between them, clamped at the ends.
  // 60 m/s -> 100%, 300 m/s -> 500%, 330 m/s -> 1000%, 30 m/s -> 20%.
  const SPEED_FACTORS = [
    { speed: 30, factor: 0.2 },
    { speed: 60, factor: 1.0 },
    { speed: 300, factor: 5.0 },
    { speed: 330, factor: 10.0 }
  ];
  // Streak multiplier: +8% per ring in the current streak, capped at x5
  // (perfect 50-ring streak => x5). Additional to the speed multiplier.
  const STREAK_STEP = 0.08;
  const STREAK_MAX_MULT = 5.0;

  function createRing(id, dir, alt, normal) {
    const d = S.normalize(dir);
    return {
      id: id,
      dir: d,
      alt: alt,
      normal: S.normalize(S.projectTangent(d, normal)),
      center: S.posAt(d, alt),
      radius: RING_RADIUS,
      passed: false
    };
  }

  function signedDist(pos, ring) {
    return S.dot(S.sub(pos, ring.center), ring.normal);
  }

  // Bearing (degrees) to the ring from a plane at pos/dir/fwd. Positive = the
  // ring lies to the left of the plane's forward direction (up x fwd side),
  // matching the flat-game convention where +x was left of heading 0.
  function bearingTo(ring, pos, dir, fwd) {
    const toRing = S.projectTangent(dir, S.sub(ring.center, pos));
    if (S.len(toRing) < 1e-9) return 0;
    return S.signedAngleAround(dir, fwd, toRing) * 180 / Math.PI;
  }

  function generateNextRing(prev, rng) {
    rng = rng || Math.random;
    // Jitter the course around the previous ring's normal, then walk great
    // circles: forward by 400-600 m, then sideways by up to ±120 m.
    const jitter = (rng() - 0.5) * 0.6;
    let fwd = S.turnFwd(prev.dir, prev.normal, jitter);
    const distance = 400 + rng() * 200;
    const lateralOffset = (rng() - 0.5) * 240;
    const dirA = S.moveAlong(prev.dir, fwd, distance / S.RADIUS);
    const fwdA = S.parallelTransport(prev.dir, fwd, dirA);
    const lateral = S.normalize(S.cross(dirA, fwdA));
    const dir = S.moveAlong(dirA, lateral, lateralOffset / S.RADIUS);
    const normal = S.parallelTransport(dirA, fwdA, dir);
    const alt = 80 + rng() * 140;
    return createRing(prev.id + 1, dir, alt, normal);
  }

  function checkRingPass(prevPos, currPos, ring) {
    const prevD = signedDist(prevPos, ring);
    const currD = signedDist(currPos, ring);
    // crossing when the sign of signed distance flips
    if ((prevD > 0 && currD <= 0) || (prevD < 0 && currD >= 0)) {
      // crossing point = lerp along segment
      const t = prevD / (prevD - currD);
      const cross = S.lerp(prevPos, currPos, t);
      return S.dist(cross, ring.center) < ring.radius;
    }
    return false;
  }

  function speedMultiplier(speed) {
    if (speed == null || !isFinite(speed)) return 1;
    if (speed <= SPEED_FACTORS[0].speed) return SPEED_FACTORS[0].factor;
    if (speed >= SPEED_FACTORS[SPEED_FACTORS.length - 1].speed) return SPEED_FACTORS[SPEED_FACTORS.length - 1].factor;
    for (let i = 0; i < SPEED_FACTORS.length - 1; i++) {
      const a = SPEED_FACTORS[i];
      const b = SPEED_FACTORS[i + 1];
      if (speed >= a.speed && speed <= b.speed) {
        const t = (speed - a.speed) / (b.speed - a.speed);
        return a.factor + (b.factor - a.factor) * t;
      }
    }
    return 1;
  }

  function streakMultiplier(streak) {
    if (streak == null || !isFinite(streak) || streak <= 0) return 1;
    return Math.min(STREAK_MAX_MULT, 1 + streak * STREAK_STEP);
  }

  function ringScore(streak, speed) {
    const base = BASE_POINTS + STREAK_BONUS * Math.max(0, streak);
    return Math.round(base * speedMultiplier(speed) * streakMultiplier(streak));
  }

  // First ring: 300 m ahead of the start along the given heading.
  function createRingSet(startDir, startAlt, heading) {
    startDir = startDir || { x: 0, y: 0, z: 1 };
    startAlt = startAlt != null ? startAlt : 150;
    heading = heading != null ? heading : 0;
    const d = S.normalize(startDir);
    const fwd = S.tangentForward(d, heading);
    const dir = S.moveAlong(d, fwd, 300 / S.RADIUS);
    const normal = S.parallelTransport(d, fwd, dir);
    return { rings: [createRing(1, dir, startAlt, normal)] };
  }

  function advanceRing(set, rng) {
    rng = rng || Math.random;
    const first = set.rings[0];
    if (!first) return set;
    const next = generateNextRing(first, rng);
    set.rings = [next];
    return set;
  }

  globalThis.Rings = {
    RING_RADIUS: RING_RADIUS,
    RING_THICKNESS: RING_THICKNESS,
    BASE_POINTS: BASE_POINTS,
    STREAK_BONUS: STREAK_BONUS,
    createRing: createRing,
    generateNextRing: generateNextRing,
    checkRingPass: checkRingPass,
    ringScore: ringScore,
    speedMultiplier: speedMultiplier,
    streakMultiplier: streakMultiplier,
    SPEED_FACTORS: SPEED_FACTORS,
    STREAK_STEP: STREAK_STEP,
    STREAK_MAX_MULT: STREAK_MAX_MULT,
    createRingSet: createRingSet,
    advanceRing: advanceRing,
    bearingTo: bearingTo
  };
})();