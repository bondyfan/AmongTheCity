import { BASE, gates, worldAt } from '../../../palac/plan.js';
import { ease } from '../cut.js';

// Heights relative to the plaza. The first tangent carries the last
// 0.04 of the AFI descent over 57% of 3.65 s. Sweep south of the lamp
// at (983, -506.1) and above the wire before crossing the curved lane.
const landing=[976.084,4.814,-512.106];
const turn=[972.85,5.98,-509.4], avenue=[995,13.72,-495.54];
const flightSeconds=3.65*.57;
const incoming=[14,26,12].map(distance=>-.04*distance/flightSeconds);
const sweep=[-1.4,4.35,7.6], exit=[9,1.4,1.6];
const badge=worldAt(gates[0].u+2.28,gates[0].v-5.64);
const bearing=Math.atan2(landing[0]-badge.x,landing[2]-badge.z);

// Approximate the time left in the 26 m descent from the lens height.
// Round off the square root so that the slope at the handoff is 1/.04,
// inverse to the final approach speed in flights/paths.js.
export function approachTime({x,y}) {
  if (x<landing[0] || x>landing[0]+15) return null;
  const height=Math.max(0,Math.min(1,(y-BASE-landing[1])/26));
  const lead=.59*(Math.sqrt(height+.012**2)-.012)+.417*height;
  return -flightSeconds*lead;
}

function arc(a,b,v,w,t,duration) {
  const u=t/duration, p=u*u*(3-2*u);
  return a.map((n,i)=>n+(b[i]-n)*p+t*(1-u)*((1-u)*v[i]-u*w[i]));
}

export function plazaFrame(t,aspect,reduced) {
  t=reduced ? 1.05 : Math.max(0,Math.min(3.15,t));
  const [x,h,z]=t<=1.13
    ? arc(landing,turn,incoming,sweep,t,1.13)
    : arc(turn,avenue,sweep,exit,t-1.13,2.02);
  // Pan continuously from the canopy lettering to the long glass wing.
  // Tracking one fixed window here would turn back at the apex of the arc.
  const yaw=bearing-.226*ease(t,0,1.98)-.04*ease(t,1.2,3.8);
  const range=Math.hypot(x-badge.x,z-badge.z);
  const follow=ease(t,0,1.2), rise=ease(t,.99,3.15);
  return {
    eye:[x,BASE+h,z],
    target:[x-range*Math.sin(yaw),BASE+5.38-2.22*follow+3.67*rise,z-range*Math.cos(yaw)],
    fov:29.5-3.1*follow+6.6*rise+3*Math.max(0,1-aspect),
    far:185,
  };
}
