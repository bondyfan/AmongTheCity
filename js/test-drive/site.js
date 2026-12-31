import { LAYER_Y } from '../config.js';
import { SITE, GATE, WIDTH, FINISH, grade, exitLane, makeCourse, atSite } from './course.js';

export const roof = { x:-126, z:-203, w:152, d:19 };
export const stand = { x:-117, z:-276, w:142, d:22 };
export const tower = { x:-29, z:-204, w:15, d:17 };

export function sitePlan(terrain) {
  const course=makeCourse(), walls=[], rails=[], sample={};
  const height=(x,z)=>(terrain ? terrain.heightAt(SITE.x+x,SITE.z+z) : grade(x,z))+LAYER_Y.road;
  const wall=(x,z,w,d,h=2)=>walls.push({x,z,rx:w/2,rz:d/2,h});
  for(const side of [-1,1]) {
    wall(GATE+8*side,-319,1,1,7);
    wall(FINISH.x,-242+side*11,1.3,1.3,8);
  }
  for(const {x,z,w,d} of [roof,stand,tower])wall(x,z,w,d,12);
  wall(-112,-229.5,220,1,1.25);
  wall(-110,-255,205,1,1.25);
  for(const {s,side} of course.bends) {
    const at=i=>course.point(s+i,-side*23.5);
    for(let i=-56;i<56;i+=8) {
      const a=at(i),b=at(i+8),dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      rails.push({x:(a.x+b.x)/2,z:(a.z+b.z)/2,len,dx:dx/len,dz:dz/len});
    }
  }
  function covers(x,z) {
    return atSite(x,z,3) || exitLane(x-SITE.x,z-SITE.z);
  }
  function contact(x,z,track,out) {
    const a=x-SITE.x,b=z-SITE.z;
    course.project(a,b,sample);
    const pit=a>-292 && a<126 && b>=-242 && b<=-192;
    const lane=exitLane(a,b);
    const shoulder=sample.distance-WIDTH;
    const gravel=shoulder>5 && shoulder<=12 && sample.side*sample.turn<-.003;
    const runoff=Math.abs(sample.turn)>.003 && shoulder<=(sample.side*sample.turn<0?5:3);
    const lift=lane || pit || shoulder<=1 ? 0 : gravel ? -.065 : runoff ? -.02 : LAYER_Y.green-LAYER_Y.road;
    out.y=height(a,b)+lift;
    out.road=sample.distance<=WIDTH+1 || lane || pit;
    if(track) Object.assign(track,{x,z,y:out.y,span:null,station:0,loose:out.road?0:1,
      gravel});
    return out;
  }
  function collide(pos,r,opts) {
    const y=opts?.y ?? opts?.yLo;
    let hit=false;
    for(const w of walls) {
      const dx=pos.x-SITE.x-w.x,dz=pos.z-SITE.z-w.z;
      const px=w.rx+r-Math.abs(dx),pz=w.rz+r-Math.abs(dz);
      if(px<=0 || pz<=0 || y>height(pos.x-SITE.x,pos.z-SITE.z)+w.h+.25) continue;
      if(px<pz) pos.x+=dx<0?-px:px;
      else pos.z+=dz<0?-pz:pz;
      hit=true;
    }
    for(const rail of rails) {
      const x=pos.x-SITE.x-rail.x,z=pos.z-SITE.z-rail.z;
      if(Math.abs(x)>rail.len*.5+r+.6 || Math.abs(z)>rail.len*.5+r+.6)continue;
      const t=Math.max(-rail.len/2,Math.min(rail.len/2,x*rail.dx+z*rail.dz));
      const dx=x-t*rail.dx,dz=z-t*rail.dz,d=Math.hypot(dx,dz);
      if(d>=r+.55 || d===0 || y>height(rail.x,rail.z)+1.55)continue;
      pos.x+=dx*((r+.55)/d-1);
      pos.z+=dz*((r+.55)/d-1);
      hit=true;
    }
    return hit;
  }
  return {course,walls,rails,covers,height,contact,collide};
}
