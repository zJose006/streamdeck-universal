const test = require('node:test');
const assert = require('node:assert/strict');
const { installed, libraries } = require('../src/installed');

test('bibliotecas de Steam, también en otros discos', () => {
  assert.deepEqual(libraries('"0"\n{\n\t"path"\t\t"C:\\\\Program Files (x86)\\\\Steam"\n}\n"1"\n{\n\t"path"\t\t"D:\\\\Juegos"\n}'), ['C:\\Program Files (x86)\\Steam', 'D:\\Juegos']);
  assert.equal(installed('Sistema'), undefined);
});
