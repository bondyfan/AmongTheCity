// ---- trainpeople.js: who sits in the train beside the player ----
// Use the matching seat map for the nearest consist. Limit the number of
// live characters even when a nine-car ComfortJet occupies the platform.
import { makeCitizen } from './citizen.js';
import { riders, riderSeat } from './prologue-coach.js';
import { indoorProfile } from './indoor-light/profiles.js';

const SEAT_IN = 95;    // m: a train this near gets its passengers…
const SEAT_OUT = 140;  // …and keeps them until it is this far (inside the coach's own far model)

export function trainPassengers(trains) {
  let host = null, people = [], queue = [];
  const dist = (t, x, z) => {
    let d = Infinity;
    for (const v of t.cars) d = Math.min(d, Math.hypot(v.mesh.position.x - x, v.mesh.position.z - z));
    return d;
  };
  function clear() {
    for (const p of people) { p.group.removeFromParent(); p.dispose(); }
    people = []; queue = []; host = null;
  }
  trains.onRemove = (t) => { if (t === host) clear(); };
  return {
    get host() { return host; },
    get seated() { return people.length; },
    update(dt, focus) {
      if (!focus) return;
      let want = trains.riding, best = SEAT_IN;
      if (!want) for (const t of trains.trains) {
        const d = dist(t, focus.x, focus.z);
        if (d < best) { best = d; want = t; }
      }
      if (host && host !== want && (want || !trains.trains.has(host) || dist(host, focus.x, focus.z) > SEAT_OUT)) clear();
      if (!host && want) {
        host = want;
        const cars=want.cars.map((v,i)=>({ v, i, distance: Math.hypot(v.frame.x-focus.x,v.frame.z-focus.z) }));
        cars.sort((a,b)=>a.distance-b.distance);
        for (const {v,i} of cars) {
          const seats=v.spec?.riders ?? riders.map(r=>riderSeat(r));
          seats.forEach((seat,j)=>queue.push({v,i,seat,j}));
        }
        queue.length=Math.min(12,queue.length);
      }
      const next = queue.shift();
      if (!next) return;
      const seat = next.seat;
      const person = makeCitizen({ uid: 'vlak-' + host.id + '-' + next.i + '-' + next.j, archetype: next.j === 2 ? 'woman' : 'man' });
      // These passengers stay in their seats even while seen from a platform.
      indoorProfile(person.group,'hall-person');
      person.sitPose(1, 0);
      person.group.position.set(seat.x, seat.y, seat.z);
      person.group.rotation.y = seat.yaw;
      next.v.coach.model.add(person.group);
      people.push(person);
    },
    dispose: clear,
  };
}
