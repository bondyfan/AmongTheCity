import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createStory } from '../js/welcome/story/controller.js';
import { nextStory, storyStart } from '../js/welcome/story/starts.js';
import { createWelcome } from '../js/welcome/flow.js';
import { handOff, departure } from '../js/welcome/next/departure.js';
import { STATION_DROPOFF } from '../js/welcome/station-meet.js';
import { start as cars } from '../js/welcome/story/m2/drive/site.js';
import { FINISH } from '../server-city/races/course.js';

register(new URL('./three-alias.mjs',import.meta.url));
const dt = 1/30;
function rig(phase='life') {
  const state = {phase,elapsed:0,kuba:{outcome:'delivered'},next:{}};
  const ctx = {
    state, game:{}, player:{pos:{x:0,z:0},y:1,grounded:true},
    get phase() { return state.phase; }, active:true, hint(){}, save:()=>true,
    phone:{close(){}},world:{walkY:()=>1},
    worldMap:{waypoint:{x:35,z:75},setWaypoint(x,z){this.waypoint = x==null ? null : {x,z};}},
  };
  return ctx;
}

test('campaign order includes both garage memories, legacy saves and a fixed resumed train destination',()=>{
  const ctx=rig('station'), {state}=ctx, {next}=state;
  next.transfer='train';
  assert.equal(nextStory(ctx),2);
  assert.equal(storyStart(ctx,2).x,STATION_DROPOFF.x);
  next.transfer='drive';
  for (const pos of [STATION_DROPOFF,{x:-12994.85,z:-861.06},FINISH]) {
    ctx.player.pos=pos;
    assert.deepEqual(storyStart(ctx,2),{x:cars.x,z:cars.z,label:cars.label});
  }
  next.transfer='done';
  assert.equal(nextStory(ctx),null);
  state.phase='life';
  assert.equal(nextStory(ctx),4);
  for (let through=4;through<=9;through++) {
    next.story={through};
    assert.equal(nextStory(ctx),through===9 ? null : through+1);
  }
  next.story={through:7};
  next.interlude=true;
  for (const [part,n] of ['7A','7B','garage'].entries()) {
    next.past=part;
    assert.equal(nextStory(ctx),n);
    assert.deepEqual(storyStart(ctx,n),storyStart(ctx,'garage'));
  }
  next.returned=true;
  assert.equal(nextStory(ctx),8);
  state.phase='explore';
  assert.equal(nextStory(ctx),null);
});

test('M1 hands the same passenger to M2, without a phone, pursuit or automatic start',async()=>{
  const trip=await import('../js/welcome/story/m2/index.js');
  const ctx=rig('kuba'), {state}=ctx;
  delete ctx.phase;
  delete ctx.active;
  delete state.kuba.outcome;
  let police=0, passenger, released=0;
  ctx.wanted={onStars(){police++;},stars:()=>0};
  ctx.player.pos={...STATION_DROPOFF};
  const original=ctx.worldMap.waypoint;
  const kuba={body:{pos:{x:134.6,z:-72.2}},update(){},dispose(){released++;}};
  const game=createWelcome(ctx,{state,ready:()=>true,active:()=>true,save:()=>true,modules:{
    kuba:()=>({
      update(){state.kuba.outcome='delivered';state.next.transfer='train';ctx.setPhase('station');},
      dispose(){handOff(ctx,kuba);},
    }),
    next(){
      const walk=departure(ctx,assert.fail);
      return {get stationBody(){return walk.body;},takePassenger:walk.take,update:walk.update,dispose:walk.dispose};
    },
    story:{'./m2/index.js':async()=>({...trip,mount(host){
      passenger=host.takeStationPassenger();
      return {dispose:()=>passenger.dispose()};
    }})},
  }});
  game.update(dt);
  game.update(dt);
  await Promise.resolve();
  game.update(dt);
  assert.equal(ctx.storyOffer().who,'Kuba');
  assert.ok(ctx.storyOffer().ready);
  ctx.player.pos.x-=8;
  assert.equal(game.use(),false);
  ctx.player.pos={...kuba.body.pos};
  for (let i=0;i<60;i++) game.update(dt);
  assert.equal(ctx.worldMap.waypoint,original);
  assert.equal(game.marker,null);
  assert.equal(game.campaign().stage,'train');
  assert.equal(police,0);
  assert.equal(released,0);
  assert.equal(game.use(),true);
  await Promise.resolve();
  game.update(dt);
  assert.equal(passenger,kuba);
  assert.equal(police,1);
  assert.equal(released,0);
  game.dispose();
  assert.equal(released,1);
});

