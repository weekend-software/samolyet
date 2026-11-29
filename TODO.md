# Flight Simulator — TODO

## Completed

- [x] Scaffold + vendored Three.js + smoke test
- [x] Pure plane physics (TDD)
- [x] Pure terrain logic (TDD)
- [x] Pure ring logic (TDD)
- [x] Pure input logic (TDD)
- [x] 3D rendering — scene, terrain, clouds, plane, rings, camera, loop
- [x] HUD + crash/respawn + input wiring
- [x] Final verification + design doc
- [x] Fix: correct controls — W nose down, S nose up, A seek left, D seek right
- [x] Dynamic speed control (Z slow, C fast, fallback to cruise)
- [x] Particles trail, route guide rings, arrow tail
- [x] Fix: arrow direction, reset pitch/roll on crash, boundary semantics

## Pending

- [ ] Increase possible distance for next ring spawn so it would be harder to miss it
- [ ] Increase max climbing rate
- [ ] Do not fallback to default speed from minimal value, only from higher ones
- [ ] Change acceleration from C to I
- [ ] Change decceleration from Z to K
- [ ] Replace altitude value with simple altimeter with W at the top and S at the bottom
- [ ] Replace ring arrow with compass with A and D on the sides, compass also shows N direction arrow and ring arrow, it rotates on seeking maneurs
- [ ] Replace speed value with speedometer with I and K at the sides
- [ ] Replace score, rings and streak with some stylized radio / GPS device
