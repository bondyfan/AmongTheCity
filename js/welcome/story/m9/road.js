import { distance } from '../../kuba/route.js';

// Tile -18_-2. The west driveway runs OUT of the parking house. The
// eastern one, where 8 ends, stays available for the player's own car.
const mouth = {x:-83746.6,z:-8253.5};
const h = Math.atan2(-6.4,-31.4);
const c = Math.cos(h), s = Math.sin(h);
export function ramp(m, right = 0) {
  return {x:mouth.x - s*m + c*right, z:mouth.z - c*m - s*right, h};
}
export function local(p) {
  const x = p.x-mouth.x, z = p.z-mouth.z;
  return {m:-x*s-z*c, right:x*c-z*s};
}
export const stop = ramp(16);
export const pillar = ramp(16, 2.85);
export const outside = {x:-82574.9,z:-7460.2}; // outbound Olomoucká, towards the D11
export const line = 26;
export function still(car) {
  return !car.air && !car.airborne && Math.hypot(car.speed, car._lat ?? 0)<.42 &&
    (car.vGround ?? 0)<.45 && Math.abs(car.yaw ?? 0)<.14;
}
export function atDoor(car, person) {
  const dx = person.x-car.x, dz = person.z-car.z;
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading);
  const x = dx*cos-dz*sin, z = dx*sin+dz*cos;
  return x>car.wid/2+.38 && x<4.8 && Math.abs(z)<2.45 &&
    Math.cos(car.heading-h)>.65 && Math.abs(local(car).right)<2;
}

// The red barrier always catches a missed stop. Only a fresh accelerator
// press after the warning can open it. Backing up still rescues Kuba.
export function barrier() {
  let released = false, age = 0, opening = false;
  return {
    step(car, gas, dt, acceleratorKey=false) {
      const {m, right} = local(car);
      if (m < line-3.6) {
        age = 0;
        opening = released = false;
        return 'approach';
      }
      if (!opening) {
        age += dt;
        if (gas<.05 && !acceleratorKey && age>.8) released = true;
        if (released && gas>.2) opening = true;
        else if (m>=line-2.7 && (gas>=0 || car.speed>0)) return 'hold';
      }
      if (opening && m>=line && Math.abs(right)<2.8 && car.speed>0 && Math.cos(car.heading-h)>.55)
        return 'depart';
      return 'warning';
    },
    get open() { return opening; },
    get ready() { return released; },
  };
}

// A pair of drivers follows the actual line just driven, including the
// correct deck at interchanges. Their speed is limited, so the gap is
// earned on straights and spent in bends or at a roadblock.
export function pursuit(origin) {
  const path = [];
  let metres = 0, last = null, front = 0, speed = 0, close = 0, away = 0;
  function sample(mark) {
    if (mark<0 || path.length<2) return null;
    let i = 1;
    while (i<path.length-1 && path[i].at<mark) i++;
    const a=path[i-1], b=path[i], t=(mark-a.at)/(b.at-a.at);
    return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,
      heading:Math.atan2(a.x-b.x,a.z-b.z)};
  }
  return {
    step(car,dt) {
      const move = last ? distance(last,car) : 0;
      if (move>35) return {outcome:'jump'};
      if (!last || move>=1.15) {
        metres += move;
        path.push(last = {x:car.x,y:car.y,z:car.z,at:metres});
      }
      if (metres<29) return {gap:0, cars:[]};
      const gap = metres-front;
      speed = Math.max(0, Math.min(20.5, speed+dt*5.2, (gap-5.8)*1.7));
      front += speed*dt;
      // Retire samples, keeping only the nearest stretch of road even
      // during a long detour. The second BMW trails the first by 15 m.
      while (path.length>2 && path[1].at<front-17) path.shift();
      const cars = [sample(front),sample(front-15)];
      const separation = distance(cars[0],car);
      const near = separation<11 && Math.abs(cars[0].y-car.y)<3;
      close = near && Math.abs(car.speed)<4 ? close+dt : Math.max(0,close-dt*2);
      away = separation>70 && distance(origin,car)>480 ? away+dt : 0;
      if (gap>230) front = metres-230;
      return {cars,gap:Math.round(separation),close,
        outcome:close>7 ? 'caught' : away>=2.4 ? 'free' : null};
    },
  };
}

// Right lane of Palackého třída on tile 0_-1, eastbound. Wait for a
// space, never move an existing driver out of the way.
export function homeSpace(cars) {
  const h = Math.atan2(-76.8,37.9);
  for (const x of [696,710,682,726]) {
    const p = {x:x+Math.cos(h)*1.6, z:-398.6-(x-664)*37.9/76.8-Math.sin(h)*1.6, h};
    if (![...cars].some(car => distance(p,car)<5+car.len/2)) return p;
  }
}
