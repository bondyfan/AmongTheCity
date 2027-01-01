import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { arenaPoint, arenaLocal, ENTRANCES, THRESHOLD_Y, FRONT_V, SOUTH } from '../js/pardubice-arena/placement.js';

register('./three-alias.mjs',import.meta.url);
const { arena,rinkLink }=await import('../js/pardubice-arena/index.js');
const { LandmarkBatch,landmarkOf,landmarkSolids,solidHas,matches }=await import('../js/landmarks.js');
const { Terrain,groundFor }=await import('../js/terrain.js');
const { ringArea }=await import('../js/landmarkskit.js');
const read=path=>readFileSync(new URL('../public/data/'+path,import.meta.url));
const packed=decodeMap(gunzipSync(read('regions/cz/tiles/0_-1.atc')));
const hall=packed.buildings.find(f=>f.n==='enteria arena');
const terrain=new Terrain();
terrain.grids.set('0,-1',heightsFromBytes(gunzipSync(read('regions/cz/terrain/0_-1.atg')),241));
const base=groundFor(hall,terrain);

test('one hall and one covered link, separate from the practice rink, parking and football ground',()=>{
  for(const tile of [packed,JSON.parse(read('tiles/0_-1.json'))]) {
    for(const l of [arena,rinkLink]) {
      const selected=tile.buildings.filter(f=>matches(l,f));
      assert.equal(selected.length,1);
      assert.equal(landmarkOf(selected[0]),l);
      if (l.hide) assert.deepEqual(landmarkSolids(selected[0]),[]);
    }
    const other=tile.buildings.find(f=>f.n==='CFIG arena');
    assert.ok(other && !matches(arena,other));
  }
  assert.equal(landmarkOf(hall),arena);
  assert.ok(Math.abs(base-217.8)<.06);
  assert.ok(Math.abs(THRESHOLD_Y-base-3.05)<.06);
  assert.ok(SOUTH[0]<0 && SOUTH[1]>.99);
  const local=arenaLocal(...ENTRANCES.main);
  assert.ok(Math.abs(local[1]-FRONT_V)<1e-6);
  assert.ok(terrain.heightAt(...arenaPoint(-43,0))-terrain.heightAt(...arenaPoint(45,0))>2.9);
});

test('pedestrians fit under the canopy and western arcade, the doors, posts and roof still collide',()=>{
  const walls=landmarkSolids(hall);
  const solid=(u,v,y)=>walls.some(s=>s.bot<=y && y<=s.top && solidHas(s,...arenaPoint(u,v)));
  const blocks=(u,v)=>walls.some(s=>s.bot<=.5 && solidHas(s,...arenaPoint(u,v)));
  for(const s of walls) assert.ok(Math.abs(ringArea(s.ring))>.02 && s.top>s.bot);
  for(const x of [-.85,5.85,-10]){
    for(let v=60.48;v<=67;v+=.25) assert.ok(!blocks(x,v),'door approach at '+[x,v]);
    assert.ok(blocks(x,59.98));
    assert.ok(solid(x,64,6.85) && !solid(x,64,5));
  }
  assert.ok(blocks(2.5,63.9));
  assert.ok(!blocks(-39,12) && solid(-39,12,8));
  assert.ok(blocks(42,53) && !solid(42,53,5));
  assert.ok(blocks(42.85,2.3) && !blocks(44,2.3));
  assert.ok(solid(0,0,18.64) && !solid(0,0,19.5));
  for (const v of [-8.6,13]) assert.ok(solid(0,v,20.87) && !solid(0,v,22));
  assert.ok(!solid(2,56,13) && solid(2,56,12));
  assert.ok(!blocks(-44,8) && !blocks(48,-23) && !blocks(21,-78));
});

test('the mapped roads and the west cycleway clear the building and canopy supports',()=>{
  const ground=arena.solids().filter(s=>s.bot<=.5);
  const clear=(x,z)=>!ground.some(s=>solidHas(s,x,z));
  let samples=0;
  for(const {p,t,w} of packed.roads) {
    if(!['residential','service','primary','secondary','cycleway'].includes(t)) continue;
    for(let i=1;i<p.length;i++){
      const [x,z]=p[i-1],[a,b]=p[i];
      if(Math.min(a,x)>1010 || Math.max(a,x)<905 || Math.min(b,z)>-877 || Math.max(b,z)<-1033) continue;
      const dx=a-x,dz=b-z,d=Math.hypot(dx,dz);
      if(d<.05)continue;
      const n=Math.ceil(d/.5);
      for(let j=0;j<=n;j++) {
        const px=x+j*dx/n,pz=z+j*dz/n;
        if(px<905 || px>1010 || pz<-1033 || pz>-877)continue;
        samples++;
        for(const offset of [0,(w||0)*.44,-(w||0)*.44]) {
          assert.ok(clear(px+dz/d*offset,pz-dx/d*offset),t+' at '+[px,pz]);
        }
      }
    }
  }
  assert.ok(samples>100);
  for(const [x,z] of packed.trees) {
    if (x>905 && x<1010 && z>-1033 && z<-877) assert.ok(clear(x,z),'tree inside arena');
  }
});

function mesh(l) {
  const b=new LandmarkBatch(),marks=new Map();
  b.add(l,hall,base,terrain,[],{marks});
  return {s:b.sink,marks};
}
test('service doors and garage shutters start at the sloping terrain on both tiers',()=>{
  for (const l of [arena,arena.shellModel]){
    const {pos}=mesh(l).s;
    for (const [u,v,w,axis] of [[11.9,-81.06,2.65,0],[26.6,-75.88,5.88,0],
      [43.26,2.3,3.3,1],[-37.8,4.5,3.6,1],[44.7,60.07,1.73,0]]) {
      const level=terrain.heightAt(...arenaPoint(u,v));
      for (const side of [-1,1]) {
        const corner=[u,v];
        corner[axis]+=side*w/2;
        const [x,z]=arenaPoint(...corner);
        const atGround=pos.some((a,i)=>i%3===0 && Math.abs(a-x)<.01 &&
          Math.abs(pos[i+2]-z)<.01 && Math.abs(pos[i+1]-level)<.05);
        assert.ok(atGround,'door base at '+corner);
      }
    }
  }
});
test('near and distant shells retain the split roof and face the plaza, including the lettering',t=>{
  const {s,marks}=mesh(arena);
  const far=mesh(arena.shellModel).s;
  t.diagnostic('Triangles '+s.tris+' full, '+far.tris+' distant');
  assert.ok(far.tris<s.tris*.75);
  assert.ok(s.tris<6055);
  for(const model of [s,far]) {
    assert.ok(model.pos.every(Number.isFinite));
    const top=Math.max(...model.pos.filter((_,i)=>i%3===1));
    assert.ok(Math.abs(top-base-21.84)<.03);
    let forward=0;
    for(let i=0;i<model.pos.length;i+=9) {
      const [x,y,z]=model.pos.slice(i,i+3);
      const [u,v]=arenaLocal(x,z);
      if (v>47 && v<47.3 && y>base+15.93 && Math.abs(u)<12 &&
          model.nrm[i]*SOUTH[0]+model.nrm[i+2]*SOUTH[1]>.99) forward++;
    }
    assert.ok(forward>100,'outward channel letters');
  }
  const shop=marks.get('FANSHOP');
  assert.ok(shop);
  const u=i=>arenaLocal(shop.pos[i],shop.pos[i+2])[0];
  assert.ok((u(0)-u(3))*(shop.uv[0]-shop.uv[2])>0,'left to right from Sukova');
  assert.deepEqual(s.pos,mesh(arena).s.pos);
});
