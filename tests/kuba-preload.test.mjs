import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { levelOf } from '../js/fuel.js';
import { isLocked } from '../js/carlocks.js';
import { setPlayRules } from '../js/playrules.js';
import { offset, pickup } from '../js/welcome/story/m2/drive/site.js';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene }=await import('three');
const { Vehicles }=await import('../js/vehicles.js');
const { installDummies }=await import('../js/characters/dummy.js');
const { theftTarget }=await import('../js/theft/access.js');
const { mount,stage,start }=await import('../js/welcome/story/m2/index.js');
const { mount:drive,start:lot }=await import('../js/welcome/story/m2/drive/index.js');
const { ORIGIN,DESTINATION }=await import('../js/welcome/story/m2/train/station.js');
installDummies();

const platform={x:-12994.85,z:-861.06};
function fixture(t,next={transfer:'train'},pos=start) {
  const create=document.createElement;
  document.createElement=tag=>tag==='span' ? {style:{},remove(){}} : create(tag);
  document.body={append(){}};
  const scene=new Scene(), vehicles=new Vehicles(scene), parked=[], added=[], spoken=[];
  const player={pos:{...pos},speed:0,y:0};
  const train={halted:true,stopName:ORIGIN};
  let ground=0, leg, rider, run;
  const world=vehicles.world={
    walkY:()=>ground, supportY:()=>ground, terrain:{ready:()=>!!ground},
    surfaceY:()=>({y:ground}), collide:()=>false, carHulls:()=>[],
  };
  const ctx={scene,world,vehicles,player,parked,game:{},active:true,phone:{},
    express:{train},trains:{},state:{phase:'station',next},save:()=>true,
    parkingLots:{reserveBays(test){
      this.reservedBays=test;
      return ()=>{if (this.reservedBays===test) this.reservedBays=null;};
    }},
    storyCars:{
      addCar(...args){
        const c=vehicles.add(...args);
        parked.push(c);
        added.push(c);
        return c;
      },
      removeCar(c){
        assert.ok(parked.includes(c),'released exactly once');
        parked.splice(parked.indexOf(c),1);
        vehicles.remove(c);
      },
    },
  };
  const mission={hint(){},target(){},complete:assert.fail,fail:assert.fail,
    say(id,who,words,done){spoken.push(id);done();return {stop(){}};}};
  function begin() {
    run=mount(ctx,mission,{drive,train(_,api,kuba){
      leg=api;
      rider=kuba.passenger.body;
      return {update(){},dispose(){}};
    }});
    return run;
  }
  function tick() { run.update(.05); }
  function arrive() {
    ground=218;
    player.y=ground;
    vehicles.update(.05);
    Object.assign(train,{halted:true,stopName:DESTINATION});
    tick();
  }
  function alight() {
    ctx.trains.riding=null;
    Object.assign(player.pos,platform);
    Object.assign(rider.pos,platform);
    leg.complete();
    tick();
  }
  t.after(()=>{
    document.createElement=create;
    delete document.body;
    run?.dispose();
    assert.equal(vehicles.cars.size,0);
    assert.equal(parked.length,0);
    assert.ok(!ctx.parkingLots.reservedBays);
    assert.ok(added.every(c=>!c.mesh.parent && !c.mesh.getObjectByName('Klíče 032') && !c.mesh.getObjectByName('Klíče 033')));
  });
  return {ctx,train,mission,begin,tick,arrive,alight,added,spoken};
}

