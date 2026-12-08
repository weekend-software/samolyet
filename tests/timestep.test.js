// Timestep module tests: fixed-step accumulator with render interpolation,
// stall cap, plane snapshot/blend helpers and the frame-rate independent
// camera smoothing factor. These pin the properties that keep the plane's
// motion smooth regardless of how the browser paces frames.
const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/sphere.js');
require('../src/logic/physics.js');
require('../src/logic/timestep.js');
const S = globalThis.Sphere;
const { Physics, Timestep } = globalThis;

const START_DIR = S.normalize({ x: 0.35, y: 0.9, z: 0.25 });

// Straight-and-level plane at a constant 60 m/s: physics keeps speed at
// cruise (60), altitude flat, heading fixed — pure great-circle motion.
function cruisePlane() {
  return Physics.createPlane({ dir: START_DIR, alt: 150, heading: 0.7, speed: 60 });
}
const CRUISE_CONTROLS = { pitch: 0, roll: 0, speed: 0 };

test('advance runs whole fixed steps and reports the leftover as alpha in [0,1)', () => {
  const stepper = Timestep.create();
  const dt = Timestep.FIXED_DT;
  let simulated = 0;
  // 24 ms at 1/120 s steps -> 2 whole steps, leftover 24 - 16.667 = 7.33 ms
  const out = Timestep.advance(stepper, 0.024, (fixedDt) => { simulated += fixedDt; });
  assert.strictEqual(out.steps, 2, 'expected 2 fixed steps in 24 ms');
  assert.ok(Math.abs(simulated - 2 * dt) < 1e-12, 'stepFn must receive exactly FIXED_DT each time');
  assert.ok(out.alpha >= 0 && out.alpha < 1, 'alpha must live in [0,1)');
  assert.ok(Math.abs(out.alpha - (0.024 - 2 * dt) / dt) < 1e-9, 'alpha is the leftover fraction of a step');
});

test('advance conserves elapsed time across many frames (no time lost or duplicated)', () => {
  const stepper = Timestep.create();
  let simulated = 0;
  // jittery 60-ish fps frame times for 5 seconds of wall clock
  const frameTimes = [];
  let t = 0;
  let seed = 12345;
  while (t < 5) {
    seed = (seed * 16807) % 2147483647;
    const ms = 16.667 + ((seed % 3000) / 1000 - 1.5); // +-1.5 ms pacing jitter
    frameTimes.push(ms / 1000);
    t += ms / 1000;
  }
  for (const f of frameTimes) {
    Timestep.advance(stepper, f, (fixedDt) => { simulated += fixedDt; });
  }
  const total = frameTimes.reduce((s, v) => s + v, 0);
  // simulated time + leftover accumulator must equal elapsed time
  const leftover = stepper.accumulator;
  assert.ok(Math.abs(simulated + leftover - total) < 1e-9,
    `time not conserved: simulated ${simulated} + leftover ${leftover} != ${total}`);
});

test('advance caps catch-up work so a long stall cannot teleport the plane', () => {
  const stepper = Timestep.create();
  let steps = 0;
  // 5 s stall (tab switch): the game must NOT simulate 5 s in one frame
  const out = Timestep.advance(stepper, 5.0, () => { steps++; });
  assert.strictEqual(steps, Timestep.MAX_STEPS_PER_FRAME, 'steps must be capped');
  assert.ok(out.steps <= Timestep.MAX_STEPS_PER_FRAME);
  // the excess time is dropped, not carried: the next frame starts clean
  assert.ok(stepper.accumulator < Timestep.FIXED_DT, 'accumulator must stay below one step');
  const out2 = Timestep.advance(stepper, 0, () => {});
  assert.strictEqual(out2.steps, 0);
});

test('advance ignores negative elapsed time', () => {
  const stepper = Timestep.create();
  let steps = 0;
  const out = Timestep.advance(stepper, -0.5, () => { steps++; });
  assert.strictEqual(steps, 0);
  assert.ok(out.alpha >= 0 && out.alpha < 1);
});

test('snapshotPlane copies state and blendPlanes hits both endpoints', () => {
  const plane = cruisePlane();
  const a = Timestep.snapshotPlane(plane);
  // mutate the live plane; the snapshot must not follow
  plane.alt = 999;
  plane.dir = { x: 0, y: 1, z: 0 };
  assert.notStrictEqual(a.alt, 999, 'snapshot must be a copy');
  assert.ok(Math.abs(S.len(a.dir) - 1) < 1e-12, 'snapshot dir stays unit');

  const b = Timestep.snapshotPlane(cruisePlane());
  b.alt = 200;
  const at0 = Timestep.blendPlanes(a, b, 0);
  const at1 = Timestep.blendPlanes(a, b, 1);
  assert.ok(S.dist(at0.dir, a.dir) < 1e-12, 'alpha=0 renders the previous state');
  assert.ok(Math.abs(at0.alt - a.alt) < 1e-12);
  assert.ok(S.dist(at1.dir, b.dir) < 1e-12, 'alpha=1 renders the current state');
  assert.ok(Math.abs(at1.alt - b.alt) < 1e-12);
});

