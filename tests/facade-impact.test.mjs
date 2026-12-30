import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { readMap } from '../js/mapcodec.js';
import { MISSILE } from '../js/config.js';
register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { CityWorld } = await import('../js/city.js');
const { Interiors } = await import('../js/interiorsim.js');
const { driveStep, kindOf, setVehicleEventSink } = await import('../js/vehicles.js');
globalThis.document ??= {createElement:()=>({getContext:()=>null})};

const coast = {gas:0, steer:0};
const ground = 218;
function street(t, feature) {
  const b = { _id:1, _home:'0,0', o:[[10,10],[70,10],[70,40],[10,40]], h:7, lv:2, t:'apartments', ...feature };
  const cell = { buildings:[b], roads:[], rails:[], green:[], water:[] };
  const city = {chunkIndex:new Map([[b._home,cell]])};
  const scene = new Scene();
  const terrain = { ready:()=>true, heightAt:()=>ground };
  const w = Object.assign(Object.create(CityWorld.prototype), {
    city, scene, terrain, heightAt:terrain.heightAt, built:new Map(), surfaceY:()=>({y:ground, road:true})
  });
  w._initHits();
  const sim = w.interiors = new Interiors(scene,city,w);
  w.mats = {hidden:sim.hidden,facades:true};
  sim._panic = () => {};
  // Keep fragments of the vehicle out of the masonry count.
  w.crashDebris = () => {};
  t.after(()=>sim.dispose());
  return { w, b, sim };
}

function vehicle(kind, speed, angle=0) {
  const {len,wid} = kindOf(kind);
  const reach = (len/2-.2)*Math.cos(angle) + (wid/2-.1)*Math.abs(Math.sin(angle));
  return {kind, len, wid, x:30, y:ground, z:40+reach+.51, speed, steer:0, heading:angle, ignition:'running'};
}

test('Kosmonautů and Bělehradská, patrol at frame 383 hits the Brilas corner without losing a wall', async t=>{
  const url = new URL('../public/data/regions/cz/tiles/0_-1.atc',import.meta.url);
  const tile = await readMap(new Response(readFileSync(url)),url.href);
  const shop = tile.buildings.find(f=>f.o.some(([x,z])=>x===311.2 && z===-1732.8));
  assert.ok(shop);
  // The actual street is higher than the base of this sloping footprint.
  const {w,b,sim} = street(t,{...shop,_id:141564645,_home:'2,-15',_gy:ground-.685});
  const model = sim._model(b,true);
  const alive = model.alive;
  const patrol = Object.assign(vehicle('octaviaCombi',19.35340565), {
    x:312.63451683, z:-1734.5343707, heading:2.47410706, police:true
  });
  const events=[];
  setVehicleEventSink((type,data)=>events.push({type,data}));
  t.after(()=>setVehicleEventSink(null));
  driveStep(patrol, {gas:0,steer:.48}, 1/60, w);
  assert.equal(patrol.impactWith,'wall');
  assert.ok(patrol.impactV>17 && patrol.damage>.3);
  assert.deepEqual(events.map(e=>e.type),['vscuff']);
  const hit = events[0].data;
  assert.ok(Math.hypot(hit.x-311.2,hit.z+1732.8)<1.2 && !hit.r);
  assert.ok(hit.y-ground>.45 && hit.y-ground<.8);
  assert.ok(hit.width<1 && hit.height<.5 && hit.strength>.4);
  assert.ok(!hit.glass);
  // Both ends must lie on the pier, never across its recessed glass.
  for (const sign of [-1,1]) {
    const u = hit.width/2*sign;
    const o = {x:hit.x+hit.nz*u+hit.nx*.2,y:hit.y,z:hit.z-hit.nx*u+hit.nz*.2};
    const surface = sim.traceImpact(o,{x:-hit.nx,y:0,z:-hit.nz},.3);
    assert.equal(surface?.box.kind,'ext');
    assert.ok(Math.abs(surface.distance-.2)<.01);
  }
  assert.ok(sim.debris.list.length>0 && sim.debris.list.length<=7);
  assert.ok(sim.debris.list.every(d=>d.hx<.06 && d.hy<.03));
  assert.equal(sim.dust.slots.filter(p=>p.live).length,1);
  assert.equal(w.hitLog.length,0);
  assert.equal(w.facadeScuffs.slots.length,1);
  for (let i=0;i<180;i++) model.update(1/60);
  assert.equal(model.alive,alive);
  assert.ok(!model.damaged && !model.interiorBuilt && !model._fall);
  assert.ok(w.collide({x:311.35,z:-1732.95},.5,{y:ground+.3}));
  t.diagnostic(JSON.stringify({closing:patrol.impactV,hit,chips:sim.debris.list.length,alive}));
});

