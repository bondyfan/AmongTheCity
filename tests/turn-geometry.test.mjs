import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../libs/three.module.js';
import { TurnGeometry } from '../js/turn-geometry.js';
import { ResourceCache, packVertices, geometryBuffers } from '../js/webgpu/geometry.js';

function setup(t) {
  const prior = globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage = {VERTEX:32,INDEX:16,COPY_DST:8};
  t.after(() => {
    if (prior) globalThis.GPUBufferUsage = prior;
    else delete globalThis.GPUBufferUsage;
  });
  const uploads = [];
  const device = {
    createBuffer({size}) {
      const buffer = {
        size, data:new ArrayBuffer(size), mapState:'mapped',
        getMappedRange() {return this.data;},
        unmap() {this.mapState = 'unmapped';},
        destroy() {this.dead = true;},
      };
      uploads.push(buffer);
      return buffer;
    },
    queue:{writeBuffer(buffer, offset, data) {
      new Uint8Array(buffer.data).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), offset);
    }},
  };
  const cell = new T.Group();
  const camera = new T.PerspectiveCamera(65, 16/9, .1, 1500);
  camera.updateMatrixWorld();
  const frame = {
    camera, player:{inCar:{x:0,z:0}}, world:{built:new Map([['0,0',cell]])},
  };
  const cache = new ResourceCache();
  const warm = new TurnGeometry();
  const advance = () => {
    cache.advance();
    warm.advance({device,cache},frame);
  };
  function tile(z) {
    const n = 4096;
    const g = new T.BufferGeometry();
    for (const [k,size] of [['position',3],['normal',3],['color',3],['surf',1]])
      g.setAttribute(k,new T.BufferAttribute(new Float32Array(n*size),size));
    g.attributes.color.array.fill(.25);
    g.computeBoundingSphere();
    const mesh = new T.Mesh(g);
    mesh.position.z = z;
    mesh.onBeforeRender = () => assert.fail('must not render');
    cell.add(mesh);
    cell.updateMatrixWorld();
    return g;
  }
  return {cache, frame, device, tile, advance, warm, uploads, cell};
}

test('A turn uses the normal city vertex bytes and invalidates subsequent edits',t => {
  const {cache, tile, advance, device, uploads, frame} = setup(t);
  const ahead=tile(-30), rear=tile(25);
  const view=frame.camera.matrixWorldInverse.clone();
  advance();
  assert.equal(uploads.length,1);
  assert.ok(!cache.items.has(ahead));
  assert.deepEqual(frame.camera.matrixWorldInverse,view);
  const entry=cache.items.get(rear);
  assert.deepEqual(new Float32Array(entry.vertices.data),packVertices(rear.attributes));
  rear.attributes.position.array[0] = 15;
  rear.attributes.position.needsUpdate = true;
  geometryBuffers(device,cache.get(rear),rear);
  assert.equal(new Float32Array(entry.vertices.data)[0],15);
  assert.equal(uploads.length,1);
});

test('Queued meshes cannot resurrect a disposed chunk, or run during the opening or on foot',t => {
  const {cache, tile, advance, uploads, frame} = setup(t);
  const near=tile(20), far=tile(80);
  frame.opening=true;
  advance();
  assert.equal(uploads.length,0);
  frame.opening=false;
  advance();
  assert.equal(uploads.length,1);
  assert.ok(cache.items.get(near).vertices);
  far.dispose();
  advance();
  assert.equal(uploads.length,1);
  assert.ok(!cache.items.has(far));
  frame.player.inCar=null;
  for(let i=0;i<200;i++)advance();
  assert.equal(cache.items.size,0);
  assert.ok(uploads[0].dead);
  assert.equal(uploads.length,1);
});

test('Each frame preloads at most one mesh and skips geometry already drawn',t => {
  const {cache,tile,advance,device,uploads} = setup(t);
  const a=tile(15), b=tile(25), c=tile(35);
  advance();
  assert.ok(cache.items.get(a).vertices);
  assert.equal(uploads.length,1);
  assert.equal(cache.items.get(b).vertices,undefined);
  geometryBuffers(device,cache.get(b),b);
  assert.equal(uploads.length,2);
  advance();
  assert.equal(uploads.length,2);
  advance();
  assert.equal(uploads.length,3);
  assert.ok(cache.items.get(c).vertices);
});

test('Optional uploads respect the per-mesh cap and leave visible data intact on failure',t => {
  const {cache,tile,advance,device,uploads} = setup(t);
  const large=tile(5), visible=tile(-30);
  large.attributes.position.count=100000;
  geometryBuffers(device,cache.get(visible),visible);
  advance();
  assert.equal(uploads.length,1);
  assert.ok(!cache.items.has(large));
  const smaller=tile(30);
  const fail=()=>{throw new RangeError('allocation failed');};
  t.mock.method(device,'createBuffer',fail);
  const warning=t.mock.method(console,'warn',()=>{});
  for(let i=0;i<48;i++)advance();
  assert.equal(warning.mock.callCount(),1);
  assert.ok(!cache.items.has(smaller));
  assert.equal(cache.items.get(visible).vertices,uploads[0]);
  assert.ok(!uploads[0].dead);
});
