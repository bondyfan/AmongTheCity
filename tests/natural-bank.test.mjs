import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {buildChunkMeshes,makeMaterials,waterLevelAt}=await import('../js/meshes.js');
const {loadCity}=await import('../js/geo.js');
const {BankContact}=await import('../js/water/bank-contact.js');
const {pond}=await import('../js/water/wetland-sites.js');
const {decode}=await import('../js/geomcodec.js');
const {chunkSpec}=await import('../js/chunkspec.js');
const {makeWorkerState,buildChunkPayload}=await import('../js/meshworker.js');
const {Terrain}=await import('../js/terrain.js');
const {Waters}=await import('../js/boating/waters.js');

const rect=(x,z,u,v)=>[[x,z],[u,z],[u,v],[x,v]];
async function build(water,worker=false,lod='full') {
  const data={buildings:[],trees:[],roads:[],rails:[],water,green:[],paved:[],waterways:[],pois:[]};
  const city=await loadCity('data:application/json,'+encodeURIComponent(JSON.stringify(data)));
  const terrain=new Terrain(4800,20);
  for(const key of ['0,0','1,0']) terrain.grids.set(key,new Int16Array(terrain.n**2).fill(2300));
  const mats=makeMaterials(),built=new Map();
  Object.assign(mats,{terrain,trees:false,facades:false,canopy:null,ground:null});
  const world={terrain,city,built,mats};
  world.wetlandBank=world.naturalBanks=new BankContact(world);
  for(const cx of [39,40]) {
    const key=cx+',0';
    if(!city.chunkIndex.has(key)) continue;
    if(worker) {
      const {spec,transfer}=chunkSpec(world,cx,0,lod);
      const out=buildChunkPayload(makeWorkerState(),structuredClone(spec,{transfer}));
      built.set(key,decode(out.payload,mats));
    } else built.set(key,buildChunkMeshes(city,cx,0,mats,lod));
  }
  return world;
}

test('Bohdaneč is a broad, intricately indented lake. A narrow reach still rejects pond plants',()=>{
  const data=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/-2_-2.atc',import.meta.url))));
  const lake=data.water.find(w=>w.o.some(([x,z])=>x===-6637.8 && z===-7285.4));
  assert.ok(lake && pond(lake));
  assert.equal(pond({o:[[0,0],[900,0],[901,25],[350,27],[0,25]]}),false);
});

test('both detail tiers incline towards open water without vertical soil at a tile cut',async()=>{
  for(const tier of ['full','shell']) {
    const world=await build([{o:rect(4713,20,4892,94)}],false,tier);
    const bank=world.naturalBanks;
    const edge=waterLevelAt(world.city.chunkIndex.get('39,0').water[0],4800,20,world.terrain);
    const toes=[];
    for(let i=0;i<101;i++) {
      const x=4790+i*.2;
      let y=bank.heightAt(x,20),run=0;
      assert.ok(y>edge+.36 && y<edge+.55);
      while(y>edge) {
        run+=.05;
        const next=bank.heightAt(x,20+run);
        assert.ok(Number.isFinite(next) && next<y && next>y-.1);
        y=next;
      }
      toes.push(run);
    }
    assert.ok(Math.max(...toes)-Math.min(...toes)>.27);
    assert.ok(Math.min(...toes)>.4);
    assert.equal(bank.heightAt(4800,42),-Infinity);
    for(const group of world.built.values()) {
      const mesh=group.children.find(m=>m.userData.naturalBanks);
      const ranges=mesh.userData.naturalBanks;
      for(let j=0;j<ranges.length;j+=2) for(let k=ranges[j];k<ranges[j+1];k++)
        assert.ok(mesh.geometry.attributes.normal.getY(k)>.1);
    }
  }
});

test('island slopes face outward, use worker geometry for contact, and stop on eviction',async()=>{
  const shape={o:rect(4702,13,4888,96).reverse(),i:[rect(4774,39,4827,72)]};
  const sync=await build([shape]),world=await build([shape],true);
  const shore=world.wetlandBank,waters=new Waters(world,null);
  const w=waters.at(4800,38.8),top=waters.level(w,4800,38.8);
  assert.ok(w && shore.dryAt(4800,38.8,top));
  assert.equal(waters.clear(4800,38.8,w),false);
  assert.ok(waters.clear(4800,33,w));
  for(let i=0;i<34;i++) {
    const x=4797.64+i*.15,z=38.82;
    assert.ok(Math.abs(shore.heightAt(x,z)-sync.wetlandBank.heightAt(x,z))<.01);
  }
  assert.equal(shore.heightAt(4800,50),-Infinity);
  world.built.clear();
  assert.equal(shore.heightAt(4800,38.8),-Infinity);
});

test('a narrow inlet keeps an open centre and engineered basins keep their retaining wall',async()=>{
  const world=await build([{o:rect(4720,36,4881,38)},{o:rect(4750,62,4860,91),t:'basin'}]);
  assert.ok(Number.isFinite(world.wetlandBank.heightAt(4801,36.3)));
  assert.equal(world.wetlandBank.heightAt(4801,37),-Infinity);
  assert.equal(world.wetlandBank.heightAt(4801,62.24),-Infinity);
});
