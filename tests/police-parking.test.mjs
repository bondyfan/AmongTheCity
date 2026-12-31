import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { stationBay } from '../js/police-station/site.js';
import { unlock, isLocked } from '../js/carlocks.js';
import { bodyGap, holdIfBlocked, occupied } from '../js/traffic-clearance.js';
import { RoomChanges } from '../js/room-changes.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene }=await import('three');
const { StationParking, stationCarId }=await import('../js/police-station/parking.js');
const { Traffic }=await import('../js/traffic.js');
const { Vehicles, driveStep }=await import('../js/vehicles.js');
const { Garage }=await import('../js/garage.js');
const { CityWorld }=await import('../js/city.js');
const { CrimeLaw }=await import('../js/crimelaw.js');
const { policeNear }=await import('../js/roadlaw.js');
const { RoomCars }=await import('../js/room-cars.js');
const { theftTarget, streetVehicle, delivery, tierOf }=await import('../js/theft/access.js');
const { reports }=await import('../js/theft/security/reports.js');
const { alarms }=await import('../js/theft/security/alarm.js');
await import('./car-canvas.mjs');

const tile=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/0_0.atc',import.meta.url))));
const offices=tile.pois.filter(p=>p.t==='police' && stationBay(...p.p));
const street=tile.roads.filter(r=>r.n==='Na Spravedlnosti').map(r=>({...r,w:8}));
const origin=[1292,300];

function fleet(t,pois=offices,roads=street) {
  const vehicles=new Vehicles(new Scene()), parked=[];
  const traffic=new Traffic({roads:[],signals:[],onTileLoaded(){}},vehicles);
  const city={chunkIndex:new Map(['10,2','11,2','0,0'].map(k=>[k,{roads}])),pois};
  const world={city,terrain:{ready:()=>true,heightAt:()=>0},surfaceY:()=>({y:0,road:true}),collide:()=>false};
  const lot=new StationParking(world,traffic,vehicles,parked);
  lot.index(pois);
  t.after(()=>{for(const c of vehicles.cars) vehicles.remove(c);});
  return {vehicles,parked,traffic,world,lot};
}

test('switching patrols off keeps taken cars and the station index for reactivation',t=>{
  const {lot,parked,vehicles}=fleet(t);
  lot.update(...origin);
  const taken=parked[0];
  taken.unlocked=true;
  lot.clearPatrols();
  assert.deepEqual(parked,[taken]);
  assert.equal(vehicles.cars.size,1);
  assert.equal(lot.stations.length,3);
  lot.update(...origin);
  assert.equal(parked.length,3);
  assert.ok(vehicles.cars.has(taken));
});

test('both current patrols and still-visible old trips retire without changing civilian or stolen slots',t=>{
  const {traffic,vehicles}=fleet(t);
  for (const [key,police] of [['town',1],['motorway#g1',2],['other',0]]) {
    const car=traffic.spawnPatrol(1320,278);
    const p={key,car,police,ghost:key.includes('#'),trip:key};
    car.ai=p;
    traffic.cars.add(car);
    if (police) traffic.patrols.add(car);
    if (p.ghost) traffic._ghosts.add(p);
    else traffic._pool.set(key,p);
  }
  traffic._pool.set('stolen',{key:'stolen',police:1,stolen:1});
  traffic.patrolP=0;
  traffic.clearAmbient({patrolsOnly:true});
  assert.equal(traffic.patrols.size,0);
  assert.equal(traffic._ghosts.size,0);
  assert.equal(vehicles.cars.size,1);
  assert.deepEqual([...traffic._pool.keys()],['other','stolen']);
  traffic._pool.set('bus',{key:'bus',fixed:{}});
  traffic._pool.set('occupied',{key:'occupied',car:{seats:[{}]}});
  traffic.clearAmbient();
  assert.equal(vehicles.cars.size,0);
  assert.deepEqual([...traffic._pool.keys()],['stolen','bus','occupied']);
});

