const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const HID = require('node-hid');
const { Devices, MiraBox, Elgato, MODELS, modelOf, posToId } = require('../src/device');

const fakeHid = () => Object.assign(new EventEmitter(), {
  packets: [], write(p) { this.packets.push(p); return Promise.resolve(); }, close: async () => {},
});
const settle = async (screen) => { while (screen.pumping) await new Promise((r) => setImmediate(r)); };
const open = (id) => new MiraBox(fakeHid(), ...MODELS[id]);
const shown = ({ hid }) => hid.packets.filter((p) => p.subarray(6, 9).toString() === 'BAT').map((p) => p[13]);

test('no repite imágenes, descarta las atrasadas y adelanta la tecla pulsada', async () => {
  const d = open('0b00:1000');
  d.lastPressed = '4,2';
  for (const pos of ['0,0', '1,0', '2,0', '3,0', '4,0', '4,2']) d.setImage(pos, Buffer.from('a'));
  d.setImage('4,0', Buffer.from('b')); // sustituye a la que aún espera
  await settle(d);
  assert.deepEqual(shown(d), ['0,0', '4,2', '1,0', '2,0', '3,0', '4,0'].map((pos) => posToId(pos)));

  d.setImage('0,0', Buffer.from('a')); // ya se ve
  await settle(d);
  assert.equal(shown(d).length, 6);

  d.disconnect();
  assert.equal(d.sent.size, 0); // al reconectar hay que mandarlo todo de nuevo
});

test('cada modelo tiene una rejilla completa y se reconoce por su interfaz', () => {
  for (const [id, [name, { layout, ids }]] of Object.entries(MODELS)) {
    assert.equal(new Set(ids).size, layout.cols * layout.rows, name);
    const [vendorId, productId] = id.split(':').map((n) => parseInt(n, 16));
    assert.equal(modelOf({ vendorId, productId, usagePage: 0xffa0, usage: 1 })[0], name);
    assert.equal(modelOf({ vendorId, productId, usagePage: 1, usage: 6 }), undefined);
  }
});

test('los modelos nuevos avisan al soltar; en los viejos se suelta solo', async () => {
  const events = [];
  const report = (state) => Buffer.from([...Buffer.from('ACK'), 0, 0, 0, 0, 0, 0, posToId('1,1'), state]);
  for (const id of ['0300:3010', '0b00:1000']) {
    const d = open(id);
    d.on('down', (pos) => events.push(`down ${pos}`));
    d.on('up', (pos) => events.push(`up ${pos}`));
    d.hid.emit('data', report(1));
    if (id.startsWith('0300')) d.hid.emit('data', report(0));
    await new Promise((r) => setTimeout(r, 40));
    d.disconnect();
  }
  assert.deepEqual(events, ['down 1,1', 'up 1,1', 'down 1,1', 'up 1,1']);
});

test('varios aparatos a la vez: rejilla común y cada uno con su formato', async () => {
  const all = new Devices();
  assert.deepEqual(all.layout, { cols: 6, rows: 3, side: false }); // sin ninguno, seis teclas iguales por fila
  const [msd, small, big] = [open('0b00:1000'), open('0300:3002'), open('0300:3010')];
  all.add('a', small);
  assert.deepEqual(all.layout, { cols: 3, rows: 2, side: false });
  all.add('b', msd);
  all.add('c', big);
  assert.deepEqual(all.layout, { cols: 6, rows: 3, side: true });
  assert.deepEqual(all.formats, ['64:90', '85:-90', '95:-90', '82:-90']);
  const frames = Object.fromEntries(all.formats.map((format) => [format, Buffer.from(format)]));
  all.setImage('5,1', frames);
  all.setImage('0,0', frames);
  await Promise.all([msd, small, big].map(settle));
  assert.equal(small.sent.has('5,1'), false);
  assert.equal(String(small.sent.get('0,0')), '64:90');
  assert.equal(String(msd.sent.get('5,1')), '85:-90');
  assert.equal(String(big.sent.get('5,1')), '82:-90'); // sus pantallas laterales son más pequeñas
  msd.disconnect();
  big.disconnect();
  assert.deepEqual(all.names, ['Ajazz AKP03E']);
  assert.equal(all.layout.cols, 3);
  small.disconnect();
  assert.equal(all.layout.cols, 3); // sin aparatos se conserva la última
});

test('Stream Deck de Elgato: teclas, imagen sin comprimir y botones sin pantalla', async () => {
  const filled = [];
  const panel = Object.assign(new EventEmitter(), {
    PRODUCT_NAME: 'Stream Deck Neo',
    CONTROLS: [
      { type: 'button', index: 0, column: 0, row: 0, feedbackType: 'lcd', pixelSize: { width: 96, height: 96 } },
      { type: 'button', index: 1, column: 3, row: 1, feedbackType: 'rgb' },
      { type: 'encoder', index: 0, column: 0, row: 3 },
    ],
    fillKeyBuffer: async (...args) => filled.push(args), setBrightness: async () => {}, close: async () => {},
  });
  const d = new Elgato(panel, (jpeg, w, h) => `${jpeg} ${w}x${h}`);
  assert.deepEqual(d.layout, { cols: 4, rows: 2 });
  const events = [];
  d.on('down', (pos) => events.push(pos));
  panel.emit('down', panel.CONTROLS[1]);
  panel.emit('down', panel.CONTROLS[2]);
  assert.deepEqual(events, ['3,1']);
  d.setImage('0,0', Buffer.from('x'));
  d.setImage('3,1', Buffer.from('y'));
  await settle(d);
  assert.deepEqual(filled, [[0, 'x 96x96', { format: 'bgra' }]]);
  d.disconnect();
});

// La capturadora de Elgato y otros aparatos corrientes no son decks.
test('no se abre nada que no sea un deck', async () => {
  const real = HID.devicesAsync;
  HID.devicesAsync = async () => [
    { vendorId: 0x0fd9, productId: 0x00af, usagePage: 0xffa0, usage: 1, path: 'captura' },
    { vendorId: 0x0b00, productId: 0x1000, usagePage: 1, usage: 6, path: 'teclado' },
  ];
  const all = new Devices();
  await all.connect();
  HID.devicesAsync = real;
  assert.equal(all.screens.size, 0);
});
