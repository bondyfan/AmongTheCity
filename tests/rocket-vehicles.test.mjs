import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import { Room } from '../server-city/room.js';
import { WorldRepairs, EMPTY_MS } from '../js/world-repairs.js';
import { RoomChanges } from '../js/room-changes.js';
import { pilotFlight, crewPacket, heliUnavailable } from '../js/heli-crew.js';
import { Armory } from '../js/armory.js';

register(new URL('./three-alias.mjs',import.meta.url));
globalThis.localStorage??={getItem:()=>null,setItem(){}};
globalThis.sessionStorage??={getItem:()=>null,setItem(){}};
const T=await import('three');
const {Weapons}=await import('../js/weapons.js');
const {FootCombat}=await import('../js/foot-combat.js');
const {RocketWrecks}=await import('../js/rocket-wrecks.js');
const {rocketTargets}=await import('../js/rocket-impact.js');
const {fireAt}=await import('../js/rocket-wreck-fx.js');
const {RoomCars}=await import('../js/room-cars.js');
const {PublicCarRepairs}=await import('../js/public-car-repairs.js');
const {makeGhostCars}=await import('../js/netvehicles.js');
const {Vehicles,driveStep,VEHICLE_KINDS}=await import('../js/vehicles.js');
const {Helicopter}=await import('../js/helicopter.js');
const {Fighter}=await import('../js/aircraft.js');
const {nearestParked}=await import('../js/airfield.js');
const {PoliceAir}=await import('../js/police-air.js');
const {equipVehicle,releaseVehicle}=await import('../js/police-gear.js');
const {Ambulance}=await import('../js/ambulance.js');

const dt=1/60;
function city(uid='local:guest',room) {
  const scene=new T.Scene(), vehicles=new Vehicles(scene), ghosts=makeGhostCars(vehicles);
  const hits=[], debris=[], sent=[], injuries=[], game={}, helis=[], fighters=[];
  const player={pos:{x:0,z:0},y:0,heading:0};
  const clock={t:Date.now()};
  const world={scene,heightAt:()=>0, surfaceY:()=>({y:0}),collide:()=>false,
    repairs:new WorldRepairs(()=>clock.t),crashDebris:(...a)=>debris.push(a),
    applyHit(hit){hit.id??='boom'+hits.length; hits.push(hit);}};
  world.carRepairs=new PublicCarRepairs(world.repairs,vehicles);
  const net={uid,remotes:new Map(),net:{sendEvent(ev,to){
    const wire=structuredClone(ev);
    sent.push(wire);
    room?.onEvent(uid,wire,to);
  }}};
  const changes=new RoomChanges(net);
  world.repairs.connect(changes);
  const ctx={scene,world,game,player,helis,fighters,vehicles,ghosts,traffic:{cars:[]},parked:[],
    damage:(n,cause)=>injuries.push([n,cause]),release:()=>{ player.inCar=game.car=null; }};
  const {damage,release,...fleet}=ctx;
  const rc=new RoomCars(changes,fleet);
  ctx.settled=c=>rc.park(c);
  const wrecks=new RocketWrecks(ctx);
  wrecks.connect(changes);
  const gun=new Weapons(scene,world,{wrecks,damage:c=>rc.damage(c)});
  const cars=()=>rocketTargets([...ctx.parked,...ghosts.proxies()],game,helis,fighters,ghosts,game.patrol,wrecks.patrol);
  const tick=(step=dt)=>{
    clock.t+=step*1000;
    gun.update(step,{cars:cars()});
    wrecks.update(step);
  };
  const drain=(move=()=>{})=>{
    for (let i=0;i<300 && gun.live.length;i++) { move(i);tick(); }
    assert.equal(gun.live.length,0);
  };
  function shoot(x,y,z) {
    const camera=new T.PerspectiveCamera();
    camera.position.set(.56,player.y+1.79,1.3);
    camera.lookAt(x,y,z);
    const arms=new Armory(null,true);
    arms.equip(arms.selectGroup(8),false);
    assert.equal(arms.step(.3,{pressed:true,held:true,aim:true}),'shot');
    const foot=Object.assign(Object.create(FootCombat.prototype),{
      arms,world,combat:{targets:[],now:1},cars,launch:(o,d)=>gun.launch(o,d,player.inCar),
      hands:{},sounds:{fire(){}},stats:{shots:0},alertAt:0,reports:[],
      report(kind){this.reports.push(kind);},
    });
    gun.reportShotDamage=origin=>foot.reportShotDamage(origin);
    foot.fire(player,camera,0);
    assert.deepEqual(foot.reports,[]);
    assert.equal(foot.stats.shots,1);
    assert.equal(arms.ammo.rounds,0);
    assert.equal(gun.live.length,1);
    return foot;
  }
  function car(kind='octavia',x=0,z=-18,idx=3) {
    const c=vehicles.add(kind,x,z,Math.PI/2,0xec4337);
    c.parkIdx=idx;
    ctx.parked.push(c);
    return c;
  }
  function heli(x=0,z=-18) {
    const c=new Helicopter(scene,x,z,Math.PI/2,world);
    helis.push(c);
    return c;
  }
  return {...ctx,rc,clock,changes,gun,wrecks,sent,hits,debris,injuries,shoot,car,heli,tick,drain,cars};
}

