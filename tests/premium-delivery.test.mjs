import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const { Garage } = await import('../js/garage.js');
const { Placement } = await import('../js/spawn-preview.js');
const { kindOf } = await import('../js/vehicles.js');
const { nearestParked, AIRFIELDS } = await import('../js/airfield.js');
const { nearbyHeli } = await import('../js/heli-crew.js');
const { indexJunctions, setStreetCity } = await import('../js/geo.js');
const { KerbParking, kerbStalls } = await import('../js/kerbparking.js');
const fleet = await import('../js/premium/fleet/model.js');
const { install, requestCar } = await import('../js/premium/delivery/install.js');
const { FIELDS, aircraftSpot } = await import('../js/premium/delivery/hangar.js');
const { createDelivery } = await import('../js/premium/delivery/service.js');
const { carSpot } = await import('../js/premium/delivery/parking.js');
const { deliveryScreen } = await import('../js/premium/delivery/screen.js');

// Headless logic tests. Real maps, collision rules, aircraft and fleet bindings,
// a flat floor and small doubles for the account, storage and phone.
function fixture(t) {
  const scene = new T.Scene();
  const cell = { roads:[], paved:[], crossings:[], buildings:[], trees:[], signs:[], furniture:[],
    rails:[], water:[], green:[], power:[], barriers:[], venues:[], calming:[] };
  const city = { chunkIndex:new Map([['0,0',cell]]), pois:[], waterways:[], signals:[] };
  const world = { city, built:new Map([['0,0',{}]]), heightAt:()=>221,
    surfaceY:()=>({y:221}), terrain:{ready:()=>true,heightAt:()=>221}, collide:()=>false };
  const player = { pos:{x:50,z:60}, y:221, grounded:true };
  const game = { mode:'play' };
  const controller = new AbortController();
  const state = { profile:'cz:realistic:player-one', active:true, ready:true, region:'cz' };
  const access = { premiumStatus:()=>state, hasPremium:()=>state.active };
  const vehicles = { cars:new Set() }, parked = [];
  const ctx = {
    game, player, scene, vehicles, parked, city, world, graphicsApi:'webgpu', signal:controller.signal,
    isBusy:()=>!!state.busy, regionId:()=>state.region, profileKey:()=>state.profile,
    wanted:{stars:()=>state.stars, searching:()=>state.searching}, vitals:{down:()=>state.down},
    hasCargo:()=>state.cargo, hint:text=>state.hint=text, worldMap:{setWaypoint:(x,z)=>state.goal={x,z}},
    phoneHome:{registerApp(app) { state.app = app; return () => { state.app = null; }; }},
    phone:{ isOpen:true, close(){ this.isOpen = false; } },
    showPhone(screen){ this.phone.screen = screen; },
  };
  ctx.phone.screen = ctx.phoneHome;
  const live = { game,player,world,vehicles,parked,scene,helis:[],fighters:[],peds:{peds:[]} };
  ctx.placement = new Placement(live);
  const garage = new Garage(ctx);
  ctx.career = {debug:{garage}, welcomeReady:()=>true, ownedVehicle:()=>garage.car,
    multiplayerKey:()=>state.online};
  const car = garage.car = {kind:'octavia', x:444,z:431,heading:1,y:221, len:kindOf('octavia').len,
    wid:kindOf('octavia').wid, speed:0, mesh:new T.Group(), owned:true, fleetId:'my-car', _fuel:13,
    color:0x224466, look:70, _buySeed:99, damage:.32, plate:'ABC123', seats:[]};
  scene.add(car.mesh);
  vehicles.cars.add(car);
  parked.push(car);
  const unbind = fleet.bindFleet(ctx);
  t.after(unbind);
  const saved = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>saved.get(key) ?? null, setItem:(key,value)=>saved.set(key,value),
  }});
  t.after(() => previous ? Object.defineProperty(globalThis,'localStorage',previous) : delete globalThis.localStorage);
  const create = () => createDelivery(ctx, { access, fleet, currentRoom:()=>state.room });
  const service = create();
  t.after(()=>service.dispose());
  function street() {
    const kerb = new KerbParking(city,vehicles,world,parked);
    // Let the first (empty) survey finish. Subsequent scans never add
    // parked traffic while the player is still looking at the street.
    kerb.update(1,player.pos,.5);
    const r = {t:'residential',_id:1,w:5.5,d:1,p:[[5,60],[115,60]],_len:110};
    cell.roads = [r];
    // streets.js only builds a kerb inside a built-up area.
    for (let x=6;x<110;x+=18) for (const z of [38,73]) {
      cell.buildings.push({t:'house',h:9,o:[[x,z],[x+9,z],[x+9,z+9],[x,z+9]]});
    }
    cell.crossings = [{p:[[50,60]]}];
    indexJunctions(cell.roads);
    setStreetCity(city);
    ctx.cityLife = {kerb};
    kerb.update(3,player.pos,.5);
    const stalls = kerbStalls(city,r);
    assert.ok(stalls.length > 1 && kerb.sideOf(r),'surveyed residential kerb');
    return stalls;
  }
  function airport(field) {
    const file = field.code === 'LKPD' ? '-1_0' : '-23_-2';
    const tile = JSON.parse(readFileSync(new URL('../public/data/tiles/' + file + '.json',import.meta.url)));
    const {x,z} = field;
    player.pos = {x,z};
    const near = ring => ring.some(([a,b]) => Math.hypot(a-x,b-z)<190);
    const area = { ...cell, paved:tile.paved.filter(o=>o.t==='apron'),
      buildings:tile.buildings.filter(b=>near(b.o)), barriers:tile.barriers.filter(b=>near(b.p)) };
    for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) {
      const key = (Math.floor(x/120)+i) + ',' + (Math.floor(z/120)+j);
      city.chunkIndex.set(key,area);
      world.built.set(key,{});
    }
    return area;
  }
  return { ctx, state, live, car, cell, garage, street, airport, saved, create, controller, service,
    deliver:()=>service.request('car',car.fleetId) };
}

