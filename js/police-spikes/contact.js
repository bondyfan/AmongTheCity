import { breakCarPart } from '../shot-car.js';
import { strikeSound } from '../shot-sound.js';

// Trailer tyres are baked into the articulated mesh (semitrailer.js).
// Their indices continue the tractor's FL, FR, RL, RR in flat-tyres.js.
const AXLES = [8.75,10.1,11.45];

function crossed(strip, a, b) {
  // Clip a wheel's swept path against the finite footprint of the teeth.
  // Interpolate elevation at contact, not at either end of a fast step.
  if (!Number.isFinite(a.height+b.height+a.along+b.along+a.across+b.across)) return false;
  let lo = 0, hi = 1;
  for (const axis of ['across','along','height']) {
    const half = axis === 'across' ? strip.width/2 : axis === 'along' ? .115 : .34;
    const delta = b[axis]-a[axis];
    if (Math.abs(delta) < 1e-8) {
      if (Math.abs(a[axis]) > half) return false;
    } else {
      const first = (-half-a[axis])/delta, last = (half-a[axis])/delta;
      lo = Math.max(lo,Math.min(first,last));
      hi = Math.min(hi,Math.max(first,last));
      if (lo > hi) return false;
    }
  }
  return true;
}

function track(point,p,x,y,z) {
  const dx = x-p.x, dz = z-p.z;
  point.along = dx*p.dx + dz*p.dz;
  point.across = -dx*p.dz + dz*p.dx;
  point.height = y-p.y - point.across*Math.tan(p.roll ?? 0);
}

function sample(out,p,car) {
  const {x,y,z,heading:h,_tr:t} = car;
  const c = Math.cos(h), s = Math.sin(h);
  const pitch = Math.sin(car._gp ?? 0), roll = Math.sin(car._gr ?? 0);
  for (let i=0;i<4;i++) {
    // Includes displaced mounts after impacts and the tractor's offset.
    const w = car.wheels[i].position;
    track(out[i],p,x+c*w.x+s*w.z,y+roll*w.x-pitch*w.z,z-s*w.x+c*w.z);
  }
  if (t) {
    const pin = t.grp.position.z, cs = Math.cos(t.psi), sn = Math.sin(t.psi);
    for (let i=0;i<6;i++) {
      const a = i%2 ? 1.025 : -1.025, b = AXLES[i>>1];
      track(out[4+i],p,x+s*pin+cs*a+sn*b,y+roll*a-pitch*(pin+b),z+c*pin-sn*a+cs*b);
    }
  }
}

export function wheelSweep(strip, car) {
  const points = () => Array.from({length:car._tr ? 10 : 4},()=>({}));
  let before = points(), after = points();
  let x = car.x, z = car.z, speed = car.speed, grounded = !car.air;
  sample(before,strip,car);
  return dt => {
    sample(after,strip,car);
    const dist = Math.hypot(car.x-x,car.z-z);
    const reach = 1 + dt*(Math.max(Math.abs(speed),Math.abs(car.speed)) + Math.abs(car._lat || 0) + 4);
    let popped = false;
    if (grounded && !car.air && dist <= reach && Number.isFinite(car.y)) {
      for (let i=0;i<before.length;i++) {
        const a = before[i], b = after[i];
        if (a.along === b.along && a.across === b.across) continue;
        if ((car.flatTyres & (1<<i)) || !crossed(strip,a,b)) continue;
        // The same path as a crushed wheel calls puncture(), deforms this
        // vehicle's tyre and leaves body damage and all other tyres alone.
        breakCarPart({object:car,part:'tyre',index:i});
        popped = true;
      }
    }
    if (popped) strikeSound({puncture:true, point:strip, material:'rubber'});
    const tmp = before; before = after; after = tmp;
    x = car.x; z = car.z; speed = car.speed; grounded = !car.air;
  };
}
