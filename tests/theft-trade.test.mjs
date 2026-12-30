import test from 'node:test';
import assert from 'node:assert/strict';
import * as wallet from '../js/wallet.js';
import { Bag } from '../js/stores/cart.js';
import { withCargoKits } from '../js/hunting/cargo-kits.js';
import { withTrunkFinds } from '../js/hunting/trunk-finds.js';
import { readFreeBag } from '../js/free-bag.js';
import { createTheftTrade } from '../js/theft/trade/index.js';
import { createTools, TOOLS, XP_MAX } from '../js/theft/trade/tools.js';
import { createContracts } from '../js/theft/trade/contracts.js';
import { quote, handoffPlace } from '../js/theft/trade/market.js';
import { delivery, tierOf } from '../js/theft/access.js';

const [pick,pro,starter,decoder] = TOOLS;
const storage = () => {
  const values = new Map();
  return { getItem:k => values.get(k) ?? null, setItem(k,v) { values.set(k,v); } };
};
const makeBag = (store,key) => new Bag(withCargoKits(withTrunkFinds(store)),key);
const destination = { x:220, z:28 };
function fixture(store = storage(),key = 'atc-bag-a') {
  wallet.reset();
  const bag = makeBag(store,key);
  const road = { d:1, n:'Testovací', t:'residential', p:[[190,28],[250,28]] };
  const host = {
    dealer:{ ready:true, valid:() => !host.away },
    bag, player:{ pos:{ x:0,z:0 }, y:10 },
    map:{ waypoint:{x:-2,z:5}, setWaypoint(x,z) {
      this.followUid = this.followName = null;
      this.waypoint = x === null ? null : {x,z};
    } },
    world:{ stores:{bag}, city:{chunkIndex:new Map([['1,0',{ roads:[road] }]])} },
    tierOf, parkedFleet:[], driverless:{active:new Set()},
    vehicles:{ cars:new Set(), remove(car) { this.cars.delete(car); } },
    enabled:() => !host.paused, parked:() => host.cars, driving:() => host.driver ?? null,
    cargo:c => c.cargo, claimed:c => c.claimed, loan:() => host.free,
    cars:[], notes:[], notify:msg => host.notes.push(msg),
  };
  Object.assign(host,delivery(host,{ protectedCar:c => !!c.securityCopy, event() {} }));
  const tools = createTools(host);
  const jobs = createContracts(host,tools);
  let i = 0;
  function add(kind = 'fabia',props = {}) {
    const car = {kind,x:30+i,z:0,y:10,speed:0,color:0x8c1a22,parkIdx:i++,mesh:{parent:{}},_lockDraw:.8,...props};
    host.cars.push(car);
    host.vehicles.cars.add(car);
    host.parkedFleet[car.parkIdx] = car;
    return car;
  }
  function drive(car) {
    host.cars.splice(host.cars.indexOf(car),1);
    host.driver = host.player.inCar = car;
    car.seats = [host.player];
    car.theftAccess = 'started';
    car.unlocked = true;
    jobs.step(.3);
  }
  function park(car,point = destination) {
    host.driver = host.player.inCar = null;
    host.cars.push(car);
    car.seats = [];
    Object.assign(car,point);
    host.player.pos = { x:car.x+2,z:car.z };
    jobs.step(.3);
    return jobs.status();
  }
  return { host, tools, jobs, add, drive, park };
}

test('Roman charges exactly once only at the ready van, including wallet reentry and repair',()=>{
  const { host, tools } = fixture();
  for (const t of [pro,starter,decoder]) assert.equal(tools.buy(t),false);
  host.dealer.ready = false;
  assert.equal(tools.buy(pick),false);
  host.dealer.ready = true;
  host.away = true;
  assert.equal(tools.buy(pick),false);
  host.away = false;
  wallet.setMoney(349);
  assert.equal(tools.buy(pick),false);
  wallet.reset();
  let replay;
  wallet.onChange((_,delta,label) => {
    if (replay === undefined && delta === -350 && label === pick.name) replay = tools.buy(pick);
  });
  assert.equal(tools.buy(pick),true);
  assert.equal(replay,false);
  assert.equal(tools.buy(pick),false);
  assert.equal(wallet.money(),2150);
  assert.equal(tools.mistake('pick',.5),true);
  assert.equal(tools.quote(pick).health,88);
  assert.equal(tools.buy(pick),true);
  assert.equal(wallet.money(),2122);
  assert.equal(tools.mistake('hands',1),true);
  for (let i=0;i<4;i++) assert.equal(tools.mistake('pick',1),true);
  assert.equal(tools.mistake('pick',1),false);
  assert.equal(tools.toolFor(1,'lock'),null);
  assert.equal(tools.toolFor(2,'start'),'hands');
});