test('one live vehicle from garage 04 moves to a real kerb away from the crossing, retaining state', t=>{
  const f = fixture(t);
  const stalls = f.street(), before = f.garage.snapshot();
  const result = f.deliver();
  assert.equal(result.ok,true,result.message);
  assert.equal(result.vehicle,f.car);
  assert.ok(stalls.some(p=>p.x===f.car.x && p.z===f.car.z));
  assert.ok(Math.abs(f.car.x-50) >= 7);
  assert.equal(f.car.mesh.position.y,f.car.y);
  assert.equal(f.car.mesh.rotation.y,f.car.heading);
  assert.equal(f.car.plate,'ABC123');
  const after = f.garage.snapshot();
  assert.deepEqual(after,{ ...before, x:f.car.x, z:f.car.z, y:f.car.y, h:f.car.heading });
  assert.equal(f.deliver().ok,false);
  assert.deepEqual(f.garage.snapshot(),after);
  assert.equal(f.ctx.parked.length,1);
  assert.equal(f.ctx.vehicles.cars.size,1);
  assert.equal(fleet.activeCar(),f.car);
});

test('an occupied, unbuilt, reserved, obstructed or unsuitable location is never used',t=>{
  const f = fixture(t);
  assert.equal(f.deliver().ok,false);
  f.cell.paved = [{t:'parking',o:[[38,38],[71,38],[71,75],[38,75]]}];
  const first = carSpot(f.ctx,f.car);
  assert.ok(first);
  f.live.peds.peds = [first];
  const second = carSpot(f.ctx,f.car);
  assert.ok(second);
  assert.notDeepEqual(first,second);
  f.ctx.vehicles.cars.add(second);
  assert.notDeepEqual(carSpot(f.ctx,f.car),second);
  f.ctx.world.collide = ()=>true;
  assert.equal(f.deliver().ok,false);
  f.ctx.world.collide = ()=>false;
  f.ctx.parkingLots = {reservedBays:()=>true};
  assert.equal(f.deliver().ok,false);
  f.ctx.parkingLots = null;
  f.ctx.world.built.clear();
  assert.equal(f.deliver().ok,false);
  assert.equal(f.car.x,444);
});

