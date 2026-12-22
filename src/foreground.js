const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
const getWindow = user32.func('void * __stdcall GetForegroundWindow()');
const getPid = user32.func('uint32 __stdcall GetWindowThreadProcessId(void *window, _Out_ uint32 *pid)');
const openProcess = kernel32.func('void * __stdcall OpenProcess(uint32 access, int inherit, uint32 pid)');
const getPath = kernel32.func('int __stdcall QueryFullProcessImageNameW(void *process, uint32 flags, void *buffer, _Inout_ uint32 *size)');
const closeHandle = kernel32.func('int __stdcall CloseHandle(void *handle)');

const QUERY_LIMITED = 0x1000;

// Ruta del programa que tiene el foco: null si no hay ninguno y '' si Windows no deja saber cuál es.
module.exports = () => {
  const window = getWindow();
  if (!window) return null;
  const pid = [0];
  getPid(window, pid);
  const process = openProcess(QUERY_LIMITED, 0, pid[0]);
  if (!process) return '';
  try {
    const buffer = Buffer.alloc(2048);
    const size = [buffer.length / 2];
    return getPath(process, 0, buffer, size) ? buffer.toString('utf16le', 0, size[0] * 2) : '';
  } finally {
    closeHandle(process);
  }
};
