import { hash32 } from '../../seeded.js';
import { POLICE_R } from '../../crimelaw.js';
import { ALARM, GPS } from './equipment.js';

// The plate on the mesh is also the plate read by the police radio. Paint
// twins can share it, so it only confirms an ID, never substitutes for one.
export const plate = c => c?.mesh?.userData?.registration;
const identity = car => Number.isInteger(car.parkIdx) ? 'p:' + car.parkIdx : car.cid || car;
const same = (car,t) => car.kind === t.kind && (!t.plate || !plate(car) || t.plate === plate(car));
const flag = t => t.plate ? ' · ' + t.plate : '';

export function reports({law,police,peds,player,driving,notify},alarm) {
  let now = 0, next = 0, current = null;
  const cases = new Map();

  function find(c) {
    const key = identity(c);
    // RoomCars.start can assign a persistent id after the door puzzle.
    if (key !== c && cases.has(c)) {
      const t = cases.get(c);
      cases.delete(c);
      cases.set(key,t);
    }
    const t = cases.get(key);
    return t && same(c,t) ? t : null;
  }

  function observe(c,t) {
    // Keep a station lock, its witnesses and the ensuing drive on one
    // incident, even if the driver waits until the lock attempt expires.
    const lawNow = law();
    const incident = c.stationPatrol ? lawNow?.emergency?.incident(c) ?? t : t;
    if (incident.reported || now < t.noticeAt) return;
    // The host's sight checks include the road deck and walls. A quiet
    // attempt is suspicious only up close. Noise brings a larger audience.
    const radius = alarm.active(c) ? 40 : Math.min(30,8+t.noise*16+(t.stolen ? 7 : 0));
    lawNow?.observeTheft(c,radius,incident);
  }

  function event(c,kind,severity,mods,tier) {
    if (kind === 'sold' || kind === 'cancel') {
      if (current === c) current = null;
      if (kind === 'sold') {
        alarm.stop(c);
        cases.delete(identity(c));
      }
      return;
    }
    let t = find(c);
    if (!t) {
      const key = identity(c);
      if (cases.size >= 48) cases.delete(cases.keys().next().value);
      const draw = hash32([c.kind,c.color,key === c ? Math.round(c.x)+'/'+Math.round(c.z) : key].join('|'));
      const armed = c.securityCopy ? mods & ALARM : draw % 100 < [0,14,28,54,78,100][tier];
      t = {kind:c.kind,plate:plate(c),draw,armed,noise:0,noticeAt:now+1.6};
      cases.set(key,t);
    }
    t.until = now + (t.stolen ? 300 : 40);
    current = c;
    t.watchUntil = kind === 'unlock' ? now + 2 : Infinity;
    if (kind === 'mistake') t.noise += .2 + Math.min(1,Math.max(0,severity || 0));
    if (kind !== 'attempt') t.noticeAt = now;
    if (kind === 'ignition') t.noise += .12;
    // Ordinary vehicles have predictable sensitivity. An installed owner
    // alarm also detects a clean attempt, before the first mistake.
    if (t.armed && !t.sounded && (c.securityCopy || t.noise >= .95-tier*.11)) {
      t.sounded = true;
      t.noticeAt = now;
      alarm.start(c);
      notify('Spustil se alarm' + flag(t));
      peds()?.panic?.(c.x,c.z,12);
    }
    if (kind === 'drive' && !t.stolen) {
      t.stolen = true;
      t.until = now + 300;
      t.watchUntil = now + 2;
      // A parked vehicle can be reported missing without anyone identifying
      // the driver. This records the vehicle only. No immediate heat or GPS
      // fix for police unless someone actually saw what happened.
      t.missing = now + (mods & GPS ? 4 : t.sounded ? 14 : 50 + t.draw % 41);
    }
    observe(c,t);
  }

  function step(dt) {
    now += dt;
    if (now < next || !cases.size) return;
    next = now + .34;
    const c = driving(), lawNow = law();
    if (current) {
      const t = find(current);
      if (!t || current.owned || current.gone || now > t.watchUntil ||
          (t.stolen && c !== current) || (player?.pos && c !== current &&
          Math.hypot(current.x-player.pos.x,current.z-player.pos.z) > 5)) current = null;
      else {
        if (!t.stolen) t.until = now + 40;
        observe(current,t);
      }
    }
    for (const [key,t] of cases) if (now >= t.until && !t.call) cases.delete(key);
    // Dispatch, identification and the delayed report for a stolen patrol
    // belong to EmergencyThefts. Keep the ordinary missing-car timer separate.
    if (!c || c.stationPatrol || c.owned || !lawNow || lawNow.vitals?.down?.()) return;
    const t = find(c);
    if (!t?.stolen || (!t.reported && now < t.missing)) return;
    if (!t.listed) {
      t.listed = true;
      notify('Policie pátrá po voze' + flag(t));
    }
    if (lawNow.wanted?.stars?.() > 0) {
      // Preserve the existing pursuit's visibility and vehicle switching.
      // Let the patrol's own calibrated line-of-sight scan identify it.
      police()?.recognition?.known.add(c.cid || identity(c));
      return;
    }
    if (now < t.nextSight || !lawNow.policeAt(c.x,c.z,POLICE_R,c.y)) return;
    t.nextSight = now + 15;
    t.reported = true;
    lawNow.wanted?.add('kradez',undefined,null,'police');
    notify('Hlídka poznala hledaný vůz' + flag(t));
  }

  return {event,step};
}
