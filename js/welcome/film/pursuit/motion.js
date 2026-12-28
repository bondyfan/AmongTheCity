import { ease } from '../cut.js';

export const HIT = 6;
const limit = (x, bound) => Math.max(-bound, Math.min(bound, x));

// Hold the first few tenths of the recoil a little longer, then integrate
// a smooth return to real time. Everything in the street uses this clock.
export function streetTime(t) {
  const u = Math.max(0, Math.min(1, (t - HIT - .46) / .76));
  return t - .38 * (Math.max(0, Math.min(t - HIT, 1.22)) - .76 * u**3 * (1 - .5*u));
}

// Palackého runs along +x. Hlaváčova leaves to the right, along +z.
// Marks specify seconds, metres and m/s. Match both position and velocity
// at each mark, including the two ends of the drifting car's circular arc.
export function run(keys, t) {
  let k = 1;
  while (k < keys.length - 1 && t > keys[k][0]) k++;
  const [start, x, z, vx, vz] = keys[k-1], [end, X, Z, V, W] = keys[k];
  const d = end - start, u = (t - start) / d, h = u*u*(3 - 2*u);
  const l = u*(1-u)**2, r = u*u*(u-1);
  const dh = 6*u*(1-u) / d, dl = 1 - 4*u + 3*u*u, dr = 3*u*u - 2*u;
  return {
    x: x + (X-x)*h + d*(vx*l + V*r), z: z + (Z-z)*h + d*(vz*l + W*r),
    vx: (X-x)*dh + vx*dl + V*dr, vz: (Z-z)*dh + vz*dl + W*dr,
  };
}

const approach = [
  [0, -97, 1.38, 23.8, .8],
  [1.32, -65.2, 2.48, 24.2, -.55],
  [2.55, -36.1, .52, 22.8, -1.73],
  [4.1, -10.8, -1.2, 10.4, 0],
];
const radius = 10.4, exit = 4.1 + Math.PI/2;
const straight = [
  [exit, -.4, 9.2, 0, radius],
  [7.6, -2.63, 37, -.16, 18.3],
  [10.2, -1.68, 96, -.2, 26.4],
];
function getaway(t) {
  const arc = t - 4.1, s = Math.sin(arc), c = Math.cos(arc);
  const p = t < 4.1 ? run(approach,t) : t > exit ? run(straight,t) : {
    x: -10.8 + radius*s, z: 9.2 - radius*c, vx: radius*c, vz: radius*s,
  };
  // Flick left to load the outside tyres. The body then points well into
  // the exit while the rear axle is still sliding across the approach.
  const slide = ease(t,3.8,4.64) - ease(t,4.91,5.83);
  p.slip = .56*slide - .073*(ease(t,3.39,3.67)-ease(t,3.67,3.95))
    - .09*(ease(t,5.65,5.97)-ease(t,5.97,6.52));
  p.brake = t > 2.48 && t < 4.29;
  p.skid = .93*slide;
  return p;
}

// Resolve an off-centre impact in the horizontal plane. Both patrols are
// identical estates. In mass-normalised units I/m has dimensions of m².
// The front right push rail of the following unit hits behind the B pillar.
const angle = 1.36, along = Math.cos(angle), across = Math.sin(angle);
const first = { x: -.68, z: -.52, vx: 3.7, vz: 4.35, yaw: angle };
const armA = .74, armB = -.46;
export const contact = {
  x: first.x - armA*along - .91*across,
  z: first.z - armA*across + .91*along,
};
const second = {
  x: contact.x - 2.26*across + armB*along, z: contact.z + 2.26*along + armB*across,
  vx: 16.8, vz: -3.5, yaw: angle - Math.PI/2,
};
const catchUp = [
  [0, -109, 2.58, 21.65, -.37],
  [1.72, -71.5, -.48, 21.95, -.94],
  [2.75, -49, .15, 22.1, 1.67],
  [4, -22.85, -1.15, 18.6, -2.7],
  [5.05, -7.41, -2.57, 10.65, -.32],
  [HIT, first.x, first.z, first.vx, first.vz],
];
const lateBrake = [
  [0, -123.3, -.64, 20.25, .6],
  [1.88, -85.25, 2.37, 20.65, .35],
  [3.28, -56.45, .55, 20.38, -.41],
  [4.6, -30, 1.75, 20, -.42],
  [5.35, -15.68, .68, 18.72, -2.5],
  [HIT, second.x, second.z, second.vx, second.vz],
];
// The slip envelope is flat at the hit. Differentiate the last approach
// tangent to get the yaw rates at contact, including the late evasive turn.
function spinAtHit(keys) {
  const [t,x,z,vx,vz] = keys.at(-2), [,X,Z,V,W] = keys.at(-1), d = HIT-t;
  const ax = (6*(x-X) + d*(2*vx+4*V))/(d*d);
  const az = (6*(z-Z) + d*(2*vz+4*W))/(d*d);
  return (V*az-W*ax)/(V*V+W*W);
}
first.spin = spinAtHit(catchUp);
second.spin = spinAtHit(lateBrake);
const inertia = (4.69**2 + 1.83**2) / 12;
const closing = (second.vx-first.vx)*across - (second.vz-first.vz)*along
  + second.spin*armB - first.spin*armA;
