import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as T from '../libs/three.module.js';
import { seatImages, ROWS } from '../js/characters/seatrows.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { SceneDraws, STRIDE }=await import('../js/webgpu/scene.js');
const { ResourceCache }=await import('../js/webgpu/geometry.js');
const { casualties }=await import('../js/characters/fallen-driver.js');

function fixture(t) {
  const saved=seatImages.revisions;
  t.after(()=>seatImages.revisions=saved);
  const revisions=seatImages.revisions=new Uint32Array(ROWS);
  const d=new SceneDraws(), g=new T.BoxGeometry(), m=new T.MeshStandardMaterial();
  const hull=new T.Mesh(g,m);
  d.count=d.boneCount=0;
  d.seats.seen[2]=revisions[2]=1;
  revisions[9]=1;
  for (const name of ['cfx','cpbr'])
    g.setAttribute(name,new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count*4).fill(1),4));
  const keys=['uCabA','uCabB','uCabC','uCabS','uDoorA','uDoorB','uDoorC','uCabD','uCabP'];
  const cab=m.userData.glassU=Object.fromEntries(keys.map(key=>[key,{value:new T.Vector4()}]));
  cab.uCabD.value.w=2;
  cab.uCabP.value.set(2,9,0,0);
  function pack() {
    const start=d.count*STRIDE;
    d.instance(hull,g,m,0,d.origin);
    return [...d.instances.slice(start+28,start+30)];
  }
  return {d,g,m,hull,cab,revisions,pack};
}

test('real crew suppresses both rows only when the hull actually opens, preserving other cars',t=>{
  const {d,g,hull,pack}=fixture(t);
  const entry={cabin:{userData:{spec:{g:true}}},glass:{},car:{mesh:{userData:{}}}};
  d.seats.crew.active.set(hull,entry);
  g.userData.panes=[{start:0,end:4,rows:[0,1],stride:2,view:'side'}];
  d.seats.requested=1<<7;
  assert.deepEqual(pack(),[-3,1]);
  assert.ok(entry.shown && entry.glass.visible);
  assert.equal(d.seats.requested,1<<7);
  d.seats.row(2);
  assert.deepEqual(pack(),[-3,1]);
  assert.equal(d.seats.requested,(1<<7)|(1<<2));
  // An active crew without an aperture still uses the two portrait slots.
  g.userData.panes=[];
  g.attributes.cpbr.needsUpdate=true;
  assert.deepEqual(pack(),[2,-2]);
  assert.equal(d.seats.requested,(1<<7)|(1<<2)|(1<<9));
});

test('a fallen driver keeps the current face in the pose and the passenger keeps its row',t=>{
  const {d,hull,pack,revisions}=fixture(t);
  casualties.set(hull,{plan:{},detail:{time:1},t:1,silhouette:new Float32Array(32)});
  t.after(()=>casualties.delete(hull));
  assert.deepEqual(pack(),[-4,-2]);
  assert.equal(d.bones[d.instances[31]*16+3],2);
  assert.equal(d.seats.requested,(1<<2)|(1<<9));
  d.seats.requested=0;
  revisions[2]++;
  d.seats.seen[9]=1;
  assert.deepEqual(pack(),[-4,9]);
  assert.equal(d.bones[d.instances[STRIDE+31]*16+3],-2);
  assert.equal(d.seats.requested,(1<<2)|(1<<9));
});

test('cabin visibility follows the shader float threshold without changing the packed rows',t=>{
  const {d,cab,pack}=fixture(t);
  for (const w of [0,.5,.5+Number.EPSILON]) {
    cab.uCabC.value.w=w;
    assert.deepEqual(pack(),[2,-2]);
    assert.equal(d.seats.requested,0);
  }
  cab.uCabC.value.w=.501;
  cab.uCabD.value.w=1;
  assert.deepEqual(pack(),[-1,-2]);
  assert.equal(d.seats.requested,1<<9);
  cab.uCabD.value.w=2;
  assert.deepEqual(pack(),[2,-2]);
  assert.equal(d.seats.requested,(1<<2)|(1<<9));
});

test('shadow, GI and mirror draws alone need no portraits and share identical data with the main pass',t=>{
  const {d,hull,g,m}=fixture(t);
  const saved=globalThis.GPUBufferUsage, cache=new ResourceCache();
  globalThis.GPUBufferUsage={VERTEX:1,INDEX:2,COPY_DST:4};
  t.after(()=>{
    cache.dispose();
    if (saved===undefined) delete globalThis.GPUBufferUsage;
    else globalThis.GPUBufferUsage=saved;
  });
  const device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}};
  const camera=new T.PerspectiveCamera();
  d.windows.active.push({draws:[]});
  const draw=(visible,shadow,indirect,mirror)=>{
    d.count=d.boneCount=0;
    d.collect(device,cache,hull,g,m,null,camera,visible,shadow,indirect,mirror);
    return [d.instances.slice(0,d.count*STRIDE),d.bones.slice(0,d.boneCount)];
  };
  const shadow=draw(false,true,false,0);
  assert.deepEqual(draw(false,false,true,0),shadow);
  assert.deepEqual(draw(false,false,false,1),shadow);
  assert.equal(d.seats.requested,0);
  assert.deepEqual([d.casters.length,d.reflectors.length,d.windows.active[0].draws.length],[1,1,1]);
  assert.deepEqual(draw(true,true,true,1),shadow);
  assert.equal(d.seats.requested,(1<<2)|(1<<9));
  assert.deepEqual(draw(false,true,true,1),shadow);
  assert.equal(d.seats.requested,(1<<2)|(1<<9));
});
