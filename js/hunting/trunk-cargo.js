import { MathUtils, Quaternion, Vector3 } from 'three';

const across = new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.PI/2);
const up = new Vector3(0,1,0);
const skinOf = root => root.children.find(child => child.isSkinnedMesh);

// The handoff relaxes the shoulder pose. Keep its angles for the first
// frames of the descent, without making a second animal or skeleton.
export function shoulderPose(root) {
  return skinOf(root)?.skeleton.bones.map(b => b.quaternion.clone());
}

// Work in the sprung body's coordinates. The actor follows suspension, grade
// and steering without a world-space copy each frame while the trunk is shut.
export function stow(car, animal, spec, loading = false, shoulder) {
  const {root, species, scale} = animal;
  const {tail,front,width,floor,belt,sill,hatch} = spec;
  const body = car.mesh.userData.body;
  body.attach(root);
  const from = root.position.clone(), rotation = root.quaternion.clone();
  const mesh = skinOf(root);
  const bones = mesh?.skeleton.bones;
  const folded = bones?.length === 18;
  let size = scale, center = new Vector3(), low = 0;
  const depth = tail-front-.19;
  if (mesh) {
    // Measure the folded pose once, including snout, hooves and antlers.
    // Only the display in the car is fitted. The original size used by the
    // carrying pose and the buyer is never overwritten.
    if (folded) {
      // Rest on the far flank, feet toward the opening for the next lift.
      bones[0].rotation.z = -Math.PI/2;
      bones[1].rotation.x = species==='stag' || species==='roe' ? -1.32 : -.74;
      bones[2].rotation.x = -.35;
      bones[3].rotation.x = -.42;
    }
    root.updateMatrixWorld(true);
    mesh.computeBoundingBox();
    const bounds = mesh.boundingBox;
    const extent = bounds.getSize(new Vector3());
    const height = belt - floor + (hatch ? .09 : -.026);
    size = Math.min(scale, (width*2-.034)/extent.z, depth/extent.x, height/extent.y);
    center = bounds.getCenter(center).multiplyScalar(size).applyQuaternion(across);
    low = bounds.min.y * size;
  }
  const target = new Vector3(-center.x, floor+.009-low,
    tail-.15-depth*.5-center.z);
  const resting = shoulder && shoulderPose(root);
  const lip = new Vector3(target.x, sill+.123-low, tail+.065-center.z);
  function move(t,player) {
    // On the return trip track the actual person until the ownership change.
    // The carrier takes over from here and handles all subsequent poses.
    if (player) {
      const h=player.heading ?? car.heading, small=species==='hare' || species==='rabbit';
      const offset=small ? -.28 : .20;
      from.set(player.pos.x+Math.sin(h)*offset,player.y+(small ? .89 : 1.37),
        player.pos.z+Math.cos(h)*offset);
      body.worldToLocal(from);
      rotation.setFromAxisAngle(up,h-car.heading+Math.PI/2);
    }
    const roll = MathUtils.smoothstep(t,0,.7), slide = MathUtils.smoothstep(t,.5,1);
    root.position.lerpVectors(from,lip,roll).lerp(target,slide);
    root.position.y += .085*Math.sin(Math.PI*roll);
    root.quaternion.slerpQuaternions(rotation,across,roll);
    root.scale.setScalar(MathUtils.lerp(scale,size,roll));
    if (resting) bones.forEach((b,i) =>
      b.quaternion.slerpQuaternions(shoulder[i],resting[i],roll));
    else if (folded) bones[0].rotation.z = (.5-roll)*Math.PI;
  }
  move(loading ? 0 : 1);
  root.visible=true;
  return move;
}

export function unload(ctx,car,animal) {
  const {root} = animal;
  const body = root.parent;
  ctx.scene.attach(root);
  root.scale.setScalar(animal.scale);
  let moved = false;
  try {
    moved = ctx.transfer(car,null,animal);
    return moved;
  } finally {
    if (!moved) body.attach(root);
  }
}
