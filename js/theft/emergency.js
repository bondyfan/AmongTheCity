import { serviceVehicle } from '../police-radio/phrases.js';

// Only an actual handover can start the clock. Patrol paint and a light bar
// are also used by scripted vehicles. A reservation, even in seat 0, can fail.
export function emergencyVehicle(car) {
  return car.service === 'ambulance' || (car.police && (!car.armourKind || car.armourKind === 'tactical'));
}

function eligible(car) {
  return !car.owned && !car.story && !car.loan && car.parkOrigin !== 'loan' &&
    !car.playerAid && !car.proxy && !car.securityCopy && !car.spawnLife && !car.home &&
    !car.scriptedIgnition && !car.gone && !car.sinking && !car.rocketWreck;
}

export class EmergencyThefts {
  cases = new WeakMap();
  progress = null;

  // The driver, a witness at the lock and dispatch all refer to this same
  // incident. Only a completed takeover adds a duration and patrol encounters.
  incident(car) {
    let t = this.cases.get(car);
    if (!t) this.cases.set(car, t = {});
    return t;
  }

  take(car, { theft, inTraffic, serviceTaken }) {
    if (!eligible(car)) return;
    const ambulance = car.service === 'ambulance';
    const taken = ambulance ? serviceTaken : inTraffic || theft || (car.stationPatrol && car.theftAccess);
    if (!taken) return;
    const t = this.incident(car);
    if (t.duration) return;
    t.duration = ambulance ? 150 : 120;
    t.vehicle = serviceVehicle(car);
    t.target = new WeakSet([car]);
    t.elapsed = t.scan = 0;
    t.passes = new WeakSet();
    return t;
  }

  // Both the handover and the report must have happened, in either order.
  // A delayed witness may be calling about a vehicle the player left behind.
  announce(t, law, title = 'Hlídka poznala odcizené vozidlo') {
    if (!t?.vehicle || !t.reported || !law.wanted?.stars?.()) return;
    law.wanted.radioReports?.reportTheft(t.vehicle, t.target, law.wanted.time());
    law.toast?.(title, { kind:'warn', icon:'🚓', ms:3500, sub:'Hledá se ' + t.vehicle.name + '.' });
  }

  update(dt, car, police, law) {
    this.progress = null;
    const t = car && this.cases.get(car);
    if (!t?.duration || !eligible(car) || law.vitals?.down?.()) return;
    const wanted = law.wanted;
    if (t.reported && wanted?.stars?.() > 0) {
      // The plate is on the bulletin. The normal pursuit still needs line
      // of sight to track the driver, including after switching vehicles.
      police?.recognition?.remember(car);
      return;
    }

    const siren = car.siren === true;
    t.elapsed += dt * (siren ? 1.75 : 1);
    const fraction = Math.min(1, t.elapsed / t.duration);
    // Let a real call finish (or fail) before issuing a lesser theft report.
    if (t.call) return;
    this.progress = t.reported ? 100 : Math.min(99, Math.floor(fraction * 100));
    if (!(dt > 0)) return;
    const overdue = !t.reported && fraction >= 1;
    if (!overdue) {
      t.scan -= dt;
      if (t.scan > 0 || !police) return;
      t.scan = .16;
      const chance = t.reported ? 1 : .03 + .32 * fraction ** 2 + (siren ? .08 : 0);
      if (!police.recognition.spotsTheft(police, car, t.passes, chance)) return;
    }
    t.reported = true;
    this.progress = null;
    if (!wanted?.stars?.()) wanted?.add('kradez', undefined, null, overdue ? 'call' : 'police');
    police?.recognition?.remember(car);
    this.announce(t, law, overdue ? 'Dispečink ohlásil krádež' : undefined);
  }
}
