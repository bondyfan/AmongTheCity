import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { FINISH } from '../server-city/races/course.js';
import { STATION_DROPOFF, STATION_HOST, reservedBay } from '../js/welcome/station-meet.js';
import { HALL } from '../js/welcome/story/m4/site.js';
import { HIDEOUT } from '../js/welcome/story/m5/site.js';
import { SERVICE } from '../js/welcome/story/m6/site.js';
import { AUCTION } from '../js/welcome/story/m8/site.js';
import { ramp, local } from '../js/welcome/story/m9/road.js';
import { PALAC, distance } from '../js/welcome/kuba/route.js';
import { city as route } from '../js/heist-route.js';

register(new URL('./three-alias.mjs',import.meta.url));
const dom = new Proxy(function(){}, {
  get:(_,k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function*(){} :
    k === 'length' ? 0 : k === 'hidden' ? true : dom,
  set:() => true, apply:() => dom, construct:() => dom,
});
globalThis.document = globalThis.window = dom;
globalThis.location = Object.assign(new URL('https://game.example/'),{reload() {}});
globalThis.history = {replaceState(state,title,url) {
  this.state = state;
  if (url) location.href = url;
}};
mock.timers.enable({apis:['setTimeout']});
const { Scene,Group } = await import('three');
const { kindOf } = await import('../js/vehicles.js');
const { Placement } = await import('../js/spawn-preview.js');
const { loadCity, chunkKey } = await import('../js/geo.js');
const { Garage } = await import('../js/garage.js');
const { missionParking } = await import('../js/welcome/mission-parking.js');
const { trip, FARE } = await import('../js/welcome/kuba/trip.js');
const { createWelcome } = await import('../js/welcome/flow.js');
const { createStory } = await import('../js/welcome/story/controller.js');
const { blank, sanitize, welcomeState, FREE_SAVE_KEY, browserStore } = await import('../js/savegame.js');
const race = await import('../js/welcome/return.js');
const career = await import('../js/career.js');
const wallet = await import('../js/wallet.js');
const vitals = await import('../js/vitals.js');

function storage() {
  const values = new Map();
  return {
    getItem:key => values.get(key) ?? null,
    setItem(key,value) {
      if (this.denied) throw Error('quota');
      values.set(key,String(value));
    },
    removeItem:key => values.delete(key),
  };
}
beforeEach(() => {
  for (const key of ['localStorage','sessionStorage'])
    Object.defineProperty(globalThis,key,{configurable:true,value:storage()});
  history.state = {};
  wallet.reset();
  vitals.reset();
});

const at = { x:50,z:60,h:0,y:221 };
const owned = {kind:'octavia', x:444,z:431,h:1,y:221,color:0x224466,look:70,
  seed:99,damage:.32,fuel:13,flatTyres:1,brokenLamps:2,id:'my-car'};
function host(point = at, city) {
  const cell = { roads:[],paved:[{t:'parking',o:[[55,49],[89,49],[89,73],[55,73]]}] };
  city ??= {chunkIndex:new Map([[chunkKey(point.x,point.z),cell]]),pois:[]};
  const world = { city, heightAt:()=>221, walkY:()=>221, surfaceY:()=>({y:221}),
    terrain:{ready:()=>true,heightAt:()=>221}, collide:()=>false };
  const scene = new Scene(), parked = [];
  const vehicles = { cars:new Set(),
    add(kind,x,z,heading,color,look) {
      const {len,wid} = kindOf(kind), mesh = new Group();
      const c = {kind,x,z,len,wid,heading,color,look,y:221,speed:0,mesh,seats:[]};
      mesh.position.set(x,221,z);
      scene.add(mesh);
      this.cars.add(c);
      return c;
    },
  };
  const player = { pos:{x:point.x,z:point.z}, y:221,heading:point.h ?? 0,grounded:true };
  const h = { world,scene,vehicles,player,parked,parkedFleet:[],game:{mode:'play'},input:{onKey(){}},
    phone:{close(){}},worldMap:{setWaypoint(){}},wallet,vitals,active:true,hint(){},career };
  h.placement = new Placement({...h,helis:[],fighters:[],peds:{peds:[]}});
  return h;
}

function fixture(point,city) {
  const h = host(point,city), garage = new Garage(h);
  garage.restore(owned,true);
  return { h,garage,car:garage.car, plan:()=>missionParking(h,garage) };
}

test('the only object moved is the active car, with the same garage identity, parts and fuel',()=>{
  const {h,garage,car,plan} = fixture();
  const before = garage.snapshot();
  const loan = h.loanCar = h.vehicles.add('golf4',48,60,0);
  h.parked.push(loan);
  h.game.car = loan;
  h.player.inCar = loan;
  const first = plan().saved;
  const van = h.vehicles.add('van',first.x,first.z,first.h);
  van.story = true;
  h.parked.push(van);
  const move = plan();
  assert.ok(move && distance(move.saved,van)>2);
  assert.deepEqual(garage.snapshot(),before);
  move.apply();
  assert.equal(garage.car,car);
  assert.deepEqual(h.parked,[car,loan,van]);
  assert.equal(h.vehicles.cars.size,3);
  assert.equal(h.game.car,loan);
  assert.equal(loan.x,48);
  assert.equal(van.x,first.x);
  assert.deepEqual(garage.snapshot(),move.saved);
  assert.deepEqual(move.saved,{...before,x:car.x,y:car.y,z:car.z,h:car.heading});
  assert.deepEqual(car.mesh.position.toArray(),[car.x,car.y,car.z]);
  assert.equal(car.mesh.rotation.y,car.heading);
  assert.equal(plan(),null);
});

test('missing, occupied, borrowed, moving, unsafe or unavailable vehicles stay put',()=>{
  const {h,garage,car,plan} = fixture();
  assert.ok(plan());
  for (const [obj,key,value] of [
    [garage,'car',null], [car,'owned',false], [car,'story',true], [car,'seats',[{}]],
    [car,'driver',{}], [car,'sinking',true], [car,'damage',1], [car,'fleetStored',true],
    [car,'speed',1], [car,'airborne',true], [car,'proxy',true], [car,'testDrive','loan'],
    [h,'hasCargo',()=>true], [h.game,'car',car], [h.player,'boarding',{veh:car}],
    [h.player,'doorAnim',{veh:car}], [h,'parked',[]], [h.vehicles,'cars',new Set()],
    [h.world,'collide',()=>true], [h.world.terrain,'ready',()=>false],
    [h,'parkingLots',{reservedBays:()=>true}], [h.world,'built',new Map()],
  ]) {
    const old = obj[key];
    obj[key] = value;
    assert.equal(plan(),null,key);
    obj[key] = old;
  }
  assert.equal(car.x,owned.x);
  assert.deepEqual(h.parked,[car]);
});

test('a roadside fallback cannot use a junction, a railway or a reserved strip',()=>{
  const {h,plan} = fixture();
  const cell = h.world.city.chunkIndex.get('0,0');
  cell.paved = [];
  const road = {t:'service',d:1,w:6,p:[[0,60],[110,60]],_len:110};
  cell.roads = [road];
  const spot = plan().saved;
  assert.ok(Math.abs(spot.z-60)>4);
  road._jz = [0,110];
  assert.equal(plan(),null);
  delete road._jz;
  cell.rails = [{p:[[0,55],[110,55]]},{p:[[0,65],[110,65]]}];
  assert.equal(plan(),null);
  cell.rails = [];
  h.parkingLots = {reservedBays:()=>true};
  assert.equal(plan(),null);
});

test('survey the actual station, Lidl, warehouse, Hůrka, service, garage, auction and both finales',async t=>{
  // Index the same map outlines as the game, using a level floor and a
  // separate live obstacle at each handover. No renderer or traffic loop.
  t.mock.method(globalThis,'fetch',async url=>new Response(await readFile(new URL('../public/data/tiles/'+url,import.meta.url))));
  for (const [tile,points] of [
    ['0_-1',[STATION_DROPOFF,STATION_HOST,FINISH,HIDEOUT,SERVICE,PALAC]],
    ['0_0',[route.door]], ['1_0',[HALL]], ['-18_-2',[AUCTION,ramp(29)]],
  ]) {
    const city = await loadCity(tile+'.json');
    for (const p of points) {
      const {h,plan} = fixture(p,city);
      h.vehicles.add('bmw',p.x+2,p.z,0).story = true;
      const spot = plan()?.saved;
      assert.ok(spot,'no safe bay by '+JSON.stringify(p));
      const d = distance(p,spot);
      t.diagnostic(tile+' '+p.x+','+p.z+' -> '+d.toFixed(1)+' m');
      assert.ok(d>=5 && d<=95);
      assert.equal(reservedBay(spot),false);
      const {m,right} = local(spot);
      assert.ok(m<=-3 || m>=33 || right<=-7 || right>=9);
    }
  }
});

const welcome = (phase='life') => welcomeState({phase,kuba:{outcome:'delivered',paid:true},
  next:phase==='life' ? {won:true,completed:true,story:{through:8},past:2} : {transfer:'done'}});
const saved = (phase='life') => ({...blank(),pos:at,tod:.72,money:1301,car:owned,welcome:welcome(phase)});
const choice = {mode:'single',freeroam:true,realistic:true,welcome:true};
async function open(store, pick = choice) {
  career.choose(pick);
  const pos = store.peek().state.pos;
  const h = host(pos);
  if (pos.x === FINISH.x) {
    const cell = h.world.city.chunkIndex.get(chunkKey(pos.x,pos.z));
    cell.paved[0].o = [[8,6],[38,6],[38,26],[8,26]].map(([x,z])=>[pos.x+x,pos.z+z]);
  }
  await career.spawn(h.player,h.world.city);
  career.attach(h);
  const returning = career.returningFromMission();
  career.update(1/60);
  assert.ok(career.welcomeReady());
  return Object.assign(h,{returning,state:career.kubaCampaign(),save:career.saveWelcome,phase:career.kubaCampaign().phase});
}

test('M1 keeps the driver in the loan and parks the owned vehicle only after Kuba steps out',async()=>{
  const store = race.welcomeStore();
  const state = {...saved(),pos:{...STATION_DROPOFF,h:0,y:221},
    welcome:welcomeState({phase:'kuba',kuba:{picked:true}})};
  assert.ok(store.save(state,100));
  const h = await open(store), {x,z} = h.player.pos;
  const cell = h.world.city.chunkIndex.get(chunkKey(x,z));
  cell.paved[0].o = [[x,z+14],[x+36,z+14],[x+36,z+30],[x,z+30]];
  const car = career.ownedVehicle();
  const loan = h.game.car = h.player.inCar = h.vehicles.add('golf4',x,z,0);
  h.player.seat = 0;
  const body = {pos:{x,z},y:221,inCar:loan};
  loan.seats = [h.player,body];
  const flow = createWelcome(h,{state:h.state,ready:()=>true,active:()=>true,save:career.saveWelcome,
    modules:{kuba:ctx=>trip(ctx,{
      passenger:()=>({body,update(){},dispose(){},leave(){body.inCar = loan.seats[1] = null;return true;}}),
      display:()=>({update(){},dispose(){}}),passed(){},notify:assert.fail,
    })}});
  flow.update(.05);
  assert.equal(car.x,owned.x);
  for (let n=0;n<20 && h.phase==='kuba';n++) flow.update(.05);
  const after = store.peek().state;
  assert.equal(after.welcome.kuba.outcome,'delivered');
  assert.equal(after.money,state.money+FARE);
  assert.equal(h.game.car,loan);
  assert.deepEqual([loan.x,loan.z],[x,z]);
  assert.equal(career.ownedVehicle(),car);
  assert.ok(distance(after.car,car)<.08 && distance(car,loan)<40);
  flow.dispose();
});

test('only a successful chapter moves the live car in its checkpoint, including replays',async()=>{
  for (const [n,result] of [[2,'complete'],[4,'fail'],[5,'cancel'],[7,'complete'],['garage','complete'],[9,'complete']]) {
    const store = race.welcomeStore();
    localStorage.removeItem(store.key);
    assert.ok(store.save(saved(),100));
    const h = await open(store);
    const car = career.ownedVehicle();
    assert.ok(career.saveWelcome());
    assert.equal(car.x,owned.x);
    const key = n==='garage' ? './m7/return.js' : './m'+n+'/index.js';
    let api;
    const story = createStory(h,{[key]:async()=>({start:at,mount(_,run){api=run;return {};}})});
    assert.ok(await story.select(n));
    story.update(.016);
    if (result==='cancel') story.card().cancel();
    else {
      if (result==='fail') api.fail('Test');
      else api.complete(n===9 ? 'save' : undefined);
      story.update(.016);
    }
    assert.equal(career.ownedVehicle(),car);
    assert.equal(car.x!==owned.x,result==='complete',String(n));
    assert.deepEqual(store.peek().state.car,sanitize({car:career.debug.garage.snapshot()}).car);
    assert.equal(h.parked.length,1);
    story.dispose();
  }
});

test('quota refusal leaves the active car and its previous save at the original location',async()=>{
  const store = race.welcomeStore();
  assert.ok(store.save(saved(),100));
  await open(store);
  localStorage.denied = true;
  assert.equal(career.saveWelcome({passed:true}),false);
  assert.equal(career.ownedVehicle().x,owned.x);
  assert.equal(store.peek().state.car.x,owned.x);
});

test('M3 mission win moves once on return for both saves, never on a loss or ordinary wager',async()=>{
  for (const local of [false,true]) for (const outcome of ['win','loss','ordinary']) {
    const store = local ? race.welcomeStore() : browserStore(FREE_SAVE_KEY);
    localStorage.removeItem(store.key);
    const mission = outcome!=='ordinary';
    assert.ok(store.save(saved(mission?'station':'life'),100));
    const pick = {organizerBet:{mission,stake:1301}};
    assert.ok(local ? race.startWelcomeRace(store.peek().state.welcome.revision,pick,()=>true) :
      race.startVisit({uid:null,mode:'single',freeroam:true,realistic:true},()=>true,pick));
    assert.ok(race.settleOrganizerBet(outcome==='loss'?'loss':'win'));
    assert.ok(race.returnToWelcome(outcome!=='loss'));
    const back = local ? (assert.equal(race.welcomeRoute(),'resume'),choice) : race.resumeVisit();
    const h = await open(store,back);
    assert.equal(h.returning,outcome==='win');
    assert.equal(career.ownedVehicle().x!==owned.x,outcome==='win');
    const after = store.peek().state;
    assert.ok(distance(after.car,career.ownedVehicle())<.08);
    assert.equal(after.money,outcome==='loss'?0:2602);
    assert.equal(after.tod,.72);
    assert.equal(h.parked.length,1);
    assert.equal((await open(store,back)).returning,false);
    assert.deepEqual(store.peek().state,after);
  }
});

test('only completed memories park the present car, with no second move after reload',async()=>{
  for (const memoryResult of [0,-1,1,2]) {
    const store = race.welcomeStore();
    localStorage.removeItem(store.key);
    assert.ok(store.save(saved(),100));
    const h = await open(store,{...choice,memoryResult});
    assert.equal(h.returning,memoryResult>0);
    assert.equal(career.ownedVehicle().x!==owned.x,memoryResult>0);
    const after = store.peek().state;
    assert.ok(distance(after.car,career.ownedVehicle())<.08);
    assert.equal((await open(store)).returning,false);
    assert.deepEqual(store.peek().state,after);
  }
});
