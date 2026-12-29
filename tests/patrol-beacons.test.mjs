import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { beacon, beaconReach } from '../js/webgpu/city-light.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { Traffic }=await import('../js/traffic.js');
const { Vehicles, setCarLod }=await import('../js/vehicles.js');
const { equipVehicle,releaseVehicle }=await import('../js/police-gear.js');
const { patrolPulse,beaconPeriod }=await import('../js/patrol-beacons.js');
const { nearby,frameSize }=await import('../js/webgpu/lighting.js');
await import('./car-canvas.mjs');

function patrols() {
  const scene=new T.Scene(), vehicles=new Vehicles(scene);
  const traffic=new Traffic({roads:[],signals:[],onTileLoaded(){}},vehicles);
  const a=traffic.spawnPatrol(0,0),b=traffic.spawnPatrol(3,5);
  const frame=new Float32Array(frameSize);
  function pack(eye=new T.Vector3(),night=0) {
    scene.updateMatrixWorld();
    const sources=[];
    scene.traverseVisible(o=>{ if (o.name==='Patrol beacon') beacon(sources,o,eye); });
    return nearby(frame,null,eye,sources,[],night);
  }
  return {a,b,traffic,vehicles,pack,frame};
}

test('two LED bursts, dark gaps, soft edges and a weaker echo seek on the shared clock',()=>{
  for (const shift of [0,-beaconPeriod,beaconPeriod*40_000_000]) {
    const at=t=>patrolPulse(t+shift);
    assert.equal(at(.02),1);
    assert.ok(at(.066)>0 && at(.066)<1);
    assert.equal(at(.09),0);
    assert.equal(at(.13),.82);
    assert.equal(at(.20),0);
    assert.equal(at(.26),-1);
    assert.equal(at(.33),0);
    assert.equal(at(.37),-.82);
    assert.equal(at(.44),0);
  }
});

test('spawned patrols update without a road graph, share assets but have independent power and no stale slots',()=>{
  const {a,b,traffic,vehicles,pack,frame}=patrols();
  assert.notEqual(a._cop.phase,b._cop.phase);
  let t=.02;
  traffic.clock=()=>t;
  traffic.setSiren(a,true);
  traffic.setSiren(b,true,.11);
  assert.equal(pack(),2);
  assert.equal(a._cop.l.material,b._cop.l.material);
  assert.equal(a._cop.power,1);
  assert.equal(b._cop.power,.82);
  assert.ok(Math.abs(frame[96]/frame[84]-.82)<.00001);
  const day=frame[84];
  assert.equal(pack(undefined,1),2);
  assert.ok(frame[84]>0 && frame[84]<day);
  t=.09;
  traffic.update(.07,null);
  assert.equal(pack(),0);
  assert.equal(a.siren,true);
  assert.ok(frame.slice(400,656).every(v=>v===0));
  traffic.setSiren(b,true,.24);
  t=.26;
  traffic.update(.17,null);
  assert.equal(pack(),2);
  assert.ok(frame[86]>frame[84] && frame[96]>frame[98]);
  traffic.setSiren(a,false);
  assert.equal(pack(),1);
  vehicles.remove(b);
  traffic.update(.02,null);
  assert.equal(traffic._sirens.size,0);
  assert.equal(b._cop.glow.visible,false);
  assert.equal(pack(),0);
  assert.ok(frame.slice(400,656).every(v=>v===0));
});

test('the world-space source follows suspension, each bank and the replacement roof',()=>{
  const {a,traffic,frame,pack}=patrols(),eye=new T.Vector3(-89712,223,9427);
  a.mesh.position.copy(eye).add(new T.Vector3(5,-2,7));
  a.mesh.rotation.set(.16,.42,.13);
  a.mesh.userData.body.rotation.z=-.09;
  const bar=a._cop;
  traffic.setSiren(a,true,0);
  function check(t,bank) {
    traffic._tickSirens(t);
    const lamp=bar.carrier?.[bank] ?? (bank ? bar.r : bar.l);
    assert.equal(pack(eye),1);
    assert.equal(bar.glow.parent,lamp.parent);
    assert.ok(lamp.getWorldPosition(new T.Vector3()).sub(eye).distanceTo(new T.Vector3().fromArray(frame,80))<1e-5);
    const axis=new T.Vector3(0,1,0).transformDirection(lamp.matrixWorld);
    assert.ok(axis.distanceTo(new T.Vector3().fromArray(frame,88))<1e-5);
  }
  check(.02,0);
  setCarLod(a.mesh,true);
  check(.26,1);
  equipVehicle(a,'tactical');
  check(.26,1);
  check(.02,0);
  traffic.setSiren(a,false);
  assert.equal(bar.carrier[0].material.emissiveIntensity,0);
  assert.equal(pack(eye),0);
  releaseVehicle(a);
  traffic.setSiren(a,true);
  check(.26,1);
  equipVehicle(a,'army');
  assert.equal(pack(eye),0);
  releaseVehicle(a);
  check(.02,0);
});

test('a large response leaves headlight capacity, with smooth camera falloff and a finite support',()=>{
  const {frame}=patrols(),eye=new T.Vector3();
  const sources=Array.from({length:31},(_,i)=>({x:31-i,y:0,z:0,beacon:new T.Color(0xff3034)}));
  assert.equal(nearby(frame,null,eye,sources),6);
  assert.equal(frame[80],1);
  assert.equal(frame[80+5*12],6);
  const glow=new T.Sprite(new T.SpriteMaterial());
  const sample=x=>{
    glow.position.set(x,0,0);glow.updateMatrixWorld();
    const lights=[];
    beacon(lights,glow,eye);
    return nearby(frame,null,eye,lights) ? frame[84] : 0;
  };
  assert.ok(sample(20)>sample(40));
  assert.ok(sample(40)>sample(beaconReach-.01));
  assert.ok(sample(beaconReach-.01)<.0001);
  assert.equal(sample(beaconReach),0);
});
