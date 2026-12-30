// ResidentWatch only. The visitor never acquires the owner's player.home,
// inventory, keys or permission to edit. Allow a short walk out after a kick.
const passes = new WeakMap();

export function grantPass(player, home) {
  const pass = { home, until: Infinity };
  passes.set(player, pass);
  return (walkingOut = false) => {
    if (passes.get(player) !== pass) return;
    if (walkingOut) pass.until = Date.now() + 30000;
    else passes.delete(player);
  };
}

export function visitAccess(player, buildingId, use, floor, flat) {
  const pass = passes.get(player);
  if (!pass) return false;
  const { home, until } = pass;
  if (until <= Date.now()) {
    passes.delete(player);
    return false;
  }
  if (buildingId !== home.buildingId) return false;
  if (home.flat != null) return use === 'flats' && floor === home.floor && flat === home.flat;
  return use === 'house';
}

// Never erase a newer player-selected waypoint, or interrupt following a friend.
export function directions(map, home) {
  let pin, previous;
  const owns = () => pin && map.waypoint === pin && !map.followUid;
  function show() {
    if (!map?.setWaypoint || map.followUid) return false;
    if (!owns()) previous = map.waypoint;
    map.setWaypoint(home.x, home.z);
    pin = map.waypoint;
    return true;
  }
  function clear() {
    if (owns()) map.setWaypoint(previous?.x ?? null, previous?.z);
    pin = null;
  }
  return { show, clear };
}
