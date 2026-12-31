import { FINISH, distance } from '../../../server-city/races/course.js';
import { footprintClear } from '../../parkspot.js';
import { parkDelivery } from './delivered-cars.js';

// The race has its own disposable world. Keep only the cars in the finish
// shot through the mandatory reload, never a garage record or free race fuel.
export function raceCars([player, rival]) {
  const cars = [player];
  if (rival && distance(rival.x, rival.z) < 32) cars.push(rival);
  return cars.map(({kind, color, look, damage = 0}) => ({kind, color, look, damage}));
}

const pending = new WeakMap();
export function rememberRaceCars(welcome, cars) {
  if (welcome && Array.isArray(cars)) pending.set(welcome, cars);
}

// Keep the player on the line and the service van on the opposite side.
// The marked parking stalls remain available to the ordinary city fleet.
function space({vehicles, world, player}) {
  const h = -.83;
  for (const metres of [6, 13, 20, 27, 34, 41, 48, 55]) {
    const x = FINISH.x - Math.sin(h) * metres, z = FINISH.z - Math.cos(h) * metres;
    if (Math.hypot(x - player.pos.x, z - player.pos.z) < 3.6 ||
        world.poles?.near(x, z, 2.8).length ||
        !footprintClear(world.city, x, z, h, 5, 2.2, {lanes:false, rails:true})) continue;
    let blocked = false;
    for (const car of vehicles.cars) {
      if (Math.hypot(car.x - x, car.z - z) < (car.len ?? 5) / 2 + 3) {
        blocked = true;
        break;
      }
    }
    if (!blocked) return {x, z, h};
  }
}

export function parkRaceCars(ctx) {
  const cars = pending.get(ctx.state);
  if (!cars) return;
  pending.delete(ctx.state);
  if (distance(ctx.player.pos.x, ctx.player.pos.z) > 24) return;
  for (const [i, kind] of ['octavia', 'bmw'].entries()) {
    const car = cars[i];
    if (car?.kind !== kind || !Number.isInteger(car.color) || car.color < 0 || car.color > 0xffffff ||
        !Number.isInteger(car.look) || car.look < 0 || car.look > 255 ||
        !Number.isFinite(car.damage) || car.damage < 0 || car.damage >= 1) continue;
    const bay = space(ctx);
    if (!bay) break;
    const parked = ctx.vehicles.add(kind, bay.x, bay.z, bay.h, car.color, car.look);
    parked.damage = car.damage;
    parkDelivery(ctx, 3, parked);
  }
}
