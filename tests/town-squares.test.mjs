import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { surveySquares, inSquare } from '../js/town-squares.js';
import { _setRegionForTest } from '../js/regions.js';
register(new URL('./three-alias.mjs', import.meta.url));
const {landmarkOf, landmarkSolids, LandmarkBatch}=await import('../js/landmarks.js');
const {sealedGrid, SEAL_RES}=await import('../js/sealed.js');
const {CHUNK}=await import('../js/config.js');
const survey=data=>{for(const _ of surveySquares(data)){} return data;};
const tile=key=>JSON.parse(readFileSync(new URL('../public/data/tiles/'+key+'.json',import.meta.url)));
const chr=survey(tile('0_1'));
const rect=(x,z,r)=>[[x-r,z-r],[x+r,z-r],[x+r,z+r],[x-r,z+r]];
const paved=(g,x,z)=>g?.[Math.floor((z%CHUNK)/SEAL_RES)*(CHUNK/SEAL_RES)+Math.floor((x%CHUNK)/SEAL_RES)]??0;
const way=()=>({t:'pedestrian',s:'cobble',n:'Malé náměstí',p:rect(60,60,35),w:3});

test('Chrudim settles the gap in the middle and joins the parking apron',()=>{
  const square=chr.roads.find(r=>r.n==='Resselovo náměstí'&&r._square)._square;
  assert.ok(inSquare(square,2764,8934));
  assert.ok(inSquare(square,2739,8896));
  const cell={};
  for(const k of ['roads','green','paved','buildings','water']) cell[k]=(chr[k]??[]).filter(f=>(f.o||f.p).some(([x,z])=>Math.hypot(x-2764,z-8934)<155));
  assert.equal(paved(sealedGrid(cell,23,74),2764,8934),1);
  assert.ok(cell.paved.some(p=>p._townLot===2));
  assert.equal(chr.barriers.filter(b=>b._rim).length,2);
  assert.ok(chr.barriers.filter(b=>b._rim).every(b=>b.h<.6));
});

test('named paved squares respect grass, water, buildings, inclines and courtyards',()=>{
  const data=survey({roads:[way()],green:[{o:rect(41,41,7)}],water:[{o:rect(77,41,5)}],
    buildings:[{o:rect(77,77,11),i:[rect(77,77,3)]}]});
  const g=sealedGrid(data,0,0);
  assert.equal(paved(g,41,41),0);
  assert.equal(paved(g,77,41),0);
  assert.equal(paved(g,71,77),0);
  assert.equal(paved(g,77,77),1);
  assert.equal(paved(g,61,61),1);
  assert.equal(sealedGrid(data,0,0,{heightAt:x=>.4*x}),null);
});

test('no square on bridges, straight streets, grass paths or other regions',()=>{
  for(const props of [{br:1},{p:[[0,1],[10,1],[30,1],[210,1]]},{s:'grass'},{n:'Hlavní'}]) {
    const data=survey({roads:[{...way(),...props}]});
    assert.equal(data.roads[0]._square,undefined);
  }
  try {
    _setRegionForTest('mahe');
    assert.equal(survey({roads:[way()]}).roads[0]._square,undefined);
    assert.equal(landmarkOf({t:'church',o:rect(700,900,8)}),null);
  } finally { _setRegionForTest(null); }
});

test('worker snapshots reproduce civic geometry and its solid footing',()=>{
  const cases=[
    [chr.buildings.find(b=>b.n==='Nanebevzetí Panny Marie'&&b.o[0][0]>2800&&b.o[0][0]<2900),'town-church',40],
    [chr.buildings.find(b=>b.n==='Morový sloup Proměnění Páně'),'town-column',10],
    [chr.buildings.find(b=>b.n==='Městský úřad Chrudim'),'town-hall',12],
    [{n:'Kašna',o:rect(500,600,2)},'town-fountain',1.8],
  ];
  for (const [f,id,h] of cases) {
    assert.ok(f,id);
    const model=landmarkOf(f);
    assert.equal(model?.id,id);
    const a=new LandmarkBatch(), b=new LandmarkBatch(), copy=structuredClone(f);
    a.add(model,f,0);
    b.add(landmarkOf(copy),copy,0);
    assert.deepEqual(a.sink.pos,b.sink.pos);
    assert.ok(a.sink.pos.every(Number.isFinite)&&a.sink.nrm.every(Number.isFinite));
    assert.ok(a.sink.pos.some((y,i)=>i%3===1&&y>=h));
    assert.equal(landmarkSolids(f)[0].ring,f.o);
    assert.ok(a.sink.pos.length/9 < 11500);
  }
});

test('handmade models win and unrelated buildings still use the standard shell',()=>{
  const bart=tile('0_-1').buildings.find(b=>b.n==='Svatý Bartoloměj');
  assert.equal(landmarkOf(bart)?.id,'bartolomej');
  for(const f of [{t:'house',o:rect(400,137,14)},{t:'church',o:rect(400,137,2)},{n:'U kašny',o:rect(400,137,3)}])
    assert.equal(landmarkOf(f),null);
});
