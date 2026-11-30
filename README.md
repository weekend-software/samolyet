# Flight Simulator

A casual HTML5 3D arcade flight simulator. Pilot a low-poly plane over an endless patchwork of colored farm fields, threading rings for points. No fuel limit, no game-over — just score-chasing with slow, deliberate turns.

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
- **Arrow keys / Space** — prevented from scrolling the page

Flying slower than 60 m/s slowly drops altitude. Flying faster than 120 m/s adds increasing screen shake. When the next ring is far away, the plane steers toward it automatically (rate is f(distance)).

## How it scores

Fly through a yellow ring to score points: 100 base + 25 per streak level. Streak resets if you crash (hit the ground). Score is kept across crashes.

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
