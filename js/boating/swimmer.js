import { clamp,ease,wrap } from './motion.js';
import { swimPose, beginClimb, climbStep } from './swim-pose.js';
import { pose, snapshot } from '../bodymoves.js';
import { WALK } from '../config.js';
import { MAX_POOL_STEP } from '../pools/level.js';

export { swimPose };

const tau=2*Math.PI;
const smooth=k=>k*k*(3-2*k);
const buoyancy=depth=>smooth(clamp((depth-.78)/.48,0,1));
const forward=(p,h,r)=>({x:p.x-r*Math.sin(h),z:p.z-r*Math.cos(h)});

function impact(a,p,fx) {
  const fall=clamp(-a.vy/9,0,1);
  a.impact=fall;
  a.dip=.08+.49*fall;
  const splash=.10+.36*Math.min(1,a.depth)+.62*fall+.045*Math.hypot(a.vx,a.vz);
  fx.burst(p.pos.x,a.level,p.pos.z,splash,true);
}

export function startSwim(p,w,y,fx,car=false,depth=1.65) {
  const fall=car?0:Math.max(0,p.y-y);
  // A landing on the survey grid can zero vy just before walkIn runs.
  const vy=p.landT>=0 && p.landT<.08 ? -3-7*p.landHard : Math.min(0,p.vy);
  const speed=car?0:Math.min(4,p.speed);
  const state={w,level:y,depth,fall,vy,age:0,phase:p.walkT%tau,effort:Math.min(.8,speed/3),
    vx:p._dirX*speed,vz:p._dirZ*speed,probe:0,impact:0,dip:0,
    blend:car?buoyancy(depth):0,entry:car?null:snapshot(p._cit.parts)};
  p.swimming=!fall && depth>=1.08;
  p.grounded=!p.swimming && !fall;
  p.sprinting=false; p.jumped=false; p.landT=-1; p.airT=0;
  p.aimLock=false; p.vy=0; p.speed=speed;
  p._cit.actStop?.();
  if (car) {
    state.dip=.61;
    p.y=y-Math.min(depth,1.9);
  } else if (!fall) impact(state,p,fx);
  return state;
}

export function stand(p,x,z,y) {
  p.swimming=false;
  p.mesh.rotation.set(0,p.heading,0,'YXZ');
  p.mesh.position.set(x,y,z);
  p.pos.x=x; p.pos.z=z; p.y=y; p.vy=0; p.speed=0;
  p.grounded=true; p.airT=0; p.landT=-1;
  p._cit.standPose();
}

// Look beyond the water edge for solid footing, then ask normal collision
// to validate the landing. No warping through a building or onto a bridge.
export function landing(waters,x,z,h,level,reach=1.1,fromPool=false,boats=[]) {
  const bank=fromPool?null:waters.world.wetlandBank ?? waters.world.naturalBanks;
  const pier=(px,pz)=>!fromPool && waters.world.piers?.floor(px,pz);
  const wet=(px,pz)=>waters.at(px,pz) && !bank?.dryAt(px,pz,level) && !Number.isFinite(pier(px,pz));
  for(const off of [0,.28,-.28,.6,-.6]) {
    const point=forward({x,z},h+off,reach);
    if(wet(point.x,point.z) || !waters.world.terrain.ready(point.x,point.z)) continue;
    const ground=waters.world.terrain.heightAt(point.x,point.z);
    const top=pier(point.x,point.z);
    if (Number.isFinite(top) && top>level+1.15) continue;
    const y=waters.world.supportY(point.x,point.z,Number.isFinite(top) ? top+.02 : ground+.45);
    if(!Number.isFinite(y) || y<level-(fromPool?MAX_POOL_STEP+.65:.85) || y>level+1.35) continue;
    const q={...point};
    waters.world.collide(q,WALK.radius,{interior:true,waterEntry:true,yLo:y+.19,yHi:y+1.58,aboveY:y+.3});
    if (Math.hypot(q.x-point.x,q.z-point.z)>.32 || wet(q.x,q.z) || blockedByBoat(boats,q.x,q.z)) continue;
    if (!waters.world.terrain.ready(q.x,q.z)) continue;
    const floor=waters.world.supportY(q.x,q.z,y+.15);
    if (!Number.isFinite(floor) || Math.abs(floor-y)>.18) continue;
    return {...q,y:floor};
  }
  return null;
}

