const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/fatigue.js');
const { createFatigueState, updateFatigue, resetFatigue, FATIGUE_DURATION, WARN_PCT, START_ENERGY } = globalThis.Fatigue;

test('createFatigueState starts full and un-warned', () => {
  const s = createFatigueState();
  assert.strictEqual(s.energy, START_ENERGY);
  assert.strictEqual(s.warned, false);
});

test('fatigue depletes linearly by dt / FATIGUE_DURATION', () => {
  const s = createFatigueState();
  const before = s.energy;
  updateFatigue(s, 1);
  const expected = START_ENERGY - (1 / FATIGUE_DURATION) * 100;
  assert.ok(Math.abs(s.energy - expected) < 1e-9, `energy should be ${expected}, got ${s.energy}`);
  assert.ok(before > s.energy, 'energy should decrease');
});

test('fatigue is fully spent after FATIGUE_DURATION seconds', () => {
  const s = createFatigueState();
  updateFatigue(s, FATIGUE_DURATION);
  assert.strictEqual(s.energy, 0, `energy should reach 0 after ${FATIGUE_DURATION}s, got ${s.energy}`);
});

test('fatigue never drops below zero', () => {
  const s = createFatigueState();
  updateFatigue(s, FATIGUE_DURATION * 3);
  assert.ok(s.energy >= 0, `energy should not go below 0, got ${s.energy}`);
});

test('warned transition fires once when crossing below WARN_PCT', () => {
  const s = createFatigueState();
  // Jump straight below the threshold.
  const tr = updateFatigue(s, (1 - WARN_PCT / 100) * FATIGUE_DURATION + 0.001);
  assert.strictEqual(tr.warned, true, 'should warn on crossing below 25%');
  // No further warnings after that.
  const tr2 = updateFatigue(s, 1);
  assert.strictEqual(tr2.warned, false, 'should not warn repeatedly');
});

test('exhausted transition fires once when reaching zero', () => {
  const s = createFatigueState();
  const tr = updateFatigue(s, FATIGUE_DURATION + 0.001);
  assert.strictEqual(tr.exhausted, true, 'should exhaust at 0%');
  const tr2 = updateFatigue(s, 1);
  assert.strictEqual(tr2.exhausted, false, 'should not exhaust repeatedly');
});

test('no transition fires while comfortably above the thresholds', () => {
  const s = createFatigueState();
  const tr = updateFatigue(s, 1);
  assert.strictEqual(tr.warned, false);
  assert.strictEqual(tr.exhausted, false);
});

test('resetFatigue restores energy to full', () => {
  const s = createFatigueState();
  updateFatigue(s, FATIGUE_DURATION);
  assert.strictEqual(s.energy, 0);
  resetFatigue(s);
  assert.strictEqual(s.energy, START_ENERGY);
  assert.strictEqual(s.warned, false);
});

test('FATIGUE_DURATION is 120s and WARN_PCT is 25', () => {
  assert.strictEqual(FATIGUE_DURATION, 120);
  assert.strictEqual(WARN_PCT, 25);
});

test('restoreStamina adds the percentage and caps at 100', () => {
  const s = createFatigueState();
  s.energy = 60;
  Fatigue.restoreStamina(s, 20);
  assert.strictEqual(s.energy, 80);
  Fatigue.restoreStamina(s, 30);
  assert.strictEqual(s.energy, 100, 'should cap at 100');
});

test('restoreStamina on full stamina stays at 100', () => {
  const s = createFatigueState();
  Fatigue.restoreStamina(s, 20);
  assert.strictEqual(s.energy, 100);
});
