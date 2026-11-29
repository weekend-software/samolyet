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
  var state = {
    score: 0,
    ringsPassed: 0,
    streak: 0,
    altitude: 150,
    speed: 60,
    nextRing: null,
    arrowAngle: 0,
    crashed: false
  };

  function initScene(canvas) {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87b5e0);
    scene.fog = new THREE.Fog(0x87b5e0, 200, 1800);
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 5000);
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

  function buildPlane() {
    var group = new THREE.Group();
    var mat = new THREE.MeshLambertMaterial({ color: 0xe74c3c, flatShading: true });
    var dark = new THREE.MeshLambertMaterial({ color: 0x2c3e50, flatShading: true });
    var fuselage = new THREE.Mesh(new THREE.BoxGeometry(2, 1.5, 9), mat);
    group.add(fuselage);
    var nose = new THREE.Mesh(new THREE.ConeGeometry(1, 3, 4), mat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0, 6);
    group.add(nose);
    var wing = new THREE.Mesh(new THREE.BoxGeometry(11, 0.3, 2.6), mat);
    wing.position.set(0, 0, 0.5);
    group.add(wing);
    var tail = new THREE.Mesh(new THREE.BoxGeometry(4, 0.25, 1.8), dark);
    tail.position.set(0, 0, -4.5);
    group.add(tail);
    var vstab = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 1.6), dark);
    vstab.position.set(0, 1.2, -4.5);
    group.add(vstab);
    group.rotation.order = 'YXZ';
    return group;
  }

  function buildTerrainChunk(ix, iz) {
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
      if (dx * dx + dz * dz > 1800 * 1800) {
        scene.remove(clouds[i]);
        clouds.splice(i, 1);
      }
    }
    while (clouds.length < 20) {
      var cloud = buildCloud();
      var angle = Math.random() * Math.PI * 2;
      var dist = 200 + Math.random() * 1300;
      cloud.position.set(
        planeState.pos.x + Math.cos(angle) * dist,
        150 + Math.random() * 110,
        planeState.pos.z + Math.sin(angle) * dist
      );
      scene.add(cloud);
      clouds.push(cloud);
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

  function loop(now) {
    if (!lastTime) lastTime = now;
    var dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    var controls = Input.getControls(inputState);
    var prevPos = { x: plane.pos.x, y: plane.pos.y, z: plane.pos.z };
    plane = Physics.updatePlane(plane, controls, dt);

    var ring = ringSet.rings[0];
    if (ring && Rings.checkRingPass(prevPos, plane.pos, ring)) {
      state.streak++;
      state.score += Rings.ringScore(state.streak);
      state.ringsPassed++;
      Rings.advanceRing(ringSet, Math.random);
    }

    if (plane.pos.y <= 2 && !state.crashed) {
      state.crashed = true;
      state.streak = 0;
      plane.pos.y = 150;
      plane.pitch = 0;
      plane.roll = 0;
      Input.clearKeys(inputState);
      setTimeout(function () { state.crashed = false; }, 1500);
    }

    var intensity = (plane.speed - Physics.MIN_SPEED) / (Physics.MAX_SPEED - Physics.MIN_SPEED);
    intensity = Math.max(0, Math.min(1, intensity));
    spawnParticles(intensity, plane);
    updateParticles(dt);

    updateTerrain(plane);
    updateClouds(plane);
    updateRings(ringSet);
    updateRouteGuideRings(ringSet);
    updateCamera(plane);

    planeMesh.position.set(plane.pos.x, plane.pos.y, plane.pos.z);
    planeMesh.rotation.y = plane.heading;
    planeMesh.rotation.x = -plane.pitch;
    planeMesh.rotation.z = -plane.roll;

    state.altitude = plane.pos.y;
    state.speed = plane.speed;
    state.nextRing = ringSet.rings[0] || null;
    if (state.nextRing) {
      state.arrowAngle = Rings.bearingTo(state.nextRing, plane.pos, plane.heading);
    } else {
      state.arrowAngle = 0;
    }

    if (window.__hud && window.__hud.update) window.__hud.update(state);

    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }

  window.__game = {
    state: state,
    setKey: function (code, down) { Input.setKey(inputState, code, down); },
    clearKeys: function () { Input.clearKeys(inputState); },
    start: function () {
      if (window.__game._started) return;
      window.__game._started = true;
      var canvas = document.getElementById('c');
      initScene(canvas);
      plane = Physics.createPlane();
      inputState = Input.createInputState();
      ringSet = Rings.createRingSet();
      planeMesh = buildPlane();
      scene.add(planeMesh);
      initParticles();
      lastTime = 0;
      requestAnimationFrame(loop);
    }
  };
})();
