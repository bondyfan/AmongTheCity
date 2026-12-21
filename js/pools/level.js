import { groundFor } from '../terrain.js';

// On steep slopes the downhill side can be a tall retaining wall. Allow
// swimming and climbing out on the same side, without lifting a walker up it.
export const MAX_POOL_STEP = 1.55;

// Render and swim against one horizontal plane. Sample the long sides too:
// e.g. a 50 m lane can cross several terrain cells between its two ends.
export function poolLevel(pool, terrain) {
  if (pool.roof) return groundFor(pool.roof, terrain) + pool.roof.h + .18;
  let top = -Infinity;
  if (terrain) {
    const sample = (x, z) => {
      const y = terrain.heightAt(x, z); // also registers missing tiles for a redraw
      if (!terrain.ready || terrain.ready(x, z)) top = Math.max(top, y);
    };
    let x = 0, z = 0;
    const ring = pool.o;
    for (let i=0, j=ring.length-1; i<ring.length; j=i++) {
      const [a,b] = ring[i], [c,d] = ring[j];
      const n = Math.ceil(Math.hypot(a-c,b-d)/6);
      for (let k=0; k<n; k++) sample(a+(c-a)*k/n, b+(d-b)*k/n);
      x += a; z += b;
    }
    sample(x/ring.length,z/ring.length);
  }
  return (Number.isFinite(top) ? top : 0) + (pool.kind === 'raised' ? .86 : .16);
}
