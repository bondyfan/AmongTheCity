import test from 'node:test';
import assert from 'node:assert/strict';
import { bootCity, loadAround, stubVehicles } from './flow-harness.mjs';
import * as wanted from '../js/wanted.js';

const city = await bootCity();
const { Traffic } = await import('../js/traffic.js');
const { Police } = await import('../js/police.js');
const { PatrolSearch } = await import('../js/patrol-search.js');
const { laneAt } = await import('../js/ailane.js');
const { through } = await import('../js/patrol-drive.js');
const east = -Math.PI/2;
const road = (p,t='primary') => ({t,w:8,d:1,v:90,ow:1,p});

function network() {
  const roads = [
    road([[-1600,0],[0,0],[220,0],[390,0],[560,0],[2600,0]]),
    road([[220,0],[280,-45],[500,-170],[700,-250]],'primary_link'),
    road([[390,0],[390,480]],'residential'),
    road([[0,0],[0,50],[-500,50]],'residential'),
    road([[0,0],[0,-50],[-500,-50]],'residential'),
    road([[2200,-8],[-1500,-8]]),
    road([[-1600,11],[2200,11]],'service'),
    {...road([[-600,0],[700,0]]),br:1},
  ];
  return new Traffic({roads,signals:[],onTileLoaded(){}},stubVehicles());
}

function rig(traffic=network()) {
  wanted.reset();
  const me = {x:-1,y:0,z:2,heading:east,speed:30,len:4.6,wid:1.9};
  const world = {};
  const police = new Police({traffic,city:world,vehicles:traffic.vehicles,wanted,
    vitals:{down:()=>false,damage(){}},rnd:()=>.9});
  let t = 100;
  police.clock = traffic.clock = ()=>t;
  function step(n=1) {
    for (let k=0;k<n;k++) {
      t += .05;
      const ctx = {...me,car:me,onFoot:false,police};
      wanted.update(.05,ctx);
      police.update(.05,ctx);
    }
  }
  return {police,traffic,world,me,step,close(){police.dispose();wanted.reset();}};
}

test('one connected main road, slip road, side street and local assignment, with age and speed limits',()=>{
  const tr = network(), search = new PatrolSearch();
  const fix = {x:-1,z:2,car:{},fx:1,fz:0,speed:32};
  search.observe(fix,100);
  search.update(tr,100,5);
  const main = search.plan.main;
  assert.deepEqual(search.slots.slice(0,4).map(s=>search.assignment(s).kind),['local','main','exit','side']);
  assert.ok(main.x>350 && Math.abs(main.z)<.1);
  assert.ok(main.path.every(({e})=>e.fdx>.99 && !e.road.br && e.road.t==='primary'));
  for (const job of [main,...search.plan.arms]) {
    for (const [a,b] of job.next) assert.ok(a.b===b.a && through(a,b));
  }
  fix.x=3000; fix.speed=0; fix.fx=-1;
  search.update(tr,107,5);
  assert.ok(search.plan.main.x>main.x+200 && search.plan.local.x===-1);
  search.update(tr,127,5);
  const end = search.plan.main.x;
  search.update(tr,133,5);
  assert.equal(search.plan.main.x,end);
  search.observe({...fix,x:-1,speed:11,fx:1},134);
  search.update(tr,134,5);
  assert.ok(search.plan.main.x<main.x);
});

test('overlapping lanes on different decks use the observed elevation',()=>{
  const tr = network();
  const terrain = {heightAt:()=>0};
  tr.world = {terrain};
  for (const e of tr.edges) {
    const h = e.road.br ? 7 : 0;
    e.road._prof={terrain,cor:true,ready:true,n:2,ds:2600,y:[h,h]};
  }
  for (const y of [0,7]) {
    const search = new PatrolSearch();
    search.observe({x:-2,y,z:1,car:{},fx:1,fz:0,speed:30},100);
    search.update(tr,100,2);
    assert.ok(search.plan.main.path.every(({e})=>!!e.road.br===(y===7)));
  }
});

test('a forward unit actually drives onto the assigned slip road without reversing or a jump',t=>{
  const r = rig();
  t.after(r.close);
  r.world.buildingAt = (x,z)=>x< -75 && x> -78 && Math.abs(z)<3;
  wanted.add('zabiti_policisty');
  r.step(61);
  const {police} = r;
  const car = police.units.find(u=>u.slot===3);
  assert.equal(car.search?.kind,'exit');
  assert.ok(police.units.some(u=>u.search?.kind==='main' && u.x>210));
  assert.ok(police.units.some(u=>u.search?.kind==='local' && u.x<0));
  const x = car.x;
  for (let i=0;i<130;i++) {
    const {x,z,heading,speed} = car;
    r.step();
    const d = Math.hypot(car.x-x,car.z-z);
    assert.ok(d<=.05*Math.max(speed,car.speed)+1e-5);
    assert.ok(Math.abs(Math.sin(car.heading-heading))<=d*.4+.001);
  }
  assert.ok(car.x>x && car.z< -4 && car.edge.road.t==='primary_link',JSON.stringify([x,car.x,car.z]));
  assert.equal(wanted.stars(),3);
});

