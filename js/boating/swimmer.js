import { clamp,ease,wrap } from './motion.js';
import { MAX_POOL_STEP } from '../pools/level.js';

const tau=2*Math.PI;
const smooth=k=>k*k*(3-2*k);
const forward=(p,h,r)=>({x:p.x-r*Math.sin(h),z:p.z-r*Math.cos(h)});

// Rotate the complete skeleton about the chest. Preserve the head's
// freeboard as the swimmer tips from treading water into a stroke.
export function swimPose(cit,x,y,z,h,phase,k,roll=0) {
  const mesh=cit.group, parts=cit.parts;
  // Zero seat weight selects the hand-posed rig without bending the knees.
  // standPose would replay a recorded idle over these strokes on human models.
  cit.sitPose(0,1);
  const pitch=.25+1.00*k;
  const reach=Math.cos(phase), top=(cit.headTop||1.8)*mesh.scale.y;
  const chest=top*.77;
  mesh.rotation.set(-pitch,h,roll+.09*k*reach,'YXZ');
  const back=chest*Math.sin(pitch);
  const rise=(top-chest)*Math.cos(.36*pitch);
  mesh.position.set(x+Math.sin(h)*back,y+.263-rise-chest*Math.cos(pitch),z+Math.cos(h)*back);
  parts.head.rotation.x=pitch*.68;
  parts.head.rotation.y=.18*k*Math.sin(phase);
  parts.chest.rotation.x=.1*pitch;
  parts.torso.rotation.y=.2*k*Math.sin(phase);
  for(const s of [-1,1]) {
    const name=s<0?'L':'R', a=phase+(s<0?Math.PI:0);
    const recovery=Math.max(0,Math.sin(a));
    const arm=parts['arm'+name];
    // Tread with the palms, then recover one bent elbow above the surface
    // while the opposite forearm pulls back below it.
    arm.rotation.x=(.54+.25*Math.cos(a))*(1-k)+k*(1.34+1.55*Math.cos(a)+.98*recovery);
    arm.rotation.z=s*((.95-.28*Math.sin(a))*(1-k)+k*(.28+1.02*recovery));
    parts['elbow'+name].rotation.x=.53+.55*recovery+.24*(1-k);
    parts['leg'+name].rotation.x=.18*(1-k)+.27*Math.cos(2*phase+s*Math.PI/2);
    parts['knee'+name].rotation.x=-.14-(.48-.24*k)*(.5+.5*s*Math.sin(2*phase));
    parts['foot'+name].rotation.x=-.42*k;
  }
}

