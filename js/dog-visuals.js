// One skinned instance per dog. Display batches are independent of who
// owns the animal or how the simulation selected a behaviour.
import { CircleGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, Group,
  InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Sphere, Vector3 } from 'three';
import { PLAYER_SCALE } from './config.js';
import { dogRig, dogPose, JOINT, POSE_SIZE } from './dog-rig.js';
import { dogShape } from './dog-shape.js';
import { fitShepherdTail } from './dog-shepherd.js';

// A single translucent batch for the small contact shadows that fall
// between sun-map texels. Lifted paws lose their contact on the way up.
function pawContacts(capacity) {
  const disc = new CircleGeometry(1,12).rotateX(-Math.PI/2);
  const tint = new Float32BufferAttribute(new Float32Array(disc.attributes.position.count*4),4);
  tint.setXYZW(0,.01,.008,.006,.56);
  disc.setAttribute('color',tint);
  const batch = new InstancedMesh(disc,new MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-1,
  }),capacity*4);
  batch.name = 'dog-paw-contacts';
  batch.frustumCulled = false;
  batch.instanceMatrix.setUsage(DynamicDrawUsage);
  batch.count = 0;
  return batch;
}

const paw = new Matrix4();
function plant(batch,rig,rows,root,floors) {
  const first = (JOINT.leg+2)*16;
  for (let i=0; i<4; i++) {
    const k = first+i*48, hind = i>=2, floor = floors[i];
    const radius = (rig.bull ? .109 : .084)*Math.max(0,1-(rows[k+13]-floor)*17);
    if (radius<.01) continue;
    const x = (i%2 ? 1 : -1)*rig.width*(hind ? .57 : .63);
    const z = hind ? rig.rear+.014 : rig.front-.02;
    paw.makeScale(radius,1,radius*1.28).setPosition(x+rows[k+12],floor+.008,z+rows[k+14]);
    batch.setMatrixAt(batch.count++,paw.premultiply(root));
  }
}

export function createDogVisuals(scene, capacity) {
  const mesh = new Group();
  mesh.name = 'psi';
  mesh.count = 0;
  mesh.visible = false;
  scene.add(mesh);
  const material = new MeshStandardMaterial({vertexColors:true, roughness:.87});
  const batches = new Map(), root = new Matrix4(), pivot = new Matrix4();
  const coat = new Color(), bound = new Sphere(), scale = new Vector3();
  const contacts = pawContacts(capacity);
  const floors = new Float32Array(4);
  mesh.add(contacts);
  let time = 0, eye = globalThis.__atc?.camera?.position;

  function batchFor(breed, close) {
    const key = breed.key + (close ? '-near' : '-far');
    let batch = batches.get(key);
    if (!batch) {
      const rig = dogRig(breed);
      batch = new InstancedMesh(dogShape(rig,close,breed.key),material,capacity);
      batch.name = 'dog-' + key;
      batch.userData.rig = rig;
      batch.userData.dogPoses = [];
      batch.instanceMatrix.setUsage(DynamicDrawUsage);
      batch.boundingSphere = new Sphere();
      batch.castShadow = batch.receiveShadow = true;
      batch.onBeforeRender = (_, __, camera) => { eye = camera.position; };
      batch.count = 0;
      mesh.add(batch);
      batches.set(key,batch);
    }
    return batch;
  }

  function begin(dt) {
    time += dt;
    mesh.count = 0;
    contacts.count = 0;
    for (const batch of batches.values()) batch.count = 0;
  }

  function draw(d, groundY, tint) {
    const s = d.breed.size * PLAYER_SCALE;
    const close = !eye || (d.x-eye.x)**2 + (groundY-eye.y)**2 + (d.z-eye.z)**2 < (18*s)**2;
    const batch = batchFor(d.breed,close);
    const {rig,dogPoses} = batch.userData;
    const i = batch.count++, fall = d.fall ?? 0;
    const rows = dogPoses[i] ??= new Float32Array(POSE_SIZE);
    root.makeRotationY(d.h).multiply(pivot.makeRotationZ(fall * Math.PI/2)).scale(scale.setScalar(s));
    const roll = Math.sin(fall*Math.PI/2);
    root.setPosition(d.x, groundY+s*roll*rig.width, d.z);
    const clip = dogPose(rows,root,rig,d,time,(tint%157)*.041,groundY,floors);
    if (d.breed.key==='large') fitShepherdTail(rows,rig,(d.sit ?? 0)*(1-fall));
    // Keep instance translations close to the group, even in distant towns.
    if (mesh.count===0) mesh.position.set(d.x,groundY,d.z);
    mesh.count++;
    root.elements[12] -= mesh.position.x;
    root.elements[13] -= mesh.position.y;
    root.elements[14] -= mesh.position.z;
    batch.setMatrixAt(i,root);
    if (close && !fall) plant(contacts,rig,rows,root,floors);
    coat.setHex(tint);
    batch.setColorAt(i,coat);
    bound.center.setFromMatrixPosition(root);
    bound.radius = 1.2*s + .3;
    if (i===0) batch.boundingSphere.copy(bound);
    else batch.boundingSphere.union(bound);
    return {x:clip.x,y:clip.y,z:clip.z};
  }

  function end() {
    mesh.visible = mesh.count>0;
    contacts.visible = contacts.count>0;
    if (contacts.visible) contacts.instanceMatrix.needsUpdate = true;
    for (const batch of batches.values()) {
      batch.visible = batch.count>0;
      if (!batch.visible) continue;
      batch.instanceMatrix.needsUpdate = batch.instanceColor.needsUpdate = true;
    }
  }

  function dispose() {
    scene.remove(mesh);
    contacts.dispose();
    contacts.geometry.dispose();
    contacts.material.dispose();
    for (const batch of batches.values()) {
      batch.dispose();
      batch.geometry.dispose();
    }
    batches.clear();
    mesh.clear();
    material.dispose();
  }
  return {mesh,begin,draw,end,dispose};
}
