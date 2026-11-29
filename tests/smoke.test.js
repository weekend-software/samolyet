const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('vendor/three.min.js exists and contains THREE', () => {
  const file = path.join(root, 'vendor', 'three.min.js');
  assert.ok(fs.existsSync(file), 'vendor/three.min.js missing');
  const content = fs.readFileSync(file, 'utf8');
  assert.ok(content.includes('THREE'), 'vendor/three.min.js does not contain THREE');
});

test('src/main.js exists', () => {
  assert.ok(fs.existsSync(path.join(root, 'src', 'main.js')), 'src/main.js missing');
});