export function startSwim(p,w,y,fx,car=false) {
  const fall=car?0:Math.max(0,p.y-y);
  const state={w,level:y,fall,vy:Math.min(0,p.vy),age:0,phase:0,effort:0,
    vx:car?0:p._dirX*Math.min(3,p.speed),vz:car?0:p._dirZ*Math.min(3,p.speed),
    dip:car ? .61 : .24,probe:0};
  p.grounded=false; p.sprinting=false; p.jumped=false; p.landT=-1;
  p.aimLock=false; p.speed=0; p.vy=0; p.swimming=true;
  p._cit.actStop?.();
  if(!fall && !car) fx.burst(p.pos.x,y,p.pos.z,.84,true);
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
export function landing(waters,x,z,h,level,reach=1.1,fromPool=false) {
  const bank=fromPool?null:waters.world.wetlandBank;
  const pier=(px,pz)=>!fromPool && waters.world.piers?.floor(px,pz);
  const wet=(px,pz)=>waters.at(px,pz) && !bank?.dryAt(px,pz,level) && !Number.isFinite(pier(px,pz));
  for(const off of [0,.28,-.28,.6,-.6]) {
    const point=forward({x,z},h+off,reach);
    if(wet(point.x,point.z) || !waters.world.terrain.ready(point.x,point.z)) continue;
    const ground=waters.world.terrain.heightAt(point.x,point.z);
    const top=pier(point.x,point.z);
    if (Number.isFinite(top) && top>level+1.15) continue;
    const y=waters.world.supportY(point.x,point.z,Number.isFinite(top) ? top+.02 : ground+.45);
    if(y<level-(fromPool?MAX_POOL_STEP+.65:.85) || y>level+4.5) continue;
    const q={...point};
    waters.world.collide(q,.38,{interior:true,yLo:y+.19,yHi:y+1.58,aboveY:y+.3});
    if (Math.hypot(q.x-point.x,q.z-point.z)>.32 || wet(q.x,q.z)) continue;
    return {...q,y};
  }
  return null;
}

export function blockedByBoat(boats,x,z) {
  return boats.some(b=>{
    const dx=x-b.x,dz=z-b.z,s=Math.sin(b.heading),c=Math.cos(b.heading);
    return Math.abs(dx*c-dz*s)<b.type.beam*.5+.2 && Math.abs(dx*s+dz*c)<b.type.len*.5+.2;
  });
}

export function swimStep(a,p,input,yaw,dt,t,waters,fx,boats) {
  const pos=p.pos;
  p._spaceWas=input.keys.has('Space');
  if (a.climb) {
    const r=a.climb;
    r.k=Math.min(1,r.k+dt/r.duration);
    const k=smooth(r.k), move=smooth(clamp((r.k-.22)/.78,0,1));
    pos.x=r.x+(r.to.x-r.x)*move; pos.z=r.z+(r.to.z-r.z)*move;
    p.y=r.y+(r.to.y-r.y)*k+.19*Math.sin(Math.PI*k);
    p.mesh.position.set(pos.x,p.y,pos.z);
    p.mesh.rotation.set(0,p.heading,0);
    p._cit.sitPose(0,1);
    const parts=p._cit.parts;
    parts.torso.rotation.x=-.45*Math.sin(Math.PI*k);
    parts.armL.rotation.x=parts.armR.rotation.x=2.24*(1-k);
    parts.legR.rotation.x=1.16*Math.sin(Math.PI*k);
    parts.kneeR.rotation.x=-1.35*Math.sin(Math.PI*k);
    if(r.k===1) { stand(p,pos.x,pos.z,r.to.y); return false; }
    return true;
  }
  if(a.fall>0) {
    a.vy-=15*dt;
    a.fall=Math.max(0,a.fall+a.vy*dt);
    const x=pos.x+a.vx*dt,z=pos.z+a.vz*dt;
    if(waters.at(x,z)===a.w) { pos.x=x;pos.z=z; }
    p.y=a.level+a.fall;
    p.mesh.position.set(pos.x,p.y,pos.z);
    if(a.fall>0) return true;
    fx.burst(pos.x,a.level,pos.z,.9,true);
  }
  a.age+=dt;
  const mx=input.moveX,mz=input.moveZ, m=Math.min(1,Math.hypot(mx,mz));
  const dx=mz*Math.sin(yaw)+mx*Math.cos(yaw), dz=mz*Math.cos(yaw)-mx*Math.sin(yaw);
  const fast=input.keys.has('ShiftLeft') || input.keys.has('ShiftRight');
  if(p.stamina<=.05) a.tired=true;
  if(p.stamina>.27) a.tired=false;
  const run=fast && m && !a.tired;
  p.stamina=clamp(p.stamina+dt*(run?-.055:.044),0,1);
  const speed=(run?2.54:1.55)/Math.max(1,Math.hypot(dx,dz));
  if(m) p.heading+=clamp(wrap(Math.atan2(-dx,-dz)-p.heading),-4.1*dt,4.1*dt);
  a.effort=ease(a.effort,m*(run?1:.8),3.7,dt);
  const prev=a.phase;
  a.phase=(a.phase+dt*(2.49+3.03*a.effort+(run?1.26:0)))%tau;
  const push=speed*(1+.14*Math.sin(2*a.phase));
  a.vx=ease(a.vx,dx*push,3.8,dt); a.vz=ease(a.vz,dz*push,3.8,dt);
  if((a.probe-=dt)<=0) { a.flow=waters.flow(a.w,pos.x,pos.z); a.probe=.4; }
  const x=pos.x+dt*(a.vx+a.flow.fx*.28),z=pos.z+dt*(a.vz+a.flow.fz*.28);
  const bank=!a.w.pool && (waters.world.wetlandBank?.dryAt(x,z,a.level) || waters.world.piers?.blocked(x,z,.23));
  if(!bank && waters.clear(x,z,a.w,.23) && !blockedByBoat(boats,x,z)) {
    pos.x=x; pos.z=z;
  } else if (m && (bank || !waters.at(x,z))) {
    const to=landing(waters,x,z,Math.atan2(-dx,-dz),a.level,bank ? .64 : 1.1,a.w.pool);
    if(to && !blockedByBoat(boats,to.x,to.z)) {
      a.climb={...pos,y:p.y,to,k:0,duration:.64+Math.max(0,to.y-a.level)*.29};
      return true;
    }
  }
  a.level=waters.level(a.w,pos.x,pos.z);
  const wave=waters.wave(a.w,pos.x,pos.z,t);
  const lift=.034*Math.sin(2*a.phase)+.023*Math.sin(t*2.7);
  const freeboard=lift-a.dip*Math.exp(-a.age*2.8)*Math.cos(a.age*3.1);
  const y=a.level+wave+freeboard;
  p.y=y-1.29;
  p.speed=Math.hypot(a.vx,a.vz);
  p.walkT=a.phase;
  swimPose(p._cit,pos.x,y,pos.z,p.heading,a.phase,a.effort);
  if(a.phase<prev || (prev<Math.PI && a.phase>=Math.PI)) {
    const sign=a.phase<prev?-1:1;
    fx.burst(pos.x+.36*sign*Math.cos(p.heading),y,pos.z-.36*sign*Math.sin(p.heading),.17+.24*a.effort);
    fx.sound.splash(.11+.13*a.effort);
  }
  return true;
}
