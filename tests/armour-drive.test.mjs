import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {armourRange} from '../js/armour-drive.js';
import {toggleIgnition,ignitionStep} from '../js/ignition.js';
import {fuelTypeOf,fill,levelOf} from '../js/fuel.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {Weapons}=await import('../js/weapons.js');
const {Vehicles,driveStep}=await import('../js/vehicles.js');
const {Traffic}=await import('../js/traffic.js');
const {Police}=await import('../js/police.js');
const {equipVehicle,bore,stepArmour}=await import('../js/police-gear.js');
const {TankCannon,aimGun}=await import('../js/tank-cannon.js');
const {Garage}=await import('../js/garage.js');

function patrol(t,kind='tank') {
  const scene=new T.Scene(), vehicles=new Vehicles(scene);
  const hits=[];
  const world={scene,roads:[],signals:[],onTileLoaded(){},heightAt:()=>0,
    collide:()=>false,surfaceY:()=>({y:0,road:true}),applyHit(hit){hits.push(hit);}};
  const traffic=new Traffic(world,vehicles);
  const police=new Police({traffic,vehicles});
  police.officers.makeBody=null;
  const u=police._pool[0], car=traffic.spawnPatrol(0,0,0);
  equipVehicle(car,kind);
  Object.assign(u,{car,free:false,kind,mode:'parked',x:0,y:0,z:0,heading:0,
    len:car.len,wid:car.wid,speed:0,release:false,nextShot:0});
  car.pursuit=u;
  traffic.setSiren(car,true);
  police._sync();
  t.after(()=>{
    police.reset();
    for (const c of vehicles.cars) vehicles.remove(c);
  });
  return {car,police,traffic,vehicles,u,scene,world,hits};
}

const dt=1/60;
for (const kind of ['tank','tactical','army']) test(kind+' keeps one hull, pose and damage after police reuse the slot',t=>{
  const {car:c,vehicles,police,traffic,u,world}=patrol(t,kind);
  const mesh=c.mesh, model=c.armourModel;
  assert.ok(Number.isFinite(armourRange(c,c.wid/2+.5,0,c.len/2)));
  assert.equal(armourRange(c,0,3,0),Infinity);
  c.speed=5;
  assert.equal(armourRange(c,0,0,0),Infinity);
  assert.equal(police.takeArmour(c),false);
  c.speed=0;
  c.damage=1;
  assert.equal(police.takeArmour(c),false);
  c.damage=.14;
  const crew=police.officers;
  if (kind!=='tank') {
    police._deploy(u,2);
    assert.equal(crew.count(u),2);
    if (kind==='army') {
      for (const r of crew._rec) if (r.unit===u) r.state='down';
      assert.ok(crew.allDown(u));
      u.dead=u.release=true;
    }
  }
  assert.ok(police.takeArmour(c));
  assert.equal(police.takeArmour(c),false);
  assert.ok(!c.pursuit && !c.ai && !c.siren && !traffic.cars.has(c));
  assert.ok(u.free && !u.car && !police.cars.includes(c) && !police.blockers.some(b=>b.hull===c));
  const detached=crew._rec.filter(r=>!r.free && r.unit.dismounted);
  assert.equal(detached.length,kind==='tank' ? 1 : 2);
  assert.equal(detached.filter(r=>r.state==='down').length,kind==='army' ? 2 : 0);
  if (kind==='tank') {
    const r=detached[0];
    r.x=r.z=0;
    crew.update(dt,{t:1,px:0,py:0,pz:0,pcar:c});
    assert.ok(Math.abs(r.x)>c.wid/2);
    assert.ok(!r.unit.car);
  }
  police._drop(u);
  assert.ok(detached.every(r=>!r.free));
  police.reset();
  assert.ok(vehicles.cars.has(c) && c.mesh===mesh && c.armourModel===model && c.mesh.parent);
  assert.deepEqual([c.x,c.z,c.heading,c.damage],[0,0,0,.14]);
  assert.equal(c.ignition,'running');
  const garage=new Garage({});
  assert.equal(garage.view(c).name,c.armourDrive.name);
  assert.equal(garage.view(c).offer,null);
  assert.equal(fuelTypeOf(c),'nafta');
  fill(c,Infinity);
  assert.equal(levelOf(c),kind==='tactical' ? 70 : 300);
  toggleIgnition(c,0);
  assert.equal(c.ignition,'off');
  assert.equal(toggleIgnition(c,1),'crank');
  assert.equal(ignitionStep(c,2000),'start');
  for (let i=0;i<120;i++) driveStep(c,{gas:1},dt,world,[]);
  assert.ok(c.z < -2 && c.speed>2);
  const v=c.speed;
  driveStep(c,{gas:0},dt,world,[]);
  assert.ok(c.speed>v*.9 && c.speed<v);
});

