import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { stubVehicles } from './flow-harness.mjs';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene }=await import('three');
const { Traffic }=await import('../js/traffic.js');
const { DriverReactions, driverTemper }=await import('../js/traffic-reactions.js');
const { Pedestrians }=await import('../js/pedestrians.js');
const { Combat }=await import('../js/combat.js');
const { FootCombat }=await import('../js/foot-combat.js');
const { Chatter, voiceOf }=await import('../js/chatter.js');
const { Carjack }=await import('../js/carjack.js');
const { makeCarMesh, kindOf }=await import('../js/vehicles.js');
const { setDriver, stockDriverOf, woundDriver }=await import('../js/cardoor.js');
const { whoIs }=await import('../js/characters/seated.js');
const { hullPushOut, hullContains }=await import('../js/carhull.js');
const { installDummies }=await import('../js/characters/dummy.js');
installDummies();

// Real street physics, real car, skeleton, door and combat. No renderer.
function street(temper=1, width=8, speed=0) {
  const scene=new Scene(), parked=[], vehicles=stubVehicles(), add=vehicles.add;
  vehicles.add=function(kind,...args) {
    const c=add.call(this,kind,...args);
    c.mesh=makeCarMesh(c.color,kind).group;
    c.wid=kindOf(kind).wid;
    c.len=kindOf(kind).len;
    scene.add(c.mesh);
    return c;
  };
  const roads=[{t:'primary',w:width,d:1,v:50,p:[[0,100],[0,-600]]}];
  const city={roads,signals:[],onTileLoaded(){}};
  const tr=new Traffic(city,vehicles);
  const world=tr.world={scene,carHulls:()=>[...tr.cars,...parked], supportY:()=>0,
    collide:(q,r)=>world.carHulls().some(c=>hullPushOut(q,r,c))};
  const peds=new Pedestrians(scene,city);
  peds.max=1;
  peds.world=world;
  tr.people=peds.peds;
  let time=100;
  tr.clock=peds.clock=()=>time;
  tr._simT=time;
  tr._scanT=Infinity;
  tr.maxCars=0;
  const e=tr.edges.find(e=>e.fdz<0);
  let seed=1;
  while (driverTemper(seed)!==temper) seed++;
  const trip=tr._sched('0,0/1',seed,time,1,e,100);
  trip.kind='octavia';
  trip.routeEnd=trip.routeM=600;
  tr._nomTo(trip,time);
  tr._attach(trip,time,tr._nomPose(trip,time));
  const car=trip.car;
  trip.body.speed=car.speed=speed;
  const player={pos:{x:car.x,z:car.z-car.len/2-.65},y:0,heading:Math.PI};
  const chatter=new Chatter(null,{peds}), carjack=new Carjack({scene, world});
  const combat=new Combat({peds,chatter});
  const notes=[], sounds=[], saved=[], hits=[];
  combat.takeHit=(...args)=>hits.push(args);
  const room={park:c=>saved.push(c.cid),taken:()=>false};
  const reactions=tr.driverReactions=new DriverReactions({traffic:tr,player,peds,combat,chatter,carjack,
    parked,room:()=>room,ready:()=>!player.inCar&&!player.boarding,sound:what=>sounds.push(what)});
  const foot=combat.impacts=Object.assign(Object.create(FootCombat.prototype),{
    world,combat,traffic:tr,cars:world.carHulls,fx:{impact(){}},stats:{blows:0},feedback:s=>notes.push(s),
  });
  const hit=()=>foot.surface({kind:'car',object:car},'melee',25);
  tr.actors=[{...player.pos,footId:'me',half:2.3,y:player.y}];
  function tick(n=1,dt=.05) {
    for (let i=0;i<n;i++) {
      time+=dt;
      Object.assign(tr.actors[0],player.pos);
      tr.parkedHulls=parked;
      tr.update(dt,player.pos,null);
      peds.hulls=world.carHulls();
      peds.update(dt,player.pos);
      chatter.update(dt,{player});
      combat.crowd.update(dt,time,player,true);
    }
  }
  return {tr,trip,car,player,world,parked,peds,combat,foot,chatter,carjack,reactions,room,hit,tick,notes,sounds,saved,hits};
}

test('only contact with a civilian car triggers a response, both punch and kick use the same seat',()=>{
  const {foot,player,car,chatter,notes}=street(2);
  Object.assign(player.pos,{x:car.x+1.54,z:car.z});
  foot.surface({kind:'car',object:car},'bullet',25);
  foot.surface({kind:'wall'},'melee',25);
  assert.equal(foot.melee(player,0,-1,{key:'jab',reach:1.2}),false);
  assert.ok(!car.provoked);
  const jab=foot.melee(player,-1,0,{key:'jab',reach:1.2});
  assert.ok(jab?.object===car);
  assert.equal(car.provoked.stop,false);
  assert.match(notes.at(-1),/ujet/);
  const kick={key:'carKick',reach:1.1,dmg:38};
  const aim=foot.carKickContact(player,-1,0,kick,[]);
  assert.ok(aim?.hit.object===car);
  foot.melee(player,-1,0,kick,null,aim);
  assert.equal(car.provoked.stop,true);
  assert.equal(car.provoked.hits,2);
  assert.match(notes.at(-1),/zlobí/);
  assert.equal(chatter._live.length,1);
});

