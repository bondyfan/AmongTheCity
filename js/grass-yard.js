// A yard without a surveyed surface can be one large industrial parcel.
// The mesher lays gravel there only when no aerial ground is present.
// Keep explicit paving, parking, tracks and the classified ground mask
// authoritative. Resolve the remaining ambiguous cells from the material
// that is actually on screen. Never fetch a second copy of the imagery.
import { ORTHO } from './config.js';

const SIZE = ORTHO.tile / 2;
const masks = new WeakMap();
function greenPixels(image) {
  if (masks.has(image)) return masks.get(image);
  let pixels = null;
  try {
    const canvas = new OffscreenCanvas(SIZE,SIZE);
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0,SIZE,SIZE);
    const rgba = ctx.getImageData(0,0,SIZE,SIZE).data;
    pixels = new Uint8Array(SIZE*SIZE);
    for (let i=0; i<pixels.length; i++) {
      const g = rgba[i*4+1];
      pixels[i] = g>32 && g-Math.max(rgba[i*4],rgba[i*4+2]) > .095*g;
    }
  } catch {
    // Missing canvas support or protected image data: retain the hard mask.
  }
  masks.set(image,pixels);
  return pixels;
}

export class YardCover {
  constructor(built, ribbonAt = null) {
    this.built = built;
    this.ribbonAt = ribbonAt;
    this.seen = new Map();
  }

  changed() {
    for (const [key,record] of this.seen) {
      if (record.group !== this.built.get(key) || record.map !== record.material?.map) return true;
      if (record.ribbon !== this.ribbonAt?.(key)) return true;
    }
    return false;
  }

  ground(key) {
    let record = this.seen.get(key);
    if (!record) {
      const group = this.built.get(key);
      const mesh = group?.children.find(m=>m.material?.userData?.orthoDetail);
      const material = mesh?.material;
      const map = material?.map;
      record = { group, mesh, material, map, ribbon:this.ribbonAt?.(key) };
      this.seen.set(key,record);
    }
    return record;
  }

  lawn(key,x,z,requirePhoto=false) {
    const record = this.ground(key);
    if (!record.material) return false;
    // The pending/fallback ortho shader explicitly renders a grass bed.
    if (!record.map) return !requirePhoto;
    if (record.pixels===undefined)
      record.pixels=record.map.image ? greenPixels(record.map.image) : null;
    const i = Math.floor((x-Math.floor(x/ORTHO.tile)*ORTHO.tile)/2);
    const j = Math.floor((z-Math.floor(z/ORTHO.tile)*ORTHO.tile)/2);
    return !!record.pixels?.[j*SIZE+i];
  }
}
