import { ease } from '../cut.js';
import { HIT, run } from './motion.js';

// Start broadside so all four silhouettes read. Lead the drift, bleed
// speed as the first patrol loses the rear, then leave with the last one.
// The optical centre keeps moving through the collision, even in slow time.
const focus = [
  [0, -119, .9, 22.2, -.32],
  [2.7, -58.6, .39, 21.8, .03],
  [4.05, -29, .33, 22.5, .15],
  [4.95, -11.54, .69, 13.5, -.43],
  [5.67, -4.79, -.04, 8.29, -1.32],
  [HIT, -2.23, -.5, 6.51, -.56],
  [7.05, .43, .72, .87, 1.9],
  [7.66, .94, 2.1, .49, 4.65],
  [8.52, .54, 9.02, -2.4, 12.2],
  [10.2, -6.1, 49.8, -4.3, 37],
];

export function aerial(t, aspect, point, levels, reduced) {
  const narrow = ease(1.47-aspect,0,.98);
  const { x, z } = run(focus,t);
  const dive = ease(t,2.38,6.17);
  const release = Math.max(0, (t-6.02)/4.18);
  const turn = ease(t,6.33,10.45);
  const lift = 5.2*ease(t,6.26,7.64) + 46.8*release**2;
  const h = reduced ? 45 : (37 - 22*dive + lift) * (1 + .35*narrow);
  // On a phone look up the avenue instead of cutting off the pursuit
  // on either edge. lens.js already widens the vertical field of view.
  const azimuth = reduced ? .54 : .33 + .18*dive + .99*turn
    + narrow*(1.02 - .72*dive + .52*turn);
  const distance = h * (reduced ? .38 : .51 - .12*dive + .1*turn - .17*narrow);
  // Ride the overall grade, ignoring crosswalks, gutters and kerb lips.
  const [approach,junction,exit] = levels;
  const y = approach + (junction-approach)*ease(t,0,HIT) + (exit-junction)*turn;
  return {
    eye: point(x - Math.sin(azimuth)*distance,y+h,z + Math.cos(azimuth)*distance),
    target: point(x,y+.67,z),
    fov: reduced ? 54 : 51 - 6*dive + 9*turn,
    near: .27, far: 255,
  };
}
