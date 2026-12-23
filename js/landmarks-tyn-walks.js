// The pedestrian centre lines in the Old Town tile, relative to the square.
// Only the pedestrian sections are used. Štupartská carries cars further on.
function walk(street, parties, points) {
  const legs = [];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const [x,z] = points[i-1], [u,v] = points[i];
    const span = Math.hypot(u-x,v-z);
    legs.push({ x,z, dx:(u-x)/span, dz:(v-z)/span, start:length, end:length+span });
    length += span;
  }
  return { street, parties, length, legs };
}

const routes = [
  walk('Celetná',11,[[46.6,-1],[74.9,-3.1],[131.4,8.7],[159.1,12.8],[172.3,13.6],[203.7,12.3],[236,12.45]]),
  walk('Týn',3,[[120.3,-81.9],[198.5,-85.6]]),
  walk('Štupartská',2,[[129.2,-34.9],[125.6,-28.7],[105,-16.6],[95.8,.9]]),
  walk('Týnská',2,[[26.4,-47.9],[52.1,-58.7],[63,-62.5]]),
  walk('Železná',2,[[-15.2,32],[26.7,73.2],[51,95.3]]),
];

// Half the parties stay to watch the clock. The others share the same
// actor pool and walk together, slightly staggered along the pavement.
export function visitorWalk(party, member, count) {
  if (!(party % 2)) return null;
  let i = (party - 1) / 2;
  for (const route of routes) {
    if (i < route.parties) {
      const side = i % 2 ? .4 : -.4;
      return { route, phase:(i+.3)/route.parties, side:side+(member-(count-1)*.5)*.64,
        lag:member % 2 ? .61 : -.36, pace:1.26+.09*Math.sin(route.length) };
    }
    i -= route.parties;
  }
  return null;
}

// Smooth the lane offset through bends, otherwise a walker on the outside
// would step sideways at a junction. The timebase belongs to the city.
export function sampleWalk(walk, seconds, out) {
  const { route:{ legs, length }, phase, side, lag, pace } = walk;
  const span = length - 5, cycle = 2*span;
  const s = ((seconds*pace + phase*cycle + lag) % cycle + cycle) % cycle;
  const d = 2.5 + Math.min(s,cycle-s);
  const i = legs.findIndex(leg => d <= leg.end);
  const leg = legs[i], next = legs[i+1];
  const blend = next ? Math.max(0, 1-(leg.end-d)/2) : 0;
  const dx = blend ? leg.dx+(next.dx-leg.dx)*blend : leg.dx;
  const dz = blend ? leg.dz+(next.dz-leg.dz)*blend : leg.dz;
  const turn = Math.min(1,Math.max(0,(s-span)/1.2+.5)) - Math.max(0,(s-cycle)/1.2+.5)
    + Math.max(0,.5-s/1.2);
  out.x = leg.x + leg.dx*(d-leg.start) + dz*side;
  out.z = leg.z + leg.dz*(d-leg.start) - dx*side;
  out.yaw = Math.atan2(-dx,-dz) + Math.PI*turn;
  out.speed = pace;
  return out;
}