function hullRadius(b,x,z) {
  const dx=x-b.x,dz=z-b.z,s=Math.sin(b.heading),c=Math.cos(b.heading);
  return Math.max(Math.abs(dx*c-dz*s)/(b.type.beam*.5+.2),Math.abs(dx*s+dz*c)/(b.type.len*.5+.2));
}

export function blockedByBoat(boats,x,z,from) {
  // A moving hull can overlap a swimmer. Permit movement out of that
  // overlap while refusing a step into it from outside.
  for (const b of boats) {
    const r=hullRadius(b,x,z);
    if (r<1 && (!from || r<=hullRadius(b,from.x,from.z))) return true;
  }
  return false;
}

// A foot can cross the shallow strip where a hull already grounds.
// Stop at the actual pier outline, even when starting inside its boat padding.
function dry(waters,a,x,z) {
  const world=waters.world;
  return !a.w.pool && ((world.wetlandBank ?? world.naturalBanks)?.dryAt(x,z,a.level)
    || Number.isFinite(world.piers?.floor(x,z)));
}

function pass(waters,a,boats,x,z,from) {
  return !dry(waters,a,x,z) && waters.clear(x,z,a.w,.23,true) && !blockedByBoat(boats,x,z,from);
}

function move(a,p,waters,boats,x,z,m,heading) {
  const pos=p.pos;
  if (pass(waters,a,boats,x,z,pos)) {
    pos.x=x; pos.z=z;
    return true;
  }
  if (m && (dry(waters,a,x,z) || !waters.at(x,z))) {
    // Let a wader take the next short step without a full pull-up.
    if (!a.w.pool && !p.swimming) {
      const q=landing(waters,x,z,heading,a.level,.085,false,boats);
      if (q && Math.abs(q.y-p.y)<.28) {
        const speed=p.speed;
        stand(p,q.x,q.z,q.y);
        p.speed=speed;
        p._dirX=-Math.sin(heading); p._dirZ=-Math.cos(heading);
        return false;
      }
    }
    const to=landing(waters,x,z,heading,a.level,a.w.pool?1.1:.64,a.w.pool,boats);
    if (to) {
      a.climb=beginClimb(p,to,a.level);
      p.grounded=false;
      return true;
    }
  }
  // Slide along a blocked edge. Cancel only the rejected component so
  // turning away from a wall or mooring never fights stored velocity.
  if (x!==pos.x && pass(waters,a,boats,x,pos.z,pos)) { pos.x=x; a.vz=0; }
  else if (z!==pos.z && pass(waters,a,boats,pos.x,z,pos)) { pos.z=z; a.vx=0; }
  else a.vx=a.vz=0;
  return true;
}