test('bag metadata round-trips with character checkpoint, boot finds, guard, tied kits and groceries',()=>{
  const store = storage();
  store.setItem('saved',JSON.stringify({ rohlik:3, trunkFinds:['fabia|p:2','guard:1:car'],tiedKits:1 }));
  const { tools, host, add } = fixture(store,'saved');
  const car = add();
  assert.ok(tools.buy(pick));
  tools.mistake('pick',.5);
  tools.success(car,'lock');
  const first = tools.skill;
  assert.ok(first>0);
  tools.success(car,'lock');
  assert.equal(tools.skill,first);
  tools.success(car,'start');
  assert.ok(tools.skill>first);
  assert.equal(tools.trust,0);
  assert.equal(host.bag.count(),3);
  host.bag.eat('rohlik');
  const saved = readFreeBag(JSON.parse(store.getItem('saved')));
  assert.equal(saved.rohlik,2);
  assert.equal(saved.tiedKits,1);
  assert.equal(saved.trunkFinds.length,3);
  assert.ok(saved.trunkFinds.includes('guard:1:car') && saved.trunkFinds.includes('fabia|p:2'));
  const other = fixture(store,'another').tools;
  assert.equal(other.skill,0);
  assert.equal(other.toolFor(1,'lock'),null);
  const restored = fixture(store,'saved').tools;
  assert.equal(restored.quote(pick).health,88);
  assert.equal(restored.skill,tools.skill);
  assert.equal(restored.trust,0);
  host.world.stores.bag = makeBag(store,'new');
  assert.equal(tools.toolFor(1,'lock'),null);
  assert.equal(tools.buy(pick),false);
});

test('stale tab, full metadata and rejected storage cannot spend money or overwrite another save',()=>{
  const store = storage();
  const a = fixture(store);
  store.setItem(a.host.bag.key,'{"rohlik":2}');
  assert.equal(a.tools.buy(pick),false);
  assert.equal(a.host.bag.store.finds.size,0);
  assert.equal(store.getItem(a.host.bag.key),'{"rohlik":2}');
  const b = fixture();
  for (let i=0;i<8192;i++) b.host.bag.store.finds.add('fabia|p:'+i);
  assert.equal(b.tools.buy(pick),false);
  const c = fixture({getItem:()=>null,setItem(){ throw Error('quota'); }});
  assert.equal(c.tools.buy(pick),false);
  assert.equal(c.tools.quote(pick).health,0);
  assert.equal(wallet.money(),wallet.START);
});

test('only real, free, stationary, supported civilian targets are offered with beginner cars first',()=>{
  const { tools, jobs, add, host } = fixture();
  for (const flag of ['owned','story','home','securityCopy','rescue','service','police','armourKind','retail',
    '_show','_driverIn','sinking','gone','hotwire','scriptedIgnition','roomCopy','claimed','proxy','spawnLife',
    'rocketWreck','unlocked','ghost','ai']) add('fabia',{[flag]:true});
  for (const props of [{parkOrigin:'loan'},{speed:2},{damage:1},{seats:[{}]},{_lockDraw:0},{mesh:{}}]) add('fabia',props);
  host.free = add();
  add('bus');
  assert.equal(jobs.offers().length,0);
  add('tesla',{x:1});
  add('octavia',{x:2});
  const first = add('picasso',{x:90});
  add('golf4',{x:130});
  add('fabia',{x:140});
  assert.equal(jobs.offers()[0].car,first);
  assert.ok(tools.buy(pick));
  const offer = jobs.offers()[0];
  assert.ok(offer.ready && offer.car === first);
  first.claimed = true;
  assert.equal(jobs.accept(offer),false);
  host.paused = true;
  assert.deepEqual(jobs.offers(),[]);
});

test('map routes switch to the handoff, preserve manual pins and restore an earlier follow',()=>{
  const {host,tools,jobs,add,drive} = fixture();
  const car = add();
  tools.buy(pick);
  const {map} = host;
  map.followUid='a'; map.followName='Kamarád';
  assert.ok(jobs.accept(jobs.offers()[0]));
  assert.deepEqual(map.waypoint,{x:car.x,z:car.z});
  assert.equal(jobs.accept({}),false);
  jobs.cancel(jobs.active);
  assert.deepEqual(map.waypoint,{x:-2,z:5});
  assert.equal(map.followUid,'a');
  assert.equal(tools.trust,0);
  jobs.accept(jobs.offers()[0]);
  map.setWaypoint(-4,27);
  drive(car);
  assert.deepEqual(map.waypoint,{x:-4,z:27});
  jobs.navigate(jobs.active);
  assert.deepEqual(map.waypoint,destination);
  host.paused = true;
  jobs.step(.3);
  assert.deepEqual(map.waypoint,{x:-4,z:27});
  assert.equal(jobs.status(),null);
  assert.equal(tools.trust,0);
});

