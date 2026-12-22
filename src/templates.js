// Perfiles ya hechos para programas concretos. Se activan solos mientras el programa tiene el foco.
// La última de 15 cede su sitio al salto a Spotify, si hay un perfil suyo. Cada tecla: [título, icono de ui/icons.js, atajo], o { action, settings }. Van en orden de lectura, 5 por fila.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { newKey, newPage } = require('./profiles');

// La tecla se identifica por su código, que no cambia con el idioma: ` y / de VS Code son Ñ y Ç en español.
const NAMED = {
  Ctrl: 17, Mayús: 16, Alt: 18, Tab: 9, Intro: 13, Esc: 27, '↑': 38, '↓': 40, '←': 37, '→': 39, Espacio: 32, Retroceso: 8, Supr: 46, Insert: 45, 'Re Pág': 33, 'Av Pág': 34, Ñ: 192, Ç: 191, 'Num +': 107, 'Num -': 109,
  'Pista anterior': 177, 'Reproducir / pausa': 179, 'Pista siguiente': 176, 'Bajar volumen': 174, Silenciar: 173, 'Subir volumen': 175,
  Atrás: 166, Adelante: 167,
  ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`Num ${n}`, 96 + n])),
};
const code = (name) => NAMED[name] ?? (/^F\d+$/.test(name) ? 111 + Number(name.slice(1)) : name.charCodeAt(0));

const { APPDATA = '', LOCALAPPDATA = '', ProgramFiles = '' } = process.env;
const PF86 = process.env['ProgramFiles(x86)'] || '';
const spotify = (what) => ({ action: 'spotify', settings: { what } });
const discord = (what) => ({ action: 'discord', settings: { what } });

// Programas que guardan cada versión en su carpeta, como «app-1.0.9000» o «Adobe Photoshop 2026»: la más nueva que tenga el .exe.
const newest = (root, prefix, exe) => {
  const versions = fs.existsSync(root) ? fs.readdirSync(root).filter((name) => name.startsWith(prefix)) : [];
  versions.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  const files = versions.map((name) => path.join(root, name, exe));
  return files.find((file) => fs.existsSync(file)) || '';
};

