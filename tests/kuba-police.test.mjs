import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as wanted from '../js/wanted.js';
import { welcomeState } from '../js/savegame.js';
import { createWelcome } from '../js/welcome/flow.js';
import { watchPolice } from '../js/welcome/police-rule.js';
import { trip, FARE } from '../js/welcome/kuba/trip.js';
import { PALAC, STATION } from '../js/welcome/kuba/route.js';
import { start as cars } from '../js/welcome/story/m2/drive/site.js';

register(new URL('./three-alias.mjs',import.meta.url));
const second = await import('../js/welcome/story/m2/index.js');
const { board, ORIGIN } = await import('../js/welcome/story/m2/train/station.js');
test.beforeEach(() => wanted.clear());

test('one police listener across retries, with no callbacks into an ended attempt', async()=>{
  const listeners = [];
  const police = {onStars:fn=>listeners.push(fn),stars:()=>0};
  const first = watchPolice(police,assert.fail);
  listeners[0](1);
  first.dispose();
  let count = 0;
  const retry = watchPolice(police,()=>count++);
  await Promise.resolve();
  assert.equal(count,0);
  assert.equal(listeners.length,1);
  listeners[0](1);
  listeners[0](3);
  assert.ok(retry.check());
  await Promise.resolve();
  assert.equal(count,1);
});

function first(t, replay = false) {
  const state = welcomeState(replay ? {
    phase:'kuba', kuba:{paid:true}, next:{completed:true,won:true,transfer:'done'},
  } : {phase:'explore',elapsed:120});
  const car = {...PALAC,y:0,speed:0,seats:[],mesh:{parent:{}}};
  const player = {pos:{...PALAC},inCar:car,seat:0};
  const ctx = {
    wanted, player, state, active:true, game:{car}, world:{walkY:()=>0},
    get phase() { return state.phase; }, setPhase(p) { state.phase=p; },
    navigateToKuba() { ride.onMyWay(); return true; },
    get elapsed() { return state.elapsed; },
    vitals:{down:()=>false,hp:()=>100},
    worldMap:{setWaypoint(x,z) { this.waypoint = x == null ? null : {x,z}; }},
    earnings:[], wallet:{earn:n=>ctx.earnings.push(n)},
    save() { ctx.saved = structuredClone(state); return true; },
    speakClip(id,lines,{done}) {
      ctx.finishLine = done;
      return {stop() { ctx.stopped = true; }};
    },
  };
  const ride = trip(ctx,{
    incoming(_,decide) {
      ctx.decide = decide;
      return {show(){},answer:()=>true,dispose(){}};
    },
    passenger(_,spot) {
      const body = {pos:spot,y:0};
      return {
        body,
        board() { car.seats[1] = body; body.inCar = car; return true; },
        leave() { body.exiting = true; return true; },
        update() {
          if (!body.exiting) return;
          ctx.onExit?.();
          body.exiting = false;
        },
        dispose() { car.seats[1] = null; },
      };
    },
    display:()=>({hide(){},update(){},dispose(){}}),
    notify:text=>{ ctx.notice=text; },
  });
  t.after(()=>ride.dispose());
  const frame = () => ride.update(.8);
  function accept() { assert.ok(ride.begin()); ctx.decide(true); ride.startPickup(); }
  function board() { frame(); frame(); assert.ok(state.kuba.picked); }
  function arrive() {
    for (let i=1;i<=30;i++) {
      car.x = PALAC.x+(STATION.x-PALAC.x)*i/30;
      car.z = PALAC.z+(STATION.z-PALAC.z)*i/30;
      frame();
    }
    if (!replay) assert.ok(ctx.finishLine);
  }
  return {ctx,state,ride,car,frame,accept,board,arrive};
}

