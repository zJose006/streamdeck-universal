const test = require('node:test');
const assert = require('node:assert');
const { once } = require('node:events');
const WebSocket = require('ws');
const { Remote, newToken } = require('../src/remote');

test('el móvil entra solo con la clave, recibe imágenes y suelta las teclas al cortarse', async () => {
  const remote = new Remote('127.0.0.1', 0);
  const token = newToken();
  await remote.start(token);
  assert.ok(remote.url.endsWith(`#${token}`));
  const base = `127.0.0.1:${remote.server.address().port}`;
  const phones = [];
  let visits = 0;
  remote.on('visit', () => visits++);
  await remote.locate();
  assert.ok(remote.url.endsWith(`#${token}`));
  const events = [];
  remote.on('phone', (phone) => {
    phones.push(phone);
    phone.on('down', (pos) => events.push(`down ${pos}`));
    phone.on('up', (pos) => events.push(`up ${pos}`));
  });

  assert.equal((await fetch(`http://${base}/`)).status, 200);
  for (const path of ['/../main.js', '/config.json', '/constructor']) assert.equal((await fetch(`http://${base}${path}`)).status, 404);

  assert.equal(visits, 1);

  const stranger = new WebSocket(`ws://${base}/ws`);
  await once(stranger, 'open');
  stranger.send(JSON.stringify({ token: 'x', pos: '0,0', down: true }));
  assert.equal((await once(stranger, 'close'))[0], 4001);
  assert.equal(phones.length, 0);

  const phone = new WebSocket(`ws://${base}/ws`);
  await once(phone, 'open');
  phone.send(JSON.stringify({ token }));
  await once(remote, 'phone');
  phones[0].setImage('5,2', Buffer.from('jpeg'));
  const [data] = await once(phone, 'message');
  assert.deepEqual([data[0], data[1], String(data.subarray(2))], [5, 2, 'jpeg']);
  for (const message of [{ pos: '1,1', down: true }, { pos: '1,1', down: true }, { pos: 'x', down: true }, { pos: '2,1', down: true }, { pos: '2,1', down: false }]) phone.send(JSON.stringify(message));
  await new Promise((r) => setTimeout(r, 50));
  phone.terminate();
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(events, ['down 1,1', 'down 2,1', 'up 2,1', 'up 1,1']);
  assert.equal(remote.phones.size, 0);
  await remote.stop();
  await assert.rejects(fetch(`http://${base}/`));
});
