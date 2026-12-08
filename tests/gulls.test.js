// Regression guards for the "gull lying at the sea-tile centre" bug:
//  1. gulls must be placed on their orbit at build time (never left at the
//     tile-group origin, which read as a gull lying on the water);
//  2. the menu backdrop must animate gulls, so they fly there too;
//  3. start() must remove menu-built gull/ship groups from the scene instead
//     of orphaning them (frozen gulls used to leak into the game).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'src', 'game.js'), 'utf8');

// Slice out one function body: from its declaration to the next 2-space-indent
// function declaration (everything in game.js lives inside one IIFE).
function bodyOf(name) {
  const start = game.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `function ${name} not found in src/game.js`);
  const next = game.indexOf('\n  function ', start + 1);
  return game.slice(start, next >= 0 ? next : game.length);
}

test('gulls are placed on their orbit when built, never at the tile centre', () => {
  const body = bodyOf('rebuildGullFlocks');
  assert.ok(
    body.includes('positionGull(part)'),
    'rebuildGullFlocks must place each gull via positionGull() at build time'
  );
});

test('the menu loop animates gulls so they fly in the backdrop', () => {
  const body = bodyOf('menuLoop');
  assert.ok(/updateGulls\(/.test(body), 'menuLoop must call updateGulls() each frame');
});

test('start() removes menu gull/ship groups instead of orphaning them', () => {
  const body = bodyOf('start');
  assert.ok(
    /for \(var gid in gullFlocks\) scene\.remove\(gullFlocks\[gid\]\.group\);/.test(body),
    'start() must scene.remove() every tracked gull group before clearing gullFlocks'
  );
  assert.ok(
    /for \(var sid in shipFlocks\) scene\.remove\(shipFlocks\[sid\]\.group\);/.test(body),
    'start() must scene.remove() every tracked ship group before clearing shipFlocks'
  );
  // the removals must happen before the maps are cleared
  assert.ok(
    body.indexOf('scene.remove(gullFlocks[gid].group)') < body.indexOf('gullFlocks = {}'),
    'gull groups must be removed from the scene before gullFlocks is cleared'
  );
});