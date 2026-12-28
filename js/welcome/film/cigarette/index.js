import { MathUtils, Matrix4, Vector3 } from 'three';
import { GroundContact } from '../../../ground-contact.js';
import { xAt, zAt } from '../../../miru-ultra/life/walks.js';
import { ease } from '../cut.js';
import { boot } from './boot.js';
import { contacts } from './contact.js';
import { fall, impact, release, stamp } from './fall.js';
import { joint, model } from './model.js';

const duration=4.2, exit=3.5, dropIn=1.05;
const u=193.62, v=.02;
const {lerp,clamp}=MathUtils;

// Fit the local floor to the game's road grade. The settled stub and sole
// share this tangent plane, 45 cm before the first eye mark of the walk.
function place(stage,ground,world) {
  const point=(a,b)=>{
    const x=xAt(a,b), z=zAt(a,b);
    return new Vector3(x,ground(x,z),z);
  };
  const forward=point(u+.13,v).sub(point(u-.13,v)).normalize();
  const right=point(u,v+.13).sub(point(u,v-.13));
  const up=new Vector3().crossVectors(right,forward).normalize();
  const mark=point(u,v);
  // The mesh includes millimetres of rank lift on top of the walker's
  // grade. Read its triangle once while the avenue is held for rehearsal.
  if (world?.built?.get) {
    const surface=new GroundContact(), floor={};
    surface.prepare(world,mark.x,mark.z,0);
    surface.read(floor,world,mark,mark.x,mark.z,{y:mark.y,road:true});
    if (floor.id!=null && floor.up>.96 && Math.abs(floor.y-mark.y)<.06) {
      mark.y=floor.y;
      up.set(-floor.sx,1,-floor.sz).normalize();
      forward.projectOnPlane(up).normalize();
    }
  }
  right.crossVectors(forward,up).normalize();
  stage.position.copy(mark).addScaledVector(up,.00045);
  stage.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(forward,up,right));
  stage.scale.setScalar(.001);
  stage.updateMatrix();
  const eye=point(194.07,.37);
  eye.y+=.18;
  const target=eye.clone().addScaledVector(forward,Math.cos(.25)).addScaledVector(right,Math.sin(.25));
  return {eye:eye.toArray(),target:target.toArray(),fov:32};
}

function camera(stage,ctx) {
  const eye=new Vector3(), aim=new Vector3(), end=new Vector3(), direction=new Vector3();
  const along=new Vector3(1,0,0).applyQuaternion(stage.quaternion).setY(0).normalize();
  const across=new Vector3(-along.z,0,along.x);
  return (t,p,to)=>{
    const portrait=(ctx?.camera?.aspect ?? 1.77)<.85;
    const swing=ease(t,0,release+.19), drop=ease(t,release,impact);
    const settle=ease(t,impact-.24,stamp+.09);
    const pressure=ease(t,stamp-.34,exit);
    const widen=ease(t,impact+.24,exit);
    // Keep the flick in the frame and let the paper lead the tilt. The
    // dolly brakes above the paving, it never rides the two little hops.
    const h=t<impact ? p.y : 0;
    const rail=h<74 ? 44+Math.max(0,h-14)**2/120 : h;
    const hold=(portrait ? 19 : 34)*(1-swing);
    const lift=lerp(49,31,drop)-12*settle;
    eye.set(p.x-271+28*swing+15*drop+4*widen,rail+lift,p.z-148+59*swing+55*drop+68*settle);
    aim.set(p.x+.42*hold,lerp(h,14,ease(t,impact-.17,impact))+16*pressure,p.z-hold);
    eye.applyMatrix4(stage.matrix);
    aim.applyMatrix4(stage.matrix).sub(eye).normalize();
    let fov=25-4.5*swing+2*drop+9*widen;
    if (t>exit) {
      // The woman enters on the far side of the toe. Let the lens pass
      // to its right, then arrive with the walking rig's 0.55 m/s speed.
      const q=(t-exit)/(duration-exit), blend=q*q*(3-2*q);
      end.fromArray(to.eye);
      direction.fromArray(to.target).sub(end);
      const distance=direction.length();
      const arc=Math.sin(q*Math.PI)**2;
      eye.lerp(end,blend).addScaledVector(along,.55*(duration-exit)*q*q*(q-1));
      eye.addScaledVector(across,.042*arc);
      aim.lerp(direction.normalize(),blend).addScaledVector(across,.21*arc);
      aim.setLength(lerp(1,distance,blend));
      fov=lerp(fov,to.fov,blend);
    }
    return {eye:eye.toArray(),target:aim.add(eye).toArray(),fov,near:to.near ?? .045,far:to.far ?? 275};
  };
}

export function createShot({ctx,root,ground,mobile,reduced}) {
  const stage=joint(root,'Třída Míru, ground detail');
  const art=model(mobile);
  function dispose() {
    stage.removeFromParent();
    art.dispose();
  }
  try {
    const fallback=place(stage,ground,ctx?.world);
    const lens=camera(stage,ctx);
    const shade=contacts(stage,art);
    const move=fall(stage,art,shade);
    const step=boot(stage,art,shade);
    function sample(t,from,to) {
      t=clamp(t+dropIn,dropIn,duration);
      const next=to ?? fallback;
      stage.visible=!reduced && t<duration;
      if (!stage.visible) return next;
      // Enter after release, with the filter already falling.
      const center=move(t);
      step(t);
      return lens(t,center,next);
    }
    return {sample,dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}
