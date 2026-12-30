import { Matrix4, Quaternion, Skeleton, Vector3 } from 'three';
import { applyFist, makeFist } from '../characters/fist.js';

const v=(x,y,z)=>new Vector3(x,y,z);
const q=()=>new Quaternion();
const from=v(), to=v(), axis=v(), pole=v(), start=v(), joint=v();
const turn=q(), end=q(), m=new Matrix4();
const finger=v(), normal=v(), lateral=v();

function basis(forward, thumb, result) {
  finger.copy(forward).normalize();
  normal.crossVectors(finger,thumb).normalize();
  return result.setFromRotationMatrix(m.makeBasis(finger,lateral.crossVectors(normal,finger),normal));
}

// The HG joints have translation-only rest transforms. Solve elbows and
// knees in figure space, then cancel parent rotation at the wrist/ankle.
function reach(upper,lower,tip,target,orientation,x,y,z) {
  upper.updateWorldMatrix(true,false);
  start.setFromMatrixPosition(upper.matrixWorld);
  const a=lower.position.length(), b=tip.position.length();
  axis.subVectors(target,start);
  const d=Math.min(a+b-.00001,Math.max(Math.abs(a-b)+.001,axis.length()));
  axis.normalize();
  const along=(a*a+d*d-b*b)/(2*d);
  pole.set(x,y,z);
  pole.addScaledVector(axis,-axis.dot(pole)).normalize();
  joint.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
  turn.setFromUnitVectors(from.copy(lower.position).normalize(),to.copy(joint).normalize());
  end.setFromUnitVectors(from.copy(tip.position).normalize(),to.copy(axis).multiplyScalar(d).sub(joint).normalize());
  upper.quaternion.setFromRotationMatrix(upper.parent.matrixWorld).invert().multiply(turn);
  lower.quaternion.copy(turn).invert().multiply(end);
  tip.quaternion.copy(end).invert().multiply(orientation);
}

function arm(b,name,s) {
  const hand=b['hand'+name], upper=b['upperArm'+name], lower=b['lowerArm'+name];
  const knuckle=b['middle'+name+'0'].position;
  const thumb=v().subVectors(b['index'+name+'0'].position,b['pinky'+name+'0'].position);
  const bind=basis(knuckle,thumb,q()).invert();
  const palm=v().crossVectors(knuckle,thumb).normalize().multiplyScalar(-s);
  const centre=knuckle.clone().multiplyScalar(.96).addScaledVector(palm,.026);
  const wrist=v(), rotation=q();
  return {hand,centre,hold(point,forward,across) {
    basis(forward,across,rotation).multiply(bind);
    wrist.copy(centre).applyQuaternion(rotation).negate().add(point);
    reach(upper,lower,hand,wrist,rotation,s*.78,-.92,.45);
  },swing(angle) {
    upper.rotation.set(-.21,0,.60);
    lower.rotation.set(.16+angle,0,.09);
    hand.rotation.set(.05,0,.1);
  }};
}

export function gardenRig(av,kind) {
  const bones=av.rig.bones.map(b=>b.clone(false));
  const b=Object.fromEntries(bones.map(bone=>[bone.name,bone]));
  const inverses=bones.map((bone,i)=>{
    const parent=av.rig.parent[i];
    if (parent>=0) bones[parent].add(bone);
    return new Matrix4().fromArray(av.inv,i*16);
  });
  const skeleton=new Skeleton(bones,inverses);
  const fist=makeFist(av.rig), curled=av.rig.restQ.slice();
  applyFist(fist,curled,.68);
  for (const i of fist.bones) {
    if (kind || bones[i].name.includes('R')) bones[i].quaternion.fromArray(curled,4*i);
  }
  const left=arm(b,'L',-1), right=arm(b,'R',1);
  const hip=b.hips.position.clone();
  const ankle=av.rig.dims.ankleY;
  const target=v(), orientation=q(), up=v(0,1,0);
  return {
    skeleton,b,left,right,
    torso(sway,lift,back,bend,twist,gaze,look) {
      b.hips.position.set(sway,hip.y+lift,back);
      b.hips.rotation.set(-bend*.45,0,0);
      b.spine.rotation.x=-bend*.19;
      b.spine1.rotation.x=-bend*.2;
      b.chest.rotation.set(-bend*.16,twist,-sway*.9);
      b.neck.rotation.x=bend*.25-gaze*.42;
      b.head.rotation.set(bend*.44-gaze*.58,look,sway*1.6);
    },
    foot(side,x,y,z,yaw=0) {
      const name=side>0?'R':'L';
      target.set(x,y+ankle,z);
      orientation.setFromAxisAngle(up,yaw);
      reach(b['thigh'+name],b['shin'+name],b['foot'+name],target,orientation,side*.11,0,-1);
    },
    finish(hat) {
      b.hips.updateMatrixWorld(true);
      hat.position.setFromMatrixPosition(b.head.matrixWorld);
      hat.quaternion.setFromRotationMatrix(b.head.matrixWorld);
    },
  };
}
