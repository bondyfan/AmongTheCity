// The pilot owns one grant. Requests and grants travel in the ordinary room
// snapshots, so a late observer needs no event history. A new ticket on each
// press and a new flight on each pilot entry invalidate stale confirmations.
const validId = n => Number.isSafeInteger(n) && n > 0;
const validUid = u => typeof u === 'string' && u.length > 0 && u.length <= 80;
let serial = Date.now();
const reach = 5.5;
export const aboardHeli = player => player?.inCar?.rotorSpeed !== undefined ? player.inCar : null;
export const skidsDown = h => !h.airborne && Math.abs(h.vy ?? 0) < .15 &&
  Math.hypot(h.vx ?? 0, h.vz ?? 0) < 1.5;

export function pilotFlight(h, index, active) {
  h.flightId = active ? ++serial : 0;
  h.padIndex = index;
  h.rightSeat = null;
}

export function crewPacket(h, seat) {
  if (seat) return { flight:h.flightId, ticket:h.rideTicket };
  const g = h.rightSeat;
  return {
    ...(h.padIndex >= 0 ? { hi:h.padIndex } : {}),
    flight:h.flightId, ...(g ? { right:[g.uid, g.ticket] } : {}),
    air:+!!h.airborne, ...(h.damage >= 1 ? { dead:1 } : {}),
    tilt:[h.pitch, h.roll].map(x => Number.isFinite(x) ? +x.toFixed(4) : 0),
    vel:[h.vx, h.vy, h.vz].map(x => Number.isFinite(x) ? +x.toFixed(2) : 0),
    rpm: Math.round(h.rotorSpeed),
  };
}

export function readGrant(v) {
  const seat = v.right;
  return validId(v.flight) && Array.isArray(seat) && validUid(seat[0]) && validId(seat[1])
    ? { uid:seat[0], ticket:seat[1] } : null;
}

export function seatMatches(h, uid, flight, ticket) {
  return !!h?.rightSeat && h.flightId === flight && validId(flight) && h.rightSeat.uid === uid &&
    h.rightSeat.ticket === ticket;
}

// Called only on the pilot's client. While contested, an existing reservation
// wins. For two requests in the same frame the uid gives a stable tie break.
export function updateGrant(h, net, now = performance.now()) {
  const current = h.rightSeat;
  const clear = skidsDown(h) && !(h.damage >= 1);
  let next = null;
  if (net && h.flightId) for (const [uid, r] of net.remotes) {
    const s = r.state, v = s?.veh;
    if (!s || s.down || !validUid(uid) || uid === net.uid) continue;
    if (v?.k === 'heli' && v.st === 1 && v.ho === net.uid && seatMatches(h, uid, v.flight, v.ticket)) {
      current.seated = true;
      return;
    }
    const a = s.hseat;
    if (v || now - r.lastSeen > 3000 || !Array.isArray(a) ||
        a[0] !== net.uid || a[1] !== h.flightId || !validId(a[2]) ||
        !(Math.hypot(s.x - h.x, s.z - h.z) <= reach + .6 && Math.abs(s.y - h.y) <= 1.3)) continue;
    // The pilot may lift off just as the first seated packet is in transit.
    // Don't hand this ticket to anyone else during that round trip.
    if (current?.uid === uid && current.ticket === a[2] && !current.seated && !(h.damage >= 1)) return;
    if (!clear) continue;
    if (!next || uid < next.uid) next = { uid, ticket:a[2], seated:false };
  }
  h.rightSeat = next;
}

export function nearbyHeli(player, local, ghosts) {
  let best = null, distance = reach;
  function consider(h) {
    if (!h.mesh?.parent || !h.mesh.visible || h.gone || h.airborne || Math.abs(h.y - player.y) > 1.2) return;
    const d = Math.hypot(h.x - player.pos.x, h.z - player.pos.z);
    if (d < distance) { distance = d; best = h; }
  }
  ghosts?.eachHeli(consider);
  for (const h of local) consider(h);
  return best;
}

export function heliUnavailable(h) {
  if (h.damage >= 1) return 'Vrtulník je zničený';
  if (!skidsDown(h)) return 'Počkej, až vrtulník zastaví';
  if (!h.proxy) return h.seats?.[0] ? 'Pilot už nastupuje' : '';
  if (!validId(h.flightId) || h.quiet > 2) return 'Pilot neodpovídá';
  if (h.rightSeat) return 'Pravé sedadlo je obsazené';
  return '';
}

export function boardHeli(player, h, self, callbacks) {
  if (heliUnavailable(h)) return false;
  const request = h.proxy ? [h.uid, h.flightId, ++serial] : null;
  return player.boardVehicle(h, request ? 1 : 0, {
    ...callbacks, request, self,
    onSeated(seat) {
      if (request) h.rideTicket = request[2];
      callbacks.onSeated?.(seat);
    },
  });
}

// Never start the walk without the pilot's confirmation. Check again during
// the slide, so a last-moment takeoff cannot tow a pedestrian off the roof.
export function boardingStatus(b, dt) {
  const h = b.veh;
  if (h.gone || !h.mesh.visible || h.damage >= 1 || !skidsDown(h)) return 'abort';
  if (!b.request) return 'walk';
  if (h.flightId !== b.request[1] || h.quiet > 2) return 'abort';
  if (seatMatches(h, b.self, b.request[1], b.request[2])) {
    b.granted = true;
    return 'walk';
  }
  b.wait = (b.wait ?? 0) + dt;
  return b.granted || h.rightSeat || b.wait > 4 ? 'abort' : 'wait';
}
