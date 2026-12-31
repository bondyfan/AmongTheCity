import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { loadCity } from '../js/geo.js';
import { createWelcome } from '../js/welcome/flow.js';
import { isLocked } from '../js/carlocks.js';
import { setPlayRules } from '../js/playrules.js';
import { fill, levelOf } from '../js/fuel.js';
import { useSaves } from '../js/account-saves.js';
import { blank, welcomeState } from '../js/savegame.js';
import { _setRegionForTest } from '../js/regions.js';
import { FINISH } from '../server-city/races/course.js';
import { HALL } from '../js/welcome/story/m4/site.js';
import { HIDEOUT } from '../js/welcome/story/m5/site.js';
import { AUCTION } from '../js/welcome/story/m8/site.js';
import { returnToWelcome, settleOrganizerBet, startWelcomeRace, takeRaceParking,
  welcomeRoute, welcomeStore } from '../js/welcome/return.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene, PerspectiveCamera } = await import('three');
const { Vehicles } = await import('../js/vehicles.js');
const { Player } = await import('../js/player.js');
const { installDummies } = await import('../js/characters/dummy.js');
const { releaseCar, takeDeliveredCar } = await import('../js/welcome/story/car-release.js');
const m4 = await import('../js/welcome/story/m4/index.js');
const m6 = await import('../js/welcome/story/m6/index.js');
const { filmSet } = await import('../js/welcome/story/m8/set.js');
await import('./car-canvas.mjs');
const canvas = document.createElement;
document.createElement = name => Object.assign(canvas(name), {
  append(){}, setAttribute(){}, remove(){},
});
document.body = { append(){ } };
const { clearVictory } = await import('../js/mission-passed.js');
installDummies();

function setup(t, at = FINISH, state = welcomeState({phase:'life', kuba:{outcome:'delivered',paid:true},
  next:{completed:true,won:true,transfer:'done',story:{through:9,ending:'save'}}}), city) {
  const scene = new Scene(), vehicles = new Vehicles(scene), game = {car:null};
  const player = new Player(scene,at.x,at.z,0,'driver');
  const parked = [], removed = [], story = {};
  const storyCars = {
    addCar(...args) { const car = vehicles.add(...args); parked.push(car); return car; },
    offer(car) { if (!parked.includes(car)) parked.push(car); },
    exitCar() {
      if (game.car) this.offer(game.car);
      game.car = null;
      player.setInCar(null);
    },
    removeCar(car) {
      assert.ok(vehicles.cars.has(car),'a vehicle can only be removed once');
      removed.push(car);
      const i = parked.indexOf(car);
      if (i !== -1) parked.splice(i,1);
      vehicles.remove(car);
    },
    camReset(){},
  };
  const ctx = {
    game, player, parked, scene, vehicles, storyCars, camera:new PerspectiveCamera(),
    world:{city, walkY:()=>0, surfaceY:()=>({y:0}), supportY:()=>0, collide:()=>false, carHulls:()=>[],
      interiors:{models:new Map()}, stores:{floor:()=>0}},
    traffic:{cars:new Set()}, phone:{close(){}}, wanted:{onStars(fn) { ctx.star = fn; }, stars:()=>0},
    speakClip(){return {stop(){}};}, hint(){}, camReset(){},
  };
  const flow = createWelcome(ctx,{state,modules:{story},ready:()=>true,active:()=>true,save:()=>true});
  const tick = () => flow.update(.05);
  async function begin(n, mount) {
    let control;
    story['./m'+n+'/index.js'] = async () => ({start:{...player.pos,label:'Start'},mount(host,mission) {
      control = mission;
      return mount(host,mission);
    }});
    assert.ok(await flow.campaign().continuation.select(n));
    tick();
    assert.ok(control);
    return control;
  }
  function sit(car) {
    if (parked.includes(car)) parked.splice(parked.indexOf(car),1);
    game.car = car;
    player.setInCar(car);
  }
  function check(car,n) {
    assert.equal(car.mesh.parent,scene);
    assert.ok(vehicles.cars.has(car));
    assert.equal(parked.filter(c=>c===car).length,1);
    assert.equal(car.delivered,n);
    assert.ok(car.story && isLocked(car) && !car.owned && !car.unlocked);
    assert.equal(car.ignition,'off');
    assert.equal(car.speed,0);
    assert.equal(car.ai,null);
    assert.ok(!car.seats?.some(Boolean));
  }
  t.after(()=>{
    flow.dispose();
    player.dispose();
    clearVictory();
    for (const car of vehicles.cars) vehicles.remove(car);
  });
  tick();
  return {ctx,flow,begin,tick,sit,check,removed};
}