test('M1 postpones both acceptance and pickup under pursuit, then allows one clean callback',async t=>{
  const {ctx,state,ride,frame,accept,board,arrive} = first(t);
  wanted.add(18);
  assert.ok(ride.begin());
  await Promise.resolve();
  assert.equal(state.kuba.outcome,undefined);
  ctx.decide(true);
  assert.equal(state.phase,'explore');
  assert.equal(ctx.saved.kuba.outcome,undefined);
  assert.equal(ride.startPickup(),false);
  assert.equal(ctx.saved.kuba.awaitClean,true);
  assert.equal(ctx.saved.kuba.origin,undefined);
  assert.equal(wanted.stars(),1);
  wanted.clear();
  frame();
  accept();
  wanted.add(1);
  board();
  arrive();
  assert.ok(ride.use());
  frame();
  frame();
  assert.equal(ctx.saved.kuba.outcome,'delivered');
  wanted.add(18);
  await Promise.resolve();
  assert.equal(state.phase,'station');
  assert.deepEqual(ctx.earnings,[FARE]);
});

test('M1 catches even a short star while paused and waiting for the driver',async t=>{
  const {ctx,ride,car,frame,accept,board} = first(t);
  accept();
  board();
  ctx.game.car = ctx.player.inCar = null;
  frame();
  assert.ok(ride.waitingInCar);
  ctx.active = false;
  wanted.add(18);
  wanted.clear();
  await Promise.resolve();
  assert.equal(ctx.saved.phase,'explore');
  assert.equal(ctx.saved.kuba.outcome,'missed');
  assert.equal(ctx.saved.kuba.picked,undefined);
  assert.equal(ride.waitingInCar,false);
  assert.equal(car.seats[1],null);
  assert.equal(ctx.worldMap.waypoint,null);
  assert.deepEqual(ctx.earnings,[]);
});

test('M1 stores the clean pickup without transferring the driver before a choice',async t=>{
  const {ctx,state,car,accept} = first(t);
  car.heading = 0;
  car.wid = 2;
  car.x = 720;
  car.z = 140;
  ctx.storyCars = {exitCar() { ctx.game.car = ctx.player.inCar = null; }};
  accept();
  const {x,z,y,h,driver} = ctx.saved.kuba.origin;
  assert.deepEqual({x,z,y,h},{x:717.9,z:140,y:0,h:0});
  assert.deepEqual([driver.x,driver.z],[720,140]);
  car.x = ctx.player.pos.x = 910;
  car.z = ctx.player.pos.z = 180;
  wanted.add(18);
  await Promise.resolve();
  assert.equal(ctx.game.car,car);
  assert.equal(ctx.player.inCar,car);
  assert.deepEqual([ctx.player.pos.x,ctx.player.pos.z],[910,180]);
  assert.equal(car.x,910);
  assert.equal(state.kuba.origin,undefined);
  assert.equal(ctx.saved.kuba.outcome,'missed');
});

test('M1 a star during the final dialogue beats skip and a stale audio callback',t=>{
  const {ctx,ride,frame,accept,board,arrive} = first(t);
  accept();
  board();
  arrive();
  wanted.add(18);
  assert.equal(ride.use(),false);
  assert.ok(ctx.stopped);
  ctx.finishLine();
  frame();
  assert.equal(ctx.saved.kuba.outcome,'missed');
  assert.equal(ctx.saved.next.transfer,undefined);
  assert.deepEqual(ctx.earnings,[]);
});

test('M1 a star on the exit frame beats payment and preserves the previous win on replay',t=>{
  for (const replay of [false,true]) {
    wanted.clear();
    const {ctx,ride,frame,accept,board,arrive} = first(t,replay);
    if (!replay) accept();
    board();
    arrive();
    if (!replay) { ride.use(); frame(); }
    ctx.onExit = () => wanted.add(80);
    frame();
    assert.equal(wanted.stars(),3);
    assert.equal(ctx.saved.phase,replay?'life':'explore');
    assert.equal(ctx.saved.kuba.outcome,replay?'delivered':'missed');
    assert.equal(!!ctx.saved.kuba.paid,replay);
    assert.equal(!!ctx.saved.next.won,replay);
    assert.deepEqual(ctx.earnings,[]);
  }
});

