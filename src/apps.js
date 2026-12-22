// Estado de Spotify y Discord aunque estén en segundo plano. El trabajo lo hace apps.ps1, que sigue abierto.
const path = require('node:path');
const { t } = require('./ui/i18n');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');

const NAMES = { spotify: 'Spotify', discord: 'Discord' };
const ERRORS = {
  closed: (name) => t('{0} no está abierto o no ha sonado nada todavía', name),
  hidden: (name) => t('Abre la ventana de {0}; puede quedarse detrás de otras', name),
  liked: () => t('Ya está en Canciones que te gustan. Para quitarla, pulsa con Spotify delante'),
  rejected: (name) => t('{0} no ha aceptado el cambio', name),
};

const state = {}; // app -> { open, ... }, según apps.ps1
const pending = new Map(); // id -> { resolve, reject, app }
let child, lastId = 0, watched = '';
let onChange = () => {};

function fail(id, message) {
  const request = pending.get(id);
  pending.delete(id);
  const text = ERRORS[message]?.(NAMES[request.app]) || t('No se pudo controlar {0}', NAMES[request.app]);
  if (!ERRORS[message]) console.error('apps:', message);
  request.reject(new Error(text));
}

function start() {
  if (child) return;
  const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const own = spawn(shell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'apps.ps1')], { windowsHide: true });
  child = own;
  own.stdin.on('error', () => {}); // si se cierra a medias, ya avisa `exit`
  own.stderr.on('data', (data) => console.error('apps:', String(data).trim()));
  own.on('error', (error) => console.error('apps:', error.message));
  own.on('close', () => {
    child = null;
    watched = ''; // el siguiente `watch` lo vuelve a abrir
    for (const id of [...pending.keys()]) fail(id, 'closed by itself');
  });
  createInterface({ input: own.stdout }).on('line', (line) => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message.state) {
      Object.assign(state, message.state);
      onChange(Object.keys(message.state));
    } else if (pending.has(message.id)) {
      if (message.error) fail(message.id, message.error);
      else {
        pending.get(message.id).resolve();
        pending.delete(message.id);
      }
    }
  });
}

module.exports = {
  state,
  set onChange(listener) { onChange = listener; },
  // Solo se vigilan las apps que se ven en el MSD: así no gasta nada el resto del tiempo.
  watch(apps) {
    const wanted = [...new Set(apps)].sort().join(',');
    if (wanted === watched) return;
    if (wanted) start();
    watched = wanted;
    child?.stdin.write(`watch ${wanted}\n`);
  },
  run(app, what) {
    start();
    return new Promise((resolve, reject) => {
      const id = String(++lastId);
      pending.set(id, { resolve, reject, app });
      setTimeout(() => { if (pending.has(id)) fail(id, 'sin respuesta'); }, 8000);
      child.stdin.write(`${id} ${app} ${what}\n`);
    });
  },
  stop: () => child?.stdin.end(),
};
