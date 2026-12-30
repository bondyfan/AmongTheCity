import { makeRoute, planRound } from './carhull.js';
import { besideCar } from './story-retry.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const walking = player => !player.inCar && !player.boarding && !player.exiting && !player.bike;

export function atHouse(player, car, kerb) {
  return walking(player) && distance(car, kerb) < 26 && distance(player.pos, car) < 6 &&
    Math.hypot(car.speed, car._lat ?? 0) < .6 && !car.air && !car.airborne;
}

// Keep Vašek on the passenger side when getting out. If the driver parked
// facing the other way, walk round the bonnet or boot to the pavement.
export function walkHome(friend, player, car, world, door) {
  const { position: p, rotation } = friend.group;
  const exit = besideCar(car, car.wid / 2 + .75);
  const route = makeRoute();
  let stride = 0, waiting = false;
  friend.standPose();
  p.set(exit.x, world.walkY(exit.x, exit.z), exit.z);
  rotation.y = exit.facing;

  function advance(dt) {
    const c = Math.cos(car.heading), s = Math.sin(car.heading);
    const x = p.x - car.x, z = p.z - car.z, a = door.x - car.x, b = door.z - car.z;
    planRound(car.wid / 2, car.len / 2, .62, x*c - z*s, x*s + z*c, a*c - b*s, a*s + b*c, route);
    const dx = route.x[0]*c + route.z[0]*s - x;
    const dz = route.z[0]*c - route.x[0]*s - z;
    const k = Math.min(1, 1.45 * dt / (Math.hypot(dx, dz) || 1));
    const next = { x: p.x + k*dx, z: p.z + k*dz };
    world.collide(next, .36, { yLo: p.y, aboveY: p.y + .3 });
    const step = distance(next, p);
    rotation.y = Math.atan2(p.x - next.x, p.z - next.z);
    p.set(next.x, world.walkY(next.x, next.z), next.z);
    friend.walk(stride += step * 1.6, .85, 0, step / dt);
  }

  return {
    canEnter: () => walking(player) && distance(player.pos, door) < 2.6 && distance(p, door) < 2,
    step(dt) {
      const left = distance(p, door);
      // When the player has gone ahead, catch up instead of waiting for
      // them to walk back from the porch.
      const ahead = distance(player.pos, door) < left;
      waiting = !walking(player) || (!ahead && distance(player.pos, p) > (waiting ? 2.8 : 4.5));
      if (!waiting && left > 1.15 && dt > 0) advance(Math.min(dt, .1));
      else {
        rotation.y = Math.atan2(p.x - player.pos.x, p.z - player.pos.z);
        friend.standPose();
      }
      return waiting;
    },
  };
}
