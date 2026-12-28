import { Color, Matrix4 } from 'three';
import { H, flights, rise } from './plan.js';

export const STEPS = 40;
const runs = flights.filter(f => !f.stairs);

// Each step and its painted edge translate together. Their orientation and
// size stay fixed, even on the level landings at each end of the escalator.
function initialise(mesh) {
  const mat = new Matrix4(), color = new Color();
  let base = 0;
  for (const f of runs) {
    for (let trim = 0; trim < 2; trim++) {
      const length = trim ? .038 : f.len / STEPS + .01, width = f.r - .15;
      mat.set(f.du*length,0,f.dv*width,0, 0,trim ? .02 : .23,0,0,
        -f.dv*length,0,f.du*width,0, 0,0,0,1);
      color.setHex(trim ? 0xeabc4a : 0x535f68);
      for (let j = 0; j < STEPS * 2; j++) {
        const i = base + j * 2 + trim;
        mesh.setMatrixAt(i, mat);
        mesh.setColorAt(i, color);
      }
    }
    base += STEPS * 4;
  }
  mesh.count = base;
  mesh.instanceColor.needsUpdate = true;
}

export function moveEscalators(mesh, phase) {
  if (!mesh.instanceColor) initialise(mesh);
  const data = mesh.instanceMatrix.array;
  let offset = 12;
  for (const f of runs) {
    const len = f.len / STEPS, dx = f.du * len * .44, dz = f.dv * len * .44;
    for (let dir = -1; dir <= 1; dir += 2) {
      const shift = dir > 0 ? phase : 1 - phase, off = dir * f.r / 2;
      for (let j = 0; j < STEPS; j++, offset += 32) {
        const t = (j + shift) * len;
        const x = f.u + f.du*t + off*f.dv, z = f.v + f.dv*t - off*f.du;
        const y = H*f.level + rise(f,t);
        data[offset] = x;
        data[offset + 1] = y - .119;
        data[offset + 2] = -z;
        data[offset + 16] = x - dx;
        data[offset + 17] = y;
        data[offset + 18] = -z + dz;
      }
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
}
