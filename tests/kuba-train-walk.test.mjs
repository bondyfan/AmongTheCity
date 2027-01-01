import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { blank, parse, serialize, welcomeState } from '../js/savegame.js';
import { distance } from '../js/welcome/kuba/route.js';
import { STATION_DROPOFF } from '../js/welcome/station-meet.js';
import { towardsCars } from '../js/welcome/story/m2/forecourt.js';
import { start as lot } from '../js/welcome/story/m2/drive/site.js';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const { IndoorPeople } = await import('../js/webgpu/indoor-people.js');
const { installRide } = await import('../js/trainride.js');
const { Scene } = await import('three');
const { installDummies } = await import('../js/characters/dummy.js');
const { passenger } = await import('../js/welcome/kuba/passenger.js');
const { companion,pair } = await import('../js/welcome/story/m2/train/kuba.js');
const { doors,ORIGIN,DESTINATION,walkIn,platformPath } = await import('../js/welcome/story/m2/train/station.js');
const { mount,entry } = await import('../js/welcome/story/m2/index.js');
installDummies();

const dt = .05;
const platform = {x:-12994.85,z:-861.06};
const repeat = (seconds,fn) => { for (let i=0;i<seconds/dt;i++) fn(); };
const cast = scene => scene.getObjectsByProperty('name','Kuba');
function context(p) {
  const scene = new Scene();
  const world = {walkY:()=>0,collide:()=>false,supportY:()=>0};
  return {scene,world,active:true,phone:{},game:{},trains:{},player:{pos:{...p},y:0,speed:0}};
}
function advance(player,goal,tick,speed=2.3) {
  const p = player.pos;
  const n = Math.ceil(distance(p,goal)/dt/speed);
  player.speed = speed;
  for (let i=n;i>0;i--) {
    p.x += (goal.x-p.x)/i;
    p.z += (goal.z-p.z)/i;
    tick();
  }
  player.speed = 0;
}
function waiting(mesh,p,tick) {
  repeat(4,tick);
  const before = mesh.position.clone();
  repeat(8,tick);
  assert.ok(distance(before,mesh.position)<.001,'no walking off during a delay');
  assert.ok(distance(before,p)<2.2 && distance(before,p)>.45,'within speaking distance');
  assert.ok(Math.cos(mesh.rotation.y-Math.atan2(before.x-p.x,before.z-p.z))>.99,'looks at the player');
}

test('Pardubice keeps the live passenger close at the entrance, board and platform',()=>{
  const ctx = context(STATION_DROPOFF);
  const person = passenger(ctx,{x:134.6,z:-72.2});
  ctx.takeStationPassenger = () => person;
  const kuba = companion(ctx);
  assert.equal(kuba.passenger,person);
  const {mesh,pos} = person.body;
  for (const goal of [...walkIn,...platformPath(4)]) {
    const tick = () => {
      const old = {...pos};
      kuba.follow(dt,goal);
      assert.ok(distance(old,pos)<=5.6*dt+.001);
      assert.equal(distance(mesh.position,pos),0);
    };
    advance(ctx.player,goal,tick,goal===walkIn[2] ? 5.6 : 2.3);
    waiting(mesh,ctx.player.pos,tick);
    assert.equal(cast(ctx.scene).length,1);
  }
  kuba.dispose();
  assert.equal(cast(ctx.scene).length,0);
});

test('changing your mind in Pardubice keeps the same passenger for reboarding',()=>{
  const ctx = context({x:4,z:3.4});
  const f = {x:0,z:0,y:.5,c:1,s:0,side:1,enabled:[true],spec:{doors:[4],seats:[2]}};
  const train = {halted:true,stopName:ORIGIN,frames:[f],closed:0};
  const seat = pair(train,{i:0,u:4});
  const kuba = companion(ctx,{x:5,z:3.6});
  const {mesh,pos} = kuba.passenger.body;
  for (const delay of [.5,6]) {
    ctx.trains.riding = train;
    repeat(delay,()=>kuba.ride(dt,seat));
    ctx.trains.riding = null;
    const door = doors(train)[0];
    kuba.leave(door);
    waiting(mesh,ctx.player.pos,()=>{
      const old = {...pos};
      kuba.follow(dt,door.outside);
      assert.ok(distance(old,pos)<.3);
    });
    assert.equal(ctx.scene.getObjectByName('Kuba'),mesh);
  }
  kuba.dispose();
});

