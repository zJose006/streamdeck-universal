const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { TEMPLATES, fromTemplate, presetKey, presets, soundpadProfile } = require('../src/templates');

const ICONS = new Function(`${fs.readFileSync(path.join(__dirname, '../src/ui/icons.js'), 'utf8')}; return ICONS;`)();

test('cada plantilla llena el MSD con atajos e iconos válidos', () => {
  for (const id of Object.keys(TEMPLATES)) {
    const { keys } = fromTemplate(id).pages[0];
    assert.equal(Object.keys(keys).length, TEMPLATES[id].keys.length + 3, id);
    for (const { title, action, settings, style } of Object.values(keys)) {
      if (style?.glyph) assert.ok(Object.hasOwn(ICONS, style.glyph), `${id}: falta el icono ${style.glyph}`);
      if (action === 'hotkey') assert.ok(settings.keys.length && settings.keys.every((k) => k > 0 && k < 255), `${id}: ${title}`);
    }
  }
});

test('los atajos se traducen a los códigos correctos', () => {
  const find = (id, title) => Object.values(fromTemplate(id).pages[0].keys).find((k) => k.title === title).settings.keys;
  assert.deepEqual(find('vscode', 'Terminal'), [17, 192]);
  assert.deepEqual(find('vscode', 'Ir a definición'), [123]);
  assert.deepEqual(find('spotify', 'Biblioteca'), [18, 16, 48]);
  assert.deepEqual(find('discord', 'Sin leer ↑'), [18, 16, 38]);
  assert.deepEqual(find('browser', 'Acercar'), [17, 107]);
  assert.deepEqual(find('browser', 'Alejar'), [17, 109]);
  assert.deepEqual(find('browser', 'Atrás'), [166]);
});

test('la tecla a Spotify solo aparece si existe su perfil', () => {
  const player = fromTemplate('spotify');
  assert.deepEqual(fromTemplate('vscode', [player]).pages[0].keys['4,2'].settings, { profile: player.id, page: player.pages[0].id });
  assert.equal(fromTemplate('vscode').pages[0].keys['4,2'].action, 'hotkey');
});

test('los atajos de Spotify piden traerlo al frente, salvo los multimedia', () => {
  for (const { action, settings } of Object.values(fromTemplate('spotify').pages[0].keys)) {
    if (action === 'hotkey') assert.equal(settings.app, settings.keys.length > 1 ? 'spotify.exe' : undefined);
  }
});

test('cada tecla de las plantillas está suelta en su categoría', () => {
  for (const id of Object.keys(TEMPLATES)) {
    const list = presets(id);
    assert.equal(new Set(list.map((p) => p.id)).size, list.length);
    for (const { id: presetId, key } of list) {
      const { id: a, ...made } = presetKey(presetId);
      const { id: b, ...wanted } = key;
      assert.deepEqual(made, wanted);
      assert.notEqual(a, b); // dos teclas iguales no comparten identidad
    }
    const same = (k) => JSON.stringify([k.action, k.settings, k.title]);
    const loose = list.map((p) => same(p.key));
    for (const key of Object.values(fromTemplate(id).pages[0].keys)) {
      if (['hotkey', 'spotify', 'discord'].includes(key.action)) assert.ok(loose.includes(same(key)), `${id}: ${key.title}`);
    }
  }
  assert.equal(presetKey('hotkey'), undefined);
  assert.equal(presetKey('preset:nada:0'), undefined);
});

test('en aparatos pequeños las teclas se reparten en páginas, sin perder ninguna', () => {
  const layout = { cols: 3, rows: 2 };
  const { pages } = fromTemplate('vscode', [], layout);
  const keys = pages.flatMap((page) => Object.entries(page.keys));
  assert.equal(pages.length, 3);
  assert.ok(keys.every(([pos]) => Number(pos[0]) < 3 && Number(pos[2]) < 2));
  assert.equal(keys.filter(([, key]) => key.action === 'hotkey').length, 15);
  assert.ok(pages.every((page) => page.keys['2,1'].settings.go === 'next' || page === pages.at(-1)));
});

test('perfil de Soundpad con todos los sonidos y una tecla para parar', () => {
  const sounds = Array.from({ length: 36 }, (_, i) => ({ index: i, url: `C:/${i}.mp3`, title: `Sonido ${i}` }));
  const { pages } = soundpadProfile(sounds);
  const keys = pages.flatMap((page) => Object.values(page.keys));
  assert.equal(pages.length, 3);
  assert.deepEqual(keys.filter((key) => key.action === 'soundpad').map((key) => key.settings.sound.url), sounds.map((s) => s.url));
  assert.equal(pages[0].keys['0,0'].action, 'soundpadStop');
  assert.ok(pages.every((page) => page.keys['3,2'].settings.go === 'home' && page.keys['4,2'].settings.go === 'next'));
});