test('an occupied rear slot can be relieved during a live chase, only off camera, with no extra active unit',t=>{
  const r = rig(), {police,traffic,me,step} = r;
  t.after(r.close);
  me.x=-150;
  wanted.add('prepadeni');
  step(48);
  const tail = police.units.find(u=>u.slot===1);
  assert.ok(tail && tail.x>0);
  // Both responders have fallen behind. Stage this starting state only.
  const e = traffic.edges.find(e=>e.a.x===-1600 && e.b.x===0);
  me.x=-10;
  for (const u of police.units) {
    const x = u.slot ? -235 : -95;
    const pose = {x,z:2,speed:26,heading:east};
    Object.assign(u,pose,{s:x+1600,edge:e,nextEdge:null,seg:0});
    Object.assign(u.car,pose);
  }
  traffic._visible = ()=>true;
  police._recruitAt=0;
  step();
  assert.ok(police.sees && !tail.release);
  traffic._visible = x=>x<350;
  for (let k=0;k<110 && !tail.release;k++) {
    me.x+=1.5;
    step();
  }
  assert.ok(tail.release && !tail.car.siren && police.cars.includes(tail.car));
  assert.equal(police.units.length,2);
  assert.ok(police.units.some(u=>u.x>350 && u.search?.kind==='main' && u.car.siren));
});

function escape(dir) {
  const {police,world,traffic,me,step,close} = rig();
  try {
    const e = traffic.edges.find(e=>e.a.x===-1600 && e.b.x===0);
    const car = traffic.spawnPatrol(-59,2,east);
    car.ai={edge:e,s:1541,seg:0,laneOff:2};
    car.speed=20;
    traffic.patrols.add(car);
    traffic.cars.add(car);
    traffic.steal = c=>{traffic.patrols.delete(c);traffic.cars.delete(c);c.ai=null;};
    wanted.add('zabiti_policisty');
    me.x=-39;
    step();
    assert.ok(police.sees);
    // The following car still sees the driver until the corner.
    for (let i=0;i<26;i++) { me.x+=1.5; step(); }
    assert.ok(police.sees && wanted.seen());
    const fix = {...police.search.fix};
    // Occluded after turning either way. All remaining measurements use
    // the real wanted clock, including retirement and expiry.
    world.buildingAt = (x,z)=>Math.abs(x)>3 && Math.abs(z)>3.5 && Math.abs(z)<46;
    const trace = [];
    for (let i=0;i<1260;i++) {
      const arc = Math.min(500,7+i*(dir>0 ? 1.5 : .85));
      me.z=dir*Math.min(50,arc);
      me.x=Math.min(0,50-arc);
      me.heading=arc>50 ? Math.PI/2 : dir>0 ? Math.PI : 0;
      me.speed=arc<500 ? (dir>0 ? 30 : 17) : 0;
      step();
      assert.equal(police.sees,false,JSON.stringify([i,dir,police.units.filter(u=>u.sees).map(u=>[u.x,u.z])]));
      if (i===100) {
        assert.ok(wanted.searching());
        assert.deepEqual(police.search.fix,fix);
      }
      if (i===710) assert.ok(!police.search.fix && !police.units.length && wanted.stars()===3);
      if (i%20===0) trace.push(police.units.map(u=>[u.slot,u.x,u.z,u.speed,u.search?.x,u.search?.z]));
    }
    assert.equal(wanted.stars(),0);
    assert.ok(!police.units.length && !police.search.fix && !police.recognition.active);
    return trace;
  } finally { close(); }
}

test('opposite unseen turns, different speeds, identical patrols and an actual escape',()=>{
  assert.deepEqual(escape(-1),escape(1));
});

test('a cold search is dormant until an actual close encounter, then resets on clear',t=>{
  const r = rig(), {police,me,traffic,step} = r;
  t.after(r.close);
  wanted.add('kradez');
  step();
  me.x=1950;
  step(760);
  assert.ok(wanted.searching() && !police.search.fix && !police.units.length);
  const car = traffic.spawnPatrol(1935,2,east);
  const e = traffic.edges.find(e=>e.b.x===2600);
  car.ai={edge:e,s:1935-e.a.x,seg:1,laneOff:2};
  traffic.patrols.add(car);
  traffic.steal = c=>{traffic.patrols.delete(c);c.ai=null;};
  step();
  assert.ok(car.siren && police.sees && wanted.seen() && police.search.fix.x===1950);
  wanted.clear();
  step();
  assert.ok(!car.siren && !police.search.fix && !police.units.length);
});

test('Pardubice road data: Rychlodráha, Nádražní exit and the divided road north to the motorway',async()=>{
  await loadAround(city,450,0);
  const tr = new Traffic(city,stubVehicles());
  for (const [x,z,name] of [[599,-57,'Hlaváčova'],[1867,20,'Kapitána Jaroše'],[-824,-1185,'Nádražní'],[-791,-2543,'']]) {
    const e = tr.edges.find(e=>Math.hypot(x-e.a.x,z-e.a.z)<1.5 && e.len>100 && (x>0 ? e.fdx>.5 : e.fdz<-.4));
    assert.ok(e && (e.road.n ?? '')===name);
    const p = laneAt([{e,base:0}],0,0,45,1.6,{});
    const search = new PatrolSearch();
    search.observe({...p,car:{},fx:p.dx,fz:p.dz,speed:32},100);
    search.update(tr,100,5);
    const {main,arms} = search.plan;
    assert.ok((main.x-p.x)*p.dx+(main.z-p.z)*p.dz>330);
    assert.ok(main.path.filter(l=>l.base>0).every(l=>['primary','trunk'].includes(l.e.road.t)));
    if (x<0) assert.ok(arms.some(arm=>arm.kind==='exit' && arm.path.some(l=>l.e.road.t==='primary_link')));
    if (z< -2500) assert.ok(main.path.some(l=>l.e.road.t==='trunk'));
    const entry = search.entry(tr,2,[]);
    assert.ok(entry && main.offsets.get(entry.e)+entry.s>200 && !entry.e.road.br);
  }
});
