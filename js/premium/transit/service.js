import { MODE_TRAM } from '../../tiledata.js';
import { doorsOf, transitBody, OPEN_TIME, CLOSE_TIME, BUS_FLOOR } from '../../transitbody.js';
import { TRAM_BODY, consistOf } from '../../trambody.js';
import { pathAtExt, departOf, tripRuns, DWELL, DWELL_FIRST, DWELL_TERMINUS } from '../../tramlines.js';
import { canBoard, distance, nextExit, platform } from './network.js';

// A published time is just an estimate. Only a physical, stationary vehicle
// and its own door clock can give the player a ride.
export function dueIn(ctx,line,i) {
  const tram = line.mode === MODE_TRAM;
  if (!canBoard(line,i) || !line.N || !line.headway) return null;
  const system = tram ? ctx.cityLife.trams : ctx.cityLife.buses.real;
  const now = system.now(), offset = line.N[i];
  let k = Math.ceil((now-offset)/line.headway-line.phase);
  for (let n=0; n<4; n++,k++) {
    if (!(tram ? tripRuns(line,k) : system.runs(line,k))) continue;
    const due = departOf(line,k)+offset-now;
    if (due >= 0) return Math.ceil(due);
  }
  return null;
}

function busState(ctx,car) {
  const ai = car.ai, spec = ai?.fixed;
  if (!spec?.tag?.stops || !transitBody(car) || !ai.stops || ai.car !== car ||
      ai.stolen || ai.dead || car.damage >= 1 || car.mesh?.visible === false) return null;
  const line = spec.tag, start = spec.startCall ?? 0;
  const local = ai.atStop >= 0 ? ai.atStop : ai.stand, i = start + local;
  const stop = ai.stops[local];
  if (!stop || !line.stops[i] || distance(line.stops[i],stop) > .15) return null;
  const traffic = ctx.cityLife.buses.traffic;
  const at = ai.atStop >= 0 && Math.abs(car.speed)<.31 &&
    traffic.standingAt(ai,ctx.cityLife.buses.now());
  const left = at && at.stop===stop ? at.left : 0;
  const open = ai.standT>=OPEN_TIME && left>CLOSE_TIME;
  return { key:spec.key, vehicle:car, line, i, left, open, halted:ai.atStop >= 0,
    limit:Math.min(line.stops.length,start+ai.stops.length), boardable:open && left >= 2 };
}

function tramState(ctx,tr) {
  const { line, i } = tr;
  if (!line.stops[i]) return null;
  const now = ctx.cityLife.trams.now();
  const elapsed = now - departOf(line,tr.k) - tr.delay - line.N[i];
  const dwell = i === 0 ? DWELL_FIRST : i === line.stops.length-1 ? DWELL_TERMINUS : DWELL;
  const open = tr.stop && !tr.hidden && Math.abs(tr.v)<.31 && elapsed >= 0 && elapsed < dwell;
  return { key:tr.key, vehicle:tr, line, i, open, halted:tr.stop, limit:line.stops.length,
    boardable:open && dwell-elapsed >= 2 };
}

export function currentService(ctx,ride) {
  const { buses, trams } = ctx.cityLife;
  if (ride.line.mode === MODE_TRAM) {
    const tr = trams.live.get(ride.key);
    return trams.enabled !== false && tr?.line === ride.line ? tramState(ctx,tr) : null;
  }
  const cars = buses.traffic.cars;
  let car = ride.vehicle;
  if (!cars.has(car) || car.ai?.fixed?.key !== ride.key) {
    car = null;
    for (const other of cars) if (other.ai?.fixed?.key === ride.key) { car = other; break; }
  }
  return car?.ai?.fixed?.tag === ride.line ? busState(ctx,car) : null;
}

function tramPoint(ctx,tr,behind) {
  const s = tr.sr-behind, at = pathAtExt(tr.line.P,s,{});
  return { x:at.x, z:at.z, heading:Math.atan2(-at.dx,-at.dz), y:ctx.cityLife.trams.yAt(tr.line,s) };
}

