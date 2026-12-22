const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '../src/ui', file), 'utf8');
const { ICONS, GESTURES, gesture, frameAt } = new Function(`${read('icons.js')}${read('motion.js')}; return { ICONS, GESTURES, gesture, frameAt };`)();

const REST = { x: 0, y: 0, turn: 0, sx: 1, sy: 1, alpha: 1, draw: 1 };
const numbers = (pose) => Object.entries(pose).filter(([name]) => name !== 'at' && name !== 'd' && name !== 'back' && name !== 'dash');

test('cada icono tiene un gesto propio que mueve piezas que existen', () => {
  assert.deepEqual(Object.keys(ICONS).filter((name) => !GESTURES[name]), []);
  assert.deepEqual(Object.keys(GESTURES).filter((name) => !ICONS[name]), []);
  for (const glyph of Object.keys(ICONS)) {
    const count = ICONS[glyph].match(/<\w+/g).length;
    let moved = false;
    for (let t = 0.02; t < 1; t += 0.02) {
      const { extra = [], clip, ...pieces } = gesture(glyph, t);
      for (const [piece, pose] of Object.entries(pieces)) {
        assert.ok(piece === 'all' || Number(piece) < count, `${glyph}: no hay pieza ${piece}`);
        for (const [name, value] of numbers(pose)) assert.ok(Number.isFinite(value), `${glyph} ${piece}.${name}`);
        moved ||= numbers(pose).some(([name, value]) => Math.abs(value - (REST[name] ?? 0)) > 0.05);
      }
      for (const pose of extra) for (const [name, value] of numbers(pose)) assert.ok(Number.isFinite(value), `${glyph} extra.${name}`);
      moved ||= extra.some((pose) => pose.alpha > 0.3);
    }
    assert.ok(moved, `${glyph} no se mueve`);
  }
});

test('los gestos acaban en reposo, sin salto', () => {
  for (const glyph of Object.keys(ICONS)) {
    assert.deepEqual(gesture(glyph, 1), {});
    const { extra = [], clip, ...pieces } = gesture(glyph, 0.999);
    for (const [piece, pose] of Object.entries(pieces)) {
      for (const [name, value] of numbers(pose)) {
        if (name === 'turn') assert.ok(Math.abs(Math.sin(value * 10)) < 0.05 || Math.abs(value % (Math.PI / 5)) < 0.05 || Math.PI / 5 - Math.abs(value % (Math.PI / 5)) < 0.05, `${glyph} ${piece}.turn`);
        else assert.ok(Math.abs(value - (REST[name] ?? 0)) < 0.06, `${glyph} ${piece}.${name} = ${value}`);
      }
    }
    for (const pose of extra) assert.ok(pose.alpha < 0.06, `${glyph}: el trazo añadido no se va`);
  }
});

test('los fotogramas respetan su duración', () => {
  assert.deepEqual([0, 99, 100, 299, 300, 399].map((ms) => frameAt([100, 200], ms)), [0, 0, 1, 1, 0, 0]);
});
