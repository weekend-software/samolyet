const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/sphere.js');
const S = globalThis.Sphere;

const EPS = 1e-9;

function approx(a, b, eps, msg) {
  assert.ok(Math.abs(a - b) <= (eps || 1e-6), `${msg || ''} expected ~${b}, got ${a}`);
}

test('RADIUS is 4200', () => {
  assert.strictEqual(S.RADIUS, 4200);
});

test('vector ops: add/sub/scale/dot/cross/len/dist/normalize/lerp', () => {
  const a = { x: 1, y: 2, z: 3 };
  const b = { x: -1, y: 0.5, z: 2 };
  assert.deepStrictEqual(S.add(a, b), { x: 0, y: 2.5, z: 5 });
  assert.deepStrictEqual(S.sub(a, b), { x: 2, y: 1.5, z: 1 });
  assert.deepStrictEqual(S.scale(a, 2), { x: 2, y: 4, z: 6 });
  assert.strictEqual(S.dot(a, b), -1 + 1 + 6);
  assert.deepStrictEqual(S.cross({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }), { x: 0, y: 0, z: 1 });
  approx(S.len({ x: 3, y: 4, z: 0 }), 5, EPS);
  approx(S.dist({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 7 }), 7, EPS);
  const n = S.normalize({ x: 0, y: 3, z: 4 });
  approx(S.len(n), 1, EPS);
  assert.deepStrictEqual(n, { x: 0, y: 0.6, z: 0.8 });
  assert.deepStrictEqual(S.lerp({ x: 0, y: 0, z: 0 }, { x: 2, y: 4, z: 6 }, 0.5), { x: 1, y: 2, z: 3 });
});

test('rotateAround: x-axis rotated pi/2 around z-axis lands on y-axis', () => {
  const r = S.rotateAround({ x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 }, Math.PI / 2);
  approx(r.x, 0, 1e-12);
  approx(r.y, 1, 1e-12);
  approx(r.z, 0, 1e-12);
});

test('rotateAround preserves length for arbitrary inputs', () => {
  const axis = S.normalize({ x: 1, y: 2, z: -1 });
  const v = { x: 0.3, y: -0.7, z: 0.5 };
  for (const ang of [0.1, 1, 2.5, -0.7]) {
    const r = S.rotateAround(axis, v, ang);
    approx(S.len(r), S.len(v), 1e-12, `angle ${ang}`);
  }
});

test('rotateAround by 2*pi is the identity', () => {
  const axis = S.normalize({ x: 0.2, y: 1, z: 0.4 });
  const v = S.normalize({ x: 1, y: -0.3, z: 0.6 });
  const r = S.rotateAround(axis, v, Math.PI * 2);
  approx(r.x, v.x, 1e-12);
  approx(r.y, v.y, 1e-12);
  approx(r.z, v.z, 1e-12);
});

test('moveAlong rotates dir toward fwd by the given arc angle', () => {
  const dir = { x: 0, y: 0, z: 1 };
  const fwd = { x: 1, y: 0, z: 0 };
  const ang = 0.3;
  const end = S.moveAlong(dir, fwd, ang);
  approx(S.len(end), 1, 1e-12);
  approx(S.angleBetween(dir, end), ang, 1e-12);
  // quarter turn lands exactly on fwd
  const q = S.moveAlong(dir, fwd, Math.PI / 2);
  approx(q.x, 1, 1e-12);
  approx(q.z, 0, 1e-12);
});

test('repeated moveAlong steps trace a great circle back to the start', () => {
  const dir0 = S.normalize({ x: 0.4, y: 0.85, z: -0.3 });
  let dir = dir0;
  let fwd = S.normalize(S.projectTangent(dir0, { x: 1, y: 0, z: 0.2 }));
  const steps = 720;
  const step = (Math.PI * 2) / steps;
  for (let i = 0; i < steps; i++) {
    // exactly what the physics does each tick: move, then parallel-transport fwd
    const next = S.moveAlong(dir, fwd, step);
    fwd = S.parallelTransport(dir, fwd, next);
    dir = next;
  }
  approx(S.angleBetween(dir, dir0), 0, 1e-6);
});

