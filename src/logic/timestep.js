// Fixed-timestep driver with render interpolation — pure logic, no dependencies.
// The game loop feeds real frame time through an accumulator and runs physics
// in fixed FIXED_DT steps, so movement is identical on every display refresh
// rate. Between steps the renderer blends the plane state from before the last
// step with the state after it (weight = leftover alpha), which keeps motion
// smooth on high-refresh displays instead of quantising to step boundaries.
// A per-frame step cap drops excess time on long stalls (tab switch, heavy
// rebuild frames) so the plane can never teleport across the map.
(function () {
  const S = globalThis.Sphere;
  const FIXED_DT = 1 / 120;       // physics step, seconds
  const MAX_STEPS_PER_FRAME = 10; // catch-up cap: 83 ms of simulated time per frame
  const CAMERA_LERP_60FPS = 0.12; // historical per-frame camera lerp at 60 fps

  function create() {
    return { accumulator: 0 };
  }

  // Consume `elapsed` seconds of real time, running whole fixed steps through
  // stepFn(FIXED_DT). Time beyond MAX_STEPS_PER_FRAME steps is dropped (the
  // game briefly runs in slow motion instead of jumping). Returns
  // { steps, alpha }: alpha is the fraction of the next step's worth of time
  // that has already elapsed — the render interpolation weight.
  function advance(stepper, elapsed, stepFn) {
    if (!(elapsed > 0)) elapsed = 0;
    const cap = MAX_STEPS_PER_FRAME * FIXED_DT;
    stepper.accumulator += elapsed;
    if (stepper.accumulator > cap) stepper.accumulator = cap;
    var steps = 0;
    while (stepper.accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
      stepFn(FIXED_DT);
      stepper.accumulator -= FIXED_DT;
      steps++;
    }
    var alpha = stepper.accumulator / FIXED_DT;
    if (alpha < 0) alpha = 0;
    if (alpha > 1) alpha = 1;
    return { steps: steps, alpha: alpha };
  }

  // Copy of the plane state needed for rendering / interpolation.
  function snapshotPlane(p) {
    return {
      dir: { x: p.dir.x, y: p.dir.y, z: p.dir.z },
      fwd: { x: p.fwd.x, y: p.fwd.y, z: p.fwd.z },
      alt: p.alt,
      pitch: p.pitch,
      roll: p.roll,
      speed: p.speed,
      heading: p.heading
    };
  }

  // Interpolate two plane snapshots. Vectors are lerped and re-normalised
  // (exact slerp for unit vectors); fwd is projected back onto the tangent
  // plane so the blended orientation stays orthonormal; heading is recomputed
  // from the blended frame.
  function blendPlanes(a, b, t) {
    const dir = S.normalize(S.lerp(a.dir, b.dir, t));
    const fwdRaw = S.lerp(a.fwd, b.fwd, t);
    const fwd = S.normalize(S.projectTangent(dir, fwdRaw));
    return {
      dir: dir,
      fwd: fwd,
      alt: a.alt + (b.alt - a.alt) * t,
      pitch: a.pitch + (b.pitch - a.pitch) * t,
      roll: a.roll + (b.roll - a.roll) * t,
      speed: a.speed + (b.speed - a.speed) * t,
      heading: S.headingFromFwd(dir, fwd)
    };
  }

  // Frame-rate independent camera smoothing: the fraction of the remaining
  // gap to close this frame. Exact exponential decay 1 - (1-k)^(dt*60); at
  // 60 fps it equals the historical per-frame 0.12 lerp, at any other
  // refresh rate it produces the same smoothing per real second.
  function cameraSmoothing(dt) {
    if (!(dt > 0)) return 0;
    return 1 - Math.pow(1 - CAMERA_LERP_60FPS, dt * 60);
  }

  globalThis.Timestep = {
    FIXED_DT: FIXED_DT,
    MAX_STEPS_PER_FRAME: MAX_STEPS_PER_FRAME,
    CAMERA_LERP_60FPS: CAMERA_LERP_60FPS,
    create: create,
    advance: advance,
    snapshotPlane: snapshotPlane,
    blendPlanes: blendPlanes,
    cameraSmoothing: cameraSmoothing
  };
})();
