import { HIDEOUT } from '../m5/site.js';

export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
export const clamp = k => Math.min(1,Math.max(0,k));
export function offset(p, side, back) {
  const h = p.heading ?? p.h, c = Math.cos(h), s = Math.sin(h);
  return {x:p.x+c*side+s*back, z:p.z-s*side+c*back};
}

// Never push the arriving player's car out of the bay. There are three
// positions on paved[627], then space to the north alongside Hůrka.
export function parking(ctx) {
  const cars = new Set([ctx.game.car, ...ctx.parked, ...ctx.traffic.cars]);
  const options = [0,-6.8,6.8].map(back=>({...offset(HIDEOUT,0,back),h:HIDEOUT.h}));
  for (const n of [16,24,32,40,48]) {
    options.push({x:3985.3+n*.561+3.1, z:-2016.3-n*.828+2.1,h:-.596});
  }
  return options.find(p => {
    if (!ctx.game.car && distance(p,ctx.player.pos)<2.6) return false;
    for (const car of cars) {
      if (car && distance(p,car) < (car.len ?? 5)*.5+2.9) return false;
    }
    return true;
  });
}

// CZ 0_-1. Follow Hůrka, turn left at the garages and leave the
// service road on the right fork by the small building before the bridge.
export const TURN = {x:4220.7,z:-2385.7};
export const BEND = {x:4186.3,z:-2453.4};
export const HUT = {x:3716.1,z:-2572.5};
export const FOREST = {x:3681.75,z:-2577.04,h:1.318};
const road = [
  [3985.3,-2016.3],[4074.2,-2147.4],[4106,-2211],[4116.2,-2233.5],
  [4140.6,-2301.7],[4146.4,-2313.6],[4153.5,-2325.7],[4164,-2340],
  [4184.6,-2359.5],[TURN.x,TURN.z],[4211.2,-2420],[4208.4,-2426.6],
  [4202.2,-2436.6],[4193.9,-2446.3],[BEND.x,BEND.z],[4079.4,-2536.1],
  [4058.1,-2550.8],[4039.7,-2561.6],[4023,-2569.8],[3994.6,-2582.1],
  [3974.1,-2588.7],[3946.5,-2593.6],[3924.9,-2595.1],[3894.8,-2594.3],
  [3861.8,-2592.2],[3822.7,-2587.6],[HUT.x,HUT.z],[3699.6,-2572.7],
  [3670.6,-2579.6],
];

// Distance along the same road, not a straight pursuit through fences.
export function course() {
  let total=0;
  const segments=road.slice(1).map(([bx,bz],i)=>{
    const [x,z]=road[i], dx=bx-x, dz=bz-z, len=Math.hypot(dx,dz);
    const segment={x,z,dx,dz,len,at:total,h:Math.atan2(-dx,-dz)};
    total+=len;
    return segment;
  });
  function project(p) {
    let best=Infinity, progress=0;
    for (const {x,z,dx,dz,len,at} of segments) {
      const k=clamp(((p.x-x)*dx+(p.z-z)*dz)/(len*len));
      const d=(p.x-x-dx*k)**2+(p.z-z-dz*k)**2;
      if (d<best) { best=d; progress=at+k*len; }
    }
    return {progress,away:Math.sqrt(best)};
  }
  function at(m) {
    const s=segments.find(v=>m<=v.at+v.len) ?? segments.at(-1);
    const k=clamp((m-s.at)/s.len);
    return {x:s.x+k*s.dx,z:s.z+k*s.dz,h:s.h};
  }
  return {at,project,turn:project(TURN).progress,forest:project(FOREST).progress};
}

// Behind the workshop on the north side of the fork. The angled wall
// between (3702.9,-2578.4) and (3710.7,-2579.5) cuts the line of sight.
export function outOfSight(from, car) {
  if (from.x<=3703 || car.x>=3703) return false;
  const z = from.z+(car.z-from.z)*(from.x-3703)/(from.x-car.x);
  return z <= -2578.42 && z >= -2584.5;
}
