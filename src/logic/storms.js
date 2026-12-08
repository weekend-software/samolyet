// Pure storm-cell logic — no Three.js dependency.
// Storm cells are random, not tied to terrain regions. Each cell is anchored
// to a surface direction (static on the planet — the planet turns under the
// plane, the storm does not drift), with a radius, a strength (0..1) and a
// life in seconds. New cells spawn rarely; expired cells are pruned.
(function () {
  const S = globalThis.Sphere;
  const MAX_CELLS = 2;
  const MIN_SPAWN_GAP = 30;
  const MAX_SPAWN_GAP = 60;
  const MIN_LIFE = 30;
  const MAX_LIFE = 40;
  const CELL_MIN_RADIUS = 300;
  const CELL_MAX_RADIUS = 520;
  const MIN_SPAWN_DIST = 150;
  const MAX_SPAWN_DIST = 900;

  let nextId = 1;

  function randRange(rng, min, max) {
    return min + rng() * (max - min);
  }

  function createState(rng) {
    rng = rng || Math.random;
    return {
      cells: [],
      nextSpawnIn: randRange(rng, MIN_SPAWN_GAP, MAX_SPAWN_GAP),
      elapsed: 0,
      maxCells: MAX_CELLS
    };
  }

  // Spawn a cell `dist` metres along a random bearing from the plane's
  // surface direction. `planeDir` is the plane's unit surface direction.
  function spawnCell(rng, planeDir) {
    const bearing = rng() * Math.PI * 2;
    const dist = randRange(rng, MIN_SPAWN_DIST, MAX_SPAWN_DIST);
    const radius = randRange(rng, CELL_MIN_RADIUS, CELL_MAX_RADIUS);
    const strength = 0.6 + rng() * 0.4;
    const life = randRange(rng, MIN_LIFE, MAX_LIFE);
    const tangent = S.tangentForward(planeDir, bearing);
    const dir = S.moveAlong(planeDir, tangent, dist / S.RADIUS);
    return {
      id: nextId++,
      dir: dir,
      radius: radius,
      strength: strength,
      life: life,
      maxLife: life,
      age: 0
    };
  }

  function update(state, dt, rng, planeDir) {
    rng = rng || Math.random;
    state.elapsed += dt;
    for (let i = state.cells.length - 1; i >= 0; i--) {
      state.cells[i].age += dt;
      if (state.cells[i].age >= state.cells[i].maxLife) {
        state.cells.splice(i, 1);
      }
    }
    state.nextSpawnIn -= dt;
    if (state.nextSpawnIn <= 0) {
      if (state.cells.length < state.maxCells) {
        state.cells.push(spawnCell(rng, planeDir));
      }
      state.nextSpawnIn = randRange(rng, MIN_SPAWN_GAP, MAX_SPAWN_GAP);
    }
    return state;
  }

  globalThis.Storms = {
    MAX_CELLS,
    MIN_SPAWN_GAP,
    MAX_SPAWN_GAP,
    MIN_LIFE,
    MAX_LIFE,
    CELL_MIN_RADIUS,
    CELL_MAX_RADIUS,
    MIN_SPAWN_DIST,
    MAX_SPAWN_DIST,
    createState,
    update
  };
})();