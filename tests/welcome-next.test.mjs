import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FINISH } from '../server-city/races/course.js';
import { STATION_DROPOFF } from '../js/welcome/station-meet.js';
import { PALAC } from '../js/welcome/kuba/route.js';
import { choices, destinations, hostSpot } from '../js/welcome/next/choices.js';

function fixture(outcome='delivered',pos=STATION_DROPOFF,phase='station') {
  const saves = [], starts = [];
  const state = {phase,kuba:Object.freeze({outcome}),next:{},discovery:Object.freeze({})};
  const ctx = {
    state, phase, active:true, elapsed:200, player:{pos:{...pos},y:221}, game:{},
    world:{walkY:()=>221,clubs:{}}, worldMap:{setWaypoint:()=>assert.fail('automatic routing')},
    vehicles:{cars:new Set()}, wallet:Object.freeze({money:()=>2891}),
    setPhase(p) { this.phase = state.phase = p; },
    save() { saves.push([this.phase,structuredClone(state.next)]); return true; },
    startRace() { starts.push(this.phase); return true; },
  };
  return {ctx,plan:choices(ctx),starts,saves};
}

test('drop-off never interrupts the trip, spends money, routes or takes over the car',()=>{
  const {ctx,plan,starts,saves} = fixture();
  const car = Object.freeze({speed:0,kind:'fabia',fuel:19,damage:.13});
  ctx.game.car = ctx.player.inCar = car;
  assert.equal(plan.update(.1),'race');
  assert.equal(plan.start({name:'Test'}),false);
  assert.equal(plan.use(),false);
  assert.deepEqual(starts,[]);
  ctx.player.pos.x+=60;
  assert.equal(plan.update(.1),null);
  assert.deepEqual(saves,[]);
  assert.equal(ctx.phase,'station');
  assert.equal(ctx.game.car,car);
  assert.equal(ctx.wallet.money(),2891);
  assert.equal(plan.update(.8),null);
  ctx.active = false;
  assert.equal(plan.update(10),null);
  ctx.active = true;
  assert.equal(plan.update(1.3),null);
  assert.deepEqual(saves,[]);
  assert.ok(destinations(ctx).some(([, , target])=>target===hostSpot));
  plan.dismiss();
  assert.equal(plan.update(1),null);
  assert.equal(choices(ctx).update(5),null);
});

test('the first arrival offers a train while stopped, never the race, including after reload',()=>{
  const {ctx,plan,saves,starts}=fixture();
  ctx.state.next.transfer='train';
  ctx.game.car=ctx.player.inCar={speed:0};
  assert.equal(plan.update(.1),'train');
  assert.equal(plan.update(55),'train');
  ctx.player.inCar=ctx.game.car=null;
  Object.assign(ctx.player.pos,hostSpot);
  assert.equal(plan.use(),false);
  assert.equal(plan.update(.1),'train');
  plan.dismiss();
  assert.equal(plan.update(1),null);
  assert.equal(choices(ctx).update(1),'train');
  ctx.player.pos.x+=60;
  assert.equal(plan.update(1),null);
  ctx.player.pos.x-=60;
  assert.equal(plan.update(1),'train');
  ctx.state.next.transfer='drive';
  assert.equal(plan.update(1),'return');
  ctx.state.next.transfer='done';
  assert.equal(plan.update(1),'meet');
  assert.deepEqual([saves,starts],[[],[]]);
});

for (const [phase,outcome] of [['explore',null],['kuba',null],['station','missed'],
    ['station','declined'],['station','delivered'],['life','delivered']]) {
  test('optional organizer in '+phase+' with '+outcome,()=>{
    const {ctx,plan,starts,saves}=fixture(outcome,hostSpot,phase);
    assert.equal(plan.update(.2),'meet');
    assert.equal(plan.use(),true);
    assert.deepEqual([starts,saves],[[],[]]);
    assert.equal(plan.start({name:'Test'}),true);
    assert.equal(plan.start({name:'Test'}),false);
    assert.deepEqual(starts,[phase]);
    assert.equal(ctx.state.kuba.outcome,outcome);
  });
}

