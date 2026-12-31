import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { hullContains, hullPushOut } from '../js/carhull.js';
import { besideCar, retry } from '../js/story-retry.js';
import { farm, city, dist, start } from '../js/heist-route.js';
import { rideScript } from '../js/heist-ride.js';
import { walkHome } from '../js/prologue-walk.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene, Group }=await import('three');
const { Vehicles }=await import('../js/vehicles.js');
const { Player }=await import('../js/player.js');
const { createHeist }=await import('../js/heist.js');
const { meetVasek }=await import('../js/prologue-parking.js');
const { house, doorAt }=await import('../js/prologue-house.js');
const { storyClock }=await import('../js/prologue-clock.js');
const { installDummies }=await import('../js/characters/dummy.js');
const wanted=await import('../js/wanted.js');
installDummies();

// Keep the real scene, cast, car seats and story controllers. Only the DOM
// and the flat street under the actors are stand-ins.
function fixture(t) {
  const scene=new Scene(), fleet=new Vehicles(scene);
  const player=new Player(scene,0,0,0,'memory-test');
  const car=fleet.add('octaviaCombi',0,0,0);
  const world={walkY:()=>0,heightAt:()=>0,terrain:{heightAt:()=>0,ready:()=>true},
    surfaceY:()=>({y:0}),collide:(p,r)=>hullPushOut(p,r,car)};
  const map={setWaypoint(x,z){this.at={x,z};}};
  const canvas=document.createElement;
  const fields=Array.from({length:6},()=>({parentElement:{}}));
  const node=()=>({style:{},classList:{toggle(){},remove(){}},append(){},remove(){},
    querySelectorAll:()=>fields,querySelector:()=>({})});
  document.createElement=tag=>tag==='canvas'?canvas(tag):node();
  document.body=node();
  document.getElementById=()=>null;
  retry.isolate({replay:true});
  wanted.reset();
  t.after(()=>{
    wanted.reset();
    retry.isolate(null);
    storyClock.release();
    player.dispose();
    for (const c of fleet.cars) fleet.remove(c);
    document.createElement=canvas;
    delete document.body;
    delete document.getElementById;
  });
  return {scene,fleet,player,car,world,map,fields};
}

test('7A Vašek waits, faces a straggler and resumes round either side of the estate',()=>{
  const door=doorAt(0,-1);
  for (const heading of [0,Math.PI,Math.PI/2,-Math.PI/2]) {
    const car={...house.kerb,z:house.kerb.z+13,heading,wid:1.9,len:4.7};
    const friend={group:new Group(),walk(){},standPose(){}};
    const player={pos:besideCar(car,-1.7)};
    const world={walkY:()=>0,collide:(p,r)=>hullPushOut(p,r,car)};
    const walk=walkHome(friend,player,car,world,door);
    const {position:p,rotation}=friend.group;
    for(let i=0;i<130;i++) walk.step(.05);
    const stopped=p.clone();
    assert.ok(dist(p,door)>3);
    player.pos.z+=8;
    for(let i=0;i<100;i++) assert.ok(walk.step(.05));
    assert.ok(p.equals(stopped));
    assert.equal(rotation.y,Math.atan2(p.x-player.pos.x,p.z-player.pos.z));
    player.pos={x:p.x,z:p.z+2};
    assert.equal(walk.step(.05),false);
    player.pos={...door};
    assert.equal(walk.canEnter(),false);
    for(let i=0;i<420 && !walk.canEnter();i++) {
      const old=p.clone();
      walk.step(.05);
      assert.ok(dist(old,p)<.08);
      assert.ok(!hullContains(car,p.x,p.z,.32));
    }
    assert.equal(walk.canEnter(),true,String(heading));
  }
});

test('7A walking to the house without the estate cannot teleport Vašek from the station',t=>{
  const {scene,world,map,player,car,fields}=fixture(t);
  const part=meetVasek(car,scene,world,map,()=>assert.fail(),player);
  try {
    part.update(player,.05);
    assert.ok(part.skip());
    const friend=car.seats[1];
    assert.ok(part.driving(car));
    Object.assign(player.pos,doorAt(0,-1));
    part.update(player,.05);
    assert.equal(car.seats[1],friend);
    assert.equal(map.at.x,car.x);
    assert.match(fields[1].textContent,/Vrať se/);
    assert.equal(part.use(),false);
    Object.assign(car,house.kerb,{z:house.kerb.z+12});
    Object.assign(player.pos,besideCar(car,-1.65));
    part.update(player,.05);
    assert.equal(car.seats[1],null);
    assert.ok(dist(friend.group.position,car)<2);
    Object.assign(player.pos,doorAt(0,-1));
    assert.equal(part.use(),false);
    for(let i=0;i<260;i++) part.update(player,.05);
    assert.equal(part.use(),true);
  } finally { part.close(); }
});

