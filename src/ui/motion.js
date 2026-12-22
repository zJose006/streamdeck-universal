// Gestos de los iconos al pulsar su tecla: cada uno representa lo que hace (la tijera corta, el lápiz escribe...).
//
// Un gesto recibe t (0-1) y devuelve cómo está cada pieza del icono, numeradas en el orden de icons.js:
//   { 0: pieza, 1: pieza, all: pieza, extra: [pieza con su `d`], clip: true }
// Pieza: x, y (desplazamiento en la cuadrícula de 24), turn (radianes) y sx, sy (escala) alrededor de `at`,
// alpha, draw (parte ya trazada, 0-1; con `back` empieza por el final) y fill (opacidad del relleno).
// `extra` son trazos que solo existen durante el gesto. `clip` recorta al recuadro, para salir por un lado y volver por el otro.

const PI = Math.PI;
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
const phase = (t, from, to) => smooth(clamp((t - from) / (to - from))); // avance de 0 a 1 dentro de un tramo
const hump = (t) => Math.sin(clamp(t) * PI) ** 2; // 0 -> 1 -> 0
const hold = (t, rise = 0.15, fall = 0.8) => phase(t, 0, rise) * (1 - phase(t, fall, 1)); // sube, se mantiene y baja
const sway = (t, times) => Math.sin(t * PI * 2 * times) * (1 - t); // vaivén que se apaga
const both = (s) => ({ sx: s, sy: s });
const same = (pieces, value) => Object.fromEntries(pieces.map((i) => [i, value]));
// Una pieza detrás de otra: `make` recibe el avance de cada una.
const inTurn = (t, pieces, make, overlap = 0.5) => {
  const span = 1 / (1 + (pieces.length - 1) * overlap);
  return Object.fromEntries(pieces.map((piece, i) => [piece, make(clamp((t - i * span * overlap) / span), i)]));
};
const trace = (t, pieces, back) => inTurn(t, pieces, (p) => ({ draw: smooth(p), back }), 0.7);
const tapKeys = (t, pieces) => inTurn(t, pieces, (p) => ({ y: hump(p) * 1.2, alpha: 1 - hump(p) * 0.8 }), 0.45);
const pulse = (t, at, size = 0.25) => ({ ...both(1 + hump(t) * size), at });
// Sale por un lado y entra por el contrario.
const through = (dx, dy = 0) => (t) => {
  const p = smooth(t);
  const step = p < 0.5 ? p * 2 : p * 2 - 2;
  return { all: { x: dx * 26 * step, y: dy * 26 * step }, clip: true };
};
const spin = (turns, at) => (t) => ({ all: { turn: smooth(t) * PI * 2 * turns, at } });
const crossedOut = (line, others) => (t) => ({ ...same(others, { x: sway(t, 3) * 1.2 }), [line]: { draw: phase(t, 0.1, 0.7) } });
const waves = (t, pieces, at) => inTurn((t * 2) % 1 || t, pieces, (p) => ({ alpha: 0.15 + 0.85 * smooth(p), ...both(0.75 + 0.25 * smooth(p)), at }));
const CHECK = 'm8.5 12.5 2.5 2.5 5-5.5';

