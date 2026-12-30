import { chunkKey } from '../../geo.js';
import { jitter } from '../brook.js';

// Reuse PondLife's verified calm water, direction into the lake and seven
// shoreline samples. The wet polygon often starts under the dry bank mesh.
export function* shoreFrogs(play,eye,reach,frogs,limit,clear,bank,previous) {
  const {world,waters,boats}=play,{edge,nx,nz,w}=play.pond.sites;
  const shore=world.wetlandBank??world.naturalBanks;
  if(!shore || !Number.isFinite(nx+nz)) return;
  for(const p of edge) {
    if(frogs.length>=limit) return;
    if(Math.hypot(p.x-eye.x,p.z-eye.z)>reach+2 || waters.at(p.x,p.z)!==w ||
       boats.some(b=>Math.hypot(b.x-p.x,b.z-p.z)<5)) continue;
    const water=waters.level(w,p.x,p.z);
    const current=waters.flow(w,p.x,p.z);
    if(Math.abs(water-eye.y)>6 || current.fx || current.fz) continue;
    const group=world.built.get(chunkKey(p.x,p.z));
    if(!group) continue;
    const sample={shore:true,at(x,z) {
      if(!world.terrain.ready(x,z) || waters.at(x,z)!==w) return;
      const bed=shore.heightAt(x,z);
      const y=Number.isFinite(bed)?bed:water-.16;
      return {y,water,depth:Math.max(0,water-y)};
    }};
    // First viable station just above the waterline, with a second
    // exposed foothold behind it. Never place the feet on a guessed bed.
    for(let i=0;i<26;i++) {
      if(i%3===0) yield;
      const x=p.x+nx*i*.105,z=p.z+nz*i*.105;
      const h=shore.heightAt(x,z)-water;
      if(!(h>.006 && h<.086) || frogs.some(q=>Math.hypot(q.x-x,q.z-z)<3.5)) continue;
      const f=bank(sample,clear,x,z,nx,nz,jitter(Math.floor(x),Math.floor(z),717));
      if(!f || waters.deck(x,z,water+5)) continue;
      const landing=f.path[2];
      // The boating draught is deeper than a frog. Use the same pier
      // and weir checks after bank() has checked submersion for the frog.
      if(!waters.clear(landing.x,landing.z,w,.37,true)) continue;
      const old=previous?.find(q=>q.group===group && q.x===x && q.z===z && q.path[2].y===landing.y);
      // The short rings remain on this one plane. No polygon tests per vertex.
      const level={depth:.14,water};
      frogs.push(old??{...f,group,key:chunkKey(p.x,p.z),pool:{at:()=>level}});
      break;
    }
  }
}