for (const kind of VEHICLE_KINDS) {
  test('R-1 from shoulder to '+kind+' and repair without touching another body',()=>{
    const s=city(), c=s.car(kind), other=s.car(kind,31,-18,4);
    const clean=other.mesh.userData.carState.body.geometry;
    const foot=s.shoot(0,1.1,-18);
    s.drain();
    assert.deepEqual(foot.reports,['strelba']);
    assert.equal(s.hits.length,1);
    assert.ok(s.hits[0].z>-18 && s.hits[0].z<-15);
    assert.ok(c.damage>=1 && c.flatTyres && c.brokenLamps && c.rocketWreck);
    assert.equal(c.ignition,'off');
    assert.equal(c.speed,0);
    assert.equal(other.mesh.userData.carState.body.geometry,clean);
    assert.notEqual(c.mesh.userData.carState.body.geometry,clean);
    assert.equal(other.damage,undefined);
    assert.equal(s.debris.length,1);
    assert.ok(fireAt(c,4).intensity>.95);
    assert.equal(fireAt(c,32).phase,'smoulder');
    assert.equal(fireAt(c,51),undefined);
    const rows=[...s.changes.rows.values()].map(r=>structuredClone(r));
    s.world.repairs.tick({x:2000,z:2000});
    s.clock.t+=EMPTY_MS+500;
    s.world.repairs.tick({x:2000,z:2000});
    s.tick();
    assert.equal(c.rocketWreck,undefined);
    assert.equal(c.damage,0);
    assert.equal(c.flatTyres,0);
    assert.equal(c.mesh.userData.carState.body.geometry,clean);
    for(const row of rows) assert.equal(s.changes.accept(row,false,true),false);
    s.tick();
    assert.equal(c.damage,0);
  });
}

test('rotorcraft on the apron takes an aimed launcher hit and cannot take off',()=>{
  const s=city(), h=s.heli();
  const original=h.mesh.getObjectByName('R22 airframe').geometry;
  const tail=h._tail.position.clone();
  assert.equal(s.shoot(0,1.24,-18).stats.last.kind,'car');
  s.drain();
  assert.ok(h.damage>=1 && h.rocketWreck.grounded);
  assert.notEqual(h.mesh.getObjectByName('R22 airframe').geometry,original);
  assert.ok(h._tail.position.y<tail.y-.5);
  assert.equal(nearestParked(s.helis,0,-18),null);
  assert.match(heliUnavailable(h),/zničen/);
  for (let i=0;i<300;i++) h.update(dt,{lift:1,pitch:1},s.world);
  assert.equal(h.y,0);
  assert.equal(h.rotorSpeed,0);
  assert.deepEqual(s.injuries,[]);
  s.world.repairs.tick({x:2000,z:2000});
  s.clock.t+=EMPTY_MS+201;
  s.world.repairs.tick({x:2000,z:2000});
  assert.equal(h.mesh.getObjectByName('R22 airframe').geometry,original);
  assert.ok(h._tail.position.equals(tail));
  assert.equal(h.damage,0);
  assert.equal(nearestParked(s.helis,0,-18),h);
});

