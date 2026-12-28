import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../libs/three.module.js';
import { geometryBuffers, packVertices, vertexLayout } from '../js/webgpu/geometry.js';

function deviceFor(t) {
  const prev=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={COPY_DST:8,INDEX:16,VERTEX:32,STORAGE:128};
  t.after(()=>{if(prev)globalThis.GPUBufferUsage=prev;else delete globalThis.GPUBufferUsage;});
  const buffers=[],writes=[];
  return {
    buffers,writes,
    createBuffer({size,usage,mappedAtCreation}) {
      assert.equal(size%4,0);
      const buffer={
        size,usage,bytes:new Uint8Array(size),mapState:mappedAtCreation?'mapped':'unmapped',
        getMappedRange(){assert.equal(this.mapState,'mapped');return this.bytes.buffer;},
        unmap(){assert.equal(this.mapState,'mapped');this.mapState='unmapped';},
        destroy(){this.destroyed=true;},
      };
      buffers.push(buffer);
      return buffer;
    },
    queue:{writeBuffer(buffer,offset,data) {
      assert.equal(buffer.mapState,'unmapped');
      assert.ok(buffer.usage&GPUBufferUsage.COPY_DST);
      assert.equal(data.byteLength%4,0);
      buffer.bytes.set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength),offset);
      writes.push(data);
    }},
  };
}

function mesh(n) {
  const g=new T.BufferGeometry();
  const seq=Array.from({length:3*n},(_,i)=>(i*31)%255-128);
  g.setAttribute('position',new T.Int16BufferAttribute(seq,3,true));
  g.setAttribute('normal',new T.Int8BufferAttribute(seq,3,true));
  g.setAttribute('color',new T.Uint8BufferAttribute(seq,3,true));
  return g;
}

for (const extra of [false,true]) test('initial mapping matches packed bytes for '+(extra?'custom attributes':'quantized tiles'),t=>{
  const device=deviceFor(t),g=mesh(65985),entry={};
  if(extra)g.setAttribute('finish',new T.Float32BufferAttribute(g.attributes.position.array,3));
  const check=()=>{
    geometryBuffers(device,entry,g);
    const data=packVertices(g.attributes);
    assert.deepEqual(entry.vertices.bytes,new Uint8Array(data.buffer));
    assert.equal(entry.vertices.mapState,'unmapped');
    assert.equal(entry.vertices.size,65985*vertexLayout.arrayStride);
  };
  check();check();
  assert.equal(device.writes.length,0);
  assert.equal(device.buffers.length,1);
  g.attributes.position.setXYZ(3,.5,-.4,.05);
  g.attributes.position.needsUpdate=true;
  check();check();
  assert.equal(device.writes.length,1);
  assert.equal(device.buffers.length,1);
});

test('only aligned index views are forwarded unchanged, padding is zero for odd counts',t=>{
  const device=deviceFor(t),g=mesh(3),entry={};
  for(const src of [new Uint16Array([0,2,1,1,2,0]),new Uint32Array([0,1,2]),
      new Uint16Array([0,1,2]),new Uint16Array([3,1,2,0,1]).subarray(1),new Uint8Array([0,1,2])]) {
    g.setIndex(new T.BufferAttribute(src,1));
    geometryBuffers(device,entry,g);
    const written=device.writes.at(-1);
    assert.equal(written===src,src.BYTES_PER_ELEMENT>1 && src.byteLength%4===0 && src.byteOffset%4===0);
    assert.deepEqual([...written.subarray(0,src.length)],[...src]);
    if(written.length>src.length)assert.equal(written.at(-1),0);
    assert.equal(entry.format,src instanceof Uint32Array?'uint32':'uint16');
  }
  assert.equal(device.writes.length,6);
});

test('cleanup after a failed initial pack leaves the geometry retryable',t=>{
  const device=deviceFor(t),g=mesh(2048),entry={};
  g.attributes.normal.getX=()=>{throw Error('interrupted pack');};
  assert.throws(()=>geometryBuffers(device,entry,g),/interrupted pack/);
  assert.ok(device.buffers[0].destroyed);
  assert.equal(entry.vertices,undefined);
  delete g.attributes.normal.getX;
  geometryBuffers(device,entry,g);
  assert.deepEqual(entry.vertices.bytes,new Uint8Array(packVertices(g.attributes).buffer));
});