test('the actual actor, level, on-foot state and explicit action gate M4, with no respawn after failure',async()=>{
  const ctx=rig();
  const pin=ctx.worldMap.waypoint, at={x:FINISH.x+19,z:FINISH.z};
  let staged=0, mounted=0, removed=0, api;
  const loader=async()=>({
    start:FINISH,
    stage(){staged++;return {at,dispose(){removed++;}};},
    mount(host,mission){mounted++;api=mission;return {};},
  });
  const story=createStory(ctx,{'./m4/index.js':loader});
  const tick=()=>story.update(dt);
  tick();
  assert.equal(staged,0);
  ctx.player.pos={...FINISH};
  tick();
  await Promise.resolve();
  tick();
  assert.equal(staged,1);
  assert.equal(story.use(),false);
  ctx.player.pos={...at};
  ctx.player.y=8;
  assert.equal(story.use(),false);
  ctx.player.y=1;
  for (const [obj,key] of [[ctx.player,'inCar'],[ctx.game,'car'],[ctx.player,'boarding'],
    [ctx.player,'doorAnim'],[ctx.phone,'isOpen'],[ctx.worldMap,'open']]) {
    obj[key]=true;
    tick();
    assert.equal(story.use(),false,key);
    delete obj[key];
  }
  tick();
  assert.equal(story.active,false);
  assert.equal(ctx.worldMap.waypoint,pin);
  assert.equal(story.use(),true);
  await Promise.resolve();
  tick();
  assert.equal(api.waiting.at,at);
  assert.equal(mounted,1);
  assert.equal(removed,0);
  api.fail('Zkouška');
  tick();
  assert.equal(removed,1);
  for (let i=0;i<90;i++) tick();
  assert.equal(story.use(),false);
  assert.equal(story.active,false);
  assert.equal(staged,1);
  assert.equal(story.prepare(4),true);
  tick();
  await Promise.resolve();
  tick();
  assert.equal(staged,2);
  ctx.player.pos={x:0,z:0};
  tick();
  assert.equal(removed,2);
  story.dispose();
});

test('a failed import waits for a new action without touching the map or the checkpoint',async t=>{
  const ctx=rig(), pin=ctx.worldMap.waypoint;
  const errors=[];
  t.mock.method(console,'warn',(...args)=>errors.push(args[0]));
  ctx.player.pos={...FINISH};
  ctx.save=assert.fail;
  let attempts=0;
  const story=createStory(ctx,{'./m4/index.js':async()=>{
    attempts++;
    throw new Error('test');
  }});
  story.update(dt);
  await Promise.resolve();
  for (let i=0;i<80;i++) story.update(dt);
  assert.equal(attempts,1);
  assert.equal(story.use(),true);
  await Promise.resolve();
  for (let i=0;i<80;i++) story.update(dt);
  assert.equal(attempts,2);
  assert.equal(story.active,false);
  assert.equal(story.use(),false);
  assert.equal(ctx.worldMap.waypoint,pin);
  assert.equal(errors.length,2);
  story.dispose();
});

test('a late import cannot create an obsolete encounter and no memory starts from navigation alone',async()=>{
  const ctx=rig();
  ctx.state.next={story:{through:7},interlude:true};
  const plays=[];
  ctx.past={start:n=>{plays.push(n);return true;}};
  let resolve;
  const waiting=new Promise(r=>resolve=r);
  const story=createStory(ctx,{
    './m4/index.js':()=>waiting,
    './m7/return.js':async()=>({}),
  });
  assert.equal(story.prepare('7B'),false);
  assert.equal(story.prepare(8),false);
  assert.equal(story.prepare(4),true);
  ctx.player.pos=storyStart(ctx,4);
  story.update(dt);
  assert.equal(story.prepare('7A'),true);
  resolve({stage:assert.fail});
  ctx.player.pos=storyStart(ctx,'7A');
  story.update(dt);
  await Promise.resolve();
  story.update(dt);
  assert.deepEqual(plays,[]);
  assert.equal(story.use(),true);
  assert.deepEqual(plays,[1]);
  assert.equal(story.active,false);
  story.dispose();
});

