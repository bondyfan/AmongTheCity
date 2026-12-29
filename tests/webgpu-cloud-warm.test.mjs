import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';

register(new URL('./three-alias.mjs',import.meta.url));
const { drawClouds, warmClouds } = await import('../js/webgpu/cloud-volumes.js');
const { compactSize, volumeSize } = await import('../js/webgpu/cloud-shader.js');

function fixture(t) {
  const saved = [globalThis.GPUShaderStage,globalThis.GPUTextureUsage];
  globalThis.GPUShaderStage = {FRAGMENT:2};
  globalThis.GPUTextureUsage = {STORAGE_BINDING:8,TEXTURE_BINDING:4};
  t.after(() => { [globalThis.GPUShaderStage,globalThis.GPUTextureUsage] = saved; });
  const sync=[], sizes=[], groups=[], drawn=[], freed=[];
  const compute = {getBindGroupLayout:()=>({})}, render = {};
  const pass = {
    setPipeline(){},setBindGroup(){},end(){},
    dispatchWorkgroups(...size){ groups.push(size); },
    draw(...args){ drawn.push(args); },
  };
  const device = {
    createShaderModule:d=>d,createBindGroupLayout:d=>d,createPipelineLayout:d=>d,createBindGroup:d=>d,
    createComputePipelineAsync:async()=>compute,createRenderPipelineAsync:async()=>render,
    createComputePipeline(d){ sync.push(d); return {getBindGroupLayout:()=>({})}; },
    createRenderPipeline(d){ sync.push(d); return {}; },
    createTexture({size}){ sizes.push(size); return {createView:()=>({}),destroy(){ freed.push(size); }}; },
    createCommandEncoder:()=>({beginComputePass:()=>pass,finish:()=>({})}),
    queue:{submit(){}},
  };
  const world = {device,textures:{clamp:{}},module:{},dataLayout:{}};
  const warm = () => warmClouds(world,'rgba16float');
  const draw = compact => drawClouds(pass,world,{first:7,count:4,compact},'rgba16float');
  return {world,device,warm,draw,compute,render,sync,sizes,groups,drawn,freed};
}

test('boarding prepares only cloud programs and keeps both full atlas dispatches', async t => {
  const f=fixture(t);
  f.warm();
  await Promise.resolve();
  assert.deepEqual(f.sizes,[]);
  assert.equal(f.world.cloudPrograms.bake,f.compute);
  f.draw(true);
  f.draw(true);
  f.draw(false);
  assert.deepEqual(f.sync,[]);
  assert.deepEqual(f.sizes,[compactSize,volumeSize]);
  assert.deepEqual(f.groups,f.sizes.map(size=>size.map(n=>n/4)));
  assert.deepEqual(f.freed,[compactSize]);
  assert.equal(f.world.cloudPass.pipeline,f.render);
  assert.deepEqual(f.drawn,Array(3).fill([36,4,0,7]));
});

test('an immediate cloud draw wins the race and still submits the original descriptors', async t => {
  const f=fixture(t);
  f.warm();
  f.draw(false);
  const p=f.world.cloudPrograms;
  assert.deepEqual(f.sync,[p.compute,p.render]);
  assert.equal(p.render.fragment.entryPoint,'cloudFragment');
  await Promise.resolve();
  assert.notEqual(p.bake,f.compute);
  assert.notEqual(p.pipeline,f.render);
  f.draw(true);
  assert.equal(f.sync.length,2);
  assert.equal(f.drawn.length,2);
});

test('a rejected warm-up still draws every cloud on the first visible frame', async t => {
  const f=fixture(t);
  f.device.createComputePipelineAsync=async()=>{ throw Error('unavailable'); };
  f.warm();
  await Promise.resolve();
  f.draw(false);
  assert.deepEqual(f.sync,[f.world.cloudPrograms.compute]);
  assert.equal(f.world.cloudPass.pipeline,f.render);
  assert.deepEqual(f.drawn,[[36,4,0,7]]);
});
