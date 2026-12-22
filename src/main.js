const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, dialog, shell, safeStorage, net } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { execFile } = require('node:child_process');
const { Devices } = require('./device');
const { Plugins, DEVICE, extract, unsupported } = require('./plugins');
const createStore = require('./store');
const { Updater } = require('./updater');
const createActions = require('./actions');
const { newKey, newPage, newProfile, importProfile, cloneKey, cloneProfile } = require('./profiles');
const foreground = require('./foreground');
const apps = require('./apps');
const { version } = require('../package.json');
const exeIcon = require('./exeicon');
const { installed } = require('./installed');
const keyboard = require('./keyboard');
const qrcode = require('qrcode-generator');
const { Remote, newToken } = require('./remote');
const soundpad = require('./soundpad')(() => shell.openExternal('steam://rungameid/629520'));
const { EN, t, setLanguage, language } = require('./ui/i18n');
const { TEMPLATES, exeOf, isInstalled, soundpadProfile, obsProfile, fromTemplate, presetKey, presets } = require('./templates');

const VENDOR_APP = 'mars gaming msd.exe';
const VENDOR_WATCHER = 'streamdockwatcher.exe';
const updater = new Updater(app.isPackaged ? require('electron-updater').autoUpdater : null);
const UPDATE_EVERY = 24 * 3600e3;
const store = createStore((...args) => net.fetch(...args));
const PRELOADED = path.join(__dirname, '..', 'plugins'); // plugins que se instalan solos al arrancar

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(start);

let win, tray, plugins, config, configFile, saveTimer;
let quitting = false;
let vendorRunning = true; // hasta comprobarlo, no se toca el aparato
let processes = new Set();
const device = new Devices((jpeg, width, height) => nativeImage.createFromBuffer(jpeg).resize({ width, height, quality: 'best' }).toBitmap());
const remote = new Remote();
// La contraseña se guarda cifrada por Windows para este usuario. Nunca se manda a la ventana.
const obs = require('./obs')(() => {
  try {
    return config.obs?.password ? safeStorage.decryptString(Buffer.from(config.obs.password, 'base64')) : '';
  } catch {
    return ''; // la configuración viene de otro PC: hay que escribirla otra vez
  }
});
const visuals = new Map(); // id de tecla -> { images: { estado|all }, title, flash } puesto por el plugin

// ---------- Configuración ----------

const isPreset = (p) => !!(p.preset || p.plugin); // venía hecho, de la app o de un plugin
function loadConfig() {
  configFile = path.join(app.getPath('userData'), 'config.json');
  setLanguage('en');
  try {
    config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    if (config.language) setLanguage(config.language);
  } catch (error) {
    // Un archivo dañado se aparta en vez de sobrescribirlo.
    if (error.code !== 'ENOENT') fs.renameSync(configFile, `${configFile}.${Date.now()}.bak`);
    const profile = newProfile(t('Principal'));
    config = {
      profiles: [profile], current: { profile: profile.id, page: profile.pages[0].id },
      brightness: 80, globals: {},
    };
  }
  // Hasta la 0.1 no se apuntaba qué perfiles venían hechos: se reconocen una vez, por su nombre y su programa.
  if (!config.presetsMarked) {
    const ready = new Set([...Object.values(TEMPLATES).map((template) => template.name), ...PROGRAMS].flatMap((name) => [name, EN[name]]));
    for (const p of config.profiles) if (p.app && ready.has(p.name)) p.preset = true;
    config.presetsMarked = true;
  }
  // Hasta la 0.1, el volumen de Spotify eran las teclas de volumen de Windows; se reconocen por su color.
  for (const key of config.profiles.flatMap((p) => p.pages).flatMap((p) => Object.values(p.keys))) {
    const what = { 174: 'down', 175: 'up' }[key.action === 'hotkey' && key.settings.keys?.length === 1 && key.settings.keys[0]];
    if (!what || key.style?.tint !== TEMPLATES.spotify.tint) continue;
    Object.assign(key, { action: 'spotify', settings: { what }, title: undefined, style: { ...key.style, glyph: undefined, tint: undefined } });
  }
}

function writeConfig() {
  clearTimeout(saveTimer);
  saveTimer = null;
  fs.writeFileSync(`${configFile}.tmp`, JSON.stringify(config));
  fs.renameSync(`${configFile}.tmp`, configFile);
}

const save = () => { saveTimer ||= setTimeout(writeConfig, 500); };

const profile = () => config.profiles.find((p) => p.id === config.current.profile) || config.profiles[0];
const page = () => profile().pages.find((p) => p.id === config.current.page) || profile().pages[0];

function findKey(id) {
  for (const p of config.profiles) {
    for (const pg of p.pages) {
      for (const [pos, key] of Object.entries(pg.keys)) {
        if (key.id === id) return { pos, key, visible: pg === page() };
      }
    }
  }
}

// ---------- Mensajes a los plugins ----------

function keyPayload(pos, key) {
  const [column, row] = pos.split(',').map(Number);
  return {
    settings: key.settings, coordinates: { column, row }, controller: 'Keypad',
    state: key.state, isInMultiAction: false, resources: {},
  };
}

function toPlugin(event, pos, key, extra) {
  const found = plugins.find(key.action);
  if (!found) return;
  plugins.send(found.plugin.uuid, {
    event, action: key.action, context: key.id, device: DEVICE.id,
    payload: { ...keyPayload(pos, key), ...extra },
  });
}

function sendTitle(pos, key) {
  toPlugin('titleParametersDidChange', pos, key, {
    title: key.title ?? '',
    titleParameters: {
      fontFamily: '', fontSize: 12, fontStyle: '', fontUnderline: false,
      showTitle: true, titleAlignment: 'bottom', titleColor: '#ffffff',
    },
  });
}

function appear(pos, key) {
  toPlugin('willAppear', pos, key);
  sendTitle(pos, key);
}

