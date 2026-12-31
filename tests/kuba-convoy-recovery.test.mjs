import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { bodyGap } from '../js/traffic-clearance.js';
import { STATION, distance } from '../js/welcome/kuba/route.js';
import { course } from '../js/welcome/story/m2/drive/road.js';
import { offset, pickup, start } from '../js/welcome/story/m2/drive/site.js';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const { convoy }=await import('../js/welcome/story/m2/drive/convoy.js');

function setup(dt=.05) {
  const cars=new Set(), calls=[], signs=new Set();
  const traffic={people:[],patrols:new Set()};
  const world={surfaceY:()=>({y:0,road:true})};
  const ctx={vehicles:{cars},player:{pos:start},traffic,world};
  const spots=pickup(ctx);
  const road=course(spots.kuba);
  function add(p,options={}) {
    const mesh={visible:true,position:{set(){}},rotation:{}};
    const c={x:p.x,z:p.z,y:0,heading:p.h,len:4.45,wid:1.86,speed:0,steer:0,mesh,...options};
    cars.add(c);
    return c;
  }
  const lead=add(spots.kuba), car=add(spots.player,{len:4.32});
  const trip=convoy(ctx,{target(){},hint(){}},{say:id=>calls.push(id)},lead,car,'E');
  const stats={s:0,side:0,back:0,min:0,max:0,closest:Infinity};
  function move(p) { Object.assign(car,{x:p.x,z:p.z,heading:p.h}); }
  function tick() {
    const old={...lead}, player={...car};
    assert.equal(trip.step(dt),undefined);
    assert.deepEqual(car,player,'the controller moved the Mazda');
    const q=road.project(lead);
    stats.s=q.s;
    stats.side=q.side;
    stats.min=Math.min(stats.min,q.side);
    stats.max=Math.max(stats.max,q.side);
    const d=distance(lead,old);
    if (lead.speed<0) {
      assert.ok(lead.speed>=-1.501 && old.speed<=0 && q.side**2<.001);
      stats.back+=d;
    }
    if (lead.blink) signs.add(lead.blink);
    if (q.s>180 && q.s<320) {
      const dh=lead.heading-old.heading;
      assert.ok(Math.abs(Math.atan2(Math.sin(dh),Math.cos(dh)))<=d*.26+.002,'turn on the spot');
      assert.ok(d<Math.abs(lead.speed)*dt+.025,'discontinuous motion');
      for (const c of cars) {
        if (c===lead || c.y>4 || !c.mesh.visible) continue;
        const gap=bodyGap(lead.x,lead.z,lead.heading,lead.len,lead.wid,c.x,c.z,c.heading,c.len,c.wid);
        assert.ok(gap>.15,'body overlap at '+JSON.stringify(q));
        stats.closest=Math.min(stats.closest,gap);
      }
    }
  }
  function run(seconds) { for (let i=0;i<Math.round(seconds/dt);i++) tick(); }
  function until(fn,seconds=25) {
    for (let i=0;i<seconds/dt && !fn();i++) tick();
    assert.ok(fn(),JSON.stringify({...stats,speed:lead.speed,blink:lead.blink}));
  }
  function approach() {
    for (let i=0;i<30/dt && stats.s<210;i++) {
      if (stats.s>25) move(road.at(stats.s-24));
      tick();
    }
    assert.ok(stats.s>=210);
    move(road.at(195));
    signs.clear();
  }
  return {add,lead,car,road,move,run,until,approach,traffic,world,stats,calls,cars,signs,trip};
}

for (const dt of [.05,1/60]) test('reverse, clear a stopped car and rejoin at '+Math.round(1/dt)+' Hz',()=>{
  const {add,road,stats,approach,until,signs,lead}=setup(dt);
  add(road.at(230));
  approach();
  until(()=>stats.s>265);
  assert.ok(stats.back>1 && stats.back<5.1);
  assert.ok(stats.min< -2.3 && stats.closest>.32);
  assert.ok(Math.abs(stats.side)<.01 && lead.speed>5);
  assert.ok(signs.has(-1) && signs.has(1));
});

test('a stopped queue needs space beyond the last car, then the lane is reusable',()=>{
  const {add,road,stats,approach,until,run,cars,lead}=setup();
  for (const s of [230,237,244]) add(road.at(s));
  const closing=add(road.at(255),{speed:2});
  approach();
  run(15);
  assert.ok(stats.s<226 && !stats.back && Math.abs(stats.side)<.01);
  cars.delete(closing);
  until(()=>stats.s>242);
  assert.ok(Math.abs(stats.side)>2 && stats.back>1);
  until(()=>stats.s>265);
  assert.ok(Math.abs(stats.side)<.01 && lead.speed>5);
});

