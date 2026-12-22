// Control remoto de Soundpad (Steam) por su canal local, sin teclas. Cada orden es un texto, como DoPlaySound(3).
const net = require('node:net');
const { t } = require('./ui/i18n');

const PIPE = '\\\\.\\pipe\\sp_remote_control';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// La respuesta no trae marca de fin: la lista acaba en su etiqueta y lo demás cabe en un mensaje.
const ask = (command, pipe) => new Promise((resolve, reject) => {
  const socket = net.connect(pipe);
  const chunks = [];
  const finish = (error) => {
    clearTimeout(timer);
    socket.destroy();
    if (error) reject(error);
    else resolve(Buffer.concat(chunks).toString('utf8'));
  };
  const timer = setTimeout(() => finish(new Error(t('Soundpad no responde'))), 5000);
  socket.on('connect', () => socket.write(command));
  socket.on('error', finish);
  socket.on('end', () => finish());
  socket.on('data', (data) => {
    chunks.push(data);
    const text = Buffer.concat(chunks).toString('utf8');
    if (!text.startsWith('<') || /<\/Soundlist>\s*$|<Soundlist\s*\/>\s*$/.test(text)) finish();
  });
});

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text) => text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (
  name ? ENTITIES[name] ?? all : String.fromCodePoint(parseInt(hex || dec, hex ? 16 : 10))));
const parseList = (xml) => [...xml.matchAll(/<Sound\s([^>]*)>/g)].map(([, attributes]) => {
  const read = Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, decode(value)]));
  return { index: Number(read.index), url: read.url, title: read.title || read.tag || read.url };
});

module.exports = (launch, pipe = PIPE) => {
  let queue = Promise.resolve(); // Soundpad atiende las órdenes de una en una
  const send = (command) => {
    const answer = queue.then(() => ask(command, pipe));
    queue = answer.catch(() => {});
    return answer;
  };

  // Si está cerrado, lo abre y espera a que atienda.
  let opening = null;
  const open = async () => {
    await launch();
    for (let i = 0; i < 50; i++) {
      await sleep(500);
      try { return await send('GetVersion()'); } catch { /* sigue abriéndose */ }
    }
    throw new Error(t('No se pudo abrir Soundpad. Comprueba que Steam está en marcha'));
  };
  const request = async (command) => {
    try {
      return await send(command);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await (opening ||= open().finally(() => { opening = null; }));
      return send(command);
    }
  };
  const run = async (command) => {
    const answer = await request(command);
    if (!answer.startsWith('R-200')) throw new Error(t('Soundpad ha rechazado la orden ({0})', answer.trim()));
  };
  const sounds = async () => parseList(await request('GetSoundlist()'));

  return {
    sounds,
    // Por archivo y no por número: el número cambia al reordenar la lista de Soundpad.
    async play(url) {
      const sound = (await sounds()).find((s) => s.url === url);
      if (!sound) throw new Error(t('Ese sonido ya no está en Soundpad'));
      await run(`DoPlaySound(${sound.index})`);
    },
    async random() {
      const list = await sounds();
      if (!list.length) throw new Error(t('Soundpad no tiene sonidos'));
      await run(`DoPlaySound(${list[Math.floor(Math.random() * list.length)].index})`);
    },
    pause: () => run('DoTogglePause()'),
    stop: () => run('DoStopSound()'),
  };
};
module.exports.parseList = parseList;