test('blendPlanes keeps dir/fwd unit and interpolates scalars and heading', () => {
  const plane = cruisePlane();
  const a = Timestep.snapshotPlane(plane);
  const b = Timestep.snapshotPlane(plane);
  // nudge b's heading so heading blending is observable
  b.fwd = S.turnFwd(b.dir, b.fwd, 0.1);
  b.heading = S.headingFromFwd(b.dir, b.fwd);
  const mid = Timestep.blendPlanes(a, b, 0.5);
  assert.ok(Math.abs(S.len(mid.dir) - 1) < 1e-9, 'blended dir must stay on the unit sphere');
  assert.ok(Math.abs(S.len(mid.fwd) - 1) < 1e-9, 'blended fwd must stay unit');
  assert.ok(S.dot(mid.fwd, mid.dir) < 1e-9, 'blended fwd stays tangent to dir');
  assert.ok(Math.abs(mid.heading - (a.heading + b.heading) / 2) < 0.06, 'heading blends between the two states');
});

test('at 240 fps the rendered plane keeps moving every frame (no step-quantised stutter)', () => {
  // FIXED_DT = 1/120 s -> at 240 fps a physics step lands only every 2nd
  // frame. Without interpolation the rendered position would freeze on the
  // odd frames (visible stutter); with blendPlanes it must advance every frame.
  const stepper = Timestep.create();
  const plane = cruisePlane();
  const frameDt = 1 / 240;
  let prev = Timestep.snapshotPlane(plane);
  let curr = Timestep.snapshotPlane(plane);
  const positions = [S.posAt(plane.dir, plane.alt)];
  const frames = 240; // one second
  for (let i = 0; i < frames; i++) {
    const out = Timestep.advance(stepper, frameDt, (fixedDt) => {
      prev = Timestep.snapshotPlane(plane);
      Physics.updatePlane(plane, CRUISE_CONTROLS, fixedDt);
      curr = Timestep.snapshotPlane(plane);
    });
    const render = Timestep.blendPlanes(prev, curr, out.alpha);
    positions.push(S.posAt(render.dir, render.alt));
  }
  const expected = 60 * frameDt; // 0.25 m per frame at 60 m/s
  // skip the first two frames: before the very first step prev==curr, so the
  // cold start can render one duplicated position (a single 4 ms freeze)
  for (let i = 2; i < positions.length - 1; i++) {
    const d = S.dist(positions[i], positions[i + 1]);
    assert.ok(d > 0, `frame ${i}: rendered position froze between physics steps (stutter)`);
    assert.ok(d > expected * 0.75 && d < expected * 1.25,
      `frame ${i}: displacement ${d.toFixed(4)} m deviates from expected ${expected} m`);
  }
});

test('game distance after 10 s is frame-rate independent (30/60/144/240 fps agree)', () => {
  const distances = [];
  for (const fps of [30, 60, 144, 240]) {
    const stepper = Timestep.create();
    const plane = cruisePlane();
    const startDir = { x: plane.dir.x, y: plane.dir.y, z: plane.dir.z };
    const frameDt = 1 / fps;
    const seconds = 10;
    for (let t = 0; t < seconds; t += frameDt) {
      Timestep.advance(stepper, frameDt, (fixedDt) => {
        Physics.updatePlane(plane, CRUISE_CONTROLS, fixedDt);
      });
    }
    const arc = S.angleBetween(startDir, plane.dir) * (S.RADIUS + plane.alt);
    distances.push(arc);
  }
  const nominal = 60 * 10; // 600 m
  for (const d of distances) {
    assert.ok(Math.abs(d - nominal) < nominal * 0.005,
      `distance ${d.toFixed(2)} m deviates from ${nominal} m — frame-rate dependence`);
  }
  // all frame rates must agree with each other too
  const spread = Math.max(...distances) - Math.min(...distances);
  assert.ok(spread < nominal * 0.005, `frame rates disagree by ${spread.toFixed(3)} m`);
});

test('cameraSmoothing equals the old per-frame 0.12 lerp at 60 fps and composes with dt', () => {
  const f60 = Timestep.cameraSmoothing(1 / 60);
  assert.ok(Math.abs(f60 - 0.12) < 1e-12, 'at 60 fps the factor must match the old 0.12');
  assert.strictEqual(Timestep.cameraSmoothing(0), 0, 'no frame time -> no movement');
  // composing two half-frames must equal one full frame (exponential decay)
  const dt = 1 / 60;
  const composed = 1 - Math.pow(1 - Timestep.cameraSmoothing(dt / 2), 2);
  assert.ok(Math.abs(composed - Timestep.cameraSmoothing(dt)) < 1e-12,
    'smoothing must be frame-rate independent (compose over sub-steps)');
  // monotonic and bounded
  let prev = -1;
  for (let i = 1; i <= 600; i++) {
    const f = Timestep.cameraSmoothing(i / 6000);
    assert.ok(f > prev && f < 1, `factor ${f} at dt=${i / 6000} out of (0,1) or not monotonic`);
    prev = f;
  }
});
