const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Updater } = require('../src/updater');

const engine = (extra) => Object.assign(new EventEmitter(), {
  checkForUpdates: async () => ({ isUpdateAvailable: true, updateInfo: { version: '9.0.0' } }),
  downloadUpdate: async () => {}, quitAndInstall() { this.installed = true; }, ...extra,
});

test('busca, y solo descarga e instala cuando se le pide', async () => {
  const fake = engine();
  const updater = new Updater(fake);
  const phases = [];
  updater.on('change', ({ phase }) => phases.push(phase));
  await updater.install();
  assert.equal(fake.installed, undefined);
  await updater.check();
  assert.deepEqual([fake.autoDownload, fake.installed, updater.state], [false, undefined, { phase: 'available', version: '9.0.0' }]);
  await updater.install();
  assert.ok(fake.installed);
  assert.deepEqual(phases, ['checking', 'available', 'downloading', 'installing']);
});

test('si la descarga falla no instala, y se puede reintentar', async () => {
  const fake = engine({ downloadUpdate: async () => { throw new Error('huella'); } });
  const updater = new Updater(fake);
  await updater.check();
  await updater.install();
  assert.deepEqual([updater.state.phase, fake.installed], ['error', undefined]);
  await updater.check();
  assert.equal(updater.state.phase, 'available');
});

test('la búsqueda automática calla los errores y desde el código no hace nada', async () => {
  const updater = new Updater(engine({ checkForUpdates: async () => { throw new Error('sin red'); } }));
  await updater.check(true);
  assert.equal(updater.state.phase, 'idle');
  await updater.check();
  assert.equal(updater.state.phase, 'error');
  const source = new Updater(null);
  await source.check();
  assert.equal(source.state.phase, 'source');
});
