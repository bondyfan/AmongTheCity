import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import { SLOT } from '../js/characters/skeletonmap.js';
import { mix32 } from '../js/characters/cast.js';
import { streetClothes } from '../js/characters/street-clothes.js';
import { streetOutfit } from '../js/characters/hg-outfits.js';

const {avatars}=JSON.parse(await readFile(new URL('../public/assets/people/hg/manifest.json',import.meta.url)));
const seeds=Array.from({length:8},(_,slot)=>{
  let seed=1;
  while (mix32(seed,0x73686972)%8!==slot) seed++;
  return seed;
});

test('street HG outfits pair the original rig with a stable winter variant, including summer sport kits',()=>{
  const families=new Set(), summer=new Set(), palette=new Set(), hats=new Set();
  const outfits=new Map();
  let women=0, kits=0;
  for(const meta of avatars){
    const base=Array(32).fill(0);
    base.splice(0,4,.9,1.42,.17,.48);
    const av={id:meta.id,meta,material:{userData:{garment:base}},activewearUrl:meta.id+'.bin'};
    if(meta.sex==='f')women++;
    for(const seed of seeds){
      const look={street:true,seed};
      const hot=streetClothes(av,look);
      const signature=[hot[5],...hot.slice(8,11),...hot.slice(16,19),...hot.slice(24,28)].join();
      assert.ok(!outfits.has(signature),`${meta.id} repeats ${outfits.get(signature)}`);
      outfits.set(signature,meta.id);
      const cold=hot.winter;
      assert.equal(cold,streetClothes(av,look).winter);
      if(meta.sex!=='f') {assert.equal(cold,undefined);continue;}
      assert.ok(cold instanceof Float32Array && cold.length===32);
      assert.ok(cold.every(Number.isFinite));
      assert.equal(cold[4],-2);
      assert.ok(cold[8]>=20 && cold[8]<=25);
      assert.deepEqual(cold.slice(0,4),hot.slice(0,4));
      assert.equal(cold[11],hot[11]);
      assert.equal(cold.activewear,undefined);
      if(hot.activewear)kits++;
      const src=streetOutfit(meta.id).source;
      if(src==='Dress') assert.ok(cold[9]>=10 && cold[9]<=12);
      if(src==='Springtime')assert.equal(cold[9],5);
      if(src==='BBQ_Barbara' || src==='Office_Excursion')assert.equal(cold[9],7);
      families.add(cold[8]);summer.add(hot[5]);hats.add(cold.hat);
      palette.add(cold.slice(16,19).join());
    }
    assert.equal(base[4],0);
    for(const props of [{role:'police'},{uid:'player'},{worn:1},{crowd:'fixed'}]){
      assert.equal(streetClothes(av,{street:true,seed:1,...props}),null);
    }
  }
  assert.equal(women,60);
  assert.equal(outfits.size,avatars.length*seeds.length);
  assert.equal(kits,50);
  assert.equal(families.size,6);
  assert.equal(hats.size,2);
  assert.equal(palette.size,18);
  for(const print of [8,9,10,11])assert.ok(summer.has(print));
});

test('three winter collars follow the neck and chest and keep a distinct silhouette',async()=>{
  register(new URL('./three-alias.mjs',import.meta.url));
  const THREE=await import('three');
  const {streetCollar}=await import('../js/characters/street-collar.js');
  const skeleton=new THREE.Skeleton([new THREE.Bone(),new THREE.Bone()]);
  const slotBone={[SLOT.chest]:0,[SLOT.neck]:1};
  const av={id:'hg_kamila',rig:{slotBone,worldP:[0,1.2,0,0,1.45,0]}};
  const rows=new Float32Array(32).fill(.25);
  rows.set([.9,1.42,.17,.48,-2]);
  rows[8]=23;
  const widths=new Set();
  for(const style of [0,1,2]){
    rows[6]=style;
    const wrap=streetCollar(av,rows,skeleton,true);
    const {position,skinWeight,skinIndex}=wrap.geometry.attributes;
    assert.equal(wrap.skeleton,skeleton);
    assert.ok(position.array.every(Number.isFinite));
    widths.add(Math.max(...Array.from({length:position.count},(_,i)=>position.getX(i))));
    for(let i=0;i<position.count;i++){
      assert.equal(skinIndex.getX(i),1);
      assert.equal(skinIndex.getY(i),0);
      assert.ok(Math.abs(skinWeight.getX(i)+skinWeight.getY(i)-1)<1e-6);
    }
    wrap.geometry.dispose();
  }
  skeleton.dispose();
  assert.equal(widths.size,3);
});

test('summer cuts match HG surfaces and keep the winter wardrobe independent',()=>{
  const styles=new Set(), shellOwners=new Set(), cropOwners=new Set();
  for(const meta of avatars){
    const av={id:meta.id,meta,material:{userData:{garment:Array(32).fill(0)}},activewearUrl:meta.id+'.bin'};
    const source=streetOutfit(meta.id).source;
    for (const [slot,seed] of seeds.entries()) {
      const base=streetClothes(av,{street:true,seed});
      const kit=base.activewear;
      const rows=kit?.rows??base;
      const cut=rows[6];
      if (meta.sex!=='f'||slot===0) assert.equal(cut,0);
      if (base.winter) assert.ok(base.winter[6]<=2 && base.winter[27]<3);
      if (cut===0) continue;
      assert.equal(meta.kind,'adult');
      if (kit || meta.ageYears!=null) assert.ok(meta.ageYears>=18);
      assert.ok(rows.every(Number.isFinite));
      styles.add(cut);
      if (cut<=44) {
        assert.equal(source,'Dress');
        assert.equal(rows[9]===9,meta.id==='hg_tara');
      }
      else if (cut<=46) assert.equal(source,'Springtime');
      else if (cut<=49) {
        assert.ok(['Office_Excursion','BBQ_Barbara'].includes(source));
        assert.equal(rows[27],cut-44);
      } else {
        assert.ok(kit);
        assert.ok(rows[8]===13||rows[8]===14);
        cropOwners.add(meta.id);
        if (kit.hem) {
          shellOwners.add(meta.id);
          assert.equal(rows[11],32);
        }
        assert.equal(rows[27]>=3,rows[9]===8);
      }
    }
  }
  assert.deepEqual([...styles].sort(),[41,42,43,44,45,46,47,48,49,51,52,53,54]);
  assert.equal(shellOwners.size,4);
  assert.equal(cropOwners.size,10);
});
