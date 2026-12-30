import { maskTraffic } from './pursuit/traffic.js';
import { sweep, crossing as crossingTime } from './terminal/sweep.js';
import { island } from './flights/forecourt.js';
import { afi, station } from './flights/paths.js';
import { windowFlight } from './flights/window.js';

export function createFlights({ctx,root,ground,mobile,reduced}) {
  let street, closed=false;
  const crossing=maskTraffic(ctx,car=>Math.abs(car.x-16)<23 && car.z< -121 && car.z> -155);
  function prepare(name) {
    if (closed) return false;
    if (name==='window') street ??= windowFlight(ctx,root,ground,mobile,reduced);
    return name==='island' || name==='window' || name==='station' || name==='afi';
  }
  function sample(name,u,from,to) {
    if (!Number.isFinite(u) || !prepare(name)) {
      street?.hide();
      return null;
    }
    u=Math.max(0,Math.min(1,u));
    if (name==='window') return street.sample(u,from);
    street?.hide();
    if (name==='island') { crossing.frame(); return island(u,to,ground); }
    if (name==='station' && from && to && !reduced) return sweep(ctx,ground,(u-1)*crossingTime,mobile);
    return name==='afi' ? afi(u,from,to,reduced) : station(u,to,reduced);
  }
  function dispose() {
    if (closed) return;
    closed=true;
    crossing.restore();
    street?.dispose();
    street=null;
  }
  function endWindow() {
    if (!mobile) return street?.hide();
    street?.dispose();
    street=null;
  }
  return {prepare,sample,dispose,endWindow};
}
