import { restoreParts } from './shot-car.js';
import { kindOf } from './vehicles.js';

export const isRotor = c => c.rotorSpeed != null;
export const isJet = c => c.throttle != null && c.airborne != null;
const bottom = c => c.y ?? c.mesh?.position?.y ?? 0;
const hidden = c => !c || c.gone || c.sinking || c.mesh?.visible === false;

// Body coordinates in metres, relative to the skids / undercarriage.
// Keep the empty space below the tail and outside the cabin shootable.
const rotor = [
  [-.71,.71,.3,1.9,-1.58,.22], [-.56,.56,.45,1.74,.22,1.15],
  [-.16,.16,1.28,1.66,1.15,4.52], [-.23,.12,1.13,2.31,4.08,4.64],
  [-.13,.13,1.74,2.66,-.13,.18],
  [-.91,-.8,0,.12,-1.64,1.4], [.8,.91,0,.12,-1.64,1.4],
];
const jet = [[-.88,.88,-.75,1.2,-7,7],[-4.2,4.2,-.26,.15,.3,3.8],[-.2,.2,0,3.2,4.1,6.6]];
const patrolTail=[[-.48,.48,-.4,1.27,3,8.52],[-.28,.28,1.25,3,7.6,8.93],[-.18,.18,1.23,2.25,-.2,.2]];
const gunship=[[-1.1,1.1,-1.34,1.52,-3.93,3.5],[-2.8,2.8,-.52,.07,-.73,.64],...patrolTail];
const transport=[[-1.5,1.5,-1.4,1.31,-4.12,4],...patrolTail];
const profiles=new WeakMap();
function boxes(c, world) {
  if (c.patrolAir) return c.kind==='gunship' ? gunship : transport;
  if (isRotor(c)) return rotor;
  if (isJet(c)) return jet;
  const w=(c.wid??1.9)*.5, l=(c.len??4.6)*.5;
  const h=c.tallY ?? c.height ?? (c._tr ? 4 : c.kind && world?.vehicleHeight?.(c.kind));
  const model=c.kind && kindOf(c.kind);
  if (h || !model?.hull || model.len!==c.len) return [[-w,w,.06,h??(l>3?3:1.52),-l,l]];
  if (profiles.has(model)) return profiles.get(model);
  // Use the modelling stations for both the lower body and the narrower
  // roof. A rocket can pass just above the bonnet or a low sports car.
  const top=points=>Math.max(...points.map(p=>p[2]));
  const roof=model.green?.sts, cargo=model.cargo;
  const list=[[-w,w,.06,top(model.hull.sts),-l,l]];
  if (roof) {
    const side=w*(model.green.baseW??.9);
    list.push([-side,side,.6,top(roof),roof[0][0],roof.at(-1)[0]]);
  }
  if (cargo) list.push([-cargo.w/2,cargo.w/2,cargo.y,cargo.y+cargo.h,cargo.z-cargo.l/2,cargo.z+cargo.l/2]);
  profiles.set(model,list);
  return list;
}

function bodyPoint(c,x,y,z) {
  const co=Math.cos(c.heading||0), si=Math.sin(c.heading||0);
  const a=co*x-si*z, b=si*x+co*z;
  if (!isRotor(c) && !isJet(c)) return [a,y,b];
  const p=c.pitch||0, r=c.roll||0, v=Math.cos(p)*y+Math.sin(p)*b;
  return [a*Math.cos(r)+v*Math.sin(r), v*Math.cos(r)-a*Math.sin(r), b*Math.cos(p)-y*Math.sin(p)];
}

// Clip the segment in the moving target's frame. The first frame uses
// velocity, then the actual poses (also for a side-slipping peer). Do not
// sweep across a respawn, even if the same mesh was recycled.
export function sweepVehicles(cars,from,to,owner,previous,dt,world) {
  let first=null;
  for (const c of cars??[]) {
    if (hidden(c) || c===owner) continue;
    const reach=10+Math.abs(c.len??0)+dt*(isJet(c)?450:110);
    if (Math.abs(to.x-c.x)>reach+Math.abs(to.x-from.x) ||
        Math.abs(to.z-c.z)>reach+Math.abs(to.z-from.z)) continue;
    const y=bottom(c), prev=previous?.get(c);
    const tracked=prev && Math.hypot(c.x-prev.x,y-prev.y,c.z-prev.z)<1+dt*(isJet(c)?470:120);
    const h=c.heading||0, speed=c.speed||0;
    const dx=tracked ? c.x-prev.x : dt*(c.vx ?? -Math.sin(h)*speed);
    const dz=tracked ? c.z-prev.z : dt*(c.vz ?? -Math.cos(h)*speed);
    const dy=tracked ? y-prev.y : dt*(c.vy||0);
    const start=bodyPoint(c,from.x-c.x+dx,from.y-y+dy,from.z-c.z+dz);
    const end=bodyPoint(c,to.x-c.x,to.y-y,to.z-c.z);
    for (const box of boxes(c,world)) {
      let lo=0, hi=first?.t??1;
      for (let i=0;i<3;i++) {
        const a=box[2*i]-.075-start[i], b=box[2*i+1]+.075-start[i], v=end[i]-start[i];
        if (Math.abs(v)<1e-8) {
          if (a>0 || b<0) { hi=-1; break; }
        } else {
          lo=Math.max(lo,Math.min(a/v,b/v));
          hi=Math.min(hi,Math.max(a/v,b/v));
        }
      }
      if (lo<=hi) first={t:lo,vehicle:c};
    }
  }
  return first;
}

