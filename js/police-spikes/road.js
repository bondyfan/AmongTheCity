import { nearestLane } from '../roadlaw.js';
import { laneAt } from '../ailane.js';
import { laneSide } from '../regions.js';
import { blockedResponse, edgeRoom } from '../emergency-lane.js';
import { roadGradeY } from '../geo.js';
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

function site(world, tr, route, i, s, car, fx, fz, lead) {
  const {e,base} = route[i], side = laneSide();
  // Keep the entire other half open. Leave room behind the strip to
  // recover before the stationary car, with its lights facing the approach.
  const half = e.road.w / 2;
  const width = Math.min(3.35, half - .24);
  const offset = Math.min(half / 2, 2.1);
  const room = edgeRoom(tr,e,1.9);
  if (room < 1.65) return;
  const at = (d,off) => laneAt(route,i,0,base+s+d,off,{});
  const p = at(0,offset), carPos = at(13,room);
  const {x,z,dx,dz} = p;
  if ((x-car.x)*fx+(z-car.z)*fz < lead*.93 || dx*fx+dz*fz < .87) return;
  if (world.terrain.ready?.(x,z) === false) return;
  const y = ground(world,e,s,p), py = ground(world,e,s+13,carPos);
  if (!Number.isFinite(y) || !Number.isFinite(py) || Math.abs(py-y) > .85) return;
  for (const d of [-22,-10,7,16]) {
    const q = at(d,offset);
    if (dx*q.dx+dz*q.dz < .985 || world.buildingAt?.(q.x,q.z)) return;
  }
  const ends = [];
  for (const sign of [-1,1]) {
    const q = at(0,offset+sign*width/2);
    const h = ground(world,e,s,q);
    if (!(Math.abs(h-y) < .065)) return;
    ends.push(h);
  }
  const parked = {x:carPos.x,y:py,z:carPos.z,heading:Math.atan2(carPos.dx,carPos.dz),len:5,wid:2};
  const strip = {x,y,z,dx,dz,side,width,heading:Math.atan2(-dx,-dz),len:2,wid:width,
    roll:Math.atan2((ends[1]-ends[0])*side,width), parked};
  const escape = at(0,-offset);
  Object.assign(escape,{y,len:6,wid:2.1,heading:strip.heading});
  if (world.buildingAt?.(parked.x,parked.z) || blockedResponse(tr,escape,escape,true) ||
      blockedResponse(tr,parked,parked,true) ||
      blockedResponse(tr,strip,strip,true)) return;
  return strip;
}

export function ahead(tr, world, car) {
  if (!tr?.edgesNear || !world?.surfaceY || !world.terrain || !Number.isFinite(car.y)) return;
  const fx = -Math.sin(car.heading), fz = -Math.cos(car.heading);
  const lane = nearestLane((x,z,fn)=>tr.edgesNear(x,z,fn),car.x,car.z,fx,fz,{},car.y,world.terrain);
  if (!lane?.aligned || !usable(lane.e) || lane.d > lane.e.road.w/2) return;
  // Allow the whole warning and an evasive manoeuvre, even on a motorway.
  const lead = Math.max(105,car.speed*6.2 + car.len/2);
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