export function cabin(ctx,service) {
  const v = service.vehicle;
  if (service.line.mode !== MODE_TRAM) return {
    x:v.x, z:v.z, y:v.y, heading:v.heading, floor:BUS_FLOOR, speed:v.speed, width:v.wid,
  };
  const b = TRAM_BODY[consistOf(v.kind)[0].body];
  return { ...tramPoint(ctx,v,(b.bogies[0]+b.bogies[1])/2), floor:b.floor, speed:v.v, width:b.wid };
}

function nearDoor(ctx,service) {
  const v = service.vehicle, p = ctx.player, { x,z } = p.pos;
  const waiting = distance(p.pos,platform(ctx,service.line,service.i)) < 4;
  function near(at,width) {
    const c = Math.cos(at.heading), s = Math.sin(at.heading);
    const right = (x-at.x)*c-(z-at.z)*s;
    return right >= width/2-.2 && Math.abs(p.y-at.y)<1.65 &&
      Math.hypot(right-width/2,(x-at.x)*s+(z-at.z)*c) < (waiting ? 10 : 4.5);
  }
  if (service.line.mode === MODE_TRAM) {
    for (const car of consistOf(v.kind)) {
      const body = TRAM_BODY[car.body];
      for (const d of body.doors) if (near(tramPoint(ctx,v,d+car.off),body.wid)) return true;
    }
  } else {
    const c=Math.cos(v.heading), s=Math.sin(v.heading);
    const out=(x-v.x)*c-(z-v.z)*s-v.wid/2;
    if (out<-.2 || Math.abs(p.y-v.y)>1.35) return false;
    const along=(x-v.x)*s+(z-v.z)*c+v.len/2;
    service.doors=Object.entries(doorsOf(v))
      .map(([name,d])=>({name,distance:Math.hypot(out,along-d)}))
      .filter(q=>q.distance<(waiting ? 10 : 4.5)).sort((a,b)=>a.distance-b.distance);
    return !!service.doors.length;
  }
  return false;
}

export function boardingNow(ctx,atDoor=false) {
  const { buses,trams } = ctx.cityLife, result = [];
  function add(service) {
    if (service && (atDoor ? service.left>0 : service.boardable) && canBoard(service.line,service.i) &&
        nextExit(service.line,service.i,service.limit) >= 0 && nearDoor(ctx,service) &&
        (!atDoor || service.doors[0].distance<2.8)) result.push(service);
  }
  for (const car of buses?.traffic?.cars ?? []) {
    if (car.ai?.atStop >= 0 && distance(ctx.player.pos,car)<20) add(busState(ctx,car));
  }
  if (atDoor) return result.sort((a,b)=>a.doors[0].distance-b.doors[0].distance);
  if (trams?.enabled !== false) for (const tr of trams?.list ?? []) {
    if (tr.stop && distance(ctx.player.pos,tr)<45) add(tramState(ctx,tr));
  }
  return result;
}

export function onFoot(ctx) {
  const p = ctx.player, g = ctx.game;
  return !!p && g?.mode === 'play' && !g.car && !g.heli && !g.jet && !ctx.trains?.riding &&
    !ctx.waterPlay?.active && !ctx.hunting?.handsBusy && !ctx.hunting?.held &&
    !ctx.world?.clubs?.ride && !ctx.world?.clubs?.dancing && !ctx.placement?.view &&
    !ctx.inInterior?.() && !ctx.vitals?.down?.() && !p.huntLoad &&
    !p.transitRide && !p.bike && !p.inCar && !p.boarding && !p.exiting && !p.doorAnim &&
    !p.cover && !p.ragdoll && p.held == null && !p.vault && !p.swimming && p.grounded;
}

export function doorOffer(ctx) {
  if (!ctx.cityLife?.buses || !onFoot(ctx) || ctx.isBusy() || !ctx.profileKey()) return null;
  return boardingNow(ctx,true)[0];
}
