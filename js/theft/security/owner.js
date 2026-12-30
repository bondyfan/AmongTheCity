import { parkingCheck } from './parking.js';
import { ALARM, GPS, INSURANCE } from './equipment.js';
import { live, near, offer, request, ticket } from './protocol.js';

function remove(list,c) {
  const i = list.indexOf(c);
  if (i >= 0) list.splice(i,1);
}

// Only the owner runs this side of the handshake. The original stays in
// Garage throughout. Nothing received from a peer is ever written to it.
export function ownerSide(ctx,gear,alert,alarm) {
  const publicParking = parkingCheck(ctx.world);
  const {net,owned,driving,parked,parkedFleet,vehicles,player,driverless} = ctx;
  const cargo = ctx.hasCargo ?? ctx.cargo;
  let now = 0, cooldown = 0, car, row, lease;

  function available(c) {
    return c?.owned && !c.securityCopy && !c.proxy && !c.ai && !c.story && !c.sinking &&
      !c.gone && !c.rocketWreck && !(c.damage >= 1) && !c._parkKick && !c.seats?.some(Boolean) &&
      Math.hypot(c.speed ?? 0,c._lat ?? 0) < .15 && !driverless?.active.has(c) && c !== driving() &&
      !ctx.claimed?.(c) &&
      c !== player.boarding?.veh && c !== player.exiting?.veh && c !== player.inCar &&
      c.mesh?.visible && vehicles?.cars.has(c) && parked().includes(c) && typeof cargo === 'function' && !cargo(c) && publicParking(c);
  }

  function end() {
    if (lease?.ride) {
      // If the garage traded it in meanwhile, the old car stays retired.
      if (car === owned() && car.owned) {
        if (lease.slot != null && parkedFleet[lease.slot] == null) parkedFleet[lease.slot] = car;
        vehicles.cars.add(car);
        if (!parked().includes(car)) parked().push(car);
        car.mesh.visible = true;
        alert('Odcizený vůz je zpět na místě.',car);
      } else if (!car.owned) vehicles.remove(car);
    }
    if (row) alarm.stop(car);
    if (lease) cooldown = now + (lease.ride ? 30 : 4);
    car = row = lease = null;
  }

  function reserve() {
    for (const [uid] of net.remotes) {
      const s = live(net,uid), a = request(net,s,row);
      if (a?.stage !== 0) continue;
      row.u = uid;
      row.n = a.n;
      row.grant = ticket();
      lease = {joined:s.joined, until:now+120};
      if (row.m & ALARM) {
        alarm.start(car);
        alert('Alarm! Někdo zkouší otevřít tvůj vůz.',car);
      }
      break;
    }
  }

  function step(dt,online) {
    now += dt;
    const c = owned();
    if (!online || !c?.owned || now < cooldown || (row && c !== car)) return end();
    if (!lease?.ride) {
      if (!available(c)) return end();
      if (row && (!near(c,row,.25) || car.kind !== row.k || gear.read() !== row.m)) end();
      if (!row) {
        if (now < cooldown) return;
        row = offer(c,gear.read());
        car = c;
      }
    }
    if (!row) return;
    if (!lease) return reserve();
    const s = live(net,row.u), a = request(net,s,row);
    if (a?.n !== row.n || s.joined !== lease.joined || now >= lease.until) return end();
    if (!lease.ride && a.stage >= 2) {
      // Check the proximity again at the actual seat, independent of the
      // earlier request. No moving, occupied or loaded car can be handed off.
      if (!near(s,row,6) || !available(c)) return end();
      lease.ride = s.veh.ride;
      lease.until = now + (row.m & INSURANCE ? 45 : 180);
      alarm.stop(car);
      remove(parked(),car);
      // The public fleet's visibility pass can otherwise put the saved
      // body back on the street before the private ride has ended.
      if (Number.isInteger(car.parkIdx) && parkedFleet?.[car.parkIdx] === car) {
        lease.slot = car.parkIdx;
        parkedFleet[lease.slot] = null;
      }
      vehicles.cars.delete(car);
      car.mesh.visible = false;
      alert('Tvůj vůz byl odcizen.',car);
    }
    if (lease.ride) {
      if (a.stage < 2 || s.veh.ride !== lease.ride) return end();
      if (row.m & GPS) lease.fix = {x:s.x,z:s.z};
    }
  }

  return {step,end,offer:()=>row ?? undefined,fix:()=>lease?.fix,
    remaining:()=>lease?.ride ? Math.max(0,Math.ceil(lease.until-now)) : 0};
}
