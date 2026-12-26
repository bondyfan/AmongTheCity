import { ease } from './parts.js';

const mix = (a,b,u) => a+(b-a)*u;

// Integrate a smooth acceleration and braking ramp. Most of the pan
// travels at one angular speed, including the instant it passes the ear.
function arc(u) {
  const ramp = .23;
  const start = x => ramp*x**3*(1-.5*x);
  if (u<=0 || u>=1) return u<=0 ? 0 : 1;
  if (u<ramp) return start(u/ramp)/(1-ramp);
  if (u>1-ramp) return 1-start((1-u)/ramp)/(1-ramp);
  return (u-ramp*.5)/(1-ramp);
}

// The eastbound lane lies between the doors and the player. Allow room
// for the entire sweep, including a service approaching the near kerb.
function crossing(cars, x, z) {
  let lift = 0;
  for (const car of cars ?? []) {
    const lane = z-car.z;
    if (lane<1 || lane>8) continue;
    const tall = ['bus','trolleybus','truck','semi'].includes(car.kind);
    const edge = Math.abs(car.x-x)-(car.len ?? (tall ? 12 : 5))*.5;
    const weight = (1-ease(4.8,13,edge))*(1-ease(6,8,lane));
    lift = Math.max(lift,weight*(tall ? 1 : .53));
  }
  return lift;
}

export function orbit(ctx, py, t, mobile, reduced, start) {
  const {pos,heading=0} = ctx.player;
  const u = arc((t-start)/(8.46-start));
  // Approach just off the front, then pass on the west side, opposite
  // the parked Octavia. The last part of the pullback is purely radial.
  const angle = mix(reduced ? .36 : -.21,Math.PI,u);
  const pull = ease(.47,1,u);
  const settle = ease(7.05,9.32,t);
  const lift = t>4 && u<.73 ? crossing(ctx.traffic?.cars,pos.x,pos.z) : 0;
  const above = lift*ease(4,4.79,t)*(1-ease(.38,.73,u));
  const near = ease(start-.15,start+1.15,t);
  const approach = mix(mobile ? 5.86 : 4.64,reduced ? 4.1 : 3.38,near);
  // Draw in over the kerb so the line of sight clears the near roof
  // edge as well as the lens. Expand again alongside the player.
  const radius = mix(approach,1.27,above*(1-ease(.2,.53,u)));
  const distance = mix(radius,4.83,pull);
  const height = mix(2.33,4.52,above);
  const car = ctx.loanCar;
  const gap = car ? Math.hypot(car.x-pos.x,car.z-pos.z) : Infinity;
  const share = gap<6 ? (mobile ? .66 : .49)*(1-near)*(1-above) : 0;
  const wide = mobile && gap<6 ? 53+2*ease(4,5.1,t) : 37;
  const lens = mix(wide,mobile ? 32 : 39,near);
  const overhead = above*ease(4.68,start+.24,t)*(1-ease(.2,.53,u));
  return {
    eye:[pos.x-distance*Math.sin(angle+heading),py+mix(height,3.58,settle),
      pos.z-distance*Math.cos(angle+heading)],
    target:[share ? mix(pos.x,car.x,share) : pos.x,py+mix(1.04,1.5,settle),
      share ? mix(pos.z,car.z,share) : pos.z],
    fov:mix(mix(lens,mobile ? 24 : 28,overhead),mobile ? 35 : 55,settle),
  };
}
