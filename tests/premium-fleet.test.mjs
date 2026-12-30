import { test, afterEach, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import './car-canvas.mjs';
import { blank, makeStore, parse, sanitize, serialize } from '../js/savegame.js';
import * as wallet from '../js/wallet.js';
import { setPlayRules } from '../js/playrules.js';
import { showroomOffer } from '../js/prices.js';
import * as access from '../js/premium/access.js';
import * as fleet from '../js/premium/fleet/model.js';
import { fleetRows, selectDisplayed } from '../js/premium/garages/model.js';
import { editCar, readAppearance } from '../js/premium/tuning/model.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Garage } = await import('../js/garage.js');
const { install } = await import('../js/premium/fleet/install.js');
const { carProblem, moveCar } = await import('../js/premium/delivery/parking.js');
const { Scene } = await import('three');
const { Vehicles } = await import('../js/vehicles.js');

const spot = { x:120,z:40,h:.4 };
const price = kind => showroomOffer(kind).price;
const order = (g,kind='fabia',q=price(kind)) => g.order(kind,0x3377aa,18,spot,q);
const save = g => parse(serialize({ ...blank(), car:g.snapshot(), fleet:g.snapshotFleet(), money:wallet.money() })).state;
function load(g, s) { g.restore(s.car,true,s.fleet); }
function storage() {
  const values = new Map();
  return { getItem:k => values.get(k) ?? null, setItem:(k,v) => values.set(k,v),removeItem:k=>values.delete(k) };
}

let status, app, original = globalThis.fetch;
async function premium(active) {
  status = active;
  await access.bindPremiumAccount('test-account',true);
  assert.equal(access.hasPremium(),active === true);
}
beforeEach(async () => {
  wallet.setMoney(50000000);
  globalThis.window = new EventTarget();
  Object.defineProperty(globalThis,'localStorage',{value:storage(),configurable:true});
  globalThis.fetch = async path => {
    assert.equal(path,'/account/premium/status');
    if (status == null) throw Error('offline');
    return Response.json({uid:'test-account',mode:'test',active:status,plan:'monthly',
      expiresAt:Date.now()+3600_000,serverTime:Date.now()});
  };
  await premium(false);
});
afterEach(async () => {
  app?.dispose();
  app = null;
  await access.bindPremiumAccount(null);
  setPlayRules(null);
  globalThis.fetch = original;
  delete globalThis.window;
  delete globalThis.localStorage;
});

function fixture(real = false) {
  const scene = new Scene(), cars = new Set();
  const vehicles = real ? new Vehicles(scene) : {
    cars,
    add(kind,x,z,heading,color,look) {
      const c = {kind,x,z,heading,color,look,y:220,speed:0,mesh:{parent:scene}};
      cars.add(c);
      return c;
    },
    remove(car) { assert.ok(cars.delete(car)); },
  };
  const ctx = { game:{mode:'play'}, parked:[], parkedFleet:[], scene, vehicles,
    player:{pos:{x:0,z:0},y:220}, profileKey:()=>'player', isBusy:()=>false, graphicsApi:'webgpu',
    phoneHome:{registerApp(a) { ctx.app = a; return () => delete ctx.app; }},
    signal:new AbortController().signal };
  const g = new Garage(ctx);
  ctx.career = {debug:{garage:g},ownedVehicle:()=>g.car};
  return {ctx,g,attach() { app?.dispose(); app = install(ctx); }};
}

test('the legacy car survives migration and gets the same ID before and after autosave', () => {
  const car = {kind:'octavia',x:88,z:54,h:.5,y:2,seed:705,look:38,damage:.34,
    color:1100,fuel:12.08,parkOrigin:'k:11,33',retail:true,parkIdx:null};
  const source = JSON.stringify({v:2,money:4521,car});
  const first = fixture(), second = fixture();
  for (const {g} of [first,second]) {
    const {state} = parse(source);
    load(g,state); load(g,state);
    assert.equal(g.count,1);
    const {id,...rest} = g.snapshot();
    assert.ok(id);
    assert.deepEqual(rest,car);
  }
  assert.equal(first.g.car.fleetId,second.g.car.fleetId);
  assert.deepEqual(save(first.g).car,first.g.snapshot());
  assert.equal(save(first.g).fleet,undefined);
});

test('Free requires explicit credit and an exact trade target, even on a zero balance', () => {
  const {g,ctx} = fixture();
  const roadster = order(g,'roadster');
  const before = wallet.money();
  assert.equal(g.tradeInValue(),4000000);
  assert.equal(order(g),null);
  assert.equal(order(g,'fabia',0),null);
  const review = g.quote(price('fabia'),true);
  assert.equal(review.total,0);
  assert.equal(order(g,'fabia',{...review,tradeId:'wrong'}),null);
  roadster.damage = .2;
  assert.equal(order(g,'fabia',review),null);
  assert.equal(wallet.money(),before);
  assert.equal(g.car,roadster);
  wallet.setMoney(0);
  const car = order(g,'fabia',g.quote(price('fabia'),true));
  assert.ok(car.owned);
  assert.equal(wallet.money(),0);
  assert.deepEqual(ctx.parked,[car]);
  assert.equal(g.count,1);
  assert.equal(order(g,'fabia',review),null);
});

test('street sale rechecks the offer and charges only for a confirmed purchase', async () => {
  const {ctx,g} = fixture();
  const c = ctx.vehicles.add('tesla',1,3,1,7,5);
  c.cid = 'l:100,300';
  ctx.parked.push(c);
  assert.ok(g.buy(c));
  const other = ctx.vehicles.add('fabia',45,1,.4,8,2);
  ctx.parked.push(other);
  const before = wallet.money();
  assert.equal(g.buy(other),false);
  const q = g.quote(g.view(other).offer.price,true);
  other.damage = .77;
  assert.equal(g.buy(other,q),false);
  assert.equal(wallet.money(),before);
  await premium(true);
  const full = g.view(other).offer.price;
  assert.ok(g.buy(other,g.quote(full)));
  assert.equal(wallet.money(),before-full);
  assert.equal(g.stored[0].parkOrigin,c.cid);
  assert.equal(g.stored[0].id,c.fleetId);
  assert.deepEqual(ctx.parked,[other]);
  assert.equal(g.buy(other),false);
  assert.equal(g.buy(c),false);
});

test('solo stored street cars release their public twin even in a late city, protecting occupied and shared slots', async () => {
  await premium(true);
  const street = ({ctx}) => {
    const c = ctx.vehicles.add('fabia',72,30,1,7,5);
    ctx.parkedFleet[4] = c;
    c.parkIdx = 4;
    ctx.parked.push(c);
    return c;
  };
  const first = fixture(), original = street(first);
  assert.ok(first.g.buy(original));
  const pending = fixture(), occupied = street(pending);
  occupied.seats = [{}];
  load(pending.g,save(first.g));
  assert.equal(pending.g.car,null);
  assert.equal(pending.g.count,1);
  assert.equal(order(pending.g),null);
  assert.equal(save(pending.g).car.id,original.fleetId);
  occupied.seats = [];
  pending.g.reconcileParked();
  assert.equal(pending.g.car,occupied);
  assert.equal(pending.g.car.fleetId,original.fleetId);
  assert.equal(pending.ctx.vehicles.cars.size,1);
  assert.ok(order(first.g,'tesla'));
  const s = save(first.g);
  assert.equal(first.ctx.parkedFleet[4],null);
  const solo = fixture();
  street(solo);
  load(solo.g,s);
  assert.deepEqual(solo.ctx.parked,[solo.g.car]);
  assert.equal(solo.ctx.parkedFleet[4],null);
  const late = fixture();
  load(late.g,s);
  const twin = street(late);
  twin.seats = [{}];
  late.g.reconcileParked();
  assert.ok(late.ctx.parked.includes(twin));
  assert.equal(late.g.view(twin).offer,null);
  assert.equal(late.g.selectCar(original.fleetId),false);
  twin.seats = [];
  late.g.reconcileParked();
  assert.deepEqual(late.ctx.parked,[late.g.car]);
  assert.ok(late.g.selectCar(original.fleetId));
  assert.equal(late.ctx.parkedFleet[4],late.g.car);
  assert.equal(late.ctx.vehicles.cars.size,1);
  const shared = fixture(), publicCar = street(shared);
  shared.g.restore(s.car,false,s.fleet);
  shared.g.reconcileParked();
  assert.ok(shared.g.selectCar(original.fleetId));
  assert.equal(shared.ctx.parkedFleet[4],publicCar);
  assert.equal(shared.ctx.parked.length,2);
  assert.notEqual(shared.g.car,publicCar);
});

test('ten identical purchases have ten IDs, full prices and one live car, including after reload', async () => {
  await premium(true);
  const {ctx,g} = fixture();
  const balance = wallet.money(), ids = new Set();
  for (let i=0;i<10;i++) ids.add(order(g).fleetId);
  assert.equal(ids.size,10);
  assert.equal(g.capacity,10);
  assert.equal(order(g),null);
  assert.equal(wallet.money(),balance-10*price('fabia'));
  assert.equal(ctx.vehicles.cars.size,1);
  const next = fixture();
  const s = save(g);
  load(next.g,s); load(next.g,s);
  assert.equal(next.ctx.parked.length,1);
  assert.deepEqual(new Set(next.g.listCars().map(c=>c.id)),ids);
  const trade = next.g.quote(price('tesla'),true);
  const last = next.g.car.fleetId;
  assert.ok(order(next.g,'tesla',trade));
  assert.equal(next.g.count,10);
  assert.equal(next.g.listCars().some(c=>c.id===last),false);
  assert.equal(wallet.money(),s.money-trade.total);
});

test('expiry keeps current drive intact, choice is once, renewal restores every original exactly once', async () => {
  const {g,ctx,attach} = fixture();
  attach();
  await premium(true);
  const a = order(g), b = order(g,'tesla'), c = order(g,'octavia');
  const ids = new Set([a,b,c].map(v=>v.fleetId));
  ctx.game.car = c;
  const before = wallet.money();
  await premium(null);
  assert.equal(g.choosing,false);
  assert.equal(g.selectCar(b.fleetId,true),false);
  assert.equal(order(g),null);
  await premium(false);
  assert.equal(g.choosing,true);
  assert.equal(ctx.app.badge(),true);
  assert.equal(g.selectCar(b.fleetId,true),false);
  assert.equal(g.car,c);
  assert.equal(g.listCars().filter(c=>c.archived).length,2);
  ctx.game.car = null;
  assert.equal(fleet.selectCar(a.fleetId),false);
  assert.equal(g.selectCar(b.fleetId,true),true);
  assert.equal(g.selectCar(a.fleetId,true),false);
  assert.equal(g.choosing,false);
  const next = fixture();
  load(next.g,save(g)); next.attach();
  assert.equal(next.g.choosing,false);
  assert.equal(fleet.activeCarId(),b.fleetId);
  assert.equal(fleet.selectCar(a.fleetId),false);
  await premium(true); await premium(true);
  assert.equal(fleet.listCars().some(c=>c.archived),false);
  assert.deepEqual(new Set(fleet.listCars().map(c=>c.id)),ids);
  assert.equal(next.ctx.parked.length,1);
  assert.equal(wallet.money(),before);
  await premium(false);
  assert.ok(next.g.choosing);
  assert.ok(next.g.selectCar(b.fleetId,true));
  assert.ok(order(next.g,'golf4',next.g.quote(price('golf4'),true)));
  assert.equal(next.g.count,3);
  assert.ok(!next.g.choosing);
  assert.equal(next.g.listCars().some(c=>c.id===b.fleetId),false);
});

test('real vehicle swap preserves parts and position and integrates garage, tuning and delivery', async () => {
  const {g,ctx,attach} = fixture(true);
  const events = [];
  window.addEventListener('atc:fleet-change',e=>events.push(e.detail));
  attach();
  await premium(true);
  const car = order(g), id = car.fleetId;
  Object.assign(car,{flatTyres:3,brokenLamps:1,damage:.23,_fuel:16.5});
  const saved = editCar(ctx,fleet,access,id).save({ plate:'ABC12345',paint:'#deadbe' });
  assert.equal(saved.id,id);
  const other = order(g,'tesla');
  assert.equal(car.fleetStored,true);
  assert.equal(carProblem(ctx,fleet,other.fleetId),'');
  moveCar(other,{x:65,z:89,y:5,heading:1.6,pitch:0,roll:0});
  const row = fleetRows(fleet).find(c=>c.id===id);
  const session = { authorized:()=>true, near:()=>true, fleet };
  assert.equal(await selectDisplayed({...session,guest:true},row),false);
  assert.equal(await selectDisplayed(session,row),true);
  assert.equal(fleet.activeCarId(),id);
  assert.equal(fleet.activeCar(),g.car);
  assert.equal(carProblem(ctx,fleet,other.fleetId).length>0,true);
  assert.equal(g.car.owned,true);
  assert.equal(ctx.vehicles.cars.size,1);
  assert.equal(g.car.flatTyres,3);
  assert.equal(g.car.brokenLamps,1);
  const snap = g.snapshot();
  assert.deepEqual([snap.x,snap.z,snap.y,snap.h,snap.fuel,snap.damage],[65,89,5,1.6,16.5,.23]);
  assert.equal(readAppearance(ctx.profileKey(),snap).plate,'ABC12345');
  assert.equal(events.at(-1).activeId,id);
  events.at(-1).cars[0].kind = 'other';
  assert.equal(fleet.listCars()[0].kind,'fabia');
  const next = fixture(true);
  load(next.g,save(g)); next.attach();
  assert.equal(fleet.activeCarId(),id);
  assert.equal(readAppearance(next.ctx.profileKey(),fleet.listCars()[0]).paint,'#deadbe');
  assert.equal(next.g.car.flatTyres,3);
});

test('passengers, cargo, motion, unavailable terrain space and stale profiles cannot consume a car', async () => {
  await premium(true);
  const {ctx,g,attach} = fixture();
  attach();
  const previous = order(g), current = order(g,'tesla'), before = wallet.money();
  const blocked = () => {
    assert.equal(fleet.selectCar(previous.fleetId),false);
    assert.equal(g.car,current);
    assert.equal(wallet.money(),before);
    assert.equal(ctx.vehicles.cars.size,1);
  };
  current.seats = [{}]; blocked();
  current.seats = [];
  ctx.hasCargo = () => true;
  blocked(); assert.equal(order(g),null);
  ctx.hasCargo = () => false;
  current.speed = 2; blocked();
  current.speed = 0;
  current.air = true; blocked();
  current.air = false;
  current.yaw = .1; blocked();
  current.yaw = 0;
  ctx.player.boarding = {veh:current}; blocked();
  ctx.player.boarding = null;
  ctx.player.pos = current; blocked();
  ctx.player.pos = {x:0,z:0};
  ctx.isBusy = () => true; blocked();
  ctx.isBusy = () => false;
  ctx.vehicles.add = () => null;
  blocked(); assert.equal(order(g),null);
  ctx.profileKey = () => 'different-account';
  blocked();
  assert.deepEqual(fleet.listCars(),[]);
  assert.equal(fleet.activeCarId(),null);
  app.dispose();
  assert.equal(ctx.app,undefined);
});

test('save extension drops duplicate IDs, invalid positions and overflow, preserving the active checkpoint', () => {
  const car = {id:'active',kind:'tesla',color:1,x:0,z:0,h:0};
  const stored = [car,null,{...car,id:'a',z:1e9},{...car,id:'b'},{...car,id:'b'},
    ...Array.from({length:20},(_,i)=>({...car,id:'car-'+i}))];
  const s = sanitize({car,fleet:{v:1,freeId:'b',stored}});
  assert.equal(s.fleet.freeId,undefined);
  assert.equal(s.fleet.stored.length,9);
  assert.equal(new Set([s.car.id,...s.fleet.stored.map(c=>c.id)]).size,10);
  assert.deepEqual(sanitize(s),s);
  const disk = storage(), a = makeStore(disk,'one'), b = makeStore(disk,'two');
  assert.equal(a.save(s),true);
  assert.equal(b.load().state.car,null);
  assert.equal(a.load().state.fleet.stored.length,9);
});

test('relaxed economy still requires confirmation and keeps the full wallet', () => {
  setPlayRules({mode:'server',world:'relaxed'});
  const {g} = fixture();
  wallet.setMoney(1);
  assert.ok(order(g));
  assert.equal(order(g,'tesla'),null);
  assert.ok(order(g,'tesla',g.quote(price('tesla'),true)));
  assert.equal(wallet.money(),1);
});

test('in-place checkpoint restore rolls back the collection, without spawning a duplicate or ejecting anyone', async () => {
  await premium(true);
  const {ctx,g,attach} = fixture();
  attach();
  const a = order(g), b = order(g,'tesla');
  const checkpoint = save(g);
  assert.ok(fleet.selectCar(a.fleetId));
  const c = order(g,'octavia');
  c.seats = [true];
  assert.equal(g.reload(checkpoint.car,checkpoint.fleet),false);
  assert.equal(g.car,c);
  c.seats = [];
  assert.ok(g.reload(checkpoint.car,checkpoint.fleet));
  assert.equal(g.car.fleetId,b.fleetId);
  assert.deepEqual(g.listCars().map(v=>v.id),[b.fleetId,a.fleetId]);
  assert.ok(g.reload(checkpoint.car,checkpoint.fleet));
  assert.equal(ctx.vehicles.cars.size,1);
  assert.deepEqual(ctx.parked,[g.car]);
  assert.equal(g.reload(null),true);
  assert.equal(ctx.vehicles.cars.size,0);
  assert.equal(fleet.activeCarId(),null);
});

test('failed restoration cannot erase an original checkpoint on a later save', async () => {
  await premium(true);
  const {g} = fixture();
  order(g); order(g,'tesla');
  const checkpoint = save(g);
  const target = fixture();
  target.ctx.vehicles.add = () => null;
  load(target.g,checkpoint);
  assert.equal(target.g.car,null);
  assert.deepEqual(save(target.g).car,checkpoint.car);
  assert.deepEqual(save(target.g).fleet,checkpoint.fleet);
});

test('equipment keys stay with stored cars even on identical showroom orders', async () => {
  const { equipment, options } = await import('../js/theft/security/equipment.js');
  const {g} = fixture();
  const bag = {store:{finds:new Set()},key:'profile',save:()=>true};
  const guard = equipment({bag,owned:()=>g.car,enabled:()=>true,notify(){}});
  await premium(true);
  const a = order(g);
  assert.equal(guard.buy(a,options[0]),true);
  const b = order(g);
  assert.equal(guard.read(),0);
  assert.equal(guard.buy(b,options[1]),true);
  assert.ok(g.selectCar(a.fleetId));
  assert.equal(guard.read(),options[0].bit);
  assert.ok(g.selectCar(b.fleetId));
  assert.equal(guard.read(),options[1].bit);
});

test('career owns the whole checkpoint, including money, across a real save and profile restore', async t => {
  const prior = globalThis.document;
  const dom = new Proxy(function(){}, {
    get:(_,k)=>k===Symbol.toPrimitive?()=>'':k===Symbol.iterator?function*(){}:k==='length'?0:dom,
    set:()=>true,apply:()=>dom,construct:()=>dom,
  });
  t.mock.timers.enable({apis:['setTimeout']});
  globalThis.document = dom;
  t.after(() => { globalThis.document = prior; });
  await premium(true);
  async function start(id) {
    const {ctx} = fixture();
    ctx.input = {onKey(){}};
    ctx.world = {city:{pois:[],paved:[]}};
    Object.assign(ctx.player,{grounded:true,heading:1});
    ctx.player.pos = {x:33,z:20};
    const career = await import('../js/career.js?fleet-test='+id);
    career.choose({mode:'single',freeroam:true,realistic:true});
    career.attach(ctx);
    career.update(.05);
    ctx.career = career;
    app?.dispose();
    app = install(ctx);
    return career;
  }
  const career = await start('first');
  wallet.setMoney(30_000_000);
  const a = order(career.debug.garage);
  const b = order(career.debug.garage,'tesla');
  assert.ok(a && b);
  assert.equal(career.debug.store.peek().state.car,null);
  assert.ok(career.autosave('mission'));
  const paid = wallet.money();
  assert.ok(order(career.debug.garage,'bmw'));
  assert.ok(career.reloadLast());
  assert.equal(wallet.money(),paid);
  assert.equal(fleet.activeCarId(),b.fleetId);
  assert.equal(fleet.listCars().length,2);
  const next = await start('second');
  assert.equal(next.ownedVehicle().fleetId,b.fleetId);
  assert.equal(fleet.listCars()[1].id,a.fleetId);
  assert.equal(wallet.money(),paid);
  assert.equal(fleet.selectCar(a.fleetId),true);
  assert.equal(next.debug.garage.h.parked.length,1);
});