const GESTURES = {
  // Escribir, cortar, guardar
  pencil: (t) => {
    const written = phase(t, 0.12, 0.72);
    const along = 14 * written * (1 - phase(t, 0.8, 1));
    const small = 1 - hold(t, 0.12, 0.8) * 0.3;
    return {
      all: { x: along, y: -Math.abs(Math.sin(written * PI * 5)) * 1.8 * hold(t), ...both(small), at: [2, 22] },
      extra: [{ d: 'M2 22c1-2.6 2.2-2.6 2.8-1s1.8 1.6 2.8 0 2.2-1.6 2.8 0 1.8 1.6 2.8 0 2.2-1.6 2.8 0', draw: written, alpha: 1 - phase(t, 0.82, 1) }],
    };
  },
  scissors: (t) => {
    const close = hump((t * 3) % 1) * 0.62; // tres cortes, avanzando
    const blade = (turn) => ({ turn, at: [12, 12] });
    return {
      ...same([2, 3], blade(close)), ...same([0, 1, 4], blade(-close)),
      all: { x: hold(t, 0.7, 0.75) * 3 },
      extra: [{ d: 'M23 12H1', back: true, draw: phase(t, 0, 0.7), alpha: 0.45 * (1 - phase(t, 0.75, 1)), dash: [1.5, 2.5] }],
    };
  },
  type: (t) => ({ ...trace(t, [1, 0, 2]) }),
  keyboard: (t) => tapKeys(t, [5, 0, 2, 4, 7, 1, 3, 6]),
  mouse: (t) => ({
    1: { y: hump((t * 2) % 1) * 2 },
    all: { sy: 1 - hump((t * 2) % 1) * 0.07, at: [12, 22] },
    extra: [{ d: 'M3.5 4.5 2 3M20.5 4.5 22 3M12-.2v-1.6', alpha: hump((t * 2) % 1) }],
  }),
  save: (t) => ({ all: { y: hump(t) * 1.5 }, 2: { x: hump(clamp(t * 1.6)) * 3 }, 1: { draw: phase(t, 0.3, 0.9) } }),
  calculator: (t) => ({ ...tapKeys(t, [5, 4, 3, 7, 6, 9, 8]), 1: { draw: phase(t, 0.2, 0.9), back: true } }),
  'file-text': (t) => trace(t, [2, 3, 4], true),
  terminal: (t) => ({ 1: { x: hump(clamp(t * 2)) * 2 }, 0: { draw: phase(t, 0.25, 0.8) } }),
  code: (t) => ({ 0: { x: hump(t) * 1.5 }, 1: { x: hump(t) * -1.5 }, extra: [{ d: 'm14 5-4 14', draw: phase(t, 0.1, 0.5), alpha: 1 - phase(t, 0.7, 1) }] }),
  copy: (t) => ({ 0: { x: hump(t) * -6, y: hump(t) * -6 } }),
  files: (t) => ({ 2: { x: hump(t) * 5, y: hump(t) * -4 } }),
  clipboard: (t) => ({ 0: { y: hump(t) * -1.2 }, extra: ['M8 11h8', 'M8 15h5'].map((d, i) => ({ d, draw: phase(t, 0.1 + i * 0.25, 0.4 + i * 0.25), alpha: 1 - phase(t, 0.8, 1) })) }),
  'wand-sparkles': (t) => {
    const twinkle = (at, from) => ({ ...both(1 - hump(clamp((t - from) * 2)) * 0.9), at });
    return {
      ...same([0, 1], { turn: sway(t, 2) * 0.35, at: [3, 21] }),
      ...same([2, 5], twinkle([5, 8], 0)), ...same([4, 7], twinkle([10, 3], 0.2)), ...same([3, 6], twinkle([19, 16], 0.4)),
    };
  },
  palette: (t) => ({ ...inTurn(t, [3, 4, 1, 2], (p, i) => ({ ...both(1 + hump(p) * 2.2), at: [[6.5, 12.5], [8.5, 7.5], [13.5, 6.5], [17.5, 10.5]][i] })), all: { turn: sway(t, 1) * 0.15 } }),

  // Reproducción
  play: (t) => ({ all: { x: hump(t) * 2.5, ...both(1 - hump(clamp(t * 2)) * 0.12) }, 0: { fill: hump(t) } }),
  pause: (t) => ({ 1: { sy: 1 - hump(clamp(t * 1.5)) * 0.45, fill: hump(t) }, 0: { sy: 1 - hump(clamp(t * 1.5 - 0.5)) * 0.45, fill: hump(t) } }),
  square: (t) => ({ 0: { ...both(1 - hump(t) * 0.3), fill: hump(t) } }),
  'skip-forward': (t) => ({ 1: { x: hump(t) * 3, fill: hump(t) }, 0: { x: hump(clamp(t * 1.6 - 0.4)) * 1.8 } }),
  'skip-back': (t) => ({ 0: { x: hump(t) * -3, fill: hump(t) }, 1: { x: hump(clamp(t * 1.6 - 0.4)) * -1.8 } }),
  'step-forward': (t) => ({ 0: { x: hump(t) * 3.5, fill: hump(t) }, 1: { x: hump(clamp(t * 2)) * -1 } }),
  shuffle: (t) => ({ ...trace(t, [3, 2, 4]), ...same([0, 1], { x: hump(clamp(t * 2 - 1)) * 2 }) }),
  repeat: (t) => ({ all: { turn: smooth(t) * PI } }),
  'repeat-1': (t) => ({ ...same([0, 1, 2, 3], { turn: smooth(t) * PI }), 4: pulse(t, [11.7, 12], 0.4) }),
  'volume-2': (t) => waves(t, [1, 2], [8, 12]),
  'volume-1': (t) => ({ 1: { ...both(1 - hump(t) * 0.45), alpha: 1 - hump(t) * 0.6, at: [8, 12] } }),
  'volume-x': (t) => ({ 0: { x: sway(t, 3) }, ...trace(t, [1, 2]) }),
  heart: (t) => ({ all: both(1 + hump((t * 2) % 1) * 0.18), 0: { fill: hold(t) } }),
  star: (t) => ({ all: { turn: smooth(t) * PI * 0.4, ...both(1 + hump(t) * 0.12), at: [12, 12.6] }, 0: { fill: hold(t) } }),
  'list-music': (t) => ({ ...trace(clamp(t * 1.4), [0, 1, 2], true), ...same([3, 4], { y: -Math.abs(sway(t, 1.5)) * 3 }) }),
  library: (t) => ({ ...inTurn(t, [3, 2, 1], (p) => ({ y: hump(p) * -3 })), 0: { turn: hump(clamp(t * 1.5 - 0.5)) * -0.24, at: [20, 20] } }),
  'disc-3': spin(1),
  music: (t) => ({ all: { turn: sway(t, 2) * 0.2 }, 1: { y: hump((t * 2) % 1) * -1 }, 2: { y: hump((t * 2 + 0.5) % 1) * -1 * hold(t) } }),
  headphones: (t) => ({ all: { y: hump((t * 3) % 1) * 1.8, turn: sway(t, 1.5) * 0.12 } }),
  radio: (t) => ({ ...waves(t, [0, 1], [12, 12]), ...waves(t, [3, 2], [12, 12]) }),
  tv: (t) => ({ 0: { turn: sway(t, 3) * 0.2, at: [12, 7] }, extra: [{ d: 'M6 12h12M6 17h12', alpha: hold(t) * (0.4 + 0.6 * hump((t * 4) % 1)) }] }),

  // Hablar
  mic: (t) => ({ 2: pulse((t * 2) % 1, [12, 8.5], 0.14), extra: [{ d: 'M2.5 7v5M21.5 7v5', alpha: hump((t * 2) % 1) }] }),
  'mic-off': crossedOut(4, [0, 1, 2, 3, 5]),
  'headphone-off': crossedOut(2, [0, 1, 3, 4]),
  smartphone: (t) => ({ all: { turn: sway(t, 4) * 0.25 } }),
  phone: (t) => ({ all: { turn: sway(t, 4) * 0.35 } }),
  'phone-call': (t) => ({ 2: { turn: sway(t, 4) * 0.25, at: [9, 15] }, ...waves(t, [1, 0], [13, 11]) }),
  'message-circle': (t) => ({ extra: [8, 12, 16].map((x, i) => ({ d: `M${x} 12h.01`, alpha: hold(t), y: hump(clamp(t * 2 - i * 0.3)) * -2.5 })) }),
  mail: (t) => ({ 0: { sy: 1 - hump(t) * 1.9, at: [12, 7] } }),
  send: through(1, -1),
  bell: (t) => ({ 1: { turn: sway(t, 3) * 0.38, at: [12, 2] }, 0: { x: sway(t, 3) * -3 } }),
  smile: (t) => ({ 2: { sy: 1 - hold(t, 0.2, 0.7) * 0.9, at: [9, 9.5] }, 1: { sy: 1 + hump(t) * 0.5, at: [12, 15] }, all: { turn: hump(t) * 0.18 } }),
  users: (t) => ({ ...same([0, 3], { y: hump(clamp(t * 1.6)) * -2 }), ...same([1, 2], { y: hump(clamp(t * 1.6 - 0.6)) * -2 }) }),
  user: (t) => ({ 1: { y: hump(t) * -2 }, 0: { y: hump(clamp(t * 1.4 - 0.2)) * -1 } }),
  bot: (t) => ({ ...same([4, 5], { sy: 1 - hump((t * 2) % 1) * 0.95, at: [12, 14] }), 0: { turn: sway(t, 3) * 0.3, at: [12, 8] } }),

  // Moverse
  'arrow-left': through(-1), 'arrow-right': through(1), 'arrow-up': through(0, -1), 'arrow-down': through(0, 1),
  'chevron-left': through(-1), 'chevron-right': through(1), 'chevrons-up': through(0, -1), 'chevrons-down': through(0, 1),
  'undo-2': (t) => ({ 1: { draw: phase(t, 0, 0.7), back: true }, 0: { x: hump(clamp(t * 1.6 - 0.6)) * -2.5 } }),
  'arrow-left-right': (t) => ({ ...same([0, 1], { x: sway(t, 1) * -4 }), ...same([2, 3], { x: sway(t, 1) * 4 }) }),
  'refresh-cw': spin(1), 'refresh-ccw': spin(-1),
  'log-out': (t) => ({ ...same([0, 1], { x: hump(t) * 5 }) }),
  upload: (t) => ({ ...same([0, 1], { y: hump(t) * -4 }) }),
  download: (t) => ({ ...same([0, 2], { y: sway(t, 1) * -4 }), 1: { y: hump(clamp(t * 2 - 1)) * 1.2 } }),
  house: (t) => ({ 0: { sx: 1 - hold(t, 0.35, 0.65) * 0.75, at: [9, 16] } }),
  car: through(1), plane: through(1, -1), 'shopping-cart': through(1),
  rocket: (t) => ({ ...through(1, -1)(t), 1: { ...both(1 + hump((t * 5) % 1) * 0.35), at: [7, 17] } }),
  fuel: (t) => ({ extra: [{ d: 'M5.5 18.5h6', y: hold(t, 0.6, 0.8) * -7, alpha: hold(t) }], 0: { y: hump(t) * -0.8 } }),
  map: (t) => ({ all: { sx: 1 - hump(t) * 0.55 } }),
  link: (t) => ({ 0: { x: hump(t) * 2.5, y: hump(t) * -2.5 }, 1: { x: hump(t) * -2.5, y: hump(t) * 2.5 }, 2: { alpha: 1 - hump(t) } }),

  // Ventanas y sistema
  'app-window': (t) => ({ all: both(1 - hump(clamp(t * 1.3)) * 0.45), 3: { draw: phase(t, 0.3, 0.9) } }),
  'app-window-mac': (t) => ({ all: both(1 - hump(clamp(t * 1.3)) * 0.35), ...tapKeys(t, [1, 2, 3]) }),
  'square-x': (t) => ({ 0: both(1 - hump(t) * 0.12), ...trace(t, [2, 1]) }),
  x: (t) => ({ all: { turn: smooth(t) * PI / 2, ...both(1 - hump(t) * 0.45) } }),
  plus: (t) => ({ all: { turn: smooth(t) * PI / 2, ...both(1 + hump(t) * 0.25) } }),
  minus: (t) => ({ all: { sx: 1 - hump(t) * 0.7 } }),
  'layout-grid': (t) => inTurn(t, [0, 1, 2, 3], (p, i) => pulse(p, [[6.5, 6.5], [17.5, 6.5], [17.5, 17.5], [6.5, 17.5]][i], -0.6)),
  layers: (t) => ({ 0: { y: hump(t) * -2.5 }, 2: { y: hump(t) * 2.5 } }),
  blocks: (t) => ({ 1: { x: hump(t) * 1.5, y: hump(t) * -2.5, turn: hump(t) * 0.35, at: [18, 6] } }),
  puzzle: (t) => ({ all: { turn: sway(t, 1) * 0.5, ...both(1 - hump(t) * 0.12) } }),
  'panel-left': (t) => ({ 1: { x: hump(t) * -5 } }),
  'sliders-horizontal': (t) => ({ 2: { x: hump(t) * -5 }, 7: { x: hump(clamp(t * 1.3 - 0.15)) * 7 }, 3: { x: hump(clamp(t * 1.5 - 0.5)) * -6 } }),
  settings: spin(0.5),
  wrench: (t) => ({ all: { turn: sway(t, 2) * 0.55, at: [17, 7] } }),
  command: spin(0.25),
  cpu: (t) => ({ 13: pulse((t * 2) % 1, [12, 12], -0.4), ...inTurn(t, [6, 4, 5, 10, 0, 2, 8, 7, 9, 3, 1, 11], (p) => ({ alpha: 1 - hump(p) * 0.9 }), 0.25) }),
  activity: (t) => ({ 0: { draw: phase(t, 0, 0.9), back: true } }),
  monitor: (t) => ({ extra: [{ d: 'm8.5 10 2.5 2.5 4.5-5', draw: phase(t, 0.1, 0.5), alpha: 1 - phase(t, 0.75, 1) }] }),
  'monitor-off': crossedOut(2, [0, 1, 3, 4]),
  power: (t) => ({ 1: { draw: phase(t, 0.2, 0.95) }, 0: { y: hump(clamp(t * 1.6)) * 2 } }),
  lock: (t) => ({ 1: { y: hump(clamp(t * 1.4)) * -3 }, all: { x: sway(clamp(t * 2 - 1), 2) * hold(t, 0.55, 0.9) * 1.2 } }),
  'lock-open': (t) => ({ 1: { y: hump(t) * -2, turn: hump(t) * -0.25, at: [7, 11] } }),
  'key-round': (t) => ({ all: { turn: hump(t) * 0.9 } }),
  folder: (t) => ({ 0: { sy: 1 - hump(t) * 0.18, at: [12, 20] }, extra: [{ d: 'M7 5V1h10v5', y: 3 - hump(t) * 3, alpha: hump(t) }] }),
  inbox: (t) => ({ extra: [{ d: 'M9 1.5h6v4H9z', y: -4 + phase(t, 0, 0.7) * 10, alpha: hold(t, 0.15, 0.55) }], 0: { y: hump(clamp(t * 2 - 1)) * 1.5 } }),
  'trash-2': (t) => ({
    ...same([3, 4], { y: hold(t, 0.2, 0.6) * -2, turn: hold(t, 0.2, 0.6) * 0.38, at: [20, 6] }),
    ...same([0, 1, 2], { x: sway(clamp(t * 2 - 1), 2) * hold(t, 0.55, 0.9) }),
    extra: [{ d: 'M8 1.5h3v3H8z', y: -5 + phase(t, 0.1, 0.6) * 14, turn: t * 2, at: [9.5, 3], alpha: hold(t, 0.15, 0.55) }],
  }),
  tag: (t) => ({ all: { turn: sway(t, 2) * 0.45, at: [7.5, 7.5] } }),
  'list-ordered': (t) => trace(t, [0, 1, 2]),
  list: (t) => trace(t, [3, 4, 5]),
  search: (t) => ({ all: { x: Math.sin(t * PI * 2) * 3 * hold(t), y: (1 - Math.cos(t * PI * 2)) * -1.6 * hold(t) } }),
  'zoom-in': (t) => ({ all: { ...both(1 + hump(t) * 0.3), at: [11, 11] } }),
  'zoom-out': (t) => ({ all: { ...both(1 - hump(t) * 0.35), at: [11, 11] } }),
  eye: (t) => ({ all: { sy: 1 - hump((t * 2) % 1) * 0.92 } }),
  camera: (t) => ({ 1: { ...both(1 - hump(clamp(t * 2)) * 0.75), at: [12, 13], fill: hump(clamp(t * 2)) }, extra: [{ d: 'M12 .8v-2.3M5 2.5 3.5 1M19 2.5 20.5 1', alpha: hump(clamp(t * 2 - 0.5)) }] }),
  video: (t) => ({ extra: [{ d: 'M9 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z', fill: 1, alpha: hump((t * 2) % 1) }], 0: { x: hump(t) * 1 } }),
  image: (t) => ({ 1: { y: hump(clamp(t * 1.4)) * 4 }, 2: { draw: phase(t, 0.1, 0.9), back: true } }),
  'image-play': (t) => ({ 0: { ...both(1 + hump(t) * 0.25), at: [18, 18], fill: hump(t) }, 3: { y: hump(t) * 3 } }),
  calendar: (t) => ({ ...same([0, 1], { y: hump(t) * -1.2 }), extra: [{ d: 'm8.5 15 2.2 2.2 4.3-4.6', draw: phase(t, 0.1, 0.5), alpha: 1 - phase(t, 0.75, 1) }] }),
  wallet: (t) => ({ extra: [{ d: 'M12-1.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', y: -3 + phase(t, 0, 0.6) * 8, alpha: hold(t, 0.15, 0.5) }], all: { y: hump(clamp(t * 2 - 1)) * 1.2 } }),

  // Luz y tiempo
  sun: (t) => ({ ...same([1, 2, 3, 4, 5, 6, 7, 8], { turn: smooth(t) * PI / 2, ...both(1 + hump(t) * 0.15) }), 0: { fill: hump(t) } }),
  'sun-dim': (t) => ({ ...same([1, 2, 3, 4, 5, 6, 7, 8], { turn: smooth(t) * PI / 2, ...both(1 - hump(t) * 0.25) }), 0: both(1 - hump(t) * 0.3) }),
  moon: (t) => ({ all: { turn: sway(t, 1) * 0.3 }, extra: [{ d: 'M18 3v4M20 5h-4', alpha: hump(t) }] }),
  lightbulb: (t) => ({ 0: { fill: hold(t) * 0.8 }, extra: [{ d: 'M12-.5v-1.6M3 1.8 1.8.6M21 1.8 22.2.6M1.5 9H0M24 9h-1.5', alpha: hold(t) }] }),
  hourglass: spin(0.5),
  clock: (t) => ({ 1: { turn: smooth(t) * PI * 2 } }),
  timer: (t) => ({ 1: { turn: smooth(t) * PI * 2, at: [12, 14] }, 0: { y: hump(clamp(t * 3)) * 1.5 } }),
  'timer-reset': (t) => ({ ...same([1, 2, 3], { turn: smooth(t) * PI * -2, at: [12, 14] }) }),
  zap: (t) => ({ 0: { fill: hump((t * 3) % 1) }, all: { x: sway(t, 4) * 0.8 } }),
  flame: (t) => ({ all: { sx: 1 - hump((t * 3) % 1) * 0.14, sy: 1 + hump((t * 3) % 1) * 0.16, at: [12, 22] } }),
  sparkles: (t) => ({ 0: { ...both(1 - hump(t) * 0.35), at: [12, 12] }, ...same([1, 2], { turn: smooth(t) * PI / 2, ...both(1 + hump(t) * 0.7), at: [20, 4] }), 3: pulse(clamp(t * 1.4 - 0.3), [4, 20], 0.7) }),
  coffee: (t) => inTurn(t, [3, 0, 1], (p) => ({ y: hump(p) * -2.5, alpha: 1 - hump(p) * 0.4 })),

  // Señales
  check: (t) => ({ 0: { draw: phase(t, 0, 0.8), back: true } }),
  'check-check': (t) => trace(t, [0, 1], true),
  'triangle-alert': (t) => ({ all: { x: sway(t, 3) * 1.5 }, ...same([1, 2], { alpha: 1 - hump((t * 2) % 1) * 0.9 }) }),
  'circle-help': (t) => ({ 1: { turn: sway(t, 2) * 0.35 }, 2: { y: hump((t * 2) % 1) * -1 } }),
  ban: crossedOut(1, [0]),
  'circle-dot': (t) => ({ 0: { ...both(1 + hump(t) * 4), fill: hump(t) }, 1: both(1 - hump(t) * 0.12) }),
  target: (t) => inTurn(t, [0, 1, 2], (p) => both(1 - hump(p) * 0.3)),
  crosshair: (t) => ({ ...same([1, 2, 3, 4], { turn: smooth(t) * PI / 2 }), 0: both(1 - hump(t) * 0.25) }),
  shield: (t) => ({ extra: [{ d: CHECK, draw: phase(t, 0.1, 0.5), alpha: 1 - phase(t, 0.75, 1) }], all: both(1 + hump(t) * 0.08) }),
  'git-branch': (t) => ({ 2: pulse(clamp(t * 2), [6, 18], 0.35), 0: { draw: phase(t, 0.1, 0.7), back: true }, 1: pulse(clamp(t * 2 - 1), [18, 6], 0.35) }),
  globe: (t) => ({ 1: { sx: Math.cos(t * PI * 2) } }),

  // Juegos
  'gamepad-2': (t) => ({ ...same([0, 1], { turn: sway(t, 2) * 0.35, at: [8, 11] }), ...tapKeys(t, [2, 3]), all: { turn: sway(t, 2) * 0.1 } }),
  joystick: (t) => ({ ...same([2, 3], { turn: sway(t, 2) * 0.55, at: [12, 15] }), 1: { y: hump(t) * 1 } }),
  swords: (t) => ({ ...same([0, 1, 3, 4], { turn: hump((t * 2) % 1) * -0.3 }), ...same([2, 5, 6, 7], { turn: hump((t * 2) % 1) * 0.3 }) }),
  trophy: (t) => ({ all: { y: hump(t) * -2.5, turn: sway(t, 2) * 0.12 }, 4: { fill: hump(t) } }),
  skull: (t) => ({ all: { turn: sway(t, 3) * 0.2 }, ...same([2, 3], { sy: 1 - hump(t) * 0.9, at: [12, 12] }) }),
  bug: (t) => ({ ...same([3, 5, 4], { turn: sway(t, 4) * 0.25 }), ...same([6, 8, 7], { turn: sway(t, 4) * 0.25 }), all: { y: hump(t) * -3 } }),
};