for (const early of [false,true]) test(early ? 'player alights before Kuba' : 'Kuba waits clear of the only enabled door',()=>{
  const ctx = context({x:4,z:3.4});
  ctx.world.supportY = () => .15;
  const f = {x:0,z:0,y:.5,c:1,s:0,side:1,enabled:[true,true],spec:{doors:[-4,4],seats:[2]}};
  class Trains {}
  installRide(Trains);
  ctx.trains = new Trains();
  ctx.world.rideDeck = ctx.trains.deck;
  Object.assign(f.spec,{passenger:true,width:3,front:9,back:-9});
  const passengerLight = {profile:'train-person'};
  const cars = [{coach:{model:{passengerLight}}}];
  const train = ctx.trains.riding = {halted:true,stopName:ORIGIN,frames:[f],cars,x:0,z:0,length:20,closed:0};
  const seat = pair(train,{i:0,u:4});
  const kuba = companion(ctx,{x:5,z:3.6});
  const {mesh,pos} = kuba.passenger.body;
  const ride = () => kuba.ride(dt,seat);
  const step = fn => {
    const old = {...pos};
    fn();
    assert.ok(distance(old,pos)<.3,'no jump at a door or scene boundary');
    assert.equal(distance(pos,mesh.position),0);
  };
  repeat(7,()=>step(ride));
  const people = new IndoorPeople();
  const skin = mesh.getObjectByProperty('isSkinnedMesh',true);
  function light() {
    mesh.updateMatrixWorld(true);
    people.begin(ctx.world);
    return people.forMesh(skin,skin.material);
  }
  assert.equal(light(),passengerLight,'Kuba shares the coach lighting at his seat');
  train.stopName = DESTINATION;
  f.side = -1;
  f.enabled = [true,false];
  const exit = doors(train)[0];
  Object.assign(ctx.player.pos,{x:0,z:0});
  repeat(early ? 1 : 8,()=>step(ride));
  if (!early) {
    assert.ok(distance(pos,exit.outside)<1.4);
    const hold = {...pos};
    repeat(20,ride);
    assert.equal(distance(pos,hold),0);
  }
  ctx.trains.riding = null;
  Object.assign(ctx.player.pos,exit.outside);
  kuba.leave(exit);
  f.x += 120;
  const goal = {x:-24,z:-3.4};
  const tick = () => step(()=>kuba.toCars(dt));
  repeat(4,tick);
  waiting(mesh,ctx.player.pos,tick);
  assert.equal(light(),null,'outside again after leaving the coach');
  assert.equal(mesh.position.y,.15,'feet on the raised platform');
  if (early) {
    // Standing on his waiting spot must not pin both actors together.
    Object.assign(ctx.player.pos,pos);
    waiting(mesh,ctx.player.pos,tick);
  }
  advance(ctx.player,goal,tick);
  waiting(mesh,ctx.player.pos,tick);
  kuba.dispose();
});

test('one actor across checkpoint, walk, drive and cancellation, including saved restarts',t=>{
  const ctx = context(platform);
  const create = document.createElement;
  const pins = new Set();
  document.createElement = () => ({style:{},remove(){pins.delete(this);}});
  document.body = {append(e){pins.add(e);}};
  t.after(()=>{document.createElement=create;delete document.body;});
  let handoffs=0, release=0, saves=0, saved, actor;
  ctx.state = welcomeState({phase:'station',kuba:{outcome:'delivered'},next:{transfer:'train'}});
  ctx.save = () => {
    saves++;
    saved = parse(serialize({...blank(),welcome:ctx.state})).state.welcome;
    return true;
  };
  const mission = {hint(){},target(){},fail:assert.fail,complete:assert.fail};
  const legs = {
    train(_,api,kuba) {
      actor = kuba.passenger.body.mesh;
      const dispose = kuba.passenger.dispose;
      kuba.passenger.dispose = () => {release++;dispose();};
      return {update:api.complete,dispose(){}};
    },
    drive(_,api,kuba) {
      handoffs++;
      assert.equal(kuba.passenger.body.mesh,actor);
      assert.ok(distance(kuba.passenger.body.pos,ctx.player.pos)<3);
      return {update(){},dispose(){}};
    },
  };
  ctx.takeStationPassenger = () => passenger(ctx,{x:platform.x+1,z:platform.z});
  let run = mount(ctx,mission,legs);
  run.update(dt);
  assert.equal(saved.next.transfer,'drive');
  assert.equal(release,0);
  assert.equal(ctx.scene.getObjectByName('Kuba'),actor);
  delete ctx.takeStationPassenger;
  for (const restart of [false,true]) {
    if (restart) {
      ctx.state = saved;
      Object.assign(ctx.player.pos,platform);
      assert.equal(distance(entry(ctx),platform),0);
      run = mount(ctx,mission,legs);
      actor = ctx.scene.getObjectByName('Kuba');
      assert.ok(distance(actor.position,platform)<1.5);
    }
    const tick = () => {
      const old = actor.position.clone();
      run.update(dt);
      assert.equal(cast(ctx.scene).length,1);
      assert.equal(ctx.scene.getObjectByName('Kuba'),actor);
      assert.ok(distance(old,actor.position)<.3);
      assert.equal(distance(run.kubaPosition(),actor.position),0,'map follows his body, not the player or pin');
    };
    waiting(actor,ctx.player.pos,tick);
    const end = {x:-13034.1,z:-878.9};
    advance(ctx.player,end,tick,5.6);
    ctx.phone.isOpen = true;
    const frozen = actor.position.clone();
    repeat(6,tick);
    assert.equal(distance(actor.position,frozen),0);
    ctx.phone.openingMap = true;
    repeat(.4,tick);
    assert.ok(distance(actor.position,frozen)>.1,'Kuba keeps catching up with the map open');
    ctx.phone.openingMap = false;
    ctx.phone.isOpen = false;
    waiting(actor,ctx.player.pos,tick);
    for (let i=0;i<5 && towardsCars(ctx.player.pos)!==lot;i++)
      advance(ctx.player,towardsCars(ctx.player.pos),tick,restart ? 8.8 : 2.3);
    if (restart) {
      assert.equal(towardsCars(ctx.player.pos),lot);
      assert.equal(handoffs,1,'wait for Kuba when the player sprints ahead to the cars');
      assert.ok(distance(actor.position,ctx.player.pos)>3);
    }
    repeat(6,tick);
    assert.equal(handoffs,restart ? 2 : 1);
    run.dispose();
    run.dispose();
    assert.equal(run.kubaPosition(),null);
    assert.equal(pins.size,0);
    assert.equal(cast(ctx.scene).length,0);
  }
  assert.equal(release,1);
  assert.equal(saves,1);
});