test('sweep catches a car crossing between samples, a brush past it is not direct',()=>{
  const s=city(), c=s.car('octavia',-2,-2.05);
  c.heading=0; c.speed=0;
  s.gun.launch({x:0,y:1,z:0},{x:0,y:0,z:-1});
  s.tick(.012);
  assert.equal(s.hits.length,0);
  c.x=2;
  s.tick(.05);
  assert.ok(c.rocketWreck && s.hits[0].z>-4);
  const b=city(), other=b.car('octavia',1.22,-8);
  other.heading=0;
  b.world.buildingHitAt=(_x,_y,z)=>z< -13;
  b.gun.launch({x:0,y:1.28,z:0},{x:0,y:0,z:-1});
  b.drain();
  assert.ok(b.hits[0].z< -13);
  assert.ok((other.damage??0)<1 && !other.rocketWreck);
  const over=city(), low=over.car('roadster',0,-8);
  over.world.buildingHitAt=(_x,_y,z)=>z< -22;
  over.gun.launch({x:0,y:1.75,z:0},{x:0,y:0,z:-1});
  over.drain();
  assert.ok(over.hits[0].z<-22 && !low.rocketWreck);
});

test('wall shields the car even if demolition erases the wall in the same frame',()=>{
  const s=city(), c=s.car();
  s.world.buildingHitAt=(x,y,z)=>!s.hits.length && z<-14 && z>-16;
  s.shoot(0,1,-18);
  s.drain();
  assert.ok(s.hits[0].z> -16);
  assert.equal(c.damage,undefined);
  assert.equal(c.speed,0);
});

test('exposed ground burst dents a nearby vehicle without a direct kill',()=>{
  const s=city(), c=s.car('octavia',3.6,-14);
  c.heading=0;
  s.gun.launch({x:0,y:1.55,z:0},{x:0,y:-.09,z:-1});
  s.drain();
  assert.ok(c.damage>0 && c.damage<1);
  assert.ok(!c.rocketWreck);
  assert.equal(s.debris.length,0);
});

test('own vehicle cannot intercept either launch or its first blast',()=>{
  for (const pod of [false,true]) {
    const s=city(), c=pod?s.heli(0,0):s.car('octavia',0,0);
    s.world.buildingHitAt=(_x,_y,z)=>z< -2.7;
    if (pod) s.gun.fire({pilot:c,x:0,y:1,z:0,heading:0,pitch:.055});
    else s.gun.launch({x:0,y:1,z:0},{x:0,y:0,z:-1},c);
    s.drain();
    assert.equal(s.hits.length,1);
    assert.ok(s.hits[0].z< -2.7);
    assert.equal(c.damage,undefined);
  }
});

test('Gripen fuselage and wing are targets, a written-off jet cannot throttle up',()=>{
  const s=city(), j=new Fighter(s.scene,0,-22,0,s.world);
  s.fighters.push(j);
  s.gun.launch({x:3,y:j.y+.12,z:0},{x:0,y:0,z:-1});
  s.drain();
  assert.ok(j.damage>=1);
  j.update(dt,{throttle:1},s.world);
  assert.equal(j.throttle,0);
  assert.equal(j.speed,0);
});

test('a destroyed rescue van remains solid after the dispatcher releases its slot',()=>{
  const s=city(), c=s.car('van');
  const aid=new Ambulance({traffic:s.traffic,vehicles:s.vehicles,city:null,scene:null,peds:{peds:[]},
    hospital:{x:4000,z:0}});
  const u=aid._pool[0];
  c.rescue=true;
  Object.assign(u,{car:c,mode:1,x:c.x,y:c.y,z:c.z});
  s.shoot(0,1.1,-18);s.drain();
  aid.update(dt,{x:0,z:0});
  assert.ok(c.rocketWreck && aid.cars.includes(c) && c.mesh.parent===s.scene);
  assert.equal(u.car,null);
  assert.equal(c.speed,0);
  aid.reset();
  s.tick();
  assert.ok(!s.wrecks.attached.has(c));
});

for (const kind of ['tactical','army','tank']) test('police '+kind+' keeps its own charred model',()=>{
  const s=city(), c=s.car('truck'), other=s.car('truck',35,-18,4);
  equipVehicle(c,kind); equipVehicle(other,kind);
  const part=m=>m.armourModel.getObjectByProperty('isMesh',true);
  const stock=part(other).geometry;
  s.shoot(0,1.25,-18); s.drain();
  assert.ok(c.damage>=1 && c.rocketWreck);
  assert.notEqual(part(c).geometry,stock);
  assert.equal(part(other).geometry,stock);
  releaseVehicle(c); releaseVehicle(other);
});

