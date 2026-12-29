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
  return {cache,freed,mesh,photo,draw};
}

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

test('only the first move under the second montage releases the preceding set',t=>{
  const prev=globalThis.document;
  globalThis.document={querySelector:()=>({dataset:{shot:'montage-1'}})};
  t.after(()=>{globalThis.document=prev;});
  const {freed,mesh,draw}=fixture();
  const old=mesh();
  draw(1,0);
  draw(1,480);
  mesh();
  draw(7,800);
  assert.deepEqual(freed,[]);
  draw(12,0);
  assert.deepEqual(freed,[old]);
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
