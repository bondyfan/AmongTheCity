import { storeChain } from '../chains.js';
import { inRing } from '../footprint.js';
import { diyTrade } from './brands.js';

// A big hall can enclose several terrain peaks. In Pardubice-Trnová
// the high point lies under aisle 01, well away from every wall.
export function hobbyHighPoint(f, terrain, high) {
  if (f.u ? !diyTrade(f.u) && f.u !== 'groundskeeping' : !f.n) return high;
  if (storeChain(f)?.kind !== 'hobby') return high;
  let x0=Infinity, x1=-Infinity, z0=Infinity, z1=-Infinity;
  for (const [x,z] of f.o) {
    x0=Math.min(x0,x); x1=Math.max(x1,x);
    z0=Math.min(z0,z); z1=Math.max(z1,z);
  }
  // Align with the survey grid and include the interpolated ground.
  const step=Math.max(2, (terrain.res ?? 20)/4);
  for (let x=Math.ceil(x0/step)*step; x<x1; x+=step) {
    for (let z=Math.ceil(z0/step)*step; z<z1; z+=step) {
      if (inRing(f.o,x,z) && terrain.ready(x,z)) high=Math.max(high,terrain.heightAt(x,z));
    }
  }
  return high;
}