function campaign(t, {hold,replay=false,realTrain=false}={}) {
  const state = welcomeState({phase:replay?'life':'station',kuba:{paid:true,outcome:'delivered'},
    next:replay ? {completed:true,won:true,transfer:'done',story:{through:9,ending:'save'}} : {transfer:'train'}});
  const events = [], saves = [];
  const host = {
    wanted, game:{}, player:{pos:{...second.start}}, phone:{close(){}},
    worldMap:{setWaypoint(x,z) { this.waypoint = x == null ? null : {x,z}; }},
    wallet:{earn:assert.fail}, hint(){}, paused:false,
    speakClip(id,lines,{done}) {
      host.finishLine = done;
      let stopped = false;
      return {stop() { if (!stopped) events.push('stop'); stopped = true; }};
    },
  };
  const leg = name => (_,mission) => {
    events.push(name);
    host.leg = mission;
    mission.say(name==='train'?'sit':'introduce',()=>{
      events.push('end line');
      mission.complete();
    });
    return {dispose(){events.push('dispose '+name);}, update(){host.onStep?.(mission);}};
  };
  const story = {
    './m2/index.js':async()=>{
      if (hold) await hold;
      if (realTrain) return second;
      return {...second,mount:(ctx,api)=>second.mount(ctx,api,{train:leg('train'),drive:leg('drive')})};
    },
    './m4/index.js':async()=>({start:second.start,mount(){events.push('four');return {};}}),
  };
  const game = createWelcome(host,{
    state, modules:{story}, ready:()=>true, active:()=>!host.paused,
    save(){ saves.push(structuredClone(state)); return true; },
  });
  t.after(()=>game.dispose());
  const frame = ()=>game.update(.016);
  frame();
  const card = ()=>game.campaign();
  async function start() { assert.ok(await (replay ? card().continuation.select(2) : host.startTrain())); frame(); }
  function alight() {
    host.player.pos = {x:-12994.85,z:-861.06};
    host.leg.complete();
    frame();
    assert.equal(card().continuation.number,2);
    assert.equal(game.marker.label,'Po nástupišti');
  }
  return {host,game,events,state,saves,card,frame,start,alight};
}

test('M2 ignores police during navigation and protects the actual start and pending import',async t=>{
  let resolve;
  const f = campaign(t,{hold:new Promise(r=>resolve=r)});
  wanted.add(18);
  assert.ok(f.card().train());
  assert.equal(f.card().stage,'train');
  assert.deepEqual(f.saves,[]);
  assert.equal(await f.host.startTrain(),false);
  wanted.clear();
  const pending = f.host.startTrain();
  wanted.add(18);
  resolve();
  assert.equal(await pending,false);
  wanted.clear();
  f.host.player.pos = {...PALAC};
  await f.start();
  assert.ok(f.game.marker);
  f.host.player.pos.z += 60;
  wanted.add(18);
  f.game.afterCamera(.016);
  assert.equal(f.game.marker,null);
  assert.equal(f.card().stage,'train');
  assert.deepEqual(f.events,[]);
  assert.equal(f.host.player.pos.z,PALAC.z+60);
  assert.deepEqual(f.saves.map(s=>s.next.transfer),['train','train']);
});

test('M2 no transition on a star during train dialogue or a pending platform exit',async t=>{
  const f = campaign(t);
  await f.start();
  f.host.paused = true;
  wanted.add(18);
  f.host.finishLine();
  assert.equal(f.card().stage,'train');
  assert.deepEqual(f.events,['train','stop','dispose train']);
  const stale = f.host.finishLine;
  wanted.clear();
  f.host.paused = false;
  await f.start();
  stale();
  f.host.leg.complete();
  wanted.add(18);
  f.frame();
  assert.equal(f.card().stage,'train');
  assert.equal(f.state.next.transfer,'train');
  assert.deepEqual(f.saves.map(s=>s.next.transfer),['train','train']);
});

