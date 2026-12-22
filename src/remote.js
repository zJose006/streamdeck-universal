// El deck en el móvil: una página web servida en la red local. Solo entra quien tenga la clave del enlace.
const { EventEmitter } = require('node:events');
const { randomBytes, timingSafeEqual, createHash } = require('node:crypto');
const http = require('node:http');
const dgram = require('node:dgram');
const fs = require('node:fs');
const path = require('node:path');
const { WebSocketServer } = require('ws');
const { Screen } = require('./device');
const { t, language } = require('./ui/i18n');

const PORT = 47820;
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/icon.png': ['icon.png', 'image/png'],
  '/app.webmanifest': ['app.webmanifest', 'application/manifest+json'],
};
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' blob:; connect-src 'self' ws:; manifest-src 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache',
};
const newToken = () => randomBytes(24).toString('base64url');
const digest = (text) => createHash('sha256').update(String(text)).digest();

// La dirección por la que este PC sale a la red. «Conectar» un socket UDP no envía nada: solo elige la ruta.
const localAddress = () => new Promise((resolve) => {
  const socket = dgram.createSocket('udp4');
  const finish = (address) => { socket.close(); resolve(address); };
  socket.once('error', () => finish('127.0.0.1'));
  socket.connect(53, '192.0.2.1', () => finish(socket.address().address));
});

class Phone extends Screen {
  constructor(socket) {
    super('Móvil', null); // sin rejilla propia: usa la que haya
    Object.assign(this, { socket, open: true });
    this.held = new Set();
    socket.on('close', () => this.disconnect());
  }

  json(message) { if (this.open) this.socket.send(JSON.stringify(message)); }

  // Espera a que salga antes de mandar otra: con mala cobertura se saltan fotogramas en vez de acumularse.
  write([[pos, jpeg]]) {
    const [col, row] = pos.split(',').map(Number);
    return new Promise((resolve, reject) => {
      this.socket.send(Buffer.concat([Buffer.from([col, row]), jpeg]), (error) => (error ? reject(error) : resolve()));
    });
  }

  touch(pos, down) {
    if (down === this.held.has(pos)) return;
    if (down) {
      this.held.add(pos);
      this.press(pos);
    } else {
      this.held.delete(pos);
      this.emit('up', pos);
    }
  }

  setBrightness(percent) { this.json({ blank: percent === 0 }); }

  disconnect() {
    if (!this.open) return;
    for (const pos of [...this.held]) this.touch(pos, false); // si se corta a media pulsación, no se queda pulsada
    super.disconnect();
    this.socket.terminate();
  }

  async close() { this.disconnect(); }
}

// Emite `visit` cuando un aparato abre la página, `phone` con cada móvil que entra y `show` (perfil, página) cuando pide otra página.
class Remote extends EventEmitter {
  constructor(host = '0.0.0.0', port = PORT) {
    super();
    Object.assign(this, { host, port, url: null });
    this.phones = new Set();
  }

  async start(token) {
    await this.stop();
    this.secret = digest(token);
    const server = http.createServer((request, response) => {
      const file = request.method === 'GET' && Object.hasOwn(FILES, request.url.split('?')[0]) && FILES[request.url.split('?')[0]];
      if (!file) return response.writeHead(404, HEADERS).end();
      let body = fs.readFileSync(path.join(__dirname, 'remote', file[0]));
      if (file[0].endsWith('.html')) body = String(body).replace(/\{\{(.+?)\}\}/g, (_, text) => (text === 'lang' ? language() : t(text)));
      response.writeHead(200, { ...HEADERS, 'Content-Type': file[1] }).end(body);
      if (file[0].endsWith('.html')) this.emit('visit');
    });
    const sockets = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
    sockets.on('error', () => {}); // ya lo cuenta `server`
    sockets.on('connection', (socket) => this.welcome(socket));
    await new Promise((resolve, reject) => {
      server.once('error', (error) => reject(error.code === 'EADDRINUSE' ? new Error(t('El puerto {0} está ocupado por otro programa', this.port)) : error));
      server.listen(this.port, this.host, resolve);
    });
    Object.assign(this, { server, sockets, token });
    await this.locate();
  }

  // La dirección cambia con la red, y al iniciar con Windows puede que aún no haya.
  async locate() {
    const address = await localAddress();
    if (this.server) this.url = `http://${address}:${this.server.address().port}/#${this.token}`; // tras la almohadilla: no viaja en la petición
  }

  welcome(socket) {
    let phone = null;
    const timer = setTimeout(() => socket.terminate(), 5000);
    socket.on('error', () => socket.terminate());
    socket.on('close', () => clearTimeout(timer));
    socket.on('message', (data) => {
      let message;
      try { message = JSON.parse(data); } catch { return socket.terminate(); }
      if (!phone) {
        clearTimeout(timer);
        if (!timingSafeEqual(digest(message?.token), this.secret)) return socket.close(4001, 'clave');
        phone = new Phone(socket);
        this.phones.add(phone);
        phone.on('gone', () => this.phones.delete(phone));
        this.emit('phone', phone);
        return;
      }
      if (typeof message?.down === 'boolean' && /^\d{1,2},\d$/.test(message.pos)) phone.touch(message.pos, message.down);
      else if (typeof message?.profile === 'string') this.emit('show', message.profile, message.page);
    });
  }

  send(message) { for (const phone of this.phones) phone.json(message); }

  async stop() {
    if (!this.server) return;
    const { server } = this;
    this.server = this.url = null;
    for (const socket of this.sockets.clients) socket.terminate();
    this.sockets.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

module.exports = { Remote, newToken };
