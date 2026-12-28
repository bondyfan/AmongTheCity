import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { WorldRenderer } = await import('../js/webgpu/renderer.js');
const { ProbeGrid } = await import('../js/webgpu/gi-grid.js');
const { Box3, Vector3 } = await import('three');

test('indirect capture keeps all three projections and the original instance address', () => {
  const grid = new ProbeGrid();
  grid.prepare({camera:{position:new Vector3(600,214,-300)},settings:{globalIllumination:true,shadows:true},
    sky:{nightK:0, sunI:1, sun:{castShadow:true}},climate:{snow:0}}, 10);
  const renderer = Object.assign(Object.create(WorldRenderer.prototype),{
    ranges:[], group:{}, textures:{map:()=>({})}, draws:{grid,cameraView:{intersectsBox:()=>false}},
  });
  const calls=[];
  const pass={setBindGroup(){},setVertexBuffer(){},setIndexBuffer(){},
    draw(...args){calls.push(args);},drawIndexed(...args){calls.push(args);}};
  const near=grid.bounds.clone(), far=near.clone().translate(new Vector3(0,200,0));
  const border=near.clone().translate(new Vector3(0,49,0));
  const blocks={start:6,step:288,size:7*288,instances:false,boxes:[far,near,border,far,far,far,near]};
  const draw={first:7,count:1,start:6,size:blocks.size,kind:3,blocks,material:{},buffers:{}};
  renderer.batch(pass,[draw],false,true);
  assert.deepEqual(calls,[[576,3,294,21],[288,3,1734,21]]);
  calls.length=0;
  draw.buffers.index={};
  draw.kind=11;
  renderer.batch(pass,[draw],false,true);
  assert.deepEqual(calls,[[576,3,294,0,21],[288,3,1734,0,21]]);
  calls.length=0;
  draw.kind=30;
  renderer.batch(pass,[draw],false,true);
  draw.kind=3;
  draw.blocks.instances=true;
  renderer.batch(pass,[draw],false,true);
  assert.deepEqual(calls,[[7*288,3,6,0,21],[7*288,3,6,0,21]]);
});
