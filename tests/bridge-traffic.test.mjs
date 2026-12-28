import test from 'node:test';
import assert from 'node:assert/strict';
import { localWorld } from './bridge-world.mjs';
import { stubVehicles } from './flow-harness.mjs';
import { LAYER_Y } from '../js/config.js';
import { pointOn } from '../js/corridorgeom.js';
import { deckLevel } from '../js/roadpose.js';
import { nearestSeg } from '../js/roadsegments.js';
import { stitchStructuresSteps } from '../js/underpass.js';
import { releaseStructures } from '../js/underpassrelease.js';

const { driveStep, kindOf } = await import('../js/vehicles.js');
const { Traffic } = await import('../js/traffic.js');
const dt = 1/60, coast = { gas:0, steer:0, brake:0 };
const height = (world, road, s) => deckLevel(road, s, world.terrain) + LAYER_Y.road;

function driver(world, road, s, speed, dir=1, offset=0) {
  const {x,z,tx,tz} = pointOn(road,s);
  const {len,wid} = kindOf('octavia');
  return {x:x-tz*offset, z:z+tx*offset, y:height(world,road,s), len,wid,kind:'octavia',
    heading:Math.atan2(-dir*tx,-dir*tz), speed,steer:0,offroad:0,damage:0};
}

// Fix only the route and starting pose. Traffic drives the NPC, including
// obstacle checks, interpolation and the hand-off after an actual impact.
function commute(world, road, startS, dir=1) {
  const traffic = new Traffic({roads:[{...road}],signals:[]},stubVehicles(),world);
  let now = 100;
  traffic.clock = () => now;
  traffic._simT = now;
  traffic._scanT = Infinity;
  traffic.maxCars = 0;
  const e = traffic.edges.find(e => e.offSign === dir);
  const p = traffic._fixed({key:'bridge',seed:25,kind:'octavia',t0:now,tEnd:now+120,vK:1,
    route:[{e,base:-startS,turnIn:0,turnOut:0}],startS,len:e.len-startS,stops:[]});
  p.stops = null;
  traffic._nomTo(p, now);
  traffic._attach(p, now, traffic._nomPose(p,now));
  const npc = p.car;
  npc.speed = p.body.speed = 7;
  world.carHulls = () => [npc];
  return {npc, step(car) {
    driveStep(car,coast,dt,world,traffic.cars);
    now += dt;
    traffic.update(dt,car,car);
    assert.ok(traffic.cars.has(npc) && npc.ai === p);
  }};
}

test('Kyjevská over Na Okrouhlíku: crossing traffic and a real crash at the ramp joint',async t=>{
  const world = await localWorld(t,['0,-1','0,0'],{x:2377,z:-109});
  const roads = world.city.roads;
  const bridge = roads.find(r=>r.br && r.d && r.p[0][0]===2432.4 && r.p[0][1]===164.8);
  const lower = roads.find(r=>r.n==='Na Okrouhlíku' && r.p[0][0]===2383.8 && r.p[1][0]===2370.2);
  const approach = bridge._ap1.road;
  assert.deepEqual(bridge.p.at(-1),[2373.5,-127.6]);
  let impacts=0, debris=0;
  world.roomImpact = ()=>impacts++;
  world.crashDebris = ()=>debris++;
  for (const below of [false,true]) {
    const car = below ? driver(world,lower,lower._len-2,10,-1,-1.7) : driver(world,bridge,268,20,1,1.85);
    const {npc,step} = below ? commute(world,bridge,272) : commute(world,lower,6.35,-1);
    const [upperCar,lowerCar] = below ? [npc,car] : [car,npc];
    let closest=Infinity;
    for (let i=0;i<65;i++) {
      step(car);
      assert.equal(car.impactV,0);
      assert.ok(!npc._rammedT && !npc.damage && !car.damage && !npc.ai.contactSolved);
      const d = Math.hypot(car.x-npc.x,car.z-npc.z);
      closest=Math.min(closest,d);
      if (d>=3) continue;
      assert.ok(upperCar.y-lowerCar.y>5 && npc.speed>1);
      for (const [c,r] of [[upperCar,bridge],[lowerCar,lower]]) {
        const s=nearestSeg(r,c.x,c.z,8,{});
        assert.ok(Math.abs(c.y-height(world,r,s))<.08);
        assert.ok(Math.abs(c.y-world.surfaceY(c.x,c.z,c.y).y)<.08);
      }
    }
    assert.ok(closest<1.5,'no plan overlap: '+closest);
  }
  assert.equal(impacts,0);
  assert.equal(debris,0);
  const car = driver(world,bridge,291,19,1,1.85);
  const {npc,step} = commute(world,approach,.5);
  for (let i=0;i<60 && !impacts;i++) step(car);
  assert.equal(car.impactWith,'car');
  assert.ok(impacts && debris && npc._rammedT>0 && car.damage>0 && npc.damage>0);
  assert.ok(car.z > -127.6 && npc.z < -127.6,'the two centres straddle the join');

  // The round cap must follow the descending road beyond the tile seam.
  for (const dir of [-1,1]) {
    const c = dir>0 ? driver(world,bridge,286,16) : driver(world,approach,12,16,-1);
    world.carHulls = () => [];
    for (let i=0;i<110;i++) {
      const before = c.y;
      driveStep(c,coast,dt,world,[]);
      assert.ok(Math.abs(c.y-before)<.08 && !c.air && !c.impactV,'step at '+c.z);
    }
    assert.ok(dir*(-127.6-c.z)>8);
  }
});

