// Pantallas donde se ve el deck: aparatos USB y móviles. Todas muestran la misma página.
//   Screen: lo común, manda las imágenes sin repetir ni acumular. MiraBox y Elgato: los aparatos. Devices: el conjunto.
// Cada pantalla pide sus imágenes en un formato, "lado:giro" (píxeles y grados), y la ventana las dibuja así.
const { EventEmitter } = require('node:events');
const HID = require('node-hid');
const elgato = require('@elgato-stream-deck/node');

const PLAIN = '144:0'; // imagen derecha

class Screen extends EventEmitter {
  constructor(name, layout, format = PLAIN) {
    super();
    Object.assign(this, { name, layout, format, open: false });
    this.batch = 1; // imágenes por envío
    this.pending = new Map(); // posición -> JPEG por enviar
    this.sent = new Map(); // posición -> JPEG que ya se ve
  }

  // No se repite lo que ya se ve, y de cada tecla solo va lo último.
  setImage(pos, jpeg) {
    if (!this.open) return;
    if (this.sent.get(pos)?.equals(jpeg)) {
      this.pending.delete(pos);
      return;
    }
    this.pending.set(pos, jpeg);
    if (!this.pumping) this.pump();
  }

  // En tandas cortas, para que se vea algo enseguida; la tecla recién pulsada pasa delante.
  async pump() {
    this.pumping = true;
    while (this.open && this.pending.size) {
      const batch = [...this.pending]
        .sort(([a], [b]) => (b === this.lastPressed) - (a === this.lastPressed))
        .slice(0, this.batch);
      for (const [pos, jpeg] of batch) {
        this.pending.delete(pos);
        this.sent.set(pos, jpeg);
      }
      try {
        await this.write(batch);
      } catch {
        this.disconnect();
      }
    }
    this.pumping = false;
  }

  press(pos) {
    this.lastPressed = pos;
    this.emit('down', pos);
  }

  disconnect() {
    if (!this.open) return;
    this.open = false;
    this.pending.clear();
    this.sent.clear();
    this.emit('gone');
  }
}

// ---------- Familia MiraBox: Mars Gaming, Ajazz, Mirabox, Soomfon... ----------
// Modelos y formatos según los proyectos opendeck-akp153 y opendeck-akp03. Solo el MSD-ONE está probado en un aparato real.

// Tecla en orden de lectura -> identificador del aparato, contado desde 1.
const GRID_15 = { layout: { cols: 6, rows: 3, side: true }, ids: [13, 10, 7, 4, 1, 16, 14, 11, 8, 5, 2, 17, 15, 12, 9, 6, 3, 18] }; // la columna 5 son las pantallas laterales
const GRID_6 = { layout: { cols: 3, rows: 2 }, ids: [1, 2, 3, 4, 5, 6] }; // sus ruedas y botones sin pantalla no se usan
const V1 = { ...GRID_15, packet: 512, format: '85:-90' };
const V3 = { ...GRID_15, packet: 1024, format: '95:-90', sideFormat: '82:-90', release: true };
const SMALL_V2 = { ...GRID_6, packet: 1024, format: '60:0' };
const SMALL_V3 = { ...GRID_6, packet: 1024, format: '64:90', release: true };
const MODELS = {
  '0b00:1000': ['Mars Gaming MSD-ONE', V1],
  '0b00:1005': ['Mars Gaming MSD-ONE', V3],
  '0b00:1001': ['Mars Gaming MSD-TWO', SMALL_V2],
  '5548:6674': ['Ajazz AKP153', V1],
  '0300:1010': ['Ajazz AKP153E', V1],
  '0300:1020': ['Ajazz AKP153R', V1],
  '0300:3010': ['Ajazz AKP153E', V3],
  '0300:3011': ['Ajazz AKP153R', V3],
  '5548:6670': ['Mirabox HSV293S', V1],
  '6603:1014': ['Mirabox HSV293S', V3],
  '6603:1005': ['Mirabox HSV293S', V3],
  '0c00:1000': ['Mad Dog GK150K', V1],
  '1200:2014': ['Mad Dog GK150K', V3],
  '0a00:1001': ['Risemode Vision 01', V1],
  '1500:3003': ['Soomfon Stream Controller', V3],
  '1500:3004': ['Exibel XF-A3503A', V3],
  '1500:3005': ['Streonor S15', V3],
  '0500:1001': ['TMICE Stream Controller', V1],
  '0600:1000': ['Womier D15', V1],
  '0400:1000': ['Monstargear TS115', V1],
  '0100:1008': ['Anko Shortcut Dock', V3],
  '0300:1001': ['Ajazz AKP03', SMALL_V2],
  '0300:1002': ['Ajazz AKP03E', SMALL_V2],
  '0300:1003': ['Ajazz AKP03R', SMALL_V2],
  '0300:3002': ['Ajazz AKP03E', SMALL_V3],
  '0300:3003': ['Ajazz AKP03R', SMALL_V3],
  '6602:1000': ['Mirabox N3', SMALL_V2],
  '6602:1002': ['Mirabox N3', SMALL_V2],
  '6603:1002': ['Mirabox N3', SMALL_V3],
  '6603:1003': ['Mirabox N3', SMALL_V3],
  '1500:3001': ['Soomfon Stream Controller SE', SMALL_V3],
  '5548:1001': ['TreasLin N3', SMALL_V3],
  '0200:2000': ['Redragon SS-551', SMALL_V3],
};
const hex = (n) => n.toString(16).padStart(4, '0');
// Otros aparatos comparten números genéricos como estos: la interfaz propia de la familia los distingue.
const modelOf = (info) => (info.usagePage === 0xffa0 && info.usage === 1 ? MODELS[`${hex(info.vendorId)}:${hex(info.productId)}`] : undefined);

