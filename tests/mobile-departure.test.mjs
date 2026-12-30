import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
Object.defineProperty(globalThis,'navigator',{value:{maxTouchPoints:5,userAgent:'iPhone'},configurable:true});
const { Scene } = await import('three');
const { SnowRuts } = await import('../js/snow-ruts.js');
const { packVertices, ResourceCache, vertexLayout } = await import('../js/webgpu/geometry.js');
const { sceneBuffers } = await import('../js/webgpu/scene-buffers.js');
const { LOAN_CAR } = await import('../js/freecar.js');
const { Vehicles, warmCabin, attachCabin, detachCabin } = await import('../js/vehicles.js');

function tracks(t) {
  const prev = globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage = {VERTEX:32, INDEX:16, COPY_DST:8};
  const ruts = new SnowRuts(new Scene()), geometry = ruts.mesh.geometry;
  const stride = vertexLayout.arrayStride, segment = 20 * stride;
  const cache = new ResourceCache(), other = new ResourceCache();
  t.after(() => {
    ruts.dispose();
    assert.equal(cache.items.size + other.items.size, 0);
    if (prev) globalThis.GPUBufferUsage = prev;
    else delete globalThis.GPUBufferUsage;
  });
  const writes = [];
  const device = {
    createBuffer({size,usage}) { return {size,usage,bytes:new Uint8Array(size),destroy(){}}; },
    queue:{writeBuffer(buffer,offset,data,start=0,size=data.length-start) {
      const bytes = new Uint8Array(data.buffer,data.byteOffset+start*data.BYTES_PER_ELEMENT,size*data.BYTES_PER_ELEMENT);
      buffer.bytes.set(bytes,offset);
      if (buffer.usage & GPUBufferUsage.VERTEX) writes.push([offset,bytes.length]);
    }},
  };
  const chain = {};
  function add(n) {
    while (n--) {
      const from = { x: 123450, y: .2, z: ruts.serial, sx:.04, sz:-.1, depth:.8 };
      ruts.add(chain,from,{...from,z:from.z+1},0,1,1,.12,.1,n%2 ? .4 : 0);
      ruts.age(.01);
    }
    ruts.data.clearUpdateRanges();
  }
  function check(owner=cache) {
    writes.length = 0;
    const record = sceneBuffers(device,owner.get(geometry),geometry);
    const expected = new Uint8Array(packVertices(geometry.attributes).buffer,0,ruts.count*segment);
    assert.ok(Buffer.from(expected).equals(record.vertices.bytes.subarray(0,expected.length)));
    assert.equal(geometry.drawRange.count,ruts.count*54);
    return writes.slice();
  }
  return {ruts,add,check,cache,other,segment};
}

test('mobile snow keeps the same packed vertices through batching, wrap and missed draws', t => {
  const {add,check,segment} = tracks(t);
  add(2);
  assert.deepEqual(check(),[[0,2*segment]]);
  assert.deepEqual(check(),[]);
  add(4);
  assert.deepEqual(check(),[[2*segment,4*segment]]);
  add(2041);
  check();
  add(3);
  assert.deepEqual(check(),[[2047*segment,segment],[0,2*segment]]);
  add(4097);
  assert.equal(check().reduce((n,[,size])=>n+size,0),2048*segment);
});

test('mobile snow restores only live tracks after eviction, fading and a second device', t => {
  const {ruts,add,check,cache,other,segment} = tracks(t);
  add(3);
  check();
  add(2);
  assert.deepEqual(check(other),[[0,5*segment]]);
  assert.deepEqual(check(),[[3*segment,2*segment]]);
  for (let i=0;i<180;i++) cache.advance();
  assert.equal(cache.items.size,0);
  assert.deepEqual(check(),[[0,5*segment]]);
  ruts.age(151);
  assert.equal(ruts.count,0);
  add(8);
  assert.deepEqual(check(),[[0,8*segment]]);
  assert.deepEqual(check(other),[[0,8*segment]]);
});

test('the mobile loan uses the warmed dashboard, without attaching a live interior early', t => {
  const {cab} = warmCabin(LOAN_CAR);
  const fleet = new Vehicles(new Scene());
  const car = fleet.add(LOAN_CAR.kind,10,20,0,LOAN_CAR.color);
  t.after(()=>{detachCabin(car);fleet.remove(car);});
  assert.equal(warmCabin(car).cab,cab);
  assert.ok(!car.mesh.userData.cabin);
  const shell = attachCabin(car);
  assert.equal(shell.userData.steering.geometry,cab.steering);
  assert.ok(shell.children.some(m=>m.geometry===cab.fascia));
  assert.ok(shell.userData.panel);
});