// Estado del icono en el instante t. En reposo (antes, después o sin gesto propio) no hay nada que mover.
const gesture = (glyph, t) => (t > 0 && t < 1 && GESTURES[glyph] ? GESTURES[glyph](t) : {});
// Los logos de programas son una imagen entera: laten.
const logoSize = (t) => (t > 0 && t < 1 ? 1 + hump((t * 2) % 1) * 0.14 : 1);

// ---------- Dibujo ----------

// Las piezas de un icono, todas como trazado: así cada una se puede mover o trazar poco a poco.
const pieces = new Map();
function piecesOf(glyph) {
  if (!pieces.has(glyph)) {
    const holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    holder.innerHTML = ICONS[glyph];
    pieces.set(glyph, [...holder.children].map((node) => makePiece(outline(node), node.getAttribute('fill') === 'currentColor')));
  }
  return pieces.get(glyph);
}

function outline(node) {
  const n = (name) => Number(node.getAttribute(name)) || 0;
  switch (node.tagName) {
    case 'circle': return `M${n('cx') + n('r')} ${n('cy')}a${n('r')} ${n('r')} 0 1 1 ${-2 * n('r')} 0a${n('r')} ${n('r')} 0 1 1 ${2 * n('r')} 0z`;
    case 'line': return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
    case 'polyline': return `M${node.getAttribute('points')}`;
    case 'rect': {
      const [x, y, w, h, r] = [n('x'), n('y'), n('width'), n('height'), n('rx')];
      return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;
    }
    default: return node.getAttribute('d');
  }
}

