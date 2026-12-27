// Most shipped lines have only a width and an ordered survey. A wide
// line alone is not evidence of a concrete or masonry retaining wall.
import { CHUNK } from '../config.js';
import { isCulvert } from '../riverpools.js';

export function buried(f) {
  return isCulvert(f) || (f.tunnel && f.tunnel !== 'no') || f.culvert || f.covered === 'yes';
}
export function naturalChannel(f) {
  return f.p?.length > 1 && !buried(f) && !f.regulated && !f.lined && !f.canal &&
    !/concrete|masonry/.test(f.lining ?? '') && !/^(canal|drain|ditch)$/.test(f.waterway ?? f.t);
}
export function naturalBrook(f) {
  return naturalChannel(f) && f.w > 0 && f.w <= 4 && (f.waterway ?? f.t) !== 'river';
}
export function halfWidth(f) {
  return Math.max(.48, (f.w || 2)*.5);
}
export function channelReach(f) {
  // Room for the outer slope, bends and the adjacent dry mesh vertices.
  return naturalBrook(f) ? 10 : halfWidth(f)+9;
}

// Index the actual course, including both banks and the interpolation
// stencil across a cell boundary. A diagonal stream can run for kilometres.
export function brookCells(f, add) {
  if (naturalBrook(f)) channelCells(f,add);
}
export function channelCells(f, add) {
  if (!naturalChannel(f)) return;
  const pad=channelReach(f);
  const keys = new Set();
  for (let i=1; i<f.p.length; i++) {
    const [x,z]=f.p[i-1], dx=f.p[i][0]-x, dz=f.p[i][1]-z;
    const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/CHUNK));
    for (let k=0;k<steps;k++) {
      const ax=x+dx*k/steps, az=z+dz*k/steps, bx=ax+dx/steps, bz=az+dz/steps;
      for(let u=Math.floor((Math.min(ax,bx)-pad)/CHUNK);u<=Math.floor((Math.max(ax,bx)+pad)/CHUNK);u++)
        for(let v=Math.floor((Math.min(az,bz)-pad)/CHUNK);v<=Math.floor((Math.max(az,bz)+pad)/CHUNK);v++)
          keys.add(u+','+v);
    }
  }
  for(const key of keys) add(key);
}
