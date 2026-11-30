const test = require('node:test');
const assert = require('node:assert');
require('../src/logic/radio.js');
const { generateMessage, TOWERS, CALLSIGNS, INSTRUCTIONS } = globalThis.Radio;

test('generateMessage returns a radio message string', () => {
  const msg = generateMessage(() => 0.5);
  assert.match(msg, /radio tower/);
  assert.match(msg, /,/);
});

test('generateMessage includes callsign, tower and instruction', () => {
  const msg = generateMessage(() => 0);
  assert.ok(msg.includes(CALLSIGNS[0]), `missing callsign, got ${msg}`);
  assert.ok(msg.includes(TOWERS[0]), `missing tower, got ${msg}`);
  assert.ok(msg.includes(INSTRUCTIONS[0]), `missing instruction, got ${msg}`);
});

test('generateMessage is deterministic with a seeded rng', () => {
  const a = generateMessage(() => 0.25);
  const b = generateMessage(() => 0.25);
  assert.strictEqual(a, b);
});

test('generateMessage picks different values across the rng range', () => {
  const seen = new Set();
  for (let i = 0; i < 100; i++) seen.add(generateMessage(() => i / 100));
  assert.ok(seen.size > 5, `expected varied messages, got ${seen.size}`);
});
