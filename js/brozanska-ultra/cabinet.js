import { paint, streetPoint } from './gardens/geometry.js';

// Service cabinet against the green gable, between the first and infilled
// bays. Draw in the lot's existing metal batch, using the same datum for
// the buried plinth and the collision segment.
export function serviceCabinet(lot, plan) {
  const [a, b] = plan.ring ?? [];
  if (!a || !b || plan.entrance.i === 0) return;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (Math.abs(len - 9.02) > .2) return;
  const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
  const x = a[0] + ux * len / 3, z = a[1] + uz * len / 3;
  const at = (s, depth, y) => streetPoint(x + ux*s + uz*depth, z + uz*s - ux*depth, y);
  const foot = at(0, .185, 0);
  const y = lot.ground(foot.x, foot.z);
  if (!Number.isFinite(y)) return;
  function part(s, h, depth, width, height, thickness, color) {
    lot.metal.beam(at(s - width/2, depth, y+h), at(s + width/2, depth, y+h),
      thickness, height, paint(color));
  }
  part(0, .18, .185, .406, .62, .262, 0x918b7d);
  part(0, .42, .185, .444, .15, .293, 0xb5b3a5);
  part(0, .817, .185, .491, .684, .315, 0xb9b8ac);
  part(0, 1.174, .185, .515, .038, .353, 0xe4e1d7);
  part(0, .817, .345, .462, .653, .01, 0x5a5a52);
  part(0, .817, .356, .448, .639, .016, 0xd8d7cb);
  part(.154, .82, .376, .034, .066, .029, 0x484740);
  for (const h of [.59, 1.04]) part(-.22, h, .362, .023, .074, .032, 0x858377);
  for (let i=0; i<3; i++) part(0, 1.028 + i*.027, .367, .18, .012, .012, 0x8c8b7f);
  lot.segment(at(-.114,.186,y), at(.114,.186,y), .174, y-.13, y+1.193);
}
