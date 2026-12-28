import { byName, inserts, filmEnd } from '../cut.js';
import { ease } from './parts.js';
import { walkRadius, walkRise, walkFov } from './orbit.js';

export const crossing = inserts.find(cut => cut.name === 'station').duration;
export const lead = byName.street.end - byName.street.start + crossing;
const duration = lead + filmEnd - byName.terminal.start;
const radius = 10.63;

// Integral of smoothstep. The dialogue, doors and handoff are sound marks
// on a single dolly move, never waypoints at which to brake or re-aim.
function ramp(t, a, b) {
  if (t <= a) return 0;
  if (t >= b) return t - (a+b)/2;
  const u = (t-a)/(b-a);
  return (b-a)*u**3*(1-.5*u);
}
function travel(t) {
  return .11*t + .89*ramp(t,2.7,6.25) - ramp(t,duration-3.15,duration);
}
const length = travel(duration);

// t is in seconds relative to the terminal sound cue. The circle is
// tangent to the on-foot boom at its end. The view looks inwards with
// a small lead for the player, independent of all moving actors.
export function sweep(ctx, ground, t, mobile) {
  const { pos, y } = ctx.player;
  const py = y ?? ground(pos.x,pos.z);
  const u = travel(Math.max(0,Math.min(duration,t+lead)))/length;
  const theta = (1-u)*211*Math.PI/180;
  const x = pos.x-radius*Math.sin(theta);
  const z = pos.z+walkRadius-radius+radius*Math.cos(theta);
  const height = py+1.5+walkRise*ease(.04,1,u);
  const yaw = theta+.24*Math.sin(theta)**2*ease(.28,.65,u);
  const pitch = .18+(Math.atan2(walkRise,walkRadius)-.18)*ease(.54,1,u);
  const fov = 38+(walkFov(mobile)-38)*ease(0,.68,u);
  return {
    eye:[x,height,z],
    target:[x+walkRadius*Math.sin(yaw),height-walkRadius*Math.tan(pitch),z-walkRadius*Math.cos(yaw)],
    fov, sweep:true, far:t<9.2 ? 245/(1-.999*ease(7.5,9.2,t)) : undefined,
  };
}
