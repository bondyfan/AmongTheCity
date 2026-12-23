import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { DUPLEX } from '../js/clubs/plan.js';
import { DOOR, planFor, stair, onFlight, atrium, inRect } from '../js/clubs/duplex/plan.js';
import { guests } from '../js/clubs/duplex/people.js';
import { tempos } from '../js/clubs/duplex/music.js';
import { SLOT } from '../js/characters/skeletonmap.js';
import { setCatalog } from '../js/characters/cast.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { crowd }=await import('../js/clubs/crowd.js');
const { GLTFLoader }=await import('../libs/GLTFLoader.js');
const { prepareAvatar, setPeopleReady, clearPeople }=await import('../js/characters/avatars.js');
const asset=path=>readFileSync(new URL('../public/assets/people/'+path,import.meta.url));
const manifest=JSON.parse(asset('manifest.json'));
const {abs,hypot,sin,cos,PI}=Math;
const gap=(a,b)=>hypot(a.u-b.u,a.v-b.v);

test('the street queue follows the pavement, faces friends and leaves both ropes clear',()=>{
  const plan=planFor(0);
  plan.rise=.15;
  plan.streetY=(u,v)=>v*.031+(u-DOOR)*.018;
  const list=guests(plan),guard=list.find(a=>a.role==='guard');
  assert.ok(abs(guard.y-plan.rise*guard.v/2.4)<1e-6);
  assert.ok(abs(guard.u-DOOR)>.92);
  for(const s of [-1,1]) {
    const line=list.filter(a=>a.role==='talk'&&s*(a.u-DOOR)>0);
    assert.ok(line.length>=9);
    for(const a of line) {
      assert.equal(a.y,plan.streetY(a.u,a.v));
      assert.ok(abs(a.u-DOOR)>1.96);
      assert.ok(line.some(b=>a!==b&&gap(a,b)<1.25&&
        ((a.u-b.u)*sin(a.h)+(a.v-b.v)*cos(a.h))/gap(a,b)>.68));
    }
  }
});

test('all floors have stable adult casts, clear stairs and service space at each bar',()=>{
  for(let i=0;i<5;i++) {
    const plan=planFor(i),list=guests(plan);
    assert.deepEqual(list,guests(plan));
    for(const [index,a] of list.entries()) {
      assert.equal(manifest.avatars.find(m=>m.id===a.avatar)?.kind,'adult');
      assert.ok(list.slice(0,index).every(b=>gap(a,b)>.725));
      if(i===1||i===2)assert.ok(!onFlight(a));
      if(i>=2)assert.ok(gap(a,stair)>stair.outer+.45);
      if(i===4)assert.ok(!atrium.some(r=>inRect(a,r)));
      if(!['dj','sit','host'].includes(a.role))for(const b of plan.blocks)
        assert.ok(abs(a.u-b.u)>b.w/2+.34||abs(a.v-b.v)>b.d/2+.34,JSON.stringify({a,b}));
    }
    for(const b of plan.bars) {
      const spot={u:b.u-b.sign*1.1,v:b.v};
      assert.ok(list.every(a=>gap(spot,a)>.89));
      assert.ok(list.some(a=>a.role==='staff'&&(a.u-b.u)*b.sign>0&&gap(a,b)<b.d/2));
    }
    if(!tempos[i])continue;
    const dancers=list.filter(a=>a.role==='dance');
    assert.ok(dancers.length>=[0,70,95,78][i]);
    assert.equal(new Set(dancers.map(a=>a.style)).size,7);
    assert.equal(new Set(dancers.map(a=>a.rate)).size,3);
    const leads=dancers.filter(a=>a.lead===1);
    assert.ok(leads.length>=9);
    for(const a of leads) {
      const b=dancers.find(c=>c.pair===a.pair&&c.lead===-1);
      assert.ok(gap(a,b)<1.12&&cos(a.h-b.h)<-.99);
      assert.equal(a.sync,b.sync);
      assert.notEqual(a.style,b.style);
    }
  }
});

async function model(id) {
  const meta=manifest.avatars.find(a=>a.id===id);
  const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(asset(meta.file)).buffer,'');
  const parts=[];
  let farMesh;
  scene.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    if(mesh.name.startsWith('far'))farMesh=mesh;
    else parts.push({name:mesh.name.split('_')[1],mesh});
  });
  return prepareAvatar({scene,parts,farMesh,id,meta,sex:meta.sex,family:manifest.family,
    faces:manifest.faces,material:new T.MeshStandardMaterial()});
}

