// Anfitrión de plugins de Stream Deck: los instala, los arranca y habla con ellos por WebSocket.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { t } = require('./ui/i18n');
const { EventEmitter } = require('node:events');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { WebSocketServer } = require('ws');

const run = promisify(execFile);
// tar viene con Windows, abre ZIP y rechaza rutas que se salgan del destino.
const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
const extract = async (file, dir) => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  await run(TAR, ['-xf', file, '-C', dir], { windowsHide: true });
};

// Tipo 0 = Stream Deck de 15 teclas (5x3), la misma rejilla que el MSD-ONE.
const DEVICE = { id: 'msd-one', name: 'Mars Gaming MSD-ONE', size: { columns: 5, rows: 3 }, type: 0 };
const MAX_RESTARTS = 5;

const readManifest = (dir) => {
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
  m.UUID ||= path.basename(dir, '.sdPlugin');
  return m;
};

// Motivo por el que un plugin no puede funcionar aquí, o undefined.
const codeOf = (manifest) => manifest.CodePathWin || manifest.CodePath || '';
function unsupported(manifest) {
  if (manifest.OS?.length && !manifest.OS.some((os) => os.Platform === 'windows')) return t('Este plugin no es para Windows.');
  if (!/\.([cm]?js|exe)$/i.test(codeOf(manifest))) return t('Tipo de plugin no compatible: {0}', codeOf(manifest));
}

class Plugins extends EventEmitter {
  constructor(dir, language) {
    super();
    this.dir = dir;
    this.language = language;
    this.list = new Map(); // uuid -> { uuid, dir, manifest, child, socket, restarts }
    this.inspector = null; // { uuid, context, plugin, socket }
    fs.mkdirSync(dir, { recursive: true });
  }

  async start() {
    this.server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    await new Promise((resolve, reject) => this.server.once('listening', resolve).once('error', reject));
    this.port = this.server.address().port;
    this.server.on('connection', (socket, request) => this.onConnection(socket, request));
    for (const name of fs.readdirSync(this.dir)) {
      if (name.endsWith('.sdPlugin')) this.load(path.join(this.dir, name));
    }
  }

  load(dir) {
    try {
      const manifest = readManifest(dir);
      const plugin = { uuid: manifest.UUID, dir, manifest, restarts: 0 };
      this.list.set(plugin.uuid, plugin);
      this.launch(plugin);
      return plugin;
    } catch (error) {
      console.error(`No se pudo cargar ${dir}:`, error.message);
    }
  }

  launch(plugin) {
    const code = codeOf(plugin.manifest);
    const file = path.resolve(plugin.dir, code);
    const isNode = /\.[cm]?js$/i.test(code);
    if (!file.startsWith(plugin.dir + path.sep) || !(isNode || /\.exe$/i.test(code))) {
      plugin.error = t('Tipo de plugin no compatible: {0}', code);
      return;
    }
    const args = [
      '-port', String(this.port),
      '-pluginUUID', plugin.uuid,
      '-registerEvent', 'registerPlugin',
      '-info', JSON.stringify(this.info(plugin)),
    ];
    const env = { ...process.env };
    if (isNode) env.ELECTRON_RUN_AS_NODE = '1';
    const child = spawn(isNode ? process.execPath : file, isNode ? [file, ...args] : args, {
      cwd: plugin.dir, env, stdio: 'ignore', windowsHide: true,
    });
    plugin.child = child;
    plugin.error = null;
    const ended = (reason) => {
      if (plugin.child !== child) return; // parado o reemplazado a propósito
      plugin.child = null;
      plugin.error = t('El plugin se cerró ({0})', reason);
      this.emit('change');
      if (plugin.restarts++ < MAX_RESTARTS) {
        setTimeout(() => {
          if (this.list.get(plugin.uuid) === plugin && !plugin.child) this.launch(plugin);
        }, 3000);
      }
    };
    child.on('error', (error) => ended(error.message));
    child.on('exit', (exitCode) => ended(t('código {0}', exitCode)));
  }

