// Perfiles: { id, name, plugin?, pages: [{ id, name, keys: { "col,fila": key } }] }
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { t } = require('./ui/i18n');

const newKey = (action, settings = {}) => ({ id: randomUUID(), action, settings, state: 0 });
const newPage = (name) => ({ id: randomUUID(), name, keys: {} });
const newProfile = (name) => ({ id: randomUUID(), name, pages: [newPage(t('Página {0}', 1))] });

// Stream Deck nombra la carpeta de cada página con su UUID en base32hex, sin usar la letra U.
const pageFolder = (uuid) => {
  let bits = BigInt('0x' + uuid.replace(/-/g, '')) << 2n; // 128 bits -> 26 grupos de 5
  let out = '';
  for (let i = 0; i < 26; i++) {
    out = '0123456789ABCDEFGHIJKLMNOPQRSTVW'[Number(bits & 31n)] + out;
    bits >>= 5n;
  }
  return out + 'Z';
};

// `dir` es un .streamDeckProfile ya descomprimido.
const importProfile = (dir, plugin) => {
  const folder = fs.readdirSync(dir).find((f) => f.endsWith('.sdProfile'));
  if (!folder) throw new Error(t('El archivo no contiene ningún perfil'));
  const root = path.join(dir, folder);
  const read = (...p) => JSON.parse(fs.readFileSync(path.join(root, ...p, 'manifest.json'), 'utf8'));
  const manifest = read();
  const pages = manifest.Pages.Pages.map((uuid, i) => {
    const page = read('Profiles', pageFolder(uuid));
    const result = newPage(page.Name || t('Página {0}', i + 1));
    for (const controller of page.Controllers || []) {
      if (controller.Type !== 'Keypad') continue;
      for (const [pos, a] of Object.entries(controller.Actions || {})) {
        result.keys[pos] = { ...newKey(a.UUID, a.Settings), state: a.State || 0 };
      }
    }
    return result;
  });
  return { id: randomUUID(), name: manifest.Name, plugin, pages };
};

// Copia con identificadores nuevos. Sirve para duplicar y para importar, así que no se fía del contenido.
const cloneKey = (key, ids = new Map()) => {
  const settings = structuredClone(key.settings ?? {});
  for (const s of [settings, ...(Array.isArray(settings.steps) ? settings.steps.map((step) => step.settings) : [])]) {
    if (ids.has(s?.page)) Object.assign(s, { profile: ids.get(s.profile), page: ids.get(s.page) });
  }
  const copy = { ...newKey(String(key.action), settings), state: Number(key.state) || 0 };
  if (key.title != null) copy.title = String(key.title);
  if (/^data:image\//.test(key.icon)) {
    copy.icon = key.icon;
    if (Array.isArray(key.frames) && key.frames.length > 1 && key.frames.every((ms) => ms > 0)) copy.frames = key.frames.map(Number);
  }
  if (key.style) copy.style = { ...key.style };
  return copy;
};

const cloneProfile = (source, name) => {
  if (!Array.isArray(source?.pages) || !source.pages.length) throw new Error(t('El archivo no contiene un perfil válido'));
  const id = randomUUID();
  const ids = new Map([[source.id, id], ...source.pages.map((page) => [page.id, randomUUID()])]);
  const pages = source.pages.map((page) => ({
    id: ids.get(page.id),
    name: String(page.name),
    keys: Object.fromEntries(Object.entries(page.keys ?? {})
      .filter(([pos, key]) => /^(\d|1[0-5]),[0-4]$/.test(pos) && key?.action)
      .map(([pos, key]) => [pos, cloneKey(key, ids)])),
  }));
  return { id, name: String(name), pages };
};

module.exports = { cloneKey, cloneProfile, newKey, newPage, newProfile, pageFolder, importProfile };
