import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {isPursued,watchPolice} from '../js/welcome/police-rule.js';
import {createStory} from '../js/welcome/story/controller.js';
import {storyStart} from '../js/welcome/story/starts.js';
import {createWelcome} from '../js/welcome/flow.js';
import {restoreKuba,replayKuba} from '../js/welcome/campaign.js';
import {memoryHost} from '../js/welcome/memories/index.js';
import {acceptBet} from '../js/welcome/organizer-bet.js';
import {choices,hostSpot} from '../js/welcome/next/choices.js';
import {trip} from '../js/welcome/kuba/trip.js';
import {PAVEMENT,TURN} from '../js/welcome/kuba/route.js';
import {welcomeState} from '../js/savegame.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,Group}=await import('../libs/three.module.js');
const {passenger}=await import('../js/welcome/kuba/passenger.js');

function signal() {
  let n=0,search=false;
  const listeners=[];
  return {
    stars:()=>n,searching:()=>search,onStars:fn=>listeners.push(fn),
    change(value,lost=false) { n=value;search=lost;for (const fn of listeners) fn(n); },
    clear:assert.fail,
  };
}

function fixture(t, saved = {phase:'explore',elapsed:120}) {
  const state=welcomeState(saved), wanted=signal(), scene=new Scene(), calls=[], failures=[], hints=[];
  restoreKuba(state);
  const car={x:PAVEMENT.x,z:PAVEMENT.z+11,heading:1.93,y:0,speed:0,kind:'octavia',
    mesh:new Group(),wid:1.81,len:4.7};
  scene.add(car.mesh);
  const player={pos:{x:car.x,z:car.z},inCar:car,seat:0,grounded:true,y:0};
  car.seats=[player];
  const host={wanted,scene,player,game:{car},wallet:{earn:assert.fail},vitals:{down:()=>false,hp:()=>90},
    phone:{close(){this.isOpen=false;}},hint:msg=>hints.push(msg),
    world:{walkY:()=>0,supportY:()=>0,collide:()=>false,carHulls:()=>[]},
    worldMap:{setWaypoint(x,z){this.waypoint=x==null?null:{x,z};}}};
  const modules={kuba:ctx=>trip(ctx,{
    incoming(ctx,decide) {
      const phone={decide,show(){this.ringing=true;},answer(){this.ringing=false;this.talking=true;return true;},
        dispose(){this.ringing=this.talking=false;}};
      calls.push(phone);
      return phone;
    },
    passenger,display:()=>({update(){},hide(){},dispose(){}}),
    notify:(reason,sub,options)=>{if (options) failures.push({reason,options});},
  })};
  const flow=createWelcome(host,{state,modules,active:()=>!host.pause,ready:()=>true,
    save:()=>{host.saved=structuredClone(state);return true;}});
  t.after(()=>flow.dispose());
  function frame(n=1) { for(let i=0;i<n;i++) flow.update(.05); }
  async function accept() {
    frame();
    assert.ok(flow.answer());
    assert.ok(calls.at(-1).decide(true));
    frame();
    await import('../js/welcome/kuba/passenger.js');
    await new Promise(resolve=>setImmediate(resolve));
    frame();
  }
  return {state,host,wanted,car,calls,failures,flow,frame,accept};
}

test('stars, a blinking search and transient reports all block an unprotected step',async()=>{
  const w=signal();
  w.change(0,true);
  assert.equal(isPursued(w),true);
  w.change(0);
  let count=0,allowed=false;
  const guard=watchPolice(w,()=>count++,()=>allowed);
  w.change(1);
  allowed=true;
  w.change(0);
  assert.ok(guard.check());
  await Promise.resolve();
  assert.equal(count,1);
  const chase=watchPolice(w,()=>count++,()=>allowed);
  w.change(2);
  await Promise.resolve();
  assert.equal(chase.check(),false);
  allowed=false;
  assert.ok(chase.check());
  assert.equal(count,2);
});