function onPluginMessage(m, plugin, inspector) {
  const global = () => ({
    event: 'didReceiveGlobalSettings', id: m.id,
    payload: { settings: config.globals[plugin.uuid] || {} },
  });
  switch (m.event) {
    case 'getGlobalSettings':
      if (inspector) plugins.sendInspector(inspector.context, global());
      else plugins.send(plugin.uuid, global());
      return;
    case 'setGlobalSettings':
      config.globals[plugin.uuid] = m.payload || {};
      save();
      if (inspector) plugins.send(plugin.uuid, global());
      else if (plugins.inspector?.plugin === plugin.uuid) plugins.sendInspector(plugins.inspector.context, global());
      return;
    case 'openUrl':
      if (/^https?:/i.test(m.payload?.url)) shell.openExternal(m.payload.url);
      return;
    case 'logMessage':
      console.log(`[${plugin.uuid}]`, m.payload?.message);
      return;
    case 'switchToProfile':
      switchToProfile(plugin, m.payload || {}).catch((error) => notify(error.message));
      return;
  }

  // El resto se refiere a una tecla, que tiene que ser del propio plugin.
  const found = findKey(inspector ? inspector.context : m.context);
  if (!found || plugins.find(found.key.action)?.plugin !== plugin) return;
  const { pos, key, visible } = found;
  const visual = visuals.get(key.id) || { images: {} };
  visuals.set(key.id, visual);
  const payload = m.payload || {};
  const settings = () => ({
    event: 'didReceiveSettings', id: m.id, action: key.action, context: key.id,
    device: DEVICE.id, payload: keyPayload(pos, key),
  });

  switch (m.event) {
    case 'setSettings':
      key.settings = payload;
      save();
      if (inspector) plugins.send(plugin.uuid, settings());
      else plugins.sendInspector(key.id, settings());
      return;
    case 'getSettings':
      if (inspector) plugins.sendInspector(key.id, settings());
      else plugins.send(plugin.uuid, settings());
      return;
    case 'sendToPlugin':
      plugins.send(plugin.uuid, { event: 'sendToPlugin', action: key.action, context: key.id, payload });
      return;
    case 'sendToPropertyInspector':
      plugins.sendInspector(key.id, { event: 'sendToPropertyInspector', action: key.action, context: key.id, payload });
      return;
    case 'setImage':
      if (payload.target === 2) return; // 2 = solo software
      if (payload.state == null) visual.images = { all: payload.image };
      else visual.images[payload.state] = payload.image;
      break;
    case 'setTitle':
      visual.title = payload.title;
      break;
    case 'setState':
      key.state = payload.state || 0;
      save();
      break;
    case 'showAlert':
    case 'showOk':
      flash(key, m.event === 'showOk' ? 'ok' : 'alert');
      return;
    default:
      return;
  }
  if (visible && (m.event === 'setImage' || !waiting.has(pos))) draw(pos);
}

// ---------- Dibujo ----------

function keyImage(key) {
  if (key.icon) return key.icon;
  if (key.style?.glyph && key.style.glyph !== 'none') return null;
  const found = plugins.find(key.action);
  if (!found) return null;
  const { plugin, action } = found;
  const images = visuals.get(key.id)?.images || {};
  const image = images[key.state] ?? images.all;
  if (!image) return plugins.image(plugin, (action.States[key.state] || action.States[0]).Image);
  if (/^data:/i.test(image)) return image;
  return plugins.image(plugin, image.replace(/\.\w+$/, '')) || plugins.image(plugin, image);
}

const GROUP_ICONS = { Sistema: 'monitor', Deck: 'layout-grid', Multiacción: 'layers', Sonido: 'volume-2', Información: 'activity', Apps: 'blocks', Soundpad: 'music', OBS: 'video' };
const PROGRAMS = ['OBS', 'Soundpad']; // con acciones propias, además de los de TEMPLATES
const TINTS = { Sistema: '#7ab0ff', Deck: '#ffb454', Multiacción: '#c99bff', Sonido: '#5fd6a5', Información: '#5ccfe6', Apps: '#ff8fb1', Soundpad: '#ff9d5c', OBS: '#b9c2d0' };
const iconOf = (action, settings) => (typeof action.icon === 'function' ? action.icon(settings) : action.icon);

// Un perfil de navegador vale para varios: lleva siempre el mismo icono, no el del último usado.
const exeFor = (p) => (appsOf(p).includes('chrome.exe') && exeOf('browser')) || p.exe;

// Icono dibujado en la tecla: el elegido por el usuario, el del programa que abre o el de la acción.
function keyGlyph(key) {
  const action = builtin(key.action);
  const tint = key.style?.tint || action?.tint?.(key.settings) || TINTS[action?.group];
  if (key.style?.glyph) return { glyph: key.style.glyph, tint };
  if (key.icon || !action) return {};
  // Etiqueta de un perfil: el icono de su programa, o el genérico si no se encuentra.
  if (key.action === 'label' && key.settings.app) {
    const own = profileIcon(profile());
    return own ? { badge: own } : { glyph: key.settings.app, tint };
  }
  if (action.bare) return {};
  const target = key.action === 'page' && key.settings.profile !== profile().id && config.profiles.find((p) => p.id === key.settings.profile);
  const badge = target ? profileIcon(target) : programIcon(key.action === 'open' ? key.settings.target : key.action === 'soundpad' && installed('Soundpad'));
  return badge ? { badge } : { glyph: iconOf(action, key.settings), tint };
}

// Logo incluido en la app, para quien no tenga el programa o lo tenga en otra carpeta. `id` es el de TEMPLATES, u «obs».
const logos = new Map();
function logo(id) {
  if (!logos.has(id)) {
    const file = path.join(__dirname, 'ui', 'logos', `${id}.svg`);
    logos.set(id, fs.existsSync(file) ? `data:image/svg+xml;base64,${fs.readFileSync(file, 'base64')}` : null);
  }
  return logos.get(id);
}

// Icono del programa al que está ligado un perfil.
function profileIcon(p) {
  const apps = appsOf(p);
  const program = apps.includes('obs64.exe') ? 'OBS' : apps.includes('soundpad.exe') ? 'Soundpad' : null;
  if (program) return programIcon(installed(program)) || logo(program.toLowerCase());
  const id = Object.keys(TEMPLATES).find((key) => TEMPLATES[key].apps.some((name) => apps.includes(name)));
  return programIcon(exeFor(p) || (id && exeOf(id))) || (id ? logo(id) : null);
}

const programIcons = new Map(); // ruta -> imagen, o null si no tiene
function programIcon(file) {
  if (!file || !path.isAbsolute(file)) return null;
  if (!programIcons.has(file)) {
    programIcons.set(file, /\.exe$/i.test(file) ? exeIcon(path.normalize(file)) : null);
    // Accesos directos, documentos y programas sin icono grande: el que muestra Windows.
    if (!programIcons.get(file)) {
      app.getFileIcon(path.normalize(file), { size: 'large' }).then((image) => {
        programIcons.set(file, image.toDataURL());
        for (const [pos, key] of Object.entries(page().keys)) if (key.settings?.target === file) draw(pos);
      }).catch(() => {}); // sin icono propio se queda el genérico
    }
  }
  return programIcons.get(file);
}

