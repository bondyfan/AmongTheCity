import { PARDUBICE, definitions, prepare, local, worldAt, inRect, flightAt, HEADROOM } from '../../../../station-layout.js';
import { posAt } from '../../../../expressroute.js';
import { toWorld } from '../../../../traindeck.js';
import { distance } from '../../../kuba/route.js';

export const ORIGIN = 'Pardubice hlavní nádraží';
export const DESTINATION = 'Přelouč';
const station = prepare(definitions.find(s => s.name === 'Pardubice hl. n.'));
export const point = (u, v) => worldAt(station, u, v);
export const coords = p => local(station, p.x, p.z);
export const board = point(0, -34);
export const gate = point(5.5, -59);
const platforms = PARDUBICE.platforms;

// The car park is behind the east wing. Go round its street end and line up
// with the eight-metre gap in the facade, not with the station POI on track 8.
export const walkIn = [{ x:110, z:-76 }, { x:110, z:-100 }, point(5.5,-65), gate, board];
export function entrance(p) {
  const {u,v} = coords(p);
  if (inRect(PARDUBICE.hall,u,v,-.5)) return board;
  if (v > -65 && u > 41) return p.x > 111 && v > -50 ? walkIn[0] : walkIn[1];
  if (Math.abs(u-5.5) > 3) return walkIn[2];
  return v < -60 ? gate : board;
}

export function doors(t) {
  const all = [];
  for (const f of t.frames) {
    f.spec.doors.forEach((u,i) => {
      if (!f.enabled?.[i]) return;
      const outside = toWorld(f,u,3.4*f.side);
      all.push({ outside, inside:toWorld(f,u,0), f, u });
    });
  }
  return all;
}

export function nearest(items,p) {
  let best, d = Infinity;
  for (const item of items) {
    const next = distance(p,item.outside);
    if (next < d) { best = item; d = next; }
  }
  return best;
}

// Read the actual approach track first. Once the side interlock has been
// set, the open door is authoritative even after a last-minute route change.
export function departure(express, train) {
  const stop = train?.station;
  const door = stop?.name === ORIGIN && train.platformStop === stop && doors(train)[0];
  const origin = !door && express._origin();
  if (!door && !origin) return null;
  const {v} = door ? coords(door.outside) : local(station,...posAt(origin.R,origin.st.s));
  let best, gap = Infinity;
  for (const platform of platforms) for (const i of [0,1]) {
    const delta = Math.abs(v - (i ? platform.v1 : platform.v0));
    if (platform.tracks[i] && delta < gap) {
      best = { platform, track:platform.tracks[i] };
      gap = delta;
    }
  }
  return best;
}

function stairs(number, east) {
  return station.flights.find(f => f.to === number && (east ? f.a > 30 : f.a > 0 && f.a < 10));
}
export function platformPath(number) {
  const f = stairs(number,false);
  return [point(0,-29),point(0,-21),point(0,f.c),point(f.b+1.6,f.c)];
}

export function onPlatform(ctx) {
  const {x,z} = ctx.player.pos, {u,v} = local(station,x,z);
  const s = ctx.world.stationPassages?.nearby(x,z);
  if (ctx.player.y < s?.bottom + HEADROOM || flightAt(station,u,v)) return null;
  return platforms.find(p => inRect(p,u,v,.3));
}

export function passage(ctx, platform, track = platform.tracks[0]) {
  const p = ctx.player.pos, {u,v} = coords(p);
  const next = (u,v,label) => ({ at:point(u,v), label });
  const s = ctx.world.stationPassages?.nearby(p.x,p.z);
  const below = ctx.player.y < s?.bottom + HEADROOM;
  const here = onPlatform(ctx);
  if (here === platform) {
    // At the lip of the stairwell the straight line to the nearest coach
    // can cut back through the handrail. Clear the mouth before turning.
    for (const exit of station.flights) {
      if (exit.to !== platform.n) continue;
      const direction = Math.sign(exit.b-exit.a);
      if (Math.abs(v-exit.c)>2.85 || (u-exit.b)*direction<0 || (u-exit.b)*direction>2.25) continue;
      const side = track === platform.tracks[0] ? -1 : 1;
      return next(exit.b+direction*1.7,exit.c+side*3.55,'Ke koleji '+track);
    }
    return null;
  }
  const east = u > 27;
  const corridor = east ? PARDUBICE.B : PARDUBICE.A;
  const f = stairs(platform.n,east);
  const flight = flightAt(station,u,v);
  if (here || typeof flight?.to === 'number' && flight.to !== platform.n) {
    const back = flight ?? stairs(here.n,east);
    if (!flight && (Math.abs(back.b-u)>1.65 || Math.abs(v-back.c)>1.3))
      return next(back.b+Math.sign(back.b-back.a),back.c,'Zpět do podchodu');
    return next(corridor,back.c,'Dolů do podchodu');
  }
  if (flight?.to === platform.n || below && Math.abs(v-f.c) < 1.25) {
    return next(f.b+Math.sign(f.b-f.a)*1.6,f.c,'Nahoru na '+platform.n+'. nástupiště');
  }
  if (flight?.to === 'hall') return next(flight.c,flight.a+1.4,'Dolů do podchodu');
  if (below && east && v < -21 && u < corridor-1.6) return next(corridor,-23.6,'Za roh doleva');
  if (below) return next(corridor,f.c,platform.n+'. nástupiště');
  if (!inRect(PARDUBICE.hall,u,v)) return { at:entrance(p), label:'Do haly' };
  const entry = station.flights.find(g => g.kind === 'hall' && g.c === (east ? 36.8 : 0));
  if (Math.abs(u-entry.c)>1.65 || v < entry.b-2) return next(entry.c,entry.b-1,'Vchod do podchodu');
  return next(entry.c,entry.a+1.4,'Dolů do podchodu');
}