for (const action of ['wanted','ignore','accept']) test('one callback after a pursued call, '+action,t=>{
  const f=fixture(t);
  f.wanted.change(1);
  f.frame();
  const first=f.calls[0];
  if (action==='ignore') f.frame(260);
  else {
    assert.ok(f.flow.answer());
    first.decide(action==='accept',action==='wanted'?'wanted':undefined);
  }
  assert.equal(f.state.phase,'explore');
  assert.deepEqual(f.state.kuba,{awaitClean:true});
  assert.equal(f.host.startPickup(),false);
  assert.equal(f.host.worldMap.waypoint,undefined);
  f.wanted.change(0,true);
  f.frame(500);
  assert.equal(f.calls.length,1);
  const resumed=fixture(t,f.host.saved);
  resumed.wanted.change(0,true);
  resumed.frame(500);
  assert.equal(resumed.calls.length,0);
  for (const [run,expected] of [[f,2],[resumed,1]]) {
    run.wanted.change(0);
    run.host.pause=true;
    run.frame(4);
    run.host.pause=false;
    run.frame(15);
    assert.equal(run.calls.length,expected);
    assert.ok(run.calls.at(-1).ringing);
    first.decide(true);
    assert.ok(run.calls.at(-1).ringing);
    run.calls.at(-1).decide(false);
    run.frame(520);
    assert.equal(run.calls.length,expected);
    assert.equal(run.state.kuba.outcome,'declined');
    assert.deepEqual(run.failures,[]);
  }
});

test('a report while picking up the call defeats a stale affirmative answer',t=>{
  const f=fixture(t);
  f.frame();
  assert.ok(f.flow.answer());
  f.wanted.change(1);
  f.frame();
  const old=f.calls[0];
  assert.equal(old.decide(true),false);
  assert.deepEqual(f.state.kuba,{awaitClean:true});
  f.wanted.change(0);
  f.frame();
  old.decide(true);
  assert.equal(f.calls.length,2);
  assert.equal(f.state.kuba.enRoute,undefined);
  assert.equal(f.state.kuba.origin,undefined);
  assert.equal(f.failures.length,0);
});

test('a clean promise is supervised before arriving, including after reload and while paused',async t=>{
  const f=fixture(t);
  await f.accept();
  assert.ok(f.state.kuba.enRoute);
  assert.equal(f.state.phase,'explore');
  const loaded=fixture(t,f.host.saved);
  loaded.frame();
  for (const run of [f,loaded]) {
    run.host.pause=true;
    run.wanted.change(1);
    run.wanted.change(0);
    await Promise.resolve();
    run.frame(15);
    assert.equal(run.failures.length,1);
    assert.match(run.failures[0].reason,/policie/);
    assert.equal(run.state.phase,'explore');
    assert.equal(run.state.kuba.enRoute,undefined);
    assert.equal(run.state.kuba.outcome,'missed');
    assert.equal(run.state.kuba.paid,undefined);
    assert.equal(run.car.seats[1],undefined);
  }
});

test('a pin alone never starts a ride, and a pursuit disables E at the car',async t=>{
  const f=fixture(t,{phase:'explore',kuba:{outcome:'missed'}});
  f.frame();
  f.flow.campaign().action();
  f.car.z=PAVEMENT.z+8;
  f.frame();
  await import('../js/welcome/kuba/passenger.js');
  await new Promise(resolve=>setImmediate(resolve));
  f.frame(120);
  assert.equal(f.state.phase,'explore');
  assert.ok(f.host.storyOffer()?.ready);
  f.wanted.change(0,true);
  assert.equal(f.flow.use(),false);
  assert.equal(f.host.storyOffer().ready,false);
  assert.equal(f.state.kuba.origin,undefined);
  assert.equal(f.failures.length,0);
  f.wanted.change(0);
  assert.ok(f.flow.use());
  f.frame(160);
  assert.ok(f.state.kuba.picked);
});

