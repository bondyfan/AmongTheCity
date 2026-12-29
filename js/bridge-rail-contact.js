import { CHUNK } from './config.js';
import { hullReach } from './carhull.js';
import { roadRail, railPlan } from './bridge-rails.js';
import { carBarrierContact } from './mwcontact.js';

// The city index covers centrelines. The rail and the car's nose can both
// be across a chunk boundary. Test each span just once for this pose.
const seen = new Set(), runs = [];
export function bridgeContact(world,car,out) {
  const index = world.city?.chunkIndex;
  if (!index || !world.terrain || !Number.isFinite(car.y)) return false;
  const r = hullReach(car)+16;
  const i1 = Math.floor((car.x+r)/CHUNK), j1 = Math.floor((car.z+r)/CHUNK);
  for (let i=Math.floor((car.x-r)/CHUNK); i<=i1; i++) {
    for (let j=Math.floor((car.z-r)/CHUNK); j<=j1; j++) {
      const roads = index.get(i+','+j)?.roads;
      if (!roads) continue;
      for (const road of roads) {
        if (!road.br || seen.has(road) || !roadRail(road)) continue;
        seen.add(road);
        runs.push(...railPlan(road,world.terrain));
      }
    }
  }
  const hit = !!runs.length && carBarrierContact(runs,car,out);
  seen.clear();
  runs.length = 0;
  return hit;
}
