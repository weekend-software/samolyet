// Three.js rendering layer — draws the scene and wires input -> physics -> scoring.
// Logic modules (Physics, Terrain, Rings, Input) are loaded before this file.
(function () {
  var renderer, scene, camera, planeMesh, planeHolder, plane, inputState, ringSet;
  var hexMesh = null;         // merged hex-tile terrain mesh
  var terrainKey = '';        // rebuild key: nearest tile id + view radius bucket
  var visibleTileIds = [];    // tile ids in view (refreshed with the terrain)
  var innerSphere = null;     // dark sphere under the hex tiles
  var sunLight = null, sunTarget = null;
  var moonLight = null, moonTarget = null;
  var sunSprite = null, moonSprite = null;
  var clouds = [];            // { mesh (holder), dir, alt }
  var ringMeshes = {};
  var guideRingMeshes = [];
  var guideRingId = -1;
  var particles = null;
  var lastTime = 0;
  var stepTimer = null;           // fixed-timestep accumulator (see Timestep)
  var prevPlaneSnap = null;       // plane state before the last physics step
  var currPlaneSnap = null;       // plane state after the last physics step
  var respawnedThisFrame = false; // crash respawn snaps the interpolation
  var fpsFrames = 0;
  var fpsTimer = 0;
  var fps = 60;
  var uTurn = null;
  var pHeld = false;
  var yHeld = false;
  var cHeld = false;
  var autopilot = null;       // pure autopilot state (see Autopilot)
  var U_TURN_DURATION = 0.7;
  var fatigue = null;      // Fatigue state { energy, warned }
  var fatigueCurtainTop = null;   // top fatigue curtain element
  var fatigueCurtainBottom = null; // bottom fatigue curtain element
  var gullFlocks = {};     // tile id -> { flock, group, parts, dir, frame }
  var gullTime = 0;        // seconds, drives gull orbits + wing flap
  var shipFlocks = {};     // tile id -> { ships, parts, group, dir, frame, nextSoundSec }
  var tileProps = {};      // tile id -> { group } city/village buildings
  var shipTime = 0;        // seconds, drives ship rocking
  var nextGullCrySec = 0;  // cooldown between gull cries
  var nextHornSec = 5 + Math.random() * 9;
  var maydayCooldown = 0.0;
  var stormState = null;   // pure storm-cell state (see Storms)
  var stormOverlays = {};  // cell id -> { group, cloudMat, rainPoints, rainPositions, bolt, boltAge, nextLightningAt }
  // start point: center of chunk (0,0) — 8 fields x 120m = 960m, so 480m
  var START_DIR = Sphere.normalize({ x: 0.35, y: 0.9, z: 0.25 });
  var Z_AXIS = new THREE.Vector3(0, 0, 1);
  var _up = new THREE.Vector3(), _fwd = new THREE.Vector3(), _right = new THREE.Vector3();
  var _basisM = new THREE.Matrix4();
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
    dir: null,
    distance: 0,
    flightTime: 0,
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
    scene.fog = new THREE.Fog(0x87b5e0, 350, 3200);
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 12000);
    camera.position.set(0, 160, -25);
    // Lighting: a warm strong SUN and a cool weak MOON on the opposite side of
    // the sky. Both are anchored to the player's local geographic frame (see
    // skyDirection) so they keep a fixed place above the horizon everywhere on
    // the planet — crossing to the other hemisphere never lights things from
    // below or the side. A little cool ambient keeps shadow sides readable.
    scene.add(new THREE.AmbientLight(0x9fb4d8, 0.45));
    sunLight = new THREE.DirectionalLight(0xffe0b0, 0.9);  // warm, strong
    sunTarget = new THREE.Object3D();
    sunLight.target = sunTarget;
    scene.add(sunLight);
    scene.add(sunTarget);
    moonLight = new THREE.DirectionalLight(0xa8c4ff, 0.28); // cool, weak
    moonTarget = new THREE.Object3D();
    moonLight.target = moonTarget;
    scene.add(moonLight);
    scene.add(moonTarget);
    initSkyBodies();
    // Dark inner sphere visible through the hex seams. It sits just under the
    // tile shell so the tiles read as hugging the planet instead of floating
    // above it; the extra segments keep the polyhedral approximation from
    // dipping below the flat tile faces.
    innerSphere = new THREE.Mesh(
      new THREE.SphereGeometry(Terrain.PLANET_RADIUS - 1.5, 96, 64),
      new THREE.MeshLambertMaterial({ color: 0x141d2e })
    );
    scene.add(innerSphere);
    bindOrbitInput(canvas);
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

  // --- Spherical placement helpers ---

  function v3of(d) { return new THREE.Vector3(d.x, d.y, d.z); }

  // Tile-local frame group: origin on the surface at `dir`, local X = north,
  // local Y = east, local Z = radial up. Children use (n, e, h) coordinates
  // in metres above the surface.
  function makeTileGroup(dir) {
    var g = new THREE.Group();
    var f = Sphere.frame(dir);
    _basisM.makeBasis(v3of(f.north), v3of(f.east), v3of(dir));
    g.quaternion.setFromRotationMatrix(_basisM);
    g.position.set(dir.x * Terrain.PLANET_RADIUS, dir.y * Terrain.PLANET_RADIUS, dir.z * Terrain.PLANET_RADIUS);
    return g;
  }

  // Up-oriented frame: local X = east, Y = radial up, Z = north. Used for
  // storms and clouds so their local y-is-height code works unchanged.
  function makeUpGroup(dir, radius) {
    var g = new THREE.Group();
    var f = Sphere.frame(dir);
    _basisM.makeBasis(v3of(f.east), v3of(dir), v3of(f.north));
    g.quaternion.setFromRotationMatrix(_basisM);
    var r = radius != null ? radius : Terrain.PLANET_RADIUS;
    g.position.set(dir.x * r, dir.y * r, dir.z * r);
    return g;
  }

  // Orient a holder so its local +Z is `fwd` (tangent), +Y is radial up.
  function setHolderOrientation(holder, dir, fwd) {
    _up.set(dir.x, dir.y, dir.z);
    _fwd.set(fwd.x, fwd.y, fwd.z);
    _right.crossVectors(_up, _fwd); // up x fwd = right/east-ish
    _basisM.makeBasis(_right, _up, _fwd);
    holder.quaternion.setFromRotationMatrix(_basisM);
  }

  // --- Sun and moon ---
  // Fixed positions in the player's local sky: azimuth measured from north
  // towards east (compass bearing), elevation above the local horizon. The
  // world direction is rebuilt from the geographic frame every frame, so the
  // sun stays on one side above the horizon and the moon on the opposite side
  // in every hemisphere — clouds are lit by them consistently everywhere.
  var SUN_AZIMUTH = 65, SUN_ELEVATION = 38;    // degrees — warm strong side
  var MOON_AZIMUTH = 245, MOON_ELEVATION = 30; // degrees — opposite, cool weak
  var SKY_BODY_DIST = 8000; // metres from the plane (camera far is 12000)

  function skyDirection(dir, azimuthDeg, elevationDeg) {
    var f = Sphere.frame(dir);
    var a = azimuthDeg * Math.PI / 180;
    var e = elevationDeg * Math.PI / 180;
    var h = Math.cos(e);
    var t = {
      x: f.north.x * Math.cos(a) * h + f.east.x * Math.sin(a) * h,
      y: f.north.y * Math.cos(a) * h + f.east.y * Math.sin(a) * h,
      z: f.north.z * Math.cos(a) * h + f.east.z * Math.sin(a) * h
    };
    return Sphere.normalize(Sphere.add(t, Sphere.scale(f.up, Math.sin(e))));
  }

  function makeGlowTexture(stops) {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  }

  function initSkyBodies() {
    // Visible sun: bright warm core with a wide soft glow.
    sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture([
        [0, 'rgba(255,255,255,1)'],
        [0.18, 'rgba(255,247,216,0.98)'],
        [0.38, 'rgba(255,219,150,0.5)'],
        [0.7, 'rgba(255,199,120,0.14)'],
        [1, 'rgba(255,190,110,0)']
      ]),
      transparent: true, fog: false, depthWrite: false
    }));
    sunSprite.scale.set(780, 780, 1);
    scene.add(sunSprite);
    // Visible moon: smaller, cool, gentler glow.
    moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture([
        [0, 'rgba(255,255,255,1)'],
        [0.26, 'rgba(228,238,255,0.95)'],
        [0.44, 'rgba(192,212,255,0.38)'],
        [0.75, 'rgba(172,196,255,0.1)'],
        [1, 'rgba(160,185,255,0)']
      ]),
      transparent: true, fog: false, depthWrite: false
    }));
    moonSprite.scale.set(430, 430, 1);
    scene.add(moonSprite);
  }

  // Place the sun/moon lights and their visible discs relative to the plane.
  function updateSkyBodies(planePos3, dir) {
    if (!sunLight) return;
    var sunDir = skyDirection(dir, SUN_AZIMUTH, SUN_ELEVATION);
    var moonDir = skyDirection(dir, MOON_AZIMUTH, MOON_ELEVATION);
    sunLight.position.set(
      planePos3.x + sunDir.x * 2500,
      planePos3.y + sunDir.y * 2500,
      planePos3.z + sunDir.z * 2500);
    sunTarget.position.set(planePos3.x, planePos3.y, planePos3.z);
    moonLight.position.set(
      planePos3.x + moonDir.x * 2500,
      planePos3.y + moonDir.y * 2500,
      planePos3.z + moonDir.z * 2500);
    moonTarget.position.set(planePos3.x, planePos3.y, planePos3.z);
    if (sunSprite) {
      sunSprite.position.set(
        planePos3.x + sunDir.x * SKY_BODY_DIST,
        planePos3.y + sunDir.y * SKY_BODY_DIST,
        planePos3.z + sunDir.z * SKY_BODY_DIST);
    }
    if (moonSprite) {
      moonSprite.position.set(
        planePos3.x + moonDir.x * SKY_BODY_DIST,
        planePos3.y + moonDir.y * SKY_BODY_DIST,
        planePos3.z + moonDir.z * SKY_BODY_DIST);
    }
  }

  // View radius: horizon distance + margin, clamped.
  function viewRadiusFor(alt) {
    var d = Sphere.horizonArc(alt) + 900;
    return Math.max(2200, Math.min(5400, d));
  }

  // One merged mesh for all visible hex tiles: per tile an indexed fan
  // (centre vertex + rim vertices inset toward the centre), all vertices on
  // the sphere, flat tile colours.
  var terrainMat = null;
  function rebuildHexMesh(ids) {
    var positions = [];
    var colors = [];
    var indices = [];
    var color = new THREE.Color();
    var R = Terrain.PLANET_RADIUS;
    var inset = Terrain.INSET;
    for (var i = 0; i < ids.length; i++) {
      var tile = Terrain.tiles[ids[i]];
      var base = positions.length / 3;
      positions.push(tile.dir.x * R, tile.dir.y * R, tile.dir.z * R);
      color.set(tile.color);
      colors.push(color.r, color.g, color.b);
      for (var k = 0; k < tile.verts.length; k++) {
        var v = tile.verts[k];
        var rx = tile.dir.x * inset + v.x * (1 - inset);
        var ry = tile.dir.y * inset + v.y * (1 - inset);
        var rz = tile.dir.z * inset + v.z * (1 - inset);
        var rl = Math.sqrt(rx * rx + ry * ry + rz * rz);
        positions.push((rx / rl) * R, (ry / rl) * R, (rz / rl) * R);
        colors.push(color.r, color.g, color.b);
      }
      for (var k2 = 0; k2 < tile.verts.length; k2++) {
        indices.push(base, base + 1 + k2, base + 1 + ((k2 + 1) % tile.verts.length));
      }
    }
    var geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    if (!terrainMat) terrainMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    return new THREE.Mesh(geom, terrainMat);
  }

  // City / village buildings on their tiles (tile-local e/n offsets).
  function rebuildTileProps(ids) {
    var needed = new Set();
    for (var i = 0; i < ids.length; i++) {
      var tile = Terrain.tiles[ids[i]];
      if (tile.region !== 'city' && tile.region !== 'village') continue;
      needed.add(tile.id);
      if (tileProps[tile.id]) continue;
      var group = makeTileGroup(tile.dir);
      if (tile.region === 'city') {
        var buildings = Terrain.cityBuildings(tile.id);
        for (var b = 0; b < buildings.length; b++) {
          var bd = buildings[b];
          // box(w, d, h): w along X (north), d along Y (east), h along Z (radial)
          var mesh = new THREE.Mesh(
            new THREE.BoxGeometry(bd.w, bd.d, bd.h),
            new THREE.MeshLambertMaterial({ color: 0x5a6472, flatShading: true }));
          mesh.position.set(bd.n, bd.e, bd.h / 2);
          mesh.rotation.z = bd.yaw;
          group.add(mesh);
        }
      } else {
        var houses = Terrain.villageHouses(tile.id);
        for (var h = 0; h < houses.length; h++) {
          var hs = houses[h];
          var hmesh = new THREE.Mesh(
            new THREE.BoxGeometry(hs.w, hs.d, hs.h),
            new THREE.MeshLambertMaterial({ color: 0xc9a06a, flatShading: true }));
          hmesh.position.set(hs.n, hs.e, hs.h / 2);
          hmesh.rotation.z = hs.yaw;
          group.add(hmesh);
        }
      }
      scene.add(group);
      tileProps[tile.id] = { group: group };
    }
    for (var id in tileProps) {
      if (!needed.has(parseInt(id, 10))) {
        scene.remove(tileProps[id].group);
        delete tileProps[id];
      }
    }
  }

  // Rebuild the terrain + props when the plane's tile or view radius changes.
  function updateTerrain(planeState) {
    var D = viewRadiusFor(planeState.alt);
    var near = Terrain.nearestTile(planeState.dir);
    var key = near.id + ':' + Math.round(D / 250);
    if (key === terrainKey) return;
    terrainKey = key;
    visibleTileIds = Terrain.visibleTiles(planeState.dir, D);
    var mesh = rebuildHexMesh(visibleTileIds);
    if (hexMesh) {
      scene.remove(hexMesh);
      hexMesh.geometry.dispose();
    }
    hexMesh = mesh;
    scene.add(hexMesh);
    rebuildTileProps(visibleTileIds);
    rebuildGullFlocks(visibleTileIds);
    rebuildShipFlocks(visibleTileIds);
  }

  // Cloud field: clouds are static and are only ever (re)spawned beyond the
  // visible zone — past the fog far distance (3200) and past the curvature
  // horizon (the inner sphere occludes anything whose sight line crosses the
  // planet) — so they emerge from the fog / over the horizon instead of
  // popping into view next to the plane. They are removed only once they are
  // deep behind the plane, again far outside the visible zone.
  var CLOUD_COUNT = 170;       // maintained around the plane
  var CLOUD_SPAWN_MIN = 4400;  // arc metres — fog far + wide-FOV margin
  var CLOUD_KEEP_MAX = 6600;   // arc metres — despawn beyond (deep in fog)
  var CLOUD_ALT_MIN = 150, CLOUD_ALT_MAX = 260;

  var cloudMaterial = null;
  var cloudGeoCache = {};
  function cloudGeometry(r) {
    var key = Math.round(r * 2) / 2; // 0.5 m buckets keep the cache small
    if (!cloudGeoCache[key]) cloudGeoCache[key] = new THREE.IcosahedronGeometry(key, 0);
    return cloudGeoCache[key];
  }

  function buildCloud() {
    if (!cloudMaterial) {
      cloudMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: 0.92 });
    }
    var group = new THREE.Group();
    var n = 3 + Math.floor(Math.random() * 3);
    for (var i = 0; i < n; i++) {
      var r = 6 + Math.random() * 9;
      var blob = new THREE.Mesh(cloudGeometry(r), cloudMaterial);
      blob.position.set((Math.random() - 0.5) * 22, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 14);
      blob.scale.set(1.4, 0.7, 1);
      group.add(blob);
    }
    // Bigger than before (1.3-4x): the field is spread over a wider area now.
    group.scale.setScalar(1.3 + Math.random() * 2.7);
    return group;
  }

  // Spawn ring pushed out with altitude: at high altitudes the curvature
  // horizon moves away, so new clouds must spawn even farther to stay hidden.
  function cloudSpawnMinArc(alt) {
    var horizonSum = Sphere.horizonArc(alt) + Sphere.horizonArc(CLOUD_ALT_MAX);
    return Math.max(CLOUD_SPAWN_MIN, Math.min(6300, horizonSum + 500));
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
    // torus hole axis is +Z; align it with the ring normal
    mesh.quaternion.setFromUnitVectors(Z_AXIS, v3of(ring.normal));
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
    var pos3 = Physics.posOf(planeState);
    var tailX = pos3.x - planeState.fwd.x * 5;
    var tailY = pos3.y - planeState.fwd.y * 5;
    var tailZ = pos3.z - planeState.fwd.z * 5;
    for (var i = 0; i < count; i++) {
      if (particles.particles.length >= particles.maxParticles) break;
      particles.particles.push({
        x: tailX + (Math.random() - 0.5) * 1.6,
        y: tailY + (Math.random() - 0.5) * 1.6,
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
    var n = v3of(mainRing.normal);
    var q = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, n);
    var meshes = [];
    for (var i = 1; i <= 2; i++) {
      var dist = i * 30;
      var radius = mainRing.radius * Math.pow(0.95, i);
      var opacity = 1 - 0.25 * i;
      var mat = new THREE.MeshLambertMaterial({ color: 0xffd700, transparent: true, opacity: opacity, depthWrite: false });
      var mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, Rings.RING_THICKNESS, 8, 24), mat);
      mesh.position.set(
        mainRing.center.x + n.x * dist,
        mainRing.center.y + n.y * dist,
        mainRing.center.z + n.z * dist
      );
      mesh.quaternion.copy(q);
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

  // Keep CLOUD_COUNT static clouds around the plane. Spawn/despawn arcs are
  // chosen so clouds only ever appear beyond the fog and the planet's
  // curvature horizon, and disappear deep behind the plane — never inside the
  // visible zone (also safe across U-turns: clouds behind are kept until they
  // are far beyond the fog, so turning around never reveals a pop).
  // opts: { count, minArc, maxArc, keepArc } — the static menu camera uses a
  // near band built once before the first frame is rendered.
  function updateClouds(planeState, opts) {
    opts = opts || {};
    var count = opts.count != null ? opts.count : CLOUD_COUNT;
    var minArc = opts.minArc != null ? opts.minArc : cloudSpawnMinArc(planeState.alt);
    var maxArc = opts.maxArc != null ? opts.maxArc : Math.max(minArc + 300, CLOUD_KEEP_MAX - 200);
    var keepArc = opts.keepArc != null ? opts.keepArc : CLOUD_KEEP_MAX;
    for (var i = clouds.length - 1; i >= 0; i--) {
      var arc = Sphere.angleBetween(clouds[i].dir, planeState.dir) * Sphere.RADIUS;
      if (arc > keepArc) {
        scene.remove(clouds[i].mesh);
        clouds.splice(i, 1);
      }
    }
    while (clouds.length < count) {
      var cloud = buildCloud();
      var bearing = Math.random() * Math.PI * 2;
      var arcDist = minArc + Math.random() * (maxArc - minArc);
      var tangent = Sphere.tangentForward(planeState.dir, bearing);
      var dir = Sphere.moveAlong(planeState.dir, tangent, arcDist / Sphere.RADIUS);
      var alt = CLOUD_ALT_MIN + Math.random() * (CLOUD_ALT_MAX - CLOUD_ALT_MIN);
      var holder = makeUpGroup(dir, Sphere.RADIUS + alt);
      holder.add(cloud);
      scene.add(holder);
      clouds.push({ mesh: holder, dir: dir, alt: alt });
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
    // Up-oriented frame anchored to the cell's surface direction: the storm
    // is static on the planet; local y stays "height above the surface".
    var group = makeUpGroup(cell.dir, Terrain.PLANET_RADIUS);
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
    Storms.update(stormState, dt, Math.random, planeState.dir);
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

  // Gulls only live over sea tiles. Flocks are deterministic per tile, so
  // they keep their formation as tiles scroll in and out around the plane.
  function rebuildGullFlocks(ids) {
    var needed = new Set();
    for (var i = 0; i < ids.length; i++) {
      var tile = Terrain.tiles[ids[i]];
      if (tile.region !== 'sea') continue;
      needed.add(tile.id);
      if (gullFlocks[tile.id]) continue;
      var flock = Birds.flockForTile(tile.id);
      var group = makeTileGroup(tile.dir);
      var parts = [];
      for (var b = 0; b < flock.birds.length; b++) {
        var mesh = buildGullMesh();
        mesh.scale.setScalar(0.85 + ((b * 37) % 30) / 100);
        group.add(mesh);
        var part = { mesh: mesh, bird: flock.birds[b] };
        // Place on the orbit right away so a gull is never left sitting at the
        // tile centre (which is what made menu gulls look like they were lying
        // on the water) even before the first updateGulls call.
        positionGull(part);
        parts.push(part);
      }
      scene.add(group);
      gullFlocks[tile.id] = { flock: flock, group: group, parts: parts, dir: tile.dir, frame: Sphere.frame(tile.dir) };
    }
    for (var oldId in gullFlocks) {
      if (!needed.has(parseInt(oldId, 10))) {
        scene.remove(gullFlocks[oldId].group);
        delete gullFlocks[oldId];
      }
    }
  }

  // Place one gull on its orbit at the current gullTime. Shared by the build
  // step (so a gull is never left sitting at the tile centre) and the per-frame
  // update (so flocks keep flying).
  function positionGull(part) {
    var p = Birds.birdPosition(part.bird, gullTime);
    // tile-local coords: X = north, Y = east, Z = radial up
    part.mesh.position.set(p.n, p.e, p.alt);
    var h = p.heading;
    _up.set(0, 0, 1);
    _fwd.set(Math.cos(h), Math.sin(h), 0);
    _right.crossVectors(_up, _fwd);
    _basisM.makeBasis(_right, _up, _fwd);
    part.mesh.quaternion.setFromRotationMatrix(_basisM);
    var flap = p.flap * 0.8;
    part.mesh.userData.leftWing.rotation.z = flap;
    part.mesh.userData.rightWing.rotation.z = -flap;
  }

  function updateGulls(dt) {
    gullTime += dt;
    for (var flockId in gullFlocks) {
      var entry = gullFlocks[flockId];
      for (var j = 0; j < entry.parts.length; j++) {
        positionGull(entry.parts[j]);
      }
    }
  }

  // Horn signals over city blocks. Near a city, a two-tone horn sounds
  // periodically with distance-scaled loudness.
  function updateCityHorn(nowSec, planeState) {
    if (!Sound.isReady()) return;
    var dist = Traffic.nearestCityDistance(planeState.dir);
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
    var pos3 = Physics.posOf(planeState);
    var nearest = Infinity;
    for (var id in gullFlocks) {
      var entry = gullFlocks[id];
      var c = entry.flock.center;
      // flock centre in world space: tile surface point + tangent offsets
      var cx = entry.dir.x * (Sphere.RADIUS + c.alt) + entry.frame.north.x * c.n + entry.frame.east.x * c.e;
      var cy = entry.dir.y * (Sphere.RADIUS + c.alt) + entry.frame.north.y * c.n + entry.frame.east.y * c.e;
      var cz = entry.dir.z * (Sphere.RADIUS + c.alt) + entry.frame.north.z * c.n + entry.frame.east.z * c.e;
      var dx = cx - pos3.x;
      var dy = cy - pos3.y;
      var dz = cz - pos3.z;
      var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist < nearest) nearest = dist;
    }
    if (nearest > audible) return;
    var proximity = 1 - nearest / audible; // 0 far .. 1 close
    Sound.playGull(0.35 + proximity * 0.65);
    nextGullCrySec = nowSec + 7.0 + Math.random() * 9.0;
  }


  // Ships live over sea tiles only, rocking gently in place. Each ship gets
  // a holder oriented to its heading (tile-local frame); the mesh inside
  // keeps the flat rocking animation (x = pitch, z = roll, y = radial bob).
  // Rare sounds: low horn for large vessels, jingle for the small pleasure boat.
  function rebuildShipFlocks(ids) {
    var nowSec = shipTime;
    var needed = new Set();
    for (var i = 0; i < ids.length; i++) {
      var tile = Terrain.tiles[ids[i]];
      if (tile.region !== 'sea') continue;
      needed.add(tile.id);
      if (shipFlocks[tile.id]) continue;
      var ships = Ships.shipsForTile(tile.id);
      var group = makeTileGroup(tile.dir);
      var parts = [];
      for (var k = 0; k < ships.length; k++) {
        var ship = ships[k];
        var colorHex = colors[ship.colorIndex] || colors[0];
        var mesh = buildShipMesh(ship.type, colorHex);
        var holder = new THREE.Group();
        holder.position.set(ship.n, ship.e, 0);
        var h = ship.heading;
        // holder axes in tile-local coords: Z (forward) -> tangent dir,
        // Y (up) -> radial, X -> Y x Z
        _up.set(0, 0, 1);
        _fwd.set(Math.cos(h), Math.sin(h), 0);
        _right.crossVectors(_up, _fwd);
        _basisM.makeBasis(_right, _up, _fwd);
        holder.quaternion.setFromRotationMatrix(_basisM);
        holder.add(mesh);
        group.add(holder);
        parts.push({ holder: holder, mesh: mesh, ship: ship });
      }
      scene.add(group);
      shipFlocks[tile.id] = { ships: ships, parts: parts, group: group, dir: tile.dir, frame: Sphere.frame(tile.dir), nextSoundSec: nowSec + 4 + Math.random() * 20 };
    }
    for (var oldId in shipFlocks) {
      if (!needed.has(parseInt(oldId, 10))) {
        scene.remove(shipFlocks[oldId].group);
        delete shipFlocks[oldId];
      }
    }
  }

  function updateShips(dt) {
    shipTime += dt;
    var nowSec = shipTime;
    var pos3 = Physics.posOf(plane);
    for (var shipId in shipFlocks) {
      var entry = shipFlocks[shipId];
      for (var j = 0; j < entry.parts.length; j++) {
        var part = entry.parts[j];
        var ship = part.ship;
        var t = shipTime;
        part.holder.position.z = Math.sin(t * ship.bobSpeed + ship.phase) * ship.bobAmp * 0.5;
        part.mesh.rotation.z = Math.sin(t * ship.rollSpeed + ship.phase) * ship.rollAmp;
        part.mesh.rotation.x = Math.sin(t * ship.pitchSpeed + ship.phase * 1.3) * ship.pitchAmp;
      }
      // Rare sound, distance-scaled.
      var cn = 0, ce = 0, count = 0;
      for (var p = 0; p < entry.parts.length; p++) {
        cn += entry.parts[p].ship.n;
        ce += entry.parts[p].ship.e;
        count++;
      }
      if (count > 0) {
        cn /= count; ce /= count;
        var cx = entry.dir.x * Sphere.RADIUS + entry.frame.north.x * cn + entry.frame.east.x * ce;
        var cy = entry.dir.y * Sphere.RADIUS + entry.frame.north.y * cn + entry.frame.east.y * ce;
        var cz = entry.dir.z * Sphere.RADIUS + entry.frame.north.z * cn + entry.frame.east.z * ce;
        var dx = cx - pos3.x;
        var dy = cy - pos3.y;
        var dz = cz - pos3.z;
        var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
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

  // --- Orbit camera (hold LMB and drag) ---
  // Dragging with the left mouse button orbits the camera around the plane:
  // yaw rotates the chase offset around the radial up, pitch moves it towards
  // or away from overhead. The orbit persists after the button is released;
  // pressing "C" eases the offsets back to the default chase view.
  var ORBIT_DIST = Math.sqrt(28 * 28 + 11 * 11); // chase-camera radius around the plane
  var ORBIT_BASE_ELEV = Math.atan2(11, 28);      // chase-camera elevation above the local horizon
  var ORBIT_SENS = 0.005;                        // radians per pixel of drag
  var ORBIT_PITCH_MIN = -0.95;                   // towards overhead (keeps lookAt stable)
  var ORBIT_PITCH_MAX = 1.0;                     // towards below the plane (absolute cap)
  var orbit = { yaw: 0, pitch: 0, dragging: false, resetting: false, lastX: 0, lastY: 0 };

  // Keep the pitched camera above the surface: its radial offset from the
  // plane is ORBIT_DIST * sin(elevation), and elevation = base - pitch.
  function clampOrbit() {
    var bMax = ORBIT_PITCH_MAX;
    if (plane) {
      var elMin = Math.asin(Math.max(-1, Math.min(1, (6 - plane.alt) / ORBIT_DIST)));
      bMax = Math.min(bMax, ORBIT_BASE_ELEV - elMin);
      if (bMax < ORBIT_PITCH_MIN) bMax = ORBIT_PITCH_MIN;
    }
    orbit.pitch = Math.max(ORBIT_PITCH_MIN, Math.min(bMax, orbit.pitch));
  }

  function bindOrbitInput(canvas) {
    canvas.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || screen !== 'game') return;
      orbit.dragging = true;
      orbit.resetting = false;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      e.preventDefault();
    });
    window.addEventListener('mousemove', function (e) {
      if (!orbit.dragging) return;
      var dx = e.clientX - orbit.lastX;
      var dy = e.clientY - orbit.lastY;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      // Drag right -> camera swings round to the plane's right side;
      // drag up -> camera rises towards overhead.
      orbit.yaw -= dx * ORBIT_SENS;
      orbit.pitch += dy * ORBIT_SENS;
      clampOrbit();
    });
    window.addEventListener('mouseup', function (e) {
      if (e.button === 0) orbit.dragging = false;
    });
    // A focus loss can swallow the mouseup — never leave the drag stuck.
    window.addEventListener('blur', function () { orbit.dragging = false; });
  }

  // Ease the orbit offsets back to zero after "C" (frame-rate independent).
  function updateOrbitReset(dt) {
    if (!orbit.resetting) return;
    var f = Math.max(0, 1 - dt * 7);
    orbit.yaw *= f;
    orbit.pitch *= f;
    if (Math.abs(orbit.yaw) < 0.003 && Math.abs(orbit.pitch) < 0.003) {
      orbit.yaw = 0;
      orbit.pitch = 0;
      orbit.resetting = false;
    }
  }

  function updateCamera(planeState, dt) {
    var pos3 = Physics.posOf(planeState);
    var up = planeState.dir;
    var fwd = planeState.fwd;
    camera.up.set(up.x, up.y, up.z);
    var dist = 28;
    var height = 11;
    // Default chase offset: behind and above the plane.
    var ox = -fwd.x * dist + up.x * height;
    var oy = -fwd.y * dist + up.y * height;
    var oz = -fwd.z * dist + up.z * height;
    if (orbit.yaw !== 0 || orbit.pitch !== 0) {
      // Yaw the offset around the radial up ...
      var r1 = Sphere.rotateAround(up, { x: ox, y: oy, z: oz }, orbit.yaw);
      ox = r1.x; oy = r1.y; oz = r1.z;
      // ... then pitch it around (up x offset), towards/away from overhead.
      var pa = Sphere.normalize(Sphere.cross(up, { x: ox, y: oy, z: oz }));
      var r2 = Sphere.rotateAround(pa, { x: ox, y: oy, z: oz }, orbit.pitch);
      ox = r2.x; oy = r2.y; oz = r2.z;
    }
    var target = { x: pos3.x + ox, y: pos3.y + oy, z: pos3.z + oz };
    // Frame-rate independent smoothing: equals the old per-frame 0.12 lerp at
    // 60 fps, but closes the same fraction of the gap per real second at any
    // refresh rate — the camera lag no longer wobbles with frame pacing.
    var camK = Timestep.cameraSmoothing(dt);
    camera.position.x += (target.x - camera.position.x) * camK;
    camera.position.y += (target.y - camera.position.y) * camK;
    camera.position.z += (target.z - camera.position.z) * camK;
    // The default chase view looks 40 m ahead of the plane; the more the
    // camera is orbited away, the more the view centres on the plane itself.
    var k = Math.min(1, (Math.abs(orbit.yaw) + Math.abs(orbit.pitch)) / 0.5);
    var ahead = 40 * (1 - k);
    camera.lookAt(
      pos3.x + fwd.x * ahead,
      pos3.y + fwd.y * ahead,
      pos3.z + fwd.z * ahead
    );
  }

  function initMenu() {
    if (menuAnimId) return;
    document.body.classList.add('menu-mode');
    var canvas = document.getElementById('c');
    initScene(canvas);
    // planet surface + sky behind the start screen, built once around START_DIR
    var menuView = { dir: START_DIR, alt: 180 };
    updateTerrain(menuView);
    // Static menu camera: build a near, visible cloud band once (before the
    // first frame is rendered, so nothing can pop) instead of the far spawn
    // ring used in-game.
    updateClouds(menuView, { count: 46, minArc: 500, maxArc: 2400, keepArc: Infinity });
    updateSkyBodies(Sphere.posAt(menuView.dir, menuView.alt), menuView.dir);
    // couple of airplanes flying great circles at a distance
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
      var tangent = Sphere.tangentForward(START_DIR, heading);
      var dir = Sphere.moveAlong(START_DIR, tangent, dist / Sphere.RADIUS);
      var fwd = Sphere.parallelTransport(START_DIR, tangent, dir);
      var holder = new THREE.Group();
      holder.add(mesh);
      scene.add(holder);
      menuPlanes.push({ holder: holder, mesh: mesh, dir: dir, fwd: fwd, speed: speed, altitude: altitude });
    }
    bindSelectClicks();
    menuLoop();
  }

  function menuLoop() {
    menuAnimId = requestAnimationFrame(menuLoop);
    var dt = 0.016;
    menuTime += dt;
    // Keep the sea gulls flying in the menu backdrop too — otherwise they sit
    // frozen at their orbit build positions instead of circling.
    updateGulls(dt);
    for (var i = 0; i < menuPlanes.length; i++) {
      var mp = menuPlanes[i];
      // fly a great circle
      var dirOld = mp.dir;
      mp.dir = Sphere.moveAlong(mp.dir, mp.fwd, (mp.speed * dt) / (Sphere.RADIUS + mp.altitude));
      mp.fwd = Sphere.parallelTransport(dirOld, mp.fwd, mp.dir);
      var arc = Sphere.angleBetween(mp.dir, START_DIR) * Sphere.RADIUS;
      if (arc > 2600) {
        // respawn ~2200 m away on a random bearing
        var bearing = Math.random() * Math.PI * 2;
        var tangent = Sphere.tangentForward(START_DIR, bearing);
        mp.dir = Sphere.moveAlong(START_DIR, tangent, 2200 / Sphere.RADIUS);
        mp.fwd = Sphere.parallelTransport(START_DIR, tangent, mp.dir);
      }
      var pos3 = Sphere.posAt(mp.dir, mp.altitude);
      mp.holder.position.set(pos3.x, pos3.y, pos3.z);
      setHolderOrientation(mp.holder, mp.dir, mp.fwd);
    }
    // camera hovers over START_DIR looking ~800 m north along the surface,
    // so the curved hex horizon is visible
    var camPos = Sphere.posAt(START_DIR, 180);
    var f = Sphere.frame(START_DIR);
    var sway = Math.sin(menuTime * 0.12) * 30;
    camera.up.set(START_DIR.x, START_DIR.y, START_DIR.z);
    camera.position.set(
      camPos.x + f.east.x * sway,
      camPos.y + f.east.y * sway,
      camPos.z + f.east.z * sway
    );
    var lookDir = Sphere.moveAlong(START_DIR, Sphere.tangentForward(START_DIR, 0), 800 / Sphere.RADIUS);
    var lookPos = Sphere.posAt(lookDir, 150);
    camera.lookAt(lookPos.x, lookPos.y, lookPos.z);
    renderer.render(scene, camera);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function startUTurn() {
    if (uTurn || !plane) return;
    uTurn = { t: 0, duration: U_TURN_DURATION, e: 0 };
  }

  function updateUTurn(dt) {
    uTurn.t += dt;
    var t = Math.min(1, uTurn.t / uTurn.duration);
    var e = easeInOutCubic(t);
    // incremental: rotate fwd around dir by the eased delta, then move along
    var delta = Math.PI * (e - uTurn.e);
    uTurn.e = e;
    var dirOld = plane.dir;
    plane.fwd = Sphere.turnFwd(plane.dir, plane.fwd, delta);
    var arc = (plane.speed * dt) / (Sphere.RADIUS + plane.alt);
    plane.dir = Sphere.moveAlong(plane.dir, plane.fwd, arc);
    plane.fwd = Sphere.parallelTransport(dirOld, plane.fwd, plane.dir);
    plane.heading = Sphere.headingFromFwd(plane.dir, plane.fwd);
    plane.roll = Math.sin(Math.PI * e) * 0.9;
    plane.pitch = 0;
    if (t >= 1) {
      plane.roll = 0;
      uTurn = null;
    }
  }

  // One fixed physics step: controls -> physics -> ring checks -> crash check.
  // Runs at a constant Timestep.FIXED_DT regardless of the display refresh
  // rate, so the simulation is frame-rate independent.
  function physicsStep(fixedDt) {
    prevPlaneSnap = Timestep.snapshotPlane(plane);
    var ring = ringSet.rings[0];
    var prevPos = Physics.posOf(plane);
    var exhausted = fatigue.energy <= 0;
    var controls;
    if (autopilot && autopilot.enabled && !exhausted && !uTurn) {
      var autoOut = Autopilot.update(autopilot, plane, ring, fixedDt);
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
      plane = Physics.updatePlane(plane, outControls, fixedDt);
    } else if (uTurn) {
      // near-instant U-turn: roll out and back while heading swings 180 degrees
      updateUTurn(fixedDt);
    } else {
      plane = Physics.updatePlane(plane, controls, fixedDt);
    }
    currPlaneSnap = Timestep.snapshotPlane(plane);

    var currPos = Physics.posOf(plane);
    if (ring && Rings.checkRingPass(prevPos, currPos, ring)) {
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
      // Missed the ring: crossed the ring's plane without entering the hole.
      // Streak and streak multiplier are reset. Signed distance is a 3D dot
      // with the ring normal.
      var prevSigned = Sphere.dot(Sphere.sub(prevPos, ring.center), ring.normal);
      var curSigned = Sphere.dot(Sphere.sub(currPos, ring.center), ring.normal);
      if (prevSigned < 0 && curSigned >= 0) {
        recordTopScore();
        state.streak = 0;
      }
    }

    if (plane.alt <= 2 && !state.crashed) {
      state.crashed = true;
      recordTopScore();
      state.streak = 0;
      // respawn in place: keep dir/fwd, restore altitude
      plane.alt = 150;
      plane.pitch = 0;
      plane.roll = 0;
      plane.fallSpeed = 0;
      Input.clearKeys(inputState);
      // The crash restores the pilot fully.
      Fatigue.resetFatigue(fatigue);
      if (autopilot) Autopilot.reset(autopilot);
      setTimeout(function () { state.crashed = false; }, 1500);
      respawnedThisFrame = true;
    }
  }

  function loop(now) {
    if (!lastTime) lastTime = now;
    var dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    // Fixed-timestep physics with render interpolation: whole FIXED_DT steps
    // advance the simulation; the rendered state blends the states from
    // before and after the last step by the leftover fraction, so motion is
    // smooth at any frame rate and long stalls cannot teleport the plane.
    respawnedThisFrame = false;
    var stepped = Timestep.advance(stepTimer, dt, physicsStep);
    if (respawnedThisFrame || !prevPlaneSnap || !currPlaneSnap) {
      // A crash respawn repositions the plane — snap the interpolation
      // instead of blending across the teleport.
      prevPlaneSnap = Timestep.snapshotPlane(plane);
      currPlaneSnap = prevPlaneSnap;
    }
    // rp: interpolated render state (position, orientation, HUD numbers)
    var rp = Timestep.blendPlanes(prevPlaneSnap, currPlaneSnap, stepped.alpha);

    // --- Pilot fatigue + engine audio ---
    // The plain jet spends stamina 50% slower; other planes at full rate.
    Fatigue.updateFatigue(fatigue, dt * (selectedType === 'jet' ? 0.5 : 1.0));
    state.fatigue = fatigue.energy;
    state.autopilotEnabled = !!(autopilot && autopilot.enabled);
    // Engine hum pitch follows speed (rises on throttle, falls when slowing).
    Sound.setEngineSpeed((rp.speed - Physics.MIN_SPEED) / (Physics.MAX_SPEED - Physics.MIN_SPEED));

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

    var intensity = (rp.speed - Physics.MIN_SPEED) / 120;
    intensity = Math.max(0, Math.min(1, intensity));
    spawnParticles(intensity, rp);
    updateParticles(dt);

    updateTerrain(rp);
    updateClouds(rp);
    updateStorms(dt, rp);
    updateGulls(dt);
    updateGullAudio(now / 1000, rp);
    updateCityHorn(now / 1000, rp);
    updateShips(dt);

    // mayday alarm while falling at very low speed
    if (rp.speed < 35 && !state.crashed) {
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
    updateOrbitReset(dt);
    updateCamera(rp, dt);
    applyScreenShake();

    // sun & moon anchored to the local sky (fixed above the horizon anywhere)
    var planePos3 = Physics.posOf(rp);
    updateSkyBodies(planePos3, rp.dir);

    planeHolder.position.set(planePos3.x, planePos3.y, planePos3.z);
    setHolderOrientation(planeHolder, rp.dir, rp.fwd);
    planeMesh.rotation.x = -rp.pitch;
    planeMesh.rotation.z = -rp.roll;

    state.altitude = rp.alt;
    state.speed = rp.speed;
    state.heading = rp.heading;
    state.dir = rp.dir;
    state.distance += rp.speed * dt;
    state.flightTime += dt;
    state.nextRing = ringSet.rings[0] || null;
    if (state.nextRing) {
      state.arrowAngle = Rings.bearingTo(state.nextRing, planePos3, rp.dir, rp.fwd);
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

  // Demo mode (?demo): pick a plane type and colour at random and start the
  // flight right away, skipping the start and selection screens.
  function pickRandomPlane(type) {
    var t = type || planeTypes[Math.floor(Math.random() * planeTypes.length)];
    selectedIndex = planeTypes.indexOf(t);
    selectedColorIndex = Math.floor(Math.random() * colors.length);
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
    for (var i = 0; i < menuPlanes.length; i++) scene.remove(menuPlanes[i].holder);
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
    plane = Physics.createPlane({ dir: START_DIR, alt: 150, type: selectedType });
    stepTimer = Timestep.create();
    prevPlaneSnap = Timestep.snapshotPlane(plane);
    currPlaneSnap = Timestep.snapshotPlane(plane);
    respawnedThisFrame = false;
    inputState = Input.createInputState();
    ringSet = Rings.createRingSet(START_DIR, 150, 0);
    fatigue = Fatigue.createFatigueState();
    uTurn = null;
    orbit.yaw = 0;
    orbit.pitch = 0;
    orbit.dragging = false;
    orbit.resetting = false;
    terrainKey = ''; // force a terrain rebuild around the new position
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
    planeHolder = new THREE.Group();
    planeHolder.add(planeMesh);
    scene.add(planeHolder);
    initParticles();
    // Remove the ambient groups built for the menu scene before forgetting
    // them: otherwise their meshes stay in the scene as untracked orphans —
    // frozen gulls sitting at sea-tile centres for the whole game.
    for (var gid in gullFlocks) scene.remove(gullFlocks[gid].group);
    gullFlocks = {};
    gullTime = 0;
    for (var sid in shipFlocks) scene.remove(shipFlocks[sid].group);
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
    state.distance = 0;
    state.flightTime = 0;
    requestAnimationFrame(loop);
  }

  window.__game = {
    state: state,
    initMenu: initMenu,
    pickRandomPlane: pickRandomPlane,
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
      if (code === 'KeyC') {
        // Camera only: ease the orbit back to the default chase view.
        if (down && !cHeld && !orbit.dragging) orbit.resetting = true;
        cHeld = !!down;
        return;
      }
      if (!inputState) return;
      Input.setKey(inputState, code, down);
    },
    clearKeys: function () { Input.clearKeys(inputState); },
    start: start
  };
})();
