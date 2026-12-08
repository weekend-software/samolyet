// Three.js rendering layer — draws the scene and wires input -> physics -> scoring.
// Logic modules (Physics, Terrain, Rings, Input) are loaded before this file.
(function () {
  var renderer, scene, camera, planeMesh, plane, inputState, ringSet;
  var terrainChunks = {};
  var clouds = [];
  var ringMeshes = {};
  var guideRingMeshes = [];
  var guideRingId = -1;
  var particles = null;
  var lastTime = 0;
  var fpsFrames = 0;
  var fpsTimer = 0;
  var fps = 60;
  var uTurn = null;
  var pHeld = false;
  var yHeld = false;
  var autopilot = null;       // pure autopilot state (see Autopilot)
  var U_TURN_DURATION = 0.7;
  var fatigue = null;      // Fatigue state { energy, warned }
  var fatigueCurtainTop = null;   // top fatigue curtain element
  var fatigueCurtainBottom = null; // bottom fatigue curtain element
  var gullFlocks = {};     // sea chunk key -> { flock, group, parts }
  var gullTime = 0;        // seconds, drives gull orbits + wing flap
  var shipFlocks = {};     // sea chunk key -> { ships, parts, group, nextSoundSec }
  var shipTime = 0;        // seconds, drives ship rocking
  var nextGullCrySec = 0;  // cooldown between gull cries
  var nextHornSec = 5 + Math.random() * 9;
  var maydayCooldown = 0.0;
  var stormState = null;   // pure storm-cell state (see Storms)
  var stormOverlays = {};  // cell id -> { group, cloudMat, rainPoints, rainPositions, bolt, boltAge, nextLightningAt }
  // start point: center of chunk (0,0) — 8 fields x 120m = 960m, so 480m
  var START = { x: 480, y: 150, z: 480 };
  var screen = 'start'; // 'start' | 'select' | 'game'
  var planeTypes = ['jet', 'biplane', 'fighter'];
  var selectedIndex = 0;
  var selectedType = 'jet';
  var colors = [0x7dd3fc, 0x1e3a8a, 0x22c55e, 0xef4444, 0xf97316, 0xa855f7, 0xfacc15];
  var selectedColorIndex = 3;
  var selectedColor = colors[selectedColorIndex];
  var activeRow = 'planes'; // 'planes' | 'colors'
  var menuAnimId = null;
  var menuPlanes = [];
  var menuTime = 0;
  // Top score (best run), persisted in the browser's localStorage.
  var topScore = { score: 0, streak: 0 };

  function loadTopScore() {
    try {
      var raw = localStorage.getItem('samolyet.topScore');
      if (raw) {
        var parsed = JSON.parse(raw);
        topScore = {
          score: Math.max(0, parseInt(parsed.score, 10) || 0),
          streak: Math.max(0, parseInt(parsed.streak, 10) || 0)
        };
      }
    } catch (e) {
      topScore = { score: 0, streak: 0 };
    }
    if (state) state.topScore = topScore;
  }

  function saveTopScore() {
    try {
      localStorage.setItem('samolyet.topScore', JSON.stringify(topScore));
    } catch (e) { /* storage unavailable — keep in memory */ }
  }

  // Record the current run's score/streak if they beat the stored best.
  // Called when the streak is about to be lost (crash or ring miss).
  function recordTopScore() {
    var changed = false;
    if (state.score > topScore.score) { topScore.score = state.score; changed = true; }
    if (state.streak > topScore.streak) { topScore.streak = state.streak; changed = true; }
    if (changed) {
      state.topScore = topScore;
      saveTopScore();
    }
  }

  var state = {
    score: 0,
    ringsPassed: 0,
    streak: 0,
    altitude: 150,
    speed: 60,
    nextRing: null,
    arrowAngle: 0,
    crashed: false,
    fps: 60,
    fatigue: 100,
    notification: null,
    notificationShowTimer: 0,
    radioTimer: 10,
    autopilotEnabled: true
  };

  function initScene(canvas) {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87b5e0);
    scene.fog = new THREE.Fog(0x87b5e0, 200, 4000);
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 6000);
    camera.position.set(0, 160, -25);
    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    var dir = new THREE.DirectionalLight(0xffffff, 0.9);
    dir.position.set(100, 200, 50);
    scene.add(dir);
    window.addEventListener('resize', function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  function buildPlane(type, color) {
    type = type || 'jet';
    color = color != null ? color : 0xe74c3c;
    var group = new THREE.Group();
    var mat = new THREE.MeshLambertMaterial({ color: color, flatShading: true });
    var dark = new THREE.MeshLambertMaterial({ color: 0x2c3e50, flatShading: true });

    if (type === 'biplane') {
      // antonov an-2 — agricultural crop duster ("corn plane") redrawn from
      // scratch: parasol wing on diagonal struts, radial-engine cowl with a
      // two-blade tractor prop, teardrop wheel spats on fixed gear, and
      // crop-dusting spray booms under the wing
      // accent material is light glass for the cockpit windows
      var accent = new THREE.MeshLambertMaterial({ color: 0xd9e2ec, flatShading: true });

      // fuselage — custom loft: elliptical sections stacked along z, deep cabin
      // blending into a slim tail cone, both ends capped with vertex fans
      var SEGS = 12;
      var sections = [
        [4.70, 0.86, 0.88], [3.60, 1.02, 1.10], [1.80, 1.04, 1.12], [-0.20, 0.98, 1.04],
        [-2.20, 0.84, 0.88], [-3.90, 0.66, 0.70], [-5.20, 0.48, 0.52], [-6.10, 0.30, 0.34]
      ];
      var loftPos = [];
      var loftIdx = [];
      var si, ai, ang, q0, q1;
      for (si = 0; si < sections.length; si++) {
        for (ai = 0; ai < SEGS; ai++) {
          ang = (ai / SEGS) * Math.PI * 2;
          loftPos.push(Math.cos(ang) * sections[si][1], Math.sin(ang) * sections[si][2], sections[si][0]);
        }
      }
      for (si = 0; si < sections.length - 1; si++) {
        for (ai = 0; ai < SEGS; ai++) {
          q0 = si * SEGS + ai;
          q1 = si * SEGS + (ai + 1) % SEGS;
          loftIdx.push(q0, q1 + SEGS, q1);
          loftIdx.push(q0, q0 + SEGS, q1 + SEGS);
        }
      }
      // nose cap: fan from the tip vertex onto the first ring (hidden in the cowl)
      var noseTip = loftPos.length / 3;
      loftPos.push(0, 0, sections[0][0] + 0.15);
      for (ai = 0; ai < SEGS; ai++) {
        loftIdx.push(noseTip, ai, (ai + 1) % SEGS);
      }
      // tail cap: cone from the last ring to an apex aft of it
      var tailRing = (sections.length - 1) * SEGS;
      var tailApex = loftPos.length / 3;
      loftPos.push(0, 0, sections[sections.length - 1][0] - 0.15);
      for (ai = 0; ai < SEGS; ai++) {
        loftIdx.push(tailApex, tailRing + (ai + 1) % SEGS, tailRing + ai);
      }
      var fusGeo = new THREE.BufferGeometry();
      fusGeo.setAttribute('position', new THREE.Float32BufferAttribute(loftPos, 3));
      fusGeo.setIndex(loftIdx);
      fusGeo.computeVertexNormals();
      var fuselage = new THREE.Mesh(fusGeo, mat);
      group.add(fuselage);

      // radial engine cowl + face ring + prop hub + two-blade propeller
      var cowl = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.98, 1.7, 12), mat);
      cowl.rotation.x = Math.PI / 2;
      cowl.position.set(0, 0, 5.0);
      group.add(cowl);
      var cowlRing = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.1, 12), dark);
      cowlRing.rotation.x = Math.PI / 2;
      cowlRing.position.set(0, 0, 5.88);
      group.add(cowlRing);
      var propHub = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.5, 10), dark);
      propHub.rotation.x = Math.PI / 2;
      propHub.position.set(0, 0, 6.1);
      group.add(propHub);
      var bladeV = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.9, 0.13), dark);
      bladeV.position.set(0, 0, 6.15);
      group.add(bladeV);
      var bladeH = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.3, 0.13), dark);
      bladeH.position.set(0, 0, 6.15);
      group.add(bladeH);

      // exhaust stacks off the cowl flanks, angled back and down
      var exhaustGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.1, 8);
      var exhaustL = new THREE.Mesh(exhaustGeo, dark);
      exhaustL.rotation.x = Math.PI / 2 - 0.3;
      exhaustL.position.set(-0.92, -0.3, 4.8);
      group.add(exhaustL);
      var exhaustR = new THREE.Mesh(exhaustGeo, dark);
      exhaustR.rotation.x = Math.PI / 2 - 0.3;
      exhaustR.position.set(0.92, -0.3, 4.8);
      group.add(exhaustR);

      // parasol wing — one extruded oval planform: slight taper, rounded tips
      // (the shape lives in XY and extrudes along +Z, laid flat so shape-y
      // maps to world-z and the thickness drops downward)
      var wingShape = new THREE.Shape();
      wingShape.moveTo(0, 1.3);
      wingShape.lineTo(6.9, 1.12);
      wingShape.quadraticCurveTo(7.75, 0.95, 7.75, 0);
      wingShape.quadraticCurveTo(7.75, -0.95, 6.9, -1.12);
      wingShape.lineTo(0, -1.3);
      wingShape.lineTo(-6.9, -1.12);
      wingShape.quadraticCurveTo(-7.75, -0.95, -7.75, 0);
      wingShape.quadraticCurveTo(-7.75, 0.95, -6.9, 1.12);
      wingShape.lineTo(0, 1.3);
      wingShape.closePath();
      var wing = new THREE.Mesh(
        new THREE.ExtrudeGeometry(wingShape, { depth: 0.3, bevelEnabled: false }), mat);
      wing.rotation.x = Math.PI / 2;
      wing.position.set(0, 1.4, 0.35);
      group.add(wing);

      // wing struts — diagonals from the lower fuselage flanks up to the wing
      var strutGeo = new THREE.BoxGeometry(0.16, 3.25, 0.16);
      var strutL = new THREE.Mesh(strutGeo, dark);
      strutL.position.set(-2.2, 0.275, 0.35);
      strutL.rotation.z = 1.0406;
      group.add(strutL);
      var strutR = new THREE.Mesh(strutGeo, dark);
      strutR.position.set(2.2, 0.275, 0.35);
      strutR.rotation.z = -1.0406;
      group.add(strutR);

      // fixed gear — canted legs, teardrop wheel spats, tires peeking below
      var legGeo = new THREE.BoxGeometry(0.17, 0.85, 0.2);
      var legL = new THREE.Mesh(legGeo, dark);
      legL.position.set(-0.925, -1.0275, 0.55);
      legL.rotation.z = -0.5761;
      group.add(legL);
      var legR = new THREE.Mesh(legGeo, dark);
      legR.position.set(0.925, -1.0275, 0.55);
      legR.rotation.z = 0.5761;
      group.add(legR);
      var spatShape = new THREE.Shape();
      spatShape.moveTo(0.45, 0.5);
      spatShape.quadraticCurveTo(0.92, 0.42, 0.92, 0.02);
      spatShape.quadraticCurveTo(0.92, -0.38, 0.42, -0.5);
      spatShape.lineTo(-0.75, -0.4);
      spatShape.quadraticCurveTo(-1.2, -0.28, -1.2, 0.02);
      spatShape.quadraticCurveTo(-1.2, 0.34, -0.72, 0.44);
      spatShape.lineTo(0.45, 0.5);
      spatShape.closePath();
      var spatGeo = new THREE.ExtrudeGeometry(spatShape, { depth: 0.55, bevelEnabled: false });
      spatGeo.translate(0, 0, -0.275); // center the thickness for strict mirroring
      var spatL = new THREE.Mesh(spatGeo, mat);
      spatL.rotation.y = -Math.PI / 2;
      spatL.position.set(-1.05, -1.85, 0.55);
      group.add(spatL);
      var spatR = new THREE.Mesh(spatGeo, mat);
      spatR.rotation.y = -Math.PI / 2;
      spatR.position.set(1.05, -1.85, 0.55);
      group.add(spatR);
      var tireGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.3, 12);
      var tireL = new THREE.Mesh(tireGeo, dark);
      tireL.rotation.z = Math.PI / 2;
      tireL.position.set(-1.05, -1.97, 0.55);
      group.add(tireL);
      var tireR = new THREE.Mesh(tireGeo, dark);
      tireR.rotation.z = Math.PI / 2;
      tireR.position.set(1.05, -1.97, 0.55);
      group.add(tireR);

      // tail wheel on its own leg under the rear fuselage
      var tailLeg = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.7, 0.15), dark);
      tailLeg.position.set(0, -0.87, -4.75);
      group.add(tailLeg);
      var tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 10), dark);
      tailWheel.rotation.z = Math.PI / 2;
      tailWheel.position.set(0, -1.3, -4.75);
      group.add(tailWheel);

      // horizontal stabilizer — extruded planform with rounded tips at the fin base
      var stabShape = new THREE.Shape();
      stabShape.moveTo(0, 0.875);
      stabShape.lineTo(2.05, 0.78);
      stabShape.quadraticCurveTo(2.45, 0.68, 2.45, 0);
      stabShape.quadraticCurveTo(2.45, -0.68, 2.05, -0.78);
      stabShape.lineTo(0, -0.875);
      stabShape.lineTo(-2.05, -0.78);
      stabShape.quadraticCurveTo(-2.45, -0.68, -2.45, 0);
      stabShape.quadraticCurveTo(-2.45, 0.68, -2.05, 0.78);
      stabShape.lineTo(0, 0.875);
      stabShape.closePath();
      var stab = new THREE.Mesh(
        new THREE.ExtrudeGeometry(stabShape, { depth: 0.22, bevelEnabled: false }), mat);
      stab.rotation.x = Math.PI / 2;
      stab.position.set(0, 0.35, -5.05);
      group.add(stab);

      // fin + rudder — extruded profile with a curved leading edge and rounded top
      var finShape = new THREE.Shape();
      finShape.moveTo(0, 0);
      finShape.quadraticCurveTo(-0.55, 1.6, -1.35, 2.52);
      finShape.quadraticCurveTo(-1.7, 2.95, -2.08, 2.6);
      finShape.lineTo(-2.28, 1.45);
      finShape.quadraticCurveTo(-2.42, 0.62, -2.46, 0);
      finShape.lineTo(0, 0);
      finShape.closePath();
      var fin = new THREE.Mesh(
        new THREE.ExtrudeGeometry(finShape, { depth: 0.22, bevelEnabled: false }), mat);
      fin.rotation.y = -Math.PI / 2;
      fin.position.set(0.11, 0.3, -3.5);
      group.add(fin);

      // cockpit glass — raked windshield + side windows
      var windshield = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.55, 0.55), accent);
      windshield.position.set(0, 0.92, 4.05);
      windshield.rotation.x = -0.3;
      group.add(windshield);
      var winGeo = new THREE.BoxGeometry(0.1, 0.42, 0.75);
      var winL = new THREE.Mesh(winGeo, accent);
      winL.position.set(-0.94, 0.45, 3.3);
      group.add(winL);
      var winR = new THREE.Mesh(winGeo, accent);
      winR.position.set(0.94, 0.45, 3.3);
      group.add(winR);

      // cargo door outline on the left flank (industrial version)
      var door = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 1.35), dark);
      door.position.set(-1.02, 0.05, 1.6);
      group.add(door);

      // crop-dusting spray booms under the wing
      var boomGeo = new THREE.CylinderGeometry(0.07, 0.07, 5.8, 8);
      var boomL = new THREE.Mesh(boomGeo, dark);
      boomL.rotation.z = Math.PI / 2;
      boomL.position.set(-4.15, 1.06, 0.15);
      group.add(boomL);
      var boomR = new THREE.Mesh(boomGeo, dark);
      boomR.rotation.z = Math.PI / 2;
      boomR.position.set(4.15, 1.06, 0.15);
      group.add(boomR);

      // antenna mast ahead of the wing
      var antenna = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, 0.06), dark);
      antenna.position.set(0, 1.3, 2.6);
      group.add(antenna);
    } else if (type === 'fighter') {
      // mig-29 — twin-tail delta fighter redrawn from scratch: lofted
      // fuselage, extruded dogtooth delta wing, canted twin fins, side
      // intakes, twin nozzles with a tail stinger, ventral fins, wingtip
      // launch rails and a long nose pitot probe
      // accent material is light glass for the canopy and headlight
      var accent = new THREE.MeshLambertMaterial({ color: 0xd9e2ec, flatShading: true });

      // fuselage — custom loft: elliptical sections stacked along z, sharp
      // nose taper into a broad mid-body and a boxy engine deck aft, both
      // ends capped with vertex fans
      var SEGS = 12;
      var sections = [
        [6.60, 0.05, 0.05], [5.80, 0.28, 0.30], [4.70, 0.50, 0.56], [3.40, 0.66, 0.74],
        [1.80, 0.78, 0.88], [0.00, 0.82, 0.92], [-1.80, 0.80, 0.88], [-3.40, 0.74, 0.80],
        [-4.80, 0.66, 0.70], [-5.80, 0.60, 0.60], [-6.40, 0.54, 0.50]
      ];
      var loftPos = [];
      var loftIdx = [];
      var si, ai, ang, q0, q1;
      for (si = 0; si < sections.length; si++) {
        for (ai = 0; ai < SEGS; ai++) {
          ang = (ai / SEGS) * Math.PI * 2;
          loftPos.push(Math.cos(ang) * sections[si][1], Math.sin(ang) * sections[si][2], sections[si][0]);
        }
      }
      for (si = 0; si < sections.length - 1; si++) {
        for (ai = 0; ai < SEGS; ai++) {
          q0 = si * SEGS + ai;
          q1 = si * SEGS + (ai + 1) % SEGS;
          loftIdx.push(q0, q1 + SEGS, q1);
          loftIdx.push(q0, q0 + SEGS, q1 + SEGS);
        }
      }
      // nose cap: fan from the tip vertex onto the first ring (faces +z)
      var noseTip = loftPos.length / 3;
      loftPos.push(0, 0, sections[0][0] + 0.12);
      for (ai = 0; ai < SEGS; ai++) {
        loftIdx.push(noseTip, ai, (ai + 1) % SEGS);
      }
      // tail cap: fan from the axis vertex onto the last ring (faces -z)
      var tailRing = (sections.length - 1) * SEGS;
      var tailApex = loftPos.length / 3;
      loftPos.push(0, 0, sections[sections.length - 1][0] - 0.10);
      for (ai = 0; ai < SEGS; ai++) {
        loftIdx.push(tailApex, tailRing + (ai + 1) % SEGS, tailRing + ai);
      }
      var fusGeo = new THREE.BufferGeometry();
      fusGeo.setAttribute('position', new THREE.Float32BufferAttribute(loftPos, 3));
      fusGeo.setIndex(loftIdx);
      fusGeo.computeVertexNormals();
      var fuselage = new THREE.Mesh(fusGeo, mat);
      group.add(fuselage);

      // long nose pitot probe
      var pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6), dark);
      pitot.rotation.x = Math.PI / 2;
      pitot.position.set(0, 0.02, 7.35);
      group.add(pitot);

      // raked windshield + bubble canopy on a dark coaming, dorsal spine aft
      var windshield = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.34, 0.75), accent);
      windshield.position.set(0, 0.66, 4.35);
      windshield.rotation.x = -0.42;
      group.add(windshield);
      var canopy = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.46, 1.70), accent);
      canopy.position.set(0, 0.78, 3.15);
      canopy.rotation.x = -0.10;
      group.add(canopy);
      var coaming = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.18, 2.60), dark);
      coaming.position.set(0, 0.62, 3.30);
      group.add(coaming);
      var spine = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.30, 3.60), dark);
      spine.position.set(0, 0.85, -1.90);
      group.add(spine);

      // delta wing — one extruded planform: dogtooth-notched leading edge,
      // ~41° inboard sweep steepening to ~50° outboard toward clipped tips,
      // shallow trailing edge (shape-y maps to world-z, thickness drops down)
      var wingShape = new THREE.Shape();
      wingShape.moveTo(0.75, 3.05);
      wingShape.lineTo(2.90, 0.55);
      wingShape.lineTo(3.25, 0.95);
      wingShape.lineTo(5.35, -1.90);
      wingShape.lineTo(5.35, -3.05);
      wingShape.lineTo(0.75, -1.39);
      wingShape.lineTo(-0.75, -1.39);
      wingShape.lineTo(-5.35, -3.05);
      wingShape.lineTo(-5.35, -1.90);
      wingShape.lineTo(-3.25, 0.95);
      wingShape.lineTo(-2.90, 0.55);
      wingShape.lineTo(-0.75, 3.05);
      wingShape.closePath();
      var wing = new THREE.Mesh(
        new THREE.ExtrudeGeometry(wingShape, { depth: 0.20, bevelEnabled: false }), mat);
      wing.rotation.x = Math.PI / 2;
      wing.position.set(0, 0.10, 0);
      group.add(wing);

      // side air intakes flanking the lower fuselage: body-colored boxes
      // with dark intake faces set into the lips
      var intakeGeo = new THREE.BoxGeometry(0.46, 0.62, 3.00);
      var intakeFaceGeo = new THREE.BoxGeometry(0.40, 0.52, 0.12);
      var intakeL = new THREE.Mesh(intakeGeo, mat);
      intakeL.position.set(-0.98, -0.28, 1.80);
      group.add(intakeL);
      var intakeFaceL = new THREE.Mesh(intakeFaceGeo, dark);
      intakeFaceL.position.set(-0.98, -0.28, 3.32);
      group.add(intakeFaceL);
      var intakeR = new THREE.Mesh(intakeGeo, mat);
      intakeR.position.set(0.98, -0.28, 1.80);
      group.add(intakeR);
      var intakeFaceR = new THREE.Mesh(intakeFaceGeo, dark);
      intakeFaceR.position.set(0.98, -0.28, 3.32);
      group.add(intakeFaceR);

      // wingtip launch rails for short-range air-to-air missiles
      var railGeo = new THREE.BoxGeometry(0.26, 0.22, 1.50);
      var railL = new THREE.Mesh(railGeo, dark);
      railL.position.set(-5.42, -0.02, -2.48);
      group.add(railL);
      var railR = new THREE.Mesh(railGeo, dark);
      railR.position.set(5.42, -0.02, -2.48);
      group.add(railR);

      // twin vertical tails splayed outward — extruded profiles with the
      // planform mapping baked into the geometry, so one rotation.z cants
      // each fin about its root leading edge
      var finShapeL = new THREE.Shape();
      finShapeL.moveTo(0, -0.35);
      finShapeL.lineTo(-1.50, 1.95);
      finShapeL.lineTo(-2.35, 1.95);
      finShapeL.lineTo(-2.10, -0.35);
      finShapeL.closePath();
      var finGeoL = new THREE.ExtrudeGeometry(finShapeL, { depth: 0.15, bevelEnabled: false });
      finGeoL.rotateY(-Math.PI / 2);
      finGeoL.translate(0.075, 0, 0);
      var finL = new THREE.Mesh(finGeoL, mat);
      finL.position.set(-0.72, 0.30, -3.45);
      finL.rotation.z = 0.26;
      group.add(finL);
      var finShapeR = new THREE.Shape();
      finShapeR.moveTo(0, -0.35);
      finShapeR.lineTo(1.50, 1.95);
      finShapeR.lineTo(2.35, 1.95);
      finShapeR.lineTo(2.10, -0.35);
      finShapeR.closePath();
      var finGeoR = new THREE.ExtrudeGeometry(finShapeR, { depth: 0.15, bevelEnabled: false });
      finGeoR.rotateY(Math.PI / 2);
      finGeoR.translate(-0.075, 0, 0);
      var finR = new THREE.Mesh(finGeoR, mat);
      finR.position.set(0.72, 0.30, -3.45);
      finR.rotation.z = -0.26;
      group.add(finR);

      // horizontal stabilizers — one extruded planform mounted low on the
      // engine deck, moderate sweep meeting the fin roots
      var stabShape = new THREE.Shape();
      stabShape.moveTo(0.55, -3.70);
      stabShape.lineTo(2.45, -4.80);
      stabShape.lineTo(2.45, -5.70);
      stabShape.lineTo(0.55, -5.35);
      stabShape.lineTo(-0.55, -5.35);
      stabShape.lineTo(-2.45, -5.70);
      stabShape.lineTo(-2.45, -4.80);
      stabShape.lineTo(-0.55, -3.70);
      stabShape.closePath();
      var stab = new THREE.Mesh(
        new THREE.ExtrudeGeometry(stabShape, { depth: 0.14, bevelEnabled: false }), mat);
      stab.rotation.x = Math.PI / 2;
      stab.position.set(0, -0.20, 0);
      group.add(stab);

      // twin engine nozzles side by side with a tail stinger between them
      var nozzleGeo = new THREE.CylinderGeometry(0.28, 0.32, 0.70, 10);
      var nozzleL = new THREE.Mesh(nozzleGeo, dark);
      nozzleL.rotation.x = Math.PI / 2;
      nozzleL.position.set(-0.33, -0.02, -6.40);
      group.add(nozzleL);
      var nozzleR = new THREE.Mesh(nozzleGeo, dark);
      nozzleR.rotation.x = Math.PI / 2;
      nozzleR.position.set(0.33, -0.02, -6.40);
      group.add(nozzleR);
      var stinger = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.08, 1.20, 8), mat);
      stinger.rotation.x = Math.PI / 2;
      stinger.position.set(0, -0.02, -6.35);
      group.add(stinger);

      // ventral fins under the rear engine deck, canted outward
      var ventralGeo = new THREE.BoxGeometry(0.13, 0.80, 0.90);
      var ventralL = new THREE.Mesh(ventralGeo, mat);
      ventralL.position.set(-0.50, -0.95, -5.10);
      ventralL.rotation.z = -0.45;
      group.add(ventralL);
      var ventralR = new THREE.Mesh(ventralGeo, mat);
      ventralR.position.set(0.50, -0.95, -5.10);
      ventralR.rotation.z = 0.45;
      group.add(ventralR);
      // chin headlight under the nose
      var headlight = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.20, 0.50), accent);
      headlight.position.set(0, -0.62, 4.60);
      group.add(headlight);

      // blade antenna on the spine aft of the canopy
      var antenna = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.55), dark);
      antenna.position.set(0, 1.10, -1.30);
      group.add(antenna);
    } else {

      // gulfstream g650er — business jet redrawn from scratch: hand-lofted
      // fuselage, extruded swept wing with raked tips, rear-flank engines,
      // conventional tail, cabin window strips, no landing gear
      // accent material is light glass for the windshield
      var accent = new THREE.MeshLambertMaterial({ color: 0xd9e2ec, flatShading: true });

      // fuselage — custom loft: circular sections stacked along z with a sharp
      // nose taper and a slim tail cone, both ends capped with vertex fans
      var SEGS = 12;
      var sections = [
        [7.10, 0.03], [6.40, 0.24], [5.40, 0.44], [4.20, 0.58], [2.60, 0.68],
        [0.80, 0.72], [-1.20, 0.71], [-3.00, 0.66], [-4.80, 0.55], [-6.20, 0.34],
        [-7.10, 0.15]
      ];
      var loftPos = [];
      var loftIdx = [];
      var si, ai, ang, q0, q1;
      for (si = 0; si < sections.length; si++) {
        for (ai = 0; ai < SEGS; ai++) {
          ang = (ai / SEGS) * Math.PI * 2;
          loftPos.push(Math.cos(ang) * sections[si][1], Math.sin(ang) * sections[si][1], sections[si][0]);
        }
      }
      for (si = 0; si < sections.length - 1; si++) {
        for (ai = 0; ai < SEGS; ai++) {
          q0 = si * SEGS + ai;
          q1 = si * SEGS + (ai + 1) % SEGS;
          loftIdx.push(q0, q1 + SEGS, q1);
          loftIdx.push(q0, q0 + SEGS, q1 + SEGS);
        }
      }
      // nose cap: fan from the tip vertex onto the first ring (faces +z)
      var noseTip = loftPos.length / 3;
      loftPos.push(0, 0, sections[0][0] + 0.12);
      for (ai = 0; ai < SEGS; ai++) {
        loftIdx.push(noseTip, ai, (ai + 1) % SEGS);
      }
      // tail cap: fan from the axis vertex onto the last ring (faces -z)
      var tailRing = (sections.length - 1) * SEGS;
      var tailApex = loftPos.length / 3;
      loftPos.push(0, 0, sections[sections.length - 1][0]);
      for (ai = 0; ai < SEGS; ai++) {
        loftIdx.push(tailApex, tailRing + (ai + 1) % SEGS, tailRing + ai);
      }
      var fusGeo = new THREE.BufferGeometry();
      fusGeo.setAttribute('position', new THREE.Float32BufferAttribute(loftPos, 3));
      fusGeo.setIndex(loftIdx);
      fusGeo.computeVertexNormals();
      var fuselage = new THREE.Mesh(fusGeo, mat);
      group.add(fuselage);

      // raked windshield panel wrapping the upper nose taper
      var windshield = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 1.0), accent);
      windshield.position.set(0, 0.46, 4.85);
      windshield.rotation.x = 0.42;
      group.add(windshield);

      // cabin window strips hugging both fuselage flanks
      var stripGeo = new THREE.BoxGeometry(0.10, 0.20, 3.6);
      var stripL = new THREE.Mesh(stripGeo, dark);
      stripL.position.set(-0.68, 0.12, 0.90);
      group.add(stripL);
      var stripR = new THREE.Mesh(stripGeo, dark);
      stripR.position.set(0.68, 0.12, 0.90);
      group.add(stripR);

      // main wing — one extruded planform: moderate sweep with long raked tips
      // (slanted chord extensions at the tips), no vertical winglets; the shape
      // lives in XY and extrudes along +Z, laid flat so shape-y maps to world-z
      var wingShape = new THREE.Shape();
      wingShape.moveTo(0.55, 1.70);
      wingShape.lineTo(6.00, -0.80);
      wingShape.lineTo(6.60, -1.75);
      wingShape.lineTo(0.55, -1.50);
      wingShape.lineTo(-0.55, -1.50);
      wingShape.lineTo(-6.60, -1.75);
      wingShape.lineTo(-6.00, -0.80);
      wingShape.lineTo(-0.55, 1.70);
      wingShape.closePath();
      var wing = new THREE.Mesh(
        new THREE.ExtrudeGeometry(wingShape, { depth: 0.18, bevelEnabled: false }), mat);
      wing.rotation.x = Math.PI / 2;
      wing.position.set(0, -0.28, 0.15);
      group.add(wing);

      // belly fairing blending the cabin underside into the wing box
      var bellyFairing = new THREE.Mesh(new THREE.BoxGeometry(1.00, 0.34, 3.8), mat);
      bellyFairing.position.set(0, -0.60, 0.30);
      group.add(bellyFairing);

      // twin engines on the rear fuselage flanks: tapered nacelles with dark
      // intake discs ahead and nozzles trailing aft of the tail cone line
      var nacelleGeo = new THREE.CylinderGeometry(0.32, 0.25, 2.5, 10);
      var intakeGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.14, 10);
      var nozzleGeo = new THREE.CylinderGeometry(0.21, 0.16, 0.5, 8);

      var nacelleL = new THREE.Mesh(nacelleGeo, mat);
      nacelleL.rotation.x = Math.PI / 2;
      nacelleL.position.set(-0.82, -0.02, -3.55);
      group.add(nacelleL);
      var intakeL = new THREE.Mesh(intakeGeo, dark);
      intakeL.rotation.x = Math.PI / 2;
      intakeL.position.set(-0.82, -0.02, -2.30);
      group.add(intakeL);
      var nozzleL = new THREE.Mesh(nozzleGeo, dark);
      nozzleL.rotation.x = Math.PI / 2;
      nozzleL.position.set(-0.82, -0.02, -4.95);
      group.add(nozzleL);

      var nacelleR = new THREE.Mesh(nacelleGeo, mat);
      nacelleR.rotation.x = Math.PI / 2;
      nacelleR.position.set(0.82, -0.02, -3.55);
      group.add(nacelleR);
      var intakeR = new THREE.Mesh(intakeGeo, dark);
      intakeR.rotation.x = Math.PI / 2;
      intakeR.position.set(0.82, -0.02, -2.30);
      group.add(intakeR);
      var nozzleR = new THREE.Mesh(nozzleGeo, dark);
      nozzleR.rotation.x = Math.PI / 2;
      nozzleR.position.set(0.82, -0.02, -4.95);
      group.add(nozzleR);

      // vertical stabilizer — extruded swept fin with a clipped tip
      var finShape = new THREE.Shape();
      finShape.moveTo(0.10, 0.00);
      finShape.lineTo(-1.05, 2.20);
      finShape.lineTo(-1.55, 2.20);
      finShape.lineTo(-1.40, 0.00);
      finShape.closePath();
      var fin = new THREE.Mesh(
        new THREE.ExtrudeGeometry(finShape, { depth: 0.16, bevelEnabled: false }), mat);
      fin.rotation.y = -Math.PI / 2;
      fin.position.set(0.08, 0.18, -5.30);
      group.add(fin);

      // horizontal stabilizer — two swept panels meeting at the fin base
      var stabGeo = new THREE.BoxGeometry(2.8, 0.14, 1.0);
      var stabL = new THREE.Mesh(stabGeo, mat);
      stabL.position.set(-1.45, 0.30, -5.80);
      stabL.rotation.y = -0.5;
      group.add(stabL);
      var stabR = new THREE.Mesh(stabGeo, mat);
      stabR.position.set(1.45, 0.30, -5.80);
      stabR.rotation.y = 0.5;
      group.add(stabR);

      // dorsal satcom antenna on the spine
      var antenna = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.34, 0.55), dark);
      antenna.position.set(0, 0.80, -1.60);
      group.add(antenna);

      // apu exhaust cone protruding from the tail tip
      var apu = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.06, 0.6, 8), dark);
      apu.rotation.x = Math.PI / 2;
      apu.position.set(0, 0, -7.25);
      group.add(apu);
    }
    group.rotation.order = 'YXZ';
    return group;
  }

  function buildSeaChunk(ix, iz) {
    var FIELD_SIZE = Terrain.FIELD_SIZE;
    var CHUNK_FIELDS = Terrain.CHUNK_FIELDS;
    var size = CHUNK_FIELDS * FIELD_SIZE;
    var originX = ix * size;
    var originZ = iz * size;
    var geom = new THREE.PlaneGeometry(size, size);
    geom.rotateX(-Math.PI / 2);
    var mesh = new THREE.Mesh(geom, new THREE.MeshLambertMaterial({ color: 0x1d6fa5 }));
    mesh.position.set(originX + size / 2, 0, originZ + size / 2);
    return mesh;
  }

  function buildCityChunk(ix, iz) {
    var FIELD_SIZE = Terrain.FIELD_SIZE;
    var CHUNK_FIELDS = Terrain.CHUNK_FIELDS;
    var size = CHUNK_FIELDS * FIELD_SIZE;
    var originX = ix * size;
    var originZ = iz * size;
    var group = new THREE.Group();
    var baseGeom = new THREE.PlaneGeometry(size, size);
    baseGeom.rotateX(-Math.PI / 2);
    var base = new THREE.Mesh(baseGeom, new THREE.MeshLambertMaterial({ color: 0x3a3f4a }));
    base.position.set(originX + size / 2, 0, originZ + size / 2);
    group.add(base);
    var buildings = Terrain.cityBuildings(ix, iz, 140);
    for (var i = 0; i < buildings.length; i++) {
      var b = buildings[i];
      var bmat = new THREE.MeshLambertMaterial({ color: 0x5a6472, flatShading: true });
      var building = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), bmat);
      building.position.set(originX + b.x, b.h / 2, originZ + b.z);
      group.add(building);
    }
    return group;
  }

  function buildVillageChunk(ix, iz) {
    var FIELD_SIZE = Terrain.FIELD_SIZE;
    var CHUNK_FIELDS = Terrain.CHUNK_FIELDS;
    var size = CHUNK_FIELDS * FIELD_SIZE;
    var originX = ix * size;
    var originZ = iz * size;
    var group = new THREE.Group();
    var baseGeom = new THREE.PlaneGeometry(size, size);
    baseGeom.rotateX(-Math.PI / 2);
    var base = new THREE.Mesh(baseGeom, new THREE.MeshLambertMaterial({ color: 0x8a6a4a }));
    base.position.set(originX + size / 2, 0, originZ + size / 2);
    group.add(base);
    var houses = Terrain.villageHouses(ix, iz, 50);
    for (var i = 0; i < houses.length; i++) {
      var h = houses[i];
      var hmat = new THREE.MeshLambertMaterial({ color: 0xc9a06a, flatShading: true });
      var house = new THREE.Mesh(new THREE.BoxGeometry(h.w, h.h, h.d), hmat);
      house.position.set(originX + h.x, h.h / 2, originZ + h.z);
      group.add(house);
    }
    return group;
  }

  function buildFieldChunk(ix, iz) {
    var FIELD_SIZE = Terrain.FIELD_SIZE;
    var CHUNK_FIELDS = Terrain.CHUNK_FIELDS;
    var positions = [];
    var colors = [];
    var indices = [];
    var color = new THREE.Color();
    var vIdx = 0;
    for (var fx = 0; fx < CHUNK_FIELDS; fx++) {
      for (var fz = 0; fz < CHUNK_FIELDS; fz++) {
        var gx = ix * CHUNK_FIELDS + fx;
        var gz = iz * CHUNK_FIELDS + fz;
        var x0 = gx * FIELD_SIZE;
        var z0 = gz * FIELD_SIZE;
        var x1 = x0 + FIELD_SIZE;
        var z1 = z0 + FIELD_SIZE;
        var c = Terrain.fieldColor(gx, gz);
        color.set(c);
        positions.push(x0, 0, z0,  x1, 0, z0,  x0, 0, z1,  x1, 0, z1);
        colors.push(color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b);
        indices.push(vIdx, vIdx + 2, vIdx + 1,  vIdx + 1, vIdx + 2, vIdx + 3);
        vIdx += 4;
      }
    }
    var geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    var mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    return new THREE.Mesh(geom, mat);
  }

  function buildTerrainChunk(ix, iz) {
    var region = Terrain.chunkRegion(ix, iz);
    if (region === 'sea') return buildSeaChunk(ix, iz);
    if (region === 'city') return buildCityChunk(ix, iz);
    if (region === 'village') return buildVillageChunk(ix, iz);
    return buildFieldChunk(ix, iz);
  }

  function buildCloud() {
    var group = new THREE.Group();
    var mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: 0.92 });
    var n = 3 + Math.floor(Math.random() * 3);
    for (var i = 0; i < n; i++) {
      var r = 6 + Math.random() * 9;
      var blob = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat);
      blob.position.set((Math.random() - 0.5) * 22, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 14);
      blob.scale.set(1.4, 0.7, 1);
      group.add(blob);
    }
    // clouds are up to 3x the base size
    group.scale.setScalar(1 + Math.random() * 2);
    return group;
  }

  function buildGullMesh() {
    var group = new THREE.Group();
    var bodyMat = new THREE.MeshLambertMaterial({ color: 0xf2f5f7, flatShading: true });
    var wingMat = new THREE.MeshLambertMaterial({ color: 0xdde4ea, flatShading: true });

    var body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 2.0), bodyMat);
    group.add(body);
    var head = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 4), bodyMat);
    head.rotation.x = Math.PI / 2;
    head.position.set(0, 0.05, 1.2);
    group.add(head);
    var tail = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.9, 4), wingMat);
    tail.rotation.x = -Math.PI / 2;
    tail.position.set(0, 0, -1.25);
    group.add(tail);

    // Wings pivot at the body so they can flap around the Z axis.
    var left = new THREE.Group();
    left.position.set(0.28, 0, 0.05);
    var leftWing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.8), wingMat);
    leftWing.position.set(1.1, 0, 0);
    left.add(leftWing);
    group.add(left);

    var right = new THREE.Group();
    right.position.set(-0.28, 0, 0.05);
    var rightWing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.8), wingMat);
    rightWing.position.set(-1.1, 0, 0);
    right.add(rightWing);
    group.add(right);

    group.userData.leftWing = left;
    group.userData.rightWing = right;
    return group;
  }


  function buildShipMesh(type, colorHex) {
    var group = new THREE.Group();
    var mat = new THREE.MeshLambertMaterial({ color: colorHex, flatShading: true });
    var dark = new THREE.MeshLambertMaterial({ color: 0x2c3e50, flatShading: true });
    var white = new THREE.MeshLambertMaterial({ color: 0xf1f5f9, flatShading: true });

    if (type === 'bulk') {
      // long hull + raised hold blocks
      var hull = new THREE.Mesh(new THREE.BoxGeometry(5.5, 2.6, 22), mat);
      hull.position.set(0, 1.3, 0);
      group.add(hull);
      var superstructure = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 3.4), white);
      superstructure.position.set(0, 3.7, -8.6);
      group.add(superstructure);
      for (var i = 0; i < 4; i++) {
        var hold = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.8, 3.6), mat);
        hold.position.set(0, 3.5, -4.2 + i * 3.4);
        group.add(hold);
      }
    } else if (type === 'passenger') {
      // hull + white cabin with a window strip
      var hull = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.4, 17), mat);
      hull.position.set(0, 1.2, 0);
      group.add(hull);
      var cabin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.6, 11), white);
      cabin.position.set(0, 3.7, 0);
      group.add(cabin);
      var windows = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.7, 10.2), dark);
      windows.position.set(0, 4.1, 0);
      group.add(windows);
      var bow = new THREE.Mesh(new THREE.ConeGeometry(2.3, 5, 4), mat);
      bow.rotation.y = Math.PI / 4;
      bow.rotation.x = Math.PI / 2;
      bow.position.set(0, 1.2, 10.6);
      group.add(bow);
    } else {
      // pleasure boat — small cabin + mast
      var hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.6, 10), mat);
      hull.position.set(0, 0.8, 0);
      group.add(hull);
      var bow = new THREE.Mesh(new THREE.ConeGeometry(1.5, 3.4, 4), mat);
      bow.rotation.y = Math.PI / 4;
      bow.rotation.x = Math.PI / 2;
      bow.position.set(0, 0.8, 6.4);
      group.add(bow);
      var cabin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.7, 4.6), white);
      cabin.position.set(0, 2.5, -0.6);
      group.add(cabin);
      var mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 5.2, 6), dark);
      mast.position.set(0, 5.6, 1.2);
      group.add(mast);
      var sail = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 2.2), white);
      sail.position.set(0, 4.6, 1.2);
      group.add(sail);
    }
    group.rotation.order = 'YXZ';
    return group;
  }

  function buildRing(ring) {
    var mat = new THREE.MeshLambertMaterial({ color: 0xffd700, emissive: 0x664400 });
    var mesh = new THREE.Mesh(new THREE.TorusGeometry(ring.radius, Rings.RING_THICKNESS, 8, 24), mat);
    mesh.position.set(ring.center.x, ring.center.y, ring.center.z);
    mesh.rotation.y = ring.heading;
    return mesh;
  }

  function initParticles() {
    var maxParticles = 150;
    var positions = new Float32Array(maxParticles * 3);
    var colors = new Float32Array(maxParticles * 3);
    var geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    var mat = new THREE.PointsMaterial({ size: 1.4, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true });
    var points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    scene.add(points);
    particles = {
      points: points,
      positions: positions,
      colors: colors,
      particles: [],
      maxParticles: maxParticles
    };
  }

  function spawnParticles(intensity, planeState) {
    var count = Math.round(intensity * 4);
    var tailX = planeState.pos.x - Math.sin(planeState.heading) * 5;
    var tailZ = planeState.pos.z - Math.cos(planeState.heading) * 5;
    for (var i = 0; i < count; i++) {
      if (particles.particles.length >= particles.maxParticles) break;
      particles.particles.push({
        x: tailX + (Math.random() - 0.5) * 1.6,
        y: planeState.pos.y + (Math.random() - 0.5) * 1.6,
        z: tailZ + (Math.random() - 0.5) * 1.6,
        vx: (Math.random() - 0.5) * 2.5,
        vy: (Math.random() - 0.5) * 2.5,
        vz: (Math.random() - 0.5) * 2.5,
        life: 0,
        maxLife: 0.8 + Math.random() * 0.6
      });
    }
  }

  function updateParticles(dt) {
    var i, p;
    for (i = particles.particles.length - 1; i >= 0; i--) {
      p = particles.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
    var n = particles.particles.length;
    for (i = 0; i < n; i++) {
      p = particles.particles[i];
      particles.positions[i * 3] = p.x;
      particles.positions[i * 3 + 1] = p.y;
      particles.positions[i * 3 + 2] = p.z;
      var t = p.life / p.maxLife;
      particles.colors[i * 3] = 1.0;
      particles.colors[i * 3 + 1] = 0.75 + 0.25 * (1 - t);
      particles.colors[i * 3 + 2] = 0.35;
    }
    particles.points.geometry.attributes.position.needsUpdate = true;
    particles.points.geometry.attributes.color.needsUpdate = true;
    particles.points.geometry.setDrawRange(0, n);
  }

  function buildRouteGuideRings(mainRing) {
    var forward = { x: Math.sin(mainRing.heading), z: Math.cos(mainRing.heading) };
    var meshes = [];
    for (var i = 1; i <= 2; i++) {
      var dist = i * 30;
      var radius = mainRing.radius * Math.pow(0.95, i);
      var opacity = 1 - 0.25 * i;
      var mat = new THREE.MeshLambertMaterial({ color: 0xffd700, transparent: true, opacity: opacity, depthWrite: false });
      var mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, Rings.RING_THICKNESS, 8, 24), mat);
      mesh.position.set(mainRing.center.x + forward.x * dist, mainRing.center.y, mainRing.center.z + forward.z * dist);
      mesh.rotation.y = mainRing.heading;
      meshes.push(mesh);
    }
    return meshes;
  }

  function updateRouteGuideRings(ringSetState) {
    var ring = ringSetState.rings[0];
    if (!ring) {
      for (var i = 0; i < guideRingMeshes.length; i++) scene.remove(guideRingMeshes[i]);
      guideRingMeshes = [];
      guideRingId = -1;
      return;
    }
    if (ring.id !== guideRingId) {
      for (var j = 0; j < guideRingMeshes.length; j++) scene.remove(guideRingMeshes[j]);
      guideRingMeshes = buildRouteGuideRings(ring);
      for (var k = 0; k < guideRingMeshes.length; k++) scene.add(guideRingMeshes[k]);
      guideRingId = ring.id;
    }
  }

  function updateTerrain(planeState) {
    var chunks = Terrain.visibleChunks(planeState.pos);
    var needed = new Set();
    for (var i = 0; i < chunks.length; i++) needed.add(chunks[i].ix + ',' + chunks[i].iz);
    for (var key in terrainChunks) {
      if (!needed.has(key)) {
        scene.remove(terrainChunks[key]);
        delete terrainChunks[key];
      }
    }
    for (var j = 0; j < chunks.length; j++) {
      var c = chunks[j];
      var k = c.ix + ',' + c.iz;
      if (!terrainChunks[k]) {
        terrainChunks[k] = buildTerrainChunk(c.ix, c.iz);
        scene.add(terrainChunks[k]);
      }
    }
  }

  function updateClouds(planeState) {
    for (var i = clouds.length - 1; i >= 0; i--) {
      var p = clouds[i].position;
      var dx = p.x - planeState.pos.x;
      var dz = p.z - planeState.pos.z;
      if (dx * dx + dz * dz > 2000 * 2000) {
        scene.remove(clouds[i]);
        clouds.splice(i, 1);
      }
    }
    while (clouds.length < 40) {
      var cloud = buildCloud();
      var angle = Math.random() * Math.PI * 2;
      var dist = 200 + Math.random() * 1600;
      cloud.position.set(
        planeState.pos.x + Math.cos(angle) * dist,
        150 + Math.random() * 110,
        planeState.pos.z + Math.sin(angle) * dist
      );
      scene.add(cloud);
      clouds.push(cloud);
    }
  }

  // --- Storm cells ---
  function buildStormCloud(radius) {
    var group = new THREE.Group();
    var mat = new THREE.MeshLambertMaterial({ color: 0x40414a, flatShading: true, transparent: true, opacity: 0.95 });
    var n = 6 + Math.floor(Math.random() * 3);
    for (var i = 0; i < n; i++) {
      var r = 7 + Math.random() * 8;
      var blob = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat);
      blob.position.set((Math.random() - 0.5) * radius * 0.55, 170 + (Math.random() - 0.5) * 26, (Math.random() - 0.5) * radius * 0.55);
      blob.scale.set(1.5, 0.62, 1.3);
      group.add(blob);
    }
    group.userData.mat = mat;
    return group;
  }

  function buildRainPoints(radius) {
    var count = 500;
    var positions = new Float32Array(count * 3);
    for (var i = 0; i < count; i++) {
      var angle = Math.random() * Math.PI * 2;
      var dist = Math.sqrt(Math.random()) * radius;
      positions[i * 3] = Math.cos(angle) * dist;
      positions[i * 3 + 1] = Math.random() * 170;
      positions[i * 3 + 2] = Math.sin(angle) * dist;
    }
    var geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    var mat = new THREE.PointsMaterial({ color: 0x9db3c8, size: 1.9, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true });
    var points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    return points;
  }

  function buildLightningBolt(radius) {
    var geom = new THREE.BufferGeometry().setFromPoints(randomBoltPoints(radius));
    var mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
    var bolt = new THREE.Line(geom, mat);
    bolt.visible = false;
    bolt.frustumCulled = false;
    return bolt;
  }

  function createStormOverlay(cell) {
    var group = new THREE.Group();
    group.position.set(cell.x, 0, cell.z);
    var cloudGroup = buildStormCloud(cell.radius);
    group.add(cloudGroup);
    var rain = buildRainPoints(cell.radius);
    group.add(rain);
    var bolt = buildLightningBolt(cell.radius);
    group.add(bolt);
    scene.add(group);
    stormOverlays[cell.id] = {
      group: group,
      cloudMat: cloudGroup.userData.mat,
      rain: rain,
      rainPositions: rain.geometry.attributes.position.array,
      rainCount: rain.geometry.attributes.position.count,
      bolt: bolt,
      boltAge: 0,
      nextLightningAt: 0.4 + Math.random() * 2.2
    };
  }

  function disposeStormOverlay(ov) {
    scene.remove(ov.group);
    ov.group.traverse(function (obj) {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (obj.material.dispose) obj.material.dispose();
      }
    });
  }

  function updateStorms(dt, planeState) {
    if (!stormState) stormState = Storms.createState();
    Storms.update(stormState, dt, Math.random, planeState.pos);
    var activeIds = new Set();
    for (var i = 0; i < stormState.cells.length; i++) {
      var cell = stormState.cells[i];
      activeIds.add(cell.id);
      var ov = stormOverlays[cell.id];
      if (!ov) {
        createStormOverlay(cell);
        ov = stormOverlays[cell.id];
      }
      var remaining = cell.life - cell.age;
      var fade = Math.max(0, Math.min(1, remaining / 4));
      ov.cloudMat.opacity = 0.95 * fade;
      ov.rain.material.opacity = 0.85 * fade;
      ov.bolt.visible = ov.boltAge > 0;
      if (ov.boltAge > 0) {
        ov.boltAge -= dt;
        ov.bolt.visible = ov.boltAge > 0;
      }
      // light rain update
      var pos = ov.rainPositions;
      for (var j = 0; j < ov.rainCount; j++) {
        var y = pos[j * 3 + 1] - 200 * dt;
        if (y < 0) y = 170;
        pos[j * 3 + 1] = y;
      }
      ov.rain.geometry.attributes.position.needsUpdate = true;
      // lightning trigger
      ov.nextLightningAt -= dt;
      if (ov.nextLightningAt <= 0) {
        ov.nextLightningAt = 1.2 + Math.random() * 1.8;
        if (Math.random() < 0.6) {
          ov.bolt.geometry.dispose();
          ov.bolt.geometry = new THREE.BufferGeometry().setFromPoints(
            randomBoltPoints(cell.radius)
          );
          ov.boltAge = 0.12;
          if (Sound.isReady()) Sound.playThunder();
          triggerStormFlash();
        }
      }
    }
    for (var id in stormOverlays) {
      var iid = parseInt(id, 10);
      if (!activeIds.has(iid)) {
        disposeStormOverlay(stormOverlays[id]);
        delete stormOverlays[id];
      }
    }
  }

  function randomBoltPoints(radius) {
    var points = [];
    var x = (Math.random() - 0.5) * radius * 0.6;
    var z = (Math.random() - 0.5) * radius * 0.6;
    var y = 190;
    while (y > 0) {
      points.push(new THREE.Vector3(x, y, z));
      y -= 20 + Math.random() * 18;
      x += (Math.random() - 0.5) * 30;
      z += (Math.random() - 0.5) * 30;
    }
    points.push(new THREE.Vector3(x, 0, z));
    return points;
  }

  // Gulls only live over sea chunks. Flocks are deterministic per chunk, so
  // they keep their formation as chunks scroll in and out around the plane.
  function updateGulls(dt, planeState) {
    gullTime += dt;
    var size = Terrain.CHUNK_FIELDS * Terrain.FIELD_SIZE;
    var chunks = Terrain.visibleChunks(planeState.pos);
    var needed = new Set();
    for (var i = 0; i < chunks.length; i++) {
      var c = chunks[i];
      if (Terrain.chunkRegion(c.ix, c.iz) !== 'sea') continue;
      var key = c.ix + ',' + c.iz;
      needed.add(key);
      if (!gullFlocks[key]) {
        var flock = Birds.flockForChunk(c.ix, c.iz, size);
        var group = new THREE.Group();
        var parts = [];
        for (var b = 0; b < flock.birds.length; b++) {
          var mesh = buildGullMesh();
          mesh.scale.setScalar(0.85 + ((b * 37) % 30) / 100);
          group.add(mesh);
          parts.push({ mesh: mesh, bird: flock.birds[b] });
        }
        scene.add(group);
        gullFlocks[key] = { flock: flock, group: group, parts: parts };
      }
    }
    for (var oldKey in gullFlocks) {
      if (!needed.has(oldKey)) {
        scene.remove(gullFlocks[oldKey].group);
        delete gullFlocks[oldKey];
      }
    }
    for (var flockKey in gullFlocks) {
      var entry = gullFlocks[flockKey];
      for (var j = 0; j < entry.parts.length; j++) {
        var part = entry.parts[j];
        var p = Birds.birdPosition(part.bird, gullTime);
        part.mesh.position.set(p.x, p.y, p.z);
        part.mesh.rotation.y = p.heading;
        var flap = p.flap * 0.8;
        part.mesh.userData.leftWing.rotation.z = flap;
        part.mesh.userData.rightWing.rotation.z = -flap;
      }
    }
  }

  // Horn signals over city blocks. Near a city, a two-tone horn sounds
  // periodically with distance-scaled loudness.
  function updateCityHorn(nowSec, planeState) {
    if (!Sound.isReady()) return;
    var dist = Traffic.nearestCityDistance(planeState.pos);
    var vol = Traffic.hornVolume(dist);
    if (vol <= 0) return;
    if (nowSec < nextHornSec) return;
    Sound.playHorn(vol);
    nextHornSec = nowSec + Traffic.getHornInterval(Math.random);
  }

  // Play a gull cry now and then when the plane is near a flock.
  function updateGullAudio(nowSec, planeState) {
    if (!Sound.isReady() || nowSec < nextGullCrySec) return;
    var audible = 850;
    var nearest = Infinity;
    for (var key in gullFlocks) {
      var c = gullFlocks[key].flock.center;
      var dx = c.x - planeState.pos.x;
      var dz = c.z - planeState.pos.z;
      var dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < nearest) nearest = dist;
    }
    if (nearest > audible) return;
    var proximity = 1 - nearest / audible; // 0 far .. 1 close
    Sound.playGull(0.35 + proximity * 0.65);
    nextGullCrySec = nowSec + 7.0 + Math.random() * 9.0;
  }


  // Ships live over sea chunks only, rocking gently in place.
  // Rare sounds: low horn for large vessels, jingle for the small pleasure boat.
  function updateShips(dt, planeState) {
    shipTime += dt;
    var nowSec = shipTime;
    var size = Terrain.CHUNK_FIELDS * Terrain.FIELD_SIZE;
    var chunks = Terrain.visibleChunks(planeState.pos);
    var needed = new Set();
    for (var i = 0; i < chunks.length; i++) {
      var c = chunks[i];
      if (Terrain.chunkRegion(c.ix, c.iz) !== 'sea') continue;
      var key = c.ix + ',' + c.iz;
      needed.add(key);
      if (!shipFlocks[key]) {
        var ships = Ships.shipsForChunk(c.ix, c.iz, size);
        var group = new THREE.Group();
        var parts = [];
        for (var k = 0; k < ships.length; k++) {
          var ship = ships[k];
          var colorHex = colors[ship.colorIndex] || colors[0];
          var mesh = buildShipMesh(ship.type, colorHex);
          mesh.position.set(ship.x, 0, ship.z);
          mesh.rotation.y = ship.heading;
          group.add(mesh);
          parts.push({ mesh: mesh, ship: ship });
        }
        scene.add(group);
        shipFlocks[key] = { ships: ships, parts: parts, group: group, nextSoundSec: nowSec + 4 + Math.random() * 20 };
      }
    }
    for (var oldKey in shipFlocks) {
      if (!needed.has(oldKey)) {
        scene.remove(shipFlocks[oldKey].group);
        delete shipFlocks[oldKey];
      }
    }
    for (var shipKey in shipFlocks) {
      var entry = shipFlocks[shipKey];
      for (var j = 0; j < entry.parts.length; j++) {
        var part = entry.parts[j];
        var ship = part.ship;
        var t = shipTime;
        part.mesh.position.y = Math.sin(t * ship.bobSpeed + ship.phase) * ship.bobAmp * 0.5;
        part.mesh.rotation.z = Math.sin(t * ship.rollSpeed + ship.phase) * ship.rollAmp;
        part.mesh.rotation.x = Math.sin(t * ship.pitchSpeed + ship.phase * 1.3) * ship.pitchAmp;
      }
      // Rare sound, distance-scaled.
      var cx = 0, cz = 0, count = 0;
      for (var p = 0; p < entry.parts.length; p++) {
        cx += entry.parts[p].ship.x;
        cz += entry.parts[p].ship.z;
        count++;
      }
      if (count > 0) {
        cx /= count; cz /= count;
        var dx = cx - planeState.pos.x;
        var dz = cz - planeState.pos.z;
        var dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < 900 && nowSec >= entry.nextSoundSec) {
          var anyPleasure = false, hasLarge = false;
          for (var q = 0; q < entry.parts.length; q++) {
            if (entry.parts[q].ship.type === 'pleasure') anyPleasure = true;
            else hasLarge = true;
          }
          var proximity = 1 - dist / 900;
          var vol = Math.max(0.15, proximity);
          if (hasLarge) Sound.playShipHorn(vol);
          else if (anyPleasure) Sound.playPleasureJingle(vol);
          entry.nextSoundSec = nowSec + 18 + Math.random() * 24;
        }
      } else {
        entry.nextSoundSec = nowSec + 20;
      }
    }
  }

  function updateRings(ringSetState) {
    var needed = new Set();
    for (var i = 0; i < ringSetState.rings.length; i++) {
      var ring = ringSetState.rings[i];
      needed.add(ring.id);
      if (!ringMeshes[ring.id]) {
        ringMeshes[ring.id] = buildRing(ring);
        scene.add(ringMeshes[ring.id]);
      }
    }
    for (var id in ringMeshes) {
      if (!needed.has(parseInt(id, 10))) {
        scene.remove(ringMeshes[id]);
        delete ringMeshes[id];
      }
    }
  }

  function applyScreenShake() {
    var startSpeed = 120;
    if (plane.speed <= startSpeed) return;
    var t = Math.min(1, (plane.speed - startSpeed) / (Physics.MAX_SPEED - startSpeed));
    var mag = t * 1.8;
    camera.position.x += (Math.random() - 0.5) * mag;
    camera.position.y += (Math.random() - 0.5) * mag;
    camera.position.z += (Math.random() - 0.5) * mag;
  }

  // Grow / shrink the fatigue curtains smoothly. Top and bottom heights are
  // set independently so the convergence point sits slightly below the centre
  // of the screen (the lower curtain moves slower).
  function setCurtains(topH, bottomH) {
    if (fatigueCurtainTop) fatigueCurtainTop.style.height = topH + '%';
    if (fatigueCurtainBottom) fatigueCurtainBottom.style.height = bottomH + '%';
  }

  // A lightning flash across the whole screen.
  function triggerStormFlash() {
    var el = document.getElementById('storm-flash');
    if (!el) return;
    el.style.opacity = '0.5';
    setTimeout(function () { el.style.opacity = '0'; }, 90);
  }

  function updateCamera(planeState) {
    var fwd = { x: Math.sin(planeState.heading), z: Math.cos(planeState.heading) };
    var dist = 28;
    var height = 11;
    var target = {
      x: planeState.pos.x - fwd.x * dist,
      y: planeState.pos.y + height,
      z: planeState.pos.z - fwd.z * dist
    };
    camera.position.x += (target.x - camera.position.x) * 0.12;
    camera.position.y += (target.y - camera.position.y) * 0.12;
    camera.position.z += (target.z - camera.position.z) * 0.12;
    camera.lookAt(
      planeState.pos.x + fwd.x * 40,
      planeState.pos.y,
      planeState.pos.z + fwd.z * 40
    );
  }

  function initMenu() {
    if (menuAnimId) return;
    document.body.classList.add('menu-mode');
    var canvas = document.getElementById('c');
    initScene(canvas);
    // ground + sky behind the start screen
    updateTerrain({ pos: { x: START.x, y: START.y, z: START.z } });
    updateClouds({ pos: { x: START.x, y: START.y, z: START.z } });
    // couple of airplanes flying at a distance
    var headings = [0.35, -0.55, 1.15, 0.7, -0.9, 1.5];
    for (var i = 0; i < headings.length; i++) {
      var mesh = buildPlane();
      var heading = headings[i];
      var altitude = 175 + i * 40;
      var dist = 400 + i * 420;
      // 80% of the demo planes fly at normal speed, 20% at 50-100% of maximum speed
      var speed;
      if (Math.random() < 0.2) {
        speed = (0.5 + Math.random() * 0.5) * Physics.MAX_SPEED;
      } else {
        speed = 55 + Math.random() * 20;
      }
      mesh.position.set(START.x + Math.sin(heading) * dist, altitude, START.z + Math.cos(heading) * dist);
      mesh.rotation.y = heading;
      scene.add(mesh);
      menuPlanes.push({ mesh: mesh, heading: heading, speed: speed, altitude: altitude });
    }
    bindSelectClicks();
    menuLoop();
  }

  function menuLoop() {
    menuAnimId = requestAnimationFrame(menuLoop);
    var dt = 0.016;
    menuTime += dt;
    for (var i = 0; i < menuPlanes.length; i++) {
      var mp = menuPlanes[i];
      mp.mesh.position.x += Math.sin(mp.heading) * mp.speed * dt;
      mp.mesh.position.z += Math.cos(mp.heading) * mp.speed * dt;
      mp.mesh.rotation.y = mp.heading;
      var dx = mp.mesh.position.x - START.x;
      var dz = mp.mesh.position.z - START.z;
      if (dx * dx + dz * dz > 2600 * 2600) {
        mp.mesh.position.x = START.x - Math.sin(mp.heading) * 2200;
        mp.mesh.position.z = START.z - Math.cos(mp.heading) * 2200;
      }
    }
    for (var j = 0; j < clouds.length; j++) {
      clouds[j].position.x += 2.2 * dt;
      if (clouds[j].position.x - START.x > 2200) clouds[j].position.x = START.x - 2200;
    }
    camera.position.x = START.x + Math.sin(menuTime * 0.12) * 30;
    camera.position.y = 155 + Math.sin(menuTime * 0.07) * 12;
    camera.position.z = START.z - 130;
    camera.lookAt(START.x, 150, START.z + 320);
    renderer.render(scene, camera);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function startUTurn() {
    if (uTurn || !plane) return;
    uTurn = { t: 0, duration: U_TURN_DURATION, startHeading: plane.heading };
  }

  function updateUTurn(dt) {
    uTurn.t += dt;
    var t = Math.min(1, uTurn.t / uTurn.duration);
    var e = easeInOutCubic(t);
    plane.heading = uTurn.startHeading + Math.PI * e;
    plane.roll = Math.sin(Math.PI * e) * 0.9;
    plane.pitch = 0;
    plane.pos.x += Math.sin(plane.heading) * plane.speed * dt;
    plane.pos.z += Math.cos(plane.heading) * plane.speed * dt;
    if (t >= 1) {
      plane.heading = uTurn.startHeading + Math.PI;
      plane.roll = 0;
      uTurn = null;
    }
  }

  function loop(now) {
    if (!lastTime) lastTime = now;
    var dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    var ring = ringSet.rings[0];
    var prevPos = { x: plane.pos.x, y: plane.pos.y, z: plane.pos.z };
    var exhausted = fatigue.energy <= 0;
    var controls;
    if (autopilot && autopilot.enabled && !exhausted && !uTurn) {
      var autoOut = Autopilot.update(autopilot, plane, ring, dt);
      controls = autoOut.controls;
    } else {
      controls = Input.getControls(inputState);
    }
    if (exhausted) {
      // Passed out: no response to input. Spiral dive — nose down, wing held
      // at a bank, speed bleeds off to the minimum. The bank keeps the heading
      // turning, so the plane descends in a corkscrew.
      uTurn = null;
      if (autopilot) Autopilot.reset(autopilot);
      var outControls = { pitch: -0.95, roll: 0.8, speed: -1, freeFall: true };
      plane = Physics.updatePlane(plane, outControls, dt);
    } else if (uTurn) {
      // near-instant U-turn: roll out and back while heading swings 180 degrees
      updateUTurn(dt);
    } else {
      plane = Physics.updatePlane(plane, controls, dt);
    }

    if (ring && Rings.checkRingPass(prevPos, plane.pos, ring)) {
      state.streak++;
      var speedMult = Rings.speedMultiplier(plane.speed);
      var streakMult = Rings.streakMultiplier(state.streak);
      var pts = Rings.ringScore(state.streak, plane.speed);
      state.score += pts;
      state.lastMultiplier = speedMult * streakMult;
      state.lastSpeedMultiplier = speedMult;
      state.lastStreakMultiplier = streakMult;
      state.lastPoints = pts;
      state.ringsPassed++;
      // Reward: +20% of the current stamina bar and a victory chime.
      Fatigue.restoreStamina(fatigue, 20);
      if (Sound.isReady()) Sound.playDingDong();
      Rings.advanceRing(ringSet, Math.random);
      if (autopilot) Autopilot.reset(autopilot);
    } else if (ring) {
      // Missed the ring: crossed the plane without entering the hole.
      // Streak and streak multiplier are reset.
      var sn = { x: Math.sin(ring.heading), z: Math.cos(ring.heading) };
      var prevSigned = (prevPos.x - ring.center.x) * sn.x + (prevPos.z - ring.center.z) * sn.z;
      var curSigned = (plane.pos.x - ring.center.x) * sn.x + (plane.pos.z - ring.center.z) * sn.z;
      if (prevSigned < 0 && curSigned >= 0) {
        recordTopScore();
        state.streak = 0;
      }
    }

    if (plane.pos.y <= 2 && !state.crashed) {
      state.crashed = true;
      recordTopScore();
      state.streak = 0;
      plane.pos.y = 150;
      plane.pitch = 0;
      plane.roll = 0;
      Input.clearKeys(inputState);
      // The crash restores the pilot fully.
      Fatigue.resetFatigue(fatigue);
      if (autopilot) Autopilot.reset(autopilot);
      setTimeout(function () { state.crashed = false; }, 1500);
    }

    // --- Pilot fatigue + engine audio ---
    // The plain jet spends stamina 50% slower; other planes at full rate.
    Fatigue.updateFatigue(fatigue, dt * (selectedType === 'jet' ? 0.5 : 1.0));
    state.fatigue = fatigue.energy;
    state.autopilotEnabled = !!(autopilot && autopilot.enabled);
    // Engine hum pitch follows speed (rises on throttle, falls when slowing).
    Sound.setEngineSpeed((plane.speed - Physics.MIN_SPEED) / (Physics.MAX_SPEED - Physics.MIN_SPEED));

    // --- Pilot fatigue curtains ---
    // At 50% energy the curtains start; at 25% they leave 50% of the screen
    // visible; at 0%, 25%. The visible band's centre is anchored 10% below
    // the screen centre, so the bottom curtain moves slower than the top.
    var energy = fatigue.energy;
    var curtainH = Math.max(0, Math.min(37.5, (50 - energy) / 25 * 25));
    var visible = 100 - 2 * curtainH;
    var center = 60; // convergence point — 10% below the 50% screen centre
    var bandTop = center - visible / 2;
    var bandBottom = center + visible / 2;
    if (bandTop < 0) { bandBottom -= bandTop; bandTop = 0; }
    if (bandBottom > 100) { bandTop -= (bandBottom - 100); bandBottom = 100; }
    setCurtains(bandTop, 100 - bandBottom);

    // radio communications notifications
    if (state.notification) {
      state.notificationShowTimer -= dt;
      if (state.notificationShowTimer <= 0) state.notification = null;
    }
    state.radioTimer -= dt;
    if (state.radioTimer <= 0) {
      state.notification = Radio.generateMessage(Math.random);
      state.notificationShowTimer = 6;
      state.radioTimer = 18 + Math.random() * 18;
      if (Sound.isReady()) Sound.playRadioComms();
    }

    var intensity = (plane.speed - Physics.MIN_SPEED) / 120;
    intensity = Math.max(0, Math.min(1, intensity));
    spawnParticles(intensity, plane);
    updateParticles(dt);

    updateTerrain(plane);
    updateClouds(plane);
    updateStorms(dt, plane);
    updateGulls(dt, plane);
    updateGullAudio(now / 1000, plane);
    updateCityHorn(now / 1000, plane);
    updateShips(dt, plane);

    // mayday alarm while falling at very low speed
    if (plane.speed < 35 && !state.crashed) {
      maydayCooldown -= dt;
      if (maydayCooldown <= 0 && Sound.isReady()) {
        Sound.playMayday();
        maydayCooldown = 1.6;
      }
    } else {
      maydayCooldown = 0;
    }
    updateRings(ringSet);
    updateRouteGuideRings(ringSet);
    updateCamera(plane);
    applyScreenShake();

    planeMesh.position.set(plane.pos.x, plane.pos.y, plane.pos.z);
    planeMesh.rotation.y = plane.heading;
    planeMesh.rotation.x = -plane.pitch;
    planeMesh.rotation.z = -plane.roll;

    state.altitude = plane.pos.y;
    state.speed = plane.speed;
    state.heading = plane.heading;
    state.nextRing = ringSet.rings[0] || null;
    if (state.nextRing) {
      state.arrowAngle = Rings.bearingTo(state.nextRing, plane.pos, plane.heading);
    } else {
      state.arrowAngle = 0;
    }

    fpsFrames++;
    fpsTimer += dt;
    if (fpsTimer >= 0.5) {
      fps = Math.round(fpsFrames / fpsTimer);
      fpsFrames = 0;
      fpsTimer = 0;
    }
    state.fps = fps;

    if (window.__hud && window.__hud.update) window.__hud.update(state);

    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }

  function bindSelectClicks() {
    var cards = document.querySelectorAll('.select-card');
    for (var i = 0; i < cards.length; i++) {
      (function (index) {
        cards[index].addEventListener('click', function () {
          if (screen !== 'select') return;
          if (index === selectedIndex && activeRow === 'planes') {
            start();
          } else {
            selectedIndex = index;
            activeRow = 'planes';
            updateSelectionUI();
          }
        });
      })(i);
    }
    var swatches = document.querySelectorAll('.color-swatch');
    for (var j = 0; j < swatches.length; j++) {
      (function (index) {
        swatches[index].addEventListener('click', function () {
          if (screen !== 'select') return;
          selectedColorIndex = index;
          activeRow = 'colors';
          updateSelectionUI();
        });
      })(j);
    }
  }

  function updateSelectionUI() {
    var cards = document.querySelectorAll('.select-card');
    for (var i = 0; i < cards.length; i++) {
      if (i === selectedIndex) cards[i].classList.add('selected');
      else cards[i].classList.remove('selected');
    }
    selectedType = planeTypes[selectedIndex];
    var swatches = document.querySelectorAll('.color-swatch');
    for (var j = 0; j < swatches.length; j++) {
      if (j === selectedColorIndex) swatches[j].classList.add('selected');
      else swatches[j].classList.remove('selected');
    }
    selectedColor = colors[selectedColorIndex];
    var cardsWrap = document.querySelector('.select-cards');
    var colorsWrap = document.querySelector('.select-colors-wrap');
    if (cardsWrap) cardsWrap.classList.toggle('active', activeRow === 'planes');
    if (colorsWrap) colorsWrap.classList.toggle('active', activeRow === 'colors');
  }

  function showSelect() {
    if (screen !== 'start') return;
    screen = 'select';
    var startScreen = document.getElementById('start-screen');
    if (startScreen) startScreen.style.display = 'none';
    var selectScreen = document.getElementById('select-screen');
    if (selectScreen) selectScreen.style.display = 'flex';
    updateSelectionUI();
  }

  function moveSelection(delta) {
    selectedIndex = Math.max(0, Math.min(planeTypes.length - 1, selectedIndex + delta));
    updateSelectionUI();
  }

  function moveColor(delta) {
    selectedColorIndex = Math.max(0, Math.min(colors.length - 1, selectedColorIndex + delta));
    updateSelectionUI();
  }

  function start() {
    if (window.__game._started) return;
    window.__game._started = true;
    screen = 'game';
    if (menuAnimId) {
      cancelAnimationFrame(menuAnimId);
      menuAnimId = null;
    }
    for (var i = 0; i < menuPlanes.length; i++) scene.remove(menuPlanes[i].mesh);
    menuPlanes = [];
    document.body.classList.remove('menu-mode');
    var startScreen = document.getElementById('start-screen');
    if (startScreen) startScreen.style.display = 'none';
    var selectScreen = document.getElementById('select-screen');
    if (selectScreen) selectScreen.style.display = 'none';
    if (!scene) {
      var canvas = document.getElementById('c');
      initScene(canvas);
    }
    plane = Physics.createPlane({ pos: { x: START.x, y: START.y, z: START.z }, type: selectedType });
    inputState = Input.createInputState();
    ringSet = Rings.createRingSet({ x: START.x, y: START.y, z: START.z });
    fatigue = Fatigue.createFatigueState();
    // Autopilot speed profile per plane type: fighter holds faster speeds,
    // everyone else at the classic 60/120.
    var autoProfile = selectedType === 'fighter'
      ? { speedTarget: 90, maxFastSpeed: 180 }
      : { speedTarget: 60, maxFastSpeed: 120 };
    autopilot = Autopilot.createState(autoProfile);
    fatigueCurtainTop = document.getElementById('fatigue-curtain-top');
    fatigueCurtainBottom = document.getElementById('fatigue-curtain-bottom');
    // Audio must start from a user gesture; prime it here.
    Sound.init();
    loadTopScore();
    planeMesh = buildPlane(selectedType, selectedColor);
    scene.add(planeMesh);
    initParticles();
    gullFlocks = {};
    gullTime = 0;
    shipFlocks = {};
    shipTime = 0;
    nextGullCrySec = 0;
    nextHornSec = 5 + Math.random() * 9;
    maydayCooldown = 0;
    stormState = Storms.createState();
    var sids = Object.keys(stormOverlays);
    for (var si = 0; si < sids.length; si++) {
      disposeStormOverlay(stormOverlays[sids[si]]);
      delete stormOverlays[sids[si]];
    }
    lastTime = 0;
    requestAnimationFrame(loop);
  }

  window.__game = {
    state: state,
    initMenu: initMenu,
    screen: function () { return screen; },
    setKey: function (code, down) {
      if (screen === 'start') {
        if (down && (code === 'Space' || code === 'Enter')) showSelect();
        return;
      }
      if (screen === 'select') {
        if (down) {
          if (code === 'ArrowLeft' || code === 'KeyA') {
            if (activeRow === 'planes') moveSelection(-1); else moveColor(-1);
            return;
          }
          if (code === 'ArrowRight' || code === 'KeyD') {
            if (activeRow === 'planes') moveSelection(1); else moveColor(1);
            return;
          }
          if (code === 'ArrowUp' || code === 'KeyW') { activeRow = 'planes'; updateSelectionUI(); return; }
          if (code === 'ArrowDown' || code === 'KeyS') { activeRow = 'colors'; updateSelectionUI(); return; }
          if (code === 'Space' || code === 'Enter') { start(); return; }
        }
        return;
      }
      if (code === 'KeyY') {
        if (down && !yHeld) {
          if (autopilot) {
            Autopilot.setEnabled(autopilot, !autopilot.enabled);
          }
        }
        yHeld = !!down;
        return;
      }
      // Any control key other than Y switches autopilot off; it must be
      // re-enabled with Y.
      if (down && (code === 'KeyW' || code === 'KeyS' || code === 'KeyA' || code === 'KeyD'
                  || code === 'KeyI' || code === 'KeyK' || code === 'KeyP')) {
        if (autopilot) Autopilot.setEnabled(autopilot, false);
      }
      if (code === 'KeyP') {
        if (down && !pHeld) startUTurn();
        pHeld = !!down;
        return;
      }
      if (!inputState) return;
      Input.setKey(inputState, code, down);
    },
    clearKeys: function () { Input.clearKeys(inputState); },
    start: start
  };
})();