test('a punch from the front reaches the low bonnet and provokes the driver once',()=>{
  const {foot,player,car}=street(2);
  const jab=foot.melee(player,0,1,{key:'jab',reach:1.2,dmg:12});
  assert.ok(jab?.object===car);
  assert.ok(jab.point.y<1.1);
  assert.equal(car.provoked.hits,1);
});

test('a closed gate stops a punch before the bonnet and keeps both fighters apart',async()=>{
  const {GardenContacts}=await import('../js/brozanska-ultra/contacts.js');
  const {foot,player,car,world}=street(2);
  world.gardenContacts=new GardenContacts();
  const z=player.pos.z+.31;
  const remove=world.gardenContacts.segment(car.x-2,z,car.x+2,z,.05,0,1.8);
  const other={x:car.x,z:z+.22};
  assert.ok(foot.separated(player,other));
  foot.melee(player,0,1,{key:'jab',reach:1.2,dmg:12});
  assert.ok(!car.provoked);
  remove();
  assert.equal(foot.separated(player,other),false);
});

test('one injured driver, a single stopped car and one fighter who can reach the far side',()=>{
  const {car,trip,tr,parked,player,peds,combat,carjack,chatter,hit,tick,sounds,saved,hits}=street(1,8,2);
  const id=whoIs(stockDriverOf(car)).body;
  player.pos.x=car.x+car.wid/2+.63;
  player.pos.z=car.z;
  car.driver={hp:69,pid:trip.seed};
  woundDriver(car,{view:8,u:.5,v:.53,head:false});
  const seated=car.mesh.userData.carState.injured.body=carjack.makeBody(car,trip.seed);
  const challenge=combat.crowd.challenge.bind(combat.crowd);
  let calls=0;
  combat.crowd.challenge=(p,pl)=>{
    assert.ok(pl===player);
    assert.equal(p.state,'walk');
    assert.ok(peds.peds[0]===p);
    calls++;
    return challenge(p,pl);
  };
  hit(); hit(); hit();
  const line=chatter._live[0], voice=line.driverVoice;
  assert.ok(car.ai===trip);
  tick(3);
  assert.ok(car.ai && !car.driverExit);
  let opened=false, crossed=false;
  for (let i=0;i<220 && !hits.length;i++) {
    tick();
    if (car.driverExit) {
      assert.equal(car.speed,0);
      if (car._door?.k>.45) opened=true;
    }
    if (i===24 || i===45) hit();
    const p=peds.peds[0];
    if (!p) continue;
    assert.ok(!hullContains(car,p.x,p.z,.25));
    if (p.x>car.x+car.wid/2) crossed=true;
  }
  assert.ok(opened);
  assert.deepEqual(sounds,['open','slam']);
  assert.ok(car._door==null && car.mesh.userData.cabin==null);
  assert.ok(!car.owned && !car.driver && !car._driverIn && !car.driverExit);
  assert.ok(car.mesh.userData.carState.driver===null);
  assert.ok(car.ai===null);
  assert.ok(trip.stolen && !trip.car && !tr.cars.has(car) && !tr._liveTrips.has(trip.trip));
  assert.deepEqual(saved,['t:'+trip.trip]);
  assert.equal(parked.length,1);
  assert.ok(parked[0]===car);
  assert.equal(carjack.out.length,0);
  assert.equal(calls,1);
  assert.equal(peds.peds.length,1);
  const p=peds.peds[0];
  assert.equal(p.pid,trip.seed);
  assert.ok(p.cit===seated && !car.mesh.userData.carState.injured);
  assert.equal(p.cit.avatar.id,id);
  assert.equal(p.hp,69);
  assert.deepEqual(voiceOf(p.pid,p.arch),voice);
  assert.ok(line.ped===p && !line.car);
  assert.ok(crossed && hits.length,'driver reached the player around the parked car');
  combat.crowd.reset();
  tick(20);
  assert.ok(peds.peds.includes(p));
  assert.equal(p.state,'walk');
  assert.ok(Number.isFinite(p.x+p.z) && !hullContains(car,p.x,p.z,.25));
});

