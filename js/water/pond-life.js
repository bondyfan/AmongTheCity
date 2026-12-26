import { CHUNK } from '../config.js';
import { chunkKey } from '../geo.js';
import { pond } from './wetland-sites.js';

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const between = (lo,hi) => lo+(hi-lo)*Math.random();
const pick = points => points[Math.floor(Math.random()*points.length)];

// Use the boating survey, including island banks and the current, even with
// the reed renderer disabled. Do not query long coastlines on dry ground.
export function pondSites(waters,pos,y) {
  const {world} = waters, {terrain,city} = world;
  if (waters.sea || !terrain.ready(pos.x,pos.z)) return;
  const reach=24;
  let near=false;
  for (let i=Math.floor((pos.x-reach)/CHUNK); i<=Math.floor((pos.x+reach)/CHUNK); i++)
    for (let j=Math.floor((pos.z-reach)/CHUNK); j<=Math.floor((pos.z+reach)/CHUNK); j++)
      if (city.chunkIndex.get(i+','+j)?.water?.some(pond)) near=true;
  if (!near) return;
  const bank=waters.bank(pos.x,pos.z,reach);
  if (!bank) return;
  const {x,z,nx,nz,w}=bank;
  if (!pond(w)) return;
  const current=waters.flow(w,x+nx*1.6,z+nz*1.6);
  if (current.fx || current.fz) return;
  const level=waters.level(w,x,z);
  if (Math.abs(level-y)>5 || waters.deck(x,z,level+6)) return;
  const edge=[], open=[];
  // Sample the tangent in both directions. Project the caller back to
  // the actual reed margin on bends. Keep the centre of a rise in water.
  for (const along of [0,-5,5,-11,11,-17,17]) {
    const at = d => ({x:x+nx*d-nz*along,z:z+nz*d+nx*along});
    const wet = p => waters.at(p.x,p.z)===w;
    let a=-6,b=6;
    if (wet(at(a)) || !wet(at(b))) continue;
    for (let i=0;i<5;i++) {
      const m=(a+b)*.5;
      if (wet(at(m))) b=m; else a=m;
    }
    const rim=at(b+.35);
    if (!wet(rim) || waters.deck(rim.x,rim.z,level+6)) continue;
    edge.push(rim);
    for (const d of [4,8,13]) {
      const p=at(b+d);
      if (distance(p,pos)>23 || !terrain.ready(p.x,p.z) || !waters.clear(p.x,p.z,w,2) ||
          waters.deck(p.x,p.z,level+6)) continue;
      if (world.built && !world.built.has(chunkKey(p.x,p.z))) continue;
      open.push(p);
    }
  }
  if (edge.length) return {w,edge,open};
}

// One local event drives the water normal, ballistic spray and stereo cue.
// The simulation also runs with the volume turned all the way down.
export class PondLife {
  step(play,dt,climate) {
    const {p,waters,fx}=play, pos=p.pos;
    this.rise=null;
    if (climate.bare || climate.snow>.1 || climate.flakes>.1 || play.active || p.inCar) {
      this.origin=this.sites=null;
      return;
    }
    if (!this.origin || (this.scan-=dt)<=0 || distance(pos,this.origin)>6 || Math.abs(p.y-this.origin.y)>3) {
      const previous=this.sites;
      this.scan=4;
      this.origin={x:pos.x,y:p.y,z:pos.z};
      this.sites=pondSites(waters,pos,p.y);
      if (!previous || previous.w!==this.sites?.w) this.wait=between(5,14);
    }
    const sites=this.sites;
    if (!sites?.open.length || climate.rain>.64 || fx.age<2.4 || (this.wait-=dt)>0) return;
    const point=pick(sites.open.filter(q=>{
      const d=distance(pos,q);
      return d>=3 && d<21 && !play.boats.some(b=>distance(b,q)<5);
    }));
    this.wait=between(3,6);
    if (!point || waters.at(point.x,point.z)!==sites.w) return;
    const {x,z}=point;
    const strong=Math.random()<.54;
    this.rise={point,strong};
    this.wait=between(17,44);
    fx.burst(x,waters.level(sites.w,x,z),z,strong ? .28 : .15,true,false);
  }
}
