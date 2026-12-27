import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { GroundContact } from '../js/ground-contact.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { buildChunkMeshes, makeMaterials }=await import('../js/meshes.js');
const { SURF }=await import('../js/surfaces.js');
const { indexJunctions }=await import('../js/geo.js');

// Two short pieces meet at the gate. The overlapping caps and the deck
// must have the same finish even when the lane wear would flag a fence.
test('a concrete drive reads as one slab on both sides of a gate',()=>{
  const roads=[];
  for (const [t,s,z] of [['service','concrete',20],['primary','concrete',50],['service','asphalt',80]]) {
    for (const [a,b] of [[15,29],[29,36]])
      roads.push({t,s,d:1,w:4.8,_home:'0,0',_id:roads.length+1,p:[[a,z],[b,z]]});
  }
  indexJunctions(roads);
  const cell={roads,buildings:[],green:[],water:[],paved:[],trees:[],rails:[]};
  const city={tile:4800,chunkIndex:new Map([['0,0',cell]])};
  const terrain={res:20,ready:()=>true,heightAt:()=>220};
  const mats=Object.assign(makeMaterials(),{terrain,facades:false,trees:false,lamps:false});
  const group=buildChunkMeshes(city,0,0,mats,'roads');
  const world={terrain,built:new Map([['0,0',group]])};
  const probe=new GroundContact(true);
  for(const z of [20,50,80]){
    probe.prepare(world,29,z,0);
    let wear=false;
    for(let i=0;i<100;i++) for(const side of [-1.85,0,1.85]) {
      const p={};
      probe.read(p,world,{y:220},24+i/10,z+side,{road:true,y:220});
      assert.equal(p.id,z===80 ? SURF.asphalt : SURF.concrete);
      if(z!==80) assert.equal(p.v,0);
      wear ||= p.v>.01;
    }
    assert.equal(wear,z===80);
  }
});
