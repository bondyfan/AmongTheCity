import test from 'node:test';
import assert from 'node:assert/strict';
import { register, registerHooks } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
Object.defineProperty(globalThis, 'navigator', { value:{ maxTouchPoints:5, userAgent:'iPhone' }, configurable:true });
const { geometryBuffers, packVertices } = await import('../js/webgpu/geometry.js');
const { BufferAttribute } = await import('three');
const { roadProfile } = await import('../js/geo.js');

function capture(t) {
  const previous = globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage = { COPY_DST:8, VERTEX:32 };
  t.after(() => {
    if (previous) globalThis.GPUBufferUsage = previous;
    else delete globalThis.GPUBufferUsage;
  });
  const writes = [];
  const device = {
    createBuffer: ({ size }) => ({ size, destroy() {} }),
    queue:{ writeBuffer(buffer, offset, data) {
      assert.equal(offset, 0);
      assert.equal(buffer.size, data.byteLength);
      writes.push({ storage:data.buffer, bytes:new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice() });
    } },
  };
  return attributes => {
    geometryBuffers(device, {}, { attributes });
    return writes.at(-1);
  };
}

function mesh(n) {
  return { position:new BufferAttribute(Float32Array.from({ length:n*3 }, (_, i) => i/7), 3) };
}

test('mobile updates share CPU storage and write identical bytes even when attributes disappear', t => {
  const write = capture(t);
  const large = mesh(4101);
  large.normal = new BufferAttribute(new Int8Array(4101*3).fill(54), 3, true);
  large.color = new BufferAttribute(new Uint8Array(4101*3).fill(72), 3, true);
  large.uv = new BufferAttribute(new Uint16Array(4101*2).fill(7856), 2, true);
  const first = write(large);
  for (const attributes of [mesh(183), mesh(1), mesh(2048), large]) {
    const next = write(attributes);
    assert.equal(next.storage, first.storage);
    assert.deepEqual(next.bytes, new Uint8Array(packVertices(attributes).buffer));
  }
  assert.deepEqual(first.bytes, new Uint8Array(packVertices(large).buffer));
});

test('a nested upload, an exception and an unusually large mesh cannot corrupt or pin mobile staging', t => {
  const write = capture(t);
  const small = mesh(17), storage = write(small).storage;
  const outer = mesh(50);
  outer.position.getX = i => {
    if (i === 10) assert.notEqual(write(mesh(39)).storage, storage);
    return outer.position.array[3*i];
  };
  const out = write(outer);
  delete outer.position.getX;
  assert.deepEqual(out.bytes, new Uint8Array(packVertices(outer).buffer));
  outer.position.getZ = () => { throw Error('interrupted'); };
  assert.throws(() => write(outer), /interrupted/);
  assert.notEqual(write(mesh(90000)).storage, storage);
  assert.equal(write(small).storage, storage);
});

test('reusing weights across all passes matches a fresh kernel on every street', async () => {
  const url = new URL('../js/geo.js?fresh-weights', import.meta.url).href;
  let selected = false;
  const hooks = registerHooks({ resolve(spec, ctx, next) {
    if (ctx.parentURL === url && spec === './mobile.js') {
      selected = true;
      return { shortCircuit:true, url:'data:text/javascript,export const MOBILE=false' };
    }
    return next(spec, ctx);
  } });
  try {
    const { roadProfile:fresh } = await import(url);
    assert.ok(selected);
    const terrain = { heightAt:(x,z) => 220 + 1.7*Math.sin(x*.31) + .4*Math.cos(z) };
    for (const length of [4, 5.2, 27, 128.25, 4.1, 39.711]) {
      const way = () => ({ d:1, t:'residential', w:6, p:[[0,100],[length,100]] });
      const expected = fresh(way(), terrain).y;
      assert.ok(expected.length >= 3);
      assert.deepEqual(roadProfile(way(), terrain).y, expected);
    }
  } finally { hooks.deregister(); }
});
