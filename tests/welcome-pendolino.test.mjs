import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { consist } from '../js/railfleet/fleet.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const path = new URL('../js/welcome/film/arrival/train/681.bin',import.meta.url);
const bytes = readFileSync(path);
const rail = u=>[u,0,0];
const deferred = Promise.withResolvers();
const originalFetch = globalThis.fetch;
let requests = 0;
globalThis.fetch = url=>{
  assert.equal(url.href,path.href);
  requests++;
  return deferred.promise;
};
globalThis.window = {};
const {preload,preparedCar,readCar} = await import('../js/welcome/film/arrival/train/asset.js');
delete globalThis.window;
globalThis.fetch = originalFetch;
const {pendolino} = await import('../js/welcome/film/arrival/pendolino.js');

test('one preload, synchronous placement, no late swap on cut or after disposal', async ()=>{
  assert.equal(requests,1);
  const root = new T.Group();
  const early = pendolino(root), late = pendolino(root), skipped = pendolino(root);
  const model = car=>car.train.getObjectByName('681-blender');
  assert.equal(early.place(rail,78,-6.32,false),undefined);
  late.place(rail,79,3.3-6.32,false);
  skipped.dispose();
  assert.ok(!model(early) && !model(late));
  assert.ok(late.train.getObjectByName('shell').visible);
  deferred.resolve(new Response(bytes));
  await preload;
  assert.ok(preparedCar());
  early.place(rail,78,-4,false);
  assert.ok(model(early));
  for (const t of [-1,0,-6.32]) {
    late.place(rail,81,t,false);
    skipped.place(rail,81,t,false);
    assert.ok(!model(late) && !model(skipped));
  }
  assert.ok(late.train.getObjectByName('shell').visible);
  assert.ok(!early.train.getObjectByName('shell').visible);
  early.dispose();
  late.dispose();
  assert.equal(root.children.length,0);
});

test('export fits the 681 envelope, retains curvature, indexed normals and UVs', async ()=>{
  const {body,glass,window,symbol,serial} = await readCar(new Response(bytes));
  assert.ok(bytes.length<256*1024);
  for (const {attributes:a,index} of [body,glass,window,symbol,serial]) {
    assert.equal(a.position.count,a.normal.count);
    assert.ok(index.array instanceof Uint16Array);
    assert.ok(index.array.every(i=>i<a.position.count));
    assert.ok(a.position.array.every(Number.isFinite));
    assert.ok(a.normal.normalized);
  }
  assert.ok(glass.attributes.cfx && body.attributes.cpbr && window.attributes.cpbr);
  assert.ok(symbol.attributes.uv.array.every(v=>v>=0 && v<=1));
  assert.ok(serial.attributes.uv.array.every(v=>v>=0 && v<=1));
  const box = new T.Box3().setFromBufferAttribute(body.attributes.position);
  const [spec] = consist('pendolino');
  assert.ok(box.min.x>spec.back && box.max.x<=spec.front && box.max.x>spec.front-.04);
  assert.ok(Math.abs(box.max.y-3.14)<.001 && box.min.y>-spec.rise);
  assert.ok(Math.abs(box.max.z-spec.width/2)<.06);
  const {position,normal} = glass.attributes;
  const lateral = new Set();
  for (let i=0;i<position.count;i++) {
    assert.ok(normal.getX(i)>0 && normal.getY(i)>.6);
    lateral.add(normal.getZ(i));
  }
  assert.ok(lateral.size>20);
});

test('a malformed or missing export cannot take down the stock train', async ()=>{
  await assert.rejects(readCar(new Response('',{status:404})),/HTTP 404/);
  await assert.rejects(readCar(new Response(gzipSync('invalid car'))),/Expected P681/);
  await assert.rejects(readCar(new Response(bytes.subarray(0,200))));
});

test('one fitted cab per seven railfleet cars, original bogies, doors, driver and independent cleanup', async ()=>{
  await preload;
  const root = new T.Group(), a = pendolino(root), b = pendolino(root);
  a.place(rail,83,0,false);
  const cab = a.train.children[0], model = cab.getObjectByName('681-blender');
  const set = consist('pendolino');
  assert.deepEqual(a.train.children.map(c=>c.name),set.map(s=>s.family+' '+s.type));
  assert.equal(a.train.getObjectsByProperty('name','681-blender').length,1);
  assert.equal(model.parent,cab.getObjectByName('strojvedoucí').parent);
  assert.equal(cab.getObjectsByProperty('name','door').length,2);
  assert.ok(cab.getObjectByName('saloon').visible);
  assert.ok(!cab.getObjectByName('shadow').visible && !cab.getObjectByName('lamps').visible);
  let u = 83;
  for (const s of set) {
    const car = a.train.children[s.index];
    assert.ok(Math.abs(car.position.x-(u-s.front+s.mid))<1e-6);
    u -= s.pitch;
  }
  assert.ok(Math.abs(83-u-185.3)<1e-6);
  const resources = new Set(model.children.flatMap(m=>[m.geometry,m.material]));
  const counts = new Map();
  for (const r of resources) r.addEventListener('dispose',()=>counts.set(r,(counts.get(r)??0)+1));
  const second = b.train.getObjectByName('681-body');
  assert.notEqual(second.geometry,model.getObjectByName('681-body').geometry);
  assert.equal(second.geometry.attributes.position,model.getObjectByName('681-body').geometry.attributes.position);
  a.dispose();
  a.dispose();
  assert.ok([...resources].every(r=>counts.get(r)===1));
  assert.equal(root.children.length,1);
  b.place(rail,80,0,false);
  assert.ok(second.parent.visible);
  b.dispose();
  assert.equal(root.children.length,0);
});
