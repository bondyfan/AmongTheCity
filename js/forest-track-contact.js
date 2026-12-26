import { CHUNK, LAYER_Y } from './config.js';
import { pointOn } from './corridorgeom.js';
import { streetPull } from './footslab.js';
import { bridgeDeckHeight, roadGradeY } from './geo.js';
import { trackFinish, trackRelief, trackToeY, pathCrownY, woodlandWay } from './forest-track.js';
import { bounds } from './roadlevels.js';

const pull = {};
// A track is drawn in the lower path layer. Read its own profile, also
// where the underlying height field was cut away for a hillside shelf.
export function trackHeight(r, station, distance, ground, world, cell, x, z, footProfile) {
  const terrain = world.terrain;
  if (r.br) return bridgeDeckHeight(r, station, terrain) + LAYER_Y.footway;
  const half = Math.max(.8,(r.w ?? 3)/2);
  const section = footProfile ?? trackFinish(r, half);
  const centre = pointOn(r, station);
  const grade = roadGradeY(r, station, terrain);
  let y = (grade ?? ground) + LAYER_Y.footway;
  streetPull(cell, centre.x, centre.z, y, terrain, pull, r.t === 'track');
  y += (pull.t-y)*pull.w;
  if (!section) return y;
  // Sample the soil at the end of the slope, just as the mesh does.
  // On the round ends this vector points radially out from the last station.
  const start = section.gauge;
  if (!start) y = pathCrownY(y,world._roadSoil,centre.x,centre.z);
  if (distance <= start) return y + trackRelief(half,section.gauge,section.kind,distance);
  const top = y + trackRelief(half,section.gauge,section.kind,start);
  const k = section.toe/distance;
  const soil = world._roadSoil;
  const foot = trackToeY(y,soil,centre.x+(x-centre.x)*k,centre.z+(z-centre.z)*k);
  const h = top + (foot-top)*Math.min(1,(distance-start)/(section.toe-start));
  if (footProfile || distance <= half) return h;
  // The last 35 cm of tyre support lead onto the grass contact layer.
  const t = Math.min(1,(distance-half)/.35);
  return h + (soil.heightAt(x,z)+LAYER_Y.green-h)*t*t;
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
