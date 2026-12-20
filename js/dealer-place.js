import { CHUNK, WALK, INTERIOR } from './config.js';
import { hullContains } from './carhull.js';
import { footprintClear } from './parkspot.js';
import { lotStalls } from './parkinglots.js';

// Use the already streamed neighbourhood, with a separate hard bound for
// long ways whose other vertices can be kilometres outside their first cell.
export const CALL_LIMIT = 5000;
const SEARCH = 185;
export const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
export function offset(p, side, rear) {
  const c = Math.cos(p.h), s = Math.sin(p.h);
  return { x:p.x + c*side + s*rear, z:p.z - s*side + c*rear };
}
export const counter = p => offset(p, 0, 3.2);
const floor = (w,p) => w.walkY(p.x,p.z);

function spaces(city, origin) {
  const seen = new Set(), options = [];
  function add(p, name, extra) {
    const d = distance(p, origin);
    if (d >= 24 && d < SEARCH)
      options.push({x:p.x,z:p.z,h:p.h,name,score:Math.abs(d-68)+extra});
  }
  for (let i=-2; i<=2; i++) for (let j=-2; j<=2; j++) {
    const cell = city.chunkIndex.get((Math.floor(origin.x/CHUNK)+i)+','+(Math.floor(origin.z/CHUNK)+j));
    if (!cell) continue;
    for (const lot of cell.paved ?? []) {
      if (lot.t !== 'parking' || !lot.o?.length || seen.has(lot)) continue;
      seen.add(lot);
      for (const st of lotStalls(lot)) if (!st.car) add(st, lot.n ? 'Parkoviště · '+lot.n : 'Parkoviště', 0);
    }
    for (const r of cell.roads ?? []) {
      if (seen.has(r) || !r.d || r.br || r.tu || !r.p || /motorway|trunk|primary/.test(r.t)) continue;
      seen.add(r);
      for (let k=1; k<r.p.length; k++) {
        const [ax,az] = r.p[k-1], dx = r.p[k][0]-ax, dz = r.p[k][1]-az;
        const len = Math.hypot(dx,dz);
        if (len < 9) continue;
        const at = ((origin.x-ax)*dx+(origin.z-az)*dz)/len;
        const h = Math.atan2(-dx,-dz);
        for (let u=Math.max(4.5,at-SEARCH); u<=Math.min(len-4.5,at+SEARCH); u+=14) {
          const p = {x:ax+dx*u/len, z:az+dz*u/len, h};
          for (const sign of [-1,1]) add({...offset(p,sign*((r.w || 6)/2+1.65),0),h},
            r.n ? r.n : 'U krajnice', r.n ? 12 : 26);
        }
      }
    }
  }
  // An open clearing can also work in the countryside without a mapped lot.
  for (const d of [52,32,85]) for (let j=0; j<16; j++) {
    const h = Math.PI*j/8;
    add({...offset({...origin,h},0,-d),h}, 'Volné prostranství', 160);
  }
  return options.sort((a,b) => a.score-b.score);
}

function blocked(w,p,y,r = WALK.radius) {
  return w.collide({...p},r,{interior:true,yLo:y+INTERIOR.stepUp-.06,yHi:y+INTERIOR.headroom,aboveY:y+.3});
}

// Sample the walker's actual collision band. Include the approach, not just
// the parking bay. A wall, bank, railway fence or a different floor vetoes it.
export function walkClear(w, a, b, cars = []) {
  const n = Math.ceil(distance(a,b)/.55);
  let y = floor(w,a);
  for (let i=1; i<=n; i++) {
    const p = {x:a.x+(b.x-a.x)*i/n,z:a.z+(b.z-a.z)*i/n};
    if (cars.some(c => Math.abs(c.x-p.x)<12 && Math.abs(c.z-p.z)<12 &&
        hullContains(c,p.x,p.z,WALK.radius))) return false;
    const next = floor(w,p);
    if (!Number.isFinite(next) || Math.abs(next-y) > INTERIOR.stepUp || blocked(w,p,next)) return false;
    y = next;
  }
  return true;
}

export function findMeeting(world, origin, cars, skip = null) {
  if (!world?.city?.chunkIndex || !Number.isFinite(origin.x+origin.z)) return null;
  const nearby = cars.filter(c => distance(c,origin)<SEARCH+20);
  for (const p of spaces(world.city,origin)) {
    if (skip && distance(p,skip)<8) continue;
    if (nearby.some(c => distance(c,p)<(c.len || 4.5)/2+3.45)) continue;
    if (!footprintClear(world.city,p.x,p.z,p.h,4.9,2.1,{rails:true,paths:false})) continue;
    // Face the boot towards the caller. Try the other direction where a
    // building leaves room for the car but not the customer.
    if (distance(counter(p),origin)>distance(p,origin)) p.h+=Math.PI;
    for (let i=0; i<2; i++, p.h+=Math.PI) {
      const door = counter(p), d = distance(door,origin);
      if (d>distance(p,origin)+.4 || d>CALL_LIMIT || distance(p,origin)>CALL_LIMIT) continue;
      const back = offset(p,0,3.05);
      if (!footprintClear(world.city,back.x,back.z,p.h,2.5,3.4,{rails:true,lanes:false})) continue;
      const y = floor(world,p);
      if (!Number.isFinite(y) || (world.terrain?.ready && !world.terrain.ready(p.x,p.z))) continue;
      const probes = [[0,-1.6],[0,0],[0,1.6],[-1.16,2.5],[1.16,2.5],[0,3.5]];
      if (probes.some(([x,z]) => {
        const q = offset(p,x,z);
        return Math.abs(floor(world,q)-y)>.23 || blocked(world,q,y,z<2 ? 1 : .52);
      })) continue;
      // A caller following the arrow must reach the boot before meeting
      // the nose of the newly parked van or a car outside the local hull set.
      const hull = {...p,heading:p.h,len:4.76,wid:1.94};
      if (!walkClear(world,origin,door,[hull,...nearby])) continue;
      return {x:p.x,z:p.z,y,h:p.h,name:p.name,door,d};
    }
  }
  return null;
}