test('parallelTransport keeps fwd tangent to the new dir and same length', () => {
  const dir = { x: 0, y: 0, z: 1 };
  const fwd = { x: 1, y: 0, z: 0 };
  const dirNew = S.moveAlong(dir, fwd, 0.4);
  const t = S.parallelTransport(dir, fwd, dirNew);
  approx(S.len(t), 1, 1e-12);
  approx(S.dot(t, dirNew), 0, 1e-12);
  // transporting along the same great circle keeps the angle to the moved fwd
  const fwdMoved = S.moveAlong(dir, fwd, 0.4); // rotates dir only; use transport of fwd around same axis
  const axis = S.cross(dir, fwd);
  const fwdOnCircle = S.rotateAround(S.normalize(axis), fwd, 0.4);
  approx(S.angleBetween(t, fwdOnCircle), 0, 1e-9);
});

test('frame at equator: north = world Y projection, east = up x north', () => {
  const dir = { x: 1, y: 0, z: 0 };
  const f = S.frame(dir);
  approx(S.dot(f.north, { x: 0, y: 1, z: 0 }), 1, 1e-12);
  approx(S.dot(f.east, { x: 0, y: 0, z: 1 }), 1, 1e-12); // cross(x, y) = z
  approx(S.dot(f.north, f.east), 0, 1e-12);
  approx(S.len(f.north), 1, 1e-12);
  approx(S.len(f.east), 1, 1e-12);
});

test('frame at the pole falls back to a finite orthonormal basis', () => {
  const dir = { x: 0, y: 1, z: 0 };
  const f = S.frame(dir);
  assert.ok(Number.isFinite(f.north.x) && Number.isFinite(f.north.y) && Number.isFinite(f.north.z));
  approx(S.len(f.north), 1, 1e-12);
  approx(S.len(f.east), 1, 1e-12);
  approx(S.dot(f.north, f.east), 0, 1e-12);
  approx(S.dot(f.north, dir), 0, 1e-12);
});

test('frame is orthonormal for random directions (excluding exact poles)', () => {
  let seed = 42;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 50; i++) {
    const dir = S.normalize({ x: rng() * 2 - 1, y: rng() * 2 - 1, z: rng() * 2 - 1 });
    if (Math.abs(dir.y) > 0.9999) continue;
    const f = S.frame(dir);
    approx(S.len(f.north), 1, 1e-9);
    approx(S.len(f.east), 1, 1e-9);
    approx(S.dot(f.north, f.east), 0, 1e-9);
    approx(S.dot(f.north, dir), 0, 1e-9);
    approx(S.dot(f.east, dir), 0, 1e-9);
  }
});

test('tangentForward / headingFromFwd round-trip', () => {
  const dir = S.normalize({ x: 0.2, y: 0.9, z: 0.35 });
  for (const h of [0, 0.7, -2.1, Math.PI / 2, Math.PI]) {
    const fwd = S.tangentForward(dir, h);
    approx(S.dot(fwd, dir), 0, 1e-12);
    approx(S.len(fwd), 1, 1e-12);
    const h2 = S.headingFromFwd(dir, fwd);
    approx(S.normalizeAngle(h2 - h), 0, 1e-9, `heading ${h}`);
  }
});

test('turnFwd matches advancing the heading', () => {
  const dir = S.normalize({ x: -0.5, y: 0.1, z: 0.85 });
  const h0 = S.headingFromFwd(dir, S.tangentForward(dir, 0.3));
  const fwd0 = S.tangentForward(dir, 0.3);
  const delta = 0.45;
  const turned = S.turnFwd(dir, fwd0, delta);
  approx(S.dot(turned, dir), 0, 1e-12);
  approx(S.headingFromFwd(dir, turned), S.normalizeAngle(0.3 + delta), 1e-9);
});

test('turnFwd with roll direction: positive delta rotates toward up x fwd', () => {
  const dir = { x: 1, y: 0, z: 0 };
  const fwd = { x: 0, y: 1, z: 0 }; // north
  const turned = S.turnFwd(dir, fwd, 0.1);
  // up x fwd = x x y = z ... positive heading direction is east = up x north = z
  approx(S.dot(turned, dir), 0, 1e-9);
  // heading advances by exactly delta (east component becomes positive)
  approx(S.headingFromFwd(dir, turned), 0.1, 1e-9);
});

test('signedAngleAround: positive when b lies toward axis x a', () => {
  const axis = { x: 0, y: 0, z: 1 };
  const a = { x: 1, y: 0, z: 0 };
  const bLeft = { x: 0, y: 1, z: 0 }; // axis x a = z x x = y
  const bRight = { x: 0, y: -1, z: 0 };
  approx(S.signedAngleAround(axis, a, bLeft), Math.PI / 2, 1e-12);
  approx(S.signedAngleAround(axis, a, bRight), -Math.PI / 2, 1e-12);
  approx(S.signedAngleAround(axis, a, a), 0, 1e-12);
});