test('tracked neutral pivot animates opposite belts without translating',t=>{
  const {car,world,police}=patrol(t);
  police.takeArmour(car);
  const tracks=side=>car.armourModel.getObjectByName(side).instanceMatrix.array[14];
  const initial=tracks('tracks');
  for(let i=0;i<45;i++) driveStep(car,{steer:1},dt,world,[]);
  assert.ok(car.heading<-.3 && Math.hypot(car.x,car.z)<.001);
  stepArmour(car,dt);
  const l=tracks('tracks')-initial, r=tracks('tracks-right')-initial;
  assert.ok(l>0 && r>l && Math.abs(l+r-(4*2.63+2*Math.PI*.483)/64)<1e-5);
});

function range(t) {
  const p=patrol(t);
  const {car,police,vehicles,world,scene,u}=p;
  u.nextShot=police._t+2;
  u.dead=u.release=true;
  car.driver={dead:true};
  assert.ok(police.takeArmour(car));
  assert.ok(!car.driver && !police.officers._rec.some(r=>!r.free));
  const target=vehicles.add('van',0,-30,0,0x444444);
  const player={inCar:car};
  car.seats=[player];
  const smoke=[],audio=[],shots=[];
  const weapons=new Weapons(scene,world,{dust:{puff(...args){smoke.push(args);}}});
  const gunfire={sounds:{cannon(...args){audio.push(args);}},fx:{fire(...args){shots.push(args);}}};
  const cannon=new TankCannon({weapons,gunfire,player,combat:{targets:[]},cars:()=>[car,target]});
  aimGun(car,0,.23);
  stepArmour(car,.2);
  assert.equal(cannon.fire(car),false);
  stepArmour(car,2);
  return {...p,target,player,cannon,weapons,smoke,audio,shots};
}

test('barrel origin, flight, recoil, reloading and a single blast after the driver leaves',t=>{
  const {cannon,weapons,smoke,audio,shots,car,player,target,hits}=range(t);
  const reports=[];
  weapons.reportShotDamage=o=>reports.push(o.toArray());
  const ammo=weapons.ammo, ownDamage=car.damage, m=bore(car), origin=[m.x,m.y,m.z];
  const sight=cannon.sight(car,dt);
  assert.ok(sight.z<-26 && sight.z>-31 && !sight.far);
  assert.equal(cannon.fire(car),true);
  assert.deepEqual(audio,[origin]);
  assert.deepEqual(shots[0][0].toArray(),origin);
  assert.ok(smoke.length && car.speed<0 && car.cannonReload>4);
  assert.equal(cannon.fire(car),false);
  cannon.step(dt);
  assert.equal(hits.length,0);
  assert.deepEqual(reports,[]);
  stepArmour(car,.06);
  assert.ok(m.z>origin[2]+.2);
  player.inCar=car.seats[0]=car.gunAim=null;
  for(let i=0;i<24;i++) cannon.step(dt);
  assert.equal(hits.length,1);
  assert.ok(target.damage>=1);
  assert.deepEqual(reports,[origin]);
  assert.equal(car.damage,ownDamage);
  assert.equal(weapons.ammo,ammo);
  stepArmour(car,5);
  assert.equal(car.cannonReload,0);
  assert.equal(cannon.fire(car),false);
});

test('an obstructed barrel cannot fire, a wall intercepts the shell and shields a nearby van',t=>{
  const {cannon,world,car,hits,target,weapons}=range(t);
  weapons.reportShotDamage=()=>assert.fail('an intact wall is not damage');
  world.solidAt=(x,y,z)=>z<-2 && z>-3;
  assert.equal(cannon.fire(car),false);
  assert.equal(car.cannonReload,0);
  assert.equal(hits.length,0);
  world.solidAt=(x,y,z)=>z<-24 && z>-26;
  assert.equal(cannon.fire(car),true);
  for(let i=0;i<20;i++) cannon.step(dt);
  assert.equal(hits.length,1);
  assert.ok(Math.abs(hits[0].z+24)<.1 && !(target.damage>0));
});

test('a moving obstruction can enter the trajectory after launch',t=>{
  const {cannon,world,car,target,hits}=range(t);
  assert.equal(cannon.fire(car),true);
  cannon.step(dt);
  world.antiStrike={solid:(x,y,z)=>z<-12 && z>-14};
  for(let i=0;i<20;i++) cannon.step(dt);
  assert.equal(hits.length,1);
  assert.ok(Math.abs(hits[0].z+12)<.1 && !target.damage);
});

test('turret bearing, broadside recoil and reloading belong to the hull',t=>{
  const {cannon,car,player}=range(t);
  aimGun(car,Math.PI/2,.23);
  stepArmour(car,.1);
  assert.ok(!bore(car).ready);
  stepArmour(car,1);
  assert.ok(bore(car).direction.x<-.99);
  car.seats[0]=null;
  assert.equal(cannon.fire(car),false);
  car.seats[0]=player;
  assert.ok(cannon.fire(car) && car._lat>.45 && Math.abs(car.speed)<.001);
  car.seats[0]=player.inCar=car.gunAim=null;
  stepArmour(car,2);
  assert.ok(bore(car).direction.x<-.99);
  player.inCar=car;
  car.seats[0]=player;
  aimGun(car,0,.23);
  assert.equal(cannon.fire(car),false);
  stepArmour(car,3);
  assert.ok(bore(car).ready && cannon.fire(car));
});
