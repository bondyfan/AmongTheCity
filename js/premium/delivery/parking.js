import { CHUNK } from '../../config.js';
import { parkMotion } from '../../carcontrol.js';
import { kerbStalls } from '../../kerbparking.js';
import { lotStalls } from '../../parkinglots.js';
import { parkingLevel, settleParking } from '../../parking-level.js';
import { mapFootprintClear } from '../../parkspot.js';
import { dealerBayAt } from '../../stores/showplaces.js';
import { envelope } from '../../spawn-space.js';
import { distance, occupied, stationary } from './safety.js';

const RANGE = 95;

export function carProblem(ctx, fleet, id) {
  const c = ctx.career.ownedVehicle();
  if (!id || !c || c.fleetId !== id || fleet.activeCarId() !== id || fleet.activeCar() !== c ||
      !c.owned || c.fleetStored || !ctx.vehicles.cars.has(c) || !ctx.parked.includes(c) ||
      !fleet.listCars().some(row => row.active && !row.archived && row.id === id && row.kind === c.kind))
    return 'Vyber si vlastní zaparkované auto v aplikaci Moje auta.';
  if (occupied(ctx, c)) return 'V autě někdo sedí nebo nastupuje.';
  if (ctx.hasCargo?.(c)) return 'Nejdřív vylož náklad z kufru.';
  if (!stationary(c) || c.ai || c.proxy || c.spawnLife || c.pursuit || c.rescue || c.story || c.theftAccess ||
      c.damage >= 1 || c.rocketWreck || c._tr || c.mesh?.parent !== ctx.scene)
    return 'Tohle auto teď nelze přistavit.';
  if (distance(ctx.player.pos, c) < 10 && Math.abs(ctx.player.y - c.y) < 3)
    return 'Auto už je u tebe.';
  return '';
}

function nearbyStalls(ctx, car) {
  const { x, z } = ctx.player.pos;
  const { city, cityLife, parkingLots } = ctx;
  const seen = new Set(), candidates = [];
  function collect(stalls, street) {
    for (const st of stalls) {
      const d = distance(ctx.player.pos, st);
      if (d >= 5 && d <= RANGE && !st.car && !st.burned && !parkingLots?.reservedBays?.(st))
        candidates.push({ st, d, street });
    }
  }
  for (let i = Math.floor((x-RANGE)/CHUNK); i <= Math.floor((x+RANGE)/CHUNK); i++) {
    for (let j = Math.floor((z-RANGE)/CHUNK); j <= Math.floor((z+RANGE)/CHUNK); j++) {
      const cell = city.chunkIndex.get(i + ',' + j);
      if (!cell) continue;
      // Only a surveyed kerb has already been allowed for by traffic.
      if (car.len <= 5 && car.wid <= 1.95) for (const road of cell.roads ?? []) {
        if (seen.has(road) || !cityLife?.kerb?.sideOf(road)) continue;
        seen.add(road);
        collect(kerbStalls(city, road, cityLife.kerb.veto), road);
      }
      for (const lot of cell.paved ?? []) {
        if (seen.has(lot) || lot.t !== 'parking' || !lot.o?.length) continue;
        seen.add(lot);
        collect(lotStalls(lot), null);
      }
    }
  }
  return candidates.sort((a, b) => a.d - b.d);
}

export function carSpot(ctx, car, candidates = nearbyStalls(ctx, car).slice(0, 48)) {
  const { world, city, placement } = ctx;
  const size = envelope(car.kind);
  for (const { st, street } of candidates) {
    const { x, z, h } = st;
    if (ctx.avoidSpot?.(st) || dealerBayAt(x,z) || world.stationParking?.blocks(st,size.len,size.wid) ||
        world.poles?.near(x,z,2.6).length || ctx.cityLife?.kerb?.veto?.(x,z)) continue;
    // A parking polygon can include the through lane or the deck of a bridge.
    // Kerb stalls already exclude junctions, pedestrian crossings and driveways.
    if (!street && !mapFootprintClear(city,x,z,h,size.len,size.wid)) continue;
    const lower = parkingLevel(city, world, st, size.len, size.wid, street);
    if (lower === null) continue;
    const sx = st.dx ?? x, sz = st.dz ?? z;
    const y = lower ?? world.surfaceY(sx,sz,world.terrain?.heightAt?.(sx,sz)).y + (st.lift ?? 0);
    if (Math.abs(ctx.player.y - y) > 5) continue;
    const pose = { x, y, z, heading:h, kind:car.kind, ...size };
    if (!placement.block(pose)) return { ...pose, roll:st.roll ?? 0, pitch:st.pitch ?? 0 };
  }
  return null;
}

export function moveCar(car, spot) {
  parkMotion(car);
  car.x = spot.x;
  car.z = spot.z;
  car.heading = spot.heading;
  car._gp = spot.pitch;
  car._gr = spot.roll;
  car._kerb = null;
  car._roadContact = {};
  car._surf = spot.y;
  settleParking(car, spot.y);
  car.mesh.rotation.set(spot.pitch, spot.heading, spot.roll, 'YXZ');
}