const posToId = (pos, { layout, ids } = V1) => {
  const [col, row] = pos.split(',').map(Number);
  return ids[row * layout.cols + col];
};
const idToPos = (id, { layout, ids } = V1) => {
  const i = ids.indexOf(id);
  return i < 0 ? null : `${i % layout.cols},${Math.floor(i / layout.cols)}`;
};

// El primer byte es el report ID (0); el resto se rellena hasta el tamaño del paquete.
const packet = (bytes, size) => {
  const buf = Buffer.alloc(size + 1);
  Buffer.from(bytes).copy(buf, 1);
  return buf;
};
const command = (size, name, ...args) => packet([...Buffer.from('CRT\0\0'), ...Buffer.from(name), ...args], size);
const imagePackets = (id, jpeg, size = V1.packet) => {
  const out = [command(size, 'BAT', 0, 0, jpeg.length >> 8, jpeg.length & 0xff, id)];
  for (let i = 0; i < jpeg.length; i += size) out.push(packet(jpeg.subarray(i, i + size), size));
  return out;
};

class MiraBox extends Screen {
  constructor(hid, name, model) {
    super(name, model.layout, model.format);
    Object.assign(this, { hid, model, sideFormat: model.sideFormat, open: true });
    this.batch = 4; // cada refresco añade unos 40 ms, pero sin él no se ve nada
    this.queue = Promise.resolve();
    hid.on('data', (data) => this.onData(data));
    hid.on('error', () => this.disconnect());
  }

  command(...args) { return command(this.model.packet, ...args); }

  start(brightness) {
    this.send([this.command('DIS'), this.command('LIG', 0, 0, brightness), this.command('CLE', 0, 0, 0, 0xff), this.command('STP')]);
    this.keepAlive = setInterval(() => this.send([this.command('CONNECT')]), 10000);
  }

  disconnect() {
    if (!this.open) return;
    clearInterval(this.keepAlive);
    this.hid.close().catch(() => {});
    super.disconnect();
  }

  onData(data) {
    if (data.subarray(0, 3).toString() !== 'ACK') return;
    const pos = idToPos(data[9], this.model);
    if (!pos) return;
    if (this.model.release && !data[10]) return this.emit('up', pos);
    this.press(pos);
    // El firmware v1 solo avisa de la pulsación, no de cuándo se suelta la tecla.
    if (!this.model.release) setTimeout(() => this.emit('up', pos), 20);
  }

  // En serie: un paquete ajeno en mitad de una imagen la corrompe.
  send(packets) {
    this.queue = this.queue.then(async () => {
      if (!this.open) return;
      try {
        for (const p of packets) await this.hid.write(p);
      } catch {
        this.disconnect();
      }
    });
    return this.queue;
  }

  // El aparato tarda unos 30 ms por imagen, pese lo que pese.
  write(batch) {
    return this.send([
      ...batch.flatMap(([pos, jpeg]) => imagePackets(posToId(pos, this.model), jpeg, this.model.packet)), this.command('STP'),
    ]);
  }

  setBrightness(percent) { this.send([this.command('LIG', 0, 0, percent)]); }

  async close() {
    await this.send([this.command('CLE', 0, 0, 0, 0xff), this.command('STP')]);
    this.disconnect();
  }
}

// ---------- Stream Deck de Elgato ----------

