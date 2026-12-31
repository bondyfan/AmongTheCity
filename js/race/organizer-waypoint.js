import { FINISH } from '../../server-city/races/course.js';

// The race owns the finish from the grid until the result. WorldMap mirrors
// each new pin to the dashboard, even when another activity clears the map.
export function organizerWaypoint(map) {
  let pin = null;
  function start() {
    map.setWaypoint(FINISH.x, FINISH.z);
    pin = map.waypoint;
  }
  function sync() {
    if (!pin) return false;
    if (map.waypoint !== pin || map.followUid) start();
    return true;
  }
  function clear() {
    if (pin && map.waypoint === pin && !map.followUid) map.setWaypoint(null);
    pin = null;
  }
  return { start, sync, clear };
}