function keyTitle(key) {
  if (key.title != null) return key.title;
  const title = visuals.get(key.id)?.title;
  if (title != null) return title;
  if (builtin(key.action)) return actions[key.action].title(key.settings, key);
  return plugins.find(key.action) ? '' : t('Falta plugin');
}

const toWindow = (...args) => { if (win && !win.isDestroyed()) win.webContents.send(...args); };

const positions = () => Array.from({ length: device.layout.cols * device.layout.rows },
  (_, i) => `${i % device.layout.cols},${Math.floor(i / device.layout.cols)}`);
const waiting = new Set(); // teclas a la espera de la primera imagen de su plugin
let waitTimer;

function draw(pos) {
  waiting.delete(pos);
  const key = page().keys[pos];
  toWindow('draw', pos, key ? {
    image: keyImage(key), frames: key.icon ? key.frames : undefined, ...keyGlyph(key), title: keyTitle(key), style: key.style, flash: visuals.get(key.id)?.flash,
    dots: builtin(key.action)?.dots?.(key.settings, key),
    size: key.title == null ? builtin(key.action)?.size : undefined,
  } : null);
}

const drawAll = () => positions().forEach(draw);

function flash(key, kind) {
  const visual = visuals.get(key.id) || { images: {} };
  visuals.set(key.id, visual);
  const redraw = () => {
    const found = findKey(key.id);
    if (found?.visible) draw(found.pos);
  };
  visual.flash = kind;
  redraw();
  setTimeout(() => { visual.flash = null; redraw(); }, 1200);
}

const notify = (message) => toWindow('notify', message);

// Las acciones guardan sus textos en español y se traducen al enviarlas a la ventana.
const shown = (fields) => fields?.map((field) => ({
  ...field, label: field.label && t(field.label), placeholder: field.placeholder && t(field.placeholder),
  options: field.options?.map(([value, name]) => [value, t(name)]),
}));
// `name` identifica la categoría; `title` es lo que se ve.
// Categoría con las teclas ya hechas de un programa.
function presetGroup(id) {
  const { name, icon, tint, note } = TEMPLATES[id];
  return {
    name, title: t(name), note: note && t(note), glyph: icon, tint, icon: programIcon(exeOf(id)) || logo(id) || undefined, folded: true, kind: 'program', installed: isInstalled(id),
    actions: presets(id).map(({ id: uuid, key }) => {
      const action = actions[key.action];
      const shortcut = key.action === 'hotkey';
      const anywhere = !shortcut || key.settings.app || key.settings.keys.length === 1 && key.settings.keys[0] >= 166;
      return {
        uuid, tint, step: false, anywhere: !!anywhere, glyph: key.style?.glyph || iconOf(action, key.settings),
        name: key.title ?? t(action.fields[0].options.find(([value]) => value === key.settings.what)[1]),
        tooltip: `${shortcut ? `${key.settings.label}. ` : ''}${anywhere ? t('Funciona desde cualquier programa.') : t('Se envía al programa que tengas delante.')}`,
      };
    }),
  };
}

function pushState() {
  const groups = Object.entries(Object.groupBy(Object.keys(actions), (id) => actions[id].group)).map(([name, ids]) => ({
    name, title: t(name), kind: PROGRAMS.includes(name) ? 'program' : 'app', installed: !!installed(name), glyph: GROUP_ICONS[name], icon: programIcon(installed(name)) || logo(name.toLowerCase()) || undefined, tint: TINTS[name], actions: ids.map((uuid) => ({ uuid, ...actions[uuid] })).map((a) => (
      { uuid: a.uuid, name: t(a.name), tooltip: a.tooltip && t(a.tooltip), fields: shown(a.fields), step: a.step, only: a.only, glyph: iconOf(a, {}), icon: a.uuid === 'soundpad' && programIcon(installed('Soundpad')) || undefined, tint: TINTS[name] })),
  }));
  for (const p of plugins.list.values()) {
    groups.push({
      name: p.manifest.Name, title: p.manifest.Name, kind: 'plugin', icon: plugins.image(p, p.manifest.CategoryIcon || p.manifest.Icon), uuid: p.uuid, error: p.error, connected: !!p.socket,
      actions: p.manifest.Actions
        .filter((a) => (a.Controllers || ['Keypad']).includes('Keypad') && a.VisibleInActionsList !== false)
        .map((a) => ({ uuid: a.UUID, name: a.Name, tooltip: a.Tooltip, icon: plugins.image(p, a.Icon) })),
    });
  }
  groups.push(...Object.keys(TEMPLATES).map(presetGroup));
  for (const group of groups) {
    group.hidden = !(config.categories?.[group.uuid || group.name] ?? group.kind !== 'program'); // los programas, solo si se piden
    group.count = group.actions.filter((action) => action.only !== 'step').length;
    if (group.hidden && group.folded) group.actions = []; // no hace falta enviar sus teclas
  }
  toWindow('state', {
    layout: device.layout,
    formats: device.formats,
    devices: device.names.map((name) => t(name)),
    remote: remoteState,
    update: updater.state,
    obs: { status: obs.state.status, saved: !!config.obs?.password, lists: obsVersion },
    actions: groups,
    profiles: config.profiles.map((p) => ({ id: p.id, name: p.name, app: p.app, preset: isPreset(p), pages: p.pages.map(({ id, name }) => ({ id, name })) })),
    current: { profile: profile().id, page: page().id },
    keys: page().keys,
    canPaste: !!copied,
    canUndo: !!history.length,
    brightness: config.brightness,
    screenOff: config.screenOff || 0,
    language: language(),
    follow: following(),
    fixed: !!config.fixed,
    version,
    home: homeProfile().id,
    animate: config.animate !== false,
    templates: [...Object.entries(TEMPLATES).map(([id, { name }]) => ({ id, name: t(name) })), { id: 'soundpad', name: t('Soundpad, con todos tus sonidos') }, { id: 'obs', name: t('OBS, con tus escenas y fuentes de sonido') }],
    autostart: app.getLoginItemSettings(LOGIN).executableWillLaunchAtLogin,
    status: device.screens.size ? 'connected' : vendorRunning ? 'vendor' : 'disconnected',
  });
  remote.send(phoneState());
}

