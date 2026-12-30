import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { theftTarget, tierOf } from '../js/theft/access.js';
import { takeWheel, toggleIgnition, turnKey, releaseWheel, ignitionStep } from '../js/ignition.js';
import { isLocked } from '../js/carlocks.js';
import { fill } from '../js/fuel.js';
import { cabinFind, takeFind, canSearch } from '../js/theft/cabin.js';
import { withTrunkFinds } from '../js/hunting/trunk-finds.js';
import { Bag } from '../js/stores/cart.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {createTheftActivity} = await import('../js/theft/activity.js');

function setup(kind='fabia') {
  const car = {kind,parkIdx:0,mesh:{parent:{}},x:50,y:1,z:40,speed:0,heading:1,
    damage:0,_lockDraw:.73,seats:[]};
  fill(car,Infinity);
  const player = {pos:{x:51,z:40},y:1,cancelBoarding(){
    car.seats[0] = this.boarding = null;
    parked.push(car);
  }};
  const parked = [car], events = [], messages = [], panels = [], wins = [], rotations = [];
  const state = { authorized:true, allowed:true, available:true, hp:100 };
  const host = {player,parked:()=>parked,parkedFleet:[car],driverless:{active:new Map()},
    vehicles:{cars:new Set(parked),remove(c) { this.cars.delete(c); }},
    enabled:()=>true, ready:()=>true, driving:()=>player.inCar, loan:()=>null,
    claimed:()=>state.claimed, health:()=>state.hp, cargo:()=>state.cargo, resetInput(){},
    turn:c=>toggleIgnition(c,0), carName:c=>c.kind, orientation:on=>rotations.push(on),
    notify:text=>messages.push(text)};
  const security = {event:(c,kind)=>events.push(kind), protectedCar:c=>!!c.securityCopy,
    tier:(c,n)=>n, canAttempt:()=>state.allowed, authorized:()=>state.authorized, step(){}, dispose(){}};
  const trade = {step(){},skill:.35,toolFor:(tier,phase)=>state.available &&
    (tier===5?'decoder':phase==='lock'?'pick':'hands'), success:(c,phase)=>wins.push(phase),
    mistake:(tool,severity)=>severity < .99};
  const play = opts => {
    panels.push(opts);
    return { close:()=>opts.onFinish('cancel') };
  };
  const activity = createTheftActivity(host,{createSecurity:()=>security,createTrade:hooks=>{
    state.hooks=hooks;
    return trade;
  }, lock:play,start:play});
  function approach(tried=true) {
    car._lockTried = tried;
    parked.length = 0;
    car.seats[0] = player;
    player.boarding = { veh:car, door:{}, seat:0 };
    return activity.handle(car);
  }
  function sit() {
    parked.length = 0;
    player.inCar = car;
    car.seats[0] = player;
    takeWheel(car);
  }
  return {activity,car,state,player,events,messages,panels,rotations,wins,approach,sit,parked,host};
}

test('existing rules and untouched handles are separate from an explicit attempt',()=>{
  const {activity,car,approach,panels,events,state} = setup();
  assert.ok(theftTarget(car));
  for (const flag of ['story','owned','ai','rescue','hotwire','proxy','unlocked','armourKind','_show','_parkKick','scriptedIgnition','ghost','loan'])
    assert.equal(theftTarget({...car,[flag]:true}),false,flag);
  assert.equal(theftTarget({...car,parkOrigin:'loan'}),false);
  assert.deepEqual(['fabia','golf4','octavia','bmw','tesla'].map(kind=>tierOf({kind})),[1,2,3,4,5]);
  assert.equal(approach(false),false);
  state.available=false;
  assert.ok(approach());
  assert.match(activity.atDoor(car),/Roman/);
  assert.ok(!panels.length && !events.length && isLocked(car));
});