test('M4 drops off the driver and keeps the original marked van in the world until a replay',async t=>{
  const {ctx,flow,begin,tick,sit,check,removed} = setup(t);
  const own = ctx.storyCars.addCar('van',FINISH.x+25,FINISH.z,0);
  own.owned = true;
  const mission = await begin(4,m4.mount);
  const van = ctx.parked.find(c=>c!==own);
  const stripe = van.mesh.getObjectByName('servis');
  let freed = 0;
  stripe.geometry.addEventListener('dispose',()=>freed++);
  sit(van);
  Object.assign(van,{x:HALL.x,z:HALL.z,speed:.02,ctl:{},damage:.18,dryStart:FINISH});
  const plate = van.mesh.userData.registration;
  mission.complete();
  tick();
  check(van,4);
  assert.equal(ctx.game.car,null);
  assert.equal(ctx.player.inCar,null);
  assert.equal(van.x,HALL.x);
  assert.equal(van.z,HALL.z);
  assert.equal(van.ctl,null);
  assert.equal(van.dryStart,null);
  assert.equal(van.mesh.userData.registration,plate);
  assert.equal(van.damage,.18);
  assert.equal(van.mesh.getObjectByName('servis'),stripe);
  assert.equal(freed,0);
  assert.equal(ctx.scene.getObjectByName('Kuba'),undefined);
  assert.equal(ctx.scene.getObjectByName('Odtah'),undefined);
  setPlayRules({mode:'single',freeroam:true,realistic:false});
  try { assert.ok(isLocked(van)); } finally { setPlayRules({mode:'single'}); }
  Object.assign(ctx.player.pos,{x:FINISH.x,z:FINISH.z});
  tick();
  check(van,4);
  const again = await begin(4,m4.mount);
  assert.equal(freed,1);
  assert.equal(removed.length,1);
  assert.equal(removed[0],van);
  const next = ctx.parked.find(c=>c!==own);
  sit(next);
  again.fail('Hlídka');
  tick();
  assert.equal(removed[1],next);
  assert.equal(ctx.vehicles.cars.size,1);
  assert.equal(ctx.parked[0],own);
  flow.dispose();
  assert.ok(ctx.vehicles.cars.has(own));
});

for (const success of [true,false]) test('M5 hands over the same BMW only at M6 start, success = '+success,async t=>{
  const {ctx,begin,tick,sit,check,removed} = setup(t,HIDEOUT);
  const car = ctx.storyCars.addCar('bmw',HIDEOUT.x,HIDEOUT.z,HIDEOUT.h,0xc51219);
  car.story = true;
  fill(car,7);
  const litres = levelOf(car);
  car.damage = .17;
  const mission = await begin(5,(host,api)=>({dispose(){releaseCar(host,api,car);}}));
  mission.complete();
  tick();
  check(car,5);
  assert.equal(takeDeliveredCar(ctx,4,'bmw',HIDEOUT),null);
  const skipped = m6.stage(ctx);
  assert.ok(skipped.at === car);
  skipped.dispose();
  check(car,5);
  const waiting = m6.stage(ctx);
  assert.ok(waiting.at === car);
  const drive = await begin(6,(host,api)=>m6.mount(host,{...api,waiting}));
  assert.ok(!takeDeliveredCar(ctx,5,'bmw',HIDEOUT));
  assert.equal(ctx.vehicles.cars.size,1);
  assert.equal(ctx.parked[0],car);
  assert.ok(!isLocked(car));
  assert.equal(car.damage,.17);
  assert.equal(levelOf(car),litres);
  sit(car);
  if (success) drive.complete();
  else drive.fail('Konec pokusu');
  tick();
  waiting.dispose();
  if (success) {
    check(car,6);
    assert.equal(removed.length,0);
    return;
  }
  assert.equal(removed.length,1);
  assert.equal(removed[0],car);
  assert.equal(ctx.vehicles.cars.size,0);
  assert.equal(ctx.parked.length,0);
});

for (const [n,kind,ending] of [[7,'octaviaCombi'],[9,'mercedes','save'],[9,'mercedes','betray']]) {
  test('M'+n+' keeps the car after a successful ending '+(ending ?? ''),async t=>{
    const {ctx,begin,tick,check} = setup(t);
    const car = Object.assign(ctx.storyCars.addCar(kind,1,3,0),{story:true,unlocked:true});
    const mission = await begin(n,(host,api)=>({dispose(){releaseCar(host,api,car);}}));
    mission.complete(ending);
    tick();
    check(car,n);
  });
}

test('cancelling while driving removes the car as soon as the driver exits',async t=>{
  const {ctx,begin,flow,tick,removed,sit} = setup(t);
  const car = Object.assign(ctx.storyCars.addCar('van',1,3,0),{story:true,unlocked:true});
  await begin(4,(host,api)=>({dispose(){releaseCar(host,api,car);}}));
  sit(car);
  car.speed = 8;
  flow.campaign().continuation.cancel();
  tick();
  assert.ok(ctx.game.car === car && !car.delivered);
  ctx.storyCars.exitCar();
  tick();
  assert.equal(removed.length,1);
  assert.equal(ctx.parked.length,0);
});

test('a detached delivery cannot be taken again or left in the fleet',async t=>{
  const {ctx,begin,tick,removed} = setup(t,HIDEOUT);
  const car = Object.assign(ctx.storyCars.addCar('bmw',HIDEOUT.x,HIDEOUT.z,0),{story:true});
  const mission = await begin(5,(host,api)=>({dispose(){releaseCar(host,api,car);}}));
  mission.complete();
  tick();
  car.mesh.removeFromParent();
  assert.ok(!takeDeliveredCar(ctx,5,'bmw',HIDEOUT));
  assert.equal(removed.length,1);
  assert.equal(ctx.vehicles.cars.size,0);
  assert.equal(ctx.parked.length,0);
});

