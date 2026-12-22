const test = require('node:test');
const assert = require('node:assert/strict');
const store = require('../src/store');
const { unsupported } = require('../src/plugins');

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, arrayBuffer: async () => new TextEncoder().encode(body).buffer });
const repo = (name, stars) => ({ full_name: `a/${name}`, name, owner: { login: 'a' }, description: null, stargazers_count: stars, pushed_at: '2026-01-01' });

test('junta las dos etiquetas sin repetir, por votos, y no vuelve a preguntar', async () => {
  let calls = 0;
  const { list } = store(async (url) => { calls++; return reply({ items: /page=1$/.test(url) ? [repo('uno', 1), repo(url.includes('stream-deck') ? 'tres' : 'dos', 5)] : [] }); });
  assert.deepEqual((await list()).map((p) => p.name).sort(), ['dos', 'tres', 'uno']);
  assert.equal((await list()).at(-1).name, 'uno');
  assert.ok(calls <= 10, 'cabe en el límite de GitHub');
});

test('un fallo no se guarda como lista vacía', async () => {
  let status = 403;
  const { list } = store(async () => reply({ items: [repo('uno', 1)] }, status));
  await assert.rejects(list);
  status = 200;
  assert.equal((await list()).length, 1);
});

test('descarga el de Windows y rechaza lo demás', async () => {
  const asset = (name, url = `https://github.com/a/b/${name}`) => ({ name, size: 9, browser_download_url: url });
  let assets = [asset('x.mac.streamDeckPlugin'), asset('x.exe'), asset('x.streamDeckPlugin')];
  const { download } = store(async (url) => (url.includes('api.') ? reply({ assets }) : reply(url)));
  assert.equal(String(await download('a/b')), 'https://github.com/a/b/x.streamDeckPlugin');
  assets = [asset('x.streamDeckPlugin', 'https://otra.web/x.streamDeckPlugin')];
  await assert.rejects(download('a/b'));
  assets = [asset('x.exe')];
  await assert.rejects(download('a/b'));
  await assert.rejects(download('a/b/../../c'));
});

test('avisa antes de instalar un plugin que no funcionaría', () => {
  assert.equal(unsupported({ CodePath: 'bin/plugin.js' }), undefined);
  assert.equal(unsupported({ CodePath: 'x', CodePathWin: 'x.exe', OS: [{ Platform: 'mac' }, { Platform: 'windows' }] }), undefined);
  assert.ok(unsupported({ CodePath: 'index.html' }));
  assert.ok(unsupported({ CodePath: 'x.exe', OS: [{ Platform: 'mac' }] }));
});