// ---------- Móvil ----------

let remoteState = { on: false };
const phoneState = () => ({
  cols: device.layout.cols, rows: device.layout.rows, profile: profile().id, page: page().id,
  profiles: config.profiles.map((p) => ({ id: p.id, name: p.name, preset: isPreset(p), pages: p.pages.map(({ id, name }) => ({ id, name })) })),
  names: Object.fromEntries(Object.entries(page().keys).map(([pos, key]) => [pos, String(keyTitle(key) || t(builtin(key.action)?.name || 'Tecla'))])),
});

async function setRemote(on) {
  config.remote ||= { token: newToken() };
  config.remote.on = on;
  save();
  try {
    if (on) await remote.start(config.remote.token);
    else await remote.stop();
  } catch (error) {
    config.remote.on = false;
    throw error;
  } finally {
    showRemote();
  }
}

function showRemote() {
  let qr;
  if (remote.url) {
    const code = qrcode(0, 'M');
    code.addData(remote.url);
    code.make();
    qr = `data:image/svg+xml,${encodeURIComponent(code.createSvgTag({ cellSize: 4, margin: 16, scalable: true }))}`;
  }
  remoteState = { on: !!remote.url, url: remote.url, qr, offline: !!remote.url?.includes('//127.'), visited: false };
  pushState();
}

// ---------- Navegación ----------

function show(profileId, pageId) {
  for (const [pos, key] of Object.entries(page().keys)) toPlugin('willDisappear', pos, key);
  const from = config.current;
  config.current = { profile: profileId, page: pageId };
  shownAt = Date.now();
  config.current = { profile: profile().id, page: page().id };
  if (from.page !== config.current.page) lastPage = from;
  save();
  for (const [pos, key] of Object.entries(page().keys)) appear(pos, key);
  pushState();
  // Las teclas de un plugin en marcha esperan a su imagen real: enviar antes la genérica dobla el retraso.
  waiting.clear();
  for (const pos of positions()) {
    const key = page().keys[pos];
    if (key && !key.icon && plugins.find(key.action)?.plugin.socket) waiting.add(pos);
    else draw(pos);
  }
  watchApps();
  clearTimeout(waitTimer);
  waitTimer = setTimeout(() => [...waiting].forEach(draw), 200);
}

let lastPage = null; // para la acción «Volver»
let previous = null;
async function switchToProfile(plugin, { profile: name, page: index }) {
  if (!name) {
    if (previous) show(previous.profile, previous.page);
    return;
  }
  const wanted = path.basename(name);
  let target = config.profiles.find((p) => p.plugin === plugin.uuid && (p.source ?? p.name) === wanted);
  if (!target) {
    const entry = (plugin.manifest.Profiles || []).find((p) => path.basename(p.Name) === wanted);
    if (!entry) return;
    target = await importFrom(path.join(plugin.dir, `${entry.Name}.streamDeckProfile`), plugin.uuid);
  }
  if (profile() !== target) previous = { ...config.current };
  show(target.id, (target.pages[index ?? 0] || target.pages[0]).id);
}

