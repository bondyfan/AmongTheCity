import { ease, jitter } from '../brook.js';

const tau=Math.PI*2;
const {sin,cos}=Math;

function shoal(site,k,t,phase) {
  const {seed,scale}=site;
  // Follow the preceding fish through a changing bend. Accelerate together
  // but leave a little lateral separation and independent fin beats.
  const turn=seed*tau+.09*t;
  const beat=(.44+.18*seed)*t;
  const a=beat+.21*sin(1.9*beat)-.87*k+.05*sin(phase+t);
  const lane=.335+.019*cos(phase)+.029*sin(.53*t+phase);
  const u=(.49+.048*cos(phase))*cos(a),v=lane*sin(a)+.031*sin(2*a+.41*t);
  const du=-(.49+.048*cos(phase))*sin(a),dv=lane*cos(a)+.062*cos(2*a+.41*t);
  const effort=.59+.22*cos(1.9*beat)+.14*sin(phase+2*t);
  return {
    x:site.x+scale*(u*cos(turn)-v*sin(turn)),z:site.z+scale*(u*sin(turn)+v*cos(turn)),
    yaw:turn+Math.atan2(dv+.14*u,du-.14*v),
    stroke:phase+15*t+1.4*sin(2*t+phase),effort,
  };
}

function dart(site,k,t,phase) {
  // Each larva feeds in a small pocket. Integrating a positive pulse gives
  // a brief accelerating wriggle, a glide and a long near-still interval.
  // Stagger the inner and outer pockets. Keep a gap even at full extension.
  const angle=tau*(site.seed+k/6)+.074*sin(phase);
  const radius=k%2?.162:.238;
  const beat=(2.2+.65*cos(phase))*t+phase;
  const a=.52*(beat-1.17*sin(beat)+.115*sin(2*beat));
  const effort=(.5-.5*cos(beat))**2;
  const u=.072*cos(a),v=.041*sin(a);
  return {
    x:site.x+(radius+u)*cos(angle)-v*sin(angle),z:site.z+(radius+u)*sin(angle)+v*cos(angle),
    yaw:angle+Math.atan2(.041*cos(a),-.072*sin(a)),
    stroke:phase+47*t,effort:.09+effort,
  };
}

function hover(site,k,t,phase) {
  const a=phase+t*(2.15+.62*cos(phase)),b=4.2*t+phase*3;
  const x=.21*cos(a)+.086*sin(b)+.03*cos(7*t+phase);
  const z=.165*sin(a*1.27)+.108*cos(b)+.047*sin(8*t+phase);
  return {
    x:site.x+x,z:site.z+z,yaw:Math.atan2(.47*cos(a*1.27)-.45*sin(b),-.46*sin(a)+.36*cos(b)),
    lift:.23+.12*sin(3.47*t+phase)+.04*sin(8.7*t+phase*2)+k*.055,
    stroke:phase+36*t,effort:1,
  };
}

const motions={fish:shoal,tadpole:dart,mosquito:hover};

export function animalAt(site,k,t,marsh) {
  const {kind,q,pond}=site;
  const tone=jitter(site.i,site.j,130+k),phase=tone*tau;
  const p=motions[kind](site,k,t,phase);
  const plane=pond?q:marsh?.at(p.x,p.z);
  if (!plane || plane.depth<.018) return;
  const {sx,sz}=plane;
  const water=pond?q.water+sx*(p.x-site.x)+sz*(p.z-site.z):plane.water;
  const size=jitter(site.i,site.j,380+k);
  let length,depth;
  if (kind==='fish') {
    length=site.scale*(.128+.057*size);
    if (plane.depth<.45*length) return;
    depth=Math.min(plane.depth-.184*length,length*(.31+.048*cos(phase+1.62*t)));
  } else if (kind==='tadpole') {
    length=.034+.023*size;
    depth=Math.min(plane.depth*.57,.027+.007*cos(phase+t));
  } else {
    length=.0064+.003*size;
    depth=-p.lift;
  }
  return {...p,y:water-depth,water,depth,bed:plane.depth,sx,sz,length,tone};
}

// Keep away from feet, a passing hull, the takeoff and landing of a fish.
// The attenuation band starts well outside the physical footprint.
export function clearance(play,site) {
  const distance=o=>Math.hypot(site.x-o.x,site.z-o.z)-site.r;
  let d=distance(play.p.pos)-.29;
  for (const b of play.boats) d=Math.min(d,distance(b)-.58*b.type.len);
  const jump=play.pond.jump;
  if (jump) d=Math.min(d,distance(jump)-1.4);
  return ease(d/.53);
}
