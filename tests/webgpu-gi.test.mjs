import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../libs/three.module.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { rayTable }=await import('../js/webgpu/indirect.js');
const { ProbeGrid, cells, probes, spacing }=await import('../js/webgpu/gi-grid.js');
const { SceneDraws }=await import('../js/webgpu/scene.js');
const { ResourceCache }=await import('../js/webgpu/geometry.js');

const frame=()=>({
  camera:new T.PerspectiveCamera(60,1,.05,1100),
  sky:{sun:{castShadow:true},nightK:0,sunI:3.46},
  climate:{snow:0},settings:{globalIllumination:true,shadows:true},
});

test('probes track world metres, scroll whole cells and discard unrelated history',()=>{
  const g=new ProbeGrid(), f=frame(), eye=f.camera.position;
  eye.set(100011.36,220.73,-194422.42);
  g.prepare(f,0);
  assert.equal(g.phase,-1);
  assert.ok(g.active && g.refresh);
  const old=g.bounds.min.clone();
  eye.x+=.22;
  g.prepare(f,15);
  assert.ok(!g.refresh);
  assert.ok(g.origin.clone().add(eye).equals(old));
  eye.x+=spacing*2;
  g.prepare(f,33);
  assert.ok(g.refresh);
  assert.ok(g.step.clone().multiplyScalar(spacing).add(old).equals(g.bounds.min));
  const result=new Float32Array(8);
  g.pack(result,0);
  assert.deepEqual([...result.slice(4,7)],g.step.toArray());
  assert.equal(result[3],1);
  eye.x-=9500;
  g.prepare(f,44);
  assert.equal(g.phase,-1);
  assert.deepEqual(g.step.toArray(),[0,0,0]);
  assert.ok(g.bounds.containsPoint(eye));
  f.climate.snow=.9;
  g.prepare(f,55);
  assert.equal(g.phase,-1);
});

test('a breach and its repair each invalidate stationary probes exactly once',()=>{
  const g=new ProbeGrid(), f=frame();
  g.prepare(f,0);
  for (const version of [1,2]) {
    f.damage=version;
    g.prepare(f,version*30);
    assert.ok(g.refresh);
    assert.equal(g.phase,-1);
    g.prepare(f,version*30+15);
    assert.ok(!g.refresh);
  }
});

test('night, shadow quality and the GI preference invalidate the history on reentry',()=>{
  const f=frame(),g=new ProbeGrid();
  for(const [object,key,value] of [[f.settings,'globalIllumination',false],[f.settings,'shadows',false],
    [f.sky.sun,'castShadow',false],[f.sky,'nightK',1]]) {
    const saved=object[key];
    g.prepare(f,0);
    object[key]=value;
    g.prepare(f,20);
    assert.ok(!g.active && !g.refresh);
    assert.equal(g.strength,0);
    object[key]=saved;
    g.prepare(f,40);
    assert.ok(g.refresh && g.active);
    assert.equal(g.phase,-1);
  }
  g.prepare(f,51);
  f.sky.sunI=1;
  g.prepare(f,60);
  assert.equal(g.phase,-1);
  assert.deepEqual(probes.map(k=>k*spacing),cells);
  assert.ok(probes.every(k=>k%4===0));
});

test('solid angle samples cover both hemispheres and never stride over an axis-aligned wall',()=>{
  const table=rayTable(), weight=[0,0,0,0,0,0];
  for(let i=0;i<table.length;i+=4) {
    const dir=table.slice(i,i+3);
    assert.ok(Math.abs(Math.hypot(...dir)-1)<1e-6);
    assert.ok(Math.abs(Math.max(...dir.map(Math.abs))*table[i+3]-1)<1e-6);
    dir.forEach((v,j)=>weight[2*j+Number(v<0)]+=Math.abs(v));
  }
  for(const k of weight) assert.ok(Math.abs(k-table.length/16)<.3);
});

test('an opaque wall behind the camera contributes to GI without entering the view or the shadow pass',t=>{
  const saved=globalThis.GPUBufferUsage;
  t.after(()=>{if(saved===undefined)delete globalThis.GPUBufferUsage;else globalThis.GPUBufferUsage=saved;});
  globalThis.GPUBufferUsage={VERTEX:1,COPY_DST:2,STORAGE:4,INDEX:8};
  const device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}};
  const scene=new T.Scene(), cache=new ResourceCache(), draws=new SceneDraws();
  const f={...frame(),scene,renderer:{shadowMap:{},info:{render:{frame:5}}}};
  draws.shadowValid=true;
  const wall=new T.Mesh(new T.BoxGeometry(4,6,.25),new T.MeshStandardMaterial({color:0xdd0023}));
  wall.position.z=7;
  scene.add(wall);
  const far=wall.clone();far.position.z=80;scene.add(far);
  const pane=wall.clone();pane.material=wall.material.clone();pane.material.transparent=true;scene.add(pane);
  draws.prepare(f,cache,device);
  assert.equal(draws.reflectors.length,1);
  assert.equal(draws.reflectors[0].material,wall.material);
  assert.equal(draws.opaque.length+draws.blended.length+draws.casters.length,0);
  f.settings.globalIllumination=false;
  draws.prepare(f,cache,device);
  assert.equal(draws.reflectors.length,0);
  assert.equal(draws.count,0);
  cache.dispose();
});