export function swimStep(a,p,input,yaw,dt,t,waters,fx,boats) {
  const pos=p.pos;
  p._spaceWas=input.keys.has('Space') || !!input.touch?.jump;
  if (input.touch?.jump) input.touch.jump=false;
  if (a.climb) {
    if (!climbStep(p,a.climb,dt)) return true;
    stand(p,pos.x,pos.z,a.climb.to.y);
    return false;
  }
  if (a.fall>0) {
    // Split the contact frame so horizontal momentum is integrated once.
    a.vy-=21*dt;
    const air=Math.min(dt,a.fall/-a.vy);
    a.fall=Math.max(0,a.fall+a.vy*dt);
    const x=pos.x+a.vx*air,z=pos.z+a.vz*air;
    if (pass(waters,a,boats,x,z,pos)) { pos.x=x; pos.z=z; }
    a.level=waters.level(a.w,pos.x,pos.z);
    p.y=a.level+a.fall;
    p.mesh.position.set(pos.x,p.y,pos.z);
    if (a.fall>0) return true;
    a.depth=waters.depth(a.w,pos.x,pos.z,a.level);
    impact(a,p,fx);
    dt-=air;
  }
  a.age+=dt;
  const mx=input.moveX,mz=input.moveZ, m=Math.min(1,Math.hypot(mx,mz));
  const dx=mz*Math.sin(yaw)+mx*Math.cos(yaw), dz=mz*Math.cos(yaw)-mx*Math.sin(yaw);
  const fast=input.keys.has('ShiftLeft') || input.keys.has('ShiftRight');
  if (p.stamina<=.05) a.tired=true;
  if (p.stamina>.27) a.tired=false;
  const run=fast && m && !a.tired;
  p.stamina=clamp(p.stamina+dt*(run?-.055:.044),0,1);
  p.tired=Math.max(0,p.tired-dt);
  const heading=Math.atan2(-dx,-dz), turn=(9-4.9*a.blend)*dt;
  if (m) p.heading+=clamp(wrap(heading-p.heading),-turn,turn);
  const drag=smooth(clamp(a.depth,0,1));
  const wade=(run?3.48:WALK.walk)*(1-.51*drag);
  const speed=(wade+((run?2.54:1.55)-wade)*a.blend)/Math.max(1,Math.hypot(dx,dz));
  const push=speed*(1+.14*a.blend*Math.sin(2*a.phase));
  const response=9-5.2*a.blend;
  a.vx=ease(a.vx,dx*push,response,dt); a.vz=ease(a.vz,dz*push,response,dt);
  if ((a.probe-=dt)<=0) { a.flow=waters.flow(a.w,pos.x,pos.z); a.probe=.4; }
  const drift=.28*a.blend;
  const x=pos.x+dt*(a.vx+a.flow.fx*drift), z=pos.z+dt*(a.vz+a.flow.fz*drift);
  const ox=pos.x, oz=pos.z;
  if (!move(a,p,waters,boats,x,z,m,heading)) return false;
  if (a.climb) return true;

  a.level=waters.level(a.w,pos.x,pos.z);
  a.depth=waters.depth(a.w,pos.x,pos.z,a.level);
  // Hysteresis uses still water. A wave should bob the head without
  // changing gait or putting a foot back on the bottom.
  p.swimming=a.depth >= (p.swimming ? .94 : 1.08);
  const target=buoyancy(a.depth);
  a.blend+=clamp(target-a.blend,-dt*3.8,dt*3.8);
  p.speed=Math.hypot(a.vx,a.vz);
  a.effort=ease(a.effort,m*(run?1:.8),response,dt);
  const prev=a.phase;
  const stride=4.4*Math.hypot(pos.x-ox,pos.z-oz);
  const stroke=dt*(2.49+3.03*a.effort+(run?1.26:0));
  a.phase=(prev+stride*(1-a.blend)+stroke*a.blend)%tau;

  const wave=waters.wave(a.w,pos.x,pos.z,t);
  const lift=.034*Math.sin(2*a.phase)+.023*Math.sin(t*2.7);
  const dip=a.dip*Math.exp(-a.age*2.8)*Math.cos((a.age-.32)*5);
  const surface=a.surface=a.level+wave;
  const y=Math.max(a.level-a.depth,surface+lift-dip-1.29);
  const drop=4.2+3*a.impact;
  p.y+=clamp(y-p.y,-dt*drop,dt*drop);
  p.grounded=!p.swimming && Math.abs(p.y-y)<.04;
  p.walkT=a.phase;
  const brace=a.impact*Math.sin(Math.PI*Math.min(1,a.age/.48));
  swimPose(p._cit,pos.x,p.y+1.29,pos.z,p.heading,a.phase,a.effort,a.blend,a.depth,brace);
  if (a.entry) {
    pose(p._cit.parts,a.entry,1-smooth(Math.min(1,a.age/.21)));
    if (a.age>=.21) a.entry=null;
  }
  if (a.age>.18 && (a.phase<prev || (prev<Math.PI && a.phase>=Math.PI))) {
    const side=(a.phase<prev?1:-1)*(a.blend>.5?1:-1);
    const r=(.14+.22*a.blend)*side;
    const k=(.10+.17*a.depth/(1+a.depth)+.16*a.blend)*(.44+.7*a.effort);
    fx.burst(pos.x+r*Math.cos(p.heading),surface,pos.z-r*Math.sin(p.heading),k);
    fx.sound.splash(k*.67);
  }
  return true;
}
