// Dónde están instalados OBS y Soundpad, para usar su logo. Los juegos de Steam pueden estar en cualquier disco.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function registry(key, ...value) {
  try {
    const out = execFileSync('reg', ['query', key, ...value], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    return out.match(/REG_SZ\s+(.+)/)?.[1].trim() || '';
  } catch { return ''; } // no está instalado
}

const libraries = (vdf) => [...vdf.matchAll(/"path"\s+"([^"]+)"/g)].map(([, dir]) => dir.replaceAll('\\\\', '\\'));

function steam(file) {
  const root = registry('HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath');
  try {
    return libraries(fs.readFileSync(path.join(root, 'steamapps/libraryfolders.vdf'), 'utf8')).map((dir) => path.join(dir, 'steamapps/common', file));
  } catch { return []; }
}

const PLACES = {
  Soundpad: () => steam('Soundpad/Soundpad.exe'),
  OBS: () => [
    path.join(registry('HKLM\\SOFTWARE\\OBS Studio', '/ve') || path.join(process.env.ProgramFiles || '', 'obs-studio'), 'bin/64bit/obs64.exe'),
    ...steam('OBS Studio/bin/64bit/obs64.exe'),
  ],
};

const found = new Map();
function installed(name) {
  if (!PLACES[name]) return undefined;
  if (!found.has(name)) found.set(name, PLACES[name]().find((file) => fs.existsSync(file)));
  return found.get(name);
}

module.exports = { installed, libraries };
