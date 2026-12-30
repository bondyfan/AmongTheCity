import { breakCarPart } from '../shot-car.js';
import { strikeSound } from '../shot-sound.js';
import { tyreFoot } from '../tyre-footprint.js';
import { offroadWheels } from '../offroad-contact.js';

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

function sample(out,p,car) {
  const wheels = offroadWheels(car);
  for (let i=0;i<out.length;i++) {
    const point = tyreFoot(out[i],car,i);
    const dx = point.x-p.x, dz = point.z-p.z;
    point.along = dx*p.dx + dz*p.dz;
    point.across = -dx*p.dz + dz*p.dx;
    point.height = point.y-p.y - point.across*Math.tan(p.roll ?? 0);
    point.lifted = wheels[i]?.grounded === false;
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
        if (a.lifted || b.lifted || (a.along === b.along && a.across === b.across)) continue;
        if ((car.flatTyres & (1<<i)) || !crossed(strip,a,b)) continue;
        // The same path as a crushed wheel calls puncture(), deforms this
        // vehicle's tyre and leaves body damage and all other tyres alone.
        breakCarPart({object:car,part:'tyre',index:i});
        popped = true;
      }
    }
    if (popped) strikeSound({puncture:true, point:car, material:'rubber'});
    const tmp = before; before = after; after = tmp;
    x = car.x; z = car.z; speed = car.speed; grounded = !car.air;
  };
}
