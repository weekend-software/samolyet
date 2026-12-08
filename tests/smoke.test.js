const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

const files = [
  'index.html',
  'package.json',
  'vendor/three.min.js',
  'src/main.js',
  'src/game.js',
  'src/hud.js',
  'src/audio.js',
  'src/logic/sphere.js',
  'src/logic/physics.js',
  'src/logic/terrain.js',
  'src/logic/rings.js',
  'src/logic/input.js',
  'src/logic/fatigue.js',
  'src/logic/birds.js',
  'src/logic/storms.js',
  'src/logic/traffic.js',
  'src/logic/ships.js',
  'src/logic/autopilot.js'
];

test('vendor/three.min.js exists and contains THREE', () => {
  const file = path.join(root, 'vendor', 'three.min.js');
  assert.ok(fs.existsSync(file), 'vendor/three.min.js missing');
  const content = fs.readFileSync(file, 'utf8');
  assert.ok(content.includes('THREE'), 'vendor/three.min.js does not contain THREE');
});

test('all source files exist', () => {
  for (const f of files) {
    assert.ok(fs.existsSync(path.join(root, f)), `${f} missing`);
  }
});

test('index.html loads scripts in dependency order', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const order = ['vendor/three.min.js', 'src/logic/sphere.js', 'src/logic/physics.js', 'src/logic/terrain.js', 'src/logic/rings.js', 'src/logic/input.js', 'src/logic/radio.js', 'src/logic/fatigue.js', 'src/logic/birds.js', 'src/logic/storms.js', 'src/logic/traffic.js', 'src/logic/autopilot.js', 'src/logic/ships.js', 'src/hud.js', 'src/audio.js', 'src/game.js', 'src/main.js'];
  let last = -1;
  for (const src of order) {
    const idx = html.indexOf(src);
    assert.ok(idx > last, `script ${src} not found or out of order`);
    last = idx;
  }
});
