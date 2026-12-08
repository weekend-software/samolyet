// Integration tests: the whole pure logic stack on the sphere — physics,
// rings, autopilot — flying around a 26 km planet.
const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/sphere.js');
require('../src/logic/physics.js');
require('../src/logic/rings.js');
require('../src/logic/autopilot.js');
const S = globalThis.Sphere;
const { Physics, Rings, Autopilot } = globalThis;

const START_DIR = S.normalize({ x: 0.35, y: 0.9, z: 0.25 });

function makeRng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

test('ring chain: 40 generateNextRing steps stay finite, >=400 m apart, alt in [80,220]', () => {
  const rng = makeRng(777);
  let set = Rings.createRingSet(START_DIR, 150, 0);
  let prev = set.rings[0];
  for (let i = 0; i < 40; i++) {
    set = Rings.advanceRing(set, rng);
    const next = set.rings[0];
    assert.ok(Number.isFinite(next.dir.x) && Math.abs(S.len(next.dir) - 1) < 1e-9, `ring ${i} dir not unit`);
    assert.ok(Number.isFinite(next.alt), `ring ${i} alt not finite`);
    assert.ok(next.alt >= 80 && next.alt <= 220, `ring ${i} alt ${next.alt} out of [80,220]`);
    assert.ok(Math.abs(S.len(next.normal) - 1) < 1e-9, `ring ${i} normal not unit`);
    const arc = S.angleBetween(prev.dir, next.dir) * S.RADIUS;
    assert.ok(arc >= 399, `ring ${i} only ${arc} m from previous`);
    prev = next;
  }
});

test('circumnavigation: flying straight one circumference returns near the start', () => {
  const plane = Physics.createPlane({ dir: START_DIR, alt: 150, heading: 0.7, speed: 60 });
  const startDir = { x: plane.dir.x, y: plane.dir.y, z: plane.dir.z };
  const circumference = (2 * Math.PI * (S.RADIUS + 150)) / 60; // ~455 s
  const dt = 0.05;
  const steps = Math.ceil(circumference / dt);
  for (let i = 0; i < steps; i++) {
    Physics.updatePlane(plane, { pitch: 0, roll: 0, speed: 0 }, dt);
  }
  const err = S.angleBetween(plane.dir, startDir);
  assert.ok(err < 0.02, `circumnavigation missed the start by ${err} rad`);
  assert.ok(Math.abs(S.len(plane.dir) - 1) < 1e-6, 'dir drifted off the unit sphere');
  assert.ok(Number.isFinite(plane.alt), 'altitude went non-finite');
});

test('autopilot collects at least 3 rings within 240 simulated seconds', () => {
  const rng = makeRng(20261208);
  const plane = Physics.createPlane({ dir: START_DIR, alt: 150, heading: 0, speed: 60 });
  let set = Rings.createRingSet(START_DIR, 150, 0);
  const ap = Autopilot.createState();
  const dt = 0.05;
  let passed = 0;
  let t = 0;
  for (; t < 240; t += dt) {
    const ring = set.rings[0];
    const prevPos = Physics.posOf(plane);
    const { controls } = Autopilot.update(ap, plane, ring, dt);
    Physics.updatePlane(plane, controls, dt);
    const currPos = Physics.posOf(plane);
    if (Rings.checkRingPass(prevPos, currPos, ring)) {
      passed++;
      set = Rings.advanceRing(set, rng);
      Autopilot.reset(ap);
    }
    // sanity: the plane must stay on a sane orbit throughout
    assert.ok(Number.isFinite(plane.alt) && plane.alt >= 0, `alt went bad at t=${t}: ${plane.alt}`);
    assert.ok(Math.abs(S.len(plane.dir) - 1) < 1e-6, `dir drifted at t=${t}`);
  }
  assert.ok(passed >= 3, `autopilot passed only ${passed} rings in ${t.toFixed(0)} s`);
});