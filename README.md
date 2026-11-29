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
- **Z** — decrease speed (min 30 m/s)
- **C** — increase speed (max 90 m/s); falls back to 60 m/s when not pressed
- **Arrow keys / Space** — prevented from scrolling the page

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
- `src/hud.js` — DOM HUD
- `src/logic/physics.js` — plane physics (pure)
- `src/logic/terrain.js` — crop-field color/chunk math (pure)
- `src/logic/rings.js` — ring route/collision/scoring (pure)
- `src/logic/input.js` — keyboard state (pure)