for (const outcome of ['missed','declined']) test(outcome+' stays in the phone while the organizer remains available',()=>{
  const {ctx,plan,starts} = fixture(outcome,PALAC,'explore');
  assert.equal(plan.update(.2),null);
  assert.ok(destinations(ctx).some(([, , target])=>target===hostSpot));
  ctx.player.pos={...hostSpot};
  assert.equal(plan.update(.1),'meet');
  assert.equal(plan.use(),true);
  assert.deepEqual(starts,[]);
  ctx.player.pos={...PALAC};
  assert.equal(plan.update(.1),null);
  assert.equal(ctx.phase,'explore');
  assert.deepEqual(ctx.state.kuba,{outcome});
});

test('passing at speed and returning, including failure to open the race',()=>{
  const {ctx,plan,starts} = fixture();
  ctx.game.car = {speed:14};
  assert.equal(plan.update(.1),null);
  assert.equal(plan.start(),false);
  ctx.player.pos.x+=60;
  assert.equal(plan.update(.1),null);
  assert.equal(ctx.phase,'station');
  ctx.player.pos={...hostSpot};
  ctx.game.car=null;
  assert.equal(plan.update(.1),'meet');
  ctx.startRace=()=>false;
  const choice={name:'Test',personal:Promise.resolve(null),soundtrack:null,musicMode:'radio'};
  assert.equal(plan.start(choice),false);
  assert.equal(ctx.phase,'station');
  assert.equal(ctx.state.next.passed,undefined);
  assert.deepEqual(starts,[]);
  ctx.startRace=picked=>{ assert.equal(picked,choice); starts.push(ctx.phase); return true; };
  assert.equal(plan.start(choice),true);
  assert.equal(plan.start(choice),false);
  assert.deepEqual(starts,['station']);
  assert.equal(ctx.phase,'station');
  assert.ok(!ctx.state.next.passed);
});

test('E is local to the greeter and yields to boarding and other interactions',()=>{
  const {ctx,plan}=fixture('delivered',hostSpot);
  assert.ok(plan.use());
  ctx.vehicles.cars.add({...hostSpot});
  assert.ok(!plan.use());
  ctx.vehicles.cars.clear();
  ctx.bikes={nearest:()=>({})};
  assert.ok(!plan.use());
  ctx.bikes=null;
  ctx.player.y+=8;
  assert.ok(!plan.use());
  assert.ok(!plan.start());
  ctx.player.y-=8;
  ctx.player.bike={};
  assert.equal(plan.update(.1),null);
  ctx.player.bike=null;
  ctx.active=false;
  assert.ok(!plan.use());
  assert.equal(plan.update(.1),null);
});

test('after finishing, show the city only once and navigate to actual destinations',()=>{
  const {ctx,plan,saves}=fixture('delivered',FINISH,'life');
  const map=ctx.worldMap;
  ctx.worldMap=null;
  assert.equal(plan.update(5),null);
  ctx.worldMap=map;
  assert.equal(plan.update(2.1),'city');
  const targets=destinations(ctx);
  assert.ok(targets.some(([, , target])=>target===hostSpot));
  assert.ok(targets.every(([, , target])=>Number.isFinite(target.x+target.z)));
  assert.ok(targets.some(([name])=>name==='Žlutý pes'));
  assert.equal(plan.update(19),null);
  assert.equal(choices(ctx).update(2.1),null);
  assert.deepEqual(saves,[['life',{offered:true}]]);
});

test('city suggestions ignore the retired station motorcycle',()=>{
  const {ctx}=fixture('delivered',FINISH,'life');
  const places=destinations(ctx);
  const bike={x:22,z:-121,id:'mx:pardubice'};
  ctx.bikes={shown:[bike],room:{taken:new Set()}};
  assert.deepEqual(destinations(ctx),places);
  assert.ok(places.every(([name])=>!name.includes('motorce')));
});
