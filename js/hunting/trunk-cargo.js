import { MathUtils, Vector3 } from 'three';
import { fold } from './carry-pose.js';
import { rig, pose, roofHeight } from './cargo-space.js';

const up = new Vector3(0,1,0);

// The origin of the rig is not the centre of its folded bounding box.
export function locate(e) {
  const {root}=e.animal;
  root.quaternion.setFromAxisAngle(up,e.yaw);
  root.position.copy(e.shape.center).applyQuaternion(root.quaternion).negate();
  root.position.x+=e.x;
  if(e.space.zone==='roof') root.position.y=roofHeight(e);
  else root.position.y+=e.space.floor+e.h/2;
  root.position.z+=e.z;
}

export function restoreCargo(car,e) {
  const {animal}=e, {root}=animal;
  car.mesh.userData.body.add(root);
  if(e.joints) e.joints.prev=false;
  else rig(animal).skeleton.bones.forEach((b,i)=>b.quaternion.copy(e.shape.angles[i]));
  locate(e);
  root.visible=e.space.zone==='bed'||e.space.zone==='roof';
  if(e.belts) root.parent.add(e.belts);
  e.slide=null;
}

// Move the same skeleton, in the sprung body's frame, through a clear
// waypoint over the sill or eave. Scale never participates in interpolation.
export function stow(car,e,shoulder,side) {
  const {animal,space}=e, {root}=animal;
  const body=car.mesh.userData.body;
  body.attach(root);
  root.scale.setScalar(animal.scale);
  const from=root.position.clone(), rotation=root.quaternion.clone();
  const bones=rig(animal).skeleton.bones;
  // Lift from the actual settled position, including the supported head.
  const rest=!shoulder && e.joints ? pose(animal) : e.shape.angles;
  if(!shoulder) fold(animal);
  const start=shoulder ?? pose(animal);
  locate(e);
  const target=root.position.clone(), end=root.quaternion.clone();
  const lip=target.clone();
  if (space.zone==='roof') {
    lip.x+=side*(space.half+.11);
    lip.y+=.19;
  } else {
    lip.z+=space.back+Math.min(.24,e.d*.5)-e.z;
    lip.y+=Math.max(0,space.sill-space.floor)+.09;
  }
  function move(t,player) {
    if (player) {
      const h=player.heading ?? car.heading, small=animal.species==='hare'||animal.species==='rabbit';
      const offset=small ? -.28 : .20;
      from.set(player.pos.x+Math.sin(h)*offset,player.y+(small ? .89 : 1.37),
        player.pos.z+Math.cos(h)*offset);
      body.worldToLocal(from);
      rotation.setFromAxisAngle(up,h-car.heading+Math.PI/2);
    }
    const roll=MathUtils.smoothstep(t,0,.62), slide=MathUtils.smoothstep(t,.45,1);
    root.position.lerpVectors(from,lip,roll).lerp(target,slide);
    root.position.y+=.085*Math.sin(Math.PI*roll);
    root.quaternion.slerpQuaternions(rotation,end,roll);
    bones.forEach((b,i)=>b.quaternion.slerpQuaternions(start[i],rest[i],roll));
  }
  root.visible=true;
  move(shoulder ? 0 : 1);
  return move;
}

export function unload(ctx,car,e) {
  const {animal}=e, {root}=animal, body=root.parent;
  ctx.scene.attach(root);
  root.scale.setScalar(animal.scale);
  let moved=false;
  try {
    moved=ctx.transfer(car,null,animal,e);
    return moved;
  } finally {
    if(!moved) body.attach(root);
  }
}
