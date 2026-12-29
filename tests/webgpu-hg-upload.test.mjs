import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { packVertices, vertexLayout } from '../js/webgpu/geometry.js';
import { sceneBuffers } from '../js/webgpu/scene-buffers.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { loadHG }=await import('../js/characters/hg.js');
const { clearPeople }=await import('../js/characters/avatars.js');
const { motionTemplate }=await import('../js/characters/hg-motion.js');
const read=file=>readFile(new URL('../public/assets/people/'+file,import.meta.url));

// An existing stream always uses the per-attribute readers. Compare all
// bytes, including weights, unused slots and the hair adjustments.
function reference(a) {
  const floats=new Float32Array(a.position.count*vertexLayout.arrayStride/4);
  return new Uint8Array(packVertices(a,{floats}).buffer);
}

test('street, distant, near and animated HG vertices match the general reader byte for byte',async t=>{
  t.mock.method(globalThis,'fetch',async file=>new Response(await read(file)));
  t.after(()=>clearPeople());
  const bank=JSON.parse(await read('hg/manifest.json'));
  const entry=bank.avatars.find(e=>e.id==='hg_patrik');
  const av=await loadHG('',entry,new T.Texture(),false);
  av.hiUsers=1;
  av.selectDetail(1,av.geometry);
  await av.detailWait;
  await av.streetWait;
  const data=gunzipSync(await read('hg-motion/'+entry.id+'.bin'));
  const motion=motionTemplate(av.nearGeometry,data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
  t.after(()=>motion.geometry.dispose());
  for (const g of [av.farGeometry,av.streetGeometry,av.nearGeometry,motion.geometry]) {
    const a=g.attributes, expected=reference(a);
    assert.deepEqual(new Uint8Array(packVertices(a).buffer),expected);
    const floats=new Float32Array(expected.length/4);
    assert.equal(packVertices(a,{floats,initial:true}),floats);
    assert.deepEqual(new Uint8Array(floats.buffer),expected);
  }
});

function sample() {
  const n=2049;
  const attr=(Type,size,normalized=false)=>{
    const data=new Type(n*size+1).subarray(1);
    for(let i=0;i<data.length;i++) data[i]=i*151-128;
    return new T.BufferAttribute(data,size,normalized);
  };
  return {
    position:attr(Float32Array,3),normal:attr(Int8Array,3,true),color:attr(Uint8Array,3,true),
    uv:attr(Uint16Array,2,true),feature:attr(Int8Array,1),hgRoot:attr(Int8Array,1),
    skinIndex:attr(Uint8Array,4),skinWeight:attr(Uint8Array,4,true),
  };
}

test('unaligned skin data avoids per-vertex method lookups and preserves all signed root values',()=>{
  const a=sample();
  let lookups=0;
  for(const attr of Object.values(a)) {
    for(const key of ['getX','getY','getZ','getW'].slice(0,attr.itemSize)) {
      const read=attr[key];
      Object.defineProperty(attr,key,{get(){lookups++;return read;}});
    }
  }
  const expected=reference(a);
  assert.equal(lookups,a.position.count*21);
  lookups=0;
  assert.deepEqual(new Uint8Array(packVertices(a).buffer),expected);
  assert.ok(lookups<=21);
});

test('HG changes refresh an existing GPU buffer once and an unchanged draw reuses it',t=>{
  const prior=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={COPY_DST:8,VERTEX:32};
  t.after(()=>{if(prior) globalThis.GPUBufferUsage=prior; else delete globalThis.GPUBufferUsage;});
  const a=sample(), entry={};
  let created=0, writes=0;
  const device={
    createBuffer({size,mappedAtCreation}) {
      created++;
      assert.equal(mappedAtCreation,true);
      return {size,mapState:'mapped',data:new Uint8Array(size),
        getMappedRange(){return this.data.buffer;},unmap(){this.mapState='unmapped';}};
    },
    queue:{writeBuffer(buffer,offset,data) {
      writes++;
      assert.equal(buffer.mapState,'unmapped');
      buffer.data.set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength),offset);
    }},
  };
  function draw(expectedWrites) {
    sceneBuffers(device,entry,{attributes:a});
    sceneBuffers(device,entry,{attributes:a});
    assert.equal(created,1);
    assert.equal(writes,expectedWrites);
    assert.deepEqual(entry.vertices.data,reference(a));
  }
  draw(0);
  a.hgRoot.setX(0,127);
  a.hgRoot.needsUpdate=true;
  draw(1);
  a.skinWeight=a.skinWeight.clone();
  a.skinWeight.setXYZW(0,1,0,0,0);
  draw(2);
});

test('custom readers, different weight formats, extra channels and partial writes retain their semantics',()=>{
  for(const change of [
    a=>{a.skinWeight.getW=()=>.375;},
    a=>{a.skinIndex.getY=()=>19;},
    a=>{a.hgRoot.getX=()=>-52;},
    a=>{a.normal.getZ=()=>.85;},
    a=>{a.skinWeight.normalized=false;},
    a=>{a.skinIndex=new T.Uint16BufferAttribute(a.skinIndex.array,4);},
    a=>{a.pbr=a.uv;},
    a=>{a.position=new T.InterleavedBufferAttribute(new T.InterleavedBuffer(a.position.array,3),3,0);},
  ]) {
    const a=sample();
    change(a);
    assert.deepEqual(new Uint8Array(packVertices(a).buffer),reference(a));
  }
  const a=sample(), expected=reference(a);
  const floats=new Float32Array(expected.length/4);
  packVertices(a,{floats,initial:true},1,3);
  const stride=vertexLayout.arrayStride;
  expected.fill(0,0,stride);
  expected.fill(0,3*stride);
  assert.deepEqual(new Uint8Array(floats.buffer),expected);
});