test('the lock opens the cabin, not the engine, including re-entry and electric cars',()=>{
  for (const kind of ['fabia','tesla']) {
    const {activity,car,events,panels,wins,rotations,approach,sit,state} = setup(kind);
    assert.ok(approach());
    assert.equal(panels[0].skill,.35);
    panels[0].onFinish('success');
    assert.equal(isLocked(car),false);
    sit();
    assert.equal(car.ignition,'off');
    assert.ok(!turnKey(car,0) && !toggleIgnition(car,0));
    assert.ok(!state.hooks.canSell(car));
    releaseWheel(car);
    sit();
    assert.equal(takeWheel(car),false);
    assert.ok(activity.ignition(car));
    panels[1].onFinish('success');
    if (kind === 'fabia') {
      assert.equal(car.ignition,'cranking');
      assert.ok(!state.hooks.canSell(car));
      assert.equal(ignitionStep(car,1500),'start');
      activity.running(car);
    }
    assert.equal(car.ignition,'running');
    assert.ok(state.hooks.canSell(car));
    assert.equal(activity.ignition(car),false);
    activity.running(car);
    assert.deepEqual(events,['attempt','unlock','ignition','drive']);
    assert.deepEqual(wins,['lock','start']);
    assert.deepEqual(rotations,[true,false,true,false]);
  }
});

test('leaving during the crank requires another attempt, without duplicated rewards',()=>{
  const {activity,car,wins,panels,approach,sit} = setup();
  approach();
  panels[0].onFinish('success');
  sit();
  activity.ignition(car);
  panels[1].onFinish('success');
  releaseWheel(car);
  assert.equal(car.theftAccess,'open');
  assert.equal(ignitionStep(car,5000),undefined);
  activity.running(car);
  assert.deepEqual(wins,['lock']);
});

test('stale wins, broken tools and interrupted attempts cannot open a vehicle',()=>{
  for (const interrupt of [
    p=>p.activity.cancel(),p=>p.state.authorized=false,p=>p.state.available=false,p=>p.state.claimed=true,
    p=>p.car.damage=1,p=>p.car.x+=1,p=>p.player.pos.x+=1,p=>p.car.seats[1]={},p=>p.state.hp=75,
    p=>p.host.vehicles.cars.delete(p.car),p=>p.activity.dispose(),p=>p.panels[0].onMistake({severity:1}),
  ]) {
    const p = setup();
    p.approach();
    interrupt(p);
    p.panels[0].onFinish('success');
    assert.ok(isLocked(p.car) && !p.activity.busy);
    assert.deepEqual(p.wins,[]);
    assert.equal(p.events.at(-1),'cancel');
  }
  const p = setup();
  p.approach();
  p.state.allowed=false;
  p.activity.step(.02);
  p.state.allowed=true;
  p.approach();
  p.panels[0].onFinish('success');
  assert.ok(isLocked(p.car) && p.activity.busy);
  p.panels[1].onFinish('success');
  assert.ok(!isLocked(p.car));
});

test('trade excludes owner, cargo, passengers and requires a single stationary handoff',()=>{
  const {car,host,state,events} = setup();
  const {deliver} = state.hooks;
  assert.equal(deliver(car),false);
  car.theftAccess='started';
  for (const key of ['owned','securityCopy','story','speed']) {
    car[key]=1;
    assert.equal(deliver(car),false);
    car[key]=0;
  }
  state.cargo={};
  assert.equal(deliver(car),false);
  state.cargo=null;
  car.seats[1]={};
  assert.equal(deliver(car),false);
  car.seats.length=0;
  assert.equal(deliver(car),true);
  assert.equal(deliver(car),false);
  assert.deepEqual(events,['sold']);
  assert.ok(!host.parked().length && !host.parkedFleet[0] && !host.vehicles.cars.size);
});

test('cabins use distinct, one-time finds in the character bag and roll back failed saves',()=>{
  const {car} = setup();
  car.theftAccess='open';
  const find=cabinFind(car);
  assert.equal(cabinFind({...car,securityCopy:true}),null);
  const storage = {getItem(){return this.value ?? null;},setItem(_,v){this.value=v;}};
  const make = ()=>new Bag(withTrunkFinds(storage));
  const bag = make();
  assert.ok(canSearch(bag,car));
  storage.value='{}';
  assert.equal(takeFind(bag,find),false);
  assert.equal(bag.count(),0);
  assert.equal(bag.store.finds.size,0);
  assert.equal(takeFind(make(),find),true);
  const reload = make();
  assert.ok(!canSearch(reload,car));
  assert.equal(takeFind(reload,cabinFind({...car,x:99})),false);
  assert.equal(reload.count(),1);
});
