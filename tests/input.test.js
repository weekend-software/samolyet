const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/input.js');
const { createInputState, setKey, getControls, clearKeys } = globalThis.Input;

test('createInputState returns a state with all fields', () => {
  const s = createInputState();
  assert.ok(s.keys && typeof s.keys === 'object');
  assert.strictEqual(s.pitch, 0);
  assert.strictEqual(s.roll, 0);
  assert.strictEqual(s.speed, 0);
});

test('setKey KeyW true → pitch -1 (nose down)', () => {
  const s = createInputState();
  setKey(s, 'KeyW', true);
  assert.strictEqual(getControls(s).pitch, -1);
});

test('setKey KeyS true → pitch +1 (nose up)', () => {
  const s = createInputState();
  setKey(s, 'KeyS', true);
  assert.strictEqual(getControls(s).pitch, 1);
});

test('setKey KeyA true → roll +1 (seek left)', () => {
  const s = createInputState();
  setKey(s, 'KeyA', true);
  assert.strictEqual(getControls(s).roll, 1);
});

test('setKey KeyD true → roll -1 (seek right)', () => {
  const s = createInputState();
  setKey(s, 'KeyD', true);
  assert.strictEqual(getControls(s).roll, -1);
});

test('W and S cancel out', () => {
  const s = createInputState();
  setKey(s, 'KeyW', true);
  setKey(s, 'KeyS', true);
  assert.strictEqual(getControls(s).pitch, 0);
});

test('A and D cancel out', () => {
  const s = createInputState();
  setKey(s, 'KeyA', true);
  setKey(s, 'KeyD', true);
  assert.strictEqual(getControls(s).roll, 0);
});

test('unknown keys are ignored', () => {
  const s = createInputState();
  setKey(s, 'KeyX', true);
  assert.strictEqual(getControls(s).pitch, 0);
  assert.strictEqual(getControls(s).roll, 0);
});

test('releasing a key removes its effect', () => {
  const s = createInputState();
  setKey(s, 'KeyW', true);
  setKey(s, 'KeyW', false);
  assert.strictEqual(getControls(s).pitch, 0);
});

test('clearKeys clears all held keys', () => {
  const s = createInputState();
  setKey(s, 'KeyW', true);
  setKey(s, 'KeyA', true);
  clearKeys(s);
  assert.strictEqual(getControls(s).pitch, 0);
  assert.strictEqual(getControls(s).roll, 0);
});

test('setKey KeyC true → speed +1', () => {
  const s = createInputState();
  setKey(s, 'KeyC', true);
  assert.strictEqual(getControls(s).speed, 1);
});

test('setKey KeyZ true → speed -1', () => {
  const s = createInputState();
  setKey(s, 'KeyZ', true);
  assert.strictEqual(getControls(s).speed, -1);
});

test('KeyC and KeyZ cancel out', () => {
  const s = createInputState();
  setKey(s, 'KeyC', true);
  setKey(s, 'KeyZ', true);
  assert.strictEqual(getControls(s).speed, 0);
});

test('getControls includes speed field', () => {
  const s = createInputState();
  assert.ok('speed' in getControls(s));
});
