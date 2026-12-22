const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { TEMPLATES } = require('../src/templates');

// Explorador viene siempre con Windows; de Clipchamp no hay logo libre.
const WITHOUT = ['explorer', 'clipchamp'];

test('cada programa trae su logo, y es una imagen sin nada externo', () => {
  for (const id of [...Object.keys(TEMPLATES).filter((key) => !WITHOUT.includes(key)), 'obs']) {
    const svg = fs.readFileSync(path.join(__dirname, '../src/ui/logos', `${id}.svg`), 'utf8');
    assert.match(svg, /^<svg [^>]*viewBox=/, id);
    assert.doesNotMatch(svg, /<script|<image|href="http|currentColor/, id);
  }
});
