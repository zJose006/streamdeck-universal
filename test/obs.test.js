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