for (const police of [false,true]) test('M2 releases both cars together, police on final frame = '+police,async t=>{
  const {ctx,flow,begin,tick,check,removed} = setup(t);
  const cars = ['rx7','silvia'].map((kind,i)=>Object.assign(ctx.storyCars.addCar(kind,7*i,0,0),
    {story:true,unlocked:true,ai:{},_litT:Infinity}));
  const mission = await begin(2,(host,api)=>({dispose(){
    for (const car of cars) releaseCar(host,{deferCar:api.deferCar},car);
  }}));
  mission.complete();
  if (police) ctx.star(1);
  tick();
  if (!police) for (const car of cars) check(car,2);
  assert.equal(removed.length,police ? 2 : 0);
  flow.dispose();
  flow.dispose();
  assert.equal(removed.length,2);
  assert.equal(ctx.vehicles.cars.size,0);
});

test('M8 parks only the identified truck without its driver and leaves the player in a personal car',async t=>{
  const {ctx,flow,begin,tick,sit,check} = setup(t,AUCTION);
  const own = ctx.storyCars.addCar('fabia',AUCTION.x+9,AUCTION.z,0);
  own.owned = true;
  sit(own);
  const set = filmSet(ctx);
  const other = set.truck({...AUCTION,x:AUCTION.x-12,number:46});
  const truck = set.truck({...AUCTION,number:47});
  set.depart(truck);
  set.drop(other);
  const mission = await begin(8,(_,api)=>({dispose(){set.dispose(api);}}));
  mission.complete();
  tick();
  check(truck,8);
  assert.ok(!ctx.vehicles.cars.has(other));
  assert.equal(ctx.game.car,own);
  assert.equal(ctx.player.inCar,own);
  flow.dispose();
  assert.equal(ctx.vehicles.cars.size,1);
});

function raceReturn(t,outcome) {
  function storage() {
    const rows = new Map();
    return {getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)};
  }
  const globals = {
    sessionStorage:storage(),localStorage:storage(),
    location:Object.assign(new URL('https://game.example/'),{reload(){}}),
    history:{state:{},replaceState(state,title,url) { this.state=state; location.href=url; }},
  };
  for (const [k,v] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{value:v,configurable:true});
    t.after(()=>{ if (old) Object.defineProperty(globalThis,k,old); else delete globalThis[k]; });
  }
  _setRegionForTest('cz');
  useSaves(null);
  const store = welcomeStore();
  const welcome = welcomeState({phase:'station',kuba:{outcome:'delivered',paid:true},next:{transfer:'done'}});
  assert.ok(store.save({...blank(),welcome,money:250,pos:{x:10,z:-125,h:0}}));
  assert.ok(startWelcomeRace(welcome.revision,{organizerBet:{mission:true,stake:250}},()=>true));
  assert.equal(settleOrganizerBet(outcome).outcome,outcome);
  const racers = [{kind:'octavia',look:51,color:0x2061aa,damage:.12,fuel:Infinity},
    {kind:'bmw',look:73,color:0x00a494,...FINISH}];
  assert.ok(returnToWelcome(outcome==='win',racers));
  assert.equal(welcomeRoute(),'resume');
  const restored = store.load().state;
  assert.equal(takeRaceParking(store,restored),outcome==='win');
  assert.equal(takeRaceParking(store,restored),false);
  assert.equal(restored.car,null);
  return restored.welcome;
}

for (const result of ['win','loss']) test('M3 carries finish cars across the return ticket only on a win: '+result,async t=>{
  let city;
  if (result === 'win') {
    const read = path => readFile(new URL('../public/'+path,import.meta.url));
    const path = 'data/regions/cz/manifest.json', manifest = JSON.parse(await read(path));
    manifest.tiles = manifest.tiles.filter(row=>row.tx===0 && row.tz===-1);
    t.mock.method(globalThis,'fetch',async name=>new Response(name===path?JSON.stringify(manifest):await read(name)));
    city = await loadCity(path);
    await city.ensureTiles(FINISH.x,FINISH.z);
    assert.ok(city.chunkIndex.size);
  }
  const state = raceReturn(t,result);
  const {ctx,check,flow,tick} = setup(t,FINISH,state,city);
  tick();
  assert.equal(ctx.vehicles.cars.size,result==='win'?2:0);
  if (result==='win') {
    for (const car of ctx.parked) check(car,3);
    const [player,rival] = ctx.parked;
    assert.equal(player.look,51);
    assert.equal(player.damage,.12);
    assert.notEqual(player.fuel,Infinity);
    assert.equal(rival.look,73);
    assert.ok(Math.hypot(player.x-rival.x,player.z-rival.z)>6);
    const van = m4.stage(ctx);
    assert.ok(van);
    assert.equal(ctx.vehicles.cars.size,3);
    van.dispose();
  }
  flow.dispose();
  assert.equal(ctx.parked.length,0);
});
