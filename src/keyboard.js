const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const keybdEvent = user32.func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr extra)');
const mapVirtualKey = user32.func('uint32 __stdcall MapVirtualKeyW(uint32 code, uint32 type)');

const EXTENDED = 1;
const KEYUP = 2;
// Re Pág..flechas, Insert, Supr, Windows, Menú, y las teclas multimedia.
const isExtended = (vk) =>
  (vk >= 33 && vk <= 40) || vk === 45 || vk === 46 || (vk >= 91 && vk <= 93) || (vk >= 166 && vk <= 183);

// Con código de barrido, porque muchos juegos ignoran las teclas que no lo llevan.
const send = (vk, flags) => keybdEvent(vk, mapVirtualKey(vk, 0), flags | (isExtended(vk) ? EXTENDED : 0), 0);

// INPUT de Win32 (40 bytes en 64 bits), solo con los campos de teclado.
const INPUT = koffi.struct('INPUT', {
  type: 'uint32', pad: 'uint32', vk: 'uint16', scan: 'uint16', flags: 'uint32',
  time: 'uint32', pad2: 'uint32', extra: 'uint64', tail: 'uint64',
});
const sendInput = user32.func('uint32 __stdcall SendInput(uint32 count, INPUT *inputs, int size)');
const UNICODE = 4;
const RETURN = 13;

// Como caracteres, no como teclas: así salen bien ñ, tildes y emojis con cualquier teclado.
const type = (text) => {
  const inputs = text.replace(/\r\n?/g, '\n').split('').flatMap((char) => [0, KEYUP].map((up) => ({
    type: 1, pad: 0, time: 0, pad2: 0, extra: 0, tail: 0,
    ...(char === '\n' ? { vk: RETURN, scan: 0, flags: up } : { vk: 0, scan: char.charCodeAt(0), flags: UNICODE | up }),
  })));
  if (inputs.length) sendInput(inputs.length, inputs, koffi.sizeof(INPUT));
};

const mouseEvent = user32.func('void __stdcall mouse_event(uint32 flags, uint32 dx, uint32 dy, uint32 data, uintptr extra)');
const CLICKS = { left: [2, 4], double: [2, 4, 2, 4], right: [8, 16], middle: [32, 64] };
const WHEEL = 0x800;

module.exports = {
  mouse(what) {
    if (CLICKS[what]) CLICKS[what].forEach((flag) => mouseEvent(flag, 0, 0, 0, 0));
    else mouseEvent(WHEEL, 0, 0, (what === 'up' ? 360 : -360) >>> 0, 0); // tres muescas
  },
  type,
  press: (keys) => keys.forEach((vk) => send(vk, 0)),
  release: (keys) => [...keys].reverse().forEach((vk) => send(vk, KEYUP)),
};