test('same 69.7 km/h, different normal work: only heavy traffic breaches the building',t=>{
  for (const [kind,speed,breach] of [
    ['octavia',19.36,false],['van',19.36,false],['truck',19.36,true],['semi',19.36,true],
    ['semi',9,false],['octaviaCombi',35,false],['octaviaCombi',50,true]
  ]) {
    const {w,b,sim} = street(t);
    const c = vehicle(kind,speed);
    driveStep(c,coast,1/60,w);
    assert.ok(c.impactV>speed-.6);
    assert.equal(w.hitLog.length,Number(breach),kind+' at '+speed);
    if (breach) {
      const [hit] = w.hitLog;
      assert.ok(hit.r>1 && hit.r<=3.2 && hit.r<MISSILE.blast);
      const model = sim.models.get(b._id);
      assert.ok(model.damaged && model.alive<model.pieces.length);
      assert.equal(w.applyHits(w.hitLog.slice()),0);
      assert.equal(model.hits,1);
      t.diagnostic(JSON.stringify({kind,speed,r:hit.r,lost:model.pieces.length-model.alive}));
    } else {
      assert.equal(sim.models.size,0);
      assert.equal(sim.damageVersion,0);
      assert.equal(w.facadeScuffs.slots.length,1);
    }
  }
});

test('a scrape only leaves a thin streak, resting pressure cannot grind through the wall',t=>{
  const {w,sim} = street(t);
  const slide = vehicle('truck',25,78*Math.PI/180);
  driveStep(slide,coast,1/60,w);
  assert.ok(slide.impactV>2 && slide.impactV<6);
  assert.ok(w.facadeScuffs.slots[0].mesh.scale.y<.14);
  const c = vehicle('octavia',19.36);
  for (let i=0;i<180;i++) {
    c.speed=19.36;
    driveStep(c,coast,1/60,w);
  }
  assert.equal(w.facadeScuffs.slots.length,2);
  assert.equal(w.hitLog.length,0);
  assert.equal(sim.models.size,0);
  const mesh = w.facadeScuffs.slots[1].mesh;
  assert.ok(mesh.visible && mesh.position.z>40 && mesh.position.z<40.02);
  const {x,y,z} = mesh.position;
  w.applyHit({x,y,z,r:MISSILE.blast});
  assert.equal(w.hitLog.length,1);
  assert.equal(mesh.visible,false);
  assert.ok(sim.models.get(1).damaged);
});

test('parking taps and a non-building contact cannot damage a nearby house',t=>{
  const {w} = street(t);
  driveStep(vehicle('octavia',1.8),coast,1/60,w);
  w.storyCoach = {collide(p,r) {
    if (p.z>=40.1+r) return false;
    p.z=40.1+r;
    return true;
  }};
  const c = vehicle('semi',22);
  driveStep(c,coast,1/60,w);
  assert.ok(c.impactV>20);
  assert.equal(w.hitLog.length,0);
  assert.ok(!w.facadeScuffs);
});

test('a lorry scraping one wall can still break another during the scuff cooldown',t=>{
  const {w} = street(t);
  const c = vehicle('truck',25,78*Math.PI/180);
  driveStep(c,coast,1/60,w);
  assert.equal(w.facadeScuffs.slots.length,1);
  assert.equal(w.hitLog.length,0);
  // Leave the first face and approach the perpendicular end of the block.
  Object.assign(c,vehicle('truck',20),{x:74.6,z:33,heading:Math.PI/2,_lat:0,yaw:0});
  driveStep(c,coast,1/60,w);
  assert.ok(c._chipCd>1);
  driveStep(c,coast,1/60,w);
  assert.equal(w.hitLog.length,1);
  assert.equal(w.hitLog[0].x,70);
});

test('successive strikes on the same spot do not stack marks or repeat weak bursts',t=>{
  const {w,sim} = street(t);
  const hit = {x:23,y:ground+.6,z:40,nx:0,nz:1,width:.6,height:.25,strength:.5};
  w.scuffFacade(hit);
  const count = sim.debris.list.length;
  for (let i=0;i<10;i++) w.scuffFacade({...hit,x:23.04,height:.12,strength:.2});
  assert.equal(w.facadeScuffs.slots.length,1);
  assert.equal(w.facadeScuffs.slots[0].mesh.scale.y,.25);
  assert.equal(sim.debris.list.length,count);
  w.scuffFacade({...hit,height:.35,strength:.8});
  assert.equal(w.facadeScuffs.slots.length,1);
  assert.equal(w.facadeScuffs.slots[0].mesh.scale.y,.35);
  assert.ok(sim.debris.list.length>count);
  assert.equal(w.hitLog.length,0);
});

test('live scuffs are bounded and expire without touching the demolition log',t=>{
  const {w,sim} = street(t);
  const hit = {x:23,y:ground+.6,z:40,nx:0,nz:1,width:.6,height:.25,strength:.5};
  for (const invalid of [{width:800},{strength:-1},{x:NaN},{nx:1}]) w.scuffFacade({...hit,...invalid});
  assert.equal(w.facadeScuffs.slots.length,0);
  assert.equal(sim.debris.list.length,0);
  for(let i=0;i<32;i++) w.scuffFacade({...hit,x:hit.x+i});
  assert.equal(w.facadeScuffs.slots.length,24);
  w.facadeScuffs.update(91,hit);
  assert.ok(w.facadeScuffs.slots.every(s=>!s.mesh.visible));
  assert.equal(w.hitLog.length,0);
});
