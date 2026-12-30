import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { streetClothes } from '../js/characters/street-clothes.js';
import { avatarForSeed, setCatalog } from '../js/characters/cast.js';
import { fitSurface, readActivewear } from '../js/webgpu/activewear.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { loadHG }=await import('../js/characters/hg.js');
const { clearPeople }=await import('../js/characters/avatars.js');
const { motionTemplate }=await import('../js/characters/hg-motion.js');
const read=file=>readFile(new URL('../public/assets/people/'+file,import.meta.url));
const {avatars}=JSON.parse(await read('hg/manifest.json'));
async function unpack(file) {
  const raw=gunzipSync(await read(file));
  return raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);
}

function options(meta) {
  const av={id:meta.id,meta,material:{userData:{garment:Array(32).fill(0)}}};
  return Array.from({length:96},(_,seed)=>streetClothes(av,{street:true,seed})?.activewear);
}
const fits=avatars.filter(meta=>options(meta).some(Boolean));

test('activewear is optional and limited to the fitted adult street walkers',()=>{
  assert.equal(fits.length,10);
  for (const meta of fits) {
    assert.equal(meta.sex,'f');
    assert.ok(meta.ageYears>=18 && meta.kind==='adult');
    const variants=options(meta);
    assert.ok(variants.includes(undefined));
    const kits=new Set(variants.filter(Boolean));
    assert.equal(kits.size,5);
    assert.deepEqual([...new Set([...kits].map(k=>k.rows[9]))].sort(),[7,8]);
    for (const override of [{kind:'child'},{ageYears:17},{sex:'m'}])
      assert.equal(options({...meta,...override}).some(Boolean),false);
  }
});

test('city seeds keep the same fitted outfit when promoted from the crowd',t=>{
  setCatalog(avatars);
  t.after(()=>setCatalog([]));
  const people=new Map(avatars.map(meta=>[meta.id,{
    id:meta.id,meta,material:{userData:{garment:Array(32).fill(0)}},
  }]));
  const lengths=new Set();
  for (let seed=0;seed<4000;seed++) {
    const av=people.get(avatarForSeed(seed,'f30','cz'));
    if (!av) continue;
    const look={street:true,seed,archetype:'f30'};
    const kit=streetClothes(av,look)?.activewear;
    if (!kit) continue;
    lengths.add(kit.rows[9]);
    assert.equal(streetClothes(av,{...look,avatar:av.id,height:av.meta.height}).activewear,kit);
    for (const extra of [{role:'medic'},{uid:'player'},{worn:1},{crowd:'fixed'},{street:false}])
      assert.equal(streetClothes(av,{...look,...extra}),null);
  }
  assert.deepEqual([...lengths].sort(),[7,8]);
});

test('all fitted LODs preserve live heads and weights, with their own distant indices',async t=>{
  t.mock.method(globalThis,'fetch',async file=>new Response(await read(file)));
  t.after(clearPeople);
  for (const meta of fits) {
    const av=await loadHG('',meta,new T.Texture(),false);
    av.hiUsers=1;
    av.selectDetail(1,av.geometry);
    await av.detailWait;
    await av.streetWait;
    const data=await unpack(av.activewearUrl);
    const bank=readActivewear(data);
    const seed=options(meta).findIndex(Boolean);
    const kit=streetClothes(av,{street:true,seed}).activewear;
    assert.equal(kit.url,av.activewearUrl);
    const motion=motionTemplate(av.nearGeometry,await unpack('hg-motion/'+meta.id+'.bin'));
    for (const [level,base] of [[0,av.nearGeometry],[0,motion.geometry],[1,av.streetGeometry],[2,av.farGeometry]]) {
      const part=bank[level], g=fitSurface(base,part,kit);
      assert.equal(g.userData.activewear,true,meta.id);
      assert.equal(base.userData.activewear,undefined);
      const a=g.attributes, old=base.attributes;
      assert.ok(a.position.array.every(Number.isFinite));
      assert.ok(g.index.array.every(i=>i<a.position.count));
      assert.ok(part.keep.some(i=>old.feature.getX(i)>=2));
      for (let j=0;j<part.keep.length;j++) {
        const i=part.keep[j];
        assert.equal(a.position.getX(j),old.position.getX(i));
        assert.equal(a.position.getY(j),old.position.getY(i));
        assert.equal(a.position.getZ(j),old.position.getZ(i));
        assert.equal(a.skinIndex.getX(j),old.skinIndex.getX(i));
      }
      assert.ok(a.feature.array.subarray(part.keep.length).every(x=>x===-5));
      assert.equal(!!g.userData.crowdIndex,level===2);
      if (level===2) {
        assert.ok(part.distant.length<g.index.count);
        assert.ok(part.distant.some(i=>i>=part.keep.length));
      }
    }
    assert.equal(fitSurface(av.farGeometry,bank[0]),av.farGeometry);
    assert.throws(()=>readActivewear(data.slice(0,40)));
    motion.geometry.dispose();
    av.disposeDetail();
    av.disposeStreet();
  }
});