function joint(c,name) {
  const rig=c.avatar.rig,id=rig.slotBone[SLOT[name]];
  const mesh=c.parts.cluster;
  return new T.Vector3().fromArray(rig.worldP,id*3)
    .applyMatrix4(new T.Matrix4().fromArray(mesh.skeleton.boneMatrices,id*16))
    .multiplyScalar(mesh.scale.x);
}

test('real skinned bodies keep a supporting foot, yield to walkers and release all resources',async t=>{
  const models=[await model('m04'),await model('fp02')];
  setCatalog(models.map(a=>a.meta));
  setPeopleReady(true);
  t.after(()=>{clearPeople();setCatalog([]);});
  const plan=planFor(2);
  plan.guests=guests(plan);
  const scene=new T.Scene(),root=new T.Group();
  scene.add(root);
  const room=crowd(root,{...DUPLEX,palette:{left:[1,.5,.3],right:[.4,.15,1]}},plan);
  const listener={u:4,v:16.5};
  let frame=0;
  function step() {
    const time=frame++/30;
    room.step(time,time*PI*tempos[2]/30,.7,listener);
  }
  try {
    step();
    assert.ok(room.people.length>0&&room.people.length<=5);
    for(let i=0;i<36;i++)step();
    assert.equal(room.people.length,plan.guests.length);
    const dancers=room.people.filter(a=>a.role==='dance');
    assert.ok(dancers.every(a=>a.c.human));
    const near=dancers.filter(a=>!a.far),far=dancers.filter(a=>a.far);
    assert.ok(near.length&&far.length);
    for(const a of far)assert.ok(a.c.parts.cluster.geometry===a.c.avatar.farGeometry);
    const styles=new Map(dancers.map(a=>[a.style,a]));
    const handY=new Map();
    for(let i=0;i<128;i++) {
      step();
      for(const a of styles.values()) {
        const c=a.c;
        c.pose();
        const L=joint(c,'footL'),R=joint(c,'footR');
        const ground=Math.min(L.y,R.y)-c.avatar.rig.dims.ankleY*c.parts.cluster.scale.x;
        assert.ok(abs(ground)<.022,JSON.stringify({ground,style:a.style}));
        const y=joint(c,'handR').y;
        const range=handY.get(a.style)??[Infinity,-Infinity];
        handY.set(a.style,[Math.min(range[0],y),Math.max(range[1],y)]);
      }
    }
    for(const [style,[lo,hi]] of handY)assert.ok(hi-lo>.08,JSON.stringify({style,lo,hi}));
    const target=far[0];
    listener.u=target.homeU;
    for(let i=0;i<140;i++) {
      listener.v=target.homeV-2.8+.04*i;
      step();
      for(const a of dancers) {
        assert.ok(a.c.group.visible&&gap(a,listener)>.69);
        assert.ok(gap(a,stair)>stair.outer+.4);
      }
    }
    assert.ok(target.c.parts.cluster.geometry===target.c.avatar.geometry);
    const drinker=room.people.find(a=>a.glass);
    const glass=drinker.glass;
    const {cluster,handR}=drinker.c.parts;
    drinker.c.pose();
    scene.updateMatrixWorld(true);
    glass.onBeforeRender();
    const centre=new T.Vector3().setFromMatrixPosition(glass.matrixWorld);
    assert.ok(centre.distanceTo(handR.getWorldPosition(new T.Vector3()))<.09);
    assert.ok(cluster.material===drinker.mat&&drinker.mat!==drinker.source);
    let released=0;
    glass.geometry.addEventListener('dispose',()=>released++);
    glass.material.addEventListener('dispose',()=>released++);
    const borrowed=room.people[0].source;
    let disposed=0;
    for(const a of room.people)a.mat.addEventListener('dispose',()=>disposed++);
    let sharedDisposed=false;
    borrowed.addEventListener('dispose',()=>{sharedDisposed=true;});
    room.dispose();
    assert.equal(disposed,plan.guests.length);
    assert.equal(released,2);
    assert.equal(sharedDisposed,false);
    assert.ok(models.every(a=>a.hiUsers===0));
    assert.deepEqual([room.people.length,root.children.length,scene.children.length],[0,0,1]);
  } finally {
    if(room.people.length)room.dispose();
  }
});