const TEMPLATES = {
  vscode: {
    name: 'VS Code', apps: ['code.exe'], icon: 'code', tint: '#4db2ff',
    find: () => [path.join(LOCALAPPDATA, 'Programs/Microsoft VS Code/Code.exe'), path.join(ProgramFiles, 'Microsoft VS Code/Code.exe')],
    keys: [
      ['Guardar', 'save', 'Ctrl + S'],
      ['Ir a archivo', 'file-text', 'Ctrl + P'],
      ['Comandos', 'command', 'Ctrl + Mayús + P'],
      ['Buscar en todo', 'search', 'Ctrl + Mayús + F'],
      ['Terminal', 'terminal', 'Ctrl + Ñ'],
      ['Depurar', 'play', 'F5'],
      ['Parar', 'square', 'Mayús + F5'],
      ['Paso', 'step-forward', 'F10'],
      ['Punto de parada', 'circle-dot', 'F9'],
      ['Comentar', 'message-circle', 'Ctrl + Ç'],
      ['Formatear', 'wand-sparkles', 'Mayús + Alt + F'],
      ['Renombrar', 'pencil', 'F2'],
      ['Ir a definición', 'crosshair', 'F12'],
      ['Git', 'git-branch', 'Ctrl + Mayús + G'],
      ['Barra lateral', 'panel-left', 'Ctrl + B'],
    ],
  },
  spotify: {
    name: 'Spotify', apps: ['spotify.exe'], icon: 'music', tint: '#1ed760', focus: 'spotify.exe',
    find: () => [path.join(APPDATA, 'Spotify/Spotify.exe')],
    keys: [
      spotify('prev'),
      spotify('play'),
      spotify('next'),
      spotify('like'),
      spotify('shuffle'),
      spotify('down'),
      spotify('mute'),
      spotify('up'),
      spotify('repeat'),
      ['Buscar', 'search', 'Ctrl + K'],
      ['Inicio', 'house', 'Alt + Mayús + H'],
      ['Biblioteca', 'library', 'Alt + Mayús + 0'],
      ['Favoritas', 'star', 'Alt + Mayús + S'],
      ['Cola', 'list-music', 'Alt + Mayús + Q'],
      { action: 'page', settings: { go: 'back' } },
    ],
    extra: [['Sonando', 'disc-3', 'Alt + Mayús + J']], // solo en la lista de acciones: en el perfil no cabe
  },
  discord: {
    name: 'Discord', apps: ['discord.exe'], icon: 'message-circle', tint: '#949cff',
    find: () => [newest(path.join(LOCALAPPDATA, 'Discord'), 'app-', 'Discord.exe')],
    keys: [
      discord('mic'),
      discord('deaf'),
      ['Responder', 'phone', 'Ctrl + Intro'],
      ['Ir a la llamada', 'phone-call', 'Ctrl + Mayús + Alt + V'],
      ['Buscar chat', 'search', 'Ctrl + K'],
      ['Sin leer ↑', 'arrow-up', 'Alt + Mayús + ↑'],
      ['Sin leer ↓', 'arrow-down', 'Alt + Mayús + ↓'],
      ['Servidor ↑', 'chevrons-up', 'Ctrl + Alt + ↑'],
      ['Servidor ↓', 'chevrons-down', 'Ctrl + Alt + ↓'],
      ['Marcar leído', 'check-check', 'Mayús + Esc'],
      ['Emoji', 'smile', 'Ctrl + E'],
      ['GIF', 'image-play', 'Ctrl + G'],
      ['Subir archivo', 'upload', 'Ctrl + Mayús + U'],
      ['Bandeja', 'inbox', 'Ctrl + I'],
      ['Miembros', 'users', 'Ctrl + U'],
    ],
  },
  browser: {
    name: 'Navegador', apps: ['brave.exe', 'chrome.exe', 'msedge.exe', 'firefox.exe', 'opera.exe', 'vivaldi.exe'], icon: 'globe', tint: '#ffb454',
    find: () => [path.join(ProgramFiles, 'BraveSoftware/Brave-Browser/Application/brave.exe'), path.join(ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
      path.join(ProgramFiles, 'Mozilla Firefox/firefox.exe'), path.join(PF86, 'Microsoft/Edge/Application/msedge.exe')],
    keys: [
      ['Atrás', 'arrow-left', 'Atrás'],
      ['Adelante', 'arrow-right', 'Adelante'],
      ['Recargar', 'refresh-cw', 'F5'],
      ['Dirección', 'link', 'Ctrl + L'],
      ['Buscar', 'search', 'Ctrl + F'],
      ['Pestaña ant.', 'chevron-left', 'Ctrl + Mayús + Tab'],
      ['Pestaña sig.', 'chevron-right', 'Ctrl + Tab'],
      ['Nueva', 'plus', 'Ctrl + T'],
      ['Cerrar', 'x', 'Ctrl + W'],
      ['Reabrir', 'undo-2', 'Ctrl + Mayús + T'],
      ['Alejar', 'zoom-out', 'Ctrl + Num -'],
      ['Acercar', 'zoom-in', 'Ctrl + Num +'],
      ['Marcador', 'star', 'Ctrl + D'],
      ['Descargas', 'download', 'Ctrl + J'],
      ['Play / pausa', 'play', 'Reproducir / pausa'],
    ],
  },
  photoshop: {
    name: 'Photoshop', apps: ['photoshop.exe'], icon: 'image', tint: '#31a8ff',
    find: () => [newest(path.join(ProgramFiles, 'Adobe'), 'Adobe Photoshop', 'Photoshop.exe')],
    keys: [
      ['Mover', 'crosshair', 'V'],
      ['Pincel', 'pencil', 'B'],
      ['Borrador', 'x', 'E'],
      ['Recortar', 'scissors', 'C'],
      ['Texto', 'type', 'T'],
      ['Transformar', 'refresh-cw', 'Ctrl + T'],
      ['Capa nueva', 'plus', 'Ctrl + Mayús + Alt + N'],
      ['Duplicar capa', 'copy', 'Ctrl + J'],
      ['Deseleccionar', 'ban', 'Ctrl + D'],
      ['Guardar', 'save', 'Ctrl + S'],
      ['Deshacer', 'undo-2', 'Ctrl + Z'],
      ['Rehacer', 'refresh-ccw', 'Ctrl + Mayús + Z'],
      ['Alejar', 'zoom-out', 'Ctrl + Num -'],
      ['Acercar', 'zoom-in', 'Ctrl + Num +'],
      ['Invertir', 'moon', 'Ctrl + I'],
    ],
  },
  premiere: {
    name: 'Premiere Pro', apps: ['adobe premiere pro.exe'], icon: 'video', tint: '#c39bff',
    find: () => [newest(path.join(ProgramFiles, 'Adobe'), 'Adobe Premiere Pro', 'Adobe Premiere Pro.exe')],
    keys: [
      ['Atrás', 'skip-back', 'J'],
      ['Play / pausa', 'play', 'Espacio'],
      ['Adelante', 'skip-forward', 'L'],
      ['Selección', 'mouse', 'V'],
      ['Cuchilla', 'scissors', 'C'],
      ['Entrada', 'chevron-right', 'I'],
      ['Salida', 'chevron-left', 'O'],
      ['Cortar aquí', 'scissors', 'Ctrl + K'],
      ['Borrar y cerrar', 'trash-2', 'Mayús + Supr'],
      ['Marcador', 'tag', 'M'],
      ['Deshacer', 'undo-2', 'Ctrl + Z'],
      ['Rehacer', 'refresh-ccw', 'Ctrl + Mayús + Z'],
      ['Guardar', 'save', 'Ctrl + S'],
      ['Exportar', 'upload', 'Ctrl + M'],
      ['Imán', 'link', 'S'],
    ],
  },
  resolve: {
    name: 'DaVinci Resolve', apps: ['resolve.exe'], icon: 'video', tint: '#ff7a6b',
    find: () => [path.join(ProgramFiles, 'Blackmagic Design/DaVinci Resolve/Resolve.exe')],
    keys: [
      ['Atrás', 'skip-back', 'J'],
      ['Play / pausa', 'play', 'Espacio'],
      ['Adelante', 'skip-forward', 'L'],
      ['Selección', 'mouse', 'A'],
      ['Cuchilla', 'scissors', 'B'],
      ['Entrada', 'chevron-right', 'I'],
      ['Salida', 'chevron-left', 'O'],
      ['Cortar aquí', 'scissors', 'Ctrl + B'],
      ['Borrar', 'x', 'Retroceso'],
      ['Borrar y cerrar', 'trash-2', 'Supr'],
      ['Deshacer', 'undo-2', 'Ctrl + Z'],
      ['Rehacer', 'refresh-ccw', 'Ctrl + Mayús + Z'],
      ['Marcador', 'tag', 'M'],
      ['Guardar', 'save', 'Ctrl + S'],
      ['Imán', 'link', 'N'],
    ],
  },
  blender: {
    name: 'Blender', apps: ['blender.exe'], icon: 'blocks', tint: '#ff9a3c',
    find: () => [newest(path.join(ProgramFiles, 'Blender Foundation'), 'Blender', 'blender.exe')],
    keys: [
      ['Mover', 'crosshair', 'G'],
      ['Rotar', 'refresh-cw', 'R'],
      ['Escalar', 'zoom-in', 'S'],
      ['Extruir', 'upload', 'E'],
      ['Duplicar', 'copy', 'Mayús + D'],
      ['Modo edición', 'pencil', 'Tab'],
      ['Cámara', 'camera', 'Num 0'],
      ['Frontal', 'monitor', 'Num 1'],
      ['Lateral', 'panel-left', 'Num 3'],
      ['Superior', 'arrow-down', 'Num 7'],
      ['Deshacer', 'undo-2', 'Ctrl + Z'],
      ['Rehacer', 'refresh-ccw', 'Ctrl + Mayús + Z'],
      ['Guardar', 'save', 'Ctrl + S'],
      ['Renderizar', 'image', 'F12'],
      ['Animación', 'play', 'Espacio'],
    ],
  },
  krita: {
    name: 'Krita', apps: ['krita.exe'], icon: 'palette', tint: '#ff8fd0',
    find: () => [path.join(ProgramFiles, 'Krita (x64)/bin/krita.exe')],
    keys: [
      ['Pincel', 'pencil', 'B'],
      ['Borrador', 'x', 'E'],
      ['Coger color', 'target', 'P'],
      ['Rellenar', 'palette', 'F'],
      ['Mover', 'crosshair', 'T'],
      ['Transformar', 'refresh-cw', 'Ctrl + T'],
      ['Capa nueva', 'plus', 'Insert'],
      ['Duplicar capa', 'copy', 'Ctrl + J'],
      ['Deseleccionar', 'ban', 'Ctrl + Mayús + A'],
      ['Guardar', 'save', 'Ctrl + S'],
      ['Deshacer', 'undo-2', 'Ctrl + Z'],
      ['Rehacer', 'refresh-ccw', 'Ctrl + Mayús + Z'],
      ['Alejar', 'zoom-out', 'Num -'],
      ['Acercar', 'zoom-in', 'Num +'],
      ['Espejo', 'arrow-left-right', 'M'],
    ],
  },
  audacity: {
    name: 'Audacity', apps: ['audacity.exe', 'audacity4.exe'], icon: 'activity', tint: '#ffb84d',
    find: () => [path.join(ProgramFiles, 'Audacity 4/bin/Audacity4.exe'), path.join(ProgramFiles, 'Audacity/Audacity.exe')],
    keys: [
      ['Grabar', 'circle-dot', 'R'],
      ['Play / parar', 'play', 'Espacio'],
      ['Pausar', 'pause', 'P'],
      ['Cortar', 'scissors', 'Ctrl + X'],
      ['Copiar', 'copy', 'Ctrl + C'],
      ['Pegar', 'clipboard', 'Ctrl + V'],
      ['Dividir', 'chevrons-down', 'Ctrl + I'],
      ['Borrar', 'trash-2', 'Supr'],
      ['Todo', 'layers', 'Ctrl + A'],
      ['Guardar', 'save', 'Ctrl + S'],
      ['Deshacer', 'undo-2', 'Ctrl + Z'],
      ['Rehacer', 'refresh-ccw', 'Ctrl + Mayús + Z'],
      ['Acercar', 'zoom-in', 'Ctrl + 1'],
      ['Exportar', 'upload', 'Ctrl + Mayús + E'],
      ['Ajustar vista', 'monitor', 'Ctrl + F'],
    ],
  },
  intellij: {
    name: 'IntelliJ IDEA', apps: ['idea64.exe'], icon: 'code', tint: '#ff6f91',
    find: () => [newest(path.join(ProgramFiles, 'JetBrains'), 'IntelliJ IDEA', 'bin/idea64.exe')],
    keys: [
      ['Ejecutar', 'play', 'Mayús + F10'],
      ['Depurar', 'bug', 'Mayús + F9'],
      ['Parar', 'square', 'Ctrl + F2'],
      ['Paso', 'step-forward', 'F8'],
      ['Punto de parada', 'circle-dot', 'Ctrl + F8'],
      ['Comandos', 'command', 'Ctrl + Mayús + A'],
      ['Ir a archivo', 'file-text', 'Ctrl + Mayús + N'],
      ['Buscar en todo', 'search', 'Ctrl + Mayús + F'],
      ['Ir a definición', 'crosshair', 'Ctrl + B'],
      ['Renombrar', 'pencil', 'Mayús + F6'],
      ['Formatear', 'wand-sparkles', 'Ctrl + Alt + L'],
      ['Terminal', 'terminal', 'Alt + F12'],
      ['Commit', 'git-branch', 'Ctrl + K'],
      ['Guardar', 'save', 'Ctrl + S'],
      ['Proyecto', 'panel-left', 'Alt + 1'],
    ],
  },
  vlc: {
    name: 'VLC', apps: ['vlc.exe'], icon: 'video', tint: '#ff8a1f',
    find: () => [path.join(ProgramFiles, 'VideoLAN/VLC/vlc.exe'), path.join(PF86, 'VideoLAN/VLC/vlc.exe')],
    keys: [
      ['Anterior', 'skip-back', 'P'],
      ['Play / pausa', 'play', 'Espacio'],
      ['Siguiente', 'skip-forward', 'N'],
      ['Parar', 'square', 'S'],
      ['Pantalla completa', 'tv', 'F'],
      ['−10 s', 'arrow-left', 'Alt + ←'],
      ['+10 s', 'arrow-right', 'Alt + →'],
      ['Volumen −', 'volume-1', 'Ctrl + ↓'],
      ['Silenciar', 'volume-x', 'M'],
      ['Volumen +', 'volume-2', 'Ctrl + ↑'],
      ['Subtítulos', 'message-circle', 'V'],
      ['Pista de audio', 'music', 'B'],
      ['Captura', 'camera', 'Mayús + S'],
      ['Lista', 'list-music', 'Ctrl + L'],
      ['Abrir', 'folder', 'Ctrl + O'],
    ],
  },
  word: {
    name: 'Word', apps: ['winword.exe'], icon: 'file-text', tint: '#5a9bff',
    find: () => [path.join(ProgramFiles, 'Microsoft Office/root/Office16/WINWORD.EXE')],
    keys: [
      ['Negrita', 'type', 'Ctrl + N'],
      ['Cursiva', 'type', 'Ctrl + K'],
      ['Subrayado', 'minus', 'Ctrl + S'],
      ['Centrar', 'sliders-horizontal', 'Ctrl + T'],
      ['Justificar', 'layers', 'Ctrl + J'],
      ['Copiar', 'copy', 'Ctrl + C'],
      ['Pegar', 'clipboard', 'Ctrl + V'],
      ['Buscar', 'search', 'Ctrl + B'],
      ['Reemplazar', 'arrow-left-right', 'Ctrl + L'],
      ['Ortografía', 'check', 'F7'],
      ['Deshacer', 'undo-2', 'Ctrl + Z'],
      ['Rehacer', 'refresh-ccw', 'Ctrl + Y'],
      ['Guardar', 'save', 'Ctrl + G'],
      ['Imprimir', 'file-text', 'Ctrl + P'],
      ['Todo', 'layers', 'Ctrl + E'],
    ],
  },
  excel: {
    name: 'Excel', apps: ['excel.exe'], icon: 'layout-grid', tint: '#3fc27f',
    find: () => [path.join(ProgramFiles, 'Microsoft Office/root/Office16/EXCEL.EXE')],
    keys: [
      ['Editar celda', 'pencil', 'F2'],
      ['Formato', 'settings', 'Ctrl + 1'],
      ['Negrita', 'type', 'Ctrl + N'],
      ['Filtro', 'sliders-horizontal', 'Ctrl + Mayús + L'],
      ['Guardar', 'save', 'Ctrl + G'],
      ['Copiar', 'copy', 'Ctrl + C'],
      ['Pegar', 'clipboard', 'Ctrl + V'],
      ['Buscar', 'search', 'Ctrl + B'],
      ['Reemplazar', 'arrow-left-right', 'Ctrl + L'],
      ['Hoja nueva', 'plus', 'Mayús + F11'],
      ['Deshacer', 'undo-2', 'Ctrl + Z'],
      ['Rehacer', 'refresh-ccw', 'Ctrl + Y'],
      ['Hoja ant.', 'chevron-left', 'Ctrl + Re Pág'],
      ['Hoja sig.', 'chevron-right', 'Ctrl + Av Pág'],
      ['Recalcular', 'calculator', 'F9'],
    ],
  },
  powerpoint: {
    name: 'PowerPoint', apps: ['powerpnt.exe'], icon: 'monitor', tint: '#ff8159',
    find: () => [path.join(ProgramFiles, 'Microsoft Office/root/Office16/POWERPNT.EXE')],
    keys: [
      ['Presentar', 'play', 'F5'],
      ['Desde aquí', 'step-forward', 'Mayús + F5'],
      ['Anterior', 'chevron-left', 'Re Pág'],
      ['Siguiente', 'chevron-right', 'Av Pág'],
      ['Terminar', 'square', 'Esc'],
      ['Diapositiva', 'plus', 'Ctrl + M'],
      ['Duplicar', 'copy', 'Ctrl + D'],
      ['Copiar', 'copy', 'Ctrl + C'],
      ['Pegar', 'clipboard', 'Ctrl + V'],
      ['Buscar', 'search', 'Ctrl + B'],
      ['Deshacer', 'undo-2', 'Ctrl + Z'],
      ['Rehacer', 'refresh-ccw', 'Ctrl + Y'],
      ['Negrita', 'type', 'Ctrl + N'],
      ['Guardar', 'save', 'Ctrl + G'],
      ['Imprimir', 'file-text', 'Ctrl + P'],
    ],
  },
  teams: {
    name: 'Teams', apps: ['ms-teams.exe', 'teams.exe'], icon: 'users', tint: '#8f94ff',
    find: () => [path.join(LOCALAPPDATA, 'Microsoft/WindowsApps/ms-teams.exe')],
    keys: [
      ['Micro', 'mic', 'Ctrl + Mayús + M'],
      ['Cámara', 'video', 'Ctrl + Mayús + O'],
      ['Levantar mano', 'arrow-up', 'Ctrl + Mayús + K'],
      ['Compartir', 'monitor', 'Ctrl + Mayús + E'],
      ['Colgar', 'phone', 'Ctrl + Mayús + H'],
      ['Responder', 'phone-call', 'Ctrl + Mayús + S'],
      ['Con vídeo', 'camera', 'Ctrl + Mayús + A'],
      ['Rechazar', 'ban', 'Ctrl + Mayús + D'],
      ['Buscar', 'search', 'Ctrl + E'],
      ['Chat nuevo', 'plus', 'Ctrl + N'],
      ['Actividad', 'bell', 'Ctrl + 1'],
      ['Chat', 'message-circle', 'Ctrl + 2'],
    ],
  },
  zoom: {
    name: 'Zoom', apps: ['zoom.exe'], icon: 'video', tint: '#5b9dff',
    find: () => [path.join(APPDATA, 'Zoom/bin/Zoom.exe'), path.join(ProgramFiles, 'Zoom/bin/Zoom.exe')],
    keys: [
      ['Micro', 'mic', 'Alt + A'],
      ['Cámara', 'video', 'Alt + V'],
      ['Compartir', 'monitor', 'Alt + S'],
      ['Levantar mano', 'arrow-up', 'Alt + Y'],
      ['Salir', 'log-out', 'Alt + Q'],
      ['Chat', 'message-circle', 'Alt + H'],
      ['Participantes', 'users', 'Alt + U'],
      ['Grabar', 'circle-dot', 'Alt + R'],
      ['Pausar grabación', 'pause', 'Alt + P'],
      ['Pantalla completa', 'tv', 'Alt + F'],
    ],
  },
  slack: {
    name: 'Slack', apps: ['slack.exe'], icon: 'message-circle', tint: '#e58ad8',
    find: () => [path.join(LOCALAPPDATA, 'slack/slack.exe')],
    keys: [
      ['Buscar chat', 'search', 'Ctrl + K'],
      ['Mensaje nuevo', 'pencil', 'Ctrl + N'],
      ['Sin leer', 'inbox', 'Ctrl + Mayús + A'],
      ['Hilos', 'message-circle', 'Ctrl + Mayús + T'],
      ['Llamada', 'headphones', 'Ctrl + Mayús + H'],
      ['Sin leer ↑', 'arrow-up', 'Alt + Mayús + ↑'],
      ['Sin leer ↓', 'arrow-down', 'Alt + Mayús + ↓'],
      ['Micro', 'mic', 'Ctrl + Mayús + Espacio'],
      ['Subir archivo', 'upload', 'Ctrl + U'],
      ['Marcar leído', 'check-check', 'Esc'],
    ],
  },
};

function keyFrom(entry, { focus, tint }) {
  if (!Array.isArray(entry)) return newKey(entry.action, { ...entry.settings });
  const [title, glyph, label] = entry;
  // «Num +» lleva el signo dentro: solo separa el + que tiene espacio delante y tecla detrás.
  const combo = label.split(/ \+ (?=.)/).map(code);
  // Las teclas multimedia llegan a Spotify esté donde esté; los demás atajos, solo si está delante.
  const app = focus && combo.length > 1 ? { app: focus } : {};
  return { ...newKey('hotkey', { keys: combo, label, ...app }), title, style: { glyph, tint } };
}

const found = new Map();
function exeOf(id) {
  if (!found.has(id)) found.set(id, TEMPLATES[id].find().find((file) => fs.existsSync(file)));
  return found.get(id);
}

// Las mismas teclas, sueltas, para la lista de acciones: [{ id, key }].
const presets = (id) => [...TEMPLATES[id].keys, ...(TEMPLATES[id].extra || [])]
  .filter((entry) => entry.action !== 'page') // «Volver» ya está en Deck
  .map((entry, i) => ({ id: `preset:${id}:${i}`, key: keyFrom(entry, TEMPLATES[id]) }));

// Tecla nueva a partir del id de arriba, o undefined si no es uno.
function presetKey(presetId) {
  const [kind, id] = String(presetId).split(':');
  return kind === 'preset' && Object.hasOwn(TEMPLATES, id) ? presets(id).find((preset) => preset.id === presetId)?.key : undefined;
}

// Reparte las teclas en páginas del tamaño del aparato. Con más de una, el último hueco lleva a la siguiente.
const DECK = { cols: 6, rows: 3, side: true };
function paginate(keys, { cols, rows, side }) {
  const wide = Math.min(5, side ? cols - 1 : cols);
  const room = wide * rows;
  const per = keys.length > room ? room - 1 : room;
  const pages = [];
  for (let start = 0; start < Math.max(1, keys.length); start += per) {
    const page = newPage(`Página ${pages.length + 1}`);
    const own = keys.slice(start, start + per);
    if (per < room) own[per] = newKey('page', { go: 'next' });
    own.forEach((key, i) => { page.keys[`${i % wide},${Math.floor(i / wide)}`] = key; });
    pages.push(page);
  }
  return pages;
}

const soundpadProfile = (sounds, layout = DECK) => {
  const keys = sounds.map(({ url, title }) => newKey('soundpad', { sound: { url, title } }));
  return { id: randomUUID(), name: 'Soundpad', app: 'soundpad.exe', pages: paginate([newKey('soundpadStop'), ...keys], layout) };
};

const obsProfile = ({ scenes, inputs }, layout = DECK) => {
  const keys = ['obsRecord', 'obsPause', 'obsReplay', 'obsCamera', 'obsStream'].map((action) => newKey(action));
  keys.push(...inputs.map(({ url, title }) => newKey('obsMute', { input: { url, title } })));
  keys.push(...scenes.map(({ url, title }) => newKey('obsScene', { scene: { url, title } })));
  return { id: randomUUID(), name: 'OBS', app: 'obs64.exe', pages: paginate(keys, layout) };
};

// `profiles`: los que ya hay. Si uno es el de Spotify, la última tecla lleva a él.
function fromTemplate(id, profiles = [], layout = DECK) {
  const { name, apps, icon, tint } = TEMPLATES[id];
  const keys = TEMPLATES[id].keys.map((entry) => keyFrom(entry, TEMPLATES[id]));
  const player = profiles.find((p) => p.app?.split(', ').includes('spotify.exe'));
  if (player && id !== 'spotify') keys[Math.min(keys.length, 14)] = newKey('page', { profile: player.id, page: player.pages[0].id });
  const pages = paginate(keys, layout);
  if (layout.side) {
    pages[0].keys['5,0'] = { ...newKey('label', { app: icon }), title: name, style: { tint } };
    pages[0].keys['5,1'] = newKey('clock');
    pages[0].keys['5,2'] = newKey('usage');
  }
  return { id: randomUUID(), name, app: apps.join(', '), exe: exeOf(id), pages };
}

module.exports = { TEMPLATES, exeOf, soundpadProfile, obsProfile, fromTemplate, presetKey, presets };
