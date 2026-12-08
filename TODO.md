# SAMOLYET - TODO

## Gull fix: no more "lying" gulls at sea-tile centres (2026-12-09)

- [x] Gulls are placed on their orbit the moment they are built (`positionGull` shared by build + per-frame update) — a gull mesh can never sit at the tile centre / water level again
- [x] The menu backdrop animates gulls too (`menuLoop` calls `updateGulls`) — they circle over the sea on the start screen instead of standing frozen
- [x] `start()` removes menu-built gull/ship groups from the scene before clearing the maps — the 496 frozen orphan gulls that used to leak into the game are gone (flying flocks kept)
- [x] Regression guards: `tests/gulls.test.js` (build-time placement, menu animation, orphan cleanup); behavioural repro verified red→green

## Clouds, sun/moon lighting, HUD rework (2026-12-08)

- [x] Clouds no longer appear next to the plane: they spawn only beyond the fog far distance and the curvature horizon (emerge from fog / over the horizon), despawn deep behind the plane; the spawn ring moves out with altitude; menu sky is built once before the first frame
- [x] Warm strong sun + cool weak moon as the only sky lights, anchored to the local geographic frame (azimuth/elevation above the horizon) — clouds are lit consistently in both hemispheres; visible sun/moon glow discs in the sky
- [x] GPS device now shows the plane's sphere coordinates (LAT/LON/ALT via new pure `Sphere.latLonOf`) and sits top-center
- [x] Score, multiplier, top score, rings, streak, distance and flight time moved to a "tablet" device (1 GPS wide, 2 GPS tall) at the top right
- [x] Radio messages moved to a separate persistent tablet at the top left (standby state when idle)

## Camera orbit + planet surface polish (2026-12-08)

- [x] Orbit camera around the plane while holding LMB and dragging (yaw around the radial up + pitch; camera kept above the surface, view centres on the plane as the orbit grows)
- [x] "C" eases the camera back to the default chase view (orbit persists after releasing LMB)
- [x] Hex tiles hug the planet: dark inner sphere raised from R−6 to R−1.5 (96×64 segments) so tiles no longer float above it, seam inset reduced 0.05 → 0.01 so the gaps between tiles shrink ~5x

## Hex planet world (completed 2026-12-08)

- [x] Spherical vector math module (`src/logic/sphere.js`): great circles, parallel transport, tangent frames, horizon arc
- [x] Spherical plane physics: direction + altitude state, `posOf`, great-circle motion, circumnavigation pinned by tests
- [x] Goldberg hex terrain: frequency-20 icosahedron dual (4002 tiles, 12 pentagons), clustered regions (sea/city/village/field), deterministic city/village layouts
- [x] Spherical rings: dir/alt/normal rings, great-circle route generation, 3D plane-crossing pass check
- [x] Spherical autopilot: tangent-plane steering, approach point, 180° recovery turns via vector angles
- [x] Planet-scale ambient life: per-tile gull flocks and ships, storms static on the surface, city horns by great-circle distance
- [x] Integration tests: ring chain bounds, one-lap circumnavigation, autopilot collects rings on the sphere
- [x] Hex planet rendering: merged hex-tile mesh with seams over a dark inner sphere, radial camera up, sun follows the player, tile-local props, spherical U-turn and crash/respawn
- [x] Circumnavigation: fly straight and return to your starting point (~26.4 km circumference)

## Monday night

- [x] Убери моргания и зевания, вместо них плавно затемняй экран с 75% до 25% сил, от 0% затемнения к 75% затемнения
- [x] Убери с высотометра отображение текущей высоты
- [x] Добавь на высотометр белую фиксированную стрелку справа посередине (она и указывает текущую высоту на шкале)
- [x] Добавь в игру генерируемые корабли на воде - 3 модели (сухогруз, пассажирский, прогулочная лодка) и те же возможные цвета, что и у самолёта
- [x] Добавь на GPS пространство для top score - количество очков и стрик. При падении или промахе мимо кольца (второе уже реализовано, а первое проверь и реализуй, если ещё нет) стрик и набранные очки записываются в этот слот (и local storage браузера). При старте игры top score берутся из local storage. Подписывать не надо - просто добавь строкой выше, чем текущие очки.

