import * as THREE from 'three';
import { avatar } from '../../../characters/avatars.js';
import { deltasFromJoints, SLOT_COUNT, solve } from '../../../characters/retarget.js';
import { figureMatrices, skinMatrices } from '../../../characters/skinpose.js';
import { makeFist, applyFist } from '../../../characters/fist.js';
import { citizenPalm, rightPalm } from './hand.js';
import { bodyDims } from '../../../bodyshape.js';
import { BodyMesh } from '../../../bodymesh.js';
import { buildBody } from '../../../bodybuild.js';
import { buildHead } from '../../../bodyhead.js';
import { buildJoints } from '../../../bodyjoints.js';
import { pickOutfit, seededRnd } from '../../../wardrobe.js';

// Use the game's resident people and pose solver. Keep a private palette so
// a seek cannot advance a pedestrian's animation or require another download.
function bindAvatar(av, J, mesh) {
  const {rig} = av;
  const delta = new Float32Array(SLOT_COUNT*4), has = new Uint8Array(SLOT_COUNT);
  const pose = new Float32Array(rig.n*4), world = new Float32Array(rig.n*16);
  const skeleton = new THREE.Skeleton(Array(rig.n).fill(null));
  skeleton.update = () => {};
  mesh.bindMode = 'detached';
  mesh.bind(skeleton,new THREE.Matrix4());
  J.body.visible = false;
  const fingers = makeFist(rig);
  function sync(grip = .33) {
    deltasFromJoints(J,delta,has);
    solve(rig,delta,has,pose);
    applyFist(fingers,pose,grip);
    figureMatrices(rig,pose,null,av.root,world);
    skinMatrices(world,av.inv,rig.n,skeleton.boneMatrices);
    if (skeleton.boneTexture) skeleton.boneTexture.needsUpdate = true;
  }
  return {sync,palm:rightPalm(rig,world)};
}

export function actor(id, seed, clothes, near = false) {
  const av = avatar(id);
  const key = id.startsWith('f') ? 'f30' : 'm30';
  const d = av ? {...av.rig.dims, k:1, shoulderTopY:av.rig.dims.neckY}
               : bodyDims(key,key === 'f30' ? 1.69 : 1.8);
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  const {bones,J} = buildJoints(d,group,body);
  let mesh, sync, palm;
  if (av) {
    mesh = near || !av.farGeometry ? new THREE.SkinnedMesh(av.geometry,av.material)
                                   : new THREE.SkinnedMesh(av.farGeometry,av.farMaterial);
    ({sync,palm} = bindAvatar(av,J,mesh));
  } else {
    // Same fallback as the city's procedural citizens on a cold start.
    const look = pickOutfit(key,seededRnd(seed),clothes);
    const shape = new BodyMesh();
    shape.scale = d.k;
    buildBody(shape,d,look);
    buildHead(shape,d,look);
    mesh = new THREE.SkinnedMesh(shape.build(),new THREE.MeshLambertMaterial({vertexColors:true}));
    group.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones),new THREE.Matrix4());
    palm = citizenPalm(J);
  }
  mesh.name = av ? 'avatar/'+id : 'citizen/'+key;
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,1,0),1.35);
  group.add(mesh);
  return {
    group, J, hipY:d.hipY, sync, palm,
    dispose() {
      group.removeFromParent();
      mesh.skeleton.dispose();
      if (!av) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
