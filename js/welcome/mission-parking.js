import { CHUNK } from '../config.js';
import { inZone } from '../streets.js';
import { carSpot, moveCar } from '../premium/delivery/parking.js';
import { distance, stationary } from '../premium/delivery/safety.js';
import { reservedBay } from './station-meet.js';
import { local as rampLocal } from './story/m9/road.js';

// Some finishes (the workshop and the warehouse) have no painted bays.
// Try parallel to a local road, completely outside its carriageway. These
// candidates deliberately get the same full lane check as a parking lot.
function verges(city, pos, car) {
  const seen = new Set(), spots = [];
  const i = Math.floor(pos.x / CHUNK), j = Math.floor(pos.z / CHUNK);
  for (let x = i-1; x <= i+1; x++) for (let z = j-1; z <= j+1; z++) {
    for (const road of city.chunkIndex.get(x+','+z)?.roads ?? []) {
      if (seen.has(road) || !road.d || road.br || road.tu || road.l > 0 ||
          !['residential','service','unclassified','living_street','tertiary'].includes(road.t)) continue;
      seen.add(road);
      const gap = ((road.w ?? 6) + car.wid)/2 + 1;
      let walked = 0;
      for (let k = 1; k < road.p.length; k++) {
        const [ax,az] = road.p[k-1], [bx,bz] = road.p[k];
        const start = walked;
        const len = Math.hypot(bx-ax,bz-az);
        walked += len;
        if (len < car.len + 1) continue;
        const dx = (bx-ax)/len, dz = (bz-az)/len;
        const along = (pos.x-ax)*dx + (pos.z-az)*dz;
        const margin = (car.len+1)/2;
        const mid = Math.max(margin,Math.min(len-margin,along));
        if (Math.hypot(ax+mid*dx-pos.x,az+mid*dz-pos.z) > 50) continue;
        for (const offset of [0,8,-8,16,-16,26,-26,38,-38]) {
          const s = mid + offset;
          if (s < margin || s > len-margin) continue;
          if ([-margin,0,margin].some(delta => inZone(road,start+s+delta))) continue;
          for (const side of [1,-1]) {
            const st = { x:ax+dx*s-dz*gap*side, z:az+dz*s+dx*gap*side,
              h:Math.atan2(-dx*side,-dz*side) };
            const d = distance(pos,st);
            if (d >= 7 && d <= 48) spots.push({ st,d });
          }
        }
      }
    }
  }
  return spots.sort((a,b) => a.d-b.d).slice(0,48);
}

function findSpot(h, car, pos) {
  const { world, placement } = h;
  const gardenClear = world.gardens?.parkingTest?.();
  const ctx = {
    world, city:world.city, placement, player:{ pos, y:pos.y ?? h.player.y },
    cityLife:{ kerb:h.kerb },
    avoidSpot(st) {
      // The departing scene has already released its reservation. Leave
      // the organizer and the next Mercedes pickup room to mount again.
      const { m,right } = rampLocal(st);
      return reservedBay(st) || (m > -3 && m < 33 && right > -7 && right < 9) ||
        h.parkingLots?.reservedBays?.(st) || (gardenClear && !gardenClear(st.x,st.z,st.h));
    },
  };
  const bay = carSpot(ctx,car);
  if (bay && distance(bay,pos) <= 48) return bay;
  return carSpot(ctx,car,verges(world.city,pos,car)) ?? bay;
}

// Only the active garage object is eligible. A nearby borrowed car and
// the other fleet slots are never candidates, even when there is no car.
export function missionParking(h, garage) {
  const car = garage?.car;
  if (!car || !h.placement || !h.world?.city?.chunkIndex || !garage.canStore() ||
      car.fleetStored || car.testDrive || car.theftAccess || car.pursuit || car.rescue || car._tr ||
      car.damage >= 1 || !stationary(car) || h.player.doorAnim?.veh === car ||
      !car.mesh?.parent || car.mesh.parent !== h.scene || !h.vehicles.cars.has(car)) return null;
  const pos = h.game.car ?? h.player.pos;
  const here = distance(car,pos);
  const sameLevel = Math.abs(car.y - (h.game.car?.y ?? h.player.y)) < 3;
  if (sameLevel && here <= 30) return null;
  let spot;
  try { spot = findSpot(h,car,pos); }
  catch (error) {
    // A bad or incomplete map cell must not discard a completed mission.
    console.warn('[welcome] parking', error);
    return null;
  }
  if (!spot || (sameLevel && distance(spot,pos) >= here)) return null;
  const { x,y,z,heading } = spot;
  return {
    saved:{ ...garage.snapshot(), x,y,z,h:heading },
    apply() {
      moveCar(car,spot);
      car.dryStart = { x,y,z,heading };
    },
  };
}
