import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const THREE=await import('three');
const { Vehicles, setCarLod }=await import('../js/vehicles.js');
const { Traffic }=await import('../js/traffic.js');
const { LOOK_FLEET }=await import('../js/carlook.js');
await import('./car-canvas.mjs');

function fleet(t) {
  const vehicles=new Vehicles(new THREE.Scene());
  const traffic=new Traffic({roads:[],signals:[],onTileLoaded(){}},vehicles);
  const patrol=traffic.spawnPatrol(0,0);
  const civil=vehicles.add('octaviaCombi',3,0,0,patrol.color,LOOK_FLEET);
  const other=traffic.spawnPatrol(6,0);
  t.after(()=>{ for(const car of [patrol,civil,other]) vehicles.remove(car); });
  return [patrol.mesh,civil.mesh,other.mesh];
}

test('only marked estates share the patrol shell, distant body and wheel pools',t=>{
  const [a,b,c]=fleet(t).map(m=>m.userData);
  for (const key of ['near','far']) {
    assert.equal(a.lod[key].children.length,1);
    const body=a.lod[key].children[0].geometry;
    assert.equal(body,c.lod[key].children[0].geometry);
    assert.notEqual(body,b.lod[key].children[0].geometry);
    for (const attr of Object.values(body.attributes)) assert.ok(attr.array.every(Number.isFinite));
  }
  for (const [j,member] of a.members.entries()) {
    assert.equal(member.spec.geo,c.members[j].spec.geo);
    assert.notEqual(member.spec.key,b.members[j].spec.key);
  }
  assert.equal(a.registration,b.registration);
  assert.equal(a.wheelR,b.wheelR);
  const count=m=>m.geometry.index.count/3;
  t.diagnostic('Body triangles, patrol/civilian '+count(a.carState.body)+'/'+count(b.carState.body)
    +' near, '+count(a.carState.far)+'/'+count(b.carState.far)+' far');
});

test('printed panels stay millimetres above the body, even after changing LOD',t=>{
  const [car]=fleet(t);
  setCarLod(car,true);
  setCarLod(car,false);
  const body=car.userData.carState.body, film=car.getObjectByName('patrol-markings');
  // Local coordinates keep the ray probes independent of the terrain.
  const probe=(origin,direction)=>{
    const ray=new THREE.Raycaster(new THREE.Vector3(...origin),new THREE.Vector3(...direction));
    const hit=mesh=>ray.intersectObject(mesh,false)[0]?.distance;
    const gap=hit(body)-hit(film);
    assert.ok(gap>.0001 && gap<.009, 'film offset '+gap+' at '+origin);
  };
  for (const x of [-.47,-.26,.19,.32,.45]) {
    probe([x,.931,3],[0,0,-1]);
    probe([x,.601,3],[0,0,-1]);
  }
  for (const side of [-1,1]) for(const z of [-.54,-.27,.05,.22,.85]) {
    probe([2*side,.61,z],[-side,0,0]);
    probe([2*side,.91,z],[-side,0,0]);
  }
  for(const z of [-1.85,-1.62,-1.26]) probe([0,2,z],[0,-1,0]);
});