test('Pardubice 1 has three distinct empty, dark and collidable police cars after repeated tile arrivals',t=>{
  const {lot,traffic,parked,vehicles}=fleet(t);
  assert.equal(offices.length,3);
  lot.index(structuredClone(offices));
  lot.update(...origin);
  lot.update(...origin);
  assert.equal(lot.stations.length,3);
  assert.equal(parked.length,3);
  assert.equal(vehicles.cars.size,3);
  assert.equal(new Set(parked.map(c=>c.cid)).size,3);
  const patrol=traffic.spawnPatrol(1320,278);
  vehicles.update(.1);
  assert.equal(patrol.mesh.userData.carState.lit,true);
  for(const c of parked) {
    assert.equal(c.kind,'octaviaCombi');
    assert.ok(c.police && c.stationPatrol && c.mesh.getObjectByName('patrol-markings'));
    assert.equal(c.mesh.userData.carState.driver,null);
    assert.equal(c.mesh.userData.carState.lit,false);
    assert.equal(c._cop.power,0);
    assert.ok(!c.siren && !traffic.patrols.has(c) && !traffic.cars.has(c));
    assert.equal(policeNear(c.x,c.z,50,traffic,null,c.y),false);
    assert.equal(lot.blocks({x:c.x,z:c.z,h:c.heading},4.5,1.9),true);
    assert.equal(new Garage({}).view(c).offer,null);
  }
  const car=parked[0];
  car._bLive=true;
  vehicles.update(.1);
  assert.equal(car.mesh.userData.carState.lit,true);
  vehicles.update(2.1);
  assert.equal(car.mesh.userData.carState.lit,false);
  const world={city:{chunkIndex:new Map()},carHulls:()=>parked,collide:CityWorld.prototype.collide};
  assert.ok(world.collide({x:car.x,z:car.z+.4},.42,{y:0}));
});

test('a late tile defers parking, and a release point or another vehicle sends it to a clear bay',t=>{
  const {lot,parked,world,vehicles}=fleet(t,[offices[0]]);
  const bay=stationBay(...offices[0].p);
  world.terrain.ready=()=>false;
  lot.update(...origin);
  assert.equal(parked.length,0);
  world.terrain.ready=()=>true;
  lot.update(...origin,bay);
  assert.equal(parked.length,1);
  assert.ok(Math.hypot(parked[0].x-bay.x,parked[0].z-bay.z)>=4);
  lot.update(0,0);
  const car=vehicles.add('fabia',bay.x,bay.z,bay.heading);
  lot.update(...origin);
  assert.equal(parked.length,1);
  assert.ok(!lot.blocks({x:car.x,z:car.z,h:car.heading},car.len,car.wid));
  vehicles.remove(car);
  lot.update(...origin);
  const [first]=parked;
  assert.ok(first);
  first.seats=[{}];
  lot.update(...origin);
  assert.equal(lot.live.size,1);
  first.seats[0]=null;
  lot.update(0,0);
  assert.ok(!parked.length && !vehicles.cars.size);
  lot.update(...origin);
  assert.equal(parked[0].cid,first.cid);
  assert.equal(parked[0]._lockDraw,first._lockDraw);
  lot.reset();
  assert.ok(!parked.length && !vehicles.cars.size);
});

test('unlock and drive away permanently release the bay, even through exit and a fresh tile object',t=>{
  const {lot,parked,vehicles}=fleet(t);
  lot.update(...origin);
  const car=parked.find(isLocked);
  assert.ok(car && theftTarget(car));
  for (const other of [{stationPatrol:false},{pursuit:true},{ai:{}},{armourKind:'tank'},{seats:[{}]}])
    assert.equal(theftTarget({...car,...other}),false);
  unlock(car);
  car.theftAccess='open';
  lot.update(...origin);
  assert.ok(streetVehicle(car));
  parked.splice(parked.indexOf(car),1);
  Object.assign(car,{x:40,z:40,speed:14,seats:[{}],theftAccess:'started'});
  lot.update(40,40);
  assert.ok(vehicles.cars.has(car) && !parked.length);
  assert.equal(delivery({enabled:()=>true},{}).canSell(car),false);
  Object.assign(car,{speed:0,seats:[]});
  parked.push(car);
  lot.index(structuredClone(offices));
  lot.update(...origin);
  assert.equal(parked.length,3);
  assert.equal(parked.filter(c=>c.cid===car.cid).length,1);
  assert.equal(car.x,40);
  assert.equal(car.z,40);
  assert.ok(lot.blocks({x:40,z:40,h:car.heading},4.6,1.9));
});