test('invalid owners, empty seats, services, dead drivers and reserved cars never react',()=>{
  const {car,trip,hit,tr,chatter,room}=street();
  for (const changes of [{owned:true},{securityCopy:true},{story:true},{police:true},{rescue:true},{proxy:true},{ghost:true},
    {driver:{dead:true}},{driver:{hp:0}},{seats:[{}]},{_driverIn:false},{ai:null},{damage:1}]) {
    Object.assign(car,changes);
    hit();
    assert.ok(!car.provoked);
    for (const k of Object.keys(changes)) delete car[k];
    car.ai=trip;
  }
  trip.fixed={};
  hit();
  trip.fixed=null;
  room.taken=()=>true;
  hit();
  room.taken=()=>false;
  setDriver(car,null);
  hit();
  setDriver(car,undefined);
  tr.cars.delete(car);
  hit();
  assert.ok(!car.provoked && !chatter._live.length);
});

test('a takeover during braking cancels the planned exit without touching ownership',()=>{
  const {car,tr,hit,tick,parked,peds}=street();
  hit();
  tick(3);
  tr.steal(car);
  car._driverIn=true;
  tick(70);
  assert.ok(!car.provoked && car._driverIn);
  assert.equal(peds.peds.length+parked.length,0);
});

test('a blocked door, an approaching car, gunfire or a motorway prevents a fight',()=>{
  for (const danger of ['person','approach','wall','gunfire','bridge','motorway','fast','level']) {
    const {car,tr,trip,hit,tick,world,player,peds}=street(1,8,danger==='fast'?9:0);
    if (danger==='person') Object.assign(player.pos,{x:car.x-1.6,z:0});
    if (danger==='approach') tr.actors.push({x:car.x-3,z:-16,y:0,heading:Math.PI,len:4,wid:2,speed:11});
    if (danger==='wall') world.collide=()=>true;
    if (danger==='gunfire') trip.gunfire={at:100,start:100,until:120,accel:5};
    if (danger==='bridge') trip.edge.road.br=true;
    if (danger==='motorway') trip.edge.mw=1;
    if (danger==='level') player.y=6;
    hit();
    if (danger==='motorway') trip.edge.mw=0;
    tick(63);
    assert.ok(car.ai && !car.driverExit && !peds.peds.length && !car.provoked?.stop,danger);
  }
});

for (const hz of [5,30]) test('escape makes space, signals and passes the player without contact at '+hz+' Hz',()=>{
  const {car,player,trip,hit,tick}=street(Infinity);
  const home=car.x;
  hit();
  let back=0, signal=false, moved=false;
  for (let i=0;i<26*hz && car.z>-28;i++) {
    tick(1,1/hz);
    back=Math.max(back,car.z);
    if (car.blink) signal=true;
    if (trip.pass?.moving) moved=true;
    assert.ok(!hullContains(car,player.pos.x,player.pos.z,.39));
  }
  assert.ok(back>3 && signal && moved && car.z<-25 && Math.abs(car.x-home)<.35,
    JSON.stringify({back,signal,moved,x:car.x,z:car.z,v:car.speed,pass:trip.pass?.d,wait:trip.footWait?.time}));
  assert.ok(!car.provoked);
});

test('a narrow road or someone behind prevents backing up, a clear road releases the car',()=>{
  for (const width of [3.8,8]) {
    const {car,player,hit,tick,tr}=street(Infinity,width);
    if (width>4) tr.actors.push({x:car.x,y:0,z:5,footId:'other',half:2.3});
    hit();
    tick(80);
    assert.ok(Math.abs(car.z)<.1);
    player.pos.x+=6;
    tick(60);
    assert.ok(car.z<-5);
  }
});

test('a person entering the rear clearance stops an ongoing reverse',()=>{
  const {car,tr,hit,tick}=street(Infinity);
  hit();
  tick(30);
  const z=car.z;
  assert.ok(z>.1 && car.speed<0);
  tr.actors.push({x:car.x,y:0,z:z+car.len/2+1.25,footId:'other',half:2.3});
  tick(16);
  assert.ok(car.z<z+.15 && car.speed===0);
  tr.actors.pop();
  tick(30);
  assert.ok(car.z>z+.3);
});

test('a declined challenge leaves one ordinary pedestrian and closes the door',()=>{
  const {car,combat,peds,hit,tick}=street();
  combat.crowd.challenge=()=>false;
  hit();
  tick(120);
  assert.ok(!car._door && !car.driverExit);
  assert.equal(peds.peds.length,1);
  const [p]=peds.peds;
  assert.ok(p.state==='walk' && Number.isFinite(p.x+p.z) && !hullContains(car,p.x,p.z,.25));
});

test('a late step into the open doorway leaves room for both people',()=>{
  const {car,reactions,player,combat,peds,hit,tick}=street();
  hit();
  tick(13);
  const {tx,tz}=reactions.active.get(car).exit;
  Object.assign(player.pos,{x:tx,z:tz});
  let gap=0;
  combat.crowd.challenge=p=>{
    gap=Math.hypot(p.x-tx,p.z-tz);
    return false;
  };
  tick(45);
  assert.ok(gap>=.66 && !car.driverExit && peds.peds.length===1);
});
