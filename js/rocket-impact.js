import { restoreParts } from './shot-car.js';

// Shortest distance from the blast to the oriented body, including a long
// bus or a vehicle on a different road deck. Skip remote driver's proxies
// when applying damage. The driver receives the same detonation directly.
export function hullDistance(c,x,y,z) {
  if(c.mesh?.visible===false) return Infinity;
  const dx=x-c.x,dz=z-c.z;
  const h=c.heading || 0, co=Math.cos(h),si=Math.sin(h);
  const air=c.rotorSpeed!=null || c.throttle!=null && c.airborne!=null;
  const w=c.wid ?? (air?2.45:1.9), l=c.len ?? (air?6.8:4.6);
  const dy=y-(c.y ?? c.mesh?.position.y ?? 0);
  return Math.hypot(Math.max(0,Math.abs(co*dx-si*dz)-w/2),
    Math.max(0,Math.abs(si*dx+co*dz)-l/2),
    Math.max(0,-dy,dy-(c.tallY ?? c.height ?? (air?3:l>6?3:1.72))));
}

export function blastVehicles(cars,hit,remote,onDamage) {
  const {x,y,z,r}=hit, visited=new Set();
  for (const c of cars ?? []) {
    if(c.tram || c.proxy || c.ghost || visited.has(c)) continue;
    visited.add(c);
    const d=hullDistance(c,x,y,z);
    if(!(d<r*2.2))continue;
    const k=1-d/(r*2.2);
    const air=c.rotorSpeed!=null || c.throttle!=null && c.airborne!=null;
    const away=Math.atan2(-(c.x-x),-(c.z-z));
    if(!air) {
      const rel=away-(c.heading||0);
      c.speed=(c.speed||0)+Math.cos(rel)*26*k;
      c.heading=(c.heading||0)+Math.sin(rel)*1.4*k;
      c._rammedT=Math.max(c._rammedT??0,2.6);
    }
    if(d>=r) continue;
    const hitPower=Math.min(1.2,1.52*(1-d/r));
    // The parts packet may arrive before the boom, in either order. The
    // authoritative accumulated damage comes from the firing client.
    const damage=remote ? Math.max(c.damage||0,hitPower) : Math.min(1.2,(c.damage||0)+hitPower);
    if(!air && damage>=1 && (c.damage||0)<1) {
      restoreParts(c,{damage,flatTyres:15,brokenLamps:15});
    }
    c.damage=damage;
    if(!air && !remote) onDamage?.(c);
  }
}
