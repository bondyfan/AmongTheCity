import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const { PLAYER_SCALE } = await import('../js/config.js');
const { DOG_BREEDS } = await import('../js/pedprops.js');
const { createDogVisuals } = await import('../js/dog-visuals.js');
const { JOINT, dogRig, dogPose, pavingLift, POSE_SIZE } = await import('../js/dog-rig.js');
const { dogShape } = await import('../js/dog-shape.js');
const { SceneDraws } = await import('../js/webgpu/scene.js');
const { DOG } = await import('../js/webgpu/dog-coat.js');

const dog = (breed, x=0) => ({breed,x,z:0,h:0,phase:0,reach:.5,sit:0,head:0,wag:.34});
const joint = (pose, index) => new T.Matrix4().fromArray(pose,index*16);
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-5, a+' vs '+b);

test('raised station paving only fills the missing part of a step, on its own level',()=>{
  const world = {pernerka:{},terrain:{heightAt:()=>221}};
  near(pavingLift(18,-107,221.03,world),.166);
  near(pavingLift(18,-107,221.2,world),0);
  near(pavingLift(18,-107,218,world),0);
  near(pavingLift(18,-123,221.03,world),0);
});

test('a terrier plants its paws at different heights on the sloping footway edge',t=>{
  const path = {t:'footway',p:[[20,30],[48,30]],w:1.8};
  const city = {chunkIndex:new Map([['0,0',{roads:[path]}]])};
  const old = globalThis.__atc;
  t.after(()=>{if (old) globalThis.__atc=old; else delete globalThis.__atc;});
  globalThis.__atc={world:{city,terrain:{heightAt:()=>220},walkY:()=>220.475}};
  const d={...dog(DOG_BREEDS[0],28),id:4,z:31.175,h:Math.PI/2,reach:0};
  const rig=dogRig(d.breed), pose=new Float32Array(POSE_SIZE), floors=new Float32Array(4);
  const place=()=>dogPose(pose,new T.Matrix4(),rig,d,0,0,220,floors);
  place();
  near(pose[13]*PLAYER_SCALE*d.breed.size,.255);
  assert.ok(floors[0]<floors[1]);
  for(let i=0;i<4;i++) near(floors[i],pose[(JOINT.leg+3*i+2)*16+13]);
  d.z=32; place();
  near(pose[13],0);
  path.br=true;
  d.z=31.175; place();
  near(pose[13],0);
});

test('one frame, independent WebGPU poses, a separate shepherd and a shared pit bull mesh and an empty next frame',()=>{
  const scene = new T.Scene(), visuals = createDogVisuals(scene,5);
  const [small,low,medium,large] = DOG_BREEDS;
  assert.deepEqual(DOG_BREEDS.map(b=>b.key),['small','low','medium','large']);
  visuals.begin(.016);
  const clip = visuals.draw(dog(medium),4,0x71431a);
  visuals.draw({...dog(medium,3),phase:Math.PI,bark:1},4,0x919ca5);
  visuals.draw(dog(large,9),4,0x71431a);
  visuals.draw(dog(small,5),4,0x71431a);
  visuals.draw(dog(low,7),4,0x342c28);
  visuals.end();
  scene.updateMatrixWorld();
  const group = scene.children[0], batch = group.getObjectByName('dog-medium-near');
  const shepherd = group.getObjectByName('dog-large-near');
  assert.equal(batch.count,2);
  assert.equal(shepherd.count,1);
  assert.notEqual(shepherd.geometry,batch.geometry);
  assert.ok(shepherd.castShadow && shepherd.receiveShadow);
  assert.equal(group.count,5);
  assert.equal(group.children.filter(o=>o.userData.dogPoses).length,4);
  const contacts = group.getObjectByName('dog-paw-contacts');
  assert.ok(contacts.count>=10 && contacts.count<20);
  assert.ok(batch.castShadow && batch.receiveShadow);
  const draws = new SceneDraws(), eye = new T.Vector3();
  draws.count = draws.boneCount = 0;
  for (let i=0; i<2; i++) draws.instance(batch,batch.geometry,batch.material,i,eye);
  assert.equal(draws.boneCount,2*POSE_SIZE);
  assert.equal(draws.instances[27],DOG);
  assert.equal(draws.instances[33],1);
  assert.equal(draws.instances[40+33],1+POSE_SIZE/16);
  near(draws.instances[0],medium.size*PLAYER_SCALE);
  near(draws.instances[40],medium.size*PLAYER_SCALE);
  assert.notEqual(draws.instances[16],draws.instances[40+16]);
  const {rig,dogPoses} = batch.userData;
  const pt = new T.Vector3(0,rig.collarY+rig.neck*.75,rig.collarZ+rig.neck*.78)
    .applyMatrix4(joint(dogPoses[0],JOINT.neck)).multiplyScalar(medium.size*PLAYER_SCALE);
  near(clip.x,pt.x); near(clip.y,pt.y+4); near(clip.z,pt.z);
  assert.notDeepEqual(joint(dogPoses[0],JOINT.jaw),joint(dogPoses[1],JOINT.jaw));
  batch.onBeforeRender(null,scene,{position:new T.Vector3(0,4,50)});
  visuals.begin(.1);
  visuals.draw(dog(medium),4,0x71431a);
  visuals.end();
  assert.equal(batch.count,0);
  assert.equal(group.children.filter(o=>o.visible).length,1);
  assert.ok(group.children.find(o=>o.visible).geometry.index.count < batch.geometry.index.count*.25);
  visuals.begin(.016); visuals.end();
  assert.ok(!group.visible && group.children.every(o=>!o.visible && !o.count));
  visuals.dispose();
  assert.equal(scene.children.length,0);
});

for (const breed of DOG_BREEDS) test(breed.key+' moves diagonal pairs, sniffs, sits and stops moving on its side',()=>{
  const rig=dogRig(breed), d=dog(breed), pose=new Float32Array(POSE_SIZE);
  const geometry=dogShape(rig,true);
  const {skinIndex,skinWeight,position}=geometry.attributes;
  for (let i=0;i<position.count;i++) {
    assert.ok(skinIndex.getX(i)<POSE_SIZE/16 && skinIndex.getY(i)<POSE_SIZE/16);
    near(skinWeight.getX(i)+skinWeight.getY(i),1);
  }
  const set=(opts,time=0)=>dogPose(pose,new T.Matrix4(),rig,{...d,...opts},time,0);
  set({});
  const paws=[0,1,2,3].map(i=>pose[(JOINT.leg+3*i+2)*16+13]);
  assert.ok(!paws[0] && paws[1]>0 && paws[2]>0 && !paws[3]);
  const tail=joint(pose,JOINT.tail), eye=joint(pose,JOINT.eyes);
  set({},.12);
  assert.notDeepEqual(joint(pose,JOINT.tail),tail);
  set({},2);
  assert.ok(joint(pose,JOINT.eyes).elements[5]<eye.elements[5]*.15);
  set({reach:0,head:-.95});
  const nose = new T.Vector3(0,rig.hy,rig.hz-rig.muzzle).applyMatrix4(joint(pose,JOINT.head));
  assert.ok(nose.y>.015 && nose.y<.09,'nose height '+nose.y);
  set({sit:1});
  assert.ok(joint(pose,JOINT.hip).elements[13]<-.1);
  set({dead:true,fall:1});
  const still=pose.slice();
  set({dead:true,fall:1,bite:1,bark:1,phase:2},3);
  assert.deepEqual(pose,still);
  geometry.dispose();
});