test('Frank stays at the wheel, Kuba runs to a free passenger door at exactly 10 m and rides away',async t=>{
  await import('./car-canvas.mjs');
  t.after(()=>{delete globalThis.document;});
  const {Vehicles}=await import('../js/vehicles.js');
  const f=fixture(t);
  const {frame,host,state}=f;
  const fleet=new Vehicles(host.scene);
  host.scene.remove(f.car.mesh);
  const car=fleet.add('octavia',f.car.x,f.car.z,f.car.heading,0x2061aa);
  t.after(()=>fleet.remove(car));
  car.y=0;
  host.player.inCar=host.game.car=car;
  car.seats=[host.player];
  await f.accept();
  const k=host.scene.getObjectByName('Kuba');
  assert.ok(k);
  const guest={};
  for (const [offset,guests] of [[10.01,[]],[9,[guest,{},{}]],[9,[guest]]]) {
    car.z=k.position.z+offset;
    car.seats=[host.player,...guests];
    frame(60);
    assert.equal(state.phase,'explore');
    assert.deepEqual(car.seats.slice(1),guests);
  }
  car.seats=[host.player];
  car.z=k.position.z+10;
  car.speed=2;
  frame(25);
  assert.equal(state.phase,'explore');
  car.speed=0;
  let ran=0,opened=0;
  for(let i=0;i<180;i++) {
    frame();
    const rider=car.seats[1];
    if (rider?.boarding?.phase==='walk') ran=Math.max(ran,rider.speed);
    if (car._door?.seat===1) opened=Math.max(opened,car._door.k);
  }
  assert.ok(ran>2.5,'maximum run speed '+ran);
  assert.ok(opened>.9,'maximum opening '+opened);
  assert.ok(car.seats[1]?.mesh===k);
  assert.ok(k.parent===(car.mesh.userData.body??car.mesh));
  assert.ok(car.seats[1].inCar===car);
  assert.equal(car.seats[1].seat,1);
  assert.equal(car.seats[1].doorAnim,null);
  assert.ok(state.kuba.picked);
  assert.deepEqual(host.worldMap.waypoint,TURN);
  car.x-=18;
  frame();
  assert.equal(state.phase,'kuba');
  assert.equal(f.failures.length,0);
});

test('police interrupt the run before anyone is seated or rewarded',async t=>{
  const f=fixture(t);
  await f.accept();
  f.car.z=PAVEMENT.z+9;
  f.frame(18);
  assert.equal(f.car.seats[1]?.boarding?.phase,'walk');
  f.wanted.change(1);
  f.frame(100);
  assert.equal(f.failures.length,1);
  assert.ok(!f.car.seats[1]);
  assert.ok(!f.state.kuba.picked && !f.state.kuba.paid);
  assert.equal(f.wanted.stars(),1);
});

test('stolen seat or moving driver cancels the run and another actor keeps their seat',async t=>{
  const f=fixture(t);
  await f.accept();
  const {car,frame,state}=f;
  car.z=PAVEMENT.z+9;
  frame(18);
  const rider=car.seats[1];
  assert.ok(rider.boarding);
  const guest=car.seats[1]={};
  frame(45);
  assert.equal(rider.boarding,null);
  assert.equal(car.seats[1],guest);
  car.seats[1]=null;
  frame(17);
  assert.ok(rider.boarding);
  car.speed=1;
  frame(20);
  assert.equal(car.seats[1],null);
  assert.ok(!state.kuba.picked);
  car.speed=0;
  frame(175);
  assert.equal(car.seats[1].inCar,car);
  assert.equal(f.failures.length,0);
});