const extras = new Map(); // trazos añadidos por los gestos, ya medidos
function makePiece(d, solid = false) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  return { shape: new Path2D(d), length: path.getTotalLength(), solid };
}
function extraOf(d) {
  if (!extras.has(d)) extras.set(d, makePiece(d));
  return extras.get(d);
}

function place(ctx, { x = 0, y = 0, turn = 0, sx = 1, sy = 1, at = [12, 12] }) {
  ctx.translate(at[0] + x, at[1] + y);
  ctx.rotate(turn);
  ctx.scale(sx, sy);
  ctx.translate(-at[0], -at[1]);
}

function paintPiece(ctx, { shape, length, solid }, pose = {}) {
  const { alpha = 1, draw = 1, back, fill = solid ? 1 : 0, dash } = pose;
  if (alpha <= 0 || draw <= 0) return;
  ctx.save();
  place(ctx, pose);
  ctx.globalAlpha = alpha * fill;
  if (fill > 0) ctx.fill(shape);
  ctx.globalAlpha = alpha;
  if (dash) {
    ctx.setLineDash(dash);
  } else if (draw < 1) {
    ctx.setLineDash([length * draw, length]);
    if (back) ctx.lineDashOffset = -length * (1 - draw);
  }
  ctx.stroke(shape);
  ctx.restore();
}

// Icono a mitad de su gesto, centrado en (x, y) y de `size` píxeles.
function paintGesture(ctx, glyph, color, x, y, size, t) {
  const pose = gesture(glyph, t);
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  if (pose.clip) {
    ctx.beginPath();
    ctx.rect(-1, -1, 26, 26);
    ctx.clip();
  }
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = 1.75;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const { d, ...extra } of pose.extra || []) paintPiece(ctx, extraOf(d), extra);
  if (pose.all) place(ctx, pose.all);
  piecesOf(glyph).forEach((piece, i) => paintPiece(ctx, piece, pose[i]));
  ctx.restore();
}

// Fotograma de una imagen animada que toca a los `ms` milisegundos. `frames`: lo que dura cada uno.
function frameAt(frames, ms) {
  let rest = ms % frames.reduce((a, b) => a + b, 0);
  for (let i = 0; i < frames.length; i++) {
    if (rest < frames[i]) return i;
    rest -= frames[i];
  }
  return 0;
}