export function hullDistance(c,x,y,z,world) {
  if (hidden(c)) return Infinity;
  const [a,b,d]=bodyPoint(c,x-c.x,y-bottom(c),z-c.z);
  let min=Infinity;
  for (const [left,right,low,high,front,back] of boxes(c,world))
    min=Math.min(min,Math.hypot(Math.max(0,left-a,a-right),Math.max(0,low-b,b-high),Math.max(0,front-d,d-back)));
  return min;
}

function sheltered(world,hit,c) {
  if (!world) return false;
  const dx=c.x-hit.x, dy=bottom(c)+.9-hit.y, dz=c.z-hit.z;
  const length=Math.hypot(dx,dy,dz);
  if (length<.2) return false;
  const dir={x:dx/length,y:dy/length,z:dz/length};
  if (world.interiors?.traceImpact?.(hit,dir,length)) return true;
  for (let t=.1;t<length;t+=.28) {
    const x=hit.x+dir.x*t, y=hit.y+dir.y*t, z=hit.z+dir.z*t;
    if (world.buildingHitAt?.(x,y,z,true) || world.solidAt?.(x,y,z,true) || y<world.heightAt?.(x,z)-.05) return true;
  }
  return false;
}

export function disableVehicle(c) {
  if (!isRotor(c) && !isJet(c)) {
    c.ignition='off';
    c.ctl=null;
    restoreParts(c,{damage:1.2,flatTyres:c._tr?1023:15,brokenLamps:31});
  }
  c.damage=1.2;
}

// Shoulder and reticle are offset. Give shotPath the same aircraft geometry
// as the live sweep, including for a sight line under the tail boom.
function sight(c,o,d,limit) {
  const end={x:o.x+d.x*limit,y:o.y+d.y*limit,z:o.z+d.z*limit};
  const hit=sweepVehicles([c],o,end,null,null,0);
  return hit ? {distance:hit.t*limit} : null;
}

export function rocketTargets(out,game,helis,fighters,ghosts,patrol,wrecks) {
  if (game.car && !out.includes(game.car)) out.push(game.car);
  function add(c) {
    if (hidden(c)) return;
    if (c.mesh) c.mesh.userData.traceCar=sight;
    out.push(c);
  }
  helis.forEach(add);
  fighters.forEach(add);
  ghosts?.eachHeli(add);
  patrol?.units.forEach(add);
  wrecks?.forEach(add);
  return out;
}

export function blastVehicles(cars,hit,remote,onDamage,opts={}) {
  // RoomChanges carries the actual victims. A peer can have moved a dozen
  // metres before 'boom' arrives, or even be driving a different machine.
  if (remote) return false;
  let damaged=false;
  const {x,y,z,r}=hit, visited=new Set();
  for (const c of cars??[]) {
    if (hidden(c) || c.tram || c===opts.owner || visited.has(c)) continue;
    visited.add(c);
    const direct=c===opts.vehicle;
    if (!direct && (Math.abs(c.x-x)>r*2+18 || Math.abs(c.z-z)>r*2+18)) continue;
    const d=direct ? 0 : hullDistance(c,x,y,z,opts.world);
    if (d>=r*1.6 || (!direct && sheltered(opts.world,hit,c))) continue;
    const air=isRotor(c)||isJet(c);
    if (!air && !c.proxy && !(c.damage>=1)) {
      const rel=Math.atan2(x-c.x,z-c.z)-(c.heading||0);
      const impulse=8*(1-d/(r*1.6))**2;
      c.speed=(c.speed||0)+Math.cos(rel)*impulse;
      if (!direct || c.ai || c.pursuit || Math.abs(c.speed)>1)
        c.heading=(c.heading||0)+Math.sin(rel)*impulse*.026;
      c._rammedT=Math.max(c._rammedT??0,2.6);
    }
    if (d>=r || c.rocketWreck) continue;
    const before=c.damage||0;
    const damage=direct ? 1.2 : before+.82*(1-d/r)**2;
    if (damage>=1) {
      disableVehicle(c);
      opts.wrecks?.ignite(c,direct);
    } else c.damage=damage;
    if (c.damage>before) damaged=true;
    if (!air) onDamage?.(c);
  }
  return damaged;
}
