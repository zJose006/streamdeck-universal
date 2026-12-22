const test = require('node:test');
const assert = require('node:assert');
const apps = require('../src/apps');
const actions = require('../src/actions')({ pageDots: () => null });

test('los circulitos señalan el modo actual', () => {
  const dots = (id, settings, key = { state: 0 }) => actions[id].dots(settings, key);
  assert.equal(dots('spotify', { what: 'shuffle' }), null); // aún sin estado
  apps.state.spotify = { open: true, playing: true, shuffle: 'smart', repeat: 'List', muted: false };
  assert.deepEqual(dots('spotify', { what: 'shuffle' }), [2, 3]);
  assert.deepEqual(dots('spotify', { what: 'repeat' }), [1, 3]);
  assert.deepEqual(dots('spotify', { what: 'mute' }), [0, 2]);
  assert.equal(dots('spotify', { what: 'next' }), null);
  apps.state.discord = { open: true, mic: false, deaf: false };
  assert.deepEqual(dots('discord', { what: 'mic' }), [1, 2]);
  assert.deepEqual(dots('hotkeySwitch', {}, { state: 1 }), [1, 2]);
  assert.deepEqual(dots('multi', { mode: 'next', steps: [1, 2, 3] }, { state: 2 }), [2, 3]);
  assert.equal(dots('multi', { mode: 'all', steps: [1, 2, 3] }), null);
});
