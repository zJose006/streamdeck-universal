const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { EN, t, setLanguage } = require('../src/ui/i18n');
const { TEMPLATES, presets } = require('../src/templates');
const actions = require('../src/actions')({ obs: { state: { inputs: [], scenes: [] } } });

const read = (file) => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
// Se escriben igual en los dos idiomas.
const SAME = new Set(['StreamDeck Universal', 'Ctrl', 'C', 'V', 'Z', 'F', 'Auto', 'Español', 'English', 'Idioma / Language', 'Deck', 'Apps', 'OBS', 'Soundpad', 'Spotify', 'Discord', 'discord.exe',
  '500', '100', '5', 'Terminal', 'Git', 'Emoji', 'GIF', 'Commit', 'Chat', '−10 s', '+10 s', 'Auto layout', 'Plugin', 'Plugins', 'General']);

test('todos los textos tienen traducción al inglés', () => {
  const texts = [];
  for (const file of [...fs.readdirSync(path.join(__dirname, '../src')).filter((f) => f.endsWith('.js')), 'ui/ui.js']) {
    for (const [, single, double] of read(file).matchAll(/\bt\((?:'((?:[^'\\]|\\.)*)'|"([^"]*)")/g)) texts.push((single ?? double).replaceAll('\\n', '\n').replaceAll("\\'", "'"));
  }
  const html = read('ui/index.html').replace(/<head>[\s\S]*<\/head>/, '');
  for (const [, text] of html.matchAll(/>([^<>]+)</g)) texts.push(text.trim());
  for (const [, text] of html.matchAll(/ (?:title|aria-label|placeholder|alt)="([^"]+)"/g)) texts.push(text);
  for (const [, text] of read('remote/index.html').matchAll(/\{\{(.+?)\}\}/g)) if (text !== 'lang') texts.push(text);
  for (const action of Object.values(actions)) {
    texts.push(action.group, action.name, action.tooltip);
    for (const field of action.fields || []) texts.push(field.label, field.placeholder, ...(field.options || []).map(([, name]) => name));
  }
  for (const { name, keys, extra = [] } of Object.values(TEMPLATES)) texts.push(name, ...[...keys, ...extra].filter(Array.isArray).map(([title]) => title));
  const names = new Set(Object.values(TEMPLATES).map(({ name }) => name).filter((name) => !['Navegador', 'Explorador'].includes(name))); // marcas
  assert.deepEqual([...new Set(texts)].filter((text) => text && !Object.hasOwn(EN, text) && !SAME.has(text) && !names.has(text)), []);
});

test('cada traducción conserva sus huecos', () => {
  const holes = (text) => (text.match(/\{\d\}/g) || []).sort().join();
  for (const [spanish, english] of Object.entries(EN)) assert.equal(holes(english), holes(spanish), spanish);
});

test('en inglés cambian los nombres y los atajos de Office, no los demás códigos', () => {
  const list = (id) => presets(id).map(({ key }) => [key.title, key.settings.label, key.settings.keys]);
  const spanish = list('vscode');
  setLanguage('en');
  try {
    assert.equal(t('Página {0}', 3), 'Page 3');
    assert.deepEqual(list('word')[0], ['Bold', 'Ctrl + B', [17, 66]]);
    assert.deepEqual(list('vscode').map((key) => key[2]), spanish.map((key) => key[2]));
    assert.equal(list('vscode')[2][1], 'Ctrl + Shift + P');
  } finally {
    setLanguage('es');
  }
  assert.deepEqual(list('word')[0], ['Negrita', 'Ctrl + N', [17, 78]]);
});
