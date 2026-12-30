// Filter before sending and again on the relay. The relay supplies the name.
const bounded = (n, limit) => Number.isFinite(n) && Math.abs(n) <= limit;
const number = (n, limit) => bounded(n, limit) ? n : 0;
const point = p => bounded(p?.x, 2000000) && bounded(p?.z, 2000000) && bounded(p?.y ?? 0, 30000);
function vehicle(v) {
  if (!point(v) || !['car', 'heli', 'jet', 'train'].includes(v.k) ||
      typeof v.kd !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(v.kd) ||
      ['constructor', '__proto__', 'prototype'].includes(v.kd)) return null;
  return { k: v.k, kd: v.kd, cl: Number.isInteger(v.cl) ? v.cl >>> 0 : 0,
    x: v.x, z: v.z, h: number(v.h, 1e5), sp: number(v.sp, 1000),
    st: Number.isInteger(v.st) && v.st >= 0 && v.st <= 15 ? v.st : 0,
    ...(Number.isFinite(v.y) ? { y: v.y } : {}) };
}

export function motion(p, region, name) {
  if (!point(p) || (p.rg ?? 'cz') !== region) return null;
  return { x: p.x, y: p.y ?? 0, z: p.z, rg: region, ...(name ? { nm: name } : {}),
    h: number(p.h, 1e5), s: number(p.s, 1000), vx: number(p.vx, 1000), vz: number(p.vz, 1000),
    wt: number(p.wt, 10), veh: vehicle(p.veh), wear: Number.isSafeInteger(p.wear) ? p.wear : 0,
    ...(typeof p.ap === 'string' && p.ap.length <= 128 ? { ap: p.ap } : {}) };
}