async function importFrom(file, pluginUuid) {
  const tmp = path.join(app.getPath('userData'), `import-${randomUUID()}`);
  try {
    await extract(file, tmp);
    const imported = importProfile(tmp, pluginUuid);
    config.profiles.push(imported);
    save();
    return imported;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---------- Pulsaciones ----------

const held = new Map(); // posición -> tecla pulsada, para soltar la misma aunque cambie la página

async function press(pos) {
  lastUse = Date.now();
  if (blank) return setBlank(false); // el primer toque solo enciende la pantalla
  const key = page().keys[pos];
  if (!key || held.has(pos)) return;
  held.set(pos, key);
  toWindow('pressed', pos, true);
  if (!builtin(key.action)) return toPlugin('keyDown', pos, key);
  try {
    await actions[key.action].press?.(key.settings, key);
    save(); // algunas acciones recuerdan por dónde iban
  } catch (error) {
    flash(key, 'alert');
    notify(error.message);
  }
  if (page().keys[pos] === key) draw(pos);
}

function release(pos) {
  const key = held.get(pos);
  if (!key) return;
  held.delete(pos);
  toWindow('pressed', pos, false);
  if (builtin(key.action)) return actions[key.action].release?.(key.settings, key);
  const found = plugins.find(key.action);
  if (!found) return;
  toPlugin('keyUp', pos, key);
  // Stream Deck alterna solo las acciones de dos estados.
  if (found.action.States.length === 2 && !found.action.DisableAutomaticStates) {
    key.state = key.state ? 0 : 1;
    save();
    if (page().keys[pos] === key) draw(pos);
  }
}

// ---------- Acciones propias ----------

const actions = createActions({
  exists: (id) => !!findKey(id),
  sound: ({ file, ...rest }) => toWindow('sound', { ...rest, url: file && pathToFileURL(file).href }),
  async open(target) {
    const error = /^https?:/i.test(target) ? await shell.openExternal(target) : await shell.openPath(target);
    if (error) throw new Error(error);
  },
  pageName(s) {
    const target = config.profiles.find((p) => p.id === s.profile);
    return target !== profile() && target?.pages.length === 1 ? target.name : target?.pages.find((p) => p.id === s.page)?.name;
  },
  async app(name, what) {
    // Con Spotify delante, su atajo también quita el «me gusta»; desde detrás solo se puede poner.
    if (name === 'spotify' && what === 'like' && isFront('spotify.exe')) {
      keyboard.press([18, 16, 66]);
      await new Promise((resolve) => setTimeout(resolve, 40));
      return keyboard.release([18, 16, 66]);
    }
    return apps.run(name, what);
  },
  async focus(name) {
    if (isFront(name)) return;
    const exe = config.profiles.find((p) => appsOf(p).includes(name))?.exe;
    if (!exe) throw new Error(t('No encuentro {0}. Ábrelo una vez y vuelve a probar', name));
    const error = await shell.openPath(exe); // si ya está abierto, trae su ventana
    if (error) throw new Error(error);
    for (let i = 0; i < 30; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (isFront(name)) return;
    }
    throw new Error(t('Windows no ha dejado traer {0} al frente', path.basename(exe, '.exe'))); // sin esto, el atajo iría a otro programa
  },
  soundpad,
  obs,
  pageDots: () => (profile().pages.length > 1 ? [profile().pages.indexOf(page()), profile().pages.length] : null),
  pageIndicator: () => `${page().name}\n${profile().pages.indexOf(page()) + 1} / ${profile().pages.length}`,
  goTo(s) {
    const { id, pages } = profile();
    const i = pages.indexOf(page());
    if (s.go === 'back') {
      if (lastPage) show(lastPage.profile, lastPage.page);
    } else if (s.go === 'home') {
      const home = homeProfile();
      show(home.id, home.pages[0].id);
    } else if (s.go) {
      show(id, pages[{ next: (i + 1) % pages.length, prev: (i || pages.length) - 1, first: 0 }[s.go]].id);
    } else if (s.page) show(s.profile, s.page);
  },
  brightness(what) {
    if (what === 'off') return setBlank(true);
    const value = { up: config.brightness + 10, down: config.brightness - 10 }[what] ?? Number(what);
    api.brightness(Math.min(100, Math.max(10, value)));
    pushState();
  },
});
const builtin = (id) => (Object.hasOwn(actions, id) ? actions[id] : undefined);

// ---------- Cada segundo ----------

let blank = false;
let lastUse = Date.now();
function setBlank(on) {
  blank = on;
  toWindow('blank', on);
  device.setBrightness(on ? 0 : config.brightness);
}

const isFront = (name) => path.basename(foreground() || '').toLowerCase() === name;
function watchApps() {
  const keys = Object.values(page().keys);
  const visible = keys.map((key) => builtin(key.action)?.app).filter(Boolean);
  apps.watch(visible.filter((name) => name !== 'obs'));
  obs.watch(visible.includes('obs'), keys.filter((key) => builtin(key.action)?.app === 'obs'));
}
const redrawApps = (changed) => {
  for (const [pos, key] of Object.entries(page().keys)) if (changed.includes(builtin(key.action)?.app)) draw(pos);
};
apps.onChange = redrawApps;

let obsStatus = 'closed';
let obsLists; // las últimas leídas
let obsVersion = 0; // sube cuando cambian
obs.onChange = () => {
  // Escenas o fuentes nuevas: la ventana vuelve a leer las listas que tenga abiertas.
  const { scenes, inputs, profiles, collections } = obs.state;
  const lists = JSON.stringify([scenes, inputs.map(({ url, title }) => [url, title]), profiles, collections]);
  const changed = lists !== obsLists;
  if (changed) obsVersion++;
  obsLists = lists;
  if (quitting) return;
  redrawApps(['obs']);
  if (changed || obs.state.status !== obsStatus) pushState();
  obsStatus = obs.state.status;
};

const appsOf = (p) => (p.app ? p.app.split(', ') : []);
const STAY = 60000; // lo que dura abierto un perfil que no toca si no se usa el aparato
let shownAt = 0;
const RETURN_DELAY = 1500; // pasar un momento por la barra de tareas no cambia de perfil
let focused = null; // último programa con el foco
let focusedAt = 0;
let settled = false; // ya se decidió qué hacer con ese programa: lo que se elija a mano después se respeta
const hasKeys = (p) => p.pages.some((g) => Object.keys(g.keys).length);
// El de los programas sin perfil propio: el elegido o, si no, el primero que no sea de un programa.
const homeProfile = () => config.profiles.find((p) => p.id === config.home) || config.profiles.find((p) => !p.app && hasKeys(p)) || config.profiles[0];
const following = () => config.follow !== false && !config.fixed;
function followApp() {
  const file = foreground();
  if (file == null || file === process.execPath) return; // al editar en esta ventana no se cambia de perfil
  const name = path.basename(file).toLowerCase();
  const target = config.profiles.find((p) => appsOf(p).includes(name) && hasKeys(p)); // uno vacío dejaría el aparato en negro
  if (!following()) {
    if (config.fixed) returnFrom(homeProfile(), name);
    return;
  }
  if (name !== focused) {
    focused = name;
    focusedAt = Date.now();
    settled = false;
    if (!target) return;
    if (target.exe !== file) {
      target.exe = file; // para mostrar su icono
      save();
      drawAll();
    }
    if (target !== profile()) show(target.id, target.pages[0].id);
  } else if (!target && !settled && Date.now() - focusedAt > RETURN_DELAY) {
    settled = true;
    const home = homeProfile();
    if (home !== profile() && (profile().app || !hasKeys(profile()))) show(home.id, home.pages[0].id);
  } else if (profile().app) returnFrom(target || homeProfile(), name);
}
// Al rato de abrir a mano otro perfil se vuelve al que toca, salvo que se esté usando su programa.
function returnFrom(due, name) {
  if (due === profile() || appsOf(profile()).includes(name)) return;
  if (Date.now() - Math.max(lastUse, shownAt) > STAY) show(due.id, due.pages[0].id);
}

function tick() {
  watchApps();
  for (const [pos, key] of Object.entries(page().keys)) if (builtin(key.action)?.live) draw(pos);
  if (config.screenOff && !blank && Date.now() - lastUse > config.screenOff * 60000) setBlank(true);
}

// ---------- Procesos en marcha ----------

function watchProcesses() {
  const tasklist = path.join(process.env.SystemRoot, 'System32', 'tasklist.exe');
  execFile(tasklist, ['/FO', 'CSV', '/NH'], { windowsHide: true }, (error, stdout) => {
    if (!error) {
      const now = new Set([...stdout.matchAll(/^"([^"]+)"/gm)].map((m) => m[1].toLowerCase()));
      for (const p of plugins.list.values()) announceApps(p, processes, now);
      processes = now;
      const vendor = now.has(VENDOR_APP);
      const changed = vendor !== vendorRunning;
      vendorRunning = vendor;
      // Dos programas escribiendo a la vez en el aparato se pisan: se cierra la app original y, hasta
      // que desaparezca, no se toca el aparato.
      if (vendor) {
        device.disconnect();
        closeVendorApp();
      } else device.connect().catch((e) => console.error('MSD:', e.message));
      if (changed) pushState();
    }
    if (!quitting) setTimeout(watchProcesses, 3000);
  });
}

function closeVendorApp() {
  const taskkill = path.join(process.env.SystemRoot, 'System32', 'taskkill.exe');
  const args = ['/F', '/T', '/IM', VENDOR_APP];
  if (processes.has(VENDOR_WATCHER)) args.push('/IM', VENDOR_WATCHER);
  execFile(taskkill, args, { windowsHide: true }, (error) => {
    if (error) console.error('No se pudo cerrar MARS GAMING MSD:', error.message);
  });
}

function announceApps(plugin, before, now) {
  for (const name of plugin.manifest.ApplicationsToMonitor?.windows || []) {
    const was = before.has(name.toLowerCase());
    const is = now.has(name.toLowerCase());
    if (was !== is) {
      plugins.send(plugin.uuid, {
        event: is ? 'applicationDidLaunch' : 'applicationDidTerminate', payload: { application: name },
      });
    }
  }
}

// ---------- Interfaz ----------

async function installPlugin(file, repo) {
  const unpacked = await plugins.unpack(file);
  const { manifest } = unpacked;
  const problem = unsupported(manifest);
  if (problem) throw new Error(problem);
  const { response } = await dialog.showMessageBox(win, {
    type: 'question', buttons: [t('Instalar'), t('Cancelar')], defaultId: 0, cancelId: 1,
    message: t('¿Instalar {0} {1}?', manifest.Name, manifest.Version),
    detail: t('Autor declarado: {0}\n\nEl plugin ejecuta su propio programa en tu PC. Instálalo solo si confías en su origen.', manifest.Author)
      + (repo ? `\n\n${t('Descargado de github.com/{0}. Nadie lo ha revisado.', repo)}` : ''),
  });
  if (response !== 0) return false;
  await finishInstall(unpacked);
  if (repo) {
    (config.pluginRepos ||= {})[manifest.UUID] = repo;
    save();
  }
  return true;
}

async function finishInstall(unpacked) {
  const { manifest } = unpacked;
  const plugin = await plugins.install(unpacked);
  if (!plugin) throw new Error(t('El plugin no se pudo cargar'));
  const bundled = (manifest.Profiles || []).find((p) => p.DeviceType === DEVICE.type);
  if (bundled && !config.profiles.some((p) => p.plugin === plugin.uuid)) {
    const imported = await importFrom(path.join(plugin.dir, `${bundled.Name}.streamDeckProfile`), plugin.uuid);
    show(imported.id, imported.pages[0].id);
  }
  pushState();
  drawAll();
}

// Cada archivo se instala una sola vez: si luego se quita el plugin, no vuelve.
async function installPreloaded() {
  if (!fs.existsSync(PRELOADED)) return;
  config.preloaded ||= [];
  for (const file of fs.readdirSync(PRELOADED, { recursive: true })) {
    if (!file.endsWith('.streamDeckPlugin') || config.preloaded.includes(file)) continue;
    try {
      await finishInstall(await plugins.unpack(path.join(PRELOADED, file)));
      config.preloaded.push(file);
      save();
    } catch (error) {
      console.error(`No se pudo instalar ${file}:`, error.message);
    }
  }
}

const pick = async (options) => (await dialog.showOpenDialog(win, options)).filePaths[0];

// Un programa solo puede activar un perfil: se quita de los demás.
function linkApps(target, apps) {
  for (const p of config.profiles) {
    const own = p === target ? apps : appsOf(p).filter((app) => !apps.includes(app));
    p.app = own.join(', ') || undefined;
  }
}

let copied = null;

// Deshacer guarda qué tecla había en cada hueco, no una copia: los ajustes posteriores no se pierden.
const history = [];
function remember(...positions) {
  const { keys } = page();
  history.push({ ...config.current, slots: positions.map((pos) => [pos, keys[pos]]) });
  if (history.length > 50) history.shift();
}

function removeKey(pos) {
  const key = page().keys[pos];
  if (!key) return;
  toPlugin('willDisappear', pos, key);
  visuals.delete(key.id);
  delete page().keys[pos];
}

const api = {
  ready() { pushState(); drawAll(); sendMaximized(); toWindow('visible', win.isVisible()); },
  minimize: () => win.minimize(),
  maximize: () => (win.isMaximized() ? win.unmaximize() : win.maximize()),
  close: () => win.close(),
  frame(pos, frames) { device.setImage(pos, frames); },
  remote: setRemote,
  // Al abrir la ventana del móvil: la red puede haber cambiado desde que se arrancó.
  async locateRemote() {
    const before = remote.url;
    if (before) await remote.locate();
    if (remote.url !== before) showRemote();
  },
  // Cambia la clave: los móviles que entraban con la anterior quedan fuera.
  newLink() {
    config.remote.token = newToken();
    return setRemote(true);
  },
  sounds: () => soundpad.sounds(),
  // Al abrir los ajustes de una tecla: sin aviso si OBS está cerrado, que ya lo dice el panel.
  obsConnect: () => obs.connect().then(() => true, () => false),
  async scenes() { await obs.connect(); return obs.state.scenes; },
  async inputs() { await obs.connect(); return obs.state.inputs; },
  ...obs.lists,
  category(id, on) {
    config.categories = { ...config.categories, [id]: !!on };
    save();
    pushState();
  },
  obsPassword(password) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error(t('Windows no permite cifrar la contraseña, así que no se ha guardado'));
    config.obs = { password: password ? safeStorage.encryptString(String(password)).toString('base64') : undefined };
    save();
    return obs.reconnect().finally(pushState);
  },
  checkUpdate: () => updater.check(),
  installUpdate: () => updater.install(),
  quit: () => app.quit(),
  link(name) {
    if (['releases', 'issues'].includes(name)) shell.openExternal(`https://github.com/zJose006/streamdeck-universal/${name}`);
  },
  show,
  press,
  release,
  brightness(value) {
    config.brightness = value;
    setBlank(false);
    save();
  },
  assign(pos, action) {
    remember(pos);
    removeKey(pos);
    const key = presetKey(action) || newKey(action);
    page().keys[pos] = key;
    save();
    appear(pos, key);
    pushState();
    draw(pos);
  },
  clear(pos) {
    if (!page().keys[pos]) return;
    remember(pos);
    removeKey(pos);
    save();
    pushState();
    draw(pos);
  },
  undo() {
    const last = history.pop();
    const target = config.profiles.find((p) => p.id === last?.profile)?.pages.find((p) => p.id === last.page);
    if (!target) return pushState(); // esa página ya no existe
    if (target !== page()) show(last.profile, last.page);
    for (const [pos] of last.slots) removeKey(pos);
    for (const [pos, key] of last.slots) {
      if (key) {
        target.keys[pos] = key;
        appear(pos, key);
      }
      draw(pos);
    }
    save();
    pushState();
  },
  // Cambios del panel propio: título, icono o ajustes de una acción básica.
  edit(pos, changes) {
    const key = page().keys[pos];
    if (!key) return;
    if ('icon' in changes && !changes.frames) changes.frames = undefined; // los fotogramas eran del icono anterior
    // El aspecto llega por partes: se suma al que ya tenía.
    if (changes.style) changes.style = { ...key.style, ...changes.style };
    Object.assign(key, changes);
    save();
    if ('title' in changes) sendTitle(pos, key);
    pushState();
    draw(pos);
  },
  // Intercambia dos teclas, o mueve una a un hueco.
  move(from, to) {
    const { keys } = page();
    if (from === to || !keys[from]) return;
    remember(from, to);
    for (const pos of [from, to]) if (keys[pos]) toPlugin('willDisappear', pos, keys[pos]);
    [keys[from], keys[to]] = [keys[to], keys[from]];
    if (!keys[from]) delete keys[from];
    save();
    for (const pos of [from, to]) if (keys[pos]) appear(pos, keys[pos]);
    pushState();
    draw(from);
    draw(to);
  },
  rename(kind, name) {
    const target = kind === 'page' ? page() : profile();
    // El plugin sigue buscando su perfil por el nombre original.
    if (kind === 'profile' && target.plugin) target.source ??= target.name;
    target.name = name;
    save();
    pushState();
    drawAll();
  },
  autostart(on) {
    app.setLoginItemSettings({ ...LOGIN, openAtLogin: on });
    pushState();
  },
  screenOff(minutes) {
    config.screenOff = Number(minutes) || 0;
    lastUse = Date.now();
    save();
  },
  copy(pos) {
    const key = page().keys[pos];
    if (!key) return;
    copied = structuredClone(key);
    pushState();
  },
  paste(pos) {
    if (!copied) return;
    remember(pos);
    removeKey(pos);
    const key = cloneKey(copied);
    page().keys[pos] = key;
    save();
    appear(pos, key);
    pushState();
    draw(pos);
  },
  profileApp(name) {
    const apps = [...new Set(name.split(',').map((app) => path.basename(app.trim()).toLowerCase()).filter(Boolean)
      .map((app) => (path.extname(app) ? app : `${app}.exe`)))];
    linkApps(profile(), apps);
    focused = null;
    save();
    pushState();
  },
  // El perfil por defecto. Fijo: no cambia aunque se abran otros programas.
  home(fixed) {
    config.home = profile().id;
    config.fixed = !!fixed;
    focused = null;
    save();
    pushState();
  },
  animate(on) {
    config.animate = on;
    save();
    pushState();
    drawAll();
  },
  language(next) {
    if (!['es', 'en'].includes(next)) return;
    config.language = next;
    setLanguage(next);
    save();
    trayMenu();
    loadWindow(); // al cargar pide el estado y redibuja las teclas
  },
  follow(on) {
    config.follow = on;
    config.fixed = false;
    focused = null;
    save();
  },
  async addTemplate(id) {
    const special = {
      soundpad: async () => soundpadProfile(await soundpad.sounds(), device.layout),
      obs: async () => { await obs.connect(); return obsProfile(obs.state, device.layout); },
    };
    if (!Object.hasOwn(special, id) && !Object.hasOwn(TEMPLATES, id)) return;
    const added = Object.hasOwn(special, id) ? await special[id]() : fromTemplate(id, config.profiles, device.layout);
    added.preset = true;
    config.profiles.push(added);
    config.categories = { ...config.categories, [TEMPLATES[id]?.name ?? { soundpad: 'Soundpad', obs: 'OBS' }[id]]: true };
    linkApps(added, appsOf(added));
    show(added.id, added.pages[0].id);
  },
  runningApps: () => [...processes].filter((name) => name.endsWith('.exe')).sort(),
  duplicateProfile() {
    const copy = cloneProfile(profile(), t('{0} (copia)', profile().name));
    config.profiles.push(copy);
    show(copy.id, copy.pages[0].id);
  },
  async exportProfile() {
    const { filePath } = await dialog.showSaveDialog(win, {
      defaultPath: `${profile().name.replace(/[\\/:*?"<>|]/g, '_')}.perfil.json`, filters: [{ name: t('Perfil'), extensions: ['json'] }],
    });
    if (!filePath) return;
    const { id, name, pages } = profile();
    fs.writeFileSync(filePath, JSON.stringify({ id, name, pages }));
    notify(t('Perfil exportado.'));
  },
  async importProfile() {
    const file = await pick({ filters: [{ name: t('Perfiles'), extensions: ['json', 'streamDeckProfile'] }] });
    if (!file) return;
    let added;
    if (/\.json$/i.test(file)) {
      const source = JSON.parse(fs.readFileSync(file, 'utf8'));
      added = cloneProfile(source, source.name);
      config.profiles.push(added);
      save();
    } else added = await importFrom(file);
    show(added.id, added.pages[0].id);
  },
  addPage() {
    const added = newPage(t('Página {0}', profile().pages.length + 1));
    profile().pages.push(added);
    show(profile().id, added.id);
  },
  async removePage() {
    if (profile().pages.length === 1 || !await confirm(t('¿Borrar "{0}" con todas sus teclas?', page().name))) return;
    const p = profile();
    const old = page();
    show(p.id, p.pages.find((x) => x !== old).id);
    p.pages = p.pages.filter((x) => x !== old);
    save();
    pushState();
  },
  addProfile() {
    const added = newProfile(t('Perfil {0}', config.profiles.length + 1));
    config.profiles.push(added);
    show(added.id, added.pages[0].id);
  },
  async removeProfile() {
    if (config.profiles.length === 1 || !await confirm(t('¿Borrar el perfil "{0}" y todas sus páginas?', profile().name))) return;
    const old = profile();
    const next = config.profiles.find((x) => x !== old);
    show(next.id, next.pages[0].id);
    config.profiles = config.profiles.filter((x) => x !== old);
    save();
    pushState();
  },
  async installPlugin() {
    const file = await pick({ filters: [{ name: t('Plugin de Stream Deck'), extensions: ['streamDeckPlugin'] }] });
    if (file) await installPlugin(file);
  },
  async store() {
    const repos = new Set(Object.entries(config.pluginRepos || {}).filter(([uuid]) => plugins.list.has(uuid)).map(([, repo]) => repo));
    return (await store.list()).map((plugin) => ({ ...plugin, installed: repos.has(plugin.repo) }));
  },
  async installFrom(repo) {
    const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'streamdeck-plugin-'));
    try {
      const file = path.join(dir, 'plugin.streamDeckPlugin');
      fs.writeFileSync(file, await store.download(repo));
      return await installPlugin(file, repo);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
  openRepo(repo) {
    if (createStore.REPO.test(repo)) shell.openExternal(`https://github.com/${repo}`);
  },
  async removePlugin(uuid) {
    if (!await confirm(t('¿Desinstalar este plugin? Sus teclas se quedan, pero dejarán de funcionar.'))) return;
    await plugins.remove(uuid);
    pushState();
    drawAll();
  },
  pickTarget: () => pick({ properties: ['openFile'] }),
  // Prepara el panel de ajustes de un plugin; la interfaz lo carga en un <webview>.
  inspect(pos) {
    const key = page().keys[pos];
    const found = key && plugins.find(key.action);
    const file = found && (found.action.PropertyInspectorPath || found.plugin.manifest.PropertyInspectorPath);
    if (!file) {
      plugins.inspector = null;
      return null;
    }
    const uuid = randomUUID();
    plugins.inspector = { uuid, context: key.id, plugin: found.plugin.uuid };
    const actionInfo = { action: key.action, context: key.id, device: DEVICE.id, payload: keyPayload(pos, key) };
    return {
      url: pathToFileURL(path.join(found.plugin.dir, file)).href,
      args: [String(plugins.port), uuid, 'registerPropertyInspector',
        JSON.stringify(plugins.info(found.plugin)), JSON.stringify(actionInfo)],
    };
  },
};

async function confirm(message) {
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning', message, buttons: [t('Borrar'), t('Cancelar')], defaultId: 1, cancelId: 1,
  });
  return response === 0;
}

