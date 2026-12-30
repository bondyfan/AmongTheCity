import { projectEdge } from './roadlaw.js';
import { approach, canFollow, hospitalRoute } from './rescue-route.js';

// Pick a through street by the listener. Prefer a wide road heading towards
// the hospital, leaving some variation between two equally good streets.
const usable = e => e?.pts?.length >= 2 && e.cum && e.b && e.speed >= 8 &&
  !e.cul && !e.mw && e.road?.t !== 'service' && canFollow(null,e);

export function passingRoute(traffic, point, hospital, seed, canStart) {
  const {x,z} = point, hx = hospital.x-x, hz = hospital.z-z;
  const range = Math.hypot(hx,hz) || 1;
  const nearby = [], seen = new Set();
  function offer(e) {
    if (seen.has(e) || !usable(e)) return;
    seen.add(e);
    const {d,dx,dz} = projectEdge(e,x,z,{});
    if (d>105) return;
    const narrow = Math.max(0,7-(e.road?.w ?? 6));
    const variation = (Math.imul(seed ^ e.eid, 0x9e3779b1) >>> 0) / 4294967296;
    const score = d + 12*narrow + variation*30 - 22*(dx*hx+dz*hz)/range;
    nearby.push({e,score});
  }
  if (traffic.edgesNear) traffic.edgesNear(x,z,offer);
  else traffic.edges?.forEach(offer);
  nearby.sort((a,b)=>a.score-b.score);

  for (const {e} of nearby.slice(0,8)) {
    // The usual reverse ambulance search, aimed at this carriageway only.
    // The point is a waypoint, never a casualty or a stop in the road.
    const route = approach({edges:[e]},point,0,null,365);
    if (!route || !usable(route.e) || !canStart(route.e,route.s) || route.path.some(a=>!usable(a))) continue;
    const passed = new Set([route.e,...route.path]);
    let tail = e;
    // Stay on a connected road beyond the listener. Never turn around at
    // the waypoint, even when the hospital is outside the streamed graph.
    for (let i=0; i<24 && Math.hypot(tail.b.x-x,tail.b.z-z)<230; i++) {
      if (Math.hypot(tail.b.x-hospital.x,tail.b.z-hospital.z)<60) break;
      let next = null, best = -Infinity;
      for (const a of tail.b.out ?? []) {
        if (!usable(a) || passed.has(a) || passed.has(a.twin) || !canFollow(tail,a)) continue;
        const score = tail.ldx*a.fdx + tail.ldz*a.fdz + .55*(hx*a.fdx+hz*a.fdz)/range;
        if (score>best) { next=a; best=score; }
      }
      if (!next) break;
      route.path.push(next);
      passed.add(next);
      tail=next;
    }
    if (Math.hypot(tail.b.x-x,tail.b.z-z)<155) continue;
    return route;
  }
  return null;
}

// Keep the hospital search incremental, including on an incomplete map.
export function* hospitalVia(route, hospital) {
  const last = route.path.at(-1) ?? route.e;
  const rest = yield* hospitalRoute(last.b,hospital.x,hospital.z,last);
  return {
    path:route.path.concat(rest.path), dist:rest.dist,
    length:route.path.reduce((sum,e)=>sum+e.len,rest.length),
  };
}
