import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {Room} from '../server-city/room.js';
import {CrimeLaw, CALL_T} from '../js/crimelaw.js';
import * as wallet from '../js/wallet.js';
import * as wanted from '../js/wanted.js';
import {Bag} from '../js/stores/cart.js';
import {withTrunkFinds} from '../js/hunting/trunk-finds.js';
import {withCargoKits} from '../js/hunting/cargo-kits.js';
import {equipment, options} from '../js/theft/security/equipment.js';
import {isLocked} from '../js/carlocks.js';
import {RoomChanges} from '../js/room-changes.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {Group,BoxGeometry} = await import('../libs/three.module.js');
const {RoomCars,carId} = await import('../js/room-cars.js');
const {createTheftSecurity} = await import('../js/theft/security/index.js');
const {alarms} = await import('../js/theft/security/alarm.js');
const {Garage} = await import('../js/garage.js');

function car(kind='fabia',x=1,z=2,heading=0,color=0x789abc,look=0) {
  const mesh = new Group();
  mesh.userData = {registration:'5E5 0001'};
  return {kind,x,y:3,z,heading,color,look,mesh,speed:0};
}

function scene() {
  let police = false, witness, drive;
  const seen = [], notice = [];
  wanted.reset();
  const law = new CrimeLaw({wanted,policeAt:(x,z,r,y)=>police && y===3,
    witnesses:(x,z,r,car,y)=>{seen.push({r,y}); return witness ? [witness] : []; }});
  const security = createTheftSecurity({law:()=>law,driving:()=>drive,notify:t=>notice.push(t)});
  function tick(s) {
    for(let i=0;i<Math.round(10*s);i++) {
      security.step(.1);
      law.update(.1);
      wanted.update(.1,{});
    }
  }
  return {law,seen,notice,security,tick,police:v=>police=v,witness:w=>witness=w,drive:c=>drive=c};
}

test('A casual touch has a grace period. A single living caller reports a visible failed attempt.',()=>{
  const a=scene(), c=car();
  a.witness({});
  a.security.event(c,'attempt');
  a.tick(1);
  assert.equal(a.law.calls.length,0);
  a.security.event(c,'mistake',.9);
  a.security.event(c,'mistake',.9);
  assert.equal(a.law.calls.length,1);
  assert.equal(a.seen[0].y,c.y);
  a.security.event(c,'cancel');
  a.tick(CALL_T+.2);
  assert.equal(wanted.stars(),1);
  assert.equal(wanted.heat(),24);
  a.security.dispose();
});

test('A lost witness, cleared calls and a patrol arriving mid-call never cause ghost or duplicate charges',()=>{
  const a=scene(), c=car(), w={};
  a.witness(w);
  a.security.event(c,'unlock');
  w.dead=true;
  a.tick(10);
  assert.equal(wanted.stars(),0);
  a.witness({});
  a.tick(1);
  a.law.clear();
  a.security.event(c,'cancel');
  a.tick(10);
  assert.equal(wanted.stars(),0);
  a.security.event(c,'ignition');
  a.tick(1);
  assert.equal(a.law.calls.length,1);
  a.police(true);
  a.tick(1);
  assert.equal(a.law.calls.length,0);
  a.drive(c);
  a.security.event(c,'drive');
  a.tick(11);
  assert.equal(wanted.heat(),24);
  a.security.dispose();
});

test('The missing car can be recognized by stable identity and plate, never a paint twin or a sold car',()=>{
  const a=scene(), c=car();
  a.security.event(c,'unlock');
  c.cid='k:41,2';
  a.security.event(c,'drive');
  a.drive(c);
  a.tick(100);
  assert.equal(wanted.stars(),0);
  a.police(true);
  a.drive({...car(),cid:'k:41,3'});
  a.tick(2);
  assert.equal(wanted.stars(),0);
  const wrong={...car(),cid:c.cid};
  wrong.mesh.userData.registration='5E5 0002';
  a.drive(wrong);
  a.tick(1);
  assert.equal(wanted.stars(),0);
  a.drive({...car(),cid:c.cid});
  a.tick(1);
  assert.equal(wanted.stars(),1);
  assert.ok(a.notice.some(m=>m.includes('5E5 0001')));
  wanted.clear();
  a.security.event(c,'sold');
  a.tick(20);
  assert.equal(wanted.stars(),0);
  a.security.dispose();
});

