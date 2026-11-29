// Entry point — starts the game and wires keyboard input.
window.addEventListener('load', function () {
  if (window.__game && window.__game.start) window.__game.start();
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
