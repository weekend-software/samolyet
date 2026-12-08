# Hex Planet World — Design

Date: 2026-12-08
Status: approved by user directive ("не задавай вопросов, выбирай наиболее логичные решения")

## Intent

Transform SAMOLYET from an endless flat patchwork world into:

1. **Hexagonal surface blocks** — every surface tile (field, sea, city base, village base) is a hexagon instead of a square.
2. **A spherical world** — the map is a planet; flying long enough in one direction brings you back to where you started. The curved horizon and the planet's rim are visible in flight.

All existing gameplay is preserved: rings + scoring/streaks, three plane types, autopilot state machine, fatigue/pass-out, storms, gulls over sea, ships, city horns, radio, menus, HUD, crash/respawn, top score.

## Goals / non-goals

- Goals: hex-tiled sphere planet; circumnavigation; same feel and content as the flat version; pure-logic modules stay Three.js-free and unit-tested; `npm test` green.
- Non-goals: real atmospheric/physics simulation, polar navigation realism (compass may swing over a pole — accepted), multiplayer, persistence beyond the existing top-score key.

## Key decisions (made without the user, per directive)

| Decision | Choice | Why |
|---|---|---|
| World model | Full spherical gameplay: plane state is a unit direction + altitude + parallel-transported forward vector | "Fly around the world" must be true in gameplay, not just rendering. Parallel transport makes "straight ahead" a great circle, singularity-free (poles included). |
| Planet | Goldberg-style hex sphere: subdivided icosahedron (frequency f=20), dualised → 4002 tiles (12 pentagons + 4000... precisely 10f²+2 faces), radius R=4200 m | Only known global tessellation of a sphere by (near-)congruent hexagons. f=20/R=4200 gives hex width ≈127 m ≈ current 120 m fields, circumference ≈26.4 km (~80 s at max speed, ~7 min at cruise). Generation is <100 ms. |
| Rendering | Only tiles within a view radius around the plane are drawn (BFS over tile adjacency), merged into one BufferGeometry; a dark solid inner sphere (R−6) shows through the hex seams as "mortar" and occludes tiles past the horizon | Keeps draw calls at ~1 for terrain; gives the hex-map look and a correct horizon on a small planet. View radius adapts to altitude (horizon + margin, clamped 2200–5400 m). |
| Tile look | Flat hexagons on the sphere, inset 5% toward their centre; region colours reuse the current palette (fields), sea/city/village base colours unchanged | Matches the current flat low-poly aesthetic; "blocks" read clearly as hexagons. |
| Regions | Same distribution (20% sea / 20% city / 15% village / 45% field), clustered by hashing a coarse 3D grid cell (K=4, ≈2.1 m km cells) of the tile direction | Preserves the clustered-areas feel of the old 3×3-chunk areas without a chunk grid. |
| Physics constants | All speed/turn/climb/fatigue constants unchanged; only the integration geometry changes (great-circle steps, radial altitude) | Gameplay feel must survive the rewrite; the existing tuning is unit-tested. |
| Rings | Ring = {dir, alt, normal}; generation walks great circles 400–600 m ahead with ±120 m lateral offset; pass detection is a 3D plane crossing | Direct spherical analogue of the current logic; scoring untouched. |
| Autopilot | Same state machine (fly/align/straight/turn-1/return-straight/turn-2); steering uses tangent-plane bearing to the approach point and the 3D angle between plane forward and ring normal | Raw heading differences are meaningless at different points on a sphere; vector steering is position-independent. |
| Ambient life | Gulls orbit sea-tile centres in the local tangent plane; ships rock on sea tiles; storms spawn 150–900 m from the plane on the surface (radius trimmed to 300–520 m for the smaller world); city horn uses arc distance to city tiles | Keeps every feature, rescaled to the planet. |
| Camera | Chase camera with `camera.up` = radial up; sun (directional light) follows the player so lighting is consistent anywhere on the planet | Level-horizon feel like the flat version; no dark side. |
| Crash/respawn | alt ≤ 2 m → crash; respawn keeps the position on the planet, resets alt to 150 m | Same semantics as `pos.y ≤ 2` → y=150. |

## Conventions kept

- IIFE modules attaching to `globalThis`, no build step, Three.js vendored.
- Pure logic in `src/logic/*` (node --test), thin rendering in `src/game.js`.
- New module `src/logic/sphere.js`: unit-sphere math + `RADIUS` constant, loaded right after vendor/three.min.js.