test('Two flashers use the car lenses, pulse with sound, expire and leave shared geometry alone',()=>{
  const c=car(), data=c.mesh.userData, lenses = new BoxGeometry();
  data.indicator={near:lenses,far:new BoxGeometry()};
  data.lod={far_:false};
  let pulses=0,stops=0;
  const fx=alarms(()=>{pulses++;return {stop(){stops++;}};});
  fx.start(c); fx.start(c);
  assert.equal(c.mesh.children.length,2);
  assert.ok(c.mesh.children.every(l=>l.visible && l.geometry===lenses));
  fx.step(.38);
  assert.ok(c.mesh.children.every(l=>!l.visible));
  data.lod.far_=true;
  fx.step(.36);
  assert.equal(pulses,2);
  assert.ok(c.mesh.children.every(l=>l.visible && l.geometry===data.indicator.far));
  fx.step(14);
  assert.equal(c.mesh.children.length,0);
  assert.equal(stops,1);
  fx.dispose();
});

function inventory() {
  let value='{"trunkFinds":["van|p:1"],"tiedKits":1}', full=false;
  const store={getItem:()=>value,setItem:(k,v)=>{if(full) throw Error('full');value=v;}};
  return {load:()=>new Bag(withCargoKits(withTrunkFinds(store))),value:()=>JSON.parse(value),full:v=>full=v};
}

test('Equipment is per saved car, atomic on failed storage, survives later bag writes and leaves cargo metadata intact',()=>{
  const db=inventory();
  let c={...car(),owned:true,_buySeed:818};
  const bag=db.load();
  const ctx={bag,owned:()=>c,enabled:()=>true,notify(){}};
  const e=equipment(ctx);
  wallet.setMoney(2500);
  assert.equal(e.buy(c,options[3]),false);
  db.full(true);
  assert.equal(e.buy(c,options[0]),false);
  assert.equal(wallet.money(),2500);
  assert.equal(e.read(),0);
  db.full(false);
  assert.equal(e.buy(c,options[2]),true);
  assert.equal(e.buy(c,options[2]),false);
  assert.equal(wallet.money(),400);
  assert.equal(bag.count(),0);
  assert.ok(bag.save());
  assert.equal(db.value().tiedKits,1);
  assert.ok(db.value().trunkFinds.includes('van|p:1'));
  assert.equal(equipment({...ctx,bag:db.load()}).read(),4);
  c={...c,_buySeed:819};
  assert.equal(e.read(),0);
  assert.deepEqual(db.value().trunkFinds,['van|p:1']);
});

// Use the game's NetGame packet encoder/decoder and server-side Room relay
// in memory. The fixture replaces just the sockets and rendering.
async function client(room,uid) {
  const {connectCity,CityNetWS:ws}=await import('../js/netcity.js?security='+uid);
  ws._connect=async()=>{};
  ws._uid=uid;
  const net=await connectCity(uid,{ticket:'fixture',character:{look:''}});
  const player={pos:{x:6,z:2},y:3,walkT:0,seat:0,heading:0}, game={car:null}, parked=[];
  const vehicles={cars:new Set(),add(...args){const c=car(...args);this.cars.add(c);return c;},
    remove(c){this.cars.delete(c);}};
  const socket={player:{world:'realistic',nm:uid,ap:''},readyState:1,send(raw) {
    const m=JSON.parse(raw);
    if(m.t==='welcome') { ws.joined=m.joined;ws.peers=new Set(m.peers); }
    else ws._dispatch(m);
  }};
  ws._ws=socket;
  ws.sendState=s=>room.onState(uid,s);
  room.add(uid,socket);
  const garage=new Garage({game,parked,vehicles});
  const cars=new RoomCars(new RoomChanges(net),{game,parked,vehicles,player});
  let app, cargo=false;
  const messages=[];
  const world = {city:{chunkIndex:new Map()}, gardens:{live:new Map()}, interiors:{}};
  const host={world,net,player,vehicles,parkedFleet:[],bag:inventory().load(),parked:()=>parked,owned:()=>garage.car,
    driving:()=>game.car,hasCargo:()=>cargo,enabled:()=>true,notify:t=>messages.push(t),
    phoneHome:{registerApp(a){app=a;}},leaveCar(c){assert.equal(c,game.car);game.car=player.inCar=null;parked.push(c);}};
  const security=createTheftSecurity(host);
  return {net,ws,garage,cars,game,player,vehicles,parked,security,messages,app,host,
    cargo:x=>cargo=x,send:()=>net._sendState({game,player,sync:true}),step:dt=>security.step(dt)};
}

async function pair(third=false) {
  const room=new Room('test','realistic',123);
  const a=await client(room,'owner'), b=await client(room,'visitor');
  const c=a.garage.car=a.vehicles.add();
  Object.assign(c,{owned:true,_buySeed:1022,damage:.25,_fuel:15,flatTyres:2});
  a.parked.push(c);
  const players=[a,b];
  if(third) players.push(await client(room,'rival'));
  const tick=(n=1,dt=.11)=>{
    for(let i=0;i<n;i++) {
      players.forEach(p=>p.step(dt));
      players.forEach(p=>p.send());
    }
  };
  return {a,b,c,tick,room,rival:players[2]};
}

