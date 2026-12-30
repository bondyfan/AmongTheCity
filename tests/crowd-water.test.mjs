import test from 'node:test';
import assert from 'node:assert/strict';
import { localWorld } from './bridge-world.mjs';
import { way, stubScene, T0 } from './cyclists-fixture.mjs';
import { pointOn, nearestOnWay } from '../js/corridorgeom.js';
import { bridgeDeckHeight } from '../js/geo.js';
import { LAYER_Y } from '../js/config.js';

const { CrowdGround } = await import('../js/crowd-ground.js');
const { Waters } = await import('../js/boating/waters.js');
const { Pedestrians } = await import('../js/pedestrians.js');
const { Cyclists } = await import('../js/cyclists.js');
const { buildPlan } = await import('../js/cycleplan.js');
const { PAINTS } = await import('../js/bikemodel.js');
const { makeMaterials, buildChunkMeshes } = await import('../js/meshes.js');
const { Raycaster, Vector3 } = await import('three');

const rect = (x,z,r,b) => [[x,z],[r,z],[r,b],[x,b]];
function fixture(roads = []) {
  const cell = { roads, water:[], brooks:[], pools:[] };
  const callbacks = [];
  const city = { roads, chunkIndex:new Map([['0,0',cell]]), onTileLoaded(cb) { callbacks.push(cb); },
    loaded() { for (const cb of callbacks) cb({roads:[],cells:[]}); } };
  const world = { city, walkY:()=>10, terrain:{heightAt:()=>10} };
  return { world, cell, ground:new CrowdGround(world, new Waters(world,null)) };
}

test('a late stream blocks a shortcut across water, preserving islands and piers', () => {
  const shortcut = way('cycleway', [[2,50],[100,50]]);
  const { world, cell, ground } = fixture([shortcut]);
  const bikes = new Cyclists(stubScene,world.city,ground);
  const w = bikes.net.ways.get(shortcut);
  assert.ok(bikes.net.rideable(w,1));
  cell.water.push({o:rect(45,5,50,100), i:[rect(46,45,49,55)]});
  world.city.loaded();
  assert.equal(bikes.net.rideable(w,1),false);
  assert.equal(ground.clearLink(44,40,51,40),false);
  assert.ok(ground.clearLink(47,46,48,54));
  world.piers = {floor:(x,z)=>z===40 ? 12 : -Infinity};
  assert.ok(ground.clearLink(44,40,51,40));
  assert.equal(ground.heightAt(46,40),12);
  const p = {x:45.5,z:71};
  assert.ok(ground.fit(p,way('footway',[[44,60],[44,85]])));
  assert.equal(p.x,44);
  assert.equal(ground.fit({x:47,z:65},way('path',[[47,61],[47,90]])),false);
});

test('water streaming under active walkers and riders invalidates their last foothold', () => {
  const r = way('cycleway',[[5,50],[105,50]]);
  const { world, cell, ground } = fixture([r]);
  const peds = new Pedestrians(stubScene,world.city,ground);
  const bikes = new Cyclists(stubScene,world.city,ground);
  let now = T0 + 10;
  bikes.clock = peds.clock = ()=>now;
  bikes._sweepT = peds._sweepT = 100;
  const w = bikes.net.ways.get(r);
  const plan = buildPlan([{w,i0:0,i1:w.n-1}],{v0:5,t0:T0});
  const s = {plan,v0:5,seed:42,arch:'m30',type:0,paint:PAINTS[2],hint:{k:0,s:0}};
  const walk = {steps:[{r,off:0,dir:1,base:0,len:100}],span:100,speed:1.3,lat:0,
    cross:[],seed:42,key:'test',side:1,
    tl:{t:[T0,T0+100/1.3],k:[0,0],a:[0,100],d:[0,100],r:[-1,-1],n:2,i:0}};
  assert.ok(peds._attach(walk,now));
  assert.ok(bikes._attach(s,now));
  cell.water.push({o:rect(10,40,90,60)});
  world.city.loaded();
  now += 1/30;
  for (const sys of [peds,bikes]) sys.update(1/30,{x:50,z:50});
  assert.equal(peds.peds.length,0);
  assert.equal(bikes.riders.length,0);
  assert.equal(peds._attach(walk,now),null);
  assert.equal(bikes._attach(s,now),null);
  peds.batches.dispose();
  bikes.clear();
});

test('a walking beat cannot join two dry path ends across a narrow brook', () => {
  const left = way('footway',[[10,60],[57,60]]), right = way('footway',[[63,60],[100,60]]);
  const { world, cell, ground } = fixture([left,right]);
  cell.brooks.push({p:[[60,0],[60,120]],w:2});
  const peds = new Pedestrians(stubScene,world.city,ground);
  assert.equal(ground.clearWay(left),true);
  assert.equal(ground.clearWay(right),true);
  assert.equal(peds._nextStep({r:left,off:0,dir:1,len:left._plen},1),null);
  assert.equal(ground.clearWay(way('path',[[40,60],[80,60]])),false);
});