function storyFixture(t,n) {
  const state=welcomeState({phase:'life',kuba:{outcome:'delivered',paid:true},
    next:{story:{through:9,ending:'save'},interlude:true,past:2,returned:true}});
  const wanted=signal(),events=[];
  const ctx={state,wanted,active:true,phase:'life',game:{},player:{grounded:true,y:0},
    world:{walkY:()=>0},phone:{close(){}},worldMap:{setWaypoint(){}},hint(){},
    wallet:{earn:assert.fail},save(){events.push('saved');return true;},
    past:{known:()=>2,start(){events.push('memory');return true;}}};
  const start=ctx.player.pos=storyStart(ctx,n);
  const key=['garage','7A','7B'].includes(n)?'./m7/return.js':'./m'+n+'/index.js';
  const module={start,mount(_,api){events.push('mounted');ctx.api=api;
    return {dispose(){events.push('disposed');},allowsPursuit:()=>ctx.chase};}};
  const story=createStory(ctx,{[key]:()=>ctx.load??Promise.resolve(module)});
  t.after(()=>story.dispose());
  return {story,wanted,ctx,module,events};
}

for (const n of [2,4,5,6,7,'7A','7B','garage',8,9]) test('blocked meeting and loading guard for '+n,async t=>{
  const {story,wanted,ctx,module,events}=storyFixture(t,n);
  wanted.change(0,true);
  assert.ok(story.card().navigate(n));
  story.update(.05);
  await Promise.resolve();
  story.update(.05);
  assert.equal(story.offer()?.ready,false);
  assert.equal(story.use(),false);
  assert.equal(await story.select(n),false);
  assert.equal(story.active,false);
  assert.deepEqual(events,[]);
  wanted.change(0);
  assert.ok(story.offer()?.ready);
  if (n==='7A'||n==='7B') {
    assert.ok(story.use());
    assert.deepEqual(events,['memory']);
    return;
  }
  let load;
  ctx.load=new Promise(resolve=>{load=resolve;});
  assert.ok(story.use());
  wanted.change(2);
  wanted.change(0);
  load(module);
  await Promise.resolve();
  story.update(.05);
  assert.equal(story.active,false);
  assert.deepEqual(events,['saved']);
  assert.ok(await story.select(n));
  story.update(.05);
  assert.ok(story.active);
  ctx.api.complete('betray');
  wanted.change(0,true);
  story.afterCamera(.05);
  assert.equal(story.active,false);
  assert.deepEqual(events,['saved','mounted','disposed','saved']);
  assert.deepEqual(ctx.state.next.story,{through:9,ending:'save'});
});

test('an allowed chase cannot excuse an earlier report or a later covert step',async t=>{
  for (const before of [true,false]) {
    const {story,wanted,ctx,events}=storyFixture(t,5);
    assert.ok(await story.select(5));
    story.update(.05);
    ctx.chase=!before;
    wanted.change(1);
    ctx.chase=true;
    story.update(.05);
    assert.equal(story.active,!before);
    ctx.chase=false;
    story.afterCamera(.05);
    assert.equal(story.active,false);
    assert.deepEqual(events,['mounted','disposed','saved']);
    assert.equal(wanted.stars(),1);
  }
});

test('the organizer, memory handoff and replay never transfer a wanted player',t=>{
  const {ctx,wanted}=storyFixture(t,4);
  ctx.player.pos={...hostSpot};
  ctx.vehicles={cars:[]};
  const host=choices(ctx);
  wanted.change(1);
  assert.equal(host.use(),false);
  assert.equal(host.start({organizerBet:{mission:true}}),false);
  assert.equal(memoryHost(ctx,()=>true).start(1),false);
  assert.equal(replayKuba(ctx),false);
  assert.deepEqual([ctx.state.kuba.paid,ctx.state.kuba.outcome],[true,'delivered']);
  const saved={welcome:{phase:'station',kuba:ctx.state.kuba,next:{}},pos:hostSpot,money:2500,wanted:{heat:18}};
  const bet={organizerBet:{stake:2500,mission:true}};
  assert.equal(acceptBet({},saved,bet),false);
  saved.wanted.heat=1;
  assert.equal(acceptBet({},saved,bet),true);
});
