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
