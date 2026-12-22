// Acciones propias. Cada una: { group, name, tooltip?, fields?, title(settings, key), press?, release? }.
//   live: su título cambia solo y hay que redibujarlo.
//   step: false si no puede ir dentro de una multiacción.
//   icon: nombre en ui/icons.js, o función que lo elige según los ajustes. tint: color del icono, si cambia.
//   bare: la tecla se dibuja sin él.
//   dots: [modo actual, cuántos hay], para los circulitos de abajo; null si no se sabe o no tiene.
// `deck` son las funciones de la app que usan (ver main.js).
const os = require('node:os');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const keyboard = require('./keyboard');
const apps = require('./apps');
const { t, language } = require('./ui/i18n');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const system32 = (file) => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', file);
const launch = (file, ...args) => new Promise((resolve, reject) => {
  const child = spawn(file, args, { detached: true, stdio: 'ignore' });
  child.once('error', reject).once('spawn', () => { child.unref(); resolve(); });
});
const tap = async (keys) => {
  keyboard.press(keys);
  await sleep(40); // un toque más corto que un fotograma se lo pierden algunos juegos
  keyboard.release(keys);
};

const [CTRL, SHIFT, WIN] = [17, 16, 91];
const WINDOWS = {
  lock: ['Bloquear el PC', () => launch(system32('rundll32.exe'), 'user32.dll,LockWorkStation')],
  suspend: ['Suspender el PC', () => launch(system32('rundll32.exe'), 'powrprof.dll,SetSuspendState', '0,1,0')],
  desktop: ['Mostrar escritorio', () => tap([WIN, 68])],
  windows: ['Ver ventanas abiertas', () => tap([WIN, 9])],
  tasks: ['Administrador de tareas', () => tap([CTRL, SHIFT, 27])],
  explorer: ['Explorador de archivos', () => tap([WIN, 69])],
  settings: ['Configuración', () => tap([WIN, 73])],
  search: ['Buscar', () => tap([WIN, 83])],
  notifications: ['Notificaciones', () => tap([WIN, 78])],
  screenshot: ['Recortar pantalla', () => tap([WIN, SHIFT, 83])],
  emoji: ['Emojis', () => tap([WIN, 190])],
  dictation: ['Dictado por voz', () => tap([WIN, 72])],
  calculator: ['Calculadora', () => launch(system32('calc.exe'))],
  browserBack: ['Navegador: atrás', () => tap([166])],
  browserForward: ['Navegador: adelante', () => tap([167])],
  browserRefresh: ['Navegador: recargar', () => tap([168])],
  browserHome: ['Navegador: inicio', () => tap([172])],
};
const WINDOWS_ICONS = {
  lock: 'lock',
  suspend: 'moon',
  desktop: 'monitor',
  windows: 'app-window-mac',
  tasks: 'activity',
  explorer: 'folder',
  settings: 'settings',
  search: 'search',
  notifications: 'bell',
  screenshot: 'scissors',
  emoji: 'smile',
  dictation: 'mic',
  calculator: 'calculator',
  browserBack: 'arrow-left',
  browserForward: 'arrow-right',
  browserRefresh: 'refresh-cw',
  browserHome: 'house',
};
const MOUSE = {
  left: 'Clic izquierdo', double: 'Doble clic', right: 'Clic derecho', middle: 'Clic central',
  up: 'Rueda arriba', down: 'Rueda abajo',
};
const MULTI = { all: 'Todos los pasos seguidos', next: 'Un paso distinto en cada toque', random: 'Un paso al azar' };
const PAGES = { next: 'Siguiente', prev: 'Anterior', back: 'Volver', first: 'Inicio', home: 'Al perfil por defecto' };
const OFF = '#7f8592'; // icono de algo apagado o desconocido
// Cada opción: [nombre, icono, título, encendido, modo actual entre todos]. Menos el nombre, pueden depender del estado de la app.
const SPOTIFY = {
  play: ['Reproducir / pausa', (s) => (s.playing ? 'pause' : 'play'), (s) => (s.playing ? t('Pausar') : t('Reproducir')), (s) => s.open, (s) => [s.playing, [false, true]]],
  next: ['Siguiente', () => 'skip-forward', () => t('Siguiente'), (s) => s.open],
  prev: ['Anterior', () => 'skip-back', () => t('Anterior'), (s) => s.open],
  shuffle: ['Aleatorio', (s) => (s.shuffle === 'smart' ? 'sparkles' : 'shuffle'),
    (s) => ({ off: t('Aleatorio\nno'), on: t('Aleatorio\nsí'), smart: t('Aleatorio\ninteligente') }[s.shuffle] || t('Aleatorio')), (s) => ['on', 'smart'].includes(s.shuffle), (s) => [s.shuffle, ['off', 'on', 'smart']]],
  repeat: ['Repetir', (s) => (s.repeat === 'Track' ? 'repeat-1' : 'repeat'),
    (s) => ({ None: t('Repetir\nno'), List: t('Repetir\ntodo'), Track: t('Repetir\nuna') }[s.repeat] || t('Repetir')), (s) => ['List', 'Track'].includes(s.repeat), (s) => [s.repeat, ['None', 'List', 'Track']]],
  like: ['Me gusta', () => 'heart', (s) => (s.liked ? t('Te gusta') : t('Me gusta')), (s) => s.liked],
  down: ['Bajar volumen', () => 'volume-1', (s) => (s.volume == null ? t('Volumen −') : t('Volumen −\n{0} %', s.volume)), (s) => s.open],
  up: ['Subir volumen', () => 'volume-2', (s) => (s.volume == null ? t('Volumen +') : t('Volumen +\n{0} %', s.volume)), (s) => s.open],
  mute: ['Silenciar Spotify', (s) => (s.muted ? 'volume-x' : 'volume-2'), (s) => (s.muted ? t('Silenciado') : t('Con sonido')), (s) => s.open && !s.muted, (s) => [s.muted, [false, true]]],
};
const DISCORD = {
  mic: ['Micrófono', (s) => (s.open && !s.mic ? 'mic-off' : 'mic'), (s) => (!s.open ? t('Micro') : s.mic ? t('Micro\nabierto') : t('Micro\nsilenciado')), (s) => s.open, (s) => [s.mic, [true, false]]],
  deaf: ['Ensordecer', (s) => (s.deaf ? 'headphone-off' : 'headphones'), (s) => (!s.open ? 'Audio' : s.deaf ? t('Audio\nensordecido') : t('Audio\nabierto')), (s) => s.open, (s) => [s.deaf, [false, true]]],
};
const options = (map) => Object.entries(map).map(([value, name]) => [value, Array.isArray(name) ? name[0] : name]);

