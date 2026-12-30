import { pose, snapshot } from '../bodymoves.js';
import { clamp } from './motion.js';

const mix=(a,b,k)=>a+(b-a)*k;
const ramp=(a,b,x)=>{
  const k=clamp((x-a)/(b-a),0,1);
  return k*k*(3-2*k);
};

// y is the surface at full buoyancy. The same feet reference (y - 1.29)
// is sent to peers while wading and during the brief dip after a jump.
export function swimPose(cit,x,y,z,h,phase,effort,blend=1,depth=1.29,brace=0) {
  const mesh=cit.group, j=cit.parts;
  // Select the procedural rig. A recorded idle would overwrite the arms.
  cit.sitPose(0,1);
  const reach=Math.cos(phase), sweep=Math.sin(phase);
  const crawl=ramp(.06,.97,effort);
  const pitch=blend*(.20+1.12*crawl);
  const top=(cit.headTop||1.8)*mesh.scale.y, chest=top*.77;
  const back=chest*Math.sin(pitch);
  const rise=(top-chest)*Math.cos(.36*pitch);
  const roll=blend*crawl*(.14*reach-.06*sweep);
  mesh.rotation.set(-pitch,h,roll,'YXZ');
  mesh.position.set(x+Math.sin(h)*back,
    y+mix(-1.29,.263-rise-chest*Math.cos(pitch),blend),z+Math.cos(h)*back);

  const wade=ramp(.05,.92,depth), step=Math.min(1,effort*1.5);
  const balance=step*(1-blend);
  const breath=ramp(.15,.95,-sweep)*crawl*blend;
  j.body.position.y=-.12*brace-.038*balance*reach*reach;
  j.torso.rotation.set(-.12*balance-.27*brace,.11*balance*reach+.28*blend*crawl*reach,-.055*balance*sweep);
  j.chest.rotation.x=.095*pitch;
  j.head.rotation.x=.68*pitch+.1*balance+.13*brace;
  j.head.rotation.y=.48*breath-.11*blend*crawl*reach;

  for (let side=-1;side<=1;side+=2) {
    const name=side<0?'L':'R', f=side*reach, u=side*sweep;
    // At maximum reach the hand enters. Pull below the chest, release
    // beside the hip, then carry the bent elbow wide on the return.
    const recovery=Math.max(0,-u), pull=Math.max(0,u);
    const arm=j['arm'+name];
    const stroke=mix(.72+.28*f,1.44+1.52*f+.66*recovery,crawl);
    const spread=mix(.96+.29*u,.21+.17*pull+1.18*recovery,crawl);
    arm.rotation.x=mix(.08+.27*balance*f+.28*wade,stroke,blend)+.56*brace;
    arm.rotation.z=side*(mix(.1+.5*wade+.07*balance*u,spread,blend)+.36*brace);
    j['elbow'+name].rotation.x=mix(.21+.41*wade,.83+crawl*(.91*recovery+.71*pull-.63),blend);

    // High knees clear the water on the swing foot. The other leg
    // supports the hips until buoyancy takes over from the last step.
    const lift=Math.max(0,u)*balance;
    const kick=side*Math.sin(3*phase);
    const thigh=mix(.22+.22*u,.04+.24*kick,crawl);
    const knee=mix(-.51-.29*u,-.24+.17*side*Math.cos(3*phase),crawl);
    j['leg'+name].rotation.x=mix(-.46*step*f+lift*(.38+.36*wade),thigh,blend)+.49*brace;
    j['knee'+name].rotation.x=mix(-.08-lift*(.74+.54*wade),knee,blend)-.87*brace;
    j['foot'+name].rotation.x=mix(.16*step*f+.12*lift,-.21-.28*crawl-.10*kick,blend)+.33*brace;
  }
}

export function beginClimb(p,to,level) {
  const {position,rotation}=p.mesh;
  return {...p.pos,y:p.y,to,k:0,from:snapshot(p._cit.parts),
    dx:position.x-p.pos.x,dy:position.y-p.y,dz:position.z-p.pos.z,
    pitch:rotation.x,roll:rotation.z,duration:.72+Math.max(0,to.y-level)*.28};
}

export function climbStep(p,r,dt) {
  const k=r.k=Math.min(1,r.k+dt/r.duration);
  const reach=ramp(0,.27,k), pull=ramp(.16,.76,k), move=ramp(.26,.91,k);
  const push=1-ramp(.58,1,k), knee=ramp(.24,.57,k)*push;
  const x=p.pos.x=mix(r.x,r.to.x,move), z=p.pos.z=mix(r.z,r.to.z,move);
  p.y=mix(r.y,r.to.y,pull)+.1*Math.sin(Math.PI*pull);
  p.mesh.position.set(x+r.dx*(1-reach),p.y+r.dy*(1-reach),z+r.dz*(1-reach));
  p.mesh.rotation.set(r.pitch*(1-reach),p.heading,r.roll*(1-reach),'YXZ');
  p._cit.sitPose(0,1);
  const j=p._cit.parts;
  j.body.position.y=-.17*knee;
  j.torso.rotation.x=-.56*knee;
  j.head.rotation.x=.23*knee;
  j.armL.rotation.x=j.armR.rotation.x=(2.18-1.6*pull)*push;
  j.armL.rotation.z=-(j.armR.rotation.z=.2*push);
  j.elbowL.rotation.x=j.elbowR.rotation.x=.86*Math.sin(Math.PI*pull);
  j.legR.rotation.x=1.36*knee;
  j.kneeR.rotation.x=-1.52*knee;
  j.legL.rotation.x=.57*knee;
  j.kneeL.rotation.x=-.93*knee;
  pose(j,r.from,1-reach);
  return k===1;
}
