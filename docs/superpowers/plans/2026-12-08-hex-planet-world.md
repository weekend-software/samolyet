# Hex Planet World Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild SAMOLYET so the surface is made of hexagonal tiles and the world is a sphere planet (R=4200 m) the plane can fly all the way around.

**Architecture:** All gameplay moves from flat (x,y,z) to spherical coordinates: plane = unit direction + altitude + parallel-transported forward vector; terrain = Goldberg hex mesh (subdivided icosahedron dual, frequency 20 → 4002 tiles) with adjacency BFS for visibility; rendering merges visible tiles into one geometry over a dark inner sphere. Pure logic stays Three.js-free and unit-tested; `src/game.js` stays the thin Three.js layer.

**Tech Stack:** Vanilla JS (IIFE + globalThis), vendored Three.js, node --test.

**Spec:** `docs/superpowers/specs/2026-12-08-hex-planet-design.md`

## Global Constraints

- Planet radius `R = 4200` m; Goldberg frequency `f = 20` → `10f²+2 = 4002` tiles (12 pentagons, rest hexagons); hex width ≈127 m.
- All physics/scoring constants from the flat version are preserved verbatim (speeds 30/60/330, TURN_RATE 0.55, CLIMB_FACTOR 0.8, fatigue 120 s, ring scores, streak rules, autopilot phase timings).
- No new dependencies; no build step; `index.html` must keep working by file:// open.
- Region distribution: <20 sea, <40 city, <55 village, else field (hash of coarse 3D cell, K=4).
- Every task ends with `node --test` green and a commit.

## Review Focus

