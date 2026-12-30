import { SIT_DROP } from './seating.js';
import { reachPose, duckPose, stepOutPose } from './bodymoves.js';

const ease=t=>t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
const mix=(a,b,t)=>a+(b-a)*t;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

export function armourDoor(car,seat) {
  const side=seat ? 1 : -1;
  const tank=car.armourKind==='tank';
  return { armour:true, tank, side, lid:!seat && car.armourDrive?.lid,
    stand:{ x:side*(car.wid*.5+.66), z:tank ? -1.84 : -.08 } };
}

// Reverse the same path for exit. Reach up from the flank, step on the
// tread, then lower the body through the forward hatch, clear of the turret.
function climb(p,d,t,ground,seat) {
  if (d.lid) d.lid.position.x=-.533-.69*ease((t-.38)/.18)*(1-ease((t-.89)/.11));
  const up=ease((t-.1)/.45), inside=ease((t-.55)/.45);
  const height=d.tank ? 1.48 : .48;
  const sit=ease((t-.54)/.46);
  p._sit(sit);
  return {
    height:mix(mix(ground,height,up),seat,inside),
    across:d.tank ? .24*ease(t/.33)+.76*ease((t-.31)/.36) : ease((t-.17)/.79),
    turn:ease(t/.18)*(1-ease((t-.44)/.42)),
  };
}

export function boardArmour(p,b,dt,a,place) {
  const d=b.door, c=b.veh;
  b.t+=dt;
  const k=Math.min(1,b.t/(d.tank ? 1.54 : 1.02));
  if (k>.15 && b.phase!=='enter') { b.phase='enter'; b.onDoor?.(); }
  const q=climb(p,d,k,b.sy,a.y-SIT_DROP);
  const yaw=b.fromH+wrap(c.heading-b.fromH)*ease(k/.35)+d.side*q.turn*1.35;
  place(p,c,mix(b.sx,a.x,q.across),q.height,mix(b.sz,a.z,q.across),yaw);
  if (k<.32) reachPose(p._cit.parts,ease(k/.3),d.side<0);
  else duckPose(p._cit.parts,(k-.32)/.68,d.side<0);
  if (k>=1) p._finishBoard(b,c,a);
}

export function leaveArmour(p,x,dt) {
  const d=x.door, c=x.veh;
  x.t+=dt;
  const k=x.stepProgress=Math.min(1,x.t/(d.tank ? 1.23 : .87));
  const q=climb(p,d,1-k,x.ty-c.y,x.fy-c.y);
  p.pos.x=mix(x.tx,x.fx,q.across);
  p.pos.z=mix(x.tz,x.fz,q.across);
  p.y=c.y+q.height;
  p.mesh.position.set(p.pos.x,p.y,p.pos.z);
  p.heading=p.mesh.rotation.y=c.heading+d.side*q.turn*1.35;
  stepOutPose(p._cit.parts,k,d.side<0);
  if (k>=1) x.onShut?.();
  return k>=1;
}
