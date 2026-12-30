import { PRICE } from '../../prices.js';
import { regionId } from '../../regions.js';

const models = new Set([...PRICE.cars.map(c=>c.kind), ...Object.keys(PRICE.showroom)]);
const uint = (x, max) => Number.isInteger(x) && x >= 0 && x <= max;
const bounded = (x, max) => Number.isFinite(x) && Math.abs(x) <= max;
const token = x => uint(x,0xffffffff) && x > 0;
const session = n => Number.isSafeInteger(n) && n > 0;
const user = id => typeof id === 'string' && /^[\w:-]{1,40}$/.test(id);
export const ticket = () => crypto.getRandomValues(new Uint32Array(1))[0] || 1;
export const near = (a,b,r) => Math.abs(a.y-b.y) < 2.4 && (a.x-b.x)**2 + (a.z-b.z)**2 < r*r;
const placed = a => bounded(a.x,1e6) && bounded(a.z,1e6) && bounded(a.y,5000);

// The relay owns 'from' (the Map key), 'joined' and membership. No account
// ID supplied by the payload itself has any authority to declare ownership.
export function connected(net) {
  return !!net?.online && user(net.uid) && session(net.net?.joined);
}
export function live(net,uid) {
  if (!connected(net) || !user(uid) || uid === net.uid || !net.peers.has(uid)) return;
  const r = net.remotes.get(uid), s = r?.state, age = performance.now() - r?.lastSeen;
  if (r?.uid === uid && s?.sync === 1 && session(s.joined) && age >= 0 && age < 3000 &&
      (s.rg ?? 'cz') === regionId() && placed(s)) return s;
}

export function validOffer(o) {
  return !!o && token(o.id) && models.has(o.k) && uint(o.c,0xffffff) && uint(o.l,255) &&
    placed(o) && bounded(o.h,3.15) && uint(o.m,15) &&
    (o.u == null ? o.n == null && o.grant == null : user(o.u) && token(o.n) && token(o.grant));
}
export function offer(car,m) {
  const h = Math.atan2(Math.sin(car.heading),Math.cos(car.heading));
  const o = {id:ticket(),k:car.kind,c:car.color,l:car.look ?? 0,x:car.x,y:car.y,z:car.z,h,m};
  return validOffer(o) ? o : null;
}
export function matches(o,ref) {
  return validOffer(o) && ref.id === o.id && ref.k === o.k && ref.l === o.l &&
    ref.c === o.c && ref.m === o.m && o.h === ref.h && near(o,ref,.05);
}
export function request(net,s,o) {
  const a = s?.takeCar;
  if (!a || a.u !== net.uid || a.id !== o.id || !token(a.n) || !uint(a.stage,3) ||
      s.down || !session(s.joined)) return;
  // The driver must have received the owner's fresh reservation before
  // attempting to use it. A cached park descriptor cannot take a car away.
  if (a.stage && (!token(o.grant) || a.grant !== o.grant)) return;
  if (a.stage < 2) return !s.veh && near(s,o,5) ? a : null;
  const v = s.veh;
  // Match a private, driver-only ride, never another car of the same colour.
  if (v?.k === 'car' && v.st === 0 && v.kd === o.k && v.cid == null &&
      v.pk == null && v.pickup == null && uint(v.cl,0xffffffff) && (v.cl & 0xffffff) === o.c &&
      (v.cl >>> 24) === o.l && typeof v.ride === 'string' &&
      /^ride:\d{1,10}-\d{1,10}-\d{1,10}$/.test(v.ride) &&
      bounded(v.x,1e6) && bounded(v.z,1e6) && Math.hypot(s.x-v.x,s.z-v.z) < 4) return a;
}