test('a different colour of the requested model works, damage and broken parts lower the live quote',()=>{
  const {tools,jobs,add,drive,park} = fixture();
  const red = add();
  const blue = add('fabia',{color:0x16365c});
  const expensive = add('mercedes');
  tools.buy(pick);
  const [offer,other] = jobs.offers();
  assert.equal(offer.car,red);
  assert.equal(other.car,expensive);
  assert.ok(other.base > offer.base);
  assert.ok(quote(offer,blue).total < quote(offer,red).total);
  assert.ok(jobs.accept(offer));
  drive(blue);
  blue.damage=.4;
  const view = park(blue);
  assert.equal(view.value.colour,0);
  blue.flatTyres=2;
  const updated = jobs.status();
  assert.ok(updated.value.total < view.value.total);
  assert.equal(jobs.sell(view),false);
  assert.equal(jobs.sell(updated),true);
  assert.equal(wallet.money(),2150+updated.value.total);
});

test('exit, floor, range, driver, cargo, wallet and host rejection all protect handoff. No double credit',()=>{
  const {host,tools,jobs,add,drive,park} = fixture();
  const car = add();
  tools.buy(pick);
  const offer = jobs.offers()[0];
  jobs.accept(offer);
  drive(car);
  assert.equal(jobs.status().stage,'drive');
  Object.assign(car,destination);
  assert.equal(jobs.status().stage,'exit');
  assert.equal(jobs.sell(jobs.status()),false);
  const view = park(car);
  assert.equal(view.stage,'sell');
  for (const [obj,prop,value] of [
    [car,'speed',1],[car,'yaw',.5],[car,'owned',true],[car,'claimed',true],[car,'securityCopy',true],
    [car,'cargo',{}],[host.player,'inCar',car],[host.player,'boarding',{}],[host.player,'exiting',{}],
    [host.player,'doorAnim',{}],[host.player,'y',14],[host.player.pos,'x',car.x+6],[car,'seats',[null,{}]],
    [car,'z',80],[car,'theftAccess','open'],[host,'paused',true],
  ]) {
    const before = obj[prop];
    obj[prop] = value;
    assert.equal(jobs.sell(view),false,prop);
    obj[prop] = before;
    assert.equal(tools.trust,0);
  }
  wallet.setMoney(wallet.MONEY_MAX);
  assert.equal(jobs.sell(view),false);
  assert.equal(host.vehicles.cars.has(car),true);
  wallet.setMoney(2150);
  let reenter;
  wallet.onChange((_,delta,label)=>{
    if (reenter === undefined && delta > 0 && label.startsWith('Překupník')) reenter = jobs.sell(view);
  });
  assert.equal(jobs.sell(view),true);
  assert.equal(reenter,false);
  assert.equal(jobs.sell(view),false);
  assert.equal(host.parkedFleet[0],null);
  assert.equal(host.vehicles.cars.has(car),false);
  assert.equal(host.cars.length,0);
  assert.equal(tools.trust,1);
  assert.equal(wallet.money(),2150+offer.max);
  add('fabia',{parkIdx:0});
  assert.equal(jobs.offers().length,0);
});

test('five completed contracts unlock the full tier matrix. A new session restores gear, trust and capped XP',()=>{
  const store=storage();
  const {tools,jobs,add,drive,park,host} = fixture(store);
  wallet.setMoney(50000);
  assert.deepEqual(TOOLS.map(t=>t.price),[350,2900,4500,15000]);
  tools.buy(pick);
  let car;
  for (let n=1;n<=5;n++) {
    car = add();
    const offer = jobs.offers()[0];
    assert.ok(jobs.accept(offer));
    tools.success(car,'lock');
    drive(car);
    assert.deepEqual(host.map.waypoint,destination);
    assert.ok(jobs.sell(park(car)));
    assert.equal(tools.trust,n);
    if (n===1) assert.ok(tools.buy(pro));
    if (n===2) assert.ok(tools.buy(starter));
    if (n<5) assert.equal(tools.buy(decoder),false);
  }
  assert.ok(tools.buy(decoder));
  for (let i=0;i<100;i++) tools.success(add(),'start');
  assert.equal(tools.xp,XP_MAX);
  const fresh = fixture(store);
  assert.equal(fresh.tools.trust,5);
  const api = createTheftTrade(fresh.host);
  assert.equal(api.skill,1);
  const row = level => ['lock','start'].map(phase=>api.toolFor(level,phase));
  assert.deepEqual([1,2,3,4,5].map(row),[['pro','hands'],['pro','hands'],['pro','starter'],['pro','decoder'],['decoder','decoder']]);
  assert.equal(api.toolFor(6,'start'),null);
  assert.equal(api.toolFor(0,'lock'),null);
  for (const kind of ['fabia','golf4','picasso','octavia','bmw','tesla']) fresh.add(kind);
  assert.deepEqual(fresh.jobs.offers().map(o=>o.tier),[1,2,5]);
  for(let i=0;i<8;i++) api.mistake('pro',1);
  assert.equal(api.toolFor(2,'lock'),'pick');
  assert.equal(api.toolFor(3,'lock'),null);
});

