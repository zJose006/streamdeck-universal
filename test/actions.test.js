const test = require('node:test');
const assert = require('node:assert');
const keyboard = require('../src/keyboard');
const { cloneProfile } = require('../src/profiles');

const sent = [];
for (const name of ['press', 'type', 'mouse']) keyboard[name] = (value) => sent.push([name, value]);
keyboard.release = () => {};
const sounds = [];
const actions = require('../src/actions')({ exists: () => true, sound: (s) => sounds.push(s) });
const step = (text) => ({ action: 'text', settings: { text }, state: 0 });

test('multiacción: todos los pasos, uno por toque, y al azar', async () => {
  const steps = [step('a'), { action: 'delay', settings: { ms: 1 } }, step('b')];
  await actions.multi.press({ steps }, { id: 1, state: 0 });
  assert.deepEqual(sent.splice(0), [['type', 'a'], ['type', 'b']]);

  const key = { id: 2, state: 0 };
  for (let i = 0; i < 3; i++) await actions.multi.press({ mode: 'next', steps: [step('a'), step('b')] }, key);
  assert.deepEqual(sent.splice(0).map((s) => s[1]), ['a', 'b', 'a']);

  await actions.multi.press({ mode: 'random', steps: [step('a'), step('b')] }, { id: 3, state: 0 });
  assert.equal(sent.splice(0).length, 1);
});

test('una multiacción no puede contener otra ni acciones desconocidas', async () => {
  await actions.multi.press({ steps: [{ action: 'multi', settings: { steps: [step('x')] } }, { action: 'constructor', settings: {} }] }, { id: 4 });
  assert.deepEqual(sent, []);
});

test('alternar dos atajos', async () => {
  const key = { id: 5, state: 0 };
  const settings = { a: { keys: [65] }, b: { keys: [66] } };
  await actions.hotkeySwitch.press(settings, key);
  await actions.hotkeySwitch.press(settings, key);
  assert.deepEqual(sent.splice(0).map((s) => s[1]), [[65], [66]]);
});

test('cerrar app rechaza comodines', async () => {
  for (const target of ['*', 'a*.exe', '', undefined]) await assert.rejects(actions.close.press({ target }));
});

test('cuenta atrás: inicia, pausa, sigue, suena y se reinicia', async () => {
  const key = { id: 6 };
  const s = { minutes: 0.002 }; // 120 ms
  actions.timer.press(s, key);
  actions.timer.press(s, key); // pausa
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(sounds.length, 0);
  actions.timer.press(s, key);
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(sounds, [{ alarm: true }]);
  assert.equal(actions.timer.title(s, key), '¡Fin!');
  actions.timer.press(s, key);
  assert.equal(actions.timer.title({ minutes: 90 }, key), '1:30:00');
});

test('copiar un perfil renueva identificadores, conserva enlaces y descarta lo inválido', () => {
  const go = { profile: 'p', page: 'g2' };
  const source = {
    id: 'p',
    pages: [
      { id: 'g1', name: 'Uno', keys: {
        '0,0': { id: 'k', action: 'page', settings: { ...go }, icon: 'http://malo/x.png' },
        '1,0': { id: 'm', action: 'multi', settings: { steps: [{ action: 'page', settings: { ...go } }] } },
        '9,9': { id: 'z', action: 'text' },
      } },
      { id: 'g2', name: 'Dos', keys: {} },
    ],
  };
  const copy = cloneProfile(source, 'Copia');
  const [one, two] = copy.pages;
  assert.deepEqual(Object.keys(one.keys), ['0,0', '1,0']);
  assert.deepEqual(one.keys['0,0'].settings, { profile: copy.id, page: two.id });
  assert.deepEqual(one.keys['1,0'].settings.steps[0].settings, { profile: copy.id, page: two.id });
  assert.notEqual(one.keys['0,0'].id, 'k');
  assert.equal(one.keys['0,0'].icon, undefined);
  assert.equal(source.pages[0].keys['0,0'].settings.page, 'g2');
  assert.throws(() => cloneProfile({}, 'x'));
});