test('open canals and flooded marshes block paths, covered culverts stay passable', () => {
  const { world, ground } = fixture();
  world.city.waterways = [
    {t:'canal',p:[[20,10],[20,90]],w:2},
    {t:'drain',p:[[50,10],[50,90]],w:2,culvert:true},
  ];
  assert.equal(ground.clearLink(15,35,25,35),false);
  assert.ok(ground.clearLink(45,35,55,35));
  const path = way('path',[[65,35],[85,35]]);
  assert.ok(ground.clearWay(path));
  world.mappedWetlands = {revision:1, cells:new Map([[1,{block:{},chunk:'0,0'}]]),
    at:x=>({depth:Math.abs(x-75)<3 ? .2 : 0})};
  assert.equal(ground.clearWay(path),false);
  world.mappedWetlands = null;
  assert.ok(ground.clearWay(path));
});

test('Zámek: pedestrians and riders use both high cycle decks, including at birth', async t => {
  const world = await localWorld(t,['0,-1','0,-2'],{x:891.6,z:-1020});
  const {city, terrain} = world, waters = new Waters(world,null);
  const ground = new CrowdGround(world,waters);
  const bridges = city.chunkIndex.get('7,-9').roads.filter(r=>r.br && r.t==='cycleway');
  assert.equal(bridges.length,2);
  const peds = new Pedestrians(stubScene,city,ground);
  const bikes = new Cyclists(stubScene,city,ground);
  for (const r of bridges) {
    const mid = pointOn(r,65), outside = {x:mid.x-2*mid.tz,z:mid.z+2*mid.tx};
    assert.ok(ground.fit(outside,r));
    assert.ok(nearestOnWay(r,outside.x,outside.z).d <= r.w/2-.199);
    let over = 0;
    for (let s=1; s<r._len-1; s++) {
      const {x,z} = pointOn(r,s);
      if (!waters.at(x,z)) continue;
      const p = {steps:[{r,base:0}],rArc:s,state:'walk',x,z,gy:null};
      const deck = bridgeDeckHeight(r,s,terrain) + LAYER_Y.footway;
      assert.ok(Math.abs(peds._feet(p)-deck)<.002);
      if (deck-terrain.heightAt(x,z)>5) over++;
    }
    assert.ok(over>55);
    const w = bikes.net.ways.get(r), v0 = 5;
    const plan = buildPlan([{w,i0:0,i1:w.n-1}],{v0,t0:T0});
    const rider = bikes._attach({plan,v0,seed:4242,arch:'m30',type:0,paint:PAINTS[2],hint:{k:0,s:0}},T0+14);
    let now = T0+14;
    bikes.clock = ()=>now;
    bikes._sweepT = 100;
    for (let i=0; i<120; i++) {
      const a = nearestOnWay(r,rider.x,rider.z);
      assert.ok(a.d<r.w/2 && waters.at(rider.x,rider.z));
      assert.ok(Math.abs(rider.y-bridgeDeckHeight(r,a.s,terrain)-LAYER_Y.footway)<.08);
      now += 1/30;
      bikes.update(1/30,{x:891.6,z:-1020});
    }
    bikes.clear();
  }
});

test('Staré Město: the riverbank meets the raised ground at Čechovo nábřeží', async t => {
  const world = await localWorld(t,['0,-1','0,1'],{x:1926,z:-775.8});
  const {city,terrain} = world;
  const mats = Object.assign(makeMaterials(),{terrain,trees:false,facades:false,canopy:null,ground:null});
  const group = buildChunkMeshes(city,16,-7,mats,'full');
  group.updateMatrixWorld(true);
  const bank = group.children.find(m=>m.userData.naturalBanks);
  assert.ok(bank);
  const ray = new Raycaster(new Vector3(),new Vector3(0,-1,0));
  const flat = group.children.filter(m=>m.material===mats.flat);
  // Follow the player's bearing. At the cut both meshes must overlap in
  // height, otherwise the sky shows through between the grass and the slope.
  let joined = false;
  for (let d=2.8; d<3.6; d+=.01) {
    ray.ray.origin.set(1926+.93969*d,230,-775.8+.34202*d);
    const hits = ray.intersectObjects(flat,false);
    const earth = hits.find(h=>h.object===bank);
    const grass = hits.find(h=>h.object!==bank);
    if (earth && grass && earth.point.y >= grass.point.y) joined = true;
  }
  assert.ok(joined);
});