for(const kind of ['gunship','transport']) test(kind+' loses the mission, falls and leaves a wreck after stand-down',()=>{
  const s=city(), air=s.game.patrol=new PoliceAir({scene:s.scene,city:s.world,groundAt:()=>0});
  air._fix({px:0,py:0,pz:0});
  air._launch(kind,1,0,24);
  const h=air.units[0];
  Object.assign(h,{vx:5,vy:0,vz:0,y:14,x:-1.6});
  s.shoot(0,14,-24);
  s.drain(()=>{h.x+=dt*5;});
  assert.ok(h.rocketWreck && s.wrecks.patrol.has(h));
  assert.equal(air.units.length,0);
  air.reset();
  for(let f=0;f<360;f++) s.tick();
  assert.ok(h.mesh.parent && !h.airborne && h.wreckImpact>10);
  assert.equal(h.rotorSpeed,0);
  assert.ok(h.x>6 && h.y>1.5 && h.y<2);
  assert.ok(!s.scene.getObjectByName('Searchlight').visible);
  assert.equal(s.sent.length,0);
  s.player.pos.x=3000;
  s.tick();
  s.clock.t+=EMPTY_MS+1;
  s.tick();
  assert.equal(s.wrecks.patrol.size,0);
  assert.equal(s.scene.getObjectByName('Searchlight'),undefined);
  assert.equal(h.mesh.parent,null);
});

function lobby(){
  const room=new Room('relaxed','coop',1);
  function join(uid) {
    const s=city(uid,room);
    s.inbox=[];
    room.add(uid,{readyState:1,player:{world:'relaxed',nm:uid,ap:'1-m01-m01'},
      send:msg=>{
        const m=JSON.parse(msg);
        if(m.t==='welcome') s.role=m.role;
        if(m.t==='event') {
          s.inbox.push(m.ev);
          s.changes.receive(m.ev);
        }
      }});
    return s;
  }
  return {join,room};
}

test('guest shoots a peer flying across the line, both seats take the same single impact, late join is silent',()=>{
  const {join,room}=lobby();
  const pilot=join('pilot'), shooter=join('gunner'), rider=join('rider');
  assert.equal(shooter.role,'guest');
  const h=pilot.heli(-2.2,-19);
  h.heading=0;
  Object.assign(h,{airborne:true,vx:8,rotorSpeed:62,y:22});
  pilotFlight(h,0,true);
  pilot.player.inCar=pilot.game.heli=h;
  pilot.player.seat=0;
  const desc=()=>({k:'heli',x:h.x,y:h.y,z:h.z,h:h.heading,sp:h.vx,st:0,...crewPacket(h,0)});
  const sync=s=>{
    s.ghosts.sync('pilot',desc());
    s.ghosts.update(dt);
  };
  for (const s of [shooter,rider]) {
    const pad=s.heli(40,40);
    pad.mesh.visible=false;
    sync(s);
  }
  rider.player.inCar=rider.ghosts.heliOf('pilot');
  rider.player.seat=1;
  shooter.player.y=22;
  shooter.shoot(0,23.1,-19);
  shooter.drain(()=>{
    h.update(dt,{},pilot.world);
    sync(shooter);sync(rider);
  });
  assert.equal(shooter.hits.length,1);
  assert.ok(shooter.ghosts.heliOf('pilot').damage>=1);
  assert.equal(shooter.sent.filter(e=>e.row?.[0]==='wreck').length,1);
  pilot.tick();rider.tick();
  assert.ok(h.damage>=1 && h.airborne && h.rotorSpeed>55);
  assert.equal(pilot.injuries.length,1);
  assert.deepEqual(pilot.injuries,rider.injuries);
  assert.deepEqual(shooter.injuries,[]);
  const startX=h.x;
  for(let i=0;i<420 && h.airborne;i++){
    h.update(dt,{lift:1,pitch:1,roll:-1,yaw:-1},pilot.world);
    pilot.tick();
    if (i===45) {
      assert.ok(h.vx>0 && h.x>startX+4 && h.vy<0 && h.rotorSpeed>0 && h.rotorSpeed<62);
      assert.ok(h.roll>0 && h.y>15);
    }
    if(h.airborne){sync(rider);rider.tick();}
  }
  assert.equal(h.y,0);
  assert.equal(h.airborne,false);
  assert.ok(h.wreckImpact>14);
  assert.equal(pilot.sent.filter(e=>e.row?.[0]==='wreck').length,1);
  rider.ghosts.drop('pilot');
  rider.tick();
  assert.equal(pilot.injuries.length,2);
  assert.deepEqual(rider.injuries,pilot.injuries);
  assert.ok(pilot.injuries.reduce((n,[v])=>n+v,0)>100);
  const old=pilot.inbox.find(e=>e.row?.[0]==='wreck');
  pilot.changes.receive(old);
  pilot.tick();
  assert.equal(pilot.injuries.length,2);
  const late=join('late'), copy=late.heli(40,40);
  late.clock.t=pilot.clock.t+62000;
  late.changes.asked='pilot';
  pilot.changes.net.remotes.set('late',{uid:'late'});
  room.onEvent('late',{type:'needChanges'},'pilot');
  pilot.changes.tick();
  late.tick();
  assert.ok(copy.rocketWreck.grounded && copy.damage>=1);
  assert.equal(copy.x,h.x);
  assert.equal(copy.y,h.y);
  assert.equal(copy.rotorSpeed,0);
  assert.equal(fireAt(copy,late.wrecks.age(copy.rocketWreck)),undefined);
  assert.deepEqual(late.debris,[]);
  assert.deepEqual(late.injuries,[]);
  assert.equal(late.hits.length,0);
});

