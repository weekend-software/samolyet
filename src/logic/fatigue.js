// Pure pilot fatigue logic — no DOM dependency.
// Tracks the pilot's stamina/energy, which depletes steadily over the session
// and drives the yawning (below WARN_PCT) and pass-out (at 0%) behaviours.
(function () {
  // Energy is 100 (fresh) down to 0 (exhausted). It depletes linearly and is
  // fully spent after FATIGUE_DURATION seconds.
  const FATIGUE_DURATION = 120; // seconds: 100% -> 0%
  // Below WARN_PCT the pilot starts yawning (losing focus on the controls).
  const WARN_PCT = 25;
  const ZERO_PCT = 0;
  const START_ENERGY = 100;

  function createFatigueState() {
    return { energy: START_ENERGY, warned: false };
  }

  // Deplete energy by dt seconds. Returns an object describing any threshold
  // crossings this tick so the caller can react (trigger a yawn, pass out):
  //   { warned: bool, exhausted: bool }
  function updateFatigue(state, dt) {
    dt = dt || 0;
    var prevEnergy = state.energy;
    // Linear depletion: 100 over FATIGUE_DURATION seconds.
    state.energy = Math.max(ZERO_PCT, prevEnergy - (dt / FATIGUE_DURATION) * 100);
    var transitions = { warned: false, exhausted: false };
    if (state.energy <= WARN_PCT && prevEnergy > WARN_PCT) transitions.warned = true;
    if (state.energy <= ZERO_PCT && prevEnergy > ZERO_PCT) transitions.exhausted = true;
    return transitions;
  }

  // Add `percent` points of the 0..100 scale to the current energy, capped at
  // full. Used when passing a ring to reward the pilot.
  function restoreStamina(state, percent) {
    const gain = (percent / 100) * START_ENERGY;
    state.energy = Math.min(START_ENERGY, state.energy + gain);
  }

  function resetFatigue(state) {
    state.energy = START_ENERGY;
    state.warned = false;
  }

  globalThis.Fatigue = {
    FATIGUE_DURATION: FATIGUE_DURATION,
    WARN_PCT: WARN_PCT,
    ZERO_PCT: ZERO_PCT,
    START_ENERGY: START_ENERGY,
    createFatigueState: createFatigueState,
    updateFatigue: updateFatigue,
    resetFatigue: resetFatigue,
    restoreStamina: restoreStamina
  };
})();