test('driver, passengers, boarding, coasting, cargo, missions, pursuits and both multiplayer paths veto delivery',t=>{
  const f = fixture(t);
  f.street();
  const { ctx, state, car } = f;
  const before = f.garage.snapshot();
  for (const [object,key,value] of [
    [ctx.game,'car',car], [ctx.player,'inCar',{}], [ctx.player,'boarding',{veh:car}],
    [ctx.player,'exiting',{veh:car}], [ctx.player,'grounded',false], [ctx.player,'transitRide',{}],
    [ctx,'missionActive',()=>true], [ctx.player,'held',0], [car,'seats',[null,{}]],
    [f.garage,'current',()=>false], [f.garage,'solo',false],
    [car,'driverExit',true], [car,'speed',1], [car,'_lat',.3], [car,'_parkKick',{}],
    [car,'story',true], [car,'owned',false], [car,'fleetStored',true], [car,'rocketWreck',{}],
    [state,'cargo',true], [state,'busy',true], [state,'down',true], [state,'stars',2],
    [state,'searching',true], [ctx,'net',{}], [state,'online','saved-room'], [state,'room',{}],
    [ctx,'graphicsApi',null], [state,'profile','different'], [state,'ready',false],
  ]) {
    const old = object[key];
    object[key] = value;
    const r = f.deliver();
    assert.ok(!r.ok && !r.locked,key);
    object[key] = old;
  }
  assert.equal(f.service.request('car','old-id').ok,false);
  f.controller.abort();
  assert.equal(f.deliver().ok,false);
  assert.deepEqual(f.garage.snapshot(),before);
});

test('a late membership change or a new passenger during a survey prevents a stale move',t=>{
  const f = fixture(t);
  f.street();
  f.ctx.placement.block = ()=>{ f.state.active = false; return ''; };
  assert.equal(f.deliver().ok,false);
  assert.equal(f.deliver().locked,true);
  f.state.active = true;
  f.ctx.placement.block = ()=>{ f.car.seats[1] = {}; return ''; };
  assert.equal(f.deliver().ok,false);
  assert.equal(f.car.x,444);
});

for (const field of FIELDS) test(field.code + ' has distinct apron spots clear of public aircraft for both models',t=>{
  const f = fixture(t);
  const area = f.airport(field);
  const origin = AIRFIELDS.find(a=>a.icao===field.code);
  f.live.helis.push({...origin.heli,heading:origin.heli.h,y:221});
  f.live.fighters.push(...origin.jets.map(j=>({...j,heading:j.h,y:222.35})));
  for (const kind of ['gripen','heli']) {
    const p = aircraftSpot(f.ctx,kind,field);
    assert.ok(p,kind);
    f.live.peds.peds.push(p);
    const fallback = aircraftSpot(f.ctx,kind,field);
    assert.ok(fallback && fallback.x !== p.x,kind + ' alternate');
    f.live.peds.peds.length = 0;
  }
  area.paved = [];
  assert.equal(f.service.request('gripen',field.code).ok,false);
  assert.equal(f.saved.size,0);
});

test('ownership, boarding and collection work across airports without cloning or claiming public vehicles',t=>{
  const f = fixture(t);
  const [a,b] = FIELDS;
  f.airport(a);
  const jet = f.service.request('gripen',a.code).vehicle;
  const heli = f.service.request('heli',a.code).vehicle;
  assert.ok(jet && heli);
  assert.equal(nearestParked(f.live.fighters,jet.x,jet.z),jet);
  assert.equal(nearbyHeli({pos:heli,y:heli.y},f.live.helis),heli);
  assert.equal(f.saved.size,2);
  assert.equal(f.service.request('heli',a.code).ok,false);
  f.airport(b);
  heli.rightSeat = {};
  assert.equal(f.service.request('heli',b.code).ok,false);
  heli.rightSeat = null;
  assert.equal(f.service.request('heli',b.code).vehicle,heli);
  assert.equal(f.service.request('gripen',b.code).vehicle,jet);
  assert.equal(f.live.fighters.length,1);
  assert.equal(f.live.helis.length,1);
  assert.ok(Math.abs(jet.y-222.35)<.001);
  assert.equal(f.service.aircraft('gripen').base,a.code);
  f.service.dispose();
  const restored = f.create();
  assert.equal(restored.aircraft('heli').owned,true);
  assert.equal(restored.aircraft('heli').vehicle,undefined);
  assert.equal(restored.request('heli',b.code).ok,true);
  restored.dispose();
  f.state.profile = 'cz:realistic:player-two';
  assert.equal(restored.aircraft('heli'),null);
  assert.equal(restored.car(),null);
  assert.equal(f.create().aircraft('heli').owned,false);
});

