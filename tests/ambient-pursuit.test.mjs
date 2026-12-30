import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import * as wanted from '../js/wanted.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene} = await import('three');
const {Vehicles} = await import('../js/vehicles.js');
const {Police} = await import('../js/police.js');
const {Traffic} = await import('../js/traffic.js');
const {AmbientPursuit} = await import('../js/ambient-pursuit.js');
const {shootTyre} = await import('../js/ambient-pursuit-effects.js');

// Use the game's actual wheels, collision ray, reactive traffic and police
// controller. Only the map, time, orders to the speakers and RNG are fixed.
function fixture(t,roll=0) {
  wanted.reset();
  const scene = new Scene(), vehicles = new Vehicles(scene);
  const player = {pos:{x:10,z:0,y:0}};
  const world = {scene,walkY:()=>0,buildingAt:()=>false};
  const roads = [{t:'primary',w:7,d:1,v:50,p:[[0,300],[0,-700]]}];
  const traffic = new Traffic({roads,signals:[],onTileLoaded(){}},vehicles);
  let time=100;
  traffic.clock=()=>time;
  traffic._simT=time;
  traffic.setViewer({x:10,z:0,dirX:0,dirZ:-1,hideR:220});
  traffic._scanT=Infinity;
  traffic.maxCars=0;
  traffic.actors=[];
  const e=traffic.edges.find(e=>e.fdz<0);
  const p=traffic._sched('0,0/0',4321,time,1,e,220);
  p.routeM=p.routeEnd=700;
  p.kind='octavia';
  traffic._nomTo(p,time);
  traffic._attach(p,time,traffic._nomPose(p,time));
  const car=p.car;
  const police = new Police({scene,city:world,traffic,vehicles,wanted,rnd:()=>.4,
    cars:()=>[...vehicles.cars],vitals:{down:()=>false,damage:()=>assert.fail('player hurt')}});
  police.clock=()=>time;
  const pursuit = new AmbientPursuit({traffic,player,police,wanted,world,random:()=>roll});
  const voices=[],reports=[];
  police.gunfire.onReport=(...args)=>reports.push(args);
  pursuit.audio.say=name=>voices.push(name);
  function tick(seconds) {
    const dt=1/30;
    for (let i=0;i<Math.round(seconds/dt);i++) {
      time+=dt;
      pursuit.update(dt);
      traffic.blockers=police.blockers;
      traffic.update(dt,player.pos,null);
      const state={...player.pos,onFoot:true,car:null,police};
      wanted.update(dt,state);
      police.update(dt,state);
    }
  }
  t.after(()=>{
    pursuit.clear(true);
    police.dispose();
    for (const c of vehicles.cars) vehicles.remove(c);
    wanted.reset();
  });
  return {pursuit,traffic,police,player,car,p,world,voices,reports,tick};
}

test('patrol follows a real driver, punctures the rear tyre, stops and addresses the driver',t=>{
  const {pursuit,police,car,p,tick,voices,reports}=fixture(t);
  assert.ok(pursuit.start());
  const patrol=pursuit.patrol;
  assert.equal(pursuit.suspect,car);
  assert.equal(pursuit.start(),false);
  assert.ok(patrol.siren);
  const z=patrol.z;
  tick(3);
  assert.equal(pursuit.phase,'chasing');
  assert.ok(patrol.z<z-25 && car.z<patrol.z);
  assert.equal(police.units.length,0);
  assert.ok(police.cars.includes(patrol));
  tick(4);
  assert.equal(reports.length,1);
  assert.ok(pursuit.shot && car.flats?.rear===1 && !car.flats.front);
  assert.ok(p.ambientStop && Math.abs(car.speed)<.35);
  tick(5);
  assert.equal(pursuit.phase,'talking');
  assert.equal(police.officers.out.length,2);
  assert.ok(Math.abs(patrol.speed)<.35 && patrol.z-car.z>4.7);
  assert.deepEqual(voices,['voice_police_driver_stop','voice_police_out','voice_police_hands']);
  tick(10);
  assert.ok(p.ambientStop && Math.abs(car.speed)<.35);
  tick(8);
  assert.equal(pursuit.phase,'idle');
  assert.equal(wanted.stars(),0);
  assert.ok(!patrol.siren && !p.ambientStop && !p.ambientChase);
  assert.equal(p.vK,1);
  assert.ok(car.flats?.rear===1 && car.speed>0 && car.speed<=9.05);
});