test('moving remote car is hit by id, unrelated driver survives, boom and parts cannot repeat damage',()=>{
  const {join}=lobby();
  const owner=join('driver'), s=join('shooter'), neighbour=join('other');
  const c=owner.car('octavia',-2,-18,4);
  owner.rc.start(c);
  c.speed=8;
  owner.game.car=owner.player.inCar=c;
  const other=neighbour.car('octavia',0,-18,5);
  neighbour.game.car=neighbour.player.inCar=other;
  const sync=()=>{
    const v={k:'car',kd:c.kind,cid:c.cid,cl:c.color,x:c.x,y:c.y,z:c.z,h:-Math.PI/2,st:0,sp:c.speed};
    s.ghosts.sync('driver',v);
    s.rc.drive('driver',v,s.ghosts.proxyOf('driver'));
    s.ghosts.update(dt);
  };
  sync();
  s.shoot(0,1.05,-18);
  s.drain(()=>{c.x+=c.speed*dt;sync();});
  assert.equal(s.hits.length,1);
  assert.ok(s.ghosts.proxyOf('driver').damage>=1);
  c.x+=6; // a delayed packet, no longer in the original direct contact
  owner.rc.tick(dt);
  owner.tick();
  neighbour.tick();
  assert.ok(c.damage>=1 && c.flatTyres && c.rocketWreck);
  assert.equal(owner.injuries.length,1);
  assert.equal(owner.player.inCar,null);
  assert.equal(other.damage,undefined);
  const hit=s.hits[0];
  for (let i=0;i<2;i++) {
    for(const ev of owner.inbox) owner.changes.receive(ev);
    for(const side of [owner,neighbour])
      side.gun.detonate(hit.x,hit.y,hit.z,null,{cars:side.cars()},{id:hit.id,remote:true});
    owner.tick();
  }
  assert.equal(owner.injuries.length,1);
  assert.equal(owner.hits.length,1);
  assert.equal(other.damage,undefined);
  assert.deepEqual(neighbour.injuries,[]);
  assert.equal(owner.debris.length,1);
  const x=c.x;
  for(let f=0;f<360;f++) { owner.rc.tick(dt);owner.tick(); }
  assert.ok(Math.abs(c.x-x)>.1);
  assert.equal(c.speed,0);
  assert.equal(owner.changes.rows.get('park|'+c.cid)[4][3],Math.round(c.x*100)/100);
  for (let f=0;f<90;f++) driveStep(c,{gas:1},dt,owner.world);
  assert.equal(c.speed,0);
  const late=join('arriving'), parked=late.car('octavia',-2,-18,4);
  for (const ev of s.sent) if(ev.row) late.changes.accept(structuredClone(ev.row),false,true);
  late.rc.tick(dt);late.tick();
  assert.ok(parked.damage>=1 && parked.rocketWreck);
  assert.deepEqual(late.debris,[]);
  assert.deepEqual(late.injuries,[]);
});