test('M2 a star stops a running express skip without moving the player to the departure',async t=>{
  const f = campaign(t,{realTrain:true});
  const train = {express:true,stopName:ORIGIN,halted:true,closed:0,dwellLeft:15,dwellT:15,
    frames:[{spec:{seats:[2],doors:[6]}}]};
  const ordinary = {canBoard:()=>true,onBoard:()=>true};
  const opts = {...ordinary};
  f.host.trains = {opts,_at:{i:0,u:2},seated:true,eject() { this.riding=null; this.seated=false; }};
  f.host.express = {train,_origin:()=>null};
  f.host.tickets = {fareMode:()=>'free'};
  await f.start();
  f.host.player.pos = {...board};
  f.frame();
  assert.notEqual(opts.canBoard,ordinary.canBoard);
  assert.ok(opts.canBoard(train));
  opts.onBoard(train);
  f.host.trains.riding = train;
  f.frame();
  assert.match(f.card().continuation.hint,/odjezd/);
  train.halted = false;
  f.host.express.skipping = true;
  wanted.add(18);
  await Promise.resolve();
  assert.equal(f.card().stage,'train');
  assert.equal(f.host.trains.riding,null);
  assert.equal(f.host.trains.seated,false);
  assert.deepEqual(f.host.player.pos,board);
  assert.equal(f.host.express.connection,undefined);
  assert.deepEqual(opts,ordinary);
  assert.deepEqual(f.saves.map(s=>s.next.transfer),['train']);
});

test('M2 failure after the train clears the interim save and keeps the current position',async t=>{
  const f = campaign(t);
  await f.start();
  f.alight();
  f.host.paused = true;
  wanted.add(18);
  await Promise.resolve();
  assert.ok(!f.card().returning);
  assert.equal(f.game.marker,null);
  assert.deepEqual(f.host.player.pos,{x:-12994.85,z:-861.06});
  assert.deepEqual(f.saves.map(s=>s.next.transfer),['drive','train']);
  f.host.paused = false;
  wanted.clear();
  f.host.player.pos = {...second.start};
  await f.start();
  assert.equal(f.events.at(-1),'train');
});

test('M2 resumed at the cars keeps this leg for another attempt even on the last line',async t=>{
  const f = campaign(t);
  f.state.next.transfer = 'drive';
  f.host.player.pos = {...cars};
  await f.start();
  assert.equal(f.events.at(-1),'drive');
  f.host.player.pos.x += 180;
  wanted.add(18);
  assert.equal(f.game.use(),false);
  assert.equal(f.events.at(-1),'dispose drive');
  assert.equal(f.host.player.pos.x,cars.x+180);
  wanted.clear();
  f.host.player.pos = {...cars};
  await f.start();
  f.host.onStep = mission => { mission.complete(); wanted.add(18); };
  f.frame();
  assert.equal(f.card().stage,'train');
  assert.equal(f.state.next.transfer,'drive');
  assert.deepEqual(f.saves.map(s=>s.next.transfer),['drive','drive']);
  assert.equal(wanted.stars(),1);
  wanted.clear();
  f.host.onStep = null;
  await f.start();
  f.host.finishLine();
  f.frame();
  assert.equal(f.card().stage,'race');
  assert.equal(f.state.next.transfer,'done');
  assert.equal(f.events.filter(e=>e==='train').length,0);
  assert.ok(f.state.kuba.paid);
});

test('M2 replay keeps its ending, and a later chapter also requires a clean start',async t=>{
  const f = campaign(t,{replay:true});
  const saved = structuredClone(f.state.next);
  await f.start();
  f.alight();
  f.host.player.pos = {...cars};
  f.frame();
  assert.equal(f.state.next.trainReturn,true);
  wanted.add(18);
  await Promise.resolve();
  assert.equal(f.card().stage,'done');
  assert.deepEqual(f.state.next,saved);
  assert.equal(f.card().continuation.ending,'save');
  assert.ok(!f.card().returning);
  assert.equal(f.host.player.pos.x,cars.x);
  assert.equal(f.host.player.pos.z,cars.z);
  assert.equal(await f.card().continuation.select(4),false);
  assert.equal(f.card().continuation.number,undefined);
  wanted.clear();
  f.host.player.pos = {...second.start};
  assert.ok(await f.card().continuation.select(4));
  f.frame();
  wanted.add(80);
  await Promise.resolve();
  assert.equal(f.card().continuation.number,undefined);
  assert.equal(f.events.at(-1),'four');
});