test('a completed memory skip supersedes its navigation and leads to the garage',async()=>{
  const ctx=rig();
  ctx.state.next={story:{through:7},interlude:true};
  ctx.past={known:()=>2,start:assert.fail};
  const story=createStory(ctx,{'./m7/return.js':async()=>({})});
  ctx.player.pos=storyStart(ctx,'garage');
  assert.ok(story.card().past.navigate(1));
  assert.ok(story.card().past.skip());
  story.update(dt);
  await Promise.resolve();
  story.update(dt);
  assert.equal(story.offer()?.n,'garage');
  assert.equal(story.active,false);
  story.dispose();
});

test('the real waiting vehicles and cast survive activation, then leave cleanly on cancel',async t=>{
  await import('./car-canvas.mjs');
  const T=await import('three');
  const {Vehicles}=await import('../js/vehicles.js');
  const {Traffic}=await import('../js/traffic.js');
  const {Player}=await import('../js/player.js');
  const {installDummies}=await import('../js/characters/dummy.js');
  const {parkDelivery}=await import('../js/welcome/story/delivered-cars.js');
  const canvas=document.createElement;
  document.createElement=tag=>tag==='aside' ? {style:{},setAttribute(){},remove(){}} : canvas(tag);
  globalThis.window=new EventTarget();
  installDummies();
  for (const n of [4,5,6,7,'garage',8,9]) await t.test('stage '+n,async()=>{
    const mod=await import('../js/welcome/story/'+(n==='garage'?'m7/return':'m'+n+'/index')+'.js');
    const scene=new T.Scene(), vehicles=new Vehicles(scene), camera=new T.PerspectiveCamera();
    const traffic=new Traffic({roads:[],signals:[],onTileLoaded(){}},vehicles);
    const ctx=rig(), p=storyStart(ctx,n);
    const player=new Player(scene,p.x+15,p.z,0,'visitor');
    const parked=[], world={heightAt:()=>0,walkY:()=>0,surfaceY:()=>({y:0}),supportY:()=>0,stores:{floor:()=>0},
      interiors:{models:new Map()},collide:()=>false,carHulls:()=>[]};
    const storyCars={
      addCar(...args){const c=vehicles.add(...args);parked.push(c);return c;},
      offer(c){if (!parked.includes(c)) parked.push(c);},
      removeCar(c){const i=parked.indexOf(c);if(i>=0) parked.splice(i,1);vehicles.remove(c);},
      dropPatrol(c){vehicles.remove(c);},
    };
    Object.assign(ctx,{scene,vehicles,camera,traffic,world,player,parked,storyCars,camReset(){},input:{}});
    const old=new Set(scene.children);
    const delivered=n===6 && storyCars.addCar('bmw',p.x,p.z,0);
    if (delivered) parkDelivery(ctx,5,delivered);
    const waiting=mod.stage(ctx);
    assert.ok(waiting?.at);
    waiting.update?.(dt);
    assert.equal(parked.length,n==='garage' ? 0 : 1);
    const car=[...vehicles.cars][0], kuba=scene.getObjectByName('Kuba');
    if (n!=='garage') assert.ok(car?.story);
    if (car && !delivered) assert.ok(car.storyWaiting);
    if (n===4 || n===5 || n===7) assert.ok(kuba);
    if (n===6) assert.equal(car,delivered);
    Object.assign(player.pos,{x:waiting.at.x+1.5,z:waiting.at.z});
    const mission={waiting,say(){return {stop(){}};},hint(){},target(){},fail:assert.fail};
    const running=mod.mount(ctx,mission);
    if (n===8 || n===9) running.update(dt);
    if (car) {
      assert.ok(!car.storyWaiting);
      assert.ok(vehicles.cars.has(car));
      assert.equal([...vehicles.cars].filter(c=>c.kind===car.kind).length,1);
    }
    if (kuba) assert.equal(scene.getObjectByName('Kuba'),kuba);
    running.dispose();
    waiting.dispose();
    assert.equal(vehicles.cars.size,0);
    assert.equal(parked.length,0);
    // The fleet allocates one shared contact-shadow mesh on its first car.
    assert.deepEqual(scene.children.filter(child=>child!==vehicles._blobs && !old.has(child)).map(child=>child.name),[]);
    player.dispose();
  });
});