test('a late street lamp only displaces the original car on the same level',t=>{
  const {lot,parked,vehicles,world}=fleet(t,[offices[0]]);
  lot.update(...origin);
  const [first]=parked;
  const pole={x:first.x,z:first.z};
  world.poles={near:()=>[pole],atLevel:()=>false};
  lot.update(...origin);
  assert.equal(parked[0],first);
  world.poles.atLevel=()=>true;
  lot.update(...origin);
  assert.equal(parked.length,1);
  assert.equal(vehicles.cars.size,1);
  assert.ok(!vehicles.cars.has(first));
  assert.equal(parked[0].cid,first.cid);
  assert.notEqual(parked[0].x,first.x);
});

test('ordinary station on a wide road rejects a wall, admits no NPC inside the hull and stops a crossing motion',t=>{
  const road={d:1,w:9,p:[[10,40],[100,40]]};
  const {lot,parked,world,traffic}=fleet(t,[{t:'police',p:[55,60]}],[road]);
  world.city.chunkIndex.get('0,0').buildings=[{o:[[10,45],[100,45],[100,70],[10,70]]}];
  lot.update(30,33);
  const [c]=parked;
  assert.ok(c && c.z<34.5);
  traffic.parkedHulls=parked;
  const p={route:[{}],ri:0,edge:{},sx:c.x,sz:c.z+6,sy:0,sh:0,
    body:{x:c.x,z:c.z-6,heading:0,len:4.6,wid:1.9,speed:15}};
  assert.ok(occupied(traffic,p,c.x,c.z,0,4,2,0));
  assert.equal(occupied(traffic,p,c.x,c.z,0,4,2,8),false);
  assert.ok(holdIfBlocked(traffic,p,[]));
  assert.equal(p.body.z,p.sz);
  assert.equal(p.body.speed,0);
});

test('a station in a pedestrian precinct uses the next drivable street, never the walkway',t=>{
  const residential={d:1,w:7,p:[[10,-68],[110,-68]]};
  const path={d:0,w:4,p:[[10,50],[110,50]]};
  const {lot,parked}=fleet(t,[{t:'police',p:[55,60]}],[path,residential]);
  lot.update(55,60);
  assert.equal(parked.length,0);
  lot.update(55,60);
  assert.equal(parked.length,1);
  assert.ok(Math.abs(parked[0].z+68)<6);
});

test('player impact transfers momentum, damages a parked patrol and reports the contact only once',t=>{
  const {lot,world,parked,vehicles}=fleet(t,[offices[0]]);
  lot.update(...origin);
  const [c]=parked;
  const a=vehicles.add('octavia',c.x,c.z+5,0);
  Object.assign(a,{speed:11,ignition:'running'});
  const calls=[];
  const law=new CrimeLaw({wanted:{add:k=>calls.push(k)}});
  world.onStationImpact=(driver,victim)=>{
    assert.equal(driver,a);
    assert.equal(victim,c);
    law.report('naraz',c.x,c.z,c);
  };
  for (let i=0;i<24;i++) driveStep(a,{gas:0,steer:0},1/60,world,parked);
  assert.deepEqual(calls,['naraz']);
  assert.ok(c.damage>0 && c._parkKick && a.speed<11);
  const z=c.z;
  lot.update(...origin);
  assert.equal(c.z,z);
  assert.equal(parked[0],c);
  const damage=c.damage;
  lot.update(0,0);
  lot.update(...origin);
  assert.notEqual(parked[0],c);
  assert.equal(parked[0].damage,damage);
});

