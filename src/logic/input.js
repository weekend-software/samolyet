// Pure input logic — no DOM dependency.
(function () {
  function createInputState() {
    return { keys: {}, pitch: 0, roll: 0, speed: 0 };
  }

  function recompute(state) {
    const k = state.keys;
    state.pitch = (k.KeyS ? 1 : 0) + (k.KeyW ? -1 : 0);
    state.roll = (k.KeyA ? 1 : 0) + (k.KeyD ? -1 : 0);
    state.speed = (k.KeyC ? 1 : 0) + (k.KeyZ ? -1 : 0);
  }

  function setKey(state, code, down) {
    state.keys[code] = !!down;
    recompute(state);
  }

  function clearKeys(state) {
    state.keys = {};
    recompute(state);
  }

  function getControls(state) {
    return { pitch: state.pitch, roll: state.roll, speed: state.speed };
  }

  globalThis.Input = {
    createInputState: createInputState,
    setKey: setKey,
    getControls: getControls,
    clearKeys: clearKeys
  };
})();
