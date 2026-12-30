import { wheelPoint } from './ground-contact.js';

// Baked axles, measured from the fifth wheel in semitrailer.js.
const AXLES = [8.75,10.1,11.45];

// Use the same contact point for damage and sparks, including displaced
// mounts, the steering vehicle's attitude and the articulated trailer.
export function tyreFoot(out,car,i) {
  const {x,y,z,heading:h,_tr:t} = car;
  const c = Math.cos(h), s = Math.sin(h);
  const pitch = car._gp || 0, roll = car._gr || 0;
  let a,b;
  if (i<4) {
    wheelPoint(out,car,i,c,-s);
    const w = car.wheels[i].position;
    a = w.x;
    b = w.z;
  } else {
    const pin = t.grp.position.z, cs = Math.cos(t.psi), sn = Math.sin(t.psi);
    const side = i%2 ? 1.025 : -1.025, back = AXLES[(i-4)>>1];
    out.x = x+s*pin+cs*side+sn*back;
    out.z = z+c*pin-sn*side+cs*back;
    a = (out.x-x)*c-(out.z-z)*s;
    b = (out.x-x)*s+(out.z-z)*c;
  }
  out.y = y+Math.sin(roll)*Math.cos(pitch)*a-Math.sin(pitch)*b;
  return out;
}
