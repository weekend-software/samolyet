// Entry point — wires keyboard input, boots the start-screen world, or jumps
// straight into a flight on a random plane when the page is opened with
// ?demo (auto-start demo mode, skipping the start and selection screens).
window.addEventListener('load', function () {
  if (!window.__game) return;
  var demo = new URLSearchParams(window.location.search).has('demo');
  if (demo) {
    var types = ['jet', 'biplane', 'fighter'];
    window.__game.pickRandomPlane(types[Math.floor(Math.random() * types.length)]);
    window.__game.start();
  } else if (window.__game.initMenu) {
    window.__game.initMenu();
  }
});

window.addEventListener('keydown', function (e) {
  if (e.code === 'Space' || e.code.indexOf('Arrow') === 0) e.preventDefault();
  if (window.__game && window.__game.setKey) window.__game.setKey(e.code, true);
});

window.addEventListener('keyup', function (e) {
  if (window.__game && window.__game.setKey) window.__game.setKey(e.code, false);
});

window.addEventListener('blur', function () {
  if (window.__game && window.__game.clearKeys) window.__game.clearKeys();
});
