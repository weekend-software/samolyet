# Flight Simulator — Design

**Date:** 2026-11-29
**Status:** Implemented

## Intent

A casual HTML5 3D arcade flight simulator. You pilot a low-poly plane over an endless patchwork of colored farm fields, threading rings for points. No fuel limit, no game-over — just score-chasing with deliberate, slow turns so you plan your route rather than react to reflexes.

## Goals

- Low-poly, flat-shaded 3D graphics with no textures.
- Infinite square crop fields displayed by color only (flat, no height variation).
- Route points are rings to fly through; passing through scores points.
- Casual gaming experience; no fuel limit.
- WASD controls with slow turns (plan, don't reflex).
- Clouds in the sky.
- No build step; open `index.html` to play.

## Non-goals / Anti-goals

- No fuel, no game-over screen, no realistic flight physics.
- No textures, no realistic materials, no complex terrain height.
- No multiplayer, no leaderboard, no online features.
- No build step, no npm dependencies (Three.js vendored locally).

## Constraints

- Three.js vendored locally (`vendor/three.min.js`, r128) so the page works offline and from `file://`.
- Pure logic modules (physics, terrain, rings, input) must not import Three.js, so they run under `node --test`.
- No browser automation; 3D rendering verified by eye.

## Approaches

1. **Three.js (chosen)** — single-page app, no build step, vendored locally. Great fit for low-poly; easy to tune arcade feel.
2. **Babylon.js** — heavier, more batteries-included; overkill for an arcade game.
3. **Vanilla WebGL** — zero dependencies but hand-rolled plumbing; slower to get right.

## Decisions

- **Controls:** W = nose down, S = nose up, A = seek left, D = seek right (slow, smooth turns). Constant cruise speed (60 m/s).
- **Physics:** approach-to-target for pitch/roll (rate 3.0/s); yaw rate = roll × 0.55 rad/s; vertical speed = pitch × speed × 0.5; clamp altitude ≥ 1m.
- **Terrain:** 120m square fields, 16×16 per chunk, 3×3 chunk grid around the plane, recycled as the plane moves. Colors from a fixed palette via a deterministic hash of (ix, iz).
- **Rings:** torus (radius 18m, thickness 1.5m), bright yellow, oriented to ring heading. Route generated ahead of the plane (~300m, altitude 80–220m, lateral offset ±120m, gentle heading change). Passing through scores `100 + 25 × streak`.
- **Scoring:** base 100 points per ring, +25 per streak level. Streak resets on crash.
- **Crash:** hitting the ground (altitude ≤ 2m) respawns the plane at 150m altitude with score kept, streak reset to 0. Crash flag clears after 1.5s.
- **Clouds:** ~20 low-poly icosahedron clusters scattered within 1800m of the plane at altitude 150–260m, recycled when too far.
- **HUD:** score, rings passed, streak, altitude, speed, next-ring direction arrow, crash flash message.
- **Camera:** chase cam behind and slightly above the plane, looking ahead; smooth lerp.

## What's left to the builder

- Visual polish (plane shape, cloud shape, ring glow) — tunable in `game.js`.
- Balancing (speed, turn rates, ring distance, scoring) — tunable in the logic modules.
