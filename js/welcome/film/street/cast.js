import { Bone, Group, Quaternion, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import { dress } from './textures.js';
import { grip, fingers } from './hands.js';

// Avatar geometry already has its bind pose baked into figure space.
// Keep the bank's bone order and hierarchy. Only pose data is private.
function skeleton(rig,body) {
  const bones = rig.names.map(name=>Object.assign(new Bone(),{name}));
  const rest = i=>new Vector3().fromArray(rig.worldP,i*3);
  bones.forEach((bone,i)=>{
    const parent = rig.parent[i];
    bone.position.copy(rest(i));
    if (parent>=0) bone.position.sub(rest(parent));
    (bones[parent] || body).add(bone);
  });
  body.updateMatrixWorld(true);
  return new Skeleton(bones);
}

const down = new Vector3(0,-1,0);

// Solve both links in the stage frame. Remove the parent's rotation only
// after finding the bend, so a moving shoulder never drags a planted grip.
function limb(stage, upper, lower, end, pole) {
  const a = lower.position.length(), b = end.position.length();
  const upperBind = new Quaternion().setFromUnitVectors(lower.position.clone().normalize(),down);
  const lowerBind = new Quaternion().setFromUnitVectors(end.position.clone().normalize(),down);
  const axis = new Vector3(), bend = new Vector3(), from = new Vector3();
  const q = new Quaternion(), parent = new Quaternion(), base = new Quaternion();
  return (goal, turn) => {
    stage.worldToLocal(upper.getWorldPosition(from));
    axis.subVectors(goal,from);
    const d = Math.min(a+b-.0001,Math.max(Math.abs(a-b)+.0001,axis.length()));
    axis.normalize();
    const along = (a*a-b*b+d*d)/(2*d);
    bend.copy(pole).addScaledVector(axis,-pole.dot(axis)).normalize()
      .multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(axis,along);
    upper.parent.getWorldQuaternion(parent).invert().multiply(stage.getWorldQuaternion(base));
    q.setFromUnitVectors(down,bend.normalize()).multiply(upperBind);
    upper.quaternion.multiplyQuaternions(parent,q);
    axis.multiplyScalar(d).addScaledVector(bend,-a).normalize();
    parent.setFromUnitVectors(down,axis).multiply(lowerBind);
    lower.quaternion.multiplyQuaternions(q.invert(),parent);
    end.quaternion.multiplyQuaternions(parent.invert(),turn);
  };
}

export function actor(stage, right, floor, av, mobile) {
  const {rig} = av, D = rig.dims;
  const group = new Group(), body = new Group();
  group.name = 'street-'+av.id;
  group.add(body);
  const skin = skeleton(rig,body), bones = skin.bones;
  const J = Object.fromEntries(Object.entries(rig.map).map(([name,i])=>[name,bones[i]]));
  const front = right ? 'L' : 'R', back = right ? 'R' : 'L';
  const flex = fingers(rig,bones,front,right);
  const mesh = new SkinnedMesh(av.geometry,av.material);
  mesh.bind(skin);
  mesh.boundingSphere = new Sphere(new Vector3(0,D.hipY,0),1.35);
  mesh.castShadow = true;
  group.add(mesh);
  stage.add(group);

  const s = right ? -1 : 1;
  group.rotation.y = -s*1.93;
  group.position.set(-s*.48,0,0);
  const position = (joint,offset=new Vector3()) => stage.worldToLocal(joint.localToWorld(offset));
  const legs = [front,back].map((side,i)=>{
    const goal = position(J['foot'+side]);
    goal.z += i ? -.06 : .06;
    goal.x += s*(i ? -.126 : .082);
    goal.y = floor(goal.x,goal.z)+D.ankleY;
    const start = goal.clone(), finish = start.clone();
    if (right && !i) {
      finish.x += .315;
      finish.z += .058;
      finish.y = floor(finish.x,finish.z)+D.ankleY;
    }
    const contact = { x:0, y:0, z:0, lift:0, side:s };
    const turn = group.quaternion.clone(), pitch = new Quaternion();
    const across = new Vector3(1,0,0);
    const solve = limb(stage,J['upperLeg'+side],J['lowerLeg'+side],J['foot'+side],new Vector3(s,0,.33));
    function plant(step) {
      const progress = right && !i ? step : 0;
      const lift = Math.sin(progress*Math.PI);
      goal.lerpVectors(start,finish,progress);
      contact.x = goal.x+s*.065;
      contact.y = goal.y-D.ankleY;
      contact.z = goal.z+.02;
      contact.lift = lift;
      goal.y += .083*lift;
      // Toe first on takeoff, heel first on landing. The ankle is level
      // at both planted poses, even when the paving slopes.
      turn.copy(group.quaternion).multiply(pitch.setFromAxisAngle(across,(-.29+.48*progress)*lift));
      solve(goal,turn);
    }
    return { goal, plant, contact };
  });
  const y = Math.min(...legs.map(l=>l.goal.y))-D.ankleY;
  const arm = (side,kind,z) => {
    const {rotation,offset} = grip(rig,side,kind);
    const wrist = J['hand'+side], point = new Vector3(), orientation = new Quaternion();
    const pole = kind==='cup' ? new Vector3(-.72,-1,-.8) : new Vector3(-s*.27,-1,z);
    const solve = limb(stage,J['upperArm'+side],J['lowerArm'+side],wrist,pole);
    return (at,turn) => {
      point.copy(offset).applyQuaternion(turn).negate().add(at);
      solve(point,orientation.multiplyQuaternions(turn,rotation));
    };
  };
  const near = arm(front,right ? 'neck' : 'bottle',.63);
  const far = arm(back,right ? 'cup' : 'push',-.53);
  const normal = new Quaternion(), base = new Quaternion();
  const facing = new Quaternion().setFromAxisAngle(new Vector3(0,1,0),-Math.PI/2);
  const undress = dress(mesh,av,mobile);
  return {
    y, front:near, back:far,
    feet:legs.map(({contact})=>contact),
    pose(shift,drop,lean,twist,nod,look,speech,open,step=0) {
      body.position.set(0,y-.027-drop,-shift);
      J.spine.rotation.set(-lean,-s*twist,0);
      J.chest.rotation.set(-.05,-s*twist*.52,0);
      J.head.rotation.set(lean+.05+nod,s*(.33+look+twist),-s*twist*.35);
      if (av.jaw>=0) bones[av.jaw].rotation.x = -speech*.14;
      flex(open);
      for (const leg of legs) leg.plant(step);
    },
    lips:()=>position(J.head,new Vector3(0,.05,-.10)),
    shoulder:()=>position(J.chest,new Vector3(-.06,D.shoulderY-D.spineY-.092,-.1614)),
    coat:()=>stage.getWorldQuaternion(base).invert().multiply(J.chest.getWorldQuaternion(normal)).multiply(facing),
    release() {
      skin.dispose();
      undress();
    },
  };
}