test('M2 parks a real pair on separate train frames, then hands off the same keys and cars',t=>{
  const {ctx,train,begin,tick,arrive,alight,added,spoken}=fixture(t);
  const run=begin();
  ctx.trains.riding={halted:false};
  tick();
  ctx.trains.riding=train;
  tick();
  assert.equal(added.length,0);
  train.halted=false;
  tick();
  assert.equal(added.length,1);
  tick();
  assert.deepEqual(added.map(c=>c.kind),['rx7','silvia']);
  const [car,lead]=added;
  setPlayRules({mode:'single',freeroam:true,realistic:false});
  try {
    assert.ok(added.every(c=>c.storyWaiting && isLocked(c)));
  } finally { setPlayRules(null); }
  const tag=car.mesh.getObjectByName('Klíče 032');
  assert.ok(tag && lead.mesh.getObjectByName('Klíče 033'));
  for (const c of added) {
    assert.ok(c.story && !c.owned && isLocked(c) && !theftTarget(c) && c.ignition==='off');
    assert.ok(levelOf(c)>=25 && c.wheels.length===4 && c.mesh.parent===ctx.scene);
    assert.ok(ctx.parked.includes(c) && ctx.parkingLots.reservedBays(c));
    assert.ok(Math.hypot(c.x-lot.x,c.z-lot.z)<14);
  }
  arrive();
  assert.ok(added.every(c=>c.mesh.position.y===218));
  assert.equal(ctx.state.next.transfer,'train');
  alight();
  assert.equal(ctx.state.next.transfer,'drive');
  assert.deepEqual(spoken,[]);
  assert.equal(run.use(),false);
  Object.assign(ctx.player.pos,lot);
  for (let i=0;i<320 && !spoken.length;i++) tick();
  assert.deepEqual(spoken,['keys']);
  assert.equal(added.length,2);
  assert.equal(ctx.parked[0],car);
  assert.equal(ctx.parked[1],lead);
  assert.equal(car.mesh.getObjectByName('Klíče 032'),tag);
  assert.ok(run.use());
});

test('M2 cancellation after the first frame releases the Mazda and both bays',t=>{
  const {ctx,train,begin,tick,added}=fixture(t);
  const run=begin();
  ctx.trains.riding=train;
  train.halted=false;
  tick();
  run.dispose();
  tick();
  assert.equal(added.length,1);
  assert.ok(!added[0].mesh.parent);
});

test('a failed Nissan load rolls back the first car before the scene is released',t=>{
  const {ctx,train,begin,tick}=fixture(t);
  begin();
  ctx.trains.riding=train;
  train.halted=false;
  tick();
  ctx.storyCars.addCar=()=>{throw new Error('Nissan');};
  assert.throws(tick,/Nissan/);
  assert.equal(ctx.parked.length,0);
});

test('resume on the platform prepares both cars before going around the building',t=>{
  const {begin,tick,added,spoken}=fixture(t,{transfer:'drive'},platform);
  begin();
  tick();
  assert.deepEqual(added.map(c=>c.kind),['rx7','silvia']);
  assert.deepEqual(spoken,[]);
});

test('replay at the forecourt consumes the waiting pair only once',t=>{
  const {ctx,mission,begin,tick,added,spoken}=fixture(t,{transfer:'done',trainReturn:true},lot);
  const spot=pickup(ctx).kuba;
  const golf=ctx.vehicles.add('golf4',spot.x,spot.z,spot.h);
  golf.owned=true;
  const waiting=mission.waiting=stage(ctx);
  waiting.update(.05);
  waiting.update(.05);
  assert.ok(waiting.at);
  assert.equal(added.length,2);
  assert.ok(Math.hypot(waiting.at.x-lot.x,waiting.at.z-lot.z)>12);
  Object.assign(ctx.player.pos,waiting.at);
  ctx.takeStationPassenger=()=>waiting.takeKuba();
  const run=begin();
  assert.equal(waiting.takeCars(),null);
  waiting.dispose();
  for (let i=0;i<60 && !spoken.length;i++) tick();
  assert.deepEqual(spoken,['keys']);
  assert.equal(added.length,2);
  Object.assign(ctx.player.pos,offset(added[0],-1.6,1.2));
  assert.ok(run.use());
  run.dispose();
  assert.ok(ctx.vehicles.cars.has(golf));
  ctx.vehicles.remove(golf);
});