const sendMaximized = () => toWindow('maximized', win.isMaximized());

const loadWindow = () => win.loadFile(path.join(__dirname, 'ui', 'index.html'), { query: { lang: language() } });

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 420, minHeight: 620, backgroundColor: '#141518',
    icon: path.join(__dirname, 'ui', 'app.ico'),
    title: 'StreamDeck Universal', frame: false, // la barra de ventana está en ui/index.html
    show: !process.argv.includes('--hidden'),
    webPreferences: {
      preload: path.join(__dirname, 'ui', 'preload.js'),
      webviewTag: true,
      autoplayPolicy: 'no-user-gesture-required', // los sonidos los lanza el MSD, no un clic
      backgroundThrottling: false, // la ventana dibuja las teclas aunque esté oculta
    },
  });
  loadWindow();
  for (const event of ['maximize', 'unmaximize']) win.on(event, sendMaximized);
  for (const event of ['show', 'hide', 'minimize', 'restore']) win.on(event, () => toWindow('visible', win.isVisible() && !win.isMinimized()));
  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
  });
}

// Los paneles de los plugins no abren ventanas propias ni salen de su archivo.
app.on('web-contents-created', (_, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event) => event.preventDefault());
});

const LOGIN = { path: process.execPath, args: [...(app.isPackaged ? [] : [path.join(__dirname, '..')]), '--hidden'] };
const showWindow = () => { win.show(); win.focus(); };

