// Street walkers use the same rounded bumpers and articulated sections as
// somebody on foot. Only close pairs enter the sweep, in world metres.
import { hullParts, hullContains, hullPushOut } from './carhull.js';
import { carBlow } from './npc-impact.js';

export const WALK_RADIUS = .35;
const LYING_RADIUS = .4, HALF_BODY = .55;
const parts = [];

export function groundSpeed(car) {
  const speed = car.vGround ?? (car._lat ? Math.hypot(car.speed || 0, car._lat) : Math.abs(car.speed));
  return Number.isFinite(speed) ? speed : 0;
}

// Trace backwards to the start of this tick, then advance to the tangent
// plane of the nearest point. A face takes one step, a corner a few more.
// Measuring the normal here keeps it independent of end-of-frame overlap.
function sweep(part, dx, dz, vx, vz, radius, dt) {
  const {ch, sh, hw, hl, rc} = part;
  const ux = vx*ch-vz*sh, uz = vx*sh+vz*ch;
  const cx = hw-rc, cz = hl-rc, r = rc+radius;
  let t = dt;
  for (let i=0; i<7; i++) {
    const x = dx*ch-dz*sh + ux*t, z = dx*sh+dz*ch + uz*t;
    let nx = x-Math.max(-cx, Math.min(cx, x));
    let nz = z-Math.max(-cz, Math.min(cz, z));
    const d = Math.hypot(nx,nz);
    if (d > 1e-6) {
      nx /= d; nz /= d;
    } else if (hw-Math.abs(x) < .4 || hl-Math.abs(z) < .4) {
      if (hw-Math.abs(x) < hl-Math.abs(z)) nx = Math.sign(x);
      else nz = Math.sign(z);
    } else {
      // Already deep inside on the first observation (e.g. streamed in).
      const speed = Math.hypot(ux,uz) || 1;
      nx = ux/speed; nz = uz/speed;
    }
    const closing = ux*nx + uz*nz;
    if (closing <= 0) return;
    if (d <= r + .00001) {
      return { t, nx:nx*ch+nz*sh, nz:nz*ch-nx*sh, closing,
        offset:x/hw, front:-nz, vx, vz };
    }
    t -= (d-r)/closing;
    if (t < -1e-8) return;
    t = Math.max(0,t);
  }
}

export function pedestrianContact(car, p, dt) {
  const prone = p.state === 'down' || p.state === 'dead' || p.state === 'ko';
  const axis = p.lyingHeading ?? p.heading;
  const bx = prone ? Math.sin(axis)*HALF_BODY : 0;
  const bz = prone ? Math.cos(axis)*HALF_BODY : 0;
  const v = carBlow(car), yaw = car.yaw || 0;
  const count = hullParts(car,parts);
  let hit;
  for (let i=0; i<count; i++) {
    const part = parts[i];
    for (let k=prone ? -1 : 0; k<=(prone ? 1 : 0); k++) {
      const x = p.x + bx*k, z = p.z + bz*k;
      const h = sweep(part, x-part.x, z-part.z,
        v.vx+yaw*(z-car.z), v.vz-yaw*(x-car.x), prone ? LYING_RADIUS : WALK_RADIUS, dt);
      if (h && (!hit || h.t > hit.t || (h.t === hit.t && h.closing > hit.closing))) hit = h;
    }
  }
  if (!hit) return;
  // Only relative motion into the surface loads the bumper. A turn of
  // the head or a schedule correction cannot add a sprint to a collision.
  const walk = p.state === 'walk' && !p.pose ? Math.min(5, p.speed || 0) : 0;
  const along = walk ? -walk*(Math.sin(p.heading)*hit.nx + Math.cos(p.heading)*hit.nz) : 0;
  hit.impact = hit.closing - Math.max(-Math.min(1.5,hit.closing*.35), along);
  hit.prone = prone;
  return hit;
}

// Normal impulse and limited tangential friction. The legs lead the head
// in the joint solver. A body already on the road only rolls/slides.
export function walkerBlow(car, h) {
  const {nx,nz,impact,prone} = h;
  const push = Math.min(14, impact * (prone ? .36 : .98));
  const grip = Math.max(-.25*push, Math.min(.25*push, (nx*h.vz-nz*h.vx)*.22));
  const bonnet = !prone && h.front > .68 && car.len < 6 && !car.tram && impact > 4;
  const side = bonnet ? Math.max(-1,Math.min(1,h.offset)) * push * .15 : 0;
  return {
    by:car, impact, bonnet, prone,
    vx:nx*push - nz*(grip+side), vz:nz*push + nx*(grip+side),
    vy:prone ? 0 : Math.min(2.55, Math.max(0,impact-2)*(bonnet ? .18 : .08)),
    spin:Math.min(5,impact*.42),
  };
}

