const test = require('node:test');
const assert = require('node:assert');
const { posToId, idToPos, imagePackets, command, PACKET } = require('../src/device');
const { pageFolder } = require('../src/profiles');

test('cada tecla tiene un identificador único y reversible', () => {
  const ids = new Set();
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 6; col++) {
      const id = posToId(`${col},${row}`);
      ids.add(id);
      assert.equal(idToPos(id), `${col},${row}`);
    }
  }
  assert.equal(ids.size, 18);
  assert.equal(posToId('0,0'), 13);
  assert.equal(posToId('4,2'), 3);
  assert.equal(idToPos(0), null);
});

test('una imagen se parte en paquetes completos sin perder bytes', () => {
  const jpeg = Buffer.from(Array.from({ length: 1300 }, (_, i) => i % 251));
  const [header, ...chunks] = imagePackets(13, jpeg);
  assert.deepEqual([...header.subarray(0, 14)], [0, 0x43, 0x52, 0x54, 0, 0, 0x42, 0x41, 0x54, 0, 0, 5, 20, 13]);
  assert.equal(chunks.length, 3);
  for (const p of [header, ...chunks, command(PACKET, 'STP')]) assert.equal(p.length, PACKET + 1);
  assert.deepEqual(Buffer.concat(chunks.map((c) => c.subarray(1))).subarray(0, jpeg.length), jpeg);
});

test('carpeta de página según el UUID, con valores de un perfil real', () => {
  assert.equal(pageFolder('3c639036-75d0-31b4-e24f-9ff2fd45ac64'), '7HHP0DJLQ0OR9OIFJWPFQHDCCGZ');
  assert.equal(pageFolder('c93b3550-d303-5c48-d9cf-4426eb87ba58'), 'P4TJAK6J0DE4HMEF8GJEN1TQB0Z');
});
