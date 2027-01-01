import { STATION_DROPOFF as STATION } from '../station-meet.js';

export { STATION };
export const FARE = 850;
// Czech world coordinates in metres, tile 0_-1. Palackého třída by the
// Palác entrance. The footway runs from (846,-487.9) to (873.7,-497.5).
export const PALAC = { x: 861, z: -484.5 };
// Wait on the kerb side of the footway. The snapped end of a route to
// PALAC is at (861.64,-482.78), still inside the ten-metre pickup range.
export const PAVEMENT = { x: 861.6, z: -492.6 };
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

// The actual turn off Palackého is about 38 m north of the GPS pin.
// Check the carriageway and direction too. The terminal and the return
// lanes are close enough for a distance trigger to point the wrong way.
export function roadCue({ x,z,heading,speed },goal) {
  if (speed<0) return null;
  const west = Math.sin(heading);
  if (goal===TURN && x>TURN.x && x<TURN.x+68 && west>.65 &&
      Math.abs(z+173+Math.max(0,x-125)*.15)<10) return 'turn';
  if (Math.abs(x-BEND.x)<8 && Math.cos(heading)<-.6) {
    if (z>-166 && z<APPROACH.z) return 'access';
    if (z>=APPROACH.z && z<BEND.z+4) return 'left';
  }
  if (goal===STATION && x>BEND.x+3 && x<STATION.x && west<-.6 &&
      Math.abs(z-STATION.z)<5) return 'park';
  return null;
}

export function guidance(cue,goal) {
  if (cue==='turn') return 'Odboč k nádraží z Palackého';
  if (cue==='access') return 'Pokračuj rovně na parkoviště';
  if (cue==='left') return 'Na konci odboč doleva';
  if (cue==='park') return 'Zastav u aut vpravo';
  return goal===STATION ? 'Zastav u značky na parkovišti' : 'Dovez Kubu na parkoviště u nádraží';
}

// WorldMap replaces (never mutates) the waypoint. The main loop feeds it
// into Navigation and both maps. Keep the identity even for identical pins.
export function directions(ctx) {
  let pin = null, target = null, previous = null;
  const owns = () => pin && ctx.worldMap?.waypoint === pin && !ctx.worldMap.followUid;
  return {
    get active() { return !!owns(); },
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
