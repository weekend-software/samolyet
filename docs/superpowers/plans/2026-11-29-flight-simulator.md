# Flight Simulator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an HTML5 3D arcade flight simulator — a low-poly plane you steer over an endless patchwork of colored farm fields, threading rings for points, with no fuel limit.

**Architecture:** A single-page app with no build step. Pure, dependency-free logic modules (physics, rings, terrain, input) are unit-tested with `node:test`; a thin Three.js rendering layer (`game.js`) draws the scene (sky, terrain chunks, clouds, plane, rings, chase camera) and wires input → physics → scoring → HUD. Three.js is vendored locally (`vendor/three.min.js`) so the page works offline and by opening `index.html` directly.

**Tech Stack:** Three.js (vendored global build, r128), vanilla ES-module-free scripts, `node:test` for tests, no npm dependencies.

**Spec:** `docs/superpowers/specs/2026-11-29-flight-simulator-design.md` (design doc, written after plan approval)

## Global Constraints

- Low-poly, flat-shaded graphics; no textures, no realistic materials.
- Terrain: infinite square crop fields, displayed by color only (flat, no height variation).
- Route points = rings to fly through; passing through scores points.
- Casual gaming experience; no fuel limit; no game-over screen.
- Controls: WASD with slow, deliberate turns (plan your route, not reflexes).
- No build step; open `index.html` to play.
- No npm dependencies; Three.js vendored locally.
- Pure logic modules must not import Three.js (so they run under `node --test`).

## Review Focus

- **Plane physics feels right** — slow turns, no twitchiness, no runaway altitude. Expect smooth approach to pitch/roll targets and constant cruise speed.
- **Ring collision is fair** — a plane exactly through the center scores; a plane just at the edge of the radius misses.
- **Terrain stays infinite and aligned** — chunk recycling must not leave gaps or double-draws as the plane moves.
- **Crash/respawn is forgiving** — hitting the ground respawns the plane at altitude with score kept, never a hard fail.
- **HUD cue is trustworthy** — the next-ring arrow points where the ring actually is.

---

### Task 1: Scaffold + vendored Three.js + smoke test

**Files:**
- Create: `index.html`
- Create: `vendor/three.min.js` (vendored from cdnjs r128)
- Create: `src/main.js` (placeholder entry)
- Create: `src/game.js` (placeholder scene: sky, camera, renderer, plane mesh, loop)
- Create: `package.json` (`test` script: `node --test tests/`)
- Create: `tests/smoke.test.js`

**Interfaces:**
- Produces: `window.__game` handle with `start()`, used by the smoke check; `index.html` loads `vendor/three.min.js` then `src/main.js`.

- [ ] **Step 1: Vendor Three.js**

Run: `curl -sL https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js -o vendor/three.min.js`
Expected: file exists, ~600KB, contains `THREE`.

- [ ] **Step 2: Write `package.json`**

```json
{
  "name": "flight-simulator",
  "version": "1.0.0",
  "private": true,
  "description": "HTML5 3D arcade flight simulator",
  "scripts": { "test": "node --test tests/" }
}
```

- [ ] **Step 3: Write `index.html`** — minimal page: `<canvas id="c">`, `<div id="hud">` (empty), `<script src="vendor/three.min.js">`, `<script src="src/main.js" defer>`.

- [ ] **Step 4: Write placeholder `src/game.js`** — `initScene(canvas)`, `buildPlane()`, `animate(dt)` loop; `window.__game = { start }`.

- [ ] **Step 5: Write `src/main.js`** — `window.__game.start()` on load.

- [ ] **Step 6: Write `tests/smoke.test.js`** — asserts `vendor/three.min.js` exists and contains `THREE`, and that `src/main.js` exists. (Browser rendering verified manually in Task 8.)

- [ ] **Step 7: Run tests** — `npm test` → PASS.

- [ ] **Step 8: Commit** — `git add -A && git commit -m "feat: scaffold flight simulator"`

---

### Task 2: Pure plane physics (TDD)

