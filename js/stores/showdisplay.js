import { SHOW_CARS } from './showlayout.js';
import { occupied, personInBay } from './showlot.js';

// A branch can only stream one exhibition floor at a time. Never exchange
// a bay underneath a pedestrian, an occupied vehicle or another player.
function clear(h,entry) {
  const {st,car}=entry;
  if (car._show.gone || car.damage || h.hasCargo?.(car) || Math.abs(car.speed)>.01 ||
      Math.hypot(car.x-st.x,car.z-st.z)>.1) return false;
  const bay={x:st.x,z:st.z,nx:-Math.sin(st.heading),nz:-Math.cos(st.heading)};
  if (personInBay(bay,h.player.pos)) return false;
  for (const p of h.world.stores.peers?.values() ?? []) {
    if (p.state?.veh ? occupied(bay,p) : personInBay(bay,p)) return false;
  }
  for (const people of [h.traffic?.people,h.traffic?.walkers,h.traffic?.actors]) {
    if (people) for (const p of people) if (personInBay(bay,p.pos ?? p)) return false;
  }
  for (const other of h.vehicles.cars) {
    if (other!==car && occupied(bay,other)) return false;
  }
  return true;
}

export function changeFloor(h,shop) {
  if (!shop.stock || shop.floors<2) return false;
  const entries = [...shop.cars].sort((a,b)=>a.st.slot-b.st.slot);
  // Preflight the complete row before changing any car or label.
  if (!entries.length || entries.some(e=>!shop._onStand(e) || !clear(h,e))) return false;
  const next=(shop.floor+1)%shop.floors;
  for (const [i,e] of entries.entries()) {
    // The last floor wraps back to the start, so no bay is left empty.
    const kind=shop.stock[(next*entries.length+i)%shop.stock.length];
    shop.exhibit(e,kind,SHOW_CARS[kind].color);
  }
  shop.floor=next;
  return true;
}

// The placard in front of a car wins over an adjacent door. Away from the
// cards use distance to the actual body, so long cars work from either end.
export function nearbyDisplay(shop,p) {
  const spec = shop._nearSpec?.(p.x,p.z);
  let nearest=null, best=1.48;
  for (const entry of shop.cars) {
    const {st,car}=entry;
    const dx=p.x-car.x,dz=p.z-car.z;
    if (dx*dx+dz*dz>20 || car._show.gone || !shop._onStand(entry)) continue;
    if (spec?.slot===st.slot) return {entry,spec:true};
    const s=Math.sin(car.heading),c=Math.cos(car.heading);
    const length=Math.abs(dx*s+dz*c)-SHOW_CARS[car.kind].len/2;
    const width=Math.abs(dx*c-dz*s)-SHOW_CARS[car.kind].wid/2;
    const d=Math.hypot(Math.max(0,length),Math.max(0,width));
    if (d<best) { best=d; nearest={entry,spec:false,d}; }
  }
  return nearest;
}