function attempt(b) {
  const c=b.parked[0];
  assert.ok(c?.securityCopy && isLocked(c));
  assert.equal(carId(c),undefined);
  assert.ok(b.security.protectedCar(c));
  assert.equal(b.garage.view(c).offer,null);
  b.player.pos.x=2;
  assert.ok(b.security.event(c,'attempt'));
  assert.equal(b.security.authorized(c),false);
  assert.equal(b.security.event(c,'unlock'),false);
  return c;
}

function board(b,c) {
  assert.ok(b.security.authorized(c));
  assert.ok(b.security.event(c,'unlock'));
  c.theftAccess='open';
  c.unlocked=true;
  b.game.car=b.player.inCar=c;
  b.parked.splice(b.parked.indexOf(c),1);
  c.pickup=[1,2];
  b.cars.start(c);
  assert.ok(c.wreckKey);
}

test('Two peers through Room and NetGame: owner confirms, keeps the original, gets a phone alert and recovers after exit',async()=>{
  const {a,b,c,tick,room}=await pair();
  c.parkIdx=4;
  a.host.parkedFleet[c.parkIdx]=c;
  a.cars.start(c);
  a.game.car=a.player.inCar=c;
  a.send();
  const descriptor=room.players.get('owner').lastState.veh;
  assert.equal(descriptor.ride,c.wreckKey);
  assert.equal(descriptor.pk,undefined);
  delete c.parkIdx;
  c.pickup=[1,2];
  a.send();
  assert.equal(room.players.get('owner').lastState.veh.pickup,undefined);
  a.game.car=a.player.inCar=null;
  c.parkIdx=4;
  const snapshot=a.garage.snapshot();
  wallet.setMoney(20000);
  const gear=equipment(a.host);
  for(const item of options) assert.ok(gear.buy(c,item));
  tick(7);
  const copy=attempt(b);
  assert.equal(b.security.tier(copy,1),3);
  assert.equal(b.security.tier(copy,4),5);
  tick(4);
  assert.ok(a.app.badge());
  board(b,copy);
  tick(4);
  assert.equal(a.parked.includes(c),false);
  assert.equal(a.host.parkedFleet[4],null);
  assert.equal(a.vehicles.cars.has(c),false);
  assert.equal(a.messages.filter(m=>m.includes('odcizen')).length,1);
  assert.equal(room.players.get('visitor').lastState.veh.pickup,undefined);
  assert.ok(b.security.event(copy,'drive'));
  copy.x=b.player.pos.x=332;
  copy.damage=.99;
  copy._fuel=2;
  b.cars.damage(copy);
  tick(3);
  assert.deepEqual(a.garage.snapshot(),snapshot);
  b.host.leaveCar(copy);
  b.cars.park(copy);
  tick(3);
  assert.equal(b.cars.changes.rows.size,0);
  assert.equal(a.garage.car,c);
  assert.equal(a.host.parkedFleet[4],c);
  assert.equal(c.mesh.visible,true);
  assert.deepEqual(a.parked,[c]);
  assert.deepEqual(a.garage.snapshot(),snapshot);
  assert.ok(!b.vehicles.cars.has(copy));
  assert.ok(a.messages.at(-1).includes('zpět'));
  a.security.dispose(); b.security.dispose();
  assert.equal(a.net.theftSecurity,undefined);
});

test('No sharing when loaded, offline, changed owner session, or an occupant appears before handoff',async()=>{
  const {a,b,c,tick}=await pair();
  a.cargo(true);tick(8);
  assert.equal(b.parked.length,0);
  a.cargo(false);c.seats=[{}];tick(8);
  assert.equal(b.parked.length,0);
  c.seats=[];tick(8);
  const copy=attempt(b);
  tick(4);
  assert.ok(b.security.authorized(copy));
  b.net.remotes.get('owner').state.joined++;
  assert.equal(b.security.authorized(copy),false);
  b.step(.11);
  assert.equal(b.parked.length,0);
  c.seats=[{}];tick(3);
  assert.ok(c.mesh.visible);
  assert.deepEqual(a.parked,[c]);
  b.ws.joined=undefined; c.seats=[]; tick(60);
  assert.equal(b.parked.length,0);
});