**Files:**
- Create: `src/logic/physics.js`
- Test: `tests/physics.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `createPlane(opts?) -> PlaneState` — `{ pos:{x,y,z}, heading, pitch, roll, speed }`, defaults `pos {0,150,0}`, `heading 0`, `pitch 0`, `roll 0`, `speed 60`.
  - `updatePlane(state, controls, dt) -> PlaneState` — `controls = { pitch: -1..1, roll: -1..1 }`; mutates-and-returns `state`.
  - Constants: `CRUISE_SPEED=60`, `PITCH_TARGET=0.45`, `ROLL_TARGET=0.55`, `PITCH_RATE=0.8`, `ROLL_RATE=1.0`, `TURN_RATE=0.55`, `APPROACH=3.0` (1/s), `MIN_ALTITUDE=1`.

- [ ] **Step 1: Write failing tests** — `tests/physics.test.js`:
  - `updatePlane` with `roll: 1` increases `heading` (yaw) over time.
  - `updatePlane` with `pitch: 1` increases `pos.y` over time; `pitch: -1` decreases it (clamped at `MIN_ALTITUDE`).
  - `state.speed` stays `CRUISE_SPEED` (no fuel limit).
  - `pitch`/`roll` approach their targets smoothly (never exceed target; monotonic).
  - `pos.x/pos.z` advance along heading at `speed`.
  - `createPlane()` returns a state with all fields.

- [ ] **Step 2: Run tests, verify FAIL** — `node --test tests/physics.test.js`

- [ ] **Step 3: Implement `src/logic/physics.js`**

Approach: approach-to-target with `rate = APPROACH * dt`; `heading += roll * TURN_RATE * dt`; `pos.y += pitch * speed * 0.5 * dt` (vertical speed); `pos.x += sin(heading) * speed * dt`; `pos.z += cos(heading) * speed * dt`; clamp `pos.y >= MIN_ALTITUDE`; `speed` unchanged.

- [ ] **Step 4: Run tests, verify PASS**

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: add plane physics"`

---

### Task 3: Pure terrain logic (TDD)

**Files:**
- Create: `src/logic/terrain.js`
- Test: `tests/terrain.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `FIELD_SIZE = 120` (m), `CHUNK_FIELDS = 16`, `CHUNK_COUNT = 3` (chunks per side, 3×3 grid)
  - `fieldColor(ix, iz) -> '#rrggbb'` — deterministic from coords via a hash; palette of crop colors.
  - `chunkOrigin(pos) -> { ix, iz }` — the chunk index containing `pos` (integer division by `CHUNK_FIELDS * FIELD_SIZE`).
  - `visibleChunks(pos) -> [{ ix, iz }]` — the `CHUNK_COUNT × CHUNK_COUNT` chunk indices centered on `chunkOrigin(pos)`.
  - `chunkFieldCount() -> CHUNK_FIELDS * CHUNK_FIELDS`.

- [ ] **Step 1: Write failing tests** — deterministic color for same `(ix, iz)`; different coords → different colors (at least one of 10 sampled pairs); `visibleChunks` returns 9 entries centered on the containing chunk; `chunkOrigin` of a known position returns the expected chunk index.

- [ ] **Step 2: Run tests, verify FAIL**

- [ ] **Step 3: Implement `src/logic/terrain.js`**

Approach: hash `ix*73856093 ^ iz*19349663` → index into a fixed palette (greens, yellows, browns, oranges, tans); `chunkOrigin` = `Math.floor(pos.x / (CHUNK_FIELDS*FIELD_SIZE))`; `visibleChunks` = offsets `-1..1` around containing chunk.

- [ ] **Step 4: Run tests, verify PASS**

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: add terrain logic"`

---

### Task 4: Pure ring logic (TDD)

