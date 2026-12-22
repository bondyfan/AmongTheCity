import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { AIRLINER as A } from '../js/airliner-layout.js';
import { flightSequence } from '../js/flight-sequence.js';
import { LKPD } from '../js/flight-airports.js';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { makeAirliner } = await import('../js/airliner.js');
const { COAT } = await import('../js/airliner-finish.js');
const { runwayFixtures } = await import('../js/airport-fixtures.js');

test('metal, paint, glazing and rubber share one PBR program with finite attributes', () => {
  const air = makeAirliner();
  const meshes = air.group.children.filter(o => o.isMesh);
  assert.equal(meshes.length,7);
  const solid = meshes.filter(m => !m.material.transparent);
  assert.ok(solid.every(m => m.material===solid[0].material));
  assert.ok(solid[0].material.isMeshStandardMaterial);
  const tags = new Set();
  for(const mesh of solid) {
    const {position, normal, finish} = mesh.geometry.attributes;
    assert.equal(position.count,finish.count);
    assert.ok(normal.array.every(Number.isFinite));
    for(const f of finish.array)tags.add(f);
  }
  assert.deepEqual(tags,new Set(Object.values(COAT)));
  assert.ok(meshes.reduce((n,m)=>n+m.geometry.attributes.position.count/3,0)<32000);
  air.dispose();
});

test('the belly clears the runway during rotation and the gear folds inward and back out', () => {
  const air=makeAirliner();
  const seq=flightSequence(LKPD,()=>0);
  seq.begin();
  seq.update(8);
  seq.skip();
  for(let i=0;i<2000 && seq.m.onGround;i++)seq.update(1/30);
  assert.equal(seq.phase,'climb');
  air.setFlaps(seq.m.flaps);
  const [body,gear] = air.group.children.filter(o=>o.castShadow);
  const p=body.geometry.attributes.position;
  let clearance=Infinity;
  for(let i=0;i<p.count;i++)clearance=Math.min(clearance,
    p.getY(i)*Math.cos(seq.m.pitch)-p.getZ(i)*Math.sin(seq.m.pitch));
  assert.ok(clearance>.15, 'tail strike: '+clearance);
  const rest=gear.geometry.attributes.position.array.slice();
  air.setGear(.4);
  const b=new T.Box3().setFromBufferAttribute(gear.geometry.attributes.position);
  assert.ok(b.min.y>.3 && b.max.x<4);
  air.setGear(0);
  assert.ok(!gear.visible);
  air.setGear(1);
  assert.ok(gear.visible);
  const restored=gear.geometry.attributes.position.array;
  assert.ok(restored.every((v,i)=>Math.abs(v-rest[i])<1e-5));
  air.dispose();
});

test('flaps move the matching normals and closed L1 covers the actual doorway', () => {
  const air=makeAirliner();
  const body=air.group.children[0];
  const before=body.geometry.attributes.normal.array.slice();
  air.setFlaps(1);
  assert.ok(body.geometry.attributes.normal.array.some((v,i)=>Math.abs(v-before[i])>.1));
  air.setFlaps(0);
  assert.ok(body.geometry.attributes.normal.array.every((v,i)=>v===before[i]));
  const ray = new T.Raycaster(new T.Vector3(-3,4,-15.6),new T.Vector3(1,0,0),0,2);
  const hits=()=>{air.group.updateMatrixWorld(true);return ray.intersectObjects(air.group.children).length;};
  assert.ok(hits()>0);
  air.setDoor(1);
  assert.equal(hits(),0);
  air.dispose();
});

test('Pardubice edge and PAPI housings share one draw and follow terrain reloads',()=>{
  const f=runwayFixtures(), t={_loads:1,heightAt:()=>224};
  f.ground(t);
  const m=new T.Matrix4();
  f.mesh.getMatrixAt(0,m);
  const first=m.elements[13];
  assert.ok(f.mesh.isInstancedMesh && f.mesh.count>0 && first>223);
  f.ground({_loads:2,heightAt:()=>226});
  f.mesh.getMatrixAt(0,m);
  assert.ok(Math.abs(m.elements[13]-first-2)<.0001);
  f.dispose();
});
