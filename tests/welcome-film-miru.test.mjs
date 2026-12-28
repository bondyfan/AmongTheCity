import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { byName } from '../js/welcome/film/cut.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {createShot:detail}=await import('../js/welcome/film/cigarette/index.js');
const {createShot:avenue}=await import('../js/welcome/film/miru/index.js');
const {lens}=await import('../js/welcome/film/lens.js');
const {GLTFLoader}=await import('../libs/GLTFLoader.js');
const {prepareAvatar,clearPeople}=await import('../js/characters/avatars.js');

async function loadPedestrian() {
  const file=readFileSync(new URL('../public/assets/people/avatars/f08.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(file).buffer,'');
  const parts=[];
  scene.traverse(mesh=>{
    if(mesh.isSkinnedMesh && !mesh.name.startsWith('far')) parts.push({name:mesh.name.split('_')[1],mesh});
  });
  prepareAvatar({scene,id:'f08',sex:'f',family:'rocketbox',parts,material:new T.MeshStandardMaterial()});
}

for(const aspect of [16/9,390/844])test('The falling paper and the next heel strike share a moving lens at '+aspect,async t=>{
  await loadPedestrian();
  const camera=new T.PerspectiveCamera(55,aspect,.1,1000), rig=lens(camera,true);
  const ground=()=>221;
  const ctx={camera,world:{terrain:{heightAt:ground}}};
  const options={ctx,ground,mobile:aspect<1,reduced:false};
  const root=new T.Group(),walk=new T.Group();
  const a=detail({...options,root});
  const b=avenue({...options,root:walk});
  t.after(()=>{rig.restore(); a.dispose(); b.dispose(); clearPeople();});
  const end=byName.cigarette.duration;
  const next=b.sample(0);
  const person=walk.children.find(obj=>obj.userData.avatar==='f08');
  const shadows=walk.getObjectByName('miru-pigeon-contacts');
  const paper=root.getObjectByName('Cigarette');
  assert.ok(person && paper && shadows);
  const first=person.position.clone();
  const projected=new T.Vector3();
  for(let i=0;i<=137;i++){
    const now=i/60;
    rig.restore();
    rig.frame(a.sample(now,null,next),byName.miru.start);
    paper.getWorldPosition(projected).project(camera);
    assert.ok(Math.max(Math.abs(projected.x),Math.abs(projected.y))<.88 && Math.abs(projected.z)<1,
      'paper in frame at '+now);
  }
  assert.ok(paper.scale.y>.9);
  a.sample(2.38,null,next);
  assert.ok(paper.scale.y<.35);
  b.sample(-.65);
  assert.ok(person.position.distanceTo(first)>.9);
  assert.equal(shadows.count,12);
  const dt=.001, before=a.sample(end-dt,null,next);
  assert.deepEqual(a.sample(end,null,next),next);
  assert.deepEqual(b.sample(0),next);
  assert.deepEqual(person.position,first);
  const velocity=(a,b)=>new T.Vector3(...b.eye).sub(new T.Vector3(...a.eye)).divideScalar(dt);
  const after=b.sample(dt);
  assert.ok(velocity(before,next).distanceTo(velocity(next,after))<.02);
  assert.ok(Math.abs(next.fov-before.fov)<.01);
  b.sample(2.7);
  assert.equal(shadows.count,0);
  assert.ok(person.position.distanceTo(first)>4);
  assert.deepEqual(b.sample(0),next);
  assert.equal(shadows.count,12);
});
