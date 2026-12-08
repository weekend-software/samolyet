// Pure unit-sphere math — no Three.js dependency.
// The world is a planet of radius RADIUS centred on the origin. Positions on
// the surface are unit direction vectors; altitude is a separate scalar.
// All functions take/return plain {x, y, z} objects.
(function () {
  const RADIUS = 4200; // metres — planet radius
  const WORLD_UP = { x: 0, y: 1, z: 0 }; // world reference for "north"
  const FALLBACK_UP = { x: 1, y: 0, z: 0 }; // used when dir is within ~0.014 rad of the pole
  const POLE_DOT = 0.9999;

  function add(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function scale(a, s) { return { x: a.x * s, y: a.y * s, z: a.z * s }; }
  function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function cross(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x
    };
  }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function dist(a, b) { return len(sub(a, b)); }
  function normalize(a) {
    const l = len(a);
    if (l === 0) return { x: 0, y: 0, z: 0 };
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  }
  function lerp(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
  }

  // Rodrigues rotation of v around a unit axis by angle (radians).
  function rotateAround(axis, v, angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const av = cross(axis, v);
    const adotv = dot(axis, v);
    return {
      x: v.x * c + av.x * s + axis.x * adotv * (1 - c),
      y: v.y * c + av.y * s + axis.y * adotv * (1 - c),
      z: v.z * c + av.z * s + axis.z * adotv * (1 - c)
    };
  }

  // Local orthonormal frame at a surface direction:
  // north = world-Ŷ projected onto the tangent plane (X̂ fallback near poles),
  // east = up x north.
  function frame(dir) {
    const up = normalize(dir);
    let ref = WORLD_UP;
    if (Math.abs(dot(ref, up)) > POLE_DOT) ref = FALLBACK_UP;
    let north = sub(ref, scale(up, dot(ref, up)));
    const nl = len(north);
    if (nl < 1e-12) {
      // degenerate fallback (should not happen with the X̂ switch, but stay safe)
      north = cross(up, { x: 0, y: 0, z: 1 });
      if (len(north) < 1e-12) north = cross(up, { x: 1, y: 0, z: 0 });
      north = normalize(north);
    } else {
      north = scale(north, 1 / nl);
    }
    const east = normalize(cross(up, north));
    return { up: up, north: north, east: east };
  }

  // Tangent vector for a heading: 0 = north, pi/2 = east (east = up x north).
  function tangentForward(dir, heading) {
    const f = frame(dir);
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    return {
      x: f.north.x * c + f.east.x * s,
      y: f.north.y * c + f.east.y * s,
      z: f.north.z * c + f.east.z * s
    };
  }

  function headingFromFwd(dir, fwd) {
    const f = frame(dir);
    return Math.atan2(dot(fwd, f.east), dot(fwd, f.north));
  }

  // Rotate a tangent forward vector around the local up by delta radians.
  // Equivalent to heading += delta.
  function turnFwd(dir, fwd, delta) {
    return normalize(rotateAround(normalize(dir), fwd, delta));
  }

  // Great-circle step: rotate dir around (dir x fwd) by angle radians.
  // dir and fwd must be unit and perpendicular.
  function moveAlong(dir, fwd, angle) {
    const axis = normalize(cross(dir, fwd));
    return normalize(rotateAround(axis, dir, angle));
  }

  // Parallel-transport a tangent vector from dirOld onto dirNew.
  function parallelTransport(dirOld, fwd, dirNew) {
    const d = normalize(dirNew);
    const t = sub(fwd, scale(d, dot(fwd, d)));
    return normalize(t);
  }

  function angleBetween(a, b) {
    const la = len(a);
    const lb = len(b);
    if (la === 0 || lb === 0) return 0;
    const c = dot(a, b) / (la * lb);
    return Math.acos(Math.max(-1, Math.min(1, c)));
  }

  // Signed angle from a to b around axis (radians). Positive when b lies
  // toward axis x a.
  function signedAngleAround(axis, a, b) {
    return Math.atan2(dot(cross(a, b), axis), dot(a, b));
  }

  // Remove the radial component of v at dir.
  function projectTangent(dir, v) {
    const d = normalize(dir);
    return sub(v, scale(d, dot(d, v)));
  }

  // Random unit tangent at dir using rng() in [0, 1).
  function randomTangent(dir, rng) {
    rng = rng || Math.random;
    const d = normalize(dir);
    for (let i = 0; i < 8; i++) {
      const g = { x: rng() * 2 - 1, y: rng() * 2 - 1, z: rng() * 2 - 1 };
      const t = projectTangent(d, g);
      const l = len(t);
      if (l > 1e-6) return scale(t, 1 / l);
    }
    // fallback: any perpendicular
    const alt = Math.abs(d.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    return normalize(cross(d, alt));
  }

  // 3D position at altitude above the surface.
  function posAt(dir, alt) {
    const d = normalize(dir);
    const r = RADIUS + (alt || 0);
    return { x: d.x * r, y: d.y * r, z: d.z * r };
  }

  // Move along a tangent by an arc distance in metres.
  function dirAtArc(dir, fwd, distM) {
    return moveAlong(dir, fwd, distM / RADIUS);
  }

  // Arc distance (radians*metres) from altitude alt to the visible horizon.
  function horizonArc(alt) {
    const r = RADIUS + Math.max(0, alt || 0);
    return RADIUS * Math.acos(Math.max(-1, Math.min(1, RADIUS / r)));
  }

  // Geographic coordinates on the sphere, in degrees. Consistent with frame():
  // the north pole is world +Y, east = up x north, so longitude grows towards
  // the east (lon = atan2(-x, z), lat = asin(y)).
  function latLonOf(dir) {
    const d = normalize(dir);
    const lat = Math.asin(Math.max(-1, Math.min(1, d.y))) * 180 / Math.PI;
    const lon = Math.atan2(-d.x, d.z) * 180 / Math.PI;
    return { lat: lat, lon: lon };
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a <= -Math.PI) a += Math.PI * 2;
    return a;
  }

  globalThis.Sphere = {
    RADIUS: RADIUS,
    add: add,
    sub: sub,
    scale: scale,
    dot: dot,
    cross: cross,
    len: len,
    dist: dist,
    normalize: normalize,
    lerp: lerp,
    rotateAround: rotateAround,
    frame: frame,
    tangentForward: tangentForward,
    headingFromFwd: headingFromFwd,
    turnFwd: turnFwd,
    moveAlong: moveAlong,
    parallelTransport: parallelTransport,
    angleBetween: angleBetween,
    signedAngleAround: signedAngleAround,
    projectTangent: projectTangent,
    randomTangent: randomTangent,
    posAt: posAt,
    dirAtArc: dirAtArc,
    horizonArc: horizonArc,
    latLonOf: latLonOf,
    normalizeAngle: normalizeAngle
  };
})();