## First implementation

- [x] Scaffold + vendored Three.js + smoke test
- [x] Pure plane physics (TDD)
- [x] Pure terrain logic (TDD)
- [x] Pure ring logic (TDD)
- [x] Pure input logic (TDD)
- [x] 3D rendering — scene, terrain, clouds, plane, rings, camera, loop
- [x] HUD + crash/respawn + input wiring
- [x] Final verification + design doc
- [x] Fix: correct controls — W nose down, S nose up, A seek left, D seek right
- [x] Dynamic speed control (K slow, I fast, fallback to cruise)
- [x] Particles trail, route guide rings, arrow tail
- [x] Fix: arrow direction, reset pitch/roll on crash, boundary semantics

## Core gameplay fixes

- [x] Increase possible distance for next ring spawn so it would be harder to miss it
- [x] Do not fallback to default speed from minimal value, only from higher ones
- [x] Increase max climbing rate
- [x] Change acceleration button from C to I
- [x] Change decceleration button from Z to K
- [x] Set max speed as 330 m/s (speed gain is f(speed): easy to reach lower values, slower to reach maximum one, target time to reach max value is 1 minute)
- [x] Add increasing screen shaking when flying on higher speeds (from 120 m/s to max)
- [x] Slowly drop altitude when flying slower than 60 m/s (should be significantly lower drop rate than manual altitude gain)
- [x] When on significant range from next ring, turn plane (rate is f(distance)) to correct course
- [x] Do not fallback to normal pitch/yaw when direction changed manually. Only tune to normal values when aircraft is just few degrees away.
- [x] Add near-instant U-turn with proper animation by pressing P button


# Better looking

- [x] Add small FPS counter in right bottom corner
- [x] Increase draw distance
- [x] Increase clouds sizes (up to 3x) and count (2x)
- [x] Replace altitude value with simple altimeter with W at the top and S at the bottom
- [x] Replace ring arrow with compass with A and D on the sides, compass also shows N direction arrow and ring arrow, it rotates on seeking maneurs
- [x] Replace speed value with speedometer with I and K at the sides
- [x] Replace score, rings and streak with some stylized radio / GPS device
- [x] Add "storm" areas with darker clouds, heavy reain and lighning bolts effects
- [x] Add some flying seagulls (with bird screaming sounds) over water blocks
- [x] Add traffic horn signals over city blocks

# Add meta game

- [x] Add start screen with hero "SAMOLYET" title, controls instructions and "start game" binded to "space" button
- [x] Add airplane selections screen with 3 different plane types (personal jet, biplane crop duster, military fighter)
- [x] Add plane color selection on plane selection screen (light blue, dark blue, green, red, orange, purple, yellow)
- [x] Add variable terrain: seas (with animated waves), cities (with dead simple 3d buildings) — waves removed for now
- [x] Add notifications with text "radio communications" (e.g. "AX-512-F, this is radio tower NTK-51, please proceed to closest airport")
- [x] С прохождением каждого кольца добавляется 20% к текущему запасу сил и проигрывается победный звук "динь-дон"

# Pilot fatigue + engine audio

- [x] Right-side "Pilot" stamina bar, depleting fully over 2 minutes
- [x] Right-side "Pilot" stamina bar, depleting fully over 2 minutes; starts full green and drains to red
- [x] Tiered yawning: <=50% every 30s for 2s, <=25% every 15s for 3s, <=10% every 10s for 6s (screen blink + "ehhh" sound)
- [x] Pass-out at 0%: 75% screen dim, loses keyboard control, bleeds to min speed and slow-falls, then respawns with stamina refilled
- [x] Smooth engine hum whose pitch rises with speed and falls when slowing
- [x] Add "mayday" alarm sounds while plane is falling at < 35m/s speeds
- [x] Add "bzzzzt", mumbling sounds and final "bzzt" when new radio comms shows up
