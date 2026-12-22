// Icono de un programa en grande, como PNG. app.getFileIcon solo lo da a 32 px y en el MSD se ve borroso.
const koffi = require('koffi');
const { nativeImage } = require('electron');

const user32 = koffi.load('user32.dll');
const gdi32 = koffi.load('gdi32.dll');
koffi.struct('ICONINFO', { icon: 'int', x: 'uint32', y: 'uint32', mask: 'intptr', color: 'intptr' });
koffi.struct('BITMAPINFOHEADER', {
  size: 'uint32', width: 'int32', height: 'int32', planes: 'uint16', bits: 'uint16', compression: 'uint32',
  imageSize: 'uint32', xppm: 'int32', yppm: 'int32', used: 'uint32', important: 'uint32',
});
const extractIcons = user32.func('uint32 __stdcall PrivateExtractIconsW(str16 file, int index, int cx, int cy, _Out_ intptr *icon, _Out_ uint32 *id, uint32 count, uint32 flags)');
const getIconInfo = user32.func('int __stdcall GetIconInfo(intptr icon, _Out_ ICONINFO *info)');
const destroyIcon = user32.func('int __stdcall DestroyIcon(intptr icon)');
const getDC = user32.func('intptr __stdcall GetDC(intptr window)');
const releaseDC = user32.func('int __stdcall ReleaseDC(intptr window, intptr dc)');
const getBits = gdi32.func('int __stdcall GetDIBits(intptr dc, intptr bitmap, uint32 start, uint32 lines, _Out_ uint8 *bits, _Inout_ BITMAPINFOHEADER *info, uint32 usage)');
const deleteObject = gdi32.func('int __stdcall DeleteObject(intptr object)');

const SIZE = 128;

// Devuelve null si el programa no existe o no tiene icono.
module.exports = (file) => {
  const icon = [0];
  if (extractIcons(file, 0, SIZE, SIZE, icon, [0], 1, 0) !== 1 || !icon[0]) return null;
  const info = {};
  const dc = getDC(0);
  try {
    if (!getIconInfo(icon[0], info)) return null;
    const pixels = Buffer.alloc(SIZE * SIZE * 4);
    const header = {
      size: 40, width: SIZE, height: -SIZE, planes: 1, bits: 32, compression: 0,
      imageSize: 0, xppm: 0, yppm: 0, used: 0, important: 0,
    };
    if (!info.color || !getBits(dc, info.color, 0, SIZE, pixels, header, 0)) return null;
    // Los iconos antiguos no traen transparencia: saldrían invisibles.
    if (!pixels.some((value, i) => i % 4 === 3 && value)) return null;
    for (let i = 0; i < pixels.length; i += 4) { // createFromBitmap espera el color multiplicado por su opacidad
      const alpha = pixels[i + 3] / 255;
      for (let c = 0; c < 3; c++) pixels[i + c] = Math.round(pixels[i + c] * alpha);
    }
    return nativeImage.createFromBitmap(pixels, { width: SIZE, height: SIZE }).toDataURL();
  } finally {
    releaseDC(0, dc);
    if (info.color) deleteObject(info.color);
    if (info.mask) deleteObject(info.mask);
    destroyIcon(icon[0]);
  }
};