test('a compliant driver brakes without a shot',t=>{
  const {pursuit,car,tick,reports}=fixture(t,.5);
  assert.ok(pursuit.start());
  tick(9);
  assert.equal(pursuit.phase,'talking');
  assert.ok(!car.flats && reports.length===0);
  assert.equal(wanted.stars(),0);
});

test('a blocked lane prevents firing, even on the shooting branch',t=>{
  const {pursuit,car,tick,reports,world}=fixture(t);
  world.solidAt=()=>true;
  assert.ok(pursuit.start());
  tick(10);
  assert.ok(!car.flats && reports.length===0);
  assert.equal(wanted.stars(),0);
});

test('a player crossing the line of fire prevents a shot, including on a clear street',t=>{
  const {pursuit,player,car,tick,reports}=fixture(t);
  assert.ok(pursuit.start());
  tick(3);
  player.pos.x=car.x+1;
  player.pos.z=(pursuit.patrol.z+car.z)/2;
  assert.equal(shootTyre(pursuit.ctx,pursuit.patrol,car),false);
  assert.ok(!car.flats && reports.length===0);
  player.pos.x=10;
  assert.equal(shootTyre(pursuit.ctx,pursuit.patrol,car),true);
  assert.equal(wanted.stars(),0);
});

test('a fallback entry in view is cancelled before a patrol appears',t=>{
  const {pursuit,police,traffic,p}=fixture(t);
  // The unoccupied lane centre is hidden, the actual right lane is visible.
  traffic._visibleForAttach=x=>x>1;
  assert.ok(!pursuit.start());
  assert.ok(!p.ambientChase && !p.ambientStop);
  assert.equal(police.cars.length,0);
  assert.equal(traffic._sirens.size,0);
});

test('an escaping driver continues, reset disposes the patrol, and a real warrant has priority',t=>{
  const {pursuit,police,p,tick}=fixture(t,.95);
  assert.ok(pursuit.start());
  tick(8);
  assert.equal(pursuit.phase,'chasing');
  assert.ok(!p.ambientStop);
  pursuit.clear(true);
  pursuit.clear(true);
  assert.equal(police.cars.length,0);
  assert.ok(!p.ambientChase);
  wanted.add(30,'test');
  assert.ok(!pursuit.start());
});

test('never commandeer fixed trips, a visible spawn, an occupied car or a multiplayer trip',t=>{
  const {pursuit,traffic,p,car}=fixture(t);
  p.fixed={};
  assert.ok(!pursuit.start());
  p.fixed=null;
  traffic.street={};
  assert.ok(!pursuit.start());
  traffic.street=null;
  traffic.setViewer({x:10,z:0,dirX:0,dirZ:1,hideR:220});
  assert.ok(!pursuit.start());
  traffic.setViewer(null);
  assert.ok(pursuit.start());
  traffic.steal(car);
  assert.ok(!pursuit.update(.05));
  assert.ok(!p.ambientStop && !p.ambientChase);
});

test('a live player pursuit takes priority without clearing a reassigned unit',t=>{
  const {pursuit,p,tick}=fixture(t,.5);
  assert.ok(pursuit.start());
  tick(4.5);
  const patrol=pursuit.patrol;
  assert.ok(p.ambientStop);
  patrol.pursuit.cordon=null;
  wanted.add(30,'test');
  assert.ok(!pursuit.update(1/30));
  assert.ok(!p.ambientStop && !p.ambientChase);
  assert.ok(patrol.siren && !patrol.pursuit.release);
});