- Flying straight (roll=0) must trace a great circle and return to the start after one circumference — pinned by the circumnavigation test in Task 3.
- Pole crossing must not produce NaN (frame fallback in `Sphere.frame`, transport-based movement) — pinned in Task 2.
- Rolling must turn the right way (A left / D right, matching the flat game's compass) — pinned in Task 3.
- Rings must remain reachable by the autopilot on the sphere (approach point + normal alignment) — pinned by the integration test in Task 8.
- Terrain visibility must not leak tiles or pop them at the view-radius boundary while climbing — view radius adapts to altitude; rebuild throttled by tile change — pinned in Task 9 review.

---

### Task 1: Design doc + plan (done with this commit)

**Files:**
- Create: `docs/superpowers/specs/2026-12-08-hex-planet-design.md`
- Create: `docs/superpowers/plans/2026-12-08-hex-planet-world.md`

### Task 2: Sphere math module

**Files:**
- Create: `src/logic/sphere.js`
- Test: `tests/sphere.test.js`

**Interfaces:**
- Produces `globalThis.Sphere` with:
  - `RADIUS = 4200`
  - Vector ops on plain `{x,y,z}`: `add, sub, scale, dot, cross, len, dist, normalize, lerp`
  - `rotateAround(axis, v, angle)` — Rodrigues, axis unit
  - `frame(dir)` → `{up, north, east}`; north = projection of world Ŷ, fallback Ŷ→X̂ when `|Ŷ·up| > 0.9999`; `east = cross(up, north)`
  - `tangentForward(dir, heading)` → `north·cos h + east·sin h`
  - `headingFromFwd(dir, fwd)` → `atan2(fwd·east, fwd·north)`
  - `turnFwd(dir, fwd, delta)` — rotates fwd around dir by delta (heading += delta equivalence)
  - `moveAlong(dir, fwd, angle)` — rotates dir around `cross(dir, fwd)` by angle (great-circle step)
  - `parallelTransport(dirOld, fwd, dirNew)` — removes dirNew component, normalizes
  - `angleBetween(a, b)`, `signedAngleAround(axis, a, b)` (radians; positive = b toward `axis×a` side... precisely `atan2(dot(cross(a,b),axis), dot(a,b))`)
  - `projectTangent(dir, v)` → `v - dir·dot(v,dir)`
  - `randomTangent(dir, rng)`
  - `posAt(dir, alt)` → `dir·(RADIUS+alt)`
  - `dirAtArc(dir, fwd, distM)` → `moveAlong(dir, fwd, distM/RADIUS)`
  - `horizonArc(alt)` → `RADIUS·acos(RADIUS/(RADIUS+alt))`
  - `normalizeAngle(a)` → radians in (-π, π]

- [ ] **Step 1: Write failing tests** — rotation preserves length & orthogonality; `moveAlong(dir, fwd, θ)` moves dir by arc θ (angleBetween(start, end) ≈ θ, stays ⊥ to nothing... dir stays unit); straight-line great circle returns to start after 2π; `frame` at poles returns finite orthonormal basis; `tangentForward`/`headingFromFwd` round-trip; `turnFwd(dir,fwd,δ)` equals `tangentForward(dir, h+δ)`; `signedAngleAround` sign convention; `posAt` radius; `horizonArc(150)` ≈ 1122 m (±5).
- [ ] **Step 2: Run** `node --test tests/sphere.test.js` → FAIL (module missing).
- [ ] **Step 3: Implement** `src/logic/sphere.js` (IIFE, globalThis).
- [ ] **Step 4: Pass** → commit `feat: add sphere math module`.

### Task 3: Spherical plane physics

**Files:**
- Modify (rewrite): `src/logic/physics.js`
- Test: `tests/physics.test.js`, `tests/physics-types.test.js`

**Interfaces:**
- Plane state: `{ dir (unit), alt, fwd (unit tangent), heading (derived, rad), pitch, roll, speed, type, maxSpeed, maneuver, accel, fallSpeed }`.
- `createPlane(opts)`: opts `{dir?, alt?=150, heading?=0, pitch?, roll?, speed?=CRUISE, type?='jet', maxSpeed?}`; fwd derived from dir+heading; default dir `{x:0,y:0,z:1}`.
- `updatePlane(state, controls, dt)`: same speed/pitch/roll approach rules as flat version; turn: `fwd = turnFwd(dir, fwd, roll·TURN_RATE·maneuver·dt)`; move: `θ = speed·dt/(RADIUS+alt)`, `dir = moveAlong(dir, fwd, θ)`, `fwd = parallelTransport(oldDir, fwd, newDir)`; climb `alt += pitch·speed·CLIMB_FACTOR·maneuver·dt`; slow-drop below SLOW_SPEED; freeFall; clamp `alt ≥ MIN_ALTITUDE`; `heading = headingFromFwd(dir, fwd)` at end.
- `posOf(state)` → `Sphere.posAt(dir, alt)`.
- All exported constants unchanged.

- [ ] **Step 1: Rewrite tests** — port every flat test: roll:1 increases heading; pitch ±1 changes alt; alt clamp; all speed rules (cruise fallback, min hold, max clamp, ~60 s to max, f(speed), speedTarget); slow drop rules; **new:** `posOf` radius = RADIUS+alt; moving straight preserves `|dir|=1` and traces arc ≈ speed·dt/RADIUS; **circumnavigation:** speed 330, zero controls, T=2πR/330 s at dt=0.05 → angleBetween(final dir, start dir) < 0.02 rad; roll:-1 (D) decreases heading; biplane turns faster; pole crossing (start at north pole dir Ŷ, fly straight 30 s) stays finite.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** spherical physics.
- [ ] **Step 4: Pass** (`node --test tests/physics.test.js tests/physics-types.test.js`) → commit `feat: spherical plane physics with great-circle movement`.

### Task 4: Planet hex-tile terrain

**Files:**
- Modify (rewrite): `src/logic/terrain.js`
- Test: `tests/terrain.test.js`

**Interfaces:**
- Builds the Goldberg mesh at load: icosahedron (vertices (0,±1,±φ)... normalized; faces found by minimum-distance edge triples), subdivide each face f=20 with per-edge point cache, dualise: tile per mesh vertex (dir = vertex, rim = adjacent face centroids sorted around the vertex, winding fixed outward), adjacency from mesh edges.
- `globalThis.Terrain`:
  - `PLANET_RADIUS` (= Sphere.RADIUS), `FREQUENCY = 20`, `TILE_COUNT = 4002`, `INSET = 0.05`
  - `tiles`: `[{ id, dir, verts: number[6][3]... (unit dirs, CCW outward), neighbors: [id], region, color }]`
  - `tileColor(tile)` → hex string: sea `#1d6fa5`, city `#3a3f4a`, village `#8a6a4a`, field → PALETTE[hash(id) % 12] (palette unchanged)
  - `regionOfDir(dir)` → 'sea'|'city'|'village'|'field' via `hash3(floor((x+1)·2), floor((y+1)·2), floor((z+1)·2)) % 100` (K=4)
  - `nearestTile(dir)` → tile with max dot (linear scan)
  - `visibleTiles(dir, maxArcM)` → BFS over neighbors, tile included if `Sphere.angleBetween(tile.dir, dir)·R ≤ maxArcM + 150` (tile radius slack); sorted by id
  - `cityBuildings(tileId)` → 2–4 `{e, n, w, d, h, yaw}` (e/n tangent metres within ±45, w 8–28, d 8–26, h 15–100)
  - `villageHouses(tileId)` → 0–2 `{e, n, w, d, h, yaw}` (w/d 6–14, h 5–11)
  - `tileRadiusM()` → approx hex circumradius ≈ 146/2... export `TILE_WIDTH_M ≈ 127` for consumers
- [ ] **Step 1: Write failing tests** — TILE_COUNT = 4002; exactly 12 tiles with 5 neighbors, all others 6; adjacency symmetric (a∈neighbors(b) ⇔ b∈neighbors(a)); every dir unit-length; regions deterministic + distribution within ±8% of 20/20/15/45 over all tiles; tileColor matches `/^#[0-9a-f]{6}$/i` and sea/city/village map to fixed colours; `nearestTile(tile.dir).id === tile.id` for 20 sampled tiles; `visibleTiles(START, 2000)` contains nearestTile, every tile within 2000+150+ε arc, count between 100 and 900; buildings/houses deterministic, within bounds, counts in range; mesh build < 2 s.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** terrain.js.
- [ ] **Step 4: Pass** → commit `feat: Goldberg hex-planet terrain module`.

### Task 5: Spherical rings

**Files:**
- Modify (rewrite): `src/logic/rings.js`
- Test: `tests/rings.test.js`

**Interfaces:**
- Ring: `{ id, dir (unit), alt, normal (unit tangent), center (3D = posAt), radius: RING_RADIUS, passed }`.
- `createRing(id, dir, alt, normal)`; `ringCenter(ring)` = center.
- `generateNextRing(prev, rng)`: heading jitter ±0.3 rad around prev.normal (rotated about prev.dir); distance 400+rng·200; lateral ±120; alt 80+rng·140; walks great circles via Sphere helpers; normal parallel-transported; id = prev.id+1.
- `checkRingPass(prevPos3, currPos3, ring)`: 3D signed distance along normal, plane crossing lerp, dist < radius.
- `bearingTo(ring, pos3, dir, fwd)` → degrees; tangent-project ring direction at pos, `signedAngleAround(dir, fwd, t)·180/π`; positive = ring toward `dir×fwd` side (matches flat +x-with-heading-0 convention).
- `createRingSet(startDir, startAlt, heading)`: first ring 300 m ahead along `tangentForward(startDir, heading)`, same alt.
- `advanceRing(set, rng)` unchanged pattern. Scoring functions untouched.

- [ ] **Step 1: Rewrite tests** — port all: fields; next ring ahead (dot of chord with prev normal > 0) and arc distance ≥ 400; pass through center true; off-center (100 m) false; never-cross false; radius-edge false; bearingTo 0 ahead / positive E-side / negative W-side / heading offset flips sign; createRingSet/advanceRing; all scoring tests copied verbatim.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Pass** → commit `feat: spherical ring route and collision`.

### Task 6: Spherical autopilot

**Files:**
- Modify (rewrite): `src/logic/autopilot.js`
- Test: `tests/autopilot.test.js`, `tests/autopilot-types.test.js`

**Interfaces:**
- Same exported constants & state machine. State adds `turnStartFwd {x,y,z}` (replaces turnStartHeading).
- `signedDistance(ring, pos3)` = dot(pos3−center, normal).
- `approachPoint(ring)` = center − normal·APPROACH_DIST (3D).
- Fly phase: bearing error = `signedAngleAround(plane.dir, plane.fwd, normalize(projectTangent(plane.dir, pt−pos3)))` in degrees; dy = `(len(pt) − RADIUS) − plane.alt`; passedPoint/speed rules unchanged.
- Align phase: error = `signedAngleAround(plane.dir, plane.fwd, ring.normal)` degrees; roll = fullIntensity(errDeg, deadzone) (positive = turn left = A); pitch from dy; speedTargetFor unchanged.
- Turn phases: complete when `dot(fwd, turnStartFwd) ≤ cos(π − TURN_TOLERANCE)` or MAX_TURN_SECONDS.
- `update(state, plane, ring, dt)` — plane now spherical (`plane.dir/alt/fwd/pos` via `Physics.posOf`... plane passed in carries `pos3`? **Decision:** autopilot computes pos3 = Sphere.posAt(plane.dir, plane.alt) itself).

- [ ] **Step 1: Port tests** — read current `tests/autopilot.test.js` + `tests/autopilot-types.test.js`, rebuild fixtures with Sphere helpers (plane at dir/alt/heading, ring via createRing), keep every behavioural assertion (phase transitions, full-intensity steering, speed holds, miss recovery timing, type profiles).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Pass** → commit `feat: spherical autopilot steering`.

### Task 7: Ambient life on the planet (birds, ships, storms, traffic)

**Files:**
- Modify (rewrite): `src/logic/birds.js`, `src/logic/ships.js`, `src/logic/storms.js`, `src/logic/traffic.js`
- Test: `tests/birds.test.js`, `tests/ships.test.js`, `tests/storms.test.js`, `tests/traffic.test.js`

**Interfaces:**
- Birds: `flockForTile(tileId)` → `{ center: {e,n,alt}, birds: [{e,n,alt,radius,speed,dir,phase,flapSpeed,bobSpeed,bobAmp}] }` (local tangent metres around tile centre, orbit radii 22–70 m); `birdPosition(bird, t)` → `{e, n, alt, heading, flap}` with `heading = atan2(ve, vn)` (local, from north toward east).
- Ships: `shipsForTile(tileId)` → 0–2 ships `{e, n (±45 m, separation ≥ 60), heading, type, colorIndex, bob/roll/pitch params, phase}`.
- Storms: cell `{ id, dir (unit), radius (300–520), strength, life, maxLife, age }`; `spawnCell(rng, planeDir)` at arc 150–900 m via random tangent; `update(state, dt, rng, planeDir)` lifecycle unchanged (static cells).
- Traffic: `nearestCityDistance(planeDir)` → min arc distance (m) to a city tile within `visibleTiles(planeDir, 1400)`, Infinity if none; `hornVolume`/`getHornInterval` unchanged.

- [ ] **Step 1: Port tests** (determinism, bounds, counts, spawn-distance via arc, pruning, cap; traffic: plane at a city tile dir → distance ≈ 0).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Pass** → commit `feat: planet-scale birds, ships, storms, traffic`.

### Task 8: Integration — fly around the world

**Files:**
- Create: `tests/planet-world.test.js`

**Interfaces:** Consumes Tasks 2–7.

- [ ] **Step 1: Write failing tests**:
  - circumnavigation at cruise speed returns near start (already in physics, repeat here through the full stack with rings generated along the way: 40 `generateNextRing` steps stay finite, each ≥400 m arc from previous, altitudes in [80,220]).
  - autopilot collects rings: start plane at START_DIR/150 m, `createRingSet`, run the game loop rule (Autopilot.update → Physics.updatePlane → checkRingPass → advanceRing) at dt=0.05 for up to 240 simulated seconds → at least 3 rings passed.
- [ ] **Step 2: Run** → FAIL. **Step 3: fix whatever surfaces.** **Step 4: Pass** → commit `test: planet-world integration (circumnavigation + autopilot ring run)`.

### Task 9: Rendering layer — hex planet scene

**Files:**
- Modify (rewrite parts of): `src/game.js`
- Modify: `src/hud.js` (nextRing.alt), `index.html` (script order: sphere.js after vendor; ships.js already present)
- Test: `tests/smoke.test.js` (file list + order incl. sphere.js, ships.js)

**Interfaces / rendering decisions:**
- Scene: inner sphere `SphereGeometry(RADIUS−6, 64, 48)` colour `0x141d2e`; sky/fog `0x87b5e0`, fog (350, 3200); camera far 12000; sun follows player: `dir.position = pos3 + (500, 1100, 250)`.
- Terrain: one merged mesh rebuilt when the plane's current tile or view radius changes: per visible tile an indexed fan (centre vertex + 6 rim vertices inset `INSET` toward centre, all at radius RADIUS), vertex colours = tile color, `computeVertexNormals`. View radius `D = clamp(horizonArc(alt) + 900, 2200, 5400)`.
- Per-tile props: city/village buildings & houses, sea ships, sea gull flocks — groups placed via `Sphere.frame(tile.dir)` (e/n offsets), oriented `setFromUnitVectors(Ŷ, radial)` + local yaw; added/removed with the visible set; ship rocking & gull flap animations unchanged in local space.
- Storms: group at `posAt(cell.dir, 0)` oriented radially; cloud/rain/bolt local-space code unchanged (rain resets y<0→170 local).
- Clouds: scattered on tangents around the plane at arc 200–1800 m, alt 150–260 above surface; removed beyond arc 2000 m; no drift.
- Rings/guide rings: position = ring.center; quaternion `setFromUnitVectors(Ẑ, ring.normal)`; guide rings along normal.
- Particles: tail = pos3 − fwd·5, 3D velocities.
- Camera: `camera.up = radial up`; pos lerp to `pos3 − fwd·28 + up·11`; lookAt `pos3 + fwd·40`; shake unchanged.
- U-turn: incrementally rotate fwd around dir by `π·dease`, move along fwd, roll visual `sin(πe)·0.9`, pitch 0.
- Crash: `alt ≤ 2` → respawn keeps dir/fwd, alt=150, pitch=roll=fallSpeed=0.
- Loop: pos3 before/after update for ring pass; `state.altitude = plane.alt`; `state.heading = plane.heading`; `state.arrowAngle = Rings.bearingTo(ring, pos3, plane.dir, plane.fwd)`; HUD next-ring marker uses `nextRing.alt`.
- Menu: terrain+clouds built once around START_DIR; camera at `posAt(START_DIR, 180)` looking ~800 m north along the surface (shows the curved hex horizon); demo planes fly great circles, respawn when arc > 2600 m from START_DIR.
- START_DIR = `Sphere.normalize({x: 0.35, y: 0.9, z: 0.25})`.

- [ ] **Step 1: Update smoke test** (order list) → FAIL → fix index.html.
- [ ] **Step 2: Rewrite game.js rendering/loop sections** (plane models, HUD DOM, audio, input untouched).
- [ ] **Step 3: `node --test` green** → manual review pass of game.js for leftover flat-coordinate usage (`grep -n "pos\.x\|pos\.z\|\.pos\.y" src/game.js` should only show 3D-vector uses).
- [ ] **Step 4: Commit** `feat: render hex planet world (spherical scene, merged hex tiles)`.

### Task 10: Docs + final verification

**Files:**
- Modify: `README.md`, `TODO.md`

- [ ] **Step 1:** README: describe hex planet, circumnavigation, updated file list (sphere.js), controls unchanged. TODO: add completed section.
- [ ] **Step 2:** Full `npm test`; `git status` clean; commit `docs: hex planet world README/TODO`.
- [ ] **Step 3:** Report readiness to the user (how to run: open index.html or `python3 -m http.server`).
