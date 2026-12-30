import { INTERIOR, WALK } from './config.js';
import { SIT_DROP } from './seating.js';
import { smooth } from './ground-contact.js';
import { pose, snapshot } from './bodymoves.js';

const speedOf = c => Math.hypot(c.speed ?? 0, c._lat ?? 0);

// Keep the checked landing spot in the same frame as the seat until the
// feet leave the car. A passenger may be moving even at walking pace.
export function trackExit(x, a) {
  const c=x.veh, h=c.heading, dx=x.tx-c.x, dz=x.tz-c.z;
  x.ride = { a, x:c.x, z:c.z, y:c.y, h, speed:speedOf(c), floor:x.ty,
    across:dx*Math.cos(h)-dz*Math.sin(h), back:dx*Math.sin(h)+dz*Math.cos(h) };
}

export function followDoor(x, world) {
  const c=x.veh, r=x.ride, h=c.heading, y=c.y ?? c.mesh?.position.y ?? r.floor;
  const b=Math.cos(h), s=Math.sin(h);
  if (r.x!==c.x || r.z!==c.z || r.y!==y || r.h!==h) {
    r.x=c.x; r.z=c.z; r.y=y; r.h=h;
    x.fx=c.x+r.a.x*b+r.a.z*s; x.fz=c.z-r.a.x*s+r.a.z*b;
    x.fy=y+r.a.y-SIT_DROP; x.toH=h;
    const t={x:c.x+r.across*b+r.back*s,z:c.z-r.across*s+r.back*b};
    const band={yLo:y,aboveY:y+.3};
    for (let i=0; i<3 && world.collide(t,WALK.radius,band); i++);
    x.tx=t.x; x.tz=t.z;
    r.floor=world.supportY(t.x,t.z,y+INTERIOR.stepUp);
  }
  // A low deck beside the door is a fall. Never animate the feet down
  // through the bridge in the final part of the recorded step.
  r.drop=!!c.air || y-r.floor>.65;
  x.ty=r.drop ? y : r.floor;
  r.speed=Math.max(r.speed,speedOf(c));
  const haste=smooth(.6,8,r.speed);
  r.detach=r.drop || speedOf(c)>3.8;
  return 1+1.95*haste;
}

function velocity(c,dx,dz,side) {
  const h=c.heading, b=Math.cos(h), s=Math.sin(h), spin=c.yaw ?? 0;
  const across=(c._lat ?? 0)+side;
  const forward=c.speed ?? 0;
  return {vx:across*b-forward*s+spin*dz, vz:-across*s-forward*b-spin*dx};
}

export function runOut(p,x) {
  const c=x.veh;
  if (speedOf(c)<.6) return;
  const {vx,vz}=velocity(c,p.pos.x-c.x,p.pos.z-c.z,0);
  const speed=Math.hypot(vx,vz);
  if (speed<.1) return;
  p.speed=Math.min(speed,WALK.jog);
  p._dirX=vx/speed; p._dirZ=vz/speed;
}

// Detach at the sill, after the outer leg has cleared the leaf. The door
// continues to close independently while the ejection solver owns the body.
export function jumpClear(p,x) {
  const c=x.veh, r=x.ride;
  const rush=smooth(3.8,16,r.speed);
  if (!r.detach || !(x.stepProgress >= .83-.18*rush)) return false;
  const side=x.door?.side ?? Math.sign(x.ax || -1);
  const {vx,vz}=velocity(c,p.pos.x-c.x,p.pos.z-c.z,side*(1.25+1.65*rush));
  const lift=(c._vy ?? 0)+.65+1.15*rush;
  const from=snapshot(p._cit.parts), facing=p.heading;
  if (!p.tumble(vx,vz,lift,{onHit:x.onHit})) return false;
  const st=p.ragdoll;
  st.v0=Math.hypot(vx,vz);
  st.exitHeading=Math.atan2(-vx,-vz);
  st.yaw=facing;
  st.gy=r.floor;
  st.ap=-2.5-.105*Math.min(32,st.v0);
  st.ar=-side*(.35+.55*rush);
  st.exit={from,facing,time:0,car:c};
  st.lieTime=.32+1.48*smooth(4,23,st.v0);
  p.mesh.visible=true;
  pose(p._cit.parts,from);
  p._ragPlace();
  if (x.door) p.doorAnim={veh:c,seat:x.seat,t:0,T:.38,from:c._door?.k ?? 1,pull:false,onShut:x.onShut};
  x.onOut?.();
  return true;
}

// Hips rotate around the centre of mass. Tuck chin, forearms and knees
// during the roll, open out as friction takes the last of the spin.
const tuck={by:0,tx:-.68,ty:.1,tz:-.1,hx:-.48,hy:0,llz:-.09,lrz:.09,
  alx:1.04,arx:1.35,alz:-.38,arz:.23,el:1.9,er:1.67,
  llx:1.53,lrx:1.95,kl:-1.98,kr:-2.23,fl:-.38,fr:-.47};
const flat={by:0,tx:0,ty:0,tz:0,hx:.12,hy:.16,llz:-.13,lrz:.15,
  alx:.05,arx:.09,alz:-.86,arz:.53,el:.32,er:.54,
  llx:.01,lrx:.13,kl:-.13,kr:-.25,fl:-.23,fr:-.39};

export function rollPose(parts,st,dt) {
  const e=st.exit;
  e.time+=dt;
  const d=st.exitHeading-e.facing;
  st.yaw=e.facing+Math.atan2(Math.sin(d),Math.cos(d))*smooth(0,.32,e.time);
  pose(parts,e.from);
  pose(parts,tuck,smooth(0,.23,e.time));
  if (st.landed) pose(parts,flat,1-smooth(.4,5,Math.abs(st.ap)));
}
