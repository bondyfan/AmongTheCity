import { MathUtils, Vector3 } from 'three';

export const ease = MathUtils.smoothstep;
export const mix = MathUtils.lerp;
export const point = a => new Vector3().fromArray(a);

// Each key gives time, position and velocity in apartment coordinates.
// Cubic Hermite segments share their tangents, even when a cue is skipped.
export function track(keys,u) {
  let i=1;
  while (u>keys[i][0]) i++;
  const [a,p,v]=keys[i-1], [b,q,w]=keys[i];
  const dt=b-a, t=(u-a)/dt;
  return p.map((x,j)=>mix(x,q[j],t*t*(3-2*t)) +
    dt*t*(1-t)*((1-t)*v[j]-t*w[j]));
}

// Integral of a smooth acceleration, cruise and brake. Distances are
// fractions of the length of the rail, independently of its control points.
export function travel(u, rise, brake) {
  const ramp = x => x*x*x*(1-x*.5);
  const length = 1-(rise+brake)*.5;
  if (u<=0 || u>=1) return u<=0 ? 0 : 1;
  if (u<rise) return rise*ramp(u/rise)/length;
  if (u>1-brake) return 1-brake*ramp((1-u)/brake)/length;
  return (u-rise*.5)/length;
}

function blend(a,b,t) {
  return a.map((v,i)=>mix(v,b[i],t));
}

// The two sites are 950 m apart. Climb along the west face of the pier,
// sight the next slab before passing the rebar and cut corner to corner.
export function afi(u,from,to,reduced) {
  if (!from || !to) return null;
  if (reduced) return to;
  if (u<=0) return from;
  if (u>=1) return to;
  const cut = .43;
  if (u<cut) {
    const t=u/cut, lift=t*t*(1.8-.8*t);
    const [x,y,z]=from.eye;
    const eye=[x+.06*lift,y+14.4*lift,z-2.8*lift-7.8*lift**1.6];
    const dir=point(from.target).sub(point(from.eye)).normalize();
    dir.lerp(new Vector3(.26,.16,-.95),ease(t,0,.45)).normalize();
    dir.lerp(new Vector3(.48,-.59,-.76),ease(t,.35,1)).normalize();
    return {eye,target:dir.add(point(eye)).toArray(),fov:mix(from.fov,57,ease(t,0,.75))};
  }
  // Carry the drift across the cut, tighten on the entrance, then ease
  // into the first slow walking shot. No stop high above the square.
  const t=(u-cut)/(1-cut);
  const step=1-.27*t-.73*travel(t,.31,.52)-.23*t*t*(1-t);
  const [x,y,z]=to.eye;
  return {
    eye:[x+14*step,y+26*step,z+12*step],
    target:blend(to.target,[951,y+3,-522],ease(step,.15,1)),
    fov:mix(to.fov,45,ease(step,0,1)),far:to.far,
  };
}

// Follow the island's south kerb. Descend clear of the 4.12–4.42 m canopy,
// then tuck back underneath, east of the timetable at x=22.1. In gridlock
// the incoming mark is already outside the canopy, right on the kerb.
export function station(u,to,reduced) {
  if (!to || reduced || u>=1) return to ?? null;
  const [x,y,z]=to.eye;
  const s=(1-travel(u,.16,.37))**.81;
  const out=Math.max(0,-133.01+.019*(x-24.29)-z);
  // Keep travelling along +X while slipping below the roof. Acquire
  // the bus as the forecourt falls away, ahead of the actual turn.
  // Cross the queue above head height before descending on the far
  // side of the traveller with the roller at (23.80, -135.14).
  const eye=[x-11.6*s-38.4*s**2.2,y+37*s*s+11*s,z+out*ease(s,.054,.19)-(40+out)*s**3];
  // Both marks are south of the lens. Pan in angles, independently of
  // their very different ranges, so the turn stays slow at the far bay.
  const hall=new Vector3(12,y+6,-66).sub(point(eye));
  const bus=point(to.target).sub(point(eye));
  const yaw=mix(Math.atan2(hall.x,hall.z),Math.atan2(bus.x,bus.z),ease(u,.24,.81));
  const tilt=mix(Math.atan2(hall.y,Math.hypot(hall.x,hall.z)),
    Math.atan2(bus.y,Math.hypot(bus.x,bus.z)),ease(u,.26,.7));
  const gaze=new Vector3(Math.sin(yaw),Math.tan(tilt),Math.cos(yaw));
  return {eye,target:gaze.add(point(eye)).toArray(),fov:mix(to.fov,53,ease(s,0,.56))};
}
