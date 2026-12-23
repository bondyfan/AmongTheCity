import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

register(new URL('./three-alias.mjs',import.meta.url));
const THREE = await import('three');
const { airfield } = await import('../js/airport-ground.js');
const { loadCity } = await import('../js/geo.js');
const { TREE_U } = await import('../js/treeshader.js');

const data=JSON.parse(readFileSync(new URL('../public/data/tiles/-1_0.json',import.meta.url)));
const roads=data.roads.filter(r=>r.t==='runway'||r.t==='taxiway');
const buildings=data.buildings.filter(b=>b.t==='bunker');
const rw=roads.find(r=>r.ref==='09/27');
const save=globalThis.fetch;
globalThis.fetch=async()=>({ok:true,json:async()=>({roads,buildings,trees:[]})});
const terrain={heightAt:()=>224,ready:()=>true,res:20};
let world;
try { world={terrain,city:await loadCity('runway-fixture')}; }
finally { globalThis.fetch=save; }
const eye={x:-780,y:227,z:2104};

test('weathering follows 09/27 exactly, all the way through its bend',()=>{
  const scene=new THREE.Scene(), field=airfield(scene);
  field.update(eye,world);
  const surface=scene.getObjectByName('LKPD • weathered runway');
  assert.ok(surface && !surface.material.depthWrite);
  const {position,uv}=surface.geometry.attributes;
  assert.ok(position.count>2400);
  assert.ok(position.array.every(Number.isFinite));
  for(let i=0;i<position.count;i+=4){
    assert.equal(uv.getY(i),37.5);
    assert.equal(uv.getY(i+3),-37.5);
    if(i>0) assert.ok(Math.abs(uv.getX(i)-uv.getX(i-2))<.002);
  }
  assert.ok(Math.abs(uv.getX(0))<.002);
  assert.ok(Math.abs(uv.getX(position.count-2)-rw._runway.length)<.002);
  field.dispose();
});

test('the measured tree line waits for canopy data and is released on departure',()=>{
  const scene=new THREE.Scene(),field=airfield(scene);
  const old=TREE_U.uTreeImp.value;
  try {
    field.update(eye,world);
    assert.equal(scene.getObjectByName('LKPD • measured canopy'),undefined);
    TREE_U.uTreeImp.value={};
    const canopy={ready:()=>true,heightAt:(x,z)=>z<1500&&x<-2100?17:0};
    for(let i=0;i<48;i++) field.update(eye,{...world,canopy});
    const mesh=scene.getObjectByName('LKPD • measured canopy');
    assert.ok(mesh?.geometry.instanceCount>50);
    field.dispose();
    assert.equal(scene.children.length,0);
  } finally { TREE_U.uTreeImp.value=old; field.dispose(); }
});

test('one batch of doors stays on the mapped shelter fronts and leaves with the airfield',()=>{
  const scene=new THREE.Scene(),field=airfield(scene);
  field.update(eye,world);
  const gates=scene.getObjectByName('LKPD • aircraft shelter doors');
  assert.ok(gates.isInstancedMesh && gates.count>=5*16);
  const m=new THREE.Matrix4();
  for(let i=0;i<gates.count;i++) {
    gates.getMatrixAt(i,m);
    const [x,y,z]=m.elements.slice(12,15);
    assert.ok(x<0 && z>1700 && z<1760 && y>223 && y<235);
  }
  field.update({x:0,y:228,z:0},world);
  assert.equal(scene.children.length,0);
});