test('angleBetween: 0 same, pi/2 orthogonal, pi opposite', () => {
  const a = { x: 1, y: 0, z: 0 };
  approx(S.angleBetween(a, { x: 1, y: 0, z: 0 }), 0, 1e-12);
  approx(S.angleBetween(a, { x: 0, y: 1, z: 0 }), Math.PI / 2, 1e-12);
  approx(S.angleBetween(a, { x: -1, y: 0, z: 0 }), Math.PI, 1e-12);
});

test('projectTangent removes the radial component', () => {
  const dir = { x: 0, y: 0, z: 1 };
  const v = { x: 2, y: 3, z: 10 };
  const t = S.projectTangent(dir, v);
  approx(t.x, 2, 1e-12);
  approx(t.y, 3, 1e-12);
  approx(t.z, 0, 1e-12);
});

test('randomTangent returns a unit vector perpendicular to dir', () => {
  const dir = S.normalize({ x: 0.3, y: -0.6, z: 0.74 });
  let seed = 7;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 20; i++) {
    const t = S.randomTangent(dir, rng);
    approx(S.len(t), 1, 1e-9);
    approx(S.dot(t, dir), 0, 1e-9);
  }
});

test('posAt places a point at RADIUS + alt along dir', () => {
  const p = S.posAt({ x: 0, y: 0, z: 1 }, 150);
  assert.deepStrictEqual(p, { x: 0, y: 0, z: 4350 });
  const dir = S.normalize({ x: 1, y: 1, z: 1 });
  approx(S.len(S.posAt(dir, 300)), 4500, 1e-9);
});

test('dirAtArc moves along fwd by dist/RADIUS radians', () => {
  const dir = { x: 0, y: 0, z: 1 };
  const fwd = { x: 1, y: 0, z: 0 };
  const end = S.dirAtArc(dir, fwd, 420);
  approx(S.angleBetween(dir, end), 0.1, 1e-12);
});

test('horizonArc(150) is about 1102 m', () => {
  approx(S.horizonArc(150), 4200 * Math.acos(4200 / 4350), 1e-9);
  approx(S.horizonArc(150), 1102, 5);
});

test('latLonOf: prime meridian/equator point is lat 0, lon 0', () => {
  const ll = S.latLonOf({ x: 0, y: 0, z: 1 });
  approx(ll.lat, 0, 1e-9);
  approx(ll.lon, 0, 1e-9);
});

test('latLonOf: north pole is lat +90, south pole is lat -90', () => {
  approx(S.latLonOf({ x: 0, y: 1, z: 0 }).lat, 90, 1e-9);
  approx(S.latLonOf({ x: 0, y: -1, z: 0 }).lat, -90, 1e-9);
});

test('latLonOf: east is positive longitude, west is negative', () => {
  // east = up x north; at (0,0,1) that is (-1,0,0)
  approx(S.latLonOf({ x: -1, y: 0, z: 0 }).lon, 90, 1e-9);
  approx(S.latLonOf({ x: 1, y: 0, z: 0 }).lon, -90, 1e-9);
});

test('latLonOf round-trips with a lat/lon -> dir construction', () => {
  const toDir = (latDeg, lonDeg) => {
    const la = latDeg * Math.PI / 180, lo = lonDeg * Math.PI / 180;
    return {
      x: -Math.cos(la) * Math.sin(lo),
      y: Math.sin(la),
      z: Math.cos(la) * Math.cos(lo)
    };
  };
  const cases = [[0, 0], [45, 90], [-30, -120], [64.4, 12.8], [0, 180], [-89, 45]];
  for (const [lat, lon] of cases) {
    const ll = S.latLonOf(toDir(lat, lon));
    // longitude 180 wraps to -180; compare modulo 360
    let dLon = ll.lon - lon;
    while (dLon > 180) dLon -= 360;
    while (dLon < -180) dLon += 360;
    approx(ll.lat, lat, 1e-9, `lat for (${lat},${lon})`);
    approx(dLon, 0, 1e-9, `lon for (${lat},${lon})`);
  }
});

test('normalizeAngle wraps into (-pi, pi]', () => {
  approx(S.normalizeAngle(0), 0, EPS);
  approx(S.normalizeAngle(Math.PI * 2 + 0.5), 0.5, 1e-12);
  approx(S.normalizeAngle(Math.PI * 1.5), -Math.PI / 2, 1e-12);
  approx(S.normalizeAngle(-Math.PI * 2.5), -Math.PI / 2, 1e-12);
  approx(S.normalizeAngle(Math.PI), Math.PI, 1e-12);
});
