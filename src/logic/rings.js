// Pure ring logic — no Three.js dependency.
(function () {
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

  function createRing(id, center, heading) {
    return {
      id: id,
      center: { x: center.x, y: center.y, z: center.z },
      heading: heading,
      radius: RING_RADIUS,
      passed: false
    };
  }

  function normal(heading) {
    return { x: Math.sin(heading), y: 0, z: Math.cos(heading) };
  }

  function lateral(heading) {
    return { x: Math.cos(heading), y: 0, z: -Math.sin(heading) };
  }

  function signedDist(pos, ring) {
    const n = normal(ring.heading);
    return (pos.x - ring.center.x) * n.x + (pos.z - ring.center.z) * n.z;
  }

  function bearingTo(ring, pos, heading) {
    const dx = ring.center.x - pos.x;
    const dz = ring.center.z - pos.z;
    const ringBearing = Math.atan2(dx, dz);
    return (ringBearing - heading) * 180 / Math.PI;
  }

  function generateNextRing(prev, rng) {
    rng = rng || Math.random;
    const newHeading = prev.heading + (rng() - 0.5) * 0.6;
    const forward = normal(newHeading);
    const side = lateral(newHeading);
    const distance = 400 + rng() * 200;
    const lateralOffset = (rng() - 0.5) * 240;
    const center = {
      x: prev.center.x + forward.x * distance + side.x * lateralOffset,
      y: 80 + rng() * 140,
      z: prev.center.z + forward.z * distance + side.z * lateralOffset
    };
    return createRing(prev.id + 1, center, newHeading);
  }

  function checkRingPass(prevPos, currPos, ring) {
    const prevD = signedDist(prevPos, ring);
    const currD = signedDist(currPos, ring);
    // crossing when the sign of signed distance flips
    if ((prevD > 0 && currD <= 0) || (prevD < 0 && currD >= 0)) {
      // crossing point = lerp along segment
      const t = prevD / (prevD - currD);
      const cross = {
        x: prevPos.x + (currPos.x - prevPos.x) * t,
        y: prevPos.y + (currPos.y - prevPos.y) * t,
        z: prevPos.z + (currPos.z - prevPos.z) * t
      };
      const dx = cross.x - ring.center.x;
      const dy = cross.y - ring.center.y;
      const dz = cross.z - ring.center.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      return dist < ring.radius;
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

  function createRingSet(startPos, heading) {
    startPos = startPos || { x: 0, y: 150, z: 0 };
    heading = heading != null ? heading : 0;
    return { rings: [createRing(1, { x: startPos.x, y: startPos.y, z: startPos.z + 300 }, heading)] };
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
    bearingTo: bearingTo,
  };
})();