test('ordinary traffic passes a station car displaced into its lane without crossing the body',t=>{
  const {lot,parked,vehicles}=fleet(t,[offices[0]]);
  lot.update(...origin);
  const [patrol]=parked;
  const road={t:'primary',w:7,d:1,v:50,p:[[0,100],[0,-500]]};
  const traffic=new Traffic({roads:[road],signals:[],onTileLoaded(){}},vehicles);
  let now=100;
  Object.assign(traffic,{clock:()=>now,_simT:now,maxCars:0,_scanT:Infinity,actors:[]});
  const e=traffic.edges.find(edge=>edge.fdz<0);
  const route=[{e,base:-56,turnIn:0,turnOut:0}];
  const trip=traffic._fixed({key:'octavia0',kind:'octavia',seed:1,t0:100,tEnd:300,vK:1,
    route,startS:56,len:e.len-56,stops:[]});
  trip.stops=null;
  traffic._nomTo(trip,now);
  traffic._attach(trip,now,traffic._nomPose(trip,now));
  trip.body.speed=trip.car.speed=12;
  trip.seed=44;
  const home=trip.sx;
  Object.assign(patrol,{x:home,y:0,z:0,heading:0});
  traffic.parkedHulls=parked;
  traffic.blockers=[{x:home,y:0,z:0,half:patrol.len/2+.35,hull:patrol}];
  let min=Infinity,signal=false;
  for(let i=0;i<670;i++) {
    now+=.05;
    traffic.update(.05,{x:10,y:0,z:0},null);
    const c=trip.car;
    signal ||= c.blink<0;
    min=Math.min(min,bodyGap(c.x,c.z,c.heading,c.len,c.wid,home,0,0,patrol.len,patrol.wid));
  }
  assert.ok(signal && min>.2 && trip.sz< -24 && Math.abs(trip.sx-home)<.2,
    JSON.stringify({signal,min,z:trip.sz,x:trip.sx,home}));
});

test('a noisy attempt uses the normal alarm draw and only a real witness can report it immediately',t=>{
  const {lot,traffic,parked}=fleet(t);
  lot.update(...origin);
  const sounds=[], alarm=alarms(car=>{ sounds.push(car); }), calls=[];
  t.after(()=>alarm.dispose());
  const law=new CrimeLaw({wanted:{add:k=>calls.push(k)},policeAt:(x,z,r,y)=>policeNear(x,z,r,traffic,null,y)});
  const log=reports({law:()=>law,notify(){},peds:()=>null},alarm);
  for (const car of parked.filter(isLocked)) {
    log.event(car,'attempt',0,0,tierOf(car));
    log.event(car,'mistake',1,0,tierOf(car));
  }
  const c=parked.find(car=>alarm.active(car));
  assert.ok(c && sounds.includes(c));
  assert.equal(c._cop.power,0);
  assert.deepEqual(calls,[]);
  traffic.patrols.add({x:c.x,z:c.z+6,y:c.y});
  log.event(c,'unlock',0,0,tierOf(c));
  log.event(c,'drive',0,0,tierOf(c));
  assert.deepEqual(calls,['kradez']);
  alarm.step(14);
  assert.equal(alarm.active(c),false);
});

test('a peer who drove off before the district loaded leaves one marked car at the new location',t=>{
  const ctx=fleet(t,[offices[0]]);
  const {lot,parked}=ctx, id=stationCarId(...offices[0].p);
  const ch=new RoomChanges({uid:'self',net:{sendEvent(){}}});
  const cars=new RoomCars(ch,{...ctx,game:{},player:{pos:{x:1300,z:300}},ghosts:{proxies:()=>[]}});
  cars.drive('other',{cid:id},{});
  lot.update(...origin,null,cars.moved);
  assert.equal(parked.length,0);
  assert.ok(ch.accept(['park',id,1,'other',['octaviaCombi',14,0,1302,0,230,1,3]]));
  cars.release('other');
  cars.tick(1);
  lot.update(...origin,null,cars.moved);
  assert.equal(parked.length,1);
  assert.equal(parked[0].x,1302);
  assert.ok(parked[0].police && parked[0].stationPatrol && parked[0].unlocked);
  assert.equal(parked[0].ignition,'running');
});

test('a remote shunt does not give a parked station car an ignition key',t=>{
  const ctx=fleet(t);
  const {lot,parked}=ctx;
  const ch=new RoomChanges({uid:'self',net:{sendEvent(){}}});
  const cars=new RoomCars(ch,{...ctx,game:{},player:{pos:{x:1300,z:300}},ghosts:{proxies:()=>[]}});
  lot.update(...origin);
  const c=parked.find(isLocked);
  assert.ok(c);
  assert.ok(ch.accept(['park',c.cid,1,'other',[c.kind,14,0,c.x+1,0,c.z,c.heading,0]]));
  cars.tick(1);
  lot.update(...origin,null,cars.moved);
  assert.equal(parked.length,3);
  assert.ok(isLocked(c));
  assert.ok(theftTarget(c));
});
