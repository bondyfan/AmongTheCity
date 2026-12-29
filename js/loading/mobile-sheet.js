import { MOBILE } from '../mobile.js';

// Each recipe belongs to a Three Source, shared by every UV window of
// the same sign sheet. Cloning a material must not clone the raster.
const sheets = new WeakMap();
let active = false;
export function mobileSheets(enabled) { active = MOBILE && enabled; }

export function deferSheet(texture, paint, { painted = false } = {}) {
  if (!active) return false;
  const source = texture.source;
  const canvas = source.data, width = canvas.width;
  // Some sheets need the measured glyph widths while building the mesh.
  // Keep that first raster until upload instead of drawing it twice.
  if (!painted) canvas.width = 0;
  sheets.set(source, canvas);
  // Keep the normal texture.image contract for other consumers, including
  // device recovery. A cache miss repaints at the original dimensions.
  Object.defineProperty(source, 'data', {
    configurable:true, enumerable:true,
    get() {
      if (!canvas.width) {
        canvas.width = width;
        try { paint(canvas.getContext('2d')); }
        catch (error) { canvas.width = 0; throw error; }
      }
      return canvas;
    },
    set(value) {
      sheets.delete(source);
      Object.defineProperty(source, 'data', { configurable:true, enumerable:true, writable:true, value });
    },
  });
  return true;
}

export function sheetCanvas(texture) {
  return MOBILE && texture.isCanvasTexture && sheets.get(texture.source);
}
