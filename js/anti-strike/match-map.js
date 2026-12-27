// Courtyard of the Sun. One plan for art, collision, sight lines and radar.
// +z is south. Both team entrances are real passages in the perimeter.
import { paths, solid, stagingSolids, canEnter, openLane, gateX } from './match-route.js';
export { bases } from './match-route.js';
export const sites = [
  { x: 25, z: -6, name: 'A', label: 'Tržiště' },
  { x: -25, z: 7, name: 'B', label: 'Lázně' },
];
export const blocks = [];
function block(x,z,w,d,h,kind='house') {
  blocks.push({...solid(x,z,w,d,h),kind});
}
for (const s of [-1,1]) {
  block(37*s,0,2,74,8);
  const x = s*7;
  block((x-2.4-36)/2,36*s,36+x-2.4,2,6);
  block((x+2.4+36)/2,36*s,36-x-2.4,2,6);
  for (const edge of [-1,1]) block(x+edge*2.9,s*38,1,6,5,'portal');
  block(1*s,19*s,22,6,7);
  block(-23*s,23*s,13,9,10);
  block(22*s,21*s,10,14,9);
  block(13*s,6*s,5,11,6);
  block(-10*s,6*s,5,8,10);
  block(32*s,4*s,8,8,8);
  block(20*s,6*s,3,8,4);
  block(-16*s,14*s,3,3,2.1,'crate');
  block(5*s,12*s,3,2,1.35,'crate');
  block(29*s,10*s,3,2,1.25,'crate');
  block(-30*s,15*s,2,3,1.75,'crate');
  block(-4*s,4*s,2.3,1.8,1.88,'crate');
  block(18*s,-11*s,3,3,2.4,'crate');
  block(5*s,-27*s,2,2,1.35,'crate');
  block(31*s,-9*s,2,2,1.3,'planter');
  block(24*s,-31*s,2,2,1.3,'planter');
  block(-11*s,1*s,2,2,1.3,'planter');
}
block(0,0,4.2,4.2,1.24,'fountain');
block(-28,3,3,3,1.4,'crate');
block(21,-3,2,3,1.95,'crate');
block(-21,11,3,1.8,1,'crate');
block(25,-12,3,2,1.4,'crate');

const shutters=paths.map(r=>r.shutter);
const arena=[...blocks,...shutters];
const approach=[...blocks,...stagingSolids];
const inside=(b,x,z)=>x>b.x0-.34 && x<b.x1+.34 && z>b.z0-.34 && z<b.z1+.34;
export function free(x,z) {
  return Math.abs(x)<36.5 && Math.abs(z)<41 && !arena.some(b=>inside(b,x,z));
}
function stagingFree(g,p,x,z) {
  if (x<=-55 || x>=36.5 || Math.abs(z)>=47 || approach.some(b=>inside(b,x,z))) return false;
  // A ticket reserves a place on crossing. The scanner locks behind its
  // holder, while remaining available to later members of an incomplete team.
  if (p.team==null) {
    if (x>p.x && x>gateX-.4 && !canEnter(g,Number(z>0))) return false;
  } else if (x<gateX) return false;
  return !paths.some((r,i)=>inside(r.shutter,x,z) && !openLane(g,i));
}
export function move(p,dx,dz,staging) {
  const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.25));
  const clear=staging ? (x,z)=>stagingFree(staging,p,x,z) : free;
  for (let n=0; n<count; n++) {
    if (clear(p.x+dx/count,p.z)) p.x+=dx/count;
    if (clear(p.x,p.z+dz/count)) p.z+=dz/count;
  }
}
function box(o,d,limit,x0,x1,z0,z1,h,foot=0) {
  let a = 0, b = limit;
  function slab(p,v,lo,hi) {
    if (Math.abs(v)<1e-8) return p>=lo && p<=hi;
    const u=(lo-p)/v, w=(hi-p)/v;
    a=Math.max(a,Math.min(u,w));
    b=Math.min(b,Math.max(u,w));
    return a<=b;
  }
  return slab(o.x,d.x,x0,x1) && slab(o.z,d.z,z0,z1) && slab(o.y,d.y,foot,h) ? a : limit;
}
export function cover(o,d,limit) {
  if (d.y<0) limit=Math.min(limit,-o.y/d.y);
  for (const b of arena) limit=box(o,d,limit,b.x0,b.x1,b.z0,b.z1,b.h);
  return limit;
}
export function ray(p,players,yaw,pitch,range) {
  const o = {x:p.x,y:1.55,z:p.z};
  const d = {x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)};
  let distance=cover(o,d,range), victim, head=false;
  for (const q of players) {
    if (q===p || q.hp<=0) continue;
    for (const isHead of [false,true]) {
      const r=isHead ? .155 : .32;
      const t=box(o,d,distance,q.x-r,q.x+r,q.z-r,q.z+r,isHead?1.77:1.47,isHead?1.47:0);
      if (t<distance) {distance=t; victim=q; head=isHead;}
    }
  }
  const end = [o.x+d.x*distance,o.y+d.y*distance,o.z+d.z*distance];
  return {end,victim,head,distance};
}
