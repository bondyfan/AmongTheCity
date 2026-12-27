import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFile} from 'node:fs/promises';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {GLTFLoader}=await import('../libs/GLTFLoader.js');
const {prepareAvatar}=await import('../js/characters/avatars.js');
const {makeHuman}=await import('../js/characters/human.js');
const {readVertex}=await import('../js/characters/sole.js');
const {equipment}=await import('../js/anti-strike/hall-stations.js');
const {SLOT}=await import('../js/characters/skeletonmap.js');

async function player(id){
  const file=await readFile(new URL('../public/assets/people/avatars/'+id+'.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'');
  const parts=[];
  scene.traverse(mesh=>{
    if(mesh.isSkinnedMesh && !mesh.name.startsWith('far'))parts.push({name:mesh.name.split('_')[1],mesh});
  });
  const av=prepareAvatar({scene,id,parts,sex:id[0],material:new T.MeshStandardMaterial()});
  return makeHuman(av,{height:1.75},{near:true,calm:true,sharp:false});
}

test('one physical capsule moves from its drawer to the animated hand, rises to the face and disappears',async()=>{
  for(const id of ['m01','m08','f01','f02']){
    const cit=await player(id),g=new T.Group();
    const kit=equipment(g,()=>Object.assign(()=>{},{finish(){}}),()=>()=>{});
    const prop=g.getObjectByName('Herní kapsle');
    let now=0;
    const t={machine:4,drawer:1,phase:'paid',localClock:()=>now,taken:0,activated:600,occupied:()=>false};
    const step=()=>{
      cit.walk(.5,0);
      kit.step({_cit:cit},t,0);
      cit.pose();
      cit.group.updateMatrixWorld(true);
    };
    step();
    assert.equal(prop.parent.name,'Zásuvka 4');
    assert.ok(prop.parent.position.z>136.45 && prop.visible);
    const mesh=cit.parts.cluster,r=cit.avatar.rig,skin=mesh.skeleton.boneMatrices;
    const pt=new T.Vector3(),a=mesh.geometry.attributes;
    for(now of [0,500,1330]) {
      Object.assign(t,{carried:true,phase:now>=600?'ready':'carry',used:now>=600});
      step();
      assert.equal(cit.state.kind,'proc');
      assert.ok(prop.parent===cit.parts.handL && prop.visible);
      const center=prop.getWorldPosition(new T.Vector3());
      let distance=Infinity;
      for(let i=0;i<a.position.count;i++) {
        readVertex(a,skin,i,pt).applyMatrix4(mesh.matrixWorld);
        distance=Math.min(distance,pt.distanceTo(center));
      }
      assert.ok(distance<.034,id+' gap '+distance);
      if(t.used){
        const index=r.slotBone[SLOT.head];
        const head=pt.fromArray(r.worldP,index*3).applyMatrix4(new T.Matrix4().fromArray(skin,index*16))
          .applyMatrix4(mesh.matrixWorld);
        assert.ok(head.distanceTo(center)<.17 && center.z<head.z);
      }else assert.ok(center.y<1.3);
    }
    now=1610;
    step();
    assert.ok(!prop.visible && prop.parent===g);
    assert.ok(!cit.parts.handL.getObjectByName(prop.name));
    assert.equal(cit.parts.armL.rotation.y,0);
    kit.release();
    cit.dispose();
  }
});
