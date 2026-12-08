const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

// The stamina fill is positioned by the `#fatigue-meter .fatigue-fill` rule.
// If the element does not carry that class the rule is ignored, the fill falls
// back to normal flow (anchored to the top) and drains from the bottom.
test('fatigue fill element carries the class used by its CSS rule', () => {
  const match = html.match(/<div[^>]*id="fatigue-fill"[^>]*>/);
  assert.ok(match, 'fatigue-fill element is missing');
  const classAttr = match[0].match(/\bclass="([^"]*)"/);
  const classes = classAttr ? classAttr[1].split(/\s+/) : [];
  assert.ok(
    classes.includes('fatigue-fill'),
    `#fatigue-fill must have class "fatigue-fill" so its CSS applies; got class="${classes.join(' ')}"`
  );
});

test('fatigue value element carries the class used by its CSS rule', () => {
  const match = html.match(/<div[^>]*id="hud-fatigue"[^>]*>/);
  assert.ok(match, 'hud-fatigue element is missing');
  const classAttr = match[0].match(/\bclass="([^"]*)"/);
  const classes = classAttr ? classAttr[1].split(/\s+/) : [];
  assert.ok(
    classes.includes('fatigue-val'),
    `#hud-fatigue must have class "fatigue-val" so its CSS applies; got class="${classes.join(' ')}"`
  );
});

test('fatigue fill is anchored to the bottom and drains from the top', () => {
  const rule = html.match(/#fatigue-meter\s+\.fatigue-fill\s*\{([^}]*)\}/);
  assert.ok(rule, 'fatigue-fill CSS rule is missing');
  assert.match(rule[1], /(^|;)\s*bottom:\s*0(;|$)/, 'fill must be anchored with bottom: 0');
});

// --- HUD rework: GPS (coords, top center), tablet (score, 1x2 GPS), radio tablet ---

test('gps device shows sphere coordinates and sits top center', () => {
  for (const id of ['hud-lat', 'hud-lon', 'hud-alt']) {
    assert.ok(html.includes(`id="${id}"`), `#${id} is missing`);
  }
  const rule = html.match(/#gps-device\s*\{([^}]*)\}/);
  assert.ok(rule, 'gps-device CSS rule is missing');
  assert.match(rule[1], /left:\s*50%/, 'gps-device must be horizontally centered');
  assert.match(rule[1], /top:\s*14px/, 'gps-device must sit at the top');
  assert.match(rule[1], /width:\s*var\(--gps-w\)/, 'gps-device width must use the GPS base unit');
  assert.match(rule[1], /height:\s*var\(--gps-h\)/, 'gps-device height must use the GPS base unit');
});

test('tablet device is 1 GPS wide and 2 GPS tall', () => {
  assert.ok(html.includes('id="tablet-device"'), 'tablet-device element is missing');
  const rule = html.match(/#tablet-device\s*\{([^}]*)\}/);
  assert.ok(rule, 'tablet-device CSS rule is missing');
  assert.match(rule[1], /width:\s*var\(--gps-w\)/, 'tablet width must be 1 GPS wide');
  assert.match(rule[1], /height:\s*calc\(var\(--gps-h\)\s*\*\s*2\)/, 'tablet height must be 2 GPS tall');
  // score & extra data live on the tablet now
  for (const id of ['hud-score', 'hud-top', 'hud-rings', 'hud-streak', 'hud-multiplier', 'hud-dist', 'hud-time']) {
    assert.ok(html.includes(`id="${id}"`), `#${id} is missing`);
  }
});

test('radio tablet sits top left and is hidden in menu mode', () => {
  const rule = html.match(/#radio-notification\s*\{([^}]*)\}/);
  assert.ok(rule, 'radio-notification CSS rule is missing');
  assert.match(rule[1], /left:\s*14px/, 'radio tablet must sit at the top left');
  assert.match(rule[1], /top:\s*14px/, 'radio tablet must sit at the top');
  assert.doesNotMatch(rule[1], /display:\s*none/, 'radio tablet must be persistent, not display:none');
  const menuRule = html.match(/body\.menu-mode[^{]*\{[^}]*\}/);
  assert.ok(menuRule, 'menu-mode CSS rule is missing');
  assert.ok(menuRule[0].includes('#tablet-device'), 'menu-mode must hide the tablet');
  assert.ok(menuRule[0].includes('#radio-notification'), 'menu-mode must hide the radio tablet');
});