// A cooldown alone lets a stopped car hit the same body again on pulling
// away. Require a clear gap, including the ends of a fallen body.
function present(sys,car) {
  return sys.playerCar === car || sys.cars?.has?.(car) || sys.cars?.includes?.(car)
    || sys.hulls?.includes?.(car);
}

export function releaseContacts(p,sys) {
  const r = p.state === 'walk' ? WALK_RADIUS+.18 : HALF_BODY+LYING_RADIUS+.18;
  for (const car of p.contactCars) {
    if (!hullContains(car,p.x,p.z,r) || !present(sys,car)) p.contactCars.delete(car);
  }
  if (!p.contactCars.size) p.contactCars = null;
}

export function blockedRecovery(p) {
  if (p.contactCars) for (const car of p.contactCars) {
    if (hullContains(car,p.x,p.z,WALK_RADIUS)) return true;
  }
  return false;
}

export function startSidestep(p, car, h, flinch) {
  const end = Math.abs(h.front) > .45;
  const c=Math.cos(car.heading), s=Math.sin(car.heading);
  const dx=end ? c : s, dz=end ? -s : c;
  const across=(p.x-car.x)*dx + (p.z-car.z)*dz;
  const side=Math.sign(across) || ((p.pid & 1) ? 1 : -1);
  const edge=(end ? car.wid : car.len)*.5 + WALK_RADIUS+.09;
  p.sidestep = {car, x:0, z:0, dx:dx*side, dz:dz*side, edge, time:0};
  if (flinch) p.cit?.act?.('hitChest',.1,.45,'upper');
}

// Preserve the scheduled path. Carry a temporary displacement as the
// walker steps to the nearer edge, then ease back once the car clears.
export function stepAside(p,dt,sys) {
  const a = p.sidestep;
  const x = p.x, z = p.z;
  a.time += dt;
  // Hold the offset until the original path is clear, even if the
  // driver brakes to a stop halfway through the manoeuvre.
  const active=present(sys,a.car);
  const blocked=active && hullContains(a.car,x,z,WALK_RADIUS+.08);
  const across=(x-a.car.x)*a.dx + (z-a.car.z)*a.dz;
  const goal=blocked ? Math.max(0,Math.min(2.8,a.edge-across)) : 0;
  const dx=goal*a.dx-a.x, dz=goal*a.dz-a.z;
  const stride=Math.min(1,dt*5,dt*2.45/(Math.hypot(dx,dz)||1));
  p.x += a.x+dx*stride; p.z += a.z+dz*stride;
  if (active) hullPushOut(p, WALK_RADIUS, a.car);
  const moved = Math.hypot(p.x-x-a.x,p.z-z-a.z);
  a.x = p.x-x; a.z = p.z-z;
  if (a.x*a.x + a.z*a.z < .0001 && a.time > .2) p.sidestep = null;
  if (p.pose === 1) {
    if (p.sidestep && dt>0 && moved > dt*.22) {
      a.walked = (a.walked || 0) + moved;
      p.animate(a.walked*1.6,1,0,Math.min(2.5,moved/dt));
      a.moving = true;
    } else if (a.moving) {
      p.standPose();
      a.moving = false;
    }
  }
}

// For the lightweight figures without a joint solver, rotate from the
// current pose about the horizontal axis across the blow. Integrate the
// slide analytically so a long frame cannot add a last metre of travel.
export function rigidFall(p, blow, ground, restY) {
  const {mesh} = p;
  const start = mesh.quaternion.clone();
  const axis = {x:-blow.vz, y:0, z:blow.vx};
  const speed = Math.hypot(axis.x,axis.z);
  axis.x /= speed; axis.z /= speed;
  const duration = blow.prone ? 0 : Math.max(.29,.55-.016*speed);
  const v = speed*.64, drag = 8, lift = blow.vy*.74;
  const x = p.x, z = p.z;
  let t = 0;
  if (!blow.prone) p.lyingHeading = Math.atan2(blow.vx,blow.vz);
  return dt=>{
    t += Math.min(dt,.1);
    const f = duration ? Math.min(1,t/duration) : 1;
    const angle = f*f*(3-2*f) * Math.PI*.5;
    if (!blow.prone) mesh.quaternion.setFromAxisAngle(axis,angle).multiply(start);
    const slide = Math.min(v/drag,Math.max(0,t-duration));
    const distance = v*(Math.min(t,duration)+slide)-.5*drag*slide*slide;
    const px=x+axis.z*distance, pz=z-axis.x*distance;
    const y = Math.max(0,lift*t-4.905*t*t) + restY*Math.sin(angle);
    mesh.position.set(px,ground(px,pz)+y,pz);
    return t >= duration+v/drag;
  };
}