test('sparse map refuses invented handoffs, prefers loaded side streets to motorway or bridge',()=>{
  const {host,add} = fixture();
  const car = add();
  const data = host.world.city.chunkIndex.get('1,0');
  data.roads[0].br = true;
  data.roads.push({d:1,t:'motorway',p:[[210,0],[230,0]]});
  assert.equal(handoffPlace(host.world,car,[car],0),undefined);
  const landmark = add('van',{x:130});
  assert.equal(handoffPlace(host.world,car,host.cars,0).x,landmark.x);
});

test('Pardubice station parking data offers a real first job and a drivable drop without touching reserved bays',async()=>{
  const { register } = await import('node:module');
  const { readFile } = await import('node:fs/promises');
  register(new URL('./three-alias.mjs',import.meta.url));
  const { ParkingLots } = await import('../js/parkinglots.js');
  const { normalizeKind } = await import('../js/vehicles.js');
  const { reservedBay, STATION_DROPOFF } = await import('../js/welcome/station-meet.js');
  const tile = JSON.parse(await readFile(new URL('../public/data/tiles/0_-1.json',import.meta.url)));
  const {host,tools,jobs} = fixture();
  host.player.pos = {...STATION_DROPOFF};
  const vehicles = {
    add(kind,x,z,heading,color) {
      const car = {kind:normalizeKind(kind),x,z,heading,color,mesh:{parent:{}},speed:0};
      host.vehicles.cars.add(car);
      return car;
    },
    remove(car) { host.vehicles.cars.delete(car); },
  };
  const lots = new ParkingLots({paved:tile.paved},vehicles,null,host.cars);
  lots.reserveBays(reservedBay);
  lots.update(1,host.player.pos,.55);
  const local = tile.roads.filter(r=>r.p.some(([x,z])=>Math.hypot(x-130,z+75) < 450));
  host.world.city.chunkIndex = new Map([['1,-1',{roads:local}]]);
  assert.ok(tools.buy(pick));
  const first = jobs.offers()[0];
  assert.ok(first?.ready && first.tier <= 2 && first.car.cid.startsWith('l:') && !reservedBay(first.car));
  assert.ok(jobs.accept(first));
  assert.ok(local.some(r=>r.d && r.p.slice(1).some(([x,z],i)=>
    (x+r.p[i][0])/2 === jobs.active.drop.x && (z+r.p[i][1])/2 === jobs.active.drop.z)));
  console.log('Station parking',host.cars.length,first.name,Math.round(first.dist)+' m',jobs.active.drop);
  lots.resetRace();
});

test('changed character storage between accepting and handing over keeps the car, trust and cash untouched',()=>{
  const store = storage();
  const {tools,jobs,host,drive,park,add} = fixture(store);
  const car = add();
  tools.buy(pick);
  assert.ok(jobs.accept(jobs.offers()[0]));
  drive(car);
  const view = park(car);
  store.setItem(host.bag.key,'{"rohlik":2}');
  assert.equal(jobs.sell(view),false);
  assert.equal(store.getItem(host.bag.key),'{"rohlik":2}');
  assert.ok(host.cars.includes(car));
  assert.equal(tools.trust,0);
  assert.equal(wallet.money(),2150);
});

test('a purchased target is replaced by another parked model, a door puzzle does not lose its spot',()=>{
  const {tools,jobs,host,add} = fixture();
  const car = add(), other = add();
  tools.buy(pick);
  jobs.accept(jobs.offers()[0]);
  car.owned = true;
  jobs.step(.3);
  assert.equal(jobs.active.car,other);
  assert.equal(host.map.waypoint.x,other.x);
  other.theftAccess = 'open';
  other.unlocked = true;
  assert.equal(jobs.status().stage,'find');
  other.owned = true;
  assert.equal(jobs.status().stage,'lost');
  jobs.cancel(jobs.active);
  assert.equal(tools.trust,0);
});
