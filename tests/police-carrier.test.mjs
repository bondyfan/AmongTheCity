import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import * as T from '../libs/three.module.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { equipVehicle, updateVehicle, releaseVehicle, equipOfficer }=await import('../js/police-gear.js');
const { SceneDraws, STRIDE }=await import('../js/webgpu/scene.js');
const { GLTFLoader }=await import('../libs/GLTFLoader.js');
const { prepareAvatar, clearPeople }=await import('../js/characters/avatars.js');
const { makeHuman }=await import('../js/characters/human.js');

function response(kind) {
  const mesh=new T.Group();
  const body=new T.Mesh();
  mesh.add(body);
  const state=mesh.userData.carState={body,lit:true,brake:false};
  const car={mesh,speed:5,steer:.1};
  equipVehicle(car,kind);
  return {car,state,shell:car.armourModel.getObjectByName(kind)};
}

test('armoured glass, fixed finishes and running lights keep the single shell and shared axles',()=>{
  for(const kind of ['army','tactical']){
    const {car,shell}=response(kind);
    const {geometry:g}=shell, {color,position,normal,cfx,cpbr}=g.attributes;
    for(const a of [color,normal,cfx,cpbr]){
      assert.equal(a.count,position.count);
      assert.ok(a.array.every(Number.isFinite));
    }
    assert.ok(g.index.count/3<4500);
    assert.ok(g.index.array.every(i=>i<position.count));
    assert.equal(car.armourModel.children.length,5);
    assert.equal(g.userData.responseCabin,kind);
    const lights=new Set();
    for(const i of g.index.array.subarray(0,g.userData.responseBaseCount)){
      if(cpbr.getZ(i)>=2) lights.add('glass');
      if(cfx.getY(i)>0) lights.add('head');
      if(cfx.getZ(i)===1) lights.add('tail');
      if(cfx.getZ(i)===2) lights.add('brake');
    }
    assert.equal(lights.size,4);
    const wheels=car.armourModel.children.filter(o=>o.name==='tyre');
    assert.equal(wheels.length,4);
    assert.ok(wheels.every(o=>o.geometry===wheels[0].geometry));
    assert.ok(wheels[0].geometry.index.count/3<=800);
    const far=(g.userData.responseBaseCount+4*wheels[0].geometry.userData.responseBaseCount)/3;
    assert.ok(far>0 && far<4000, kind+' distant triangles '+far);
    updateVehicle(car,.05,0,-10,0);
    for(const w of wheels){
      assert.ok(w.geometry.attributes.normal.array.every(Number.isFinite));
      assert.ok(Math.abs(w.rotation.x+.25/.48)<1e-6);
      assert.equal(w.rotation.y,w.position.z<0?-.1:0);
    }
    releaseVehicle(car);
  }
});

test('WebGPU carrier seats and lamps follow only their own donor across dismount and reuse',()=>{
  const d=new SceneDraws(), eye=new T.Vector3(0,1.58,-7);
  d.count=d.boneCount=0;
  d.dark=true;
  const first=response('army'), other=response('army');
  assert.equal(first.shell.geometry,other.shell.geometry);
  function pack({shell}){
    const k=STRIDE*d.count;
    d.instance(shell,shell.geometry,shell.material,0,eye);
    const row=(d.instances[k+36]-1)*16;
    return [d.instances[k+20],d.instances[k+21],d.instances[k+28],d.instances[k+29],d.bones[row+15]];
  }
  assert.deepEqual(pack(first),[1,0,-2,-2,-1]);
  first.state.driver=null;
  first.state.brake=true;
  assert.deepEqual(pack(first),[1,1,-1,-1,0]);
  assert.deepEqual(pack(other),[1,0,-2,-2,-1]);
  first.state.driver={};
  assert.deepEqual(pack(first),[1,1,-2,-1,0]);
  first.state.driver=undefined;
  first.state.lit=first.state.brake=false;
  assert.deepEqual(pack(first),[0,0,-1,-1,0]);
  assert.equal(d.seats.requested,0);
  assert.ok(d.lenses.count>0);
  releaseVehicle(first.car);
  releaseVehicle(other.car);
});

test('all four patrol rigs retain face, atlas and both issued joints across a seated and moving pose',async t=>{
  t.after(clearPeople);
  const scene=new T.Scene(), camera=new T.PerspectiveCamera();
  const renderer={info:{render:{frame:0}}};
  for(const id of ['pm03','pf01','pm06','pm07']){
    const file=readFileSync(new URL('../public/assets/people/avatars/'+id+'.glb',import.meta.url));
    const {scene:source}=await new GLTFLoader().parseAsync(new Uint8Array(file).buffer,'');
    const parts=[];
    source.traverse(mesh=>{
      if(mesh.isSkinnedMesh && !mesh.name.startsWith('far'))
        parts.push({mesh,name:mesh.name.startsWith('near_head')?'head':'body'});
    });
    const av=prepareAvatar({scene:source,parts,id,kind:'police',sex:id[1],material:new T.MeshStandardMaterial()});
    const body=makeHuman(av,{role:'police'},{near:true});
    const base=body.parts.cluster, original=base.geometry;
    const count=original.index.count;
    scene.add(body.group);
    for(const kind of ['tactical','army']){
      equipOfficer(body,kind);
      const gear=base.getObjectByName('officer-'+kind);
      assert.ok(gear.geometry.index.count/3<=2124);
      const g=base.geometry;
      assert.ok(g.attributes.uv===original.attributes.uv && g.attributes.position===original.attributes.position);
      assert.ok(g.index.array.some(i=>g.attributes.feature.getX(i)===1));
      if(id==='pf01'){
        const p=original.attributes.position;
        const behindHelmet=i=>p.getY(i)>1.49 && p.getZ(i)>.17 && Math.abs(p.getX(i))<.045;
        assert.ok(original.index.array.some(behindHelmet));
        assert.ok(!g.index.array.some(behindHelmet));
      }
      assert.equal(original.index.count,count);
      assert.equal(gear.skeleton,base.skeleton);
      assert.ok(gear.geometry.attributes.normal.array.every(Number.isFinite));
      const bones=new Set(gear.geometry.attributes.skinIndex.array.filter((_,i)=>!(i%4)));
      assert.deepEqual(bones,new Set([av.rig.map.head,av.rig.map.chest]));
      av.material.map=new T.Texture();
      base.material.onBeforeRender();
      assert.equal(base.material.map,av.material.map);
      let before;
      for(const pose of [()=>body.sitPose(1,1,true),()=>body.walk(.48,1,1,4),()=>body.aimPose(.8,0)]){
        pose();
        renderer.info.render.frame++;
        scene.updateMatrixWorld(true);
        base.onBeforeRender(renderer,scene,camera);
        const matrix=gear.skeleton.boneMatrices;
        assert.ok(matrix.every(Number.isFinite));
        if(before)assert.notDeepEqual(matrix,before);
        before=matrix.slice();
      }
    }
    equipOfficer(body,'patrol');
    assert.equal(base.geometry,original);
    assert.equal(base.material,av.material);
    body.dispose();
  }
});
