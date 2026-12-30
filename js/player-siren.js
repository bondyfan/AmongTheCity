import { ambulanceWarning } from './ambulance-siren.js';
import { endResponse, responsePlan } from './emergency-lane.js';
import { nearestLane } from './roadlaw.js';
import { canFollow } from './rescue-route.js';
import { laneAt } from './ailane.js';
import { laneSide } from './regions.js';

const HOLD_MS = 600;

// The crew's route is gone after a theft. Start under the wheels, on this
// deck, and predict only the connected road ahead. At a junction follow the
// driver's new heading as they turn. Never steer or brake the player's van.
function corridor(tr,car) {
  const {x,y,z,heading} = car;
  const fx = -Math.sin(heading), fz = -Math.cos(heading);
  const lane = !car.air && car.speed >= -.5 && tr.edgesNear &&
    nearestLane((a,b,visit)=>tr.edgesNear(a,b,visit),x,z,fx,fz,{},y,tr.world?.terrain);
  if (!lane?.aligned || lane.e.mw === 2 || lane.d > lane.e.road.w/2 + .5)
    return endResponse(tr,car);

  const motorway = lane.e.mw === 1;
  const reach = motorway ? Math.min(175,65 + car.speed * 3.5) : 92;
  const route = [];
  let e = lane.e, base = 0;
  while (e && route.length < 16) {
    route.push({e,base});
    base += e.len;
    const ahead = base - lane.s;
    if (ahead > reach) break;
    let best = .72, next = null;
    for (const o of e.b.out) {
      if (o.mw === 2 || (o.mw === 1) !== motorway || !canFollow(e,o) || route.some(leg=>leg.e===o)) continue;
      const score = ahead < 10 ? fx*o.fdx + fz*o.fdz : e.ldx*o.fdx + e.ldz*o.fdz;
      if (score > best) { best = score; next = o; }
    }
    e = next;
  }
  if (motorway) {
    // The two through lanes part around their divider. The town planner
    // would direct both queues to the same side of the carriageway.
    (tr.responses ??= new Map()).set(car,{car,route,index:0,arc:lane.s,reach,motorway:true});
    return;
  }
  const plan = responsePlan(tr,car,route,0,lane.s);
  // An AI driver only straddles the centre to pass a queue. The player
  // can already be there even if the only traffic is coming towards them.
  const p = laneAt(route,0,0,lane.s,0,{});
  const offset = laneSide()*((z-p.z)*p.dx - (x-p.x)*p.dz);
  if (offset < car.wid/2) plan.middle = true;
}

// A gesture belongs to the original driver, car and input device. Consume
// a hold once, including when the release arrives between simulation steps.
export function playerSiren({driver, ready, honk, warning = ambulanceWarning(620)}) {
  let held = null, active = null;
  function cancel() { held = null; }
  function stop() {
    cancel();
    if (!active) return;
    const {car,traffic} = active;
    active = null;
    endResponse(traffic,car);
    traffic.setSiren(car,false);
    warning.stop();
  }
  function press(traffic,source,now) {
    const car = driver();
    if (!held && car && ready()) held = {car,traffic,source,at:now};
  }
  function check(now,released) {
    if (!held) return;
    const {car,traffic,at} = held;
    if (driver() !== car || !ready()) return cancel();
    if (now-at < HOLD_MS) {
      if (released) { cancel(); honk(car); }
      return;
    }
    cancel();
    if (active?.car === car) return stop();
    stop();
    traffic.setSiren(car,true);
    active = {car,traffic};
  }
  function release(source,now,cancelled=false) {
    if (held?.source !== source) return;
    if (cancelled) cancel();
    else check(now,true);
  }
  function step(dt,now) {
    if (active && (driver() !== active.car || !active.car.siren)) stop();
    if (held) check(now ?? performance.now(),false);
    if (!active) return;
    const {car,traffic} = active;
    active.x = car.x;
    active.z = car.z;
    warning.update(active,0,dt);
    corridor(traffic,car);
  }
  return {press,release,cancel,step,stop};
}