  info(plugin) {
    return {
      application: {
        font: 'Segoe UI', language: this.language, platform: 'windows',
        platformVersion: os.release(), version: '7.1.0',
      },
      plugin: { uuid: plugin.uuid, version: plugin.manifest.Version },
      devicePixelRatio: 2,
      colors: {
        buttonPressedBackgroundColor: '#303030FF', buttonPressedBorderColor: '#646464FF',
        buttonPressedTextColor: '#969696FF', disabledColor: '#F7821B59',
        highlightColor: '#F7821BFF', mouseDownColor: '#CF6304FF',
      },
      devices: [DEVICE],
    };
  }

  onConnection(socket, request) {
    socket.on('error', () => {});
    socket.once('message', (raw) => {
      let hello;
      try { hello = JSON.parse(raw); } catch { return socket.close(); }
      const plugin = this.list.get(hello.uuid);
      // Un navegador siempre manda Origin: así una web no puede hacerse pasar por un plugin.
      if (hello.event === 'registerPlugin' && plugin && !request.headers.origin) {
        plugin.socket = socket;
        socket.on('message', (data) => this.onMessage(data, plugin));
        socket.on('close', () => { if (plugin.socket === socket) plugin.socket = null; });
        this.send(plugin.uuid, { event: 'deviceDidConnect', device: DEVICE.id, deviceInfo: DEVICE });
        this.emit('ready', plugin.uuid);
        this.emit('change');
      } else if (hello.event === 'registerPropertyInspector' && this.inspector?.uuid === hello.uuid) {
        const inspector = this.inspector;
        inspector.socket = socket;
        socket.on('message', (data) => this.onMessage(data, this.list.get(inspector.plugin), inspector));
        this.emit('inspector', inspector, true);
        socket.on('close', () => this.emit('inspector', inspector, false));
      } else {
        socket.close();
      }
    });
  }

  onMessage(raw, plugin, inspector) {
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    if (plugin) this.emit('message', message, plugin, inspector);
  }

  send(uuid, message) {
    this.list.get(uuid)?.socket?.send(JSON.stringify(message));
  }

  sendInspector(context, message) {
    if (this.inspector?.context === context) this.inspector.socket?.send(JSON.stringify(message));
  }

  // Acción -> { plugin, action } del manifest.
  find(actionUuid) {
    for (const plugin of this.list.values()) {
      const action = plugin.manifest.Actions.find((a) => a.UUID === actionUuid);
      if (action) return { plugin, action };
    }
  }

  // Las rutas de imagen del manifest van sin extensión.
  image(plugin, name) {
    if (!name) return null;
    for (const suffix of ['@2x.png', '.png', '.svg', '.jpg', '.gif', '']) {
      const file = path.resolve(plugin.dir, name + suffix);
      if (!file.startsWith(plugin.dir + path.sep) || !fs.existsSync(file)) continue;
      const ext = path.extname(file).slice(1).replace('svg', 'svg+xml').replace('jpg', 'jpeg');
      return `data:image/${ext};base64,${fs.readFileSync(file, 'base64')}`;
    }
    return null;
  }

  // Descomprime sin instalar, para poder enseñar qué es antes de ejecutarlo.
  async unpack(file) {
    const tmp = path.join(this.dir, '.tmp');
    await extract(file, tmp);
    const name = fs.readdirSync(tmp).find((f) => /^[\w.-]+\.sdPlugin$/.test(f));
    if (!name) throw new Error(t('El archivo no contiene ningún plugin de Stream Deck'));
    return { dir: path.join(tmp, name), manifest: readManifest(path.join(tmp, name)) };
  }

  async install({ dir, manifest }) {
    await this.stop(this.list.get(manifest.UUID));
    const target = path.join(this.dir, path.basename(dir));
    fs.rmSync(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    fs.renameSync(dir, target);
    return this.load(target);
  }

  async remove(uuid) {
    const plugin = this.list.get(uuid);
    if (!plugin) return;
    await this.stop(plugin);
    this.list.delete(uuid);
    fs.rmSync(plugin.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }

  async stop(plugin) {
    const child = plugin?.child;
    if (!child) return;
    plugin.child = null;
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill();
    await exited;
  }

  stopAll() {
    return Promise.all([...this.list.values()].map((p) => this.stop(p)));
  }
}

module.exports = { Plugins, DEVICE, extract, unsupported };