test('Bauerova / Poříčí: both moving bodies meet in plan, in either solver order',async t=>{
  const world=await localWorld(t,['12,19'],{x:59207,z:94586});
  const bridge=world.city.roads.find(r=>r.d && r.br && r.p[0][0]===59317.5 && r.p[0][1]===94274.9);
  const lower=world.city.roads.find(r=>r.d && !r.br && r.p[0][0]===59218.1 && r.p[0][1]===94328);
  for (const reverse of [false,true]) {
    const a=driver(world,bridge,102.5,15), b=driver(world,lower,1.5,7.5);
    world.carHulls=()=>[a,b];
    let closest=Infinity;
    for (let i=0;i<80;i++) {
      for (const c of reverse ? [b,a] : [a,b]) {
        driveStep(c,coast,dt,world,[a,b]);
        assert.ok(!c.impactV && !c.damage && !c._rammedT);
      }
      assert.ok(a.y-b.y>5 && a.speed>10 && b.speed>4);
      closest=Math.min(closest,Math.hypot(a.x-b.x,a.z-b.z));
    }
    assert.ok(closest<1);
  }
});

test('only a player on the same level can transfer a second impulse after a shove',()=>{
  function speed(y) {
    const body={kind:'octavia',x:0,z:0,heading:0,speed:5,len:4.7,wid:1.81};
    const car={...body,speed:4,y:220,_rammedT:1,ai:{body,rx:0,rz:0,rh:0,rv:5,sx:0,sz:0,px:0,pz:0}};
    const actor={...body,z:4,y};
    Traffic.prototype._absorbHits.call({cars:[car],_pvx:0,_pvz:-20},actor);
    return body.speed;
  }
  assert.equal(speed(226),4);
  assert.ok(speed(220)>5);
});

test('a late lower road refits a cached ramp, in both tile orders and after eviction',()=>{
  const terrain = {heightAt:()=>200, ready:()=>true, res:20};
  const way = (a,b,home) => ({p:[a,b], d:1, w:8, t:'residential', _home:home,
    _len:Math.hypot(a[0]-b[0],a[1]-b[1])});
  const under = () => way([95,15],[95,105],'lower');
  let baseline;
  for (const deckFirst of [true,false]) {
    const span = {...way([10,60],[110,60],'span'), br:1};
    const exit = way([110,60],[220,60],'exit');
    const side = way([122,60],[122,100],'side');
    exit.p.splice(1,0,side.p[0]);
    const node = {x:122,z:60,arms:[{r:exit,i:1,s:12,end:false},{r:side,i:0,s:0,end:true}]};
    exit._pins = [{node,s:12}];
    side._pins = [{node,s:0}];
    const upper = [way([-100,60],[10,60],'entry'), span, exit, side];
    const lower = under();
    const cell = {roads:[],rails:[]};
    const city = {chunkIndex:new Map([['0,0',cell]])};
    const changed = new Set();
    function load(roads) {
      cell.roads.push(...roads);
      for (const _ of stitchStructuresSteps(city,roads,[],changed)) {}
    }
    const sample = () => [deckLevel(span,85,terrain),deckLevel(span,100,terrain),deckLevel(exit,0,terrain),
      deckLevel(exit,12,terrain),deckLevel(side,0,terrain)];
    load(deckFirst ? upper : [lower]);
    if (deckFirst) assert.ok(sample()[0]<202);
    changed.clear();
    load(deckFirst ? [lower] : upper);
    assert.ok(changed.has('span') && changed.has('exit'));
    const measured = sample();
    assert.ok(measured[0]>205 && Math.abs(measured[1]-measured[2])<.05, measured.join(','));
    assert.ok(Math.abs(measured[3]-measured[4])<.05, measured.join(','));
    baseline ??= measured;
    assert.deepEqual(measured,baseline);
    for (const _ of stitchStructuresSteps(city,[lower],[],changed)) {}
    assert.equal(span._cross.length,1);
    cell.roads = [...upper];
    for (const _ of releaseStructures(city,new Set([lower]),['0,0'])) {}
    assert.ok(!span._cross && sample()[0]<202);
    assert.ok(sample()[4]<202);
    load([under()]);
    assert.deepEqual(sample(),baseline);
  }
});
