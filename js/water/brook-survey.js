// The shipped map often has only a width and an ordered survey line. Keep
// engineered channels, wider rivers and buried stretches out of this pass.
import { CHUNK } from '../config.js';
import { isCulvert } from '../riverpools.js';

export function buried(f) {
  return isCulvert(f) || (f.tunnel && f.tunnel !== 'no') || f.culvert || f.covered === 'yes';
}
export function naturalBrook(f) {
  return f.p?.length > 1 && f.w > 0 && f.w <= 4 && !buried(f) && !f.regulated &&
    !f.lined && !f.canal && !/^(canal|drain|ditch|river)$/.test(f.waterway ?? f.t);
}

// Index the actual course, including both banks and the interpolation
// stencil across a cell boundary. A diagonal stream can run for kilometres.
export function brookCells(f, add) {
  if (!naturalBrook(f)) return;
  const keys = new Set();
  for (let i=1; i<f.p.length; i++) {
    const [x,z]=f.p[i-1], dx=f.p[i][0]-x, dz=f.p[i][1]-z;
    const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/CHUNK));
    for (let k=0;k<steps;k++) {
      const ax=x+dx*k/steps, az=z+dz*k/steps, bx=ax+dx/steps, bz=az+dz/steps;
      for(let u=Math.floor((Math.min(ax,bx)-10)/CHUNK);u<=Math.floor((Math.max(ax,bx)+10)/CHUNK);u++)
        for(let v=Math.floor((Math.min(az,bz)-10)/CHUNK);v<=Math.floor((Math.max(az,bz)+10)/CHUNK);v++)
          keys.add(u+','+v);
    }
  }
  for(const key of keys) add(key);
}
