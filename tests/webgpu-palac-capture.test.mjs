import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { BASE, worldAt } from '../js/palac/plan.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { Batch }=await import('../js/palac/batch.js');
const { SceneDraws, STRIDE }=await import('../js/webgpu/scene.js');
const { ResourceCache }=await import('../js/webgpu/geometry.js');

function storefront(t) {
  const saved=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={VERTEX:1,INDEX:2,COPY_DST:4};
  const scene=new T.Scene(), batch=new Batch(scene,{},{}), cache=new ResourceCache();
  t.after(()=>{
    cache.dispose();
    batch.dispose();
    if(saved===undefined) delete globalThis.GPUBufferUsage;
    else globalThis.GPUBufferUsage=saved;
  });
  batch.quad([72,0,0],[78,0,0],[78,0,4],[72,0,4],0xffffff,'streetGlass');
  const [back,front]=batch.flush('Plášť').children;
  const draws=new SceneDraws(), camera=new T.PerspectiveCamera(54,16/9,.05,1100);
  const renderer={info:{render:{frame:0}}};
  const device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}};
  const target=worldAt(75,0);
  function prepare(v=-12) {
    const p=worldAt(75,v);
    camera.position.set(p.x,BASE+2,p.z);
    camera.lookAt(target.x,BASE+2,target.z);
    cache.advance();
    draws.prepare({scene,renderer,camera,settings:{preset:'ultra'},sky:{nightK:0}},cache,device);
    return draws;
  }
  return {batch,front,back,prepare};
}

test('WebGPU retains both faces of the Palác frontage without a nested street capture',t=>{
  const {batch,front,back,prepare}=storefront(t);
  assert.equal(front.onBeforeRender,batch.street.render);
  front.onBeforeRender=new Proxy(front.onBeforeRender,{
    apply(){assert.fail('The WebGPU frame started a second street render');},
  });
  let backCalls=0;
  back.onBeforeRender=()=>{backCalls++};
  for(const v of [-40,-12,-4,4]){
    const d=prepare(v);
    assert.equal(d.count,2);
    assert.deepEqual(d.blended.map(o=>[o.order,o.size,o.count]),[[-2,6,1],[2,6,1]]);
    assert.equal(d.blended[0].material,batch.materials.streetBack);
    assert.equal(d.blended[1].material,batch.materials.streetGlass);
    assert.equal(d.blended[0].buffers,d.blended[1].buffers);
  }
  assert.equal(backCalls,4);
});

test('a temporary replacement hook still runs and restoring the capture keeps the same instance data',t=>{
  const {front,prepare}=storefront(t);
  const capture=new Proxy(front.onBeforeRender,{apply(){assert.fail('Unexpected street render');}});
  let calls=0;
  front.onBeforeRender=function(){assert.equal(this,front);calls++};
  const original=prepare().instances.slice(0,2*STRIDE);
  assert.equal(calls,1);
  front.onBeforeRender=capture;
  assert.deepEqual(prepare().instances.slice(0,2*STRIDE),original);
  assert.equal(calls,1);
});