const clockText = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const two = (n) => String(n).padStart(2, '0');
  const minutes = Math.floor(s / 60);
  return minutes < 60 ? `${minutes}:${two(s % 60)}` : `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(s % 60)}`;
};

const cpu = { percent: 0, idle: 0, total: 0, at: 0 };
const cpuPercent = () => {
  if (Date.now() - cpu.at < 1900) return cpu.percent;
  const times = os.cpus().map((core) => core.times);
  const idle = times.reduce((sum, cpu) => sum + cpu.idle, 0);
  const total = times.reduce((sum, cpu) => sum + cpu.user + cpu.nice + cpu.sys + cpu.irq + cpu.idle, 0);
  if (total > cpu.total) cpu.percent = Math.round((1 - (idle - cpu.idle) / (total - cpu.total)) * 100);
  Object.assign(cpu, { idle, total, at: Date.now() });
  return cpu.percent;
};

module.exports = (deck) => {
  const timers = new Map(); // id de tecla -> { left, end, done, timeout }
  const running = new Set(); // multiacciones a medias
  const watches = new Map(); // id de tecla -> { start, stopped }
  const minutes = (settings) => (Number(settings.minutes) > 0 ? Number(settings.minutes) : 5) * 60000;

  const startTimer = (key, timer) => {
    timer.end = Date.now() + timer.left;
    timer.timeout = setTimeout(() => {
      timer.done = true;
      timer.end = null;
      if (deck.exists(key.id)) deck.sound({ alarm: true });
    }, timer.left);
  };

  // Tecla que muestra y cambia el estado de una app, aunque no esté delante.
  const appAction = (app, name, map, first, color) => {
    const pick = (s) => map[s.what] || map[first];
    const now = () => apps.state[app] || {};
    return {
      group: 'Apps', name, app, only: 'step', // en la lista salen sueltas, por app: ver presets en templates.js
      tooltip: 'Funciona aunque la app esté detrás de otras ventanas.',
      fields: [{ key: 'what', label: 'Función', type: 'select', options: options(map) }],
      icon: (s) => pick(s)[1](now()),
      title: (s) => pick(s)[2](now()),
      tint: (s) => (pick(s)[3](now()) ? color(s, now()) : OFF),
      dots: (s) => {
        const [mode, modes] = pick(s)[4]?.(now()) || [null, []];
        return modes.includes(mode) ? [modes.indexOf(mode), modes.length] : null;
      },
      press: (s) => deck.app(app, s.what || first),
    };
  };

  // Tecla de OBS. mode(ajustes, estado de OBS): true o false si está encendido, undefined si no se sabe.
  const obsAction = ({ fields = [], mode, icon, title, tint = '#ff5c5c', ...rest }) => ({
    group: 'OBS', app: 'obs',
    tooltip: 'Funciona aunque OBS esté detrás de otras ventanas.',
    fields: [...fields, { type: 'obs' }],
    icon: (s) => icon(mode(s, deck.obs.state), s),
    title: (s, key) => title(mode(s, deck.obs.state), s, key),
    tint: (s) => (mode(s, deck.obs.state) ? tint : OFF),
    dots: (s) => {
      const on = mode(s, deck.obs.state);
      return on == null ? null : [Number(on), 2];
    },
    ...rest,
  });
  // Doble toque para lo que no se puede deshacer. Dentro de una multiacción no se pide: allí ya es a propósito.
  const CONFIRM = 2000;
  const armed = new Map(); // id de tecla -> cuándo se tocó
  const waiting = (key) => Date.now() - armed.get(key?.id) < CONFIRM;
  const twice = (s, key, run) => {
    if (s.direct || !key?.id || waiting(key)) {
      armed.delete(key?.id);
      return run();
    }
    armed.set(key.id, Date.now());
  };
  const direct = { key: 'direct', label: 'Un solo toque, sin confirmar', type: 'check' };
  const elapsed = (time, frozen) => clockText(time + (frozen ? 0 : Date.now() - deck.obs.state.readAt));
  const inputOf = (s, now) => now.inputs.find((i) => i.url === s.input?.url);
  const need = (value, what) => {
    if (!value) throw new Error(t('Falta elegir {0}', what));
    return value.url;
  };

  const actions = {
    // ---------- Sistema ----------
    open: {
      group: 'Sistema', name: 'Abrir app, archivo o web', icon: (s) => (/^https?:/i.test(s.target) ? 'globe' : 'app-window'),
      fields: [{ key: 'target', label: 'Qué abrir', type: 'file', placeholder: 'https://… o C:\\…' }],
      title: (s) => path.basename(s.target || '', '.exe') || t('Abrir'),
      press: (s) => {
        if (!s.target) throw new Error(t('Falta elegir qué abrir'));
        return deck.open(s.target);
      },
    },
    close: {
      group: 'Sistema', name: 'Cerrar app', icon: 'square-x',
      fields: [
        { key: 'target', label: 'Programa', type: 'app', placeholder: 'discord.exe' },
        { key: 'force', label: 'Forzar el cierre (se pierde lo no guardado)', type: 'check' },
      ],
      title: (s) => `Cerrar ${(s.target || '').replace(/\.exe$/i, '')}`.trim(),
      press: (s) => new Promise((resolve, reject) => {
        const name = path.basename(s.target || '').trim();
        // Sin comodines: "*" cerraría todos los programas.
        if (!/^[^*?"<>|/]+$/.test(name)) return reject(new Error(t('Falta elegir qué programa cerrar')));
        const args = ['/IM', /\.exe$/i.test(name) ? name : `${name}.exe`, ...(s.force ? ['/F'] : [])];
        execFile(system32('taskkill.exe'), args, { windowsHide: true }, (error) => (
          error ? reject(new Error(t('No se pudo cerrar {0}', name))) : resolve()));
      }),
    },
    hotkey: {
      group: 'Sistema', name: 'Atajo de teclado o multimedia', icon: 'keyboard',
      fields: [{ label: 'Combinación', type: 'hotkey' }],
      title: (s) => s.label || t('Atajo'),
      // `app`: el atajo solo vale en ese programa, así que antes se trae al frente.
      press: async (s) => {
        if (!s.app) return keyboard.press(s.keys || []);
        await deck.focus(s.app);
        await tap(s.keys || []);
      },
      release: async (s) => {
        if (s.app) return;
        await sleep(40);
        keyboard.release(s.keys || []);
      },
    },
    hotkeySwitch: {
      group: 'Sistema', name: 'Alternar dos atajos', icon: 'arrow-left-right',
      tooltip: 'Un toque envía el primero y el siguiente, el segundo.',
      fields: [{ key: 'a', label: 'Primer atajo', type: 'hotkey' }, { key: 'b', label: 'Segundo atajo', type: 'hotkey' }],
      title: (s, key) => (key.state ? s.b : s.a)?.label || t('Alternar'),
      dots: (s, key) => [key.state ? 1 : 0, 2],
      press: async (s, key) => {
        const { keys = [] } = (key.state ? s.b : s.a) || {};
        key.state = key.state ? 0 : 1;
        await tap(keys);
      },
    },
    text: {
      group: 'Sistema', name: 'Escribir texto', icon: 'type',
      fields: [{ key: 'text', label: 'Texto', type: 'textarea', placeholder: 'Se escribe donde tengas el cursor' }],
      title: (s) => s.text || t('Texto'),
      press: (s) => keyboard.type(s.text || ''),
    },
    mouse: {
      group: 'Sistema', name: 'Ratón', icon: 'mouse',
      fields: [{ key: 'what', label: 'Acción', type: 'select', options: options(MOUSE) }],
      title: (s) => t(MOUSE[s.what || 'left']),
      press: (s) => keyboard.mouse(s.what || 'left'),
    },
    windows: {
      group: 'Sistema', name: 'Función de Windows', icon: (s) => (s.what ? WINDOWS_ICONS[s.what] : 'layout-grid'),
      fields: [{ key: 'what', label: 'Función', type: 'select', options: options(WINDOWS) }],
      title: (s) => t((WINDOWS[s.what] || WINDOWS.lock)[0]),
      press: (s) => (WINDOWS[s.what] || WINDOWS.lock)[1](),
    },

    // ---------- Deck ----------
    page: {
      group: 'Deck', name: 'Ir a página', icon: (s) => ({ next: 'arrow-right', prev: 'arrow-left', back: 'undo-2', home: 'undo-2', first: 'house' }[s.go] || 'files'),
      fields: [{ label: 'Destino', type: 'page', options: options(PAGES) }],
      title: (s) => (s.go === 'home' && t('Volver')) || (PAGES[s.go] && t(PAGES[s.go])) || deck.pageName(s) || t('Página'),
      press: (s) => deck.goTo(s),
    },
    indicator: {
      group: 'Deck', name: 'Indicador de página', icon: 'list-ordered', bare: true, step: false,
      title: () => deck.pageIndicator(),
      dots: () => deck.pageDots(),
    },
    brightness: {
      group: 'Deck', name: 'Brillo de la pantalla', icon: (s) => ({ off: 'monitor-off', down: 'sun-dim' }[s.what] || 'sun'),
      fields: [{
        key: 'what', label: 'Al tocar', type: 'select',
        options: [['up', 'Subir 10 %'], ['down', 'Bajar 10 %'], ['25', 'Poner al 25 %'], ['50', 'Poner al 50 %'],
          ['75', 'Poner al 75 %'], ['100', 'Poner al 100 %'], ['off', 'Apagar la pantalla']],
      }],
      title: (s) => ({ up: t('Brillo +'), down: t('Brillo −'), off: t('Apagar pantalla') }[s.what || 'up'] || t('Brillo {0} %', s.what)),
      press: (s) => deck.brightness(s.what || 'up'),
    },
    label: {
      group: 'Deck', name: 'Etiqueta', icon: 'tag', bare: true, step: false,
      tooltip: 'Solo muestra un texto o una imagen.',
      title: () => t('Etiqueta'),
    },

    // ---------- Apps ----------
    spotify: appAction('spotify', 'Spotify', SPOTIFY, 'play', () => '#1ed760'),
    discord: appAction('discord', 'Discord', DISCORD, 'mic', (s, now) => ((s.what === 'deaf' ? now.deaf : !now.mic) ? '#ff5c5c' : '#949cff')),

    // ---------- Multiacción ----------
    multi: {
      group: 'Multiacción', name: 'Multiacción', icon: 'layers', step: false,
      tooltip: 'Varios pasos en una sola tecla.',
      fields: [
        { key: 'mode', label: 'Cada toque hace', type: 'select', options: options(MULTI) },
        { key: 'steps', label: 'Pasos', type: 'steps' },
      ],
      title: () => t('Multiacción'),
      dots: (s, key) => (s.mode === 'next' && s.steps?.length > 1 ? [key.state % s.steps.length, s.steps.length] : null),
      press: async (s, key) => {
        const steps = s.steps || [];
        if (!steps.length || running.has(key.id)) return;
        running.add(key.id);
        try {
          if (s.mode === 'random') await actions.runStep(steps[Math.floor(Math.random() * steps.length)]);
          else if (s.mode === 'next') {
            const i = key.state % steps.length;
            key.state = (i + 1) % steps.length;
            await actions.runStep(steps[i]);
          } else for (const step of steps) await actions.runStep(step);
        } finally {
          running.delete(key.id);
        }
      },
    },
    delay: {
      group: 'Multiacción', name: 'Esperar', icon: 'hourglass', only: 'step',
      fields: [{ key: 'ms', label: 'Milisegundos', type: 'number', placeholder: '500' }],
      title: () => t('Esperar'),
      press: (s) => sleep(Math.min(Number(s.ms) || 500, 600000)),
    },

    // ---------- Sonido ----------
    play: {
      group: 'Sonido', name: 'Reproducir audio', icon: 'volume-2',
      fields: [
        { key: 'file', label: 'Archivo de audio', type: 'file', placeholder: 'C:\\…\\sonido.mp3' },
        { key: 'volume', label: 'Volumen (0-100)', type: 'number', placeholder: '100' },
      ],
      title: (s) => path.parse(s.file || '').name || 'Audio',
      press: (s) => {
        if (!s.file) throw new Error(t('Falta elegir el audio'));
        const volume = s.volume === '' || s.volume == null ? 100 : Number(s.volume);
        deck.sound({ file: s.file, volume: Math.min(100, Math.max(0, volume)) / 100 });
      },
    },
    stopAudio: {
      group: 'Sonido', name: 'Parar audio', icon: 'volume-x',
      title: () => t('Parar audio'),
      press: () => deck.sound({ stop: true }),
    },

    // ---------- Soundpad ----------
    soundpad: {
      group: 'Soundpad', name: 'Lanzar un sonido', icon: 'music',
      tooltip: 'Suena por Soundpad, sin asignarle ninguna tecla. Si está cerrado, lo abre.',
      fields: [{ key: 'sound', label: 'Sonido', type: 'pick', from: 'sounds' }],
      title: (s) => s.sound?.title || t('Sonido'),
      press: (s) => {
        if (!s.sound) throw new Error(t('Falta elegir el sonido'));
        return deck.soundpad.play(s.sound.url);
      },
    },
    soundpadRandom: {
      group: 'Soundpad', name: 'Sonido al azar', icon: 'shuffle', title: () => t('Al azar'), press: () => deck.soundpad.random(),
    },
    soundpadPause: {
      group: 'Soundpad', name: 'Pausar o seguir', icon: 'pause', title: () => t('Pausa'), press: () => deck.soundpad.pause(),
    },
    soundpadStop: {
      group: 'Soundpad', name: 'Parar el sonido', icon: 'square', title: () => t('Parar'), press: () => deck.soundpad.stop(),
    },

    // ---------- OBS ----------
    obsRecord: obsAction({
      name: 'Grabar', mode: (s, now) => now.record, icon: () => 'circle-dot', live: true, fields: [direct],
      tooltip: 'Para detener la grabación, toca dos veces.',
      title: (on, s, key) => (waiting(key) ? t('Toca\notra vez') : on ? `${t('Grabando')}\n${elapsed(deck.obs.state.recordTime, deck.obs.state.paused)}` : t('Grabar')),
      press: (s, key) => (deck.obs.state.record ? twice(s, key, deck.obs.record) : deck.obs.record()),
    }),
    obsPause: obsAction({
      name: 'Pausar la grabación', mode: (s, now) => (now.record ? now.paused : undefined), tint: '#ffb454',
      icon: (on) => (on ? 'play' : 'pause'), title: (on) => (on ? t('Grabación\nen pausa') : t('Pausar\ngrabación')), press: () => deck.obs.pause(),
    }),
    obsStream: obsAction({
      name: 'Emitir en directo', mode: (s, now) => now.stream, icon: () => 'radio', live: true, fields: [direct],
      tooltip: 'Para empezar o cortar el directo, toca dos veces.',
      title: (on, s, key) => (waiting(key) ? t('Toca\notra vez') : on ? `${t('En directo')}\n${elapsed(deck.obs.state.streamTime)}` : t('Emitir')),
      press: (s, key) => twice(s, key, deck.obs.stream),
    }),
    obsReplay: obsAction({
      name: 'Guardar la repetición', mode: (s, now) => now.replay, tint: '#5ccfe6', icon: (on) => (on ? 'save' : 'timer-reset'),
      fields: [{ key: 'what', label: 'Cada toque hace', type: 'select', options: [['save', 'Activar la primera vez y luego guardar'], ['toggle', 'Activar o apagar']] }],
      title: (on, s) => (!on ? t('Activar\nrepetición') : s.what === 'toggle' ? t('Repetición\nactiva') : t('Guardar\nrepetición')),
      press: (s) => deck.obs.replay(s.what === 'toggle'),
    }),
    obsCamera: obsAction({
      name: 'Cámara virtual', mode: (s, now) => now.camera, tint: '#5fd6a5', icon: () => 'camera',
      title: () => t('Cámara\nvirtual'), press: () => deck.obs.camera(),
    }),
    obsScene: obsAction({
      name: 'Cambiar de escena', tint: '#7ab0ff', icon: () => 'layers',
      fields: [{ key: 'scene', label: 'Escena', type: 'pick', from: 'scenes' }, { key: 'preview', label: 'En modo estudio, prepararla sin emitirla', type: 'check' }],
      mode: (s, now) => (s.scene && now.scene ? now.scene === s.scene.url : undefined),
      title: (on, s) => s.scene?.title || t('Escena'), press: (s) => deck.obs.scene(need(s.scene, t('la escena')), s.preview),
    }),
    obsMute: obsAction({
      name: 'Silenciar una fuente', icon: (muted) => (muted ? 'mic-off' : 'mic'),
      fields: [{ key: 'input', label: 'Fuente de sonido', type: 'pick', from: 'inputs' }],
      mode: (s, now) => inputOf(s, now)?.muted,
      title: (muted, s) => s.input?.title || t('Silenciar'), press: (s) => deck.obs.mute(need(s.input, t('la fuente'))),
    }),
    obsVolume: obsAction({
      name: 'Volumen de una fuente', tint: '#7ab0ff', dots: () => null, icon: (on, s) => (s.what === 'down' ? 'volume-1' : 'volume-2'),
      fields: [{ key: 'input', label: 'Fuente de sonido', type: 'pick', from: 'inputs' }, { key: 'what', label: 'Al tocar', type: 'select', options: [['up', 'Subir volumen'], ['down', 'Bajar volumen']] }],
      mode: (s, now) => !!inputOf(s, now),
      title: (on, s) => {
        const db = inputOf(s, deck.obs.state)?.db;
        return s.input ? `${s.input.title} ${s.what === 'down' ? '−' : '+'}${db == null ? '' : `\n${db < -60 ? '−∞' : Math.round(db)} dB`}` : t('Volumen');
      },
      press: (s) => deck.obs.volume(need(s.input, t('la fuente')), s.what !== 'down'),
    }),
    obsItem: obsAction({
      name: 'Mostrar u ocultar una fuente', tint: '#5fd6a5', icon: () => 'eye', fields: [{ key: 'item', label: 'Fuente en la escena', type: 'pick', from: 'obsItems' }],
      mode: (s, now) => now.items?.[s.item?.url],
      title: (on, s) => s.item?.title || t('Fuente'), press: (s) => deck.obs.item(need(s.item, t('la fuente'))),
    }),
    obsFilter: obsAction({
      name: 'Activar o quitar un filtro', tint: '#c99bff', icon: () => 'wand-sparkles', fields: [{ key: 'filter', label: 'Filtro', type: 'pick', from: 'obsFilters' }],
      mode: (s, now) => now.filters?.[s.filter?.url],
      title: (on, s) => s.filter?.title || t('Filtro'), press: (s) => deck.obs.filter(need(s.filter, t('el filtro'))),
    }),
    obsStudio: obsAction({
      name: 'Modo estudio', tint: '#ffb454', icon: () => 'tv', mode: (s, now) => now.studio,
      title: () => t('Modo\nestudio'), press: () => deck.obs.studio(),
    }),
    obsTransition: obsAction({
      name: 'Pasar a emisión', tint: '#ffb454', icon: () => 'arrow-left-right', dots: () => null, mode: (s, now) => now.studio,
      tooltip: 'En modo estudio, emite la escena que tienes preparada.',
      title: () => t('Pasar a\nemisión'), press: () => deck.obs.transition(),
    }),
    obsScreenshot: obsAction({
      name: 'Capturar la imagen', tint: '#5ccfe6', icon: () => 'image', dots: () => null, mode: (s, now) => now.status === 'connected',
      tooltip: 'Guarda una imagen en la carpeta de grabaciones de OBS. Sin elegir fuente, captura la escena en emisión.',
      fields: [{ key: 'source', label: 'Fuente', type: 'pick', from: 'obsSources' }],
      title: () => t('Capturar'), press: (s) => deck.obs.screenshot(s.source?.url),
    }),
    obsChapter: obsAction({
      name: 'Marcar un capítulo', tint: '#ffb454', icon: () => 'tag', dots: () => null, mode: (s, now) => now.record,
      tooltip: 'Pone una marca en la grabación. Necesita OBS 30.2 o posterior y grabar en MP4 híbrido.',
      title: () => t('Capítulo'), press: () => deck.obs.chapter(),
    }),
    obsProfile: obsAction({
      name: 'Cambiar el perfil de OBS', tint: '#7ab0ff', icon: () => 'user', fields: [{ key: 'profile', label: 'Perfil', type: 'pick', from: 'obsProfiles' }],
      mode: (s, now) => (s.profile && now.profile ? now.profile === s.profile.url : undefined),
      title: (on, s) => s.profile?.title || t('Perfil'), press: (s) => deck.obs.profile(need(s.profile, t('el perfil'))),
    }),
    obsCollection: obsAction({
      name: 'Cambiar la colección de escenas', tint: '#7ab0ff', icon: () => 'library', fields: [{ key: 'collection', label: 'Colección', type: 'pick', from: 'obsCollections' }],
      mode: (s, now) => (s.collection && now.collection ? now.collection === s.collection.url : undefined),
      title: (on, s) => s.collection?.title || t('Colección'), press: (s) => deck.obs.collection(need(s.collection, t('la colección'))),
    }),
    obsStats: obsAction({
      name: 'Rendimiento de OBS', icon: () => 'activity', bare: true, live: true, step: false, size: 26, dots: () => null, mode: () => true, press: () => {},
      tooltip: 'Fotogramas por segundo, uso de CPU de OBS y fotogramas perdidos del directo.',
      title: () => {
        const { stats } = deck.obs.state;
        return stats ? `${Math.round(stats.fps)} FPS\nCPU ${Math.round(stats.cpu)}%\n${t('{0} perd.', stats.lost)}` : 'OBS';
      },
    }),

    // ---------- Información ----------
    clock: {
      group: 'Información', name: 'Reloj', icon: 'clock', bare: true, live: true, step: false, size: 38,
      fields: [{ key: 'zone', label: 'Zona horaria', type: 'zone' }],
      title: (s) => {
        const now = new Date();
        const locale = language() === 'en' ? 'en-GB' : 'es'; // 24 horas: «PM» no cabe en la tecla
        const zone = s.zone ? { timeZone: s.zone } : {};
        const time = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', ...zone });
        return `${time}\n${now.toLocaleDateString(locale, { day: 'numeric', month: 'short', ...zone })}`;
      },
    },
    timer: {
      group: 'Información', name: 'Cuenta atrás', icon: 'timer', bare: true, live: true, step: false, size: 38,
      tooltip: 'Un toque la inicia, la pausa o la sigue. Al acabar suena; otro toque la reinicia.',
      fields: [{ key: 'minutes', label: 'Minutos', type: 'number', placeholder: '5' }],
      title: (s, key) => {
        const timer = timers.get(key.id);
        if (!timer) return clockText(minutes(s));
        return timer.done ? t('¡Fin!') : clockText(timer.end ? timer.end - Date.now() : timer.left);
      },
      press: (s, key) => {
        const timer = timers.get(key.id);
        if (!timer) {
          const added = { left: minutes(s) };
          timers.set(key.id, added);
          startTimer(key, added);
        } else if (timer.done) {
          timers.delete(key.id);
        } else if (timer.end) {
          clearTimeout(timer.timeout);
          timer.left = timer.end - Date.now();
          timer.end = null;
        } else {
          startTimer(key, timer);
        }
      },
    },
    stopwatch: {
      group: 'Información', name: 'Cronómetro', icon: 'timer-reset', bare: true, live: true, step: false, size: 38,
      tooltip: 'Un toque lo inicia, otro lo para y otro lo pone a cero.',
      title: (s, key) => {
        const watch = watches.get(key.id);
        return clockText(watch ? (watch.stopped ?? Date.now()) - watch.start : 0);
      },
      press: (s, key) => {
        const watch = watches.get(key.id);
        if (!watch) watches.set(key.id, { start: Date.now() });
        else if (watch.stopped == null) watch.stopped = Date.now();
        else watches.delete(key.id);
      },
    },
    usage: {
      group: 'Información', name: 'CPU y RAM', icon: 'cpu', bare: true, live: true, step: false, size: 26,
      title: () => `CPU ${cpuPercent()}%\nRAM ${Math.round((1 - os.freemem() / os.totalmem()) * 100)}%`,
    },
  };

  // Fuera de la lista de acciones, para que nadie pueda asignarla a una tecla.
  Object.defineProperty(actions, 'runStep', {
    value: async (step) => {
      const action = Object.hasOwn(actions, step.action) && actions[step.action];
      if (!action || action.step === false) return;
      await action.press(step.settings, step);
      await action.release?.(step.settings, step);
    },
  });
  return actions;
};