test('expiry waits through a flight, exit and rotor stop, keeps registrations and allows renewal',t=>{
  const f = fixture(t);
  const field = FIELDS[0];
  f.airport(field);
  const publicHeli = {x:0,z:0};
  f.live.helis.push(publicHeli);
  const h = f.service.request('heli',field.code).vehicle;
  h.airborne = true;
  f.state.active = false;
  f.service.step(1);
  assert.equal(f.live.helis[1],h);
  h.airborne = false;
  h.seats = [null,{}];
  f.service.step(1);
  assert.equal(f.live.helis[1],h);
  h.seats = [];
  f.ctx.player.exiting = {veh:h};
  f.service.step(1);
  assert.equal(f.live.helis[1],h);
  f.ctx.player.exiting = null;
  h.rotorSpeed = 4;
  f.service.step(1);
  assert.equal(f.live.helis[1],h);
  h.rotorSpeed = 0;
  f.service.step(1);
  assert.deepEqual(f.live.helis,[publicHeli]);
  assert.equal(h.mesh.parent,null);
  assert.equal(f.service.aircraft('heli').owned,true);
  assert.equal(f.service.request('heli',field.code).locked,true);
  f.state.active = true;
  assert.equal(f.service.request('heli',field.code).ok,true);
  assert.equal(f.saved.size,1);
});

test('free, offline verification, wrong region, distance and failed storage never create aircraft',t=>{
  const f = fixture(t);
  const field = FIELDS[0];
  const get = ()=>f.service.request('gripen',field.code);
  assert.equal(get().ok,false);
  f.airport(field);
  f.state.region = 'mahe';
  assert.equal(get().ok,false);
  f.state.region = 'cz';
  f.state.active = false;
  assert.equal(get().locked,true);
  f.state.ready = false;
  assert.equal(get().locked,undefined);
  f.state.active = f.state.ready = true;
  const k = f.service.aircraft('gripen').key;
  f.saved.set(k,'{"v":99}');
  assert.equal(get().ok,false);
  assert.equal(f.saved.get(k),'{"v":99}');
  f.saved.clear();
  localStorage.setItem = ()=>{throw Error('quota');};
  const before = f.ctx.scene.children.length;
  assert.equal(get().ok,false);
  assert.equal(f.ctx.scene.children.length,before);
  assert.equal(f.live.fighters.length,0);
});

test('registration, opening from the launcher and disposal are tied to the current world',async t=>{
  const f = fixture(t);
  const session = install(f.ctx);
  assert.equal(f.state.app.id,'delivery');
  await f.state.app.open();
  assert.equal(f.ctx.phone.screen.title,'Přistavení');
  assert.equal(await requestCar(f.car.fleetId),false);
  session.dispose();
  assert.equal(f.ctx.phone.isOpen,false);
  assert.equal(f.state.app,null);
  assert.equal(await requestCar(f.car.fleetId),false);
});

test('phone makes a map route on Free and performs an explicit aircraft pickup on Premium',t=>{
  const f = fixture(t);
  const doc = globalThis.document;
  t.after(()=>{ if (doc) globalThis.document = doc; else delete globalThis.document; });
  globalThis.document = { createElement:()=>({
    setAttribute(){},addEventListener(type,fn){ this[type] = fn; },scrollIntoView(){},
  }) };
  const items = [];
  const screen = f.ctx.phone.screen = deliveryScreen(f.ctx,f.service);
  screen.build({append:(...a)=>items.push(...a)});
  f.state.active = false;
  screen.refresh();
  items.find(b=>b.textContent === 'Najít auto na mapě').click();
  assert.deepEqual(f.state.goal,{x:f.car.x,z:f.car.z});
  f.ctx.phone.isOpen = true;
  f.state.active = true;
  f.airport(FIELDS[0]);
  screen.refresh();
  const take = items.find(b=>b.textContent === 'Získat a vyzvednout');
  assert.equal(take.disabled,false);
  take.click();
  assert.equal(f.ctx.phone.isOpen,false);
  assert.equal(f.live.fighters.length,1);
  assert.equal(f.state.goal.x,f.live.fighters[0].x);
});
