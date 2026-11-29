// Placeholder scene for Task 1. Replaced in Task 6.
(function () {
  function initScene(canvas) {
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87b5e0);
    scene.fog = new THREE.Fog(0x87b5e0, 200, 1800);
    var camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 5000);
    camera.position.set(0, 160, 40);
    camera.lookAt(0, 150, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    var dir = new THREE.DirectionalLight(0xffffff, 0.8);
    dir.position.set(100, 200, 50);
    scene.add(dir);
    return { renderer: renderer, scene: scene, camera: camera };
  }

  function buildPlane() {
    var group = new THREE.Group();
    var mat = new THREE.MeshLambertMaterial({ color: 0xe74c3c, flatShading: true });
    var fuselage = new THREE.Mesh(new THREE.BoxGeometry(2, 1.5, 8), mat);
    group.add(fuselage);
    var wing = new THREE.Mesh(new THREE.BoxGeometry(10, 0.3, 2.5), mat);
    wing.position.set(0, 0, 0.5);
    group.add(wing);
    return group;
  }

  function animate() {
    var ctx = window.__game.ctx;
    ctx.renderer.render(ctx.scene, ctx.camera);
    requestAnimationFrame(animate);
  }

  window.__game = {
    ctx: null,
    start: function () {
      var canvas = document.getElementById('c');
      var ctx = initScene(canvas);
      var plane = buildPlane();
      ctx.scene.add(plane);
      window.__game.ctx = ctx;
      window.__game.plane = plane;
      animate();
    }
  };
})();
