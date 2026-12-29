import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { avatarForSeed, setCatalog } from '../js/characters/cast.js';
import { streetClothes } from '../js/characters/street-clothes.js';
import { streetOutfit } from '../js/characters/hg-outfits.js';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { streetCollar } = await import('../js/characters/street-collar.js');
const { loadHG } = await import('../js/characters/hg.js');
const { clearPeople } = await import('../js/characters/avatars.js');
const read = file => readFile(new URL('../public/assets/people/' + file, import.meta.url));
const { avatars } = JSON.parse(await read('hg/manifest.json'));

test('street outfits fit both HG banks without changing the base or player wardrobe', async t => {
  t.mock.method(globalThis, 'fetch', async file => new Response(await read(file)));
  t.after(() => clearPeople());
  const outfits = new Set(), cuts = new Set();
  for (const meta of avatars) {
    const outfit = streetOutfit(meta.id);
    assert.ok(outfit, meta.id);
    if (meta.outfit) assert.equal(outfit.source, meta.outfit, meta.id);
    const av = await loadHG('', meta, new THREE.Texture(), true);
    const base = [...av.material.userData.garment];
    const variants = new Set();
    for (let seed=0; seed<100; seed++) {
      const look = {street:true,seed};
      const rows = streetClothes(av,look);
      assert.equal(rows,streetClothes(av,{...look,avatar:av.id,height:av.height}), meta.id);
      if (variants.has(rows)) continue;
      variants.add(rows);
      assert.equal(rows.length,32);
      assert.ok(rows.every(Number.isFinite));
      assert.equal(rows[4],-2);
      assert.equal(rows[7],0);
      assert.ok(rows.slice(5).every(n => n>=0),meta.id);
      for (const extra of [{uid:'player'}, {worn:1}, {role:'police'}, {crowd:'fixed'}, {street:false}])
        assert.equal(streetClothes(av,{...look,...extra}),null);
    }
    assert.equal(variants.size,8);
    assert.equal(new Set([...variants].map(row=>row.slice(16).join())).size,8);
    const rows = [...variants][0];
    outfits.add([rows[5],...rows.slice(8,11),...rows.slice(16,19),...rows.slice(24,28)].join());
    cuts.add(outfit.top);
    assert.deepEqual(av.material.userData.garment,base);
    assert.deepEqual(av.farMaterial.userData.garment,base);
    // Verify the inner shirt split against the actual atlas cells, including LOD2.
    const {uv,feature,position} = av.farGeometry.attributes;
    let lining = false, footwear = false;
    for (let i=0; i<uv.count; i++) {
      const cell = Math.floor(uv.getX(i)*8)+8*Math.floor(uv.getY(i)*4);
      if (feature.getX(i)===0 && cell===rows[11]) lining = true;
      if (feature.getX(i)===1 && position.getY(i)<.09 && [11,19,24,25,26].includes(cell)) footwear = true;
    }
    assert.equal(lining,Boolean(outfit.inner),meta.id);
    assert.ok(footwear,meta.id);
    const skeleton = new THREE.Skeleton(Array.from({length:av.rig.n},()=>new THREE.Bone()));
    const collar = streetCollar(av,rows,skeleton);
    assert.equal(!!collar,['hoodie','vest'].includes(outfit.top));
    if (collar) {
      assert.equal(collar.skeleton,skeleton);
      const {position,skinWeight,skinIndex} = collar.geometry.attributes;
      assert.ok(position.array.every(Number.isFinite));
      assert.ok(skinIndex.array.every(j=>j<av.rig.n));
      for (let i=0; i<position.count; i++)
        assert.ok(Math.abs(skinWeight.getX(i)+skinWeight.getY(i)-1)<1e-6);
      collar.geometry.dispose();
    }
    skeleton.dispose();
  }
  assert.equal(avatars.length,120);
  assert.equal(outfits.size,avatars.length);
  assert.equal(cuts.size,13);
});

test('companions prefer a fresh silhouette and relax the cut before repeating a face', t => {
  t.after(()=>setCatalog([]));
  const models = ['hg_owen','hg_zdenek','hg_radim'].map(id=>({
    id, kind:'adult', hg:true, age:'adult', sex:'m', tone:0,
  }));
  setCatalog(models);
  for (let i=0;i<60;i++) assert.equal(avatarForSeed(i,'m30','cz',['hg_owen']),'hg_radim');
  setCatalog(models.slice(0,2));
  assert.equal(avatarForSeed(55,'m30','cz',['hg_owen']),'hg_zdenek');
});
