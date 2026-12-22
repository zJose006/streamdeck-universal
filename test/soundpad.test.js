const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const createSoundpad = require('../src/soundpad');

const LIST = `<?xml version="1.0"?>\n<Soundlist>\n  <Sound index="1" url="C:\\a\\risa &amp; más.mp3" title="Risa &quot;1&quot;"/>\n  <Sound index="2" url="C:\\a\\b.mp3" title=""  tag="Bocina"/>\n</Soundlist>\n`;

test('lanza por archivo aunque cambie el orden, y abre Soundpad si está cerrado', async () => {
  const pipe = `\\\\.\\pipe\\sp_prueba_${process.pid}`;
  const orders = [];
  let list = LIST;
  const server = net.createServer((socket) => socket.on('data', (data) => {
    orders.push(String(data));
    if (String(data) !== 'GetSoundlist()') return socket.write(String(data) === 'DoStopSound()' ? 'R-405' : 'R-200');
    const bytes = Buffer.from(list);
    const half = bytes.indexOf(0xc3) + 1; // parte la «á» en dos envíos
    socket.write(bytes.subarray(0, half));
    setTimeout(() => socket.write(bytes.subarray(half)), 20);
  }));
  let launched = 0;
  const soundpad = createSoundpad(async () => { launched++; server.listen(pipe); }, pipe);

  assert.deepEqual(await soundpad.sounds(), [
    { index: 1, url: 'C:\\a\\risa & más.mp3', title: 'Risa "1"' }, { index: 2, url: 'C:\\a\\b.mp3', title: 'Bocina' },
  ]);
  assert.equal(launched, 1);
  await soundpad.play('C:\\a\\b.mp3');
  assert.equal(orders.at(-1), 'DoPlaySound(2)');
  list = LIST.replace('index="2"', 'index="7"');
  await soundpad.play('C:\\a\\b.mp3');
  assert.equal(orders.at(-1), 'DoPlaySound(7)');
  await assert.rejects(soundpad.play('C:\\otro.mp3'), /ya no está/);
  await assert.rejects(soundpad.stop(), /R-405/);
  server.close();
});