**Files:**
- Create: `src/logic/rings.js`
- Test: `tests/rings.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `RING_RADIUS = 18` (m), `RING_THICKNESS = 1.5`, `BASE_POINTS = 100`, `STREAK_BONUS = 25`
  - `createRing(id, center, heading) -> Ring` — `{ id, center:{x,y,z}, heading, radius, passed:false }`.
  - `generateNextRing(prev, rng) -> Ring` — next ring ~300m ahead, altitude 80–220m, lateral offset ±120m, gentle heading change; `rng() -> 0..1`.
  - `checkRingPass(prevPos, currPos, ring) -> boolean` — true if the plane crossed the ring's plane (signed distance along ring normal flipped + to −) and the crossing point was within `radius` of the center.
  - `ringScore(streak) -> number` — `BASE_POINTS + STREAK_BONUS * streak`.
  - `RingState` helpers: `createRingSet()`, `advanceRing(set, rng)` — replaces the passed ring with a fresh one ahead.

- [ ] **Step 1: Write failing tests** — `generateNextRing` produces a ring ahead of `prev` (dot product of delta with prev heading > 0); `checkRingPass` true for a plane crossing center, false for a plane crossing off-center, false for a plane that never crosses; `ringScore` increases with streak; `createRingSet` starts with one ring.

- [ ] **Step 2: Run tests, verify FAIL**

- [ ] **Step 3: Implement `src/logic/rings.js`**

Approach: ring normal = `(sin(heading), 0, cos(heading))`; signed distance = `dot(pos - center, normal)`; crossing when `prev > 0 && curr <= 0` (or vice versa); crossing point = lerp along the segment; score = base + bonus × streak.

- [ ] **Step 4: Run tests, verify PASS**

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: add ring logic"`

---

### Task 5: Pure input logic (TDD)

**Files:**
- Create: `src/logic/input.js`
- Test: `tests/input.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `createInputState() -> { keys:{}, pitch:0, roll:0 }`
  - `setKey(state, code, down) -> void` — records `code` (e.g. `KeyW`); recomputes `pitch`/`roll`.
  - `getControls(state) -> { pitch:-1..1, roll:-1..1 }` — `pitch = W?1:0 + S?-1:0`, `roll = D?1:0 + A?-1:0`.

- [ ] **Step 1: Write failing tests** — `setKey(state,'KeyW',true)` → `getControls().pitch === 1`; `KeyA` → roll −1; `KeyD` → roll +1; both pressed cancel out; unknown keys ignored.

- [ ] **Step 2: Run tests, verify FAIL**

- [ ] **Step 3: Implement `src/logic/input.js`**

- [ ] **Step 4: Run tests, verify PASS**

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: add input logic"`

---

### Task 6: Rendering — scene, terrain, clouds, plane, rings, camera, loop

**Files:**
- Modify: `src/game.js` (full implementation)
- Modify: `src/main.js` (wire `window.__game.start()`)

**Interfaces:**
- Consumes: `physics.js` (`createPlane`, `updatePlane`), `terrain.js` (`fieldColor`, `visibleChunks`, `FIELD_SIZE`, `CHUNK_FIELDS`), `rings.js` (`createRingSet`, `generateNextRing`, `checkRingPass`, `ringScore`), `input.js` (`createInputState`, `setKey`, `getControls`).
- Produces: `window.__game = { start(), state }` — `state` exposes `{ score, ringsPassed, streak, altitude, speed, nextRing, crashed }` for the HUD.

- [ ] **Step 1: Implement `src/game.js`**

Components:
- `initScene(canvas)` — renderer (antialias, `setPixelRatio(min(devicePixelRatio,2))`), scene (fog + background sky color), perspective camera, ambient + directional light.
- `buildPlane()` — low-poly group: fuselage (elongated box), wings (box), tail (box), vertical stabilizer (box); flat-shaded `MeshLambertMaterial`.
- `buildTerrainChunk(ix, iz)` — `BufferGeometry` grid of `CHUNK_FIELDS × CHUNK_FIELDS` quads with per-vertex colors from `fieldColor`; `MeshLambertMaterial({ vertexColors: true })`.
- `buildCloud()` — cluster of 3–5 icosahedrons (detail 0), flat-shaded white, merged into one group.
- `buildRing(ring)` — `TorusGeometry(radius, thickness, 8, 24)`, emissive-ish `MeshLambertMaterial` (bright yellow), oriented to ring heading.
- `updateTerrain()` — recycle chunks: for each `visibleChunks(pos)`, create if missing, remove if not visible.
- `updateClouds()` — maintain ~20 clouds scattered within a 1500m radius of the plane at altitude 150–260m; recycle those too far.
- `updateRings()` — create/remove ring meshes to match the ring set.
- `updateCamera()` — chase cam: behind and slightly above the plane, looking ahead; smooth lerp.
- `loop(dt)` — `updatePlane` → terrain/clouds/rings → collision/scoring → camera → render; `requestAnimationFrame`.
- `window.__game.start()` — init + loop; `window.__game.state` exposed for HUD.

