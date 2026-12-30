import { nearestLane } from '../roadlaw.js';
import { laneAt } from '../ailane.js';
import { laneSide } from '../regions.js';
import { blockedResponse, edgeRoom } from '../emergency-lane.js';
import { roadGradeY } from '../geo.js';
import { barrierCollide } from '../mwsolid.js';
import { laneLayout } from '../lanes.js';
import { LAYER_Y } from '../config.js';

const usable = e => e?.cum && e.speed >= 9 && e.road?.w >= 6 && !e.road.br &&
  !e.road.rb && !e.road.tunnel && !e.road._serviceLoop && e.mw !== 2;

// Only follow a connected continuation. A parallel street, another level
// or a turn chosen from the driver's navigation is not a prediction.
function continuation(e) {
  let best, score = .92;
  for (const next of e.b.out) {
    if (next === e.twin || !usable(next)) continue;
    const dot = e.ldx * next.fdx + e.ldz * next.fdz;
    if (dot > score) { best = next; score = dot; }
  }
  return best;
}

function ground(world, e, s, p) {
  const grade = roadGradeY(e.road, e.off0 + e.offSign * s, world.terrain);
  const own = (grade ?? world.terrain.heightAt(p.x,p.z)) + LAYER_Y.road;
  const surface = world.surfaceY(p.x,p.z,own);
  if (surface.road && Math.abs(surface.y-own) < .35) return surface.y;
}

// Walk a single paved ribbon. On a divided motorway the drawn asphalt
// can overlap the central barrier. Clip to its actual face at this level.
export function roadEnd(world,p,y,sign,half,collide = barrierCollide) {
  const pos = {}, opts = {y};
  function blocked(d) {
    pos.x = p.x-sign*p.dz*d;
    pos.z = p.z+sign*p.dx*d;
    return collide(world,pos,.06,opts);
  }
  for (let d=0; d<half+.14; d+=.14) {
    if (!blocked(Math.min(d,half))) continue;
    let a = Math.max(0,d-.14), b = Math.min(d,half);
    for (let k=0;k<6;k++) {
      const m = (a+b)/2;
      if (blocked(m)) b=m; else a=m;
    }
    return a;
  }
  return half;
}

function site(world, tr, route, i, s, car, fx, fz, lead) {
  const {e,base} = route[i], side = laneSide();
  const lanes = laneLayout(e.road);
  const half = lanes?.ribbonHalf ?? e.road.w/2;
  const room = edgeRoom(tr,e,1.9);
  if (room < 1.65) return;
  const at = (d,off) => laneAt(route,i,0,base+s+d,off,{});
  const p = at(0,0), carPos = at(13,room);
  const {x,z,dx,dz} = p;
  if ((x-car.x)*fx+(z-car.z)*fz < lead*.93 || dx*fx+dz*fz < .87) return;
  if (world.terrain.ready?.(x,z) === false) return;
  const y = ground(world,e,s,p), py = ground(world,e,s+13,carPos);
  if (!Number.isFinite(y) || !Number.isFinite(py) || Math.abs(py-y) > .85) return;
  for (const d of [-22,-10,7,16]) {
    const q = at(d,0);
    if (dx*q.dx+dz*q.dz < .985 || world.buildingAt?.(q.x,q.z)) return;
  }
  const left = lanes ? roadEnd(world,p,y,-1,half) : half;
  const right = lanes ? roadEnd(world,p,y,1,half) : half;
  if (lanes && (left < -lanes.edgeL || right < lanes.edgeR)) return;
  const width = left+right, mid = (right-left)/2;
  const across = d => ({x:x-dz*d,z:z+dx*d});
  const height = d => ground(world,e,s,across(d));
  // The pavement step is outside the road. Sample just inside both edges.
  const lo = height(-left+.015), hi = height(right-.015);
  const slope = (hi-lo)/(width-.03);
  if (!(Math.abs(slope)<.1)) return;
  const centre = (hi+lo)/2;
  for (let d=-left+.3;d<right;d+=.55) {
    const q = across(d);
    if (world.buildingAt?.(q.x,q.z) ||
        !(Math.abs(height(d)-centre-slope*(d-mid))<.035)) return;
  }
  const parked = {x:carPos.x,y:py,z:carPos.z,heading:Math.atan2(carPos.dx,carPos.dz),len:5,wid:2};
  const strip = {...across(mid),y:centre,dx,dz,side,width,heading:Math.atan2(-dx,-dz),
    len:2,wid:width,roll:Math.atan(slope),parked};
  if (world.buildingAt?.(parked.x,parked.z) || blockedResponse(tr,parked,parked,true) ||
      blockedResponse(tr,strip,strip,true)) return;
  return strip;
}

export function ahead(tr, world, car) {
  if (!tr?.edgesNear || !world?.surfaceY || !world.terrain || !Number.isFinite(car.y)) return;
  const fx = -Math.sin(car.heading), fz = -Math.cos(car.heading);
  const lane = nearestLane((x,z,fn)=>tr.edgesNear(x,z,fn),car.x,car.z,fx,fz,{},car.y,world.terrain);
  if (!lane?.aligned || !usable(lane.e) || lane.d > lane.e.road.w/2) return;
  // Allow the whole warning and an evasive manoeuvre, even on a motorway.
  const lead = Math.max(105,car.speed*6.8 + car.len/2, car.speed*2 + car.speed**2/16 + car.len/2);
  const route = [];
  let e = lane.e, base = -lane.s;
  for (let i=0; i<14 && e && base < lead+90; i++) {
    route.push({e,base});
    // Stay clear of junctions, signal stop lines and the ends of the graph.
    for (let s=Math.max(24,lead-base); s<=e.len-28 && base+s<=lead+90; s+=18) {
      const spot = site(world,tr,route,i,s,car,fx,fz,lead);
      if (spot) return spot;
    }
    base += e.len;
    e = continuation(e);
  }
}