for (const cause of ['damage','sinking']) test('7A '+cause+' hands off immediately and once to the failure card',t=>{
  const {scene,world,map,player,car,fields}=fixture(t);
  const failures=[];
  const part=meetVasek(car,scene,world,map,()=>assert.fail(),player,reason=>failures.push(reason));
  try {
    car[cause]=cause==='damage'?1:true;
    part.update(player);
    assert.deepEqual(failures,['estate']);
    assert.match(fields[0].textContent,/Mise selhala/);
    assert.match(fields[1].textContent,/kombík/);
    assert.match(fields[2].textContent,/Kolína/);
    part.update(player);
    assert.deepEqual(failures,['estate']);
    assert.equal(part.finished,false);
  } finally { part.close(); }
});

test('7B changing sides lets the passenger out but waits for Jarda before driving',()=>{
  const van={...farm.van,speed:0,mesh:{parent:{}},seats:[]};
  const farmer={stage:'swap',van,man:{}};
  const player={inCar:van,pos:{...van}};
  let driver, hint, pin;
  const failures=[];
  const ride=rideScript({player,farmer,talk:{run(){}},goal:p=>pin=p,
    hud:{action(){},guide:(_,text)=>hint=text},
    host:{driving:()=>driver,fail:reason=>failures.push(reason)}});
  ride.update(.05);
  assert.equal(ride.use(),false);
  player.inCar=null;
  ride.update(.05);
  assert.equal(ride.use(),true);
  assert.match(hint,/Počkej na Jardu/);
  farmer.stage='shotgun';
  van.seats[1]=farmer.man;
  assert.equal(ride.use(),false);
  driver=player.inCar=van;
  ride.update(.05);
  assert.equal(ride.stage,'drive');
  driver=player.inCar=null;
  ride.update(.05);
  assert.equal(pin,van);
  assert.match(hint,/Vrať se/);
  driver=player.inCar=van;
  ride.update(.05);
  assert.notEqual(pin,van);
  assert.deepEqual(failures,[]);
  van.seats[1]=null;
  ride.update(.05);
  assert.deepEqual(failures,['jarda']);
});

test('7B failures at the villa and after the theft return to the start without the Mercedes',t=>{
  const {scene,world,map,player,car,fleet}=fixture(t);
  const failures=[], input={keys:new Set()};
  const host={driving:()=>player.inCar,kombi:()=>car,addCar:(...args)=>fleet.add(...args),
    removeCar:c=>fleet.remove(c),fail:why=>failures.push(part.failText(why))};
  const part=createHeist({scene,world,map,player,host,input,traffic:{},complete:()=>assert.fail()});
  try {
    part.rehearse('villa');
    wanted.add('vniknuti');
    assert.equal(wanted.stars(),1);
    part.update(.05);
    part.update(.05);
    assert.equal(failures.length,1);
    assert.match(failures[0][0],/Policie/);
    assert.match(failures[0][1],/Dražkovickou/);
    wanted.clear();
    const first = part.job.car.car;
    assert.deepEqual(part.rewind(),start);
    assert.equal(part.stage,'wake');
    assert.ok(!fleet.cars.has(first));
    part.rehearse('villa');
    assert.equal(part.stage,'theft');
    const merc=part.job.car;
    merc.key();
    player.setInCar(merc.car);
    input.keys.add('KeyE');
    for(let i=0;i<55;i++) part.update(.05);
    assert.equal(part.stage,'run');
    Object.assign(merc.car,city.anpr);
    part.update(.05);
    assert.ok(wanted.stars()>0);
    assert.equal(failures.length,1);
    player.setInCar(null);
    player.pos.x+=250;
    part.update(.05);
    assert.equal(failures.length,2);
    assert.match(failures[1][0],/Mercedes/);
    assert.deepEqual(part.rewind(),start);
    assert.equal(part.stage,'wake');
    assert.ok(!fleet.cars.has(merc.car));
  } finally {
    player.setInCar(null);
    part.close();
  }
});
