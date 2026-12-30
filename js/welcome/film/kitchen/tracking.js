import { track } from '../flights/paths.js';
import { hockey, supper } from '../cut.js';

// x, z, pan, down tilt and vertical field of view, then their rates per
// second. Keep the rig at window height, including the corner and dialogue.
const family=hockey.duration;
const end=family+supper.end-supper.start;
export const departure=[1.65,-.64,.58,0,0];
const rail=[
  [0,          [1.01,-12.16,-1.365,.073,48],[0,.58,-.128,0,-1.8]],
  [1.25,       [1.02,-11.37,-1.55,.065,46],[.02,.79,-.14,0,0]],
  [1.68,       [1.03,-10.85,-1.6,.072,48],[.03,2.12,0,0,9]],
  [2.26,       [1.08,-8.12,-1.36,.047,55],[.29,3.85,1.02,-.05,3]],
  [2.54,       [1.26,-7.53,-.85,.04,55],[1.14,.36,2.71,.04,-14]],
  [family,     [1.77,-7.55,-.043,.085,28.5],[.22,-.11,.008,.03,-1.1]],
  [family+1.35,[2.01,-7.67,-.036,.14,27],[.12,-.06,.002,.04,-.7]],
  [family+2.55,[2.15,-7.72,-.034,.17,26.5],[.15,-.02,0,0,0]],
  [end,        [2.55,-7.84,.086,.17,28],departure],
];

export function tracking(seconds,narrow,pane) {
  const [x,z,pan,tilt,angle]=track(rail,Math.min(seconds,end));
  const y=pane.y-.034;
  return {
    eye:[x,y,z],target:[x+Math.sin(pan),y-Math.tan(tilt),z+Math.cos(pan)],
    // The light probe stays inside even while the aim crosses the wall.
    room:[1,1.35,-1.65],tracking:true,interior:false,far:14,fov:angle+12*narrow,
  };
}
