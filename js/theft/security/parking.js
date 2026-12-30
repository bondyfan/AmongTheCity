import { CHUNK } from '../../config.js';
import { pointInPolygon } from '../../geo.js';
import { near, ready } from '../../plot-site.js';
import { gardenHouse, gardenPlan } from '../../garden-plan.js';

const privateBuilding = /^(garage|garages|parking|parking_garage|carport|house|detached|semidetached_house|bungalow|cabin|residential|terrace|allotment_house)$/;

// The saved car can be far from both players. Use map data, independent of
// visible meshes. A plot whose neighbouring tile is still loading must wait.
export function parkingCheck(world) {
  const plans = new WeakMap();
  return ({x,z,y}) => {
    if (!world) return true;
    const {city, gardens} = world;
    if (!city?.chunkIndex || !ready(city,x,z,40) || world.interiors?.palac?.garageView(x,z,y)) return false;
    for (let i=Math.floor((x-40)/CHUNK); i<=Math.floor((x+40)/CHUNK); i++) {
      for (let j=Math.floor((z-40)/CHUNK); j<=Math.floor((z+40)/CHUNK); j++) {
        const cell = city.chunkIndex.get(i+','+j);
        for (const f of cell?.buildings ?? []) {
          if (!f.o?.length || !near(f,x,z,40) && !pointInPolygon(x,z,f.o)) continue;
          if ((privateBuilding.test(f.t) || privateBuilding.test(f.u)) && pointInPolygon(x,z,f.o)) return false;
          const live = gardens?.live?.get(f._id)?.plan;
          if (!live && (!gardens || !gardenHouse(f))) continue;
          let cached = plans.get(f);
          if (!cached || live && live !== cached.plan) {
            const plan = live ?? gardenPlan(world,f,gardens.region);
            if (plan === null) return false;
            cached = {plan, ring:plan?.poly?.map(p=>[p.x,p.z])};
            plans.set(f,cached);
          }
          if (cached.ring && pointInPolygon(x,z,cached.ring)) return false;
        }
      }
    }
    return true;
  };
}
