// node --max-old-space-size=3072 dev/traffic-counts.mjs [seconds per sample]
// Count actual crossings of three short lines on Pardubice roads in both
// directions. No rendering, pedestrian blockers, parked cars or timetable.
// Hold the density at each weekday setting while the route clock runs.
import { bootCity, stubVehicles, T_NOON } from '../tests/flow-harness.mjs';
import { trafficTimeK } from '../js/dayrhythm.js';
import { WORLD } from '../js/worldsettings.js';

await bootCity(); // local file-backed fetch and the headless three.js resolver
const { loadCity } = await import('../js/geo.js');
const { manifestUrl } = await import('../js/regionboot.js');
const { Traffic, settlementFactor } = await import('../js/traffic.js');
const { kindOf } = await import('../js/vehicles.js');
const city = await loadCity(manifestUrl());
await city.ensureTiles(750,-180);
const seconds = Number(process.argv[2] ?? 1800);
if (!Number.isInteger(seconds) || seconds < 30 || seconds % 30) throw Error('Use whole 30 second windows');

const sites = [
  ['Palackého třída',592,-362,.894,-.449],
  ['Havlíčkova',749,-182,-.028,1],
  ['Jana Palacha',1029,130,.06,.998],
];
function observe([street,x,z,dx,dz], hour) {
  const pos = { x:x-7*dz, z:z+7*dx };
  const vehicles = stubVehicles(), make = vehicles.add;
  vehicles.add = function(kind,...args) {
    const car = make.call(this,kind,...args);
    const {len,wid} = kindOf(kind);
    return Object.assign(car,{len,wid});
  };
  // The graph builder marks the ways it has consumed. Each run needs fresh ones.
  const roads = city.roads.map(road => ({...road}));
  const t = new Traffic({roads,signals:city.signals,chunkIndex:city.chunkIndex},vehicles);
  if (!t.edges.some(e => e.road.n === street)) throw Error('Missing road '+street);
  t.maxCars = Math.round(WORLD.traffic * trafficTimeK(hour/24));
  t.patrolP = WORLD.police;
  t.urbanAt = (x,z) => settlementFactor(city,x,z);
  t.setViewer({...pos,dirX:dz,dirZ:-dx});
  let now, fleet=0;
  t.clock = () => now;
  const previous = new WeakMap(), kinds = {}, bins = Array(seconds/30).fill(0);
  const passed = new WeakSet(), picassoWindows = new Set();
  for (let step=-60*20; step<seconds*20; step++) {
    now = T_NOON + step/20;
    t.update(.05,pos,null);
    for (const car of t.cars) {
      if (!car.ai || car.ai.police || car.ai.fixed) continue;
      if (step>=0 && step%20===0 && Math.hypot(car.x-pos.x,car.z-pos.z)<=300) fleet++;
      const along = (car.x-x)*dx + (car.z-z)*dz;
      const across = (car.z-z)*dx - (car.x-x)*dz;
      const last = previous.get(car);
      previous.set(car,along);
      if (step<0 || passed.has(car) || !(last*along<=0) || Math.abs(across)>5 ||
          Math.abs(along-last)<.01 || Math.abs(along-last)>3) continue;
      passed.add(car);
      bins[Math.floor(step/600)]++;
      if (car.kind === 'picasso') picassoWindows.add(Math.floor(step/600));
      kinds[car.kind] = (kinds[car.kind] ?? 0)+1;
    }
  }
  return {street,hour,budget:t.maxCars,meanWithin300m:+(fleet/seconds).toFixed(1),windows:bins.length,
    withTraffic:bins.filter(Boolean).length,withPicasso:picassoWindows.size,passes:bins.reduce((a,b)=>a+b),kinds};
}
for (const site of sites) for (const hour of [3,12,16]) console.log(JSON.stringify(observe(site,hour)));