test('guest shoots a parked car or helicopter, original and repaired state are shared',()=>{
  for (const type of ['car','heli']) {
    const {join}=lobby(), host=join('owner'), guest=join('guest');
    const a=host[type](), b=guest[type]();
    guest.shoot(0,1.12,-18);
    guest.drain();
    host.rc.tick(dt); host.tick();
    assert.ok(a.damage>=1 && b.damage>=1);
    assert.equal(a.rocketWreck.time.born,b.rocketWreck.time.born);
    assert.equal(host.injuries.length,0);
    for (const side of [host,guest]) {
      side.world.repairs.tick({x:3000,z:1000});
      side.clock.t+=EMPTY_MS+1000;
      side.world.repairs.tick({x:3000,z:1000});
      side.tick();
    }
    for (const ev of guest.sent) host.changes.receive(ev);
    host.rc.tick(dt); host.tick();
    assert.equal(a.damage,0);
    assert.equal(b.damage,0);
    assert.ok(!a.rocketWreck && !b.rocketWreck);
  }
});

test('descending wreck lands on a roof at city elevation and never collides with itself',()=>{
  const s=city(), h=s.heli();
  s.world.heightAt=()=>223;
  s.world.supportY=(_x,_z,from)=>from>=245?245:223;
  let probes=0;
  s.world.collide=(_p,_r,opts)=>{ probes++;assert.equal(opts.ignoreVehicle,h);return false; };
  h.y=257;h.airborne=true;h.rotorSpeed=62;
  s.player.y=257;
  s.shoot(0,258.2,-18);s.drain();
  for (let f=0;f<110;f++) {
    h.update(.05,{lift:1},s.world);
    s.tick(.05);
  }
  assert.ok(probes>0 && !h.airborne);
  assert.ok(h.wreckImpact>10);
  assert.equal(h.y,245);
});

test('a different flight at the same pad never inherits a delayed direct hit',()=>{
  const a=city(), b=city();
  const target=a.heli(), other=b.heli();
  pilotFlight(target,0,true);pilotFlight(other,0,true);
  b.player.inCar=b.game.heli=other;
  a.shoot(0,1,-18);a.drain();
  b.changes.receive({...a.sent[0],from:'local:guest'});
  b.tick();
  assert.ok(!other.damage && !other.rocketWreck);
  pilotFlight(other,0,false);
  b.player.inCar=b.game.heli=null;
  b.tick(.25);
  assert.ok(!other.damage && !other.rocketWreck);
  assert.deepEqual(b.injuries,[]);
});

test('a guest can hit a private car without publishing or damaging a replacement',()=>{
  const {join}=lobby(), driver=join('driver'), shooter=join('guest');
  const c=driver.car(), next=driver.car('octavia',0,-18,4);
  for (const v of [c,next]) { v.owned=true;driver.rc.start(v); }
  assert.notEqual(c.wreckKey,next.wreckKey);
  driver.game.car=driver.player.inCar=c;
  const packet={k:'car',kd:c.kind,ride:c.wreckKey,x:c.x,y:c.y,z:c.z,h:c.heading,st:0,sp:0,cl:c.color};
  shooter.ghosts.sync('driver',packet);
  shooter.rc.drive('driver',packet,shooter.ghosts.proxyOf('driver'));
  shooter.ghosts.update(dt);
  shooter.shoot(0,1.05,-18);shooter.drain();
  driver.tick();
  assert.ok(c.rocketWreck && c.damage>=1);
  assert.equal(driver.injuries.length,1);
  assert.ok(shooter.sent.every(ev=>ev.row?.[0]!=='park'));
  driver.game.car=driver.player.inCar=next;
  for(const ev of shooter.sent) driver.changes.receive({...ev,from:'guest'});
  driver.tick(.25);
  assert.equal(driver.player.inCar,next);
  assert.equal(driver.injuries.length,1);
  assert.ok(!next.rocketWreck && !next.damage);
});