- [ ] **Step 2: Manual smoke** — open `index.html` (via `python3 -m http.server` or `file://`), verify: plane renders, sky/fog, terrain chunks appear, clouds visible, chase camera follows, rings appear ahead. (No browser automation — verify by eye.)

- [ ] **Step 3: Commit** — `git add -A && git commit -m "feat: add 3D rendering and game loop"`

---

### Task 7: HUD + crash/respawn + input wiring

**Files:**
- Create: `src/hud.js`
- Modify: `src/game.js` (crash/respawn, expose state)
- Modify: `src/main.js` (keyboard listeners → `setKey`)
- Modify: `index.html` (HUD markup: score, rings, streak, altitude, speed, next-ring arrow, crash message)

**Interfaces:**
- Consumes: `window.__game.state`.
- Produces: `window.__hud = { update(state) }`.

- [ ] **Step 1: Implement `src/hud.js`** — reads `state`, updates DOM: score, rings passed, streak, altitude, speed, next-ring arrow (CSS rotate toward ring direction relative to heading), crash flash message.

- [ ] **Step 2: Wire crash/respawn** — in `game.js` loop: if `plane.pos.y <= 2`, set `crashed=true`, respawn at `{ x: pos.x, y: 150, z: pos.z }`, heading unchanged, streak reset to 0, `crashed` flag clears after 1.5s. Score kept.

- [ ] **Step 3: Wire keyboard** — `main.js`: `keydown`/`keyup` → `setKey(inputState, e.code, down)`; prevent default on arrows/space.

- [ ] **Step 4: Manual smoke** — verify HUD updates (score increases on ring pass, arrow points toward ring, crash respawns).

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: add HUD, crash/respawn, input wiring"`

---

### Task 8: Final verification

**Files:**
- Modify: `tests/smoke.test.js` (extend to assert all source files exist)

- [ ] **Step 1: Run full test suite** — `npm test` → all PASS.

- [ ] **Step 2: Headless check** — `node --check src/main.js && node --check src/game.js && node --check src/hud.js && node --check src/logic/*.js` → no syntax errors.

- [ ] **Step 3: Manual play** — open `index.html`, fly for ~2 minutes, verify: slow turns, rings score, terrain infinite, clouds, crash/respawn, HUD cue.

- [ ] **Step 4: Write the design doc** — `docs/superpowers/specs/2026-11-29-flight-simulator-design.md` (intent, goals, non-goals, constraints, approaches, decisions).

- [ ] **Step 5: Commit** — `git add -A && git commit -m "docs: add design doc"`

---

## Self-Review Notes

- Spec coverage: low-poly ✓ (Task 6), terrain color-only ✓ (Task 3, 6), rings ✓ (Task 4, 6), score ✓ (Task 4, 6), no fuel ✓ (Task 2), casual ✓ (Task 7), WASD slow turns ✓ (Task 5, 2), clouds ✓ (Task 6), infinite terrain ✓ (Task 3, 6).
- Type consistency: `PlaneState` shape defined in Task 2, used in Task 6. `Ring` shape defined in Task 4, used in Task 6. `visibleChunks`/`fieldColor` defined in Task 3, used in Task 6. `getControls` defined in Task 5, used in Task 6.
- Review focus items: physics feel (Task 2 tests + Task 8 manual), ring fairness (Task 4), terrain infinite (Task 3 + Task 6), crash forgiving (Task 7), HUD cue (Task 7).
