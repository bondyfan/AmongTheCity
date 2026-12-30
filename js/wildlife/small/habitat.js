import { chunkKey, pointInPolygon } from '../../geo.js';
import { nearestSeg } from '../../roadsegments.js';
import { wallDistance } from '../../tree-clearance.js';
import { district, SUBURB, VILLAGE } from '../../czech-districts.js';
import { forestAt, noise } from '../habitat.js';

const lawns=new Set(['grass','grassland','meadow','park','garden','orchard','village_green','scrub','heath']);
const pitch=11;

// A stable thinning of territories, so a change of light does not reshuffle
// one mouse into another species in front of the player.
export function active(kind,seed,night,c) {
  const warm=!(c.bare || c.snow>.1 || c.flakes>.1);
  switch(kind) {
    case 'cat': return seed<.71+.28*night;
    case 'squirrel': return seed<.98-night;
    case 'rat': return seed<.17+.77*night;
    case 'mouse': return seed<.4+.55*night;
    case 'hedgehog': return warm && seed<.2+.8*night;
    case 'newt': return warm && seed<.36+.5*night+.38*c.rain;
    case 'butterfly': return warm && night<.22 && c.rain<.16 && c.autumn<.46;
    default: return warm && night<.4 && c.rain<.4;
  }
}

export function verge(cell,x,z) {
  const hit={};
  let gap=Infinity;
  for(const r of cell.roads??[]) {
    if(!r.d || r.br || r.tunnel || !r.p) continue;
    const half=(r.w??5)*.5;
    nearestSeg(r,x,z,half+6,hit);
    gap=Math.min(gap,hit.d-half);
  }
  return gap;
}

// A detached house by itself can be in the middle of town. Use the
// navigation gazetteer as well as the architectural survey. Keep enough
// clearance for the entire escape path, even across a district boundary.
function catHome(places,houses,x,z) {
  const list=places?.buckets?places.buckets.get(Math.floor(x/8000)+','+Math.floor(z/8000)):places;
  if(!list) return false;
  let allowed=false;
  for(const p of list) {
    if(p.r>2) continue;
    const d2=(p.x-x)**2+(p.z-z)**2;
    if(p.r<2 && d2<(.8*p.R+8)**2) return false;
    const outer=p.r===2?p.R:p.R+Math.min(400,.2*p.R);
    if(d2<(outer-8)**2) allowed=true;
  }
  if(!allowed) return false;
  for(const f of houses) {
    const zone=district(f);
    if((zone===VILLAGE || zone===SUBURB) && !f.u && wallDistance([f],x,z,16)<16) return true;
  }
  return false;
}

export function territory(world,x,z,choice,places) {
  const key=chunkKey(x,z),cell=world.city.chunkIndex.get(key);
  if(!cell || world.built && !world.built.has(key) || world.terrain.ready?.(x,z)===false) return;
  const wet=world.mappedWetlands?.at(x,z);
  if(wet?.depth>0) return;
  if(wet?.mud || Number.isFinite(world.naturalBanks?.heightAt(x,z))) {
    return choice<.6?'newt':'snake';
  }
  if(forestAt(world,x,z)) return choice<.62?'squirrel':choice<.82?'hedgehog':'mouse';
  const gap=verge(cell,x,z);
  if(gap<.65) return;
  const town=wallDistance(cell.buildings??[],x,z,22)<22;
  if(town && choice<.75) {
    // Thin the former cat sites without replacing them with other wildlife.
    if(choice<.54) return choice<.09 && catHome(places,cell.buildings,x,z)?'cat':undefined;
    return choice<.64?'rat':'mouse';
  }
  if(gap<5) return choice<.3?'hedgehog':choice<.6?'lizard':undefined;
  const lawn=cell.green?.some(g=>lawns.has(g.t) && g.o && pointInPolygon(x,z,g.o) &&
    !g.i?.some(h=>pointInPolygon(x,z,h)));
  if(lawn) return choice<.49?'butterfly':choice<.73?'grasshopper':choice<.88?'lizard':'hedgehog';
}

// Keep the closest territories first. Reach beyond the outer ring only
// to finish an ongoing escape. No global entity or save data per cell.
export function candidates(pos,radius) {
  const list=[];
  for(let i=Math.floor((pos.x-radius)/pitch);i<=Math.floor((pos.x+radius)/pitch);i++)
    for(let j=Math.floor((pos.z-radius)/pitch);j<=Math.floor((pos.z+radius)/pitch);j++) {
      const x=(i+.18+.64*noise(i,j,902))*pitch,z=(j+.18+.64*noise(i,j,903))*pitch;
      const d=Math.hypot(x-pos.x,z-pos.z);
      if(d<3.6 || d>radius) continue;
      list.push({x,z,d,id:i+','+j,choice:noise(i,j,904),seed:noise(i,j,905),angle:noise(i,j,906)*6.283});
    }
  return list.sort((a,b)=>a.d-b.d);
}
