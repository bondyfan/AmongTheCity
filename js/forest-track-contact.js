import { CHUNK, LAYER_Y } from './config.js';
import { pointOn } from './corridorgeom.js';
import { streetPull } from './footslab.js';
import { bridgeDeckHeight, roadGradeY } from './geo.js';
import { trackFinish, trackRelief, woodlandWay } from './forest-track.js';
import { bounds } from './roadlevels.js';

const pull = {};
// A track is drawn in the lower path layer. Read its own profile, also
// where the underlying height field was cut away for a hillside shelf.
export function trackHeight(r, station, distance, ground, terrain, cell) {
  if (r.br) return bridgeDeckHeight(r, station, terrain) + LAYER_Y.footway;
  const half = Math.max(.8,(r.w ?? 3)/2);
  const section = trackFinish(r, half);
  const centre = pointOn(r, station);
  const grade = roadGradeY(r, station, terrain);
  let y = (grade ?? ground) + LAYER_Y.footway;
  streetPull(cell, centre.x, centre.z, y, terrain, pull, r.t === 'track');
  y += (pull.t-y)*pull.w;
  if (!section) return y;
  if (distance > half)
    return y + (Math.min(y-.045,ground-.06)-y)*Math.min(1,(distance-half)/.61);
  return y + trackRelief(half, section.gauge, section.kind, distance);
}

export function looseFraction(r) {
  if (r.br || r.s === 'asphalt' || r.s === 'concrete' || r.s === 'paving' || r.s === 'cobble') return 0;
  return r.s === 'grass' ? .8 : r.s === 'gravel' ? .37 : .56;
}

// A way belongs to every cell reached by its centreline. The outside
// wheel can be in a different cell. Keep a local list for the mask and
// leave ownership of the road and its mesh alone.
export function trackBorders(index,i,j,local) {
  let roads=local;
  for(let di=-1;di<=1;di++) for(let dj=-1;dj<=1;dj++) {
    if(!di && !dj) continue;
    const adjacent=index.get((i+di)+','+(j+dj));
    if(!adjacent) continue;
    for(const r of adjacent.roads ?? []) {
      if(!r.p?.length || !woodlandWay(r)) continue;
      const b=bounds(r), reach=Math.max(.8,(r.w??3)*.5)+1;
      if (b[0]>(i+1)*CHUNK+reach || b[2]<i*CHUNK-reach ||
        b[1]>(j+1)*CHUNK+reach || b[3]<j*CHUNK-reach || roads.includes(r)) continue;
      if(roads===local) roads=local.slice();
      roads.push(r);
    }
  }
  return roads;
}
