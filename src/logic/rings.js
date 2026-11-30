// Pure ring logic — no Three.js dependency.
(function () {
  const RING_RADIUS = 18;
  const RING_THICKNESS = 1.5;
  const BASE_POINTS = 100;
  const STREAK_BONUS = 25;
  // Auto-turn: when the next ring is far away, the plane steers toward it.
  // The turn rate is f(distance): 0 within AUTO_TURN_THRESHOLD, ramping to full
  // within AUTO_TURN_RANGE past the threshold.
  const AUTO_TURN_THRESHOLD = 300;
  const AUTO_TURN_RANGE = 300;
  // Only tune back to normal (zero roll) when the aircraft is just a few
  // degrees away from the ring bearing.
  const ALIGN_DEGREES = 5;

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

  function autoTurnRoll(ring, pos, heading, manualSteering) {
    if (!ring) return 0;
    // Never override a manually changed direction — the player is steering.
    if (manualSteering) return 0;
    const dx = ring.center.x - pos.x;
    const dz = ring.center.z - pos.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist <= AUTO_TURN_THRESHOLD) return 0;
    const bearing = bearingTo(ring, pos, heading); // degrees
    // Only tune to normal values once the aircraft is just a few degrees away.
    if (Math.abs(bearing) <= ALIGN_DEGREES) return 0;
    const rate = Math.min(1, (dist - AUTO_TURN_THRESHOLD) / AUTO_TURN_RANGE);
    const roll = Math.max(-1, Math.min(1, bearing / 45)) * rate;
    return roll;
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

  function ringScore(streak) {
    return BASE_POINTS + STREAK_BONUS * Math.max(0, streak);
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
    createRingSet: createRingSet,
    advanceRing: advanceRing,
    bearingTo: bearingTo,
    autoTurnRoll: autoTurnRoll,
    AUTO_TURN_THRESHOLD: AUTO_TURN_THRESHOLD,
    AUTO_TURN_RANGE: AUTO_TURN_RANGE,
    ALIGN_DEGREES: ALIGN_DEGREES
  };
})();
