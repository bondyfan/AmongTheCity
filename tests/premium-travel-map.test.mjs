import test from 'node:test';
import assert from 'node:assert/strict';
import { localWorld } from './bridge-world.mjs';
import { loadCity } from '../js/geo.js';
import { railDestinations } from '../js/premium/travel/journey.js';
import { asHome, distance } from '../js/premium/travel/destinations.js';
import { catalog } from '../js/premium/homes/catalog.js';

const { landing } = await import('../js/premium/travel/landing.js');
const { Terrain } = await import('../js/terrain.js');
const { StationPassages } = await import('../js/station-passages.js');
const { Waters } = await import('../js/boating/waters.js');

const dataURL = data => 'data:application/json,' + encodeURIComponent(JSON.stringify(data));
test('a remote load shares indexing, holds its own buildings and keeps the origin resident', async () => {
  const tiles = [0,-20].map(tx => ({
    tx,tz:0,f:dataURL({ tx,tz:0,buildings:[],trees:[],roads:[],rails:[],water:[],green:[],paved:[] }),
  }));
  const city = await loadCity(dataURL({ tile:4800,tiles }));
  const here = () => city.ensureTiles(25,60);
  await here();
  let visits = 0;
  city.onTileLoaded(() => { visits++; });
  const a = city.holdTiles(-94571,60,360), b = city.holdTiles(-94571,60,360);
  await Promise.all([a.ready,b.ready]);
  assert.equal(visits,1);
  assert.equal(city.tileAt(0,0).state,2);
  a.release();
  a.release();
  await here();
  assert.equal(city.tileAt(-20,0).state,2);
  b.release();
  await here();
  assert.equal(city.tileAt(-20,0).state,3);
  while (city.releasing) await new Promise(resolve=>setImmediate(resolve));
});

test('speculative terrain fetch respects origin and subsequent ordinary pruning', () => {
  const terrain = new Terrain();
  terrain.gridDir = 'grid/';
  terrain.hasGrid = () => false;
  terrain.grids.set('0,0',new Int16Array(1));
  terrain.ensure(10,10);
  terrain.ensure(-94564,-5700,360,{prefetch:true});
  assert.equal(terrain.ready(10,10),true);
  terrain.ensure(-94564,-5700);
  assert.equal(terrain.ready(10,10),false);
});

for (const station of railDestinations()) {
  test(station.name + ' and local home entrances have a pedestrian landing on the shipped Czech map', async t => {
    const pardubice = station.id === 'pardubice';
    const world = await localWorld(t, pardubice ? ['0,-1','-1,-1','0,0','-1,0'] : ['-20,-2'],station);
    world.built = new Map();
    world.stationPassages = new StationPassages({},world);
    // Map collision and elevation only. No furnished interiors or moving vehicles.
    world.interiors = { hidden:new Set(), models:new Map(), isActive:()=>false, pushOut:()=>false,
      supportY:()=>-Infinity };
    const ctx = { world, player:{heading:0}, waterPlay:{ waters:new Waters(world,null) } };
    for (const target of [station, ...(pardubice ? catalog.map(asHome) : [])]) {
      const spot = landing(ctx, target);
      assert.ok(spot,target.name);
      assert.ok(spot.y>180 && spot.y<300, target.name);
      assert.ok(distance(spot,target) <= (target.kind==='home' ? 1.61 : 5.01));
      if (target === station && !pardubice) assert.equal(spot.y,203.23);
      t.diagnostic(target.name+' '+[spot.x,spot.y,spot.z].map(n=>n.toFixed(2)).join(', '));
    }
  });
}
