// Podkladová data ČÚZK, Ortofoto ČR, DMR 5G and DMP. Heights relative
// to the lower entrance. Keep this import path free of Three and the DOM.
import { worldXZ, Y } from '../site.js';

export const COURT = 4.84, STABLE = 10.02, SHED = 10.72, WATER = 1.36;
export const COURT_YAW = -.056;
const c = Math.cos(COURT_YAW), s = Math.sin(COURT_YAW);
export const courtXZ = (u, v) => [10.25 + c*u + s*v, -86.7 - s*u + c*v];
export const inCourt = (x, z) => Math.abs(c*(x-10.25)-s*(z+86.7)) <= 9 &&
  Math.abs(s*(x-10.25)+c*(z+86.7)) <= 17.8;

// The short south-east inlet and the bank under the bridge are inferred
// from the operating hotel's summer photograph (Kamsi 115519).
export const shore = [
  [5.4,-45.7],[6.4,-48.9],[8.6,-50.5],[12.4,-51.1],[14.5,-50.4],
  [16.4,-47.6],[16.8,-44.3],[15.9,-41],[16.6,-37.4],[16.4,-34],
  [15.4,-30.8],[16,-28.9],[19.1,-28.4],[19.4,-27.5],[18,-26.8],
  [15.2,-26.9],[12.8,-25.5],[9.4,-25.1],[6.8,-26.2],[5.3,-29.3],
  [5,-33.5],[5.6,-37.5],[4.9,-42.2],
];
const ring = (pts, y, prof) => ({
  pts: pts.map(([x,z]) => worldXZ(x,z)), closed:true, mode:'set', base:Y+y, prof
});
// Leave a margin for the ground's 4 m triangles to meet each plinth.
const plate = (pts, y) => ring(pts, y-.075, [[-10,0,1],[2.7,0,1],[8,0,0]]);
export const arealStamps = [
  plate([courtXZ(-9,-17.8),courtXZ(9,-17.8),courtXZ(9,17.8),courtXZ(-9,17.8)], COURT),
  plate([[105,-13],[121,-13],[121,7],[105,7]], STABLE),
  plate([[109,-25],[114,-25],[114,-21],[109,-21]], SHED),
  ring(shore, WATER, [[-8,-1.45,1],[-3,-1.15,1],[0,-.54,1],[2,.56,1],[3,.61,1],[6,.61,0]]),
];
