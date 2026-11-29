// Pure input logic — no DOM dependency.
(function () {
  function createInputState() {
    return { keys: {}, pitch: 0, roll: 0 };
  }

  function recompute(state) {
    const k = state.keys;
    state.pitch = (k.KeyW ? 1 : 0) + (k.KeyS ? -1 : 0);
    state.roll = (k.KeyD ? 1 : 0) + (k.KeyA ? -1 : 0);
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
    return { pitch: state.pitch, roll: state.roll };
  }

  globalThis.Input = {
    createInputState: createInputState,
    setKey: setKey,
    getControls: getControls,
    clearKeys: clearKeys
  };
})();