test('oncoming traffic and a closed shoulder prevent a pass, then a short queue clears itself',()=>{
  const {add,road,world,stats,approach,run,until,cars}=setup();
  const queue=add(road.at(230)), p=road.at(299);
  add(offset(p,-3,0),{heading:p.h+Math.PI,speed:16});
  world.surfaceY=(x,z)=>({y:0,road:road.project({x,z}).side<1.6});
  approach();
  run(13);
  assert.ok(stats.s<226 && !stats.back);
  cars.delete(queue);
  until(()=>stats.s>250);
  assert.ok(!stats.back && Math.abs(stats.side)<.01);
});

test('use the open side around a skewed vehicle and ignore traffic on another deck',()=>{
  const {add,road,stats,approach,until}=setup();
  const p=road.at(230);
  add(offset(p,-.75,0),{heading:p.h+.24});
  add(offset(p,2,0),{y:7});
  approach();
  until(()=>stats.s>258);
  assert.ok(stats.max>2 && Math.abs(stats.side)<.01);
});

test('a pedestrian stepping behind a reversing Nissan suspends the manoeuvre',()=>{
  const {add,road,stats,approach,until,traffic,run,lead}=setup();
  add(road.at(230));
  approach();
  until(()=>lead.speed<-.4);
  const before=stats.s;
  traffic.people.push({...road.at(before-4),gy:0});
  run(2);
  assert.equal(lead.speed,0);
  assert.equal(stats.s,before);
  traffic.people.length=0;
  until(()=>stats.s>260);
  assert.ok(Math.abs(stats.side)<.01);
});

test('a late oncoming car closes the gap during reverse, without a second run-up',()=>{
  const {add,road,stats,approach,until,world,run,lead,cars}=setup();
  add(road.at(230));
  world.surfaceY=(x,z)=>({y:0,road:road.project({x,z}).side<1.6});
  approach();
  until(()=>lead.speed<-.4);
  const p=road.at(278);
  const opposing=add(offset(p,-3,0),{heading:p.h+Math.PI,speed:14});
  run(4);
  const stopped=stats.s, back=stats.back;
  run(5);
  assert.equal(stats.s,stopped);
  assert.ok(Math.abs(stats.side)<.01 && back>1);
  cars.delete(opposing);
  until(()=>stats.s>260);
  assert.ok(stats.back<back+.01 && stats.min< -2.3);
});

test('give a crossing bus room once, stay put while boxed in and drive on when it clears',()=>{
  const {add,road,stats,approach,until,run,cars}=setup();
  const p=road.at(230);
  const bus=add(p,{heading:p.h+Math.PI/2,len:12,wid:2.55});
  approach();
  until(()=>stats.back>2.45);
  run(6);
  assert.ok(stats.back<2.6 && Math.abs(stats.side)<.01);
  cars.delete(bus);
  until(()=>stats.s>260);
});

test('the Mazda at the rear limits reverse, and the Mazda in front never triggers a pass',()=>{
  const {add,road,stats,approach,until,move,run,cars,lead}=setup();
  const queue=add(road.at(230));
  approach();
  until(()=>lead.speed<.5);
  move(road.at(stats.s-5.3));
  run(9);
  assert.equal(stats.back,0);
  cars.delete(queue);
  move(road.at(245));
  run(15);
  assert.ok(stats.s<241 && lead.speed<.1 && !stats.back);
  move(road.at(203));
  until(()=>stats.s>260);
});

test('red lights and a legitimate signal queue never trigger recovery or a jam failure',()=>{
  const {add,road,stats,approach,traffic,run,until,cars}=setup();
  const q=add(road.at(230),{ai:{sigQ:true}});
  const a=road.at(190), b=road.at(275);
  const edge={pts:[[a.x,a.z],[b.x,b.z]],sig:{},sigStop:50};
  traffic.edgesNear=(x,z,visit)=>visit(edge);
  traffic.lightOf=()=>2;
  approach();
  run(10);
  traffic.lightOf=()=>0;
  run(70);
  assert.ok(!stats.back && stats.s<226);
  cars.delete(q);
  until(()=>stats.s>255);
});

test('a recovered convoy still parks in the last free pair behind an occupied GPS pin',()=>{
  const {add,road,stats,approach,until,move,trip,lead,calls,run}=setup();
  add(road.at(230));
  const parked=add({...STATION,h:-1.55});
  approach();
  until(()=>stats.s>260);
  assert.ok(stats.back>1);
  move(road.at(road.length-21));
  until(()=>calls.includes('park'),40);
  assert.ok(distance(lead,parked)>5 && distance(trip.bay,parked)>5);
  move({...trip.bay,h:-1.55});
  run(1);
  assert.ok(trip.ready);
});
