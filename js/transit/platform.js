import { CHUNK } from '../config.js';
import { SITE, stopBay, stopSpot } from '../crowdsites.js';
import { propFacing, SEAT_H } from '../furniture.js';
import { layout } from '../stop-shelters/model.js';
import { stops as forecourt } from '../pardubice-square.js';
import { doorsOf } from '../transitbody.js';

export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
export const platformKey = s => Math.round(s.x*10)+','+Math.round(s.z*10);

// Route calls can have a platform position without a separate bus_stop POI.
export function platform(peds, stop) {
  const {x,z}=stop;
  const site=peds.sites.has(SITE.STOP,x,z,.1);
  if (site && !site.tram) return site;
  const road=peds.drive.nearest(x,z,30,true) ?? peds.drive.nearest(x,z);
  return {x,z,spot:stopSpot(x,z,road,stopBay(x,z,road))};
}

function clear(peds,x,z,bench=false) {
  if (peds.drive.on(x,z,0,.25) || peds.drive.layby(x,z,0,.25,{}) || peds._inBuilding(x,z)) return false;
  // Probe at placement and at the ends of strides, never every frame.
  // A bench is itself a solid. Probe the open space in front of it.
  const world=peds.busPassengers?.world;
  if (bench || !world?.collide) return true;
  const y=peds._gy(x,z);
  return !world.collide({x,z},.31,{interior:true,aboveY:y+.3,yLo:y+.14,yHi:y+1.78});
}

// Only seats built into the shelter. Street benches have their own reservations
// in Pedestrians. Read the same open face and slats the street mesh used.
function shelterSeat(peds,spot,free) {
  // On a long stand the pole is near the nose while the roof covers the rear.
  const reach=16;
  let best=reach, seat;
  function consider(x,z,fx,fz,height,forward) {
    if (fx*spot.fx+fz*spot.fz<.48) return;
    const d=Math.hypot(x-spot.x,z-spot.z);
    if (d>=best || !free(x,z) || !clear(peds,x,z,true) || !clear(peds,x+fx*forward,z+fz*forward)) return;
    if (peds.drive.crossSeg(x,z,spot.x,spot.z,0,[]).length) return;
    // Leave through the open side before turning along the pavement.
    seat={x:x+.09*fx,z:z+.09*fz,fx,fz,height,
      front:{x:x+fx*forward,z:z+fz*forward}};
    best=d;
  }
  for (let i=Math.floor((spot.x-reach)/CHUNK); i<=Math.floor((spot.x+reach)/CHUNK); i++) {
    for (let j=Math.floor((spot.z-reach)/CHUNK); j<=Math.floor((spot.z+reach)/CHUNK); j++) {
      const c=peds.city.chunkIndex?.get(i+','+j);
      if (!c) continue;
      for (const b of c.buildings ?? []) {
        const s=b._stopShelter;
        if (s && distance(s,spot)<s.w/2+reach) {
          const {x,z,nx,nz}=s;
          for (const {u,v} of layout(s).benches)
            consider(x+nz*u+nx*v,z-nx*u+nz*v,nx,nz,.52,1.35);
        } else if (forecourt[b._pernerShelter]?.at) {
          const [x,z]=forecourt[b._pernerShelter].at;
          for (const u of [-2.1,2.1]) consider(x-u-.009,z+.5-.018*u,.018,-1,.67,1.55);
        }
      }
      for (const f of c.furniture ?? []) {
        if (f.k!=='shelter') continue;
        const h=propFacing(c,f);
        consider(...f.p[0].slice(0,2),Math.sin(h),Math.cos(h),SEAT_H,1.3);
      }
    }
  }
  return seat;
}

export function waitingPlace(peds,site,trySeat,people) {
  const sp=site.spot;
  const free=(x,z)=>{
    for (const p of people) {
      if (p.state==='ride') continue;
      if (Math.hypot(x-p.x,z-p.z)<.87 || (p.place && Math.hypot(x-p.place.x,z-p.place.z)<.87)) return false;
    }
    return true;
  };
  if (trySeat) {
    const seat=shelterSeat(peds,sp,free);
    if (seat) return seat;
  }
  // Start one step behind the pole, spread the rest along the same kerb.
  for (const offset of [-1.25,1.15,-2.36,2.36,0]) {
    const x=sp.x+sp.fz*offset, z=sp.z-sp.fx*offset;
    if (!free(x,z) || !clear(peds,x,z) || Math.hypot(site.x-x,site.z-z)<.58) continue;
    return {x,z,fx:sp.fx,fz:sp.fz};
  }
  return null;
}

// Vehicle coordinates: +x on the kerb, -z at the nose. Follow the actual
// interpolated hull, including any lane offset the traffic applied in the bay.
export function door(car,which,outside=0) {
  const u=car.wid/2+outside, v=doorsOf(car)[which]-car.len/2;
  const c=Math.cos(car.heading), s=Math.sin(car.heading);
  return {x:car.x+c*u+s*v,z:car.z-s*u+c*v,dx:c,dz:-s};
}

// Leave straight out of the middle door, then turn down the footway. The
// stop pole can be a whole bus length ahead, even at the opposite end of a bay.
export function landing(peds,car,stop) {
  const at=door(car,'mid'), sp=platform(peds,stop).spot;
  const gap=(sp.x-at.x)*at.dx+(sp.z-at.z)*at.dz;
  for (let d=Math.min(5,Math.max(1.35,gap));d<8;d+=.45) {
    const x=at.x+d*at.dx, z=at.z+d*at.dz;
    if (clear(peds,x,z)) return {x,z};
  }
  return null;
}

export function onward(peds,p) {
  // Probe a short stretch at a time so a bend, corner or wall ends a walk
  // on the pavement, never in the lane beside the next bus.
  const h=p.direction;
  for (const a of [0,.38,-.38,.8,-.8,1.35,-1.35]) {
    const dx=-Math.sin(h+a), dz=-Math.cos(h+a);
    let ok=true;
    for (let d=.5;d<=2;d+=.5) if (!clear(peds,p.x+d*dx,p.z+d*dz)) { ok=false; break; }
    if (ok) {
      p.direction=h+a;
      return {x:p.x+2*dx,z:p.z+2*dz};
    }
  }
  return null;
}
