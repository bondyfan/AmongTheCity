import {
  Bone, DataTexture, Group, LinearFilter, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, Skeleton, SkinnedMesh, Sphere, Vector3,
} from 'three';
import { Skin, coat } from '../../../wildlife/skin.js';
import { ease } from './paths.js';
import { makeBody } from './tabby/body.js';
import { makeFace } from './tabby/face.js';
import { animate } from './tabby/motion.js';

// The moving silhouette and contact patches live in separate frames.
// Only the soft, broad shadow remains on the road during the jump.
function contacts(animal,legs) {
  const ground = new Group();
  ground.name = 'Tabby shadows';
  animal.add(ground);
  const plane = new PlaneGeometry();
  const data = new Uint8Array(64*64*4).fill(255);
  for (let i=0;i<4096;i++) {
    const x = (i%64-31.5)/32, y = ((i>>6)-31.5)/32;
    data[4*i+3] = 255*Math.max(0,1-x*x-y*y)**2;
  }
  const map = new DataTexture(data,64,64);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  function patch() {
    const mesh = new Mesh(plane,new MeshBasicMaterial({
      map,color:0x211c20,transparent:true,depthWrite:false,
    }));
    mesh.rotation.x = -Math.PI/2;
    ground.add(mesh);
    return mesh;
  }
  const body = patch(), paws = legs.map(patch);
  function pose({x,y,z}) {
    ground.position.set(x,.004,z);
    const fade = ease(y,0,.31);
    body.scale.set(.36+.19*fade,.62+.15*fade,1);
    body.material.opacity = .54-.37*fade;
    for (let i=0;i<legs.length;i++) {
      const {position:p} = legs[i].paw, pad = paws[i];
      const spread = ease(p.y+y,.019,.106);
      pad.visible = spread<1;
      pad.position.set(p.x,.0005,p.z+.011);
      pad.material.opacity = .76*(1-spread);
      pad.scale.set(.091+.06*spread,.125+.06*spread,1);
    }
  }
  function dispose() {
    plane.dispose();
    map.dispose();
    for (const patch of ground.children) patch.material.dispose();
  }
  return {pose,dispose};
}

// The flight owns the world transform. Build and bind in metres before
// attaching the actor to that mark, with the nose along local +Z.
export function tabby(mobile) {
  const animal = new Group(), motion = new Group();
  animal.name = 'Street tabby';
  motion.name = 'Tabby leap';
  animal.add(motion);
  const bones = [];
  function joint(name,x,y,z,parent=motion) {
    const bone = new Bone();
    bone.name = name;
    bone.slot = bones.length;
    bone.position.set(x,y,z);
    parent.add(bone);
    bones.push(bone);
    return bone;
  }
  const skin = new Skin();
  const body = makeBody(skin,joint,mobile);
  const face = makeFace(skin,joint,body.head,mobile);
  const rig = {motion,...body,...face};
  const geometry = skin.finish(1);
  geometry.addGroup(0,face.eyeStart,0);
  geometry.addGroup(face.eyeStart,skin.indices.length-face.eyeStart,1);
  // The pupil already has two modelled catchlights. Soften the broad
  // daylight reflection across the iris when the cat turns towards the sun.
  const eyes = new MeshStandardMaterial({vertexColors:true,roughness:.4});
  const mesh = new SkinnedMesh(geometry,[coat(),eyes]);
  mesh.name = 'Mackerel tabby';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.boundingSphere = new Sphere(new Vector3(0,.22,-.07),.59);
  motion.add(mesh);
  animal.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones),new Matrix4());
  const shadow = contacts(animal,body.legs);
  function pose(u,reduced,sky) {
    animate(rig,u,reduced,sky);
    shadow.pose(motion.position);
  }
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    animal.removeFromParent();
    shadow.dispose();
    mesh.skeleton.dispose();
    geometry.dispose();
    eyes.dispose();
    // The wildlife coat material and fibre texture are shared game assets.
  }
  pose(0,false);
  // The two corneas sit about 64 mm forward of the head joint.
  const gaze = target => body.head.localToWorld(target.set(0,.006,.064));
  return {animal,pose,gaze,dispose};
}
