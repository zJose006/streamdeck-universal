const test = require('node:test');
const assert = require('node:assert');
const createObs = require('../src/obs');
const fakeObs = require('./fake-obs');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('entra con la contraseña, sigue el estado y manda órdenes', async () => {
  const fake = fakeObs('secreta');
  await fake.ready;
  let password = 'mala';
  const obs = createObs(() => password, fake.port());

  await assert.rejects(obs.record(), /no acepta la contraseña/);
  assert.equal(obs.state.status, 'password');
  password = 'secreta';
  await obs.reconnect();
  assert.equal(obs.state.status, 'connected');
  assert.deepEqual(obs.state.scenes.map((s) => s.title), ['Juego', 'Pausa']);
  assert.deepEqual(obs.state.inputs.map((i) => i.title), ['Micro', 'Audio del PC']); // la imagen no suena

  await assert.rejects(obs.pause(), /no está grabando/);
  await assert.rejects(obs.replay(), /búfer de repetición/);
  await obs.record();
  await obs.scene('s2');
  await obs.mute('mic');
  await wait(150);
  assert.equal(obs.state.record, true);
  assert.equal(obs.state.scene, 's2');
  assert.equal(obs.state.inputs[0].muted, true);

  fake.replay = false; // lo activan desde OBS
  fake.event();
  await wait(150);
  await obs.replay();
  await wait(150);
  await obs.replay();
  assert.deepEqual(fake.calls.slice(-2), ['StartReplayBuffer', 'SaveReplayBuffer']);

  let changes = 0;
  obs.onChange = () => { changes++; };
  await fake.close();
  await wait(50);
  assert.equal(obs.state.status, 'closed');
  assert.equal(obs.state.record, undefined);
  assert.equal(changes, 1);
  await assert.rejects(obs.record(), /OBS no responde/);
  obs.stop();
});

test('con la contraseña mal no insiste, y sin contraseña también entra', async () => {
  const fake = fakeObs('secreta');
  await fake.ready;
  const wrong = createObs(() => '', fake.port());
  wrong.watch(true);
  await wait(200);
  assert.equal(wrong.state.status, 'password');
  wrong.watch(false);
  wrong.watch(true);
  await wait(200);
  assert.equal(fake.logins, 1);
  wrong.stop();
  await fake.close();

  const open = fakeObs('');
  await open.ready;
  const obs = createObs(() => '', open.port());
  await Promise.all([obs.connect(), obs.connect()]);
  assert.equal(open.logins, 1);
  obs.stop();
  await open.close();
});

test('fuentes, filtros, volumen, modo estudio, capturas y perfiles', async () => {
  const fake = fakeObs('');
  await fake.ready;
  const obs = createObs(() => '', fake.port());
  const [webcam] = (await obs.lists.obsItems()).filter((i) => i.title === 'Webcam');
  const [noise] = await obs.lists.obsFilters();
  assert.equal(webcam.label, 'Juego: Webcam');
  assert.equal(noise.title, 'Ruido | fondo'); // el nombre puede llevar el separador
  obs.watch(true, [{ action: 'obsItem', settings: { item: webcam } }, { action: 'obsFilter', settings: { filter: noise } }, { action: 'obsStats', settings: {} }]);
  await wait(150);
  assert.equal(obs.state.items[webcam.url], true);
  assert.equal(obs.state.filters[noise.url], false);
  assert.equal(obs.state.stats.lost, 7);
  await obs.item(webcam.url);
  await obs.filter(noise.url);
  await wait(150);
  assert.equal(obs.state.items[webcam.url], false);
  assert.equal(obs.state.filters[noise.url], true);

  for (let i = 0; i < 5; i++) await obs.volume('mic', true);
  assert.equal(fake.db.mic, 0); // no pasa de 0 dB
  fake.db.mic = 5;
  await obs.volume('mic', true);
  assert.equal(fake.db.mic, 5); // ni baja lo que estaba por encima
  await obs.volume('pc', false);
  await obs.volume('pc', false);
  assert.equal(fake.db.pc, -100);
  await obs.volume('pc', true);
  assert.equal(fake.db.pc, -60);

  await assert.rejects(obs.transition(), /modo estudio/);
  await obs.studio();
  await wait(150);
  await obs.scene('s2', true);
  assert.equal(fake.scene, 's1');
  await obs.transition();
  assert.equal(fake.scene, 's2');

  await wait(150);
  await obs.screenshot();
  assert.equal(fake.shots[0].sourceUuid, 's2');
  assert.match(fake.shots[0].imageFilePath, /OBS \d{4}-\d\d-\d\d \d\d-\d\d-\d\d-\d{3}\.png$/);
  await assert.rejects(obs.chapter(), /no está grabando/);
  await obs.record();
  await wait(150);
  await obs.chapter();
  fake.chapters = false;
  await assert.rejects(obs.chapter(), /MP4 híbrido/);
  await obs.profile('Grabar');
  await obs.collection('Podcast');
  await wait(150);
  assert.equal(obs.state.profile, 'Grabar');
  assert.equal(obs.state.collection, 'Podcast');
  obs.stop();
  await fake.close();
});

test('emitir y parar de grabar piden doble toque, salvo en una multiacción o si se quita', async () => {
  const calls = [];
  const state = { status: 'connected', inputs: [], record: false, readAt: Date.now(), recordTime: 65000 };
  const actions = require('../src/actions')({ obs: { state, record: () => calls.push('record'), stream: () => calls.push('stream') } });
  const key = { id: 'k' };
  await actions.obsStream.press({}, key);
  assert.deepEqual(calls, []);
  assert.match(actions.obsStream.title({}, key), /otra vez/);
  await actions.obsStream.press({}, key);
  assert.deepEqual(calls.splice(0), ['stream']);
  await actions.obsStream.press({}, key); // cada orden necesita su propio doble toque
  assert.deepEqual(calls, []);
  await actions.obsRecord.press({}, { id: 'r' }); // empezar a grabar es inmediato
  state.record = true;
  assert.equal(actions.obsRecord.title({}, { id: 'r' }), 'Grabando\n1:05');
  await actions.obsRecord.press({}, { id: 'r' });
  assert.deepEqual(calls.splice(0), ['record']);
  await actions.obsStream.press({ direct: true }, { id: 'd' });
  await actions.runStep({ action: 'obsStream', settings: {} });
  assert.deepEqual(calls, ['stream', 'stream']);
});