const trayMenu = () => tray.setContextMenu(Menu.buildFromTemplate([
  { label: t('Abrir'), click: showWindow },
  { label: t('Salir del todo'), click: () => app.quit() },
]));

async function start() {
  loadConfig();
  device.setBrightness(config.brightness);
  if (config.layout) device.layout = config.layout;
  device.on('down', press);
  device.on('up', release);
  device.on('change', () => {
    config.layout = device.layout;
    save();
    pushState();
    drawAll();
  });
  remote.on('visit', () => {
    remoteState.visited = true;
    pushState();
  });
  remote.on('phone', (phone) => {
    remoteState.visited = false;
    device.add(randomUUID(), phone);
    if (blank) phone.setBrightness(0);
  });
  remote.on('show', (profileId, pageId) => { if (config.profiles.some((p) => p.id === profileId)) show(profileId, pageId); });

  plugins = new Plugins(path.join(app.getPath('userData'), 'plugins'), language());
  plugins.on('message', onPluginMessage);
  plugins.on('change', pushState);
  plugins.on('ready', (uuid) => {
    announceApps(plugins.list.get(uuid), new Set(), processes);
    for (const [pos, key] of Object.entries(page().keys)) {
      if (plugins.find(key.action)?.plugin.uuid === uuid) appear(pos, key);
    }
  });
  plugins.on('inspector', (inspector, opened) => {
    const found = findKey(inspector.context);
    if (!found) return;
    plugins.send(inspector.plugin, {
      event: opened ? 'propertyInspectorDidAppear' : 'propertyInspectorDidDisappear',
      action: found.key.action, context: inspector.context, device: DEVICE.id,
    });
  });

  ipcMain.handle('api', async (event, name, ...args) => {
    if (win.isDestroyed() || event.sender !== win.webContents || !Object.hasOwn(api, name)) return;
    try {
      return await api[name](...args);
    } catch (error) {
      console.error(name, error);
      notify(error.message);
    }
  });

  await plugins.start();
  await installPreloaded();
  createWindow();
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'ui', 'tray.png')));
  tray.setToolTip('StreamDeck Universal');
  trayMenu();
  tray.on('click', showWindow);
  app.on('second-instance', showWindow);
  watchProcesses();
  setInterval(tick, 1000);
  setInterval(followApp, 300);
  if (config.remote?.on) setRemote(true).catch((error) => notify(error.message));

  updater.on('change', pushState);
  updater.on('found', (version) => notify(t('Hay una versión nueva: {0}. Instálala desde Ajustes.', version)));
  setTimeout(() => updater.check(true), 10e3);
  setInterval(() => updater.check(true), UPDATE_EVERY);
}

app.on('window-all-closed', () => {});
app.on('before-quit', (event) => {
  if (quitting || !plugins) return;
  event.preventDefault();
  quitting = true;
  if (saveTimer) writeConfig();
  apps.stop();
  obs.stop();
  Promise.race([
    Promise.all([plugins.stopAll(), device.close(), remote.stop()]),
    new Promise((resolve) => setTimeout(resolve, 2000)),
  ]).finally(() => app.exit());
});