class Elgato extends Screen {
  // `decode(jpeg, ancho, alto)` devuelve los píxeles en BGRA.
  constructor(panel, decode) {
    const buttons = panel.CONTROLS.filter((control) => control.type === 'button');
    super(`Elgato ${panel.PRODUCT_NAME}`, {
      cols: Math.max(...buttons.map((b) => b.column)) + 1, rows: Math.max(...buttons.map((b) => b.row)) + 1,
    });
    Object.assign(this, { panel, decode, open: true });
    this.buttons = new Map(buttons.map((b) => [`${b.column},${b.row}`, b]));
    panel.on('down', (control) => { if (control.type === 'button') this.press(`${control.column},${control.row}`); });
    panel.on('up', (control) => { if (control.type === 'button') this.emit('up', `${control.column},${control.row}`); });
    panel.on('error', () => this.disconnect());
  }

  async start(brightness) {
    await this.panel.clearPanel();
    this.setBrightness(brightness);
  }

  async write([[pos, jpeg]]) {
    const button = this.buttons.get(pos);
    if (button?.feedbackType !== 'lcd') return; // el pedal y los botones táctiles no tienen pantalla
    const { width, height } = button.pixelSize;
    await this.panel.fillKeyBuffer(button.index, this.decode(jpeg, width, height), { format: 'bgra' });
  }

  setBrightness(percent) { this.panel.setBrightness(percent).catch(() => {}); } // el pedal no tiene

  disconnect() {
    if (!this.open) return;
    this.panel.close().catch(() => {});
    super.disconnect();
  }

  async close() {
    await this.panel.resetToLogo().catch(() => {});
    this.disconnect();
  }
}

// ---------- Todas a la vez ----------

const DEFAULT = { cols: 6, rows: 3, side: false }; // hasta que se conecta el primer aparato
class Devices extends EventEmitter {
  constructor(decode) {
    super();
    Object.assign(this, { decode, brightness: 80, layout: DEFAULT });
    this.screens = new Map(); // ruta USB o id de móvil -> pantalla
  }

  get names() { return [...this.screens.values()].map((screen) => screen.name); }
  get formats() { return [...new Set([...this.screens.values()].flatMap((s) => [s.format, s.sideFormat]).filter(Boolean))]; }

  add(id, screen) {
    this.screens.set(id, screen);
    screen.on('down', (pos) => this.emit('down', pos));
    screen.on('up', (pos) => this.emit('up', pos));
    screen.on('gone', () => {
      this.screens.delete(id);
      this.changed();
    });
    this.changed();
  }

  // La rejilla en la que caben todos los aparatos. Sin ninguno se queda la última; el móvil usa la que haya.
  changed() {
    const layouts = [...this.screens.values()].map((screen) => screen.layout).filter(Boolean);
    if (layouts.length) {
      const cols = Math.max(...layouts.map((l) => l.cols));
      this.layout = { cols, rows: Math.max(...layouts.map((l) => l.rows)), side: cols === 6 && layouts.some((l) => l.side) };
    }
    this.emit('change');
  }

  // Busca aparatos nuevos. Uno ocupado por otro programa se vuelve a intentar en la siguiente búsqueda.
  async connect() {
    if (this.searching) return;
    this.searching = true;
    try {
      for (const info of await HID.devicesAsync()) {
        if (this.screens.has(info.path)) continue;
        const model = modelOf(info);
        const isElgato = !model && elgato.getStreamDeckDeviceInfo(info);
        if (!model && !isElgato) continue;
        try {
          const screen = model
            ? new MiraBox(await HID.HIDAsync.open(info.path), ...model)
            : new Elgato(await elgato.openStreamDeck(info.path), this.decode);
          await screen.start(this.brightness);
          this.add(info.path, screen);
        } catch (error) {
          console.error(`${info.product}:`, error.message);
        }
      }
    } finally {
      this.searching = false;
    }
  }

  // `frames`: la misma tecla en cada formato pedido.
  setImage(pos, frames) {
    const [col, row] = pos.split(',').map(Number);
    for (const screen of this.screens.values()) {
      const { layout, format, sideFormat } = screen;
      if (layout && (col >= layout.cols || row >= layout.rows)) continue;
      const jpeg = frames[sideFormat && col === 5 ? sideFormat : format];
      if (jpeg) screen.setImage(pos, Buffer.from(jpeg));
    }
  }

  setBrightness(percent) {
    this.brightness = percent;
    for (const screen of this.screens.values()) screen.setBrightness(percent);
  }

  // Suelta los aparatos USB; los móviles siguen.
  disconnect() { for (const screen of [...this.screens.values()]) if (screen.layout) screen.disconnect(); }
  async close() { await Promise.all([...this.screens.values()].map((screen) => screen.close())); }
}

module.exports = { Devices, Screen, MiraBox, Elgato, MODELS, PLAIN, modelOf, posToId, idToPos, imagePackets, command, PACKET: V1.packet };