const impulse = 1.29 * closing / (2 + (armA**2 + armB**2) / inertia);

function spinOut(car, arm, push, friction, duration) {
  const vx = car.vx + push*across, vz = car.vz - push*along;
  const spin = car.spin + arm*push/inertia;
  const stop = Math.hypot(vx,vz) / friction;
  return dt => {
    const u = Math.min(1,dt/stop), v = Math.min(1,dt/duration);
    const travel = stop*u*(1-.5*u);
    return {
      x: car.x + vx*travel, z: car.z + vz*travel,
      vx: vx*(1-u), vz: vz*(1-u), yaw: car.yaw + spin*duration*v*(1-.5*v),
      brake: true, skid: Math.max(1-u,1-v)**.48, crash: dt,
    };
  };
}
const thrown = spinOut(first,armA,impulse,7.85,1.35);
const following = spinOut(second,armB,-impulse,9.25,1.2);
function patrol(t, lead) {
  if (t >= HIT) return (lead ? thrown : following)(t-HIT);
  const p = run(lead ? catchUp : lateBrake,t);
  const end = lead ? first : second;
  const slip = end.yaw - Math.atan2(end.vz,end.vx);
  p.slip = slip*ease(t,5.1,HIT);
  p.brake = t > (lead ? 3.21 : 5.19);
  p.skid = lead ? .24*ease(t,4.22,4.93) + .66*ease(t,5.11,HIT) : .59*ease(t,5.45,HIT);
  return p;
}

// The last driver drops back on the brakes and takes the inside line
// behind the rotating pair. Leave room for the rear offside wheel.
const inside = [
  [0, -139.6, 1, 20.8, .65],
  [2, -96, .12, 22.5, -1.09],
  [3.58, -62.66, -1.28, 21, .22],
  [4.93, -34.42, 1.87, 19.1, 1.58],
  [6, -17.4, 1.58, 13.05, -.68],
  [6.68, -10.15, 1.53, 8.4, .58],
  [7.4, -4.74, 4.05, 5.86, 5.99],
  [8.14, -2.35, 9.74, .66, 8.88],
  [9.18, -2.6, 21.32, -.4, 13.79],
  [10.2, -2.19, 37.5, .76, 17.76],
];
function dodge(t) {
  const p = run(inside,t);
  p.brake = t > 4.78 && t < 6.77;
  p.slip = .094 * (ease(t,6.33,7.14)-ease(t,7.34,8.17));
  p.skid = .34 * (ease(t,5.84,6.65)-ease(t,6.84,7.55));
  return p;
}

export const drives = [getaway, t => patrol(t,true), t => patrol(t,false), dodge];
export const heading = p => p.yaw ?? Math.atan2(p.vz,p.vx) + p.slip;

// Sprung mass and wheel travel are integrated once at a fixed cadence.
// Thus a skipped frame, a hidden rehearsal and a seek give the same pose.
export function suspension(drive, wheelbase) {
  const hz = 60, states = [];
  let pitch = 0, roll = 0, heave = 0, dp = 0, dr = 0, dy = 0;
  let travel = 0, rear = 0, steer = 0;
  let last = drive(0);
  for (let i=0; i<=hz*10.2; i++) {
    const p = drive(i/hz), yaw = heading(p);
    const speed = Math.hypot(p.vx,p.vz), c = Math.cos(yaw), s = Math.sin(yaw);
    const dx = (p.vx-last.vx)*hz, dz = (p.vz-last.vz)*hz;
    const turn = (yaw-heading(last))*hz;
    const crash = p.crash != null;
    if (p.crash === 0) {
      dp += limit((dx*c+dz*s)*.00165,1.12);
      dr += limit((dz*c-dx*s)*.00235,1.36);
      dy = .69;
    }
    const load = limit((dx*c+dz*s)*.005,.047);
    const lean = limit((dz*c-dx*s)*.006,.065);
    dp += (146*(load-pitch) - 13*dp)/hz;
    dr += (132*(lean-roll) - 10*dr)/hz;
    dy += (-208*heave - 10*dy)/hz;
    pitch += dp/hz; roll += dr/hz; heave += dy/hz;
    const lock = crash ? .92 : 0;
    travel += speed*(1-lock)/hz;
    rear += speed*(1-lock)*(1 + (drive === getaway ? .45 : -.66)*p.skid)/hz;
    const counter = crash ? -.11 : Math.atan2(wheelbase*turn,Math.max(2,speed)) - p.slip;
    steer += (limit(counter,.47)-steer)*.24;
    states.push([pitch,roll,heave,steer,travel,rear]);
    last = p;
  }
  return t => {
    const k = t*hz, i = Math.min(states.length-2,Math.floor(k)), u = k-i;
    return states[i].map((x,j)=>x+(states[i+1][j]-x)*u);
  };
}
