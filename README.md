# Flight Simulator

A casual HTML5 3D arcade flight simulator. Pilot a low-poly plane over an endless patchwork of colored farm fields, threading rings for points. No fuel limit — just score-chasing with slow, deliberate turns. Your pilot gets tired over time (~2 minutes to exhaust): below 25% they start yawning, and at 0% you lose control and fall out of the sky until you respawn. A smooth engine hum follows your speed.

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

The multiplier shown on the GPS device in the HUD reflects your current speed — it is what a ring pass right now would earn.

## Development

```bash
npm test   # runs the pure-logic unit tests (node --test)
```

Pure logic modules (`src/logic/*.js`) are Three.js-free and unit-tested. The rendering layer (`src/game.js`) is thin Three.js. Three.js is vendored locally (`vendor/three.min.js`).

## Files

- `index.html` — entry page
- `src/main.js` — entry point + keyboard wiring
- `src/game.js` — Three.js scene, camera, loop, crash/respawn
- `src/hud.js` — DOM HUD (GPS device, altimeter, compass, speedometer, FPS)
- `src/logic/physics.js` — plane physics (pure)
- `src/logic/terrain.js` — crop-field color/chunk math (pure)
- `src/logic/rings.js` — ring route/collision/scoring (pure)
- `src/logic/input.js` — keyboard state (pure)
- `src/logic/autopilot.js` — autopilot state machine (pure); 100% steering toward the next ring, 60 m/s hold, ring-miss recovery
- `src/logic/fatigue.js` — pilot stamina depletion + pass-out thresholds (pure)
- `src/logic/birds.js` — deterministic seagull flocks over sea chunks (pure)
- `src/audio.js` — Web Audio engine hum, yawn and seagull SFX
