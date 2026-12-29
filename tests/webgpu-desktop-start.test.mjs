import assert from 'node:assert/strict';
import test from 'node:test';
import { register } from 'node:module';
import './car-canvas.mjs';
import { prepareDesktopSurfaces } from '../js/webgpu/desktop-surfaces.js';
import { scheduledPaint } from '../js/transit/fleet.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { WorldRenderer } = await import('../js/webgpu/renderer.js');
const { GARMENT } = await import('../js/webgpu/garments.js');
const { VENUE } = await import('../js/webgpu/venue-data.js');
const { makeCarMesh, warmTransitBody } = await import('../js/vehicles.js');
const T = await import('three');

test('desktop startup reuses the measured station pipelines without new jobs or changed masks',async()=>{
  const jobs=[], prepared=[];
  const device={
    createRenderPipeline(){assert.fail('unexpected synchronous pipeline');},
    async createRenderPipelineAsync(desc){prepared.push(desc);return desc;}
  };
  const world=Object.assign(Object.create(WorldRenderer.prototype),{device,pipelines:new Map()});
  prepareDesktopSurfaces(world,jobs,GARMENT,VENUE);
  assert.equal(prepared.length,0);
  for (const job of jobs) await job();
  assert.equal(world.pipelines.size,prepared.length);
  const initial=prepared.length;
  const coat=world.pipeline('back',true,true,0,true,false,GARMENT);
  assert.equal(coat.vertex.entryPoint,'garmentVertex');
  assert.equal(coat.fragment.constants.alphaTest,1);
  for (const kind of [12,13]) {
    const tree=world.pipeline('none',true,true,0,true,false,kind,true);
    assert.equal(tree.fragment.entryPoint,'treeFragment');
    assert.equal(tree.fragment.constants.surfaceKind,kind);
    assert.equal(tree.multisample.count,4);
  }
  for (const kind of [1,2])
    assert.equal(world.pipeline('none',true,true,0,false,false,kind).fragment.constants.surfaceKind,kind);
  assert.equal(world.pipeline('none',false,true,2).fragment.targets[0].blend.color.dstFactor,'one');
  assert.equal(world.pipeline('back',true,true,1).depthStencil.depthWriteEnabled,true);
  for (const cull of ['back','none'])
    assert.equal(world.pipeline(cull,true,true,0,false,false,VENUE).fragment.entryPoint,'venueFragment');
  assert.equal(world.pipeline('none',false,true,1,false,false,VENUE).fragment.entryPoint,'venueFragment');
  assert.equal(prepared.length,initial);
});

test('the first scheduled bus and trolleybus use the preloaded bodies without replacing the ordinary bus',t=>{
  const plain=makeCarMesh(0xb5271f,'bus').group.userData.carState;
  const seen=new Set(),set=T.BufferGeometry.prototype.setAttribute;
  t.mock.method(T.BufferGeometry.prototype,'setAttribute',function(...args){
    seen.add(this);
    return set.apply(this,args);
  });
  const white=scheduledPaint({_route:{nw:'MHD Pardubice'}},42,0);
  for (const [kind,paint] of [['bus',white],['trolleybus',0xb5271f]]) {
    seen.clear();
    warmTransitBody(kind);
    const warmed=new Set(seen);
    seen.clear();
    warmTransitBody(kind);
    assert.equal(seen.size,0);
    const {body,far}=makeCarMesh(paint,kind).group.userData.carState;
    assert.ok(warmed.has(body.geometry) && warmed.has(far.geometry));
    assert.notEqual(body.geometry,plain.body.geometry);
  }
  assert.equal(makeCarMesh(0xb5271f,'bus').group.userData.carState.body.geometry,plain.body.geometry);
});
