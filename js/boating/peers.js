import {boatModel,helm,types} from './models.js';
import {swimPose} from './swim-pose.js';
import {clamp,wrap} from './motion.js';

// Cosmetic state only. The relay already carries position, heading and
// stroke phase. Don't save the middle of a river as a return point.
export function waterPacket(game) {
  const b=game.ride, s=game.swim;
  if (b) return {water:{id:b.type.id,...(b.bid?{bid:b.bid}:{}),p:+b.pitch.toFixed(3),r:+b.roll.toFixed(3)},noReturn:1};
  if (s && !s.climb && !s.fall) {
    const water={id:'swim',k:+s.effort.toFixed(2)};
    if (s.blend<1) { water.b=+s.blend.toFixed(2); water.d=+s.depth.toFixed(2); }
    return {water,noReturn:1};
  }
  return game.active ? {noReturn:1} : null;
}

function safe(n,lo,hi) {
  return Number.isFinite(n) ? clamp(n,lo,hi) : 0;
}

// A peer's hull belongs to the avatar, so invisibility, a changed avatar
// or a disconnected peer take it out of the scene automatically.
export function waterPose(r,dt) {
  const {cit,state}=r, mesh=cit.group;
  const w=!state.veh && !state.fly?.pose && state.water;
  if(r.waterPose && (r.waterPose.id!==w?.id || r.waterPose.cit!==cit)) {
    r.waterPose.hull?.removeFromParent();
    r.waterPose=null;
    cit.standPose();
  }
  if(!w) return false;
  const swimmer=w.id==='swim';
  if(!r.waterPose) {
    const type=types.find(t=>t.id===w.id);
    if(!swimmer && !type) return false;
    const hull=swimmer ? null : boatModel(type);
    if(hull) mesh.add(hull);
    r.waterPose={id:w.id,cit,hull,type,phase:safe(state.wt,0,6.29),pitch:0,roll:0};
    r.seated=false;
    cit.actStop?.();
  }
  const a=r.waterPose;
  if(swimmer) {
    const k=safe(w.k,0,1);
    const blend=safe(w.b??1,0,1);
    a.phase+=((2.49+3.03*k+(k>.9?1.26:0))*blend+4.4*safe(state.s,0,4)*(1-blend))*dt;
    a.phase+=wrap(safe(state.wt,0,6.29)-a.phase)*Math.min(1,dt*4);
    swimPose(cit,r.x,r.y+1.29,r.z,r.h,a.phase,k,blend,safe(w.d??1.29,0,1.29));
  } else {
    a.pitch+=(safe(w.p,-.4,.4)-a.pitch)*Math.min(1,dt*9);
    a.roll+=(safe(w.r,-.5,.5)-a.roll)*Math.min(1,dt*9);
    helm(cit,a.type);
    a.hull.scale.setScalar(1/mesh.scale.y);
    a.hull.position.copy(mesh.position).multiplyScalar(-1/mesh.scale.y);
    mesh.rotation.set(a.pitch,r.h,a.roll,'YXZ');
    mesh.position.applyQuaternion(mesh.quaternion);
    mesh.position.x+=r.x; mesh.position.y+=r.y; mesh.position.z+=r.z;
    r.tagY=r.y+(a.type.id==='cabin'?2.9:2.1);
  }
  return true;
}
