import { tierOf } from '../access.js';
import { equipment, LOCK } from './equipment.js';
import { alarms } from './alarm.js';
import { reports } from './reports.js';
import { connected } from './protocol.js';
import { guestSide } from './guest.js';
import { ownerSide } from './owner.js';
import { securityPhone } from './phone.js';

const events = new Set(['attempt','mistake','unlock','ignition','drive','cancel','sold']);

export function createTheftSecurity(host) {
  const ctx = {enabled:()=>true,owned:()=>null,parked:()=>[],driving:()=>null,notify:()=>{},
    law:()=>null,peds:()=>null,police:()=>null,...host};
  const {net,enabled} = ctx;
  const gear = equipment(ctx), alarm = alarms(), law = reports(ctx,alarm);
  const owner = ownerSide(ctx,gear,(message,c)=>app.alert(message,c),alarm);
  const guest = guestSide(ctx,alarm), app = securityPhone(ctx,gear,owner);
  let disposed = false, elapsed = 0;

  const channel = {
    packet() {
      if (disposed || !enabled() || !connected(net)) return;
      const guard = owner.offer(), takeCar = guest.claim();
      if (guard || takeCar) return {guard,takeCar};
    },
  };
  if (net) net.theftSecurity = channel;

  function tier(car,baseTier) {
    const base = Number.isFinite(baseTier) ? Math.round(baseTier) : 1;
    const m = car?.owned && ctx.owned() === car ? gear.read() : guest.mods(car);
    return Math.max(1,Math.min(5,base + (m & LOCK ? 2 : 0)));
  }

  function step(dt) {
    if (disposed || !(dt > 0) || !Number.isFinite(dt)) return;
    alarm.step(dt);
    if (enabled()) law.step(dt);
    app.step(dt);
    elapsed += dt;
    if (elapsed < .10) return;
    gear.read();
    if (net) {
      const online = enabled() && connected(net);
      owner.step(elapsed,online);
      guest.step(elapsed,online);
    }
    elapsed = 0;
  }

  function event(car,kind,severity=0) {
    if (disposed || !car || car.owned || car.story || car.proxy || !events.has(kind) ||
        (!enabled() && kind !== 'cancel')) return false;
    if (!guest.event(car,kind)) return false;
    law.event(car,kind,severity,guest.mods(car),tier(car,tierOf(car)));
    return true;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (net?.theftSecurity === channel) delete net.theftSecurity;
    owner.end();
    guest.dispose();
    alarm.dispose();
    app.dispose();
  }
  const eligible = c => !!c && !c.owned && !c.story && !c.proxy && !disposed && enabled();
  return {step,event,tier,dispose,screen:app.screen,
    protectedCar:c=>!!(c?.securityCopy || c?.proxy || (c?.owned && c !== ctx.owned())),
    canAttempt:c=>eligible(c) && guest.canAttempt(c),
    authorized:c=>eligible(c) && guest.authorized(c)};
}
