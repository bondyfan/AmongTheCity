import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { toggleHeadlights, setHeadlights } from '../js/car-lights.js';
import { releaseWheel } from '../js/ignition.js';
import { carMix } from '../js/netcaraudio.js';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { makeCarMesh } = await import('../js/vehicles.js');
const { makeGhostCars } = await import('../js/netvehicles.js');
const { setCarState } = await import('../js/carmesh.js');
const { moveRX7Lights } = await import('../js/rx7.js');
const { LightPools } = await import('../js/lightpools.js');
const { SceneDraws } = await import('../js/webgpu/scene.js');
const { frameSize, nearby } = await import('../js/webgpu/lighting.js');

const car = () => ({kind:'octavia', x:0, z:0, heading:0, ignition:'running',
  mesh:makeCarMesh(0x2061aa,'octavia').group});
const body = c => c.mesh.userData.carState;

test('manual projectors and tails use local WebGPU data, independent of the crew and brakes', () => {
  const c=car(), other=car(), draws=new SceneDraws();
  const pack=(m,side=1)=>{
    draws.count=draws.boneCount=draws.lenses.count=draws.tails.length=0;
    draws.dark=true;
    draws.instance(m,m.geometry,m.material,0,new T.Vector3(0,1,7*side));
    return [...draws.instances.slice(20,22)];
  };
  const s=body(c), metal=s.paint[3]&1;
  toggleHeadlights(c,0);
  assert.deepEqual(pack(s.body),[2,0]);
  assert.deepEqual(pack(s.far),[2,0]);
  assert.equal(s.paint[3],4+metal);
  assert.deepEqual(pack(body(other).body),[1,0]);
  toggleHeadlights(c,1);
  assert.deepEqual(pack(s.body),[0,0]);
  assert.equal(draws.lenses.count+draws.tails.length,0);
  setCarState(c.mesh,true,true);
  assert.equal(s.lit,true);
  assert.deepEqual(pack(s.body),[0,1]);
  assert.equal(draws.tails.length,2);
  assert.ok(draws.tails.every(t=>!t.lit && t.brake));
  assert.equal(draws.lenses.count,2);
  assert.equal(draws.lenses.data[4],0);
  assert.ok(draws.lenses.data[5]>0);
  pack(s.body,-1);
  assert.equal(draws.lenses.count,0);
  assert.equal(s.paint[3],metal);
  releaseWheel(c);
  assert.equal(c.headlights,undefined);
  assert.equal(s.paint[3],2+metal);
  toggleHeadlights(c,1);
  assert.equal(c.headlights,false);
  assert.equal(other.headlights,undefined);
});

test('RX-7 optics follow the driver switch on both the local car and the passenger proxy',t=>{
  const c={kind:'rx7',ignition:'running',mesh:makeCarMesh(0x9d183a,'rx7').group};
  const s=body(c), ghosts=makeGhostCars(new T.Scene()), draws=new SceneDraws();
  t.after(()=>ghosts.dispose());
  setCarState(c.mesh,true,true);
  for (const [on,expected] of [[false,0],[true,2],[false,0],[undefined,1]]) {
    if (on===undefined) releaseWheel(c);
    else setHeadlights(c,on);
    ghosts.sync('driver',{k:'car',kd:'rx7',x:0,z:0,h:0,st:0,sp:0,mix:carMix(c)});
    for (let i=0;i<20;i++) {
      moveRX7Lights(s,1/60);
      ghosts.update(1/60);
    }
    const pod=s.rx7Lights, remote=body(ghosts.proxyOf('driver')).rx7Lights;
    assert.equal(pod.rotation.x>0,on!==false);
    assert.equal(remote.rotation.x,pod.rotation.x);
    for (const m of [pod,remote,s.body,s.far]) {
      draws.count=draws.boneCount=draws.lenses.count=draws.tails.length=0;
      draws.instance(m,m.geometry,m.material,0,new T.Vector3(0,1,-7));
      assert.equal(draws.instances[20],expected);
      if (m===pod) assert.equal(draws.instances[21],1);
    }
  }
});

test('WebGPU road grid admits only selected daytime beams, preserves street and damaged lamp rules',()=>{
  const pools=new LightPools(new T.Scene()), camera=new T.PerspectiveCamera();
  const c=car(), traffic=car(), peer=car();
  const frame=new Float32Array(frameSize);
  const world={poles:{grid:new Map()},terrain:{heightAt:()=>0}};
  const sky={lightDir:new T.Vector3(),sun:new T.DirectionalLight(),hemi:new T.HemisphereLight()};
  camera.position.set(0,2,7);
  traffic.x=8;peer.x=-8;peer.quiet=0;
  function sample(nightK) {
    pools.update(.016,camera,world,{...sky,nightK},640,[traffic],c,true,null,[],[peer]);
    const n=nearby(frame,pools,camera.position);
    return Array.from({length:n},(_,i)=>frame[80+12*i]).sort((a,b)=>a-b);
  }
  assert.deepEqual(sample(0),[]);
  assert.deepEqual(sample(1),[0,8]);
  setHeadlights(c,false);
  assert.deepEqual(sample(1),[8]);
  setHeadlights(c,true);
  assert.deepEqual(sample(0),[0]);
  assert.ok(frame[84]>0 && frame[90]<0);
  assert.equal(pools._on,0);
  const pair=frame[91];
  c.brokenLamps=1;
  assert.equal(sample(0).length,1);
  assert.ok(frame[91]>0 && frame[91]<pair);
  c.brokenLamps=3;
  assert.deepEqual(sample(0),[]);
  setHeadlights(peer,true);
  assert.deepEqual(sample(0),[-8]);
  assert.deepEqual(sample(1),[-8,8]);
  peer.quiet=3;
  assert.deepEqual(sample(0),[]);
  assert.ok(frame.slice(400,656).every(n=>!n));
});

test('only the driver packet carries an optional manual lamp setting, including off',()=>{
  const ghosts=makeGhostCars(new T.Scene()), c=car();
  try {
    for (const value of [true,false,undefined,true,'invalid']) {
      setHeadlights(c,typeof value==='boolean'?value:undefined);
      const mix=carMix(c);
      if (value==='invalid') mix.push(2);
      ghosts.sync('driver',{k:'car',kd:'octavia',x:0,z:0,h:0,st:0,sp:0,mix});
      ghosts.update(.03);
      const ghost=ghosts.proxyOf('driver');
      assert.equal(ghost.headlights,c.headlights);
      assert.equal(body(ghost).body.userData.headlights,c.headlights);
      assert.equal(ghost.ignition,'running');
    }
  } finally { ghosts.dispose(); }
});
