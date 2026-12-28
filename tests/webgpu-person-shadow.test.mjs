import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import * as T from '../libs/three.module.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { markPerson, personFloats, personCaster } = await import('../js/webgpu/person-shadow.js');
const { SceneDraws } = await import('../js/webgpu/scene.js');
const { ResourceCache } = await import('../js/webgpu/geometry.js');
const { WorldRenderer } = await import('../js/webgpu/renderer.js');

test('body and separate head follow the visible pose on skipped street frames, then leave no stale caster', t => {
  const saved=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={VERTEX:1,COPY_DST:2,STORAGE:4,INDEX:8};
  const device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}};
  const cache=new ResourceCache(), draws=new SceneDraws();
  t.after(()=>{
    cache.dispose();
    if(saved===undefined) delete globalThis.GPUBufferUsage;
    else globalThis.GPUBufferUsage=saved;
  });
  const camera=new T.PerspectiveCamera(), sun=new T.DirectionalLight();
  camera.position.z=4;
  sun.position.set(1,8,2);
  sun.castShadow=true;
  const scene=new T.Scene(), human=new T.Group();
  const body=new T.SkinnedMesh(new T.BoxGeometry()), head=new T.SkinnedMesh(new T.BoxGeometry());
  const wall=new T.Mesh(new T.BoxGeometry());
  body.userData.shNear=true;
  for(const m of [body,head]) {
    m.boundingSphere=new T.Sphere(new T.Vector3(),1);
    m.skeleton={update(){}};
    m.castShadow=true;
  }
  wall.castShadow=true;
  human.add(head,body);
  scene.add(sun,sun.target,wall,human);
  assert.ok(!personCaster(new T.SkinnedMesh()));
  let poses=0;
  body.onBeforeRender=()=>{poses++;};
  const frame={scene,camera,renderer:{shadowMap:{},info:{render:{frame:0}}},sky:{sun,nightK:0},
    climate:{},settings:{shadows:true,shadowRes:2048}};
  function draw(due,expected) {
    frame.renderer.shadowMap.needsUpdate=due;
    draws.prepare(frame,cache,device);
    if(draws.refreshShadow)draws.shadowValid=true;
    assert.deepEqual(draws.casters.map(d=>d.material),draws.refreshShadow?[wall.material]:[]);
    assert.equal(draws.peopleCasters.length,expected);
    assert.ok(draws.peopleCasters.every(d=>draws.opaque.includes(d)));
    assert.equal(draws.peopleCells[0]>0,expected>0);
  }
  draw(true,2);
  draw(false,2);
  assert.equal(poses,2);
  assert.equal(draws.refreshShadow,false);
  human.visible=false;
  draw(false,0);
  human.visible=true;
  draw(false,2);
  frame.settings.shadows=false;
  draw(true,0);
});

test('light grid pads both sides of a cell boundary and keeps the outer columns at large world offsets',()=>{
  const cells=new Float32Array(personFloats), eye=new T.Vector3(50000,225,-40000);
  const projection=new T.Matrix4().makeScale(1/115,1/115,-1/200);
  const sphere=new T.Sphere(eye.clone(),.2);
  markPerson(cells,projection,eye,sphere,2048);
  for (const i of [11,12]) assert.equal(cells[4+i],(1<<11)|(1<<12));
  sphere.center.x+=55;
  markPerson(cells,projection,eye,sphere,2048);
  assert.ok(cells[4+12]&(1<<23));
  sphere.center.x-=110;
  markPerson(cells,projection,eye,sphere,2048);
  assert.ok(cells[4+11]&1);
  assert.equal(cells[0],115);
});

test('vehicle copies and street refreshes never load or clear the people level',()=>{
  const ops=[];
  const texture={width:2048,height:2048,createView:opts=>opts};
  const encoder={
    beginRenderPass({depthStencilAttachment:d}) {
      assert.equal(d.view.mipLevelCount,1);
      ops.push([d.view.baseMipLevel??0,d.depthLoadOp]);
      return {end(){}};
    },
    copyTextureToTexture(source,dest) {
      assert.equal(dest.texture,texture);
      assert.equal(dest.mipLevel??0,0);
      ops.push('copy');
    },
  };
  const draws={peopleCasters:[{}],casters:[{}],vehicleShadow:{root:{},casters:[{}]},refreshShadow:true};
  const world={draws,shadow:texture,streetDepth:texture,batch(){}};
  WorldRenderer.prototype.renderShadows.call(world,encoder);
  assert.deepEqual(ops,[[1,'clear'],[0,'clear'],'copy',[0,'load']]);
  ops.length=0;
  draws.refreshShadow=false;
  WorldRenderer.prototype.renderShadows.call(world,encoder);
  assert.deepEqual(ops,[[1,'clear'],'copy',[0,'load']]);
  ops.length=0;
  draws.peopleCasters.length=0;
  WorldRenderer.prototype.renderShadows.call(world,encoder);
  assert.deepEqual(ops,['copy',[0,'load']]);
});
