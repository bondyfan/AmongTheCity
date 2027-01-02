import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const { MobileViewCache } = await import('../js/webgpu/mobile-view-cache.js');
const { ResourceCache } = await import('../js/webgpu/geometry.js');
const { BufferGeometry, Texture } = await import('three');

function fixture() {
  const views=new MobileViewCache(),cache=new ResourceCache(),freed=[];
  function mesh(size=500000) {
    const source=new BufferGeometry();
    cache.get(source).vertices={size,destroy:()=>freed.push(source)};
    return source;
  }
  function photo(partial=false) {
    const source=new Texture();
    const entry=cache.get(source);
    entry.texture={width:1024,height:1024,destroy:()=>freed.push(source)};
    if(partial)entry.partial={y:32};
    return source;
  }
  function draw(count,x,opening=true,inCar=false) {
    for(let i=0;i<count;i++){
      cache.advance();
      views.advance(cache,{camera:{position:{x,z:0}},opening,player:{inCar}});
    }
  }
  return {cache,freed,mesh,photo,draw,views};
}

test('a covered cut can release the very last view while keeping shared bindings',()=>{
  const {cache,freed,mesh,photo,views}=fixture();
  const apartment=mesh(),sign=photo(),shared=mesh(),atlas=photo(),light=photo(),loading=photo(true);
  views.retire(cache,cache.frame+1,new Set([shared,atlas,cache.get(light).texture]));
  assert.deepEqual(freed,[apartment,sign]);
  for(const key of [shared,atlas,light,loading])assert.ok(cache.items.has(key));
});

test('a hard cut retires stale large GPU copies but keeps shared or incomplete uploads',()=>{
  const {cache,freed,mesh,photo,draw}=fixture();
  const old=mesh(),large=photo(),small=mesh(512),shared=mesh(),loading=photo(true);
  draw(2,0);
  draw(8,360);
  assert.deepEqual(freed,[]);
  cache.get(shared);
  draw(1,360);
  assert.deepEqual(freed,[old,large]);
  for(const key of [small,shared,loading])assert.ok(cache.items.has(key));
  assert.equal(cache.get(old).vertices,undefined);
  old.dispose();
  assert.equal(freed.length,2);
});

test('a middle video cut frees cold entries before allocating the next view',t=>{
  const prev=globalThis.document;
  globalThis.document={querySelector:()=>({dataset:{shot:'montage-1'}})};
  t.after(()=>{globalThis.document=prev;});
  const {cache,freed,mesh,photo,draw}=fixture();
  const cold=mesh(), photoMap=photo(), partial=photo(true);
  draw(24,240);
  cache.get(photoMap);
  draw(29,240);
  draw(1,1380);
  assert.deepEqual(freed,[cold]);
  cache.get(photoMap);
  draw(8,1380);
  for (const texture of [partial,photoMap]) assert.ok(cache.items.has(texture));
});

test('a short second video can cut straight from the window to the first live square frame',t=>{
  const prev=globalThis.document, dataset={shot:'window'};
  globalThis.document={querySelector:()=>({dataset})};
  t.after(()=>{globalThis.document=prev;});
  const {cache,freed,mesh,photo,draw}=fixture();
  const old=photo(), shared=mesh(), partial=photo(true), small=mesh(256);
  draw(45,361);
  dataset.shot='montage-1';
  draw(4,361);
  cache.get(shared);
  assert.deepEqual(freed,[]);
  dataset.shot='palac';
  draw(1,990);
  assert.deepEqual(freed,[old]);
  const square=photo();
  cache.get(shared);
  draw(8,990);
  assert.deepEqual(freed,[old]);
  for (const source of [square,shared,partial,small]) assert.ok(cache.items.has(source));
});

test('successive locations under the middle video retire separately after eight frames',t=>{
  const prev=globalThis.document;
  globalThis.document={querySelector:()=>({dataset:{shot:'montage-1'}})};
  t.after(()=>{globalThis.document=prev;});
  const {cache,freed,mesh,photo,draw}=fixture();
  const old=mesh();
  draw(1,0);
  draw(9,480);
  const junction=mesh(), shared=photo(), partial=photo(true);
  assert.deepEqual(freed,[old]);
  draw(8,1400);
  cache.get(shared);
  const avenue=mesh();
  draw(1,1400);
  assert.deepEqual(freed,[old,junction]);
  draw(10,1430);
  assert.ok(cache.items.has(avenue));
  draw(1,920);
  cache.get(shared);
  draw(8,920);
  assert.deepEqual(freed,[old,junction,avenue]);
  for (const texture of [shared,partial]) assert.ok(cache.items.has(texture));
});

test('station rehearsals under the first and last videos stay available',t=>{
  const prev=globalThis.document;
  t.after(()=>{globalThis.document=prev;});
  for (const shot of ['montage-0','montage-2']) {
    globalThis.document={querySelector:()=>({dataset:{shot}})};
    const {mesh,draw,freed}=fixture();
    mesh();
    draw(1,0);
    draw(14,480);
    draw(14,0);
    assert.deepEqual(freed,[]);
  }
});

test('a skip cancels pending retirement, preserving prepared assets for the first drive',()=>{
  const {freed,mesh,draw}=fixture();
  mesh();
  draw(1,0);
  draw(4,600);
  draw(1,0,false);
  draw(9,0,false,true);
  mesh();
  draw(40,800,false,true);
  assert.deepEqual(freed,[]);
});
