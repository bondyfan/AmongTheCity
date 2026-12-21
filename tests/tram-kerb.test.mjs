import test from 'node:test';
import assert from 'node:assert/strict';
import {tramKerb} from '../js/tram-kerb.js';
import {computeVerge,kerbSpec,vergeAt} from '../js/streets.js';

const x=-95760,z=-5640;
const key=(a,b)=>Math.floor(a/120)+','+Math.floor(b/120);
const main={d:1,t:'residential',_len:60,w:6,p:[[x+5,z+15],[x+65,z+15]]};
function city(rail){
  const h={o:[[x+6,z+30],[x+18,z+30],[x+18,z+40],[x+6,z+40]]};
  return {chunkIndex:new Map([[key(x,z),{roads:[main],rails:[rail],buildings:[h]}]])};
}

test('only an embedded Prague rail may interrupt a pavement',()=>{
  const r={t:'tram',p:[[x+15,z+12],[x+16,z+26]]};
  const clip=o=>tramKerb(city(o),main,x+16,z+18,0,1,1.7,1.25);
  assert.equal(clip(r),0);
  assert.equal(clip({...r,p:[...r.p].reverse()}),0);
  for(const item of [{br:1},{tun:1},{l:-1},{t:'rail'}])assert.equal(clip({...r,...item}),1.7);
  assert.equal(tramKerb(city(r),main,1320,-600,0,1,1.7,1.25),1.7);
  assert.equal(clip({t:'tram',p:[[x+8,z+15],[x+24,z+15]]}),1.7);
  assert.ok(Math.abs(clip({t:'tram',p:[[x+8,z+20.5],[x+24,z+20.5]]})-1.08)<1e-6);
});

test('corner fallback cannot restore a kerb cut for a curved tram track',()=>{
  const c=city({t:'tram',p:[[x+25,z+19],[x+28,z+18.5],[x+32,z+15]]});
  const road={...main};
  computeVerge(c,road);
  assert.equal(vergeAt(road,22,0).w,0);
  assert.ok(vergeAt(road,22,1).w>1);
  const pc={k:true,p:[x+27,z+18,0,1,0,0,22,0,x+40,z+18,0,1,0,0,35,0]};
  kerbSpec({_edge:[pc],_legs:[{r:road}]},c);
  assert.equal(pc.w[0],0);
  assert.ok(pc.w[1]>1);
});
