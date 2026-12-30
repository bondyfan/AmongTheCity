import { SHOW_CARS } from './showlayout.js';
import { occupied, personInBay } from './showlot.js';

// A local display request never takes a car that somebody is using. The
// dimensions in showplan reserve the largest body and its mirrors on every
// plinth. Check live obstacles again before bringing a longer car in.
function clear(h,entry) {
  const {st,car}=entry;
  if (car._show.gone || car.damage || h.hasCargo?.(car) || Math.abs(car.speed)>.01 ||
      Math.hypot(car.x-st.x,car.z-st.z)>.1) return false;
  const nx=-Math.sin(st.heading), nz=-Math.cos(st.heading);
  const bay={x:st.x,z:st.z,nx,nz};
  if (personInBay(bay,h.player.pos)) return false;
  for (const p of h.world.stores.peers?.values() ?? []) {
    if (p.state?.veh ? occupied(bay,p) : personInBay(bay,p)) return false;
  }
  for (const other of h.vehicles.cars) {
    if (other!==car && occupied(bay,other)) return false;
  }
  return true;
}

export function displayModel(h,place,yard,kind,color,look) {
  if (!Object.hasOwn(SHOW_CARS,kind)) return;
  const stores=h.world.stores, pos=h.player.pos;
  const hall=place.front==null ? null : stores.list.find(r=>r.key===place.key);
  const indoor=hall?.full?.shop;
  const rows=indoor && stores.at(pos.x,pos.z)===hall ? [indoor,yard] : [yard,indoor];
  const entries=[];
  for (const shop of rows) {
    if (!shop) continue;
    const distance = e => Math.hypot(e.st.x-pos.x,e.st.z-pos.z);
    const list=shop.cars.filter(e=>shop._onStand(e) && clear(h,e));
    list.sort((a,b)=>distance(a)-distance(b));
    for (const entry of list) entries.push({shop,entry});
  }
  const target=entries[0];
  if (!target) return;
  // Exchange the donor and destination when both are on show. Even a
  // dealership with all fourteen cars keeps the rest of the line-up.
  const donor=entries.find(e=>e.entry.st.kind===kind);
  const old=target.entry.car;
  const car=target.shop.exhibit(target.entry,kind,color,look);
  if (!car) return;
  if (donor && donor!==target) donor.shop.exhibit(donor.entry,old.kind,old.color,old.look);
  h.player.heading=Math.atan2(pos.x-car.x,pos.z-car.z);
  h.camReset?.();
  const metres=Math.round(Math.hypot(car.x-pos.x,car.z-pos.z));
  const where=target.shop===indoor ? 'V hale' : 'Před prodejnou';
  stores.d.toast?.(SHOW_CARS[kind].name,{ icon:'🚗',sub:where+' · '+metres+' m · E nasednout' });
  return car;
}