test('Only one reservation wins and insurance ends the ride after 45 seconds',async()=>{
  const {a,b,c,tick,rival}=await pair(true);
  wallet.setMoney(3000);
  assert.ok(equipment(a.host).buy(c,options[3]));
  tick(7);
  const copy=attempt(b), other=attempt(rival);
  tick(4);
  assert.ok(!rival.security.authorized(other));
  board(b,copy);
  tick(3);
  assert.equal(c.mesh.visible,false);
  tick(43,1);
  assert.equal(c.mesh.visible,false);
  tick(4,1);
  assert.equal(b.game.car,null);
  assert.deepEqual(a.parked,[c]);
  assert.ok(c.mesh.visible);
});

test('A seat packet ahead of the next simulation sample succeeds, an owner disconnect ends the private trip',async()=>{
  const {a,b,c,tick,room}=await pair();
  tick(7);
  const copy=attempt(b);
  tick(3);
  board(b,copy);
  b.send();
  a.step(.11);
  assert.equal(c.mesh.visible,false);
  b.step(.11);
  room.remove('owner');
  b.step(.11);
  assert.equal(b.game.car,null);
  assert.equal(b.vehicles.cars.size,0);
  assert.equal(b.security.authorized(copy),false);
  a.security.dispose();
  assert.ok(c.mesh.visible);
});

test('Cargo added during the puzzle revokes permission, leaving the original and the private inventory intact',async()=>{
  const {a,b,c,tick}=await pair();
  tick(7);
  const snapshot=a.garage.snapshot(),copy=attempt(b);
  tick(4);
  assert.ok(b.security.authorized(copy));
  a.cargo(true);
  tick(3);
  assert.equal(b.security.authorized(copy),false);
  assert.ok(!b.vehicles.cars.has(copy));
  assert.deepEqual(a.garage.snapshot(),snapshot);
  assert.deepEqual(a.parked,[c]);
});

test('A stale, too distant, wrong-deck, fabricated or malformed claim cannot take another player’s vehicle',async()=>{
  const {a,b,c,tick,room}=await pair();
  tick(7);
  const offer=a.net.theftSecurity.packet().guard;
  const send=(x,y,n=7,stage=0)=>{
    room.onState('visitor',{sync:1,x,y,z:2,takeCar:{u:a.net.uid,id:offer.id,n,stage}});
    a.step(.11);
  };
  send(1,3,'7');
  send(1,8);
  send(15,3);
  send(1,3,7,3);
  assert.equal(offer.u,undefined);
  send(1,3);
  assert.equal(offer.u,'visitor');
  const rider={sync:1,x:1,y:3,z:2,veh:{k:'car',kd:c.kind,st:0,ride:'ride:1-2-3',cl:c.color,x:1,z:2},
    takeCar:{u:a.net.uid,id:offer.id,n:7,stage:2}};
  room.onState('visitor',rider);
  a.step(.11);
  assert.equal(a.net.theftSecurity.packet(),undefined);
  assert.ok(c.mesh.visible);
  b.net.remotes.get('owner').lastSeen=performance.now()-3100;
  b.step(.11);
  assert.equal(b.parked.length,0);
  assert.equal(b.security.canAttempt({...c,owned:false,securityCopy:true}),false);
});

test('The wrong character cannot buy security into a previous profile',()=>{
  const bag=inventory().load(), world={stores:{bag}}, c={...car(),owned:true,_buySeed:345};
  const e=equipment({bag,owned:()=>c,enabled:()=>true,world,notify(){}});
  wallet.setMoney(5000);
  world.stores.bag=inventory().load();
  assert.equal(e.buy(c,options[0]),false);
  assert.equal(wallet.money(),5000);
});

test('a garage hides the car, a public kerb permits it, and a private yard revokes a pending claim', async () => {
  const {a,b,c,tick} = await pair();
  const {city,gardens,interiors} = a.host.world;
  const f = {_id:99, t:'garage', o:[[0,0],[3,0],[3,4],[0,4]]};
  city.chunkIndex.set('0,0',{buildings:[f]});
  tick(8);
  assert.equal(b.parked.length,0);
  assert.equal(a.net.theftSecurity.packet()?.guard,undefined);
  f.o = [[-8,0],[-4,0],[-4,4],[-8,4]];
  interiors.palac = {garageView:()=>true};
  tick(8);
  assert.equal(b.parked.length,0);
  interiors.palac = null;
  tick(8);
  const copy = attempt(b);
  tick(4);
  assert.ok(b.security.authorized(copy));
  gardens.live.set(99,{plan:{poly:[{x:-8,z:0},{x:3,z:0},{x:3,z:4},{x:-8,z:4}]}});
  tick(4);
  assert.equal(a.net.theftSecurity.packet()?.guard,undefined);
  assert.equal(b.security.authorized(copy),false);
  assert.ok(!b.vehicles.cars.has(copy));
  assert.deepEqual(a.parked,[c]);
  a.security.dispose();
  b.security.dispose();
});
