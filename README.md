# Flight Simulator

A casual HTML5 3D arcade flight simulator on a **tiny spherical planet**. The world is a Goldberg-style hex mesh: 4002 surface tiles (hexagons with 12 pentagons at the icosahedron corners), ~250 m across, forming a planet with a 4.2 km radius and a ~26.4 km circumference — small enough to **fly around the world in a few minutes**. Terrain is a patchwork of colored fields, seas with ships and gulls, cities and villages. Thread rings for points; the ring route wraps around the sphere, so you can circumnavigate. No fuel limit — just score-chasing with slow, deliberate turns. Your pilot gets tired over time (~2 minutes to exhaust): below 25% they start yawning, and at 0% you lose control and fall out of the sky until you respawn. A smooth engine hum follows your speed.

Flying "straight" traces a great circle: keep the nose steady and you will return to your starting point after one circumference. All motion is spherical — position is a direction on the sphere plus altitude, forward is parallel-transported along the path, and the camera's up vector always points radially outward. The sky carries a warm strong **sun** on one side and a cool weak **moon** on the other; both are anchored above the local horizon everywhere on the planet, and the clouds are lit by them. Clouds never pop into view: they only emerge from the fog / over the curved horizon and fade out deep behind the plane.

## Play

Open `index.html` in a browser (no server, no build step). Or serve the folder:

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080

## Controls

- **W** — nose down
- **S** — nose up
- **A** — seek left
- **D** — seek right
- **I** — increase speed (max 330 m/s; gain is f(speed): easy at low speeds, slow near the max, ~1 minute to reach the max)
- **K** — decrease speed (min 30 m/s)
- **Y** — toggle autopilot (on by default). Disables on any control key. Holds 120 m/s while the course is already aligned, drops back to 60 m/s while correcting, flies to a point 50 m before the ring (full-intensity corrections, never decaying), then nudges to enter the ring perpendicular to its plane (heading aligned with the ring normal). If the approach point is missed it keeps trying to hit the ring the same way. If a ring is missed, it flies straight for 5s, makes a wide 180° turn, flies ≥10s on the correct side, then a second 180° turn to aim at the ring.
- **Arrow keys / Space** — prevented from scrolling the page

Flying slower than 60 m/s slowly drops altitude. Flying faster than 120 m/s adds increasing screen shake.

## How it scores

Fly through a yellow ring to score points: (100 base + 25 per streak level) × speed multiplier × streak multiplier. Streak resets if you miss a ring or crash (hit the ground). Score is kept across crashes.

**Streak multiplier** — +8% per ring in the current streak (1.08, 1.16, …), capped at x5 for a perfect 50-ring run, applied on top of the speed multiplier.

Speed multipliers (linear between anchors, clamped at the ends):

| Speed | Multiplier |
|-------|-----------|
| 30 m/s | ×0.2 (20%) |
| 60 m/s | ×1.0 (100%) |
| 300 m/s | ×5.0 (500%) |
| 330 m/s | ×10.0 (1000%) |

The multiplier shown on the tablet in the HUD reflects your current speed — it is what a ring pass right now would earn.

## Development

```bash
npm test   # runs the pure-logic unit tests (node --test)
```

Pure logic modules (`src/logic/*.js`) are Three.js-free and unit-tested. The rendering layer (`src/game.js`) is thin Three.js. Three.js is vendored locally (`vendor/three.min.js`).

## Files

- `index.html` — entry page
- `src/main.js` — entry point + keyboard wiring
- `src/game.js` — Three.js scene, camera, loop, crash/respawn (spherical scene: merged hex-tile mesh, radial camera up, tile-local props, sun/moon sky lights, fog-and-horizon cloud field)
- `src/hud.js` — DOM HUD (GPS coords device, score tablet, radio tablet, altimeter, compass, speedometer, FPS)
- `src/logic/sphere.js` — spherical vector math: great circles, parallel transport, tangent frames, horizon distance (pure)
- `src/logic/physics.js` — plane physics on the sphere: direction + altitude state, great-circle motion (pure)
- `src/logic/terrain.js` — Goldberg hex planet: 4002 tiles, regions (sea/city/village/field), buildings (pure)
- `src/logic/rings.js` — ring route/collision/scoring on the sphere (pure)
- `src/logic/input.js` — keyboard state (pure)
- `src/logic/autopilot.js` — autopilot state machine (pure); tangent-plane steering toward the next ring, 60 m/s hold, ring-miss recovery
- `src/logic/fatigue.js` — pilot stamina depletion + pass-out thresholds (pure)
- `src/logic/birds.js` — deterministic seagull flocks over sea tiles (pure)
- `src/logic/ships.js` — deterministic ships parked on sea tiles (pure)
- `src/logic/storms.js` — storm cells anchored to the surface (pure)
- `src/logic/traffic.js` — city horn distance/volume (pure)
- `src/logic/radio.js` — radio communication messages (pure)
- `src/audio.js` — Web Audio engine hum, yawn and seagull SFX
