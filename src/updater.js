// Actualizaciones desde las versiones publicadas en GitHub. Solo en la app instalada: desde el código no hay nada que instalar.
const { EventEmitter } = require('node:events');

// `state.phase`: source, idle, checking, latest, available, downloading, installing o error. Emite `change` y `found` (versión).
class Updater extends EventEmitter {
  constructor(engine) {
    super();
    this.engine = engine;
    this.state = { phase: engine ? 'idle' : 'source' };
    if (!engine) return;
    Object.assign(engine, { autoDownload: false, autoInstallOnAppQuit: false, logger: null });
    engine.on('error', () => {}); // cada llamada ya devuelve su error
    engine.on('download-progress', ({ percent }) => {
      const rounded = Math.floor(percent);
      if (rounded !== this.state.percent) this.set({ ...this.state, percent: rounded });
    });
  }

  set(state) {
    this.state = state;
    this.emit('change', state);
  }

  // `quiet`: la búsqueda automática no enseña sus errores, por ejemplo sin conexión.
  async check(quiet = false) {
    if (!['idle', 'latest', 'error'].includes(this.state.phase)) return;
    this.set({ phase: 'checking' });
    try {
      const result = await this.engine.checkForUpdates();
      if (!result?.isUpdateAvailable) return this.set({ phase: 'latest' });
      const { version } = result.updateInfo;
      this.set({ phase: 'available', version });
      this.emit('found', version);
    } catch (error) {
      console.error('Actualización:', error.message);
      this.set({ phase: quiet ? 'idle' : 'error' });
    }
  }

  // Descarga, comprueba la huella del archivo, cierra la app, instala y la vuelve a abrir.
  async install() {
    if (this.state.phase !== 'available') return;
    const { version } = this.state;
    this.set({ phase: 'downloading', version, percent: 0 });
    try {
      await this.engine.downloadUpdate();
      this.set({ phase: 'installing', version });
      this.engine.quitAndInstall(true, true);
    } catch (error) {
      console.error('Actualización:', error.message);
      this.set({ phase: 'error' });
    }
  }
}

module.exports = { Updater };
