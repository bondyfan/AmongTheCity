// Shared limits for surveyed gardens. Keep the same open gates when the
// detailed planting and hardware are out of range or disabled.
import { streetPoint, worldPoint } from './gardens/geometry.js';
import { edge } from './gardens/frontage.js';

export function yellowLimit({ anchor, run, gate }, x, wicket) {
  gate(wicket, 0.737, -1, true);
  gate(x, 0.941, 1);
  run(anchor(3.21, 6.81), anchor(3.21));
  run(anchor(3.21), anchor(wicket - 0.737));
  run(anchor(wicket + 0.737), anchor(x - 0.941));
  run(anchor(x + 0.941), anchor(25.15));
  run(anchor(25.15), anchor(25.15, 2.88));
}

export function greenLimit({ anchor, run, gate }) {
  gate(19.05, 0.796, 1, true);
  run(anchor(17.39, 1.89), anchor(17.39));
  run(anchor(17.39), anchor(18.254));
  run(anchor(19.846), anchor(24.67));
  run(anchor(24.67), anchor(24.67, 4.82));
}

export function bendLimit({ anchor, run, gate }, x) {
  gate(x, 0.95, -1, true);
  run(anchor(46.32, 6.01), anchor(46.32));
  run(anchor(46.32), anchor(50.25));
  run(anchor(50.25), anchor(x - 0.95));
  run(anchor(x + 0.95), anchor(57.1, 0.31));
  run(anchor(57.1, 0.31), anchor(61.1, 0.69));
}

const plots = new Map([[141563488, yellowLimit], [141563563, greenLimit], [141567566, bendLimit]]);
export const isSurveyedGarden = id => plots.has(id);

export function surveyedRuns(plan) {
  const limits = plots.get(plan.id);
  if (!limits) return null;
  const d = plan.entrance, door = streetPoint(d.x, d.z);
  const nose = streetPoint(d.x + d.nx * .644, d.z + d.nz * .644);
  const side = Math.sign(door.z), normal = nose.clone().sub(door).normalize();
  const x = nose.x + normal.x * Math.abs(nose.z - edge(nose.x, side));
  const runs = [], gates = [];
  function anchor(u, inset = .21) {
    const [x, , z] = worldPoint({x:u, y:0, z:edge(u, side) + side * inset});
    return {x, z};
  }
  limits({
    anchor,
    run(a, b) { runs.push([a, b]); },
    gate(u, half, hinge) {
      gates.push({ at:anchor(u), post:anchor(u + hinge * half) });
    },
  }, x, 5.94);
  const target = anchor(x);
  const length = Math.hypot(target.x-d.x, target.z-d.z);
  return { runs, gates, nx:(target.x-d.x)/length, nz:(target.z-d.z)/length, depth:length };
}
