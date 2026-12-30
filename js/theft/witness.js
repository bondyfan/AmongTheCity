// Give one visible caller the phone. Keep the existing street schedule,
// especially for shared pedestrians. A recycled walker cannot inherit it.
const calls = new WeakMap();
const eligible = p => p?.state === 'walk' && !p.dead && !p.carried && !p.prop &&
  !p.fright && !p.calm && p.pose !== 2 && p.cit?.parts?.handR && !p.cit.hold?.R &&
  !p.cit.state?.actOn && p.cit.avatar?.kind !== 'child';

// A returning owner must be an actual adult approaching the parked car
// on a clear path, never a new body spawned next to the player.
function returning(p,car) {
  const dx = car.x-p.x, dz = car.z-p.z, d = Math.hypot(dx,dz);
  return p.speed > .35 && d > 1 && d < 6 && /^(m|f)(30|60)$/.test(p.arch) &&
    -dx*Math.sin(p.heading)-dz*Math.cos(p.heading) > .86*d;
}

export function beginWitnessCall(call,car) {
  const mayReturn = !car.securityCopy && !car.police && !call.incident.stolen &&
    call.incident.draw % 4 === 0;
  let d = Infinity, caller;
  for (const p of call.callers) {
    if (!eligible(p)) continue;
    if (mayReturn && returning(p,car)) {
      caller = p;
      call.owner = true;
      break;
    }
    const r = (p.x-car.x)**2 + (p.z-car.z)**2;
    if (r < d) { caller = p; d = r; }
  }
  if (!caller) return;
  call.actor = caller;
  calls.set(caller,{pid:caller.pid,call,body:caller.cit});
}

export function witnessAge(p) {
  const entry = calls.get(p);
  if (entry && entry.pid === p.pid && entry.body === p.cit && eligible(p)) return entry.call.age;
}

export function endWitnessCall(call) {
  if (call.actor && calls.get(call.actor)?.call === call) calls.delete(call.actor);
  call.incident.call = null;
}
