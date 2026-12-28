import { ease } from './parts.js';

const mix = (a,b,u) => a+(b-a)*u;

// On foot in main.js the 5 m boom starts 80 cm above the aim point.
// Match that projection before lens.js hands control back to the live rig.
export const walkRadius = 5*Math.cos(.26);
export const walkRise = .8 + 5*Math.sin(.26);
const walkLength = Math.hypot(walkRadius,walkRise);
const end = 8.46;

export function walkFov(mobile) {
  // Undo the portrait allowance applied by lens.js. main.js uses the
  // viewport aspect too, including after a phone rotates during playback.
  const aspect = globalThis.innerWidth/globalThis.innerHeight;
  if (!Number.isFinite(aspect)) return mobile ? 35 : 55;
  return 55/(1+.82*Math.max(0,1-aspect/1.6));
}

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
  const u = arc((t-start)/(end-start));
  const angle = mix(reduced ? .36 : -.18,Math.PI,u) + heading;
  const settle = ease(start+.42,end,t);
  const lift = t>4 && u<.74 ? crossing(ctx.traffic?.cars,pos.x,pos.z) : 0;
  const above = lift*ease(4,4.92,t)*(1-ease(.1,.74,u));
  const near = ease(start-.15,start+1.15,t);
  // Follow one contracting arc. Swing the boom up over a crossing bus
  // without shortening it at the kerb and then backing away from the face.
  const length = mix(mobile ? 6 : 5.56,walkLength,ease(start-.15,end,t));
  const pitch = mix(Math.asin(mix(1.29,walkRise,settle)/length),1.22,above);
  const distance = length*Math.cos(pitch);
  const aim = py+mix(1.04,1.5,settle);
  const car = ctx.loanCar;
  const gap = car ? Math.hypot(car.x-pos.x,car.z-pos.z) : Infinity;
  const share = gap<6 ? (mobile ? .66 : .49)*(1-near)*(1-above) : 0;
  // Open the lens on the road crossing. Holding the gameplay field of
  // view through the turn avoids a second apparent retreat at the end.
  const lens = walkFov(mobile);
  return {
    eye:[pos.x-distance*Math.sin(angle),aim+length*Math.sin(pitch),
      pos.z-distance*Math.cos(angle)],
    target:[share ? mix(pos.x,car.x,share) : pos.x,aim,
      share ? mix(pos.z,car.z,share) : pos.z],
    fov:mobile && gap<6 ? mix(55,lens,near) : lens,
  };
}
