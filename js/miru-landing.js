import { LAYER_Y } from './config.js';
import { roadGradeY } from './geo.js';
import { region } from './regions.js';
import { nearestSeg } from './roadsegments.js';

// At the eastern end the mapped 6 m living street continues as a 4 m
// pedestrian way. Its first paving segment is cut back by the carriageway.
// Use the two actual grade profiles and the same taper for wheels and feet.
const originX=1438, originZ=-642.5;
const length=5;
const czech=region().czech;
const near={};

function connection(city,terrain) {
  const roads=city?.chunkIndex?.get('11,-6')?.roads;
  if (!roads || !terrain) return null;
  let street, walk;
  for (const r of roads) {
    if (r.br || !r.p?.[1] || r.p[0][0]!==originX || r.p[0][1]!==originZ) continue;
    if (r.t==='living_street' && r.p[1][0]<originX) street=r;
    if (r.t==='pedestrian' && r.p[1][0]>originX) walk=r;
  }
  if (!street || !walk) return null;
  const a=roadGradeY(street,0,terrain), b=roadGradeY(walk,length,terrain);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a-b)>.6) return null;
  const dx=originX-street.p[1][0], dz=originZ-street.p[1][1], span=Math.hypot(dx,dz);
  return {walk,ux:dx/span,uz:dz/span,start:a+LAYER_Y.road,end:b+LAYER_Y.footway,
    wide:street.w*.5,narrow:walk.w*.5};
}

function blend(t) { return t*t*(3-2*t); }
function width(p,t) { return p.wide+(p.narrow-p.wide)*blend(t); }
function height(p,t) { return p.start+(p.end-p.start)*blend(t); }

export function miruLandingY(city,terrain,x,z,wheels=false) {
  if (!czech || x<1436 || x>(wheels?1515:1444) || z< (wheels?-676:-648) || z> -639) return null;
  const p=connection(city,terrain);
  if (!p) return null;
  const dx=x-originX, dz=z-originZ;
  const t=(dx*p.ux+dz*p.uz)/length;
  // The mapped walk already supports people. Keep a wheel on those
  // same setts past the join, without changing its off-road classification.
  if (wheels && t>1) {
    const station=nearestSeg(p.walk,x,z,p.narrow,near);
    if (near.d>=p.narrow) return null;
    const y=roadGradeY(p.walk,station,terrain);
    return y==null ? null : y+LAYER_Y.footway;
  }
  if (t<0 || t>1 || Math.abs(dx*p.uz-dz*p.ux)>width(p,t)) return null;
  return height(p,t);
}

export function miruLanding(sink,city,terrain,x,y,z,r,g,b) {
  if (!czech || x!==originX || z!==originZ) return false;
  const p=connection(city,terrain);
  if (!p) return false;
  p.start=y;
  const point=(t,side)=>{
    const u=side*width(p,t);
    return [originX+p.ux*t*length+p.uz*u,height(p,t),originZ+p.uz*t*length-p.ux*u];
  };
  for (let i=0;i<10;i++) {
    const a=i/10, c=(i+1)/10;
    sink.quad(...point(a,-1),...point(c,-1),...point(c,1),...point(a,1),r,g,b);
  }
  return true;
}
