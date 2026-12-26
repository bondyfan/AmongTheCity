import { DataTexture, LinearFilter, Vector3 } from 'three';
import { CHUNK } from './config.js';
import { FIELD, PASTURE, parcelHeight } from './meadow.js';
import { stampPolygon } from './polygon-grid.js';

// One texel per metre. The 3 x 3 neighbourhood covers the entire 256 m
// square. The shader fades out before the nearest edge, even on a crossing.
export const SPAN = 256;
export const snowFields = { centre: new Vector3(), map: null };
export const snowUniforms = {
  uSnowPatch: { value: snowFields.centre },
  uSnowLots: { get value() { return snowFields.map; } },
};

// Rows follow the long side of the *whole* survey. Store their transverse
// direction as two signed integers. At a 40 cm pitch the shader advances
// by one cycle per 48 m per unit, exactly 100 cycles per 4800 m wrap.
export function ploughAxis(g) {
  if (!g.o?.length || (g.t !== 'farmland' &&
      !(g.t === 'grass' && parcelHeight(g, PASTURE) === FIELD))) return 0;
  let best = 0, dx = 0, dz = 0, prev = g.o.at(-1);
  for (const point of g.o) {
    const x = point[0] - prev[0], z = point[1] - prev[1];
    const length = x*x + z*z;
    if (length > best) { best = length; dx = x; dz = z; }
    prev = point;
  }
  if (!best) return 0;
  const scale = (dz < 0 || (!dz && dx < 0) ? -120 : 120) / Math.sqrt(best);
  return (128 + Math.round(dz*scale)) | ((128 - Math.round(dx*scale)) << 8);
}

export function winterDetail(s) {
  if (s?.groundDetail === false) return 0;
  return (s?.preset === 'custom' ? s.customBase : s?.preset) === 'ultra' ? 2 : 1;
}

// Use a single live patch for the ground materials, including ortho tiles
// which have no surface ID. A cell replacement invalidates the survey.
export class SnowFields {
  cells = [];
  update(city, x, z, depth, settings) {
    const level = depth > .001 ? winterDetail(settings) : 0;
    const centre = snowFields.centre;
    if (!level) { centre.z = depth > .001 ? -1 : 0; return; }
    const cx = Math.floor(x/CHUNK), cz = Math.floor(z/CHUNK);
    let dirty = cx !== this.cx || cz !== this.cz;
    if (dirty) {
      this.cx = cx; this.cz = cz;
      this.keys = Array.from({length:9}, (_,i) => (cx+i%3-1)+','+(cz+Math.floor(i/3)-1));
    }
    for (let i=0; i<9; i++) {
      const greens = city.chunkIndex.get(this.keys[i])?.green;
      if (greens !== this.cells[i]) { this.cells[i] = greens; dirty = true; }
    }
    if (dirty) this.raster((cx+.5)*CHUNK, (cz+.5)*CHUNK);
    centre.z = this.live ? level : 0;
  }

  raster(x,z) {
    // Keep distinct lots separate even when the farmer worked both in
    // the same direction. Only the lower two bytes go to the renderer.
    const grid = this.grid ??= new Uint32Array(SPAN*SPAN);
    grid.fill(0);
    const seen = new Set();
    for (const greens of this.cells) if (greens) for (const g of greens) {
      if (seen.has(g)) continue;
      seen.add(g);
      const angle = ploughAxis(g);
      if (angle) stampPolygon(grid,SPAN,1,x-SPAN/2,z-SPAN/2,g.o,g.i,angle | (seen.size<<16));
    }
    this.live = grid.some(Boolean);
    snowFields.centre.set(x,z,0);
    if (!this.live) return;
    if (!this.map) {
      this.map = new DataTexture(new Uint8Array(SPAN*SPAN*4),SPAN,SPAN);
      this.map.magFilter = this.map.minFilter = LinearFilter;
    }
    const data = this.map.image.data;
    data.fill(0);
    for (let i=SPAN+1; i<grid.length-SPAN-1; i++) {
      const a = grid[i];
      if (!a) continue;
      data[4*i] = a & 255;
      data[4*i+1] = (a >> 8) & 255;
      // Suppress both sides of any change of bearing, including diagonals.
      // A filtered sample can then fade but can never rotate the rows.
      if (a===grid[i-1] && a===grid[i+1] && a===grid[i-SPAN] && a===grid[i+SPAN] &&
          a===grid[i-SPAN-1] && a===grid[i-SPAN+1] && a===grid[i+SPAN-1] && a===grid[i+SPAN+1])
        data[4*i+2] = 255;
    }
    this.map.needsUpdate = true;
    snowFields.map = this.map;
  }

  dispose() {
    this.map?.dispose();
    if (snowFields.map === this.map) {
      snowFields.map = null;
      snowFields.centre.z = 0;
    }
  }
}
