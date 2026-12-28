import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { TYPES, seasonTable } from '../js/webgpu/crops/calendar.js';
import { model, tuft, wildCentres } from '../js/webgpu/crops/plants.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { roots }=await import('../js/webgpu/crops/stands.js');

const terrain={heightAt:(x,z)=>.02*x-.05*z};
function flowers(tier,atlas){
  // Four detailed patches and one distant patch cover the same 10 m square.
  const positions=new Map();
  for(const i of tier===2?[-1]:[-2,-1])for(const j of tier===2?[0]:[0,1]){
    const data=new Map(roots(i,j,tier,atlas,terrain)).get('wild'+tier)??[];
    for(let k=0;k<data.length;k+=8){
      const [x,,z,vigor,,,id,lod]=data.subarray(k,k+8);
      assert.equal(atlas.read(x,z)&255,id);
      assert(Math.fround(vigor*43)%1<atlas.table[id*16+11]);
      assert.equal(Math.floor(lod),tier);
      const key=data.subarray(k,k+7).join(',');
      assert(!positions.has(key),'duplicate wildflower at a patch boundary');
      positions.set(key,lod-tier);
    }
  }
  return positions;
}

test('wild poppies stay rooted through both changes of detail in all three grains',()=>{
  for(const kind of [1,2,3])for(const angle of [0,63,128,203]){
    const tag=(84<<16)|(angle<<8)|(kind<<3)|4;
    const atlas={table:seasonTable(165),read:(x,z)=>x<-.65 && Math.abs(z-4)>1?tag:0};
    const [near,mid,far]=[0,1,2].map(t=>flowers(t,atlas));
    assert(far.size>15);
    assert.deepEqual(new Set(near.keys()),new Set(mid.keys()));
    assert.deepEqual(new Set(mid.keys()),new Set(far.keys()));
    for(const [key,cutoff] of far){
      const swap=.68+.32*Math.sqrt(Math.max(0,(cutoff-.44)/.56));
      assert(Math.abs(swap-mid.get(key))<.0002);
      // The far flower starts before the middle cup shrinks, even on Low.
      assert(.78*swap>.53 && .85*mid.get(key)>.78*swap);
      assert(.67*52*cutoff>10*swap);
    }
  }
});

test('an unloaded neighbouring cell cannot seed a stripe along the mask seam',()=>{
  const tag=521228,table=seasonTable(165);
  const loaded=flowers(2,{table,read:()=>tag});
  assert(loaded.size>0);
  const cold={table,read:(x,z)=>x>=0||z<0?0:tag};
  assert.deepEqual(flowers(2,cold),loaded);
});

test('bloom thins in place, never on stubble, in winter or in other crops',()=>{
  const plot=(kind,day)=>({read:()=> (71<<16)|(kind<<3)|4,table:seasonTable(day)});
  const all=flowers(2,plot(1,165)),late=flowers(2,plot(1,187));
  assert(late.size>0 && late.size<all.size);
  for(const key of late.keys())assert(all.has(key));
  for(const tier of [0,1,2]){
    for(const day of [12,104,232])assert.equal(flowers(tier,plot(1,day)).size,0);
    for(let kind=4;kind<TYPES;kind++)assert.equal(flowers(tier,plot(kind,165)).size,0);
  }
});

test('each distant wildflower uses four triangles centred on the two actual cups',()=>{
  const m=tuft('wild');
  assert.equal(m.triangles.length,12);
  assert.equal(m.vertices.length,80);
  for(const i of m.triangles){
    const k=i*10;
    assert.equal(m.vertices[k+3],6);
    assert.deepEqual(m.vertices.slice(k,k+3),wildCentres[i>>2]);
    assert.equal(Math.hypot(m.vertices[k+8],m.vertices[k+9]),1);
  }
  for(const near of [true,false]){
    const v=model('wild',near).vertices;
    for(let i=0;i<v.length;i+=10){
      if(v[i+3]!==6 && v[i+3]!==9)continue;
      const [x,y,z]=wildCentres[Number(v[i+1]<.91)];
      assert(Math.hypot(v[i]-x,v[i+1]-y,v[i+2]-z)<.1);
    }
  }
});
