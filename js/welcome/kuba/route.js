import { STATION_DROPOFF as STATION } from '../station-meet.js';

export { STATION };
export const FARE = 850;
// Czech world coordinates in metres, tile 0_-1. Palackého třída by the
// Palác entrance. The footway runs from (846,-487.9) to (873.7,-497.5).
export const PALAC = { x: 861, z: -484.5 };
export const PAVEMENT = { x: 861.6, z: -493.3 };
// The router ends the fastest trip from the mall at the terminal junction.
// Follow the low-speed service road south before routing along its bend.
export const TURN = { x:110.6, z:-135 };
export const ENTRY = { x:110.48, z:-124.5 };
// With the surrounding motorway tiles loaded, targeting the bend directly
// still snaps back to the junction. This pin stays on the straight stretch.
export const APPROACH = { x:110.29, z:-107.4 };
export const BEND = { x:110, z:-81.8 };
export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

export function toStation(pos) {
  if (pos.z>=APPROACH.z && distance(pos,STATION)<48) return STATION;
  if (Math.abs(pos.x-TURN.x)<9 && pos.z>=TURN.z-1) return pos.z<ENTRY.z ? ENTRY : APPROACH;
  return TURN;
}

export function guidance(pos,goal) {
  if (goal===TURN && distance(pos,TURN)>100) return 'Dovez Kubu na parkoviště u nádraží';
  if (goal===TURN && pos.z<TURN.z-33) return 'Odboč k nádraží z Palackého';
  // The access road bends left. The cars are on the right only once
  // the driver has rounded the corner and is looking down the aisle.
  if (goal===STATION && pos.x<BEND.x+4) return '„Na konci doleva na parkoviště.“';
  if (goal===STATION && pos.x<STATION.x && distance(pos,STATION)<20)
    return '„Zastav mi u těch aut vpravo.“';
  if (goal===STATION) return 'Zastav u značky na parkovišti';
  return '„Jeď po téhle cestě až na parkoviště.“';
}

// WorldMap replaces (never mutates) the waypoint. The main loop feeds it
// into Navigation and both maps. Keep the identity even for identical pins.
export function directions(ctx) {
  let pin = null, target = null, previous = null;
  const owns = () => pin && ctx.worldMap?.waypoint === pin && !ctx.worldMap.followUid;
  return {
    point(at, requested = false) {
      const map = ctx.worldMap;
      if (!map) return;
      if (!requested && (target === at || (pin && !owns()) || map.followUid)) return;
      if (!owns()) previous = map.followUid ? null : map.waypoint;
      map.setWaypoint(at.x,at.z);
      pin = map.waypoint;
      target = at;
    },
    clear() {
      if (owns()) ctx.worldMap.setWaypoint(previous?.x ?? null,previous?.z);
      pin = target = previous = null;
    },
  };
}
