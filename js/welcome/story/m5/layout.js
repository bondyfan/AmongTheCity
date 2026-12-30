// Service yard in tile 1_0. The loading bay fits between warehouse 1189
// and lane 402, just north of building 1321. Its shutter faces the lane.
export const DOOR = { x: 4997, z: 650, h: Math.PI / 2 - .215 };
const c = Math.cos(DOOR.h), s = Math.sin(DOOR.h);
export const at = (u, v) => ({ x: DOOR.x + c*u + s*v, z: DOOR.z - s*u + c*v });
export function local({x,z}) {
  x -= DOOR.x;
  z -= DOOR.z;
  return { u:c*x-s*z, v:s*x+c*z };
}
export const dist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
export const CAR = { ...at(-14.8,5.6), h:Math.PI-.215 };
export const LOOKOUT = at(-12.2,3.8);
export const CABINET = at(-5.1,-5.7);
export const DESK = at(4.5,-4.7);
export const KEYS = [-3.6,0,3.6].map(u => at(u,-11.65));
export const inside = ({u,v}) => Math.abs(u)<6 && v<0 && v>-12.5;

export function tags(plate) {
  const values = ['5E4 2078','5E6 1383','5E2 6291'].filter(p=>p!==plate).slice(0,2);
  values.splice(Number(plate.slice(-2))%3,0,plate);
  return values;
}

// [centre u, centre v, width, depth]. Reuse these exact footprints for
// the meshes, the character and the car collision probes.
export const WALLS = [
  [-6,-6.25,.25,12.5],[6,-6.25,.25,12.5],[0,-12.5,12.25,.25],
  [-3.9,0,4.2,.25],[3.9,0,4.2,.25],
];
export const CRATES = [[-3.7,4.4,2.4,1.65],[3.7,4.4,2.4,1.65]];
export const FURNITURE = [[-5.3,-5.7,1,2.8],[4.72,-4.7,1.8,3.4],[0,-12,10,.64]];
const fixtures = [...WALLS,...CRATES,...FURNITURE];
const shutter = [0,0,3.6,.24];
export const HALF = 1.5;
export const sweep = t => Math.sin(t*.87)**3 * 5;
export function reach(u) {
  for (const [x,v,w,d] of CRATES) if (Math.abs(u-x)<=w/2) return v-d/2;
  return 9.5;
}
export function exposed({u,v},beam) {
  return v>0 && v<reach(u) && Math.abs(beam-u)<HALF;
}

function resolve(p,r,[x,z,w,d]) {
  const dx=p.u-x, dz=p.v-z;
  const a=w/2+r-Math.abs(dx), b=d/2+r-Math.abs(dz);
  if (a<=0 || b<=0) return false;
  if (a<b) p.u += dx<0 ? -a : a;
  else p.v += dz<0 ? -b : b;
  return true;
}

export function warehouseFloor(y,isOpen) {
  return {
    inside(x,z,feet) {
      return feet>=y-.55 && feet<y+4.3 && inside(local({x,z}));
    },
    carrying:()=>false,
    support(x,z,maxY) {
      if (Math.abs(x-DOOR.x)>20 || Math.abs(z-DOOR.z)>20 || maxY<y) return;
      if (inside(local({x,z}))) return y;
    },
    collide(pos,r=.34,opts) {
      if (Math.abs(pos.x-DOOR.x)>20 || Math.abs(pos.z-DOOR.z)>20) return false;
      const feet = opts?.yLo ?? opts?.y ?? y;
      if (feet>y+4.3 || feet<y-2) return false;
      const p=local(pos);
      let pushed=!isOpen() && resolve(p,r,shutter);
      for (const f of fixtures) if (resolve(p,r,f)) pushed=true;
      if (pushed) Object.assign(pos,at(p.u,p.v));
      return pushed;
    },
  };
}
