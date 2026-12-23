import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const THREE = await import('three');
const { Grass } = await import('../js/grass.js');
const { grassAtlas, grassGeometry } = await import('../js/grass-blades.js');

function lawn() {
  const scene=new THREE.Scene();
  const grass=new Grass(scene,{terrain:{heightAt:()=>224}},{chunkIndex:new Map()});
  // Synthetic paved footpath between two lawns.
  grass.mask.heightAt=(x,z)=>Math.abs(x)<1.5 ? 0 : 17;
  return {scene,grass};
}

test('two instanced draws share one small filtered atlas, with fewer triangles per clump',()=>{
  const texture=grassAtlas();
  assert.equal(texture,grassAtlas());
  assert.equal(texture.generateMipmaps,true);
  assert.ok(texture.image.data.byteLength<=1024*1024);
  const a=texture.image.data;
  let lit=0,empty=0;
  for(let i=3;i<a.length;i+=4) {
    if(a[i]>160)lit++;
    if(!a[i])empty++;
  }
  assert.ok(lit>a.length/20 && empty>a.length/20);
  for(const near of [true,false]){
    const geo=grassGeometry(near);
    assert.ok(geo.index.count/3 <= (near ? 10 : 4));
    assert.ok(geo.attributes.position.count <= (near ? 24 : 8));
    for(const attr of Object.values(geo.attributes))assert.ok(attr.array.every(Number.isFinite));
    geo.dispose();
  }
  const {scene,grass}=lawn();
  grass._start(0,0);
  grass._fill(Infinity);
  grass.follow({x:0,z:0,y:225},1/60);
  assert.equal(scene.children.length,2);
  for(const m of scene.children){
    assert.ok(m.isInstancedMesh);
    assert.equal(m.material.map,texture);
    assert.equal(m.material.transparent,false);
    assert.ok(m.material.alphaTest>0);
    for(let i=0;i<m.count;i++)assert.ok(Math.abs(m.instanceMatrix.array[16*i+12])>=1.5);
  }
  grass.setEnabled(false);
  assert.equal(scene.children.length,0);
});

test('high flight skips all grass work, returning to the eye preserves the existing rings',()=>{
  const {scene,grass}=lawn();
  const high={x:20,z:18,y:400},low={x:20,z:18,y:225};
  grass.follow(high,.016);
  assert.equal(scene.children.length,0);
  assert.equal(grass._at,null);
  grass.follow(low,.016);
  grass._fill(Infinity);
  const ring=scene.children[0];
  assert.ok(ring.visible);
  grass.follow(high,.016);
  assert.ok(scene.children.every(mesh=>!mesh.visible));
  grass.follow(low,.016);
  assert.equal(scene.children[0],ring);
  assert.ok(scene.children.every(mesh=>mesh.visible));
  grass.setEnabled(false);
  grass.follow(low,.016);
  assert.equal(scene.children.length,0);
});

test('reusing overlap preserves exact transforms across both ends of the buffer',()=>{
  const moving=lawn().grass;
  let reads=0;
  const mask=moving.mask.heightAt;
  moving.mask.heightAt=(...args)=>{reads++;return mask(...args);};
  moving._start(0,0);
  moving._fill(Infinity);
  const baseline=reads;
  for(const [x,z] of [[13,1],[-1,-5],[6,-19]]) {
    reads=0;
    moving._start(x,z);
    moving._fill(Infinity);
    assert.ok(reads<baseline*.41);
    const fresh=lawn().grass;
    fresh._start(x,z);
    fresh._fill(Infinity);
    for(let i=0;i<2;i++) {
      const expected=fresh.layers[i],actual=moving.layers[i];
      assert.equal(actual.full,expected.full);
      assert.equal(actual.inner,expected.inner);
      for(const field of ['instanceColor','instanceMatrix']){
        const attr=actual.mesh[field], end=actual.full*attr.itemSize;
        assert.deepEqual(attr.array.subarray(0,end),expected.mesh[field].array.subarray(0,end));
      }
    }
    fresh.setEnabled(false);
  }
  moving.invalidate();
  moving.mask.heightAt=()=>0;
  moving._start(12,-19);
  moving._fill(Infinity);
  assert.ok(moving.layers.every(l=>l.full===0));
  moving.setEnabled(false);
});
