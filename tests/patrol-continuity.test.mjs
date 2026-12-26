import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {stubVehicles} from './flow-harness.mjs';
register(new URL('./three-alias.mjs',import.meta.url));
const {Traffic}=await import('../js/traffic.js');
const {Police}=await import('../js/police.js');
const {carId}=await import('../js/room-cars.js');
const {rejoin}=await import('../js/policeram.js');
const {blockedMove}=await import('../js/police-clearance.js');
const {damageCar}=await import('../js/shot-car.js');

function rig({cross=false,patrol=true,z=55,speed=14}={}) {
  const vehicles=stubVehicles();
  const road=p=>({t:'primary',w:8,d:1,v:50,p});
  const roads=[road([[0,140],[0,0]])];
  if (cross) roads.push(road([[0,0],[150,0]]),road([[0,0],[0,-160]]));
  const tr=new Traffic({roads,signals:[],onTileLoaded(){}},vehicles);
  let now=100;
  const clock=()=>now;
  tr.clock=clock;tr._simT=now;tr.maxCars=0;tr._scanT=Infinity;tr.actors=[];
  tr.setViewer({x:2,z:75,dirX:0,dirZ:-1});
  const e=tr.edges.find(e=>e.a.z===140);
  const startS=140-z;
  const p=tr._fixed({key:'0,0/9',kind:'octavia',seed:25,t0:now,tEnd:now+300,vK:1,
    route:[{e,base:-startS,turnIn:0,turnOut:0}],startS,len:z,stops:[]});
  p.stops=null;
  tr._nomTo(p,now);
  tr._attach(p,now,tr._nomPose(p,now));
  const c=p.car;
  c.speed=p.body.speed=speed;
  if(patrol) {tr.patrols.add(c); c.police=true;}
  const wanted={stars:1};
  const pol=new Police({traffic:tr,vehicles,wanted});
  pol.clock=clock;
  const me={x:2.1,z:z+16,y:0,speed:10,heading:0};
  function tick(dt=.05) {
    now+=dt;
    pol.update(dt,{...me,car:me});
  }
  return {vehicles,pol,tr,c,p,me,e,tick,wanted,roads,passTime:d=>{now+=d;}};
}

const pose=c=>({x:c.x,z:c.z,h:c.heading,v:c.speed});
const turn=(c,a)=>Math.abs(Math.atan2(Math.sin(c.heading-a.h),Math.cos(c.heading-a.h)));
function physical(c,a,dt) {
  const ds=Math.hypot(c.x-a.x,c.z-a.z);
  const v=Math.max(Math.abs(a.v),Math.abs(c.speed));
  assert.ok(ds<=v*dt+1e-6,'jump '+ds+' at '+v);
  assert.ok(Math.abs(c.speed-a.v)<=15*dt+1e-6,'speed '+a.v+' -> '+c.speed);
  assert.ok(turn(c,a)<=ds*Math.tan(.62)/(.6*c.len)+1e-6,'turn in place');
  assert.ok(turn(c,a)*Math.abs(c.speed)<=5.41*dt,'excess lateral acceleration');
  assert.equal(c.mesh.position.x,c.x);
  assert.equal(c.mesh.position.z,c.z);
  assert.equal(c.mesh.rotation.y,c.heading);
}

for(const patrol of [true,false]) test('same interpolated body at first star, patrol='+patrol,()=>{
  const {c,p,tr,pol,me,tick,vehicles}=rig({patrol});
  if (!patrol) tr.spawnPatrol=null;
  p.px+=.65;p.pz+=.55;p.ph+=.04;
  p.body.steer=c.steer=.015;
  tr.present(100.017);
  damageCar({object:c,part:'body'});
  const id=carId(c), before=pose(c);
  tick();
  assert.deepEqual(pose(c),before);
  assert.equal(carId(c),id);
  assert.equal(c.damage,.016);
  assert.equal(c.steer,.015);
  assert.equal(c.pursuit.seed,p.seed);
  assert.ok(!tr.cars.has(c) && vehicles.cars.has(c) && pol.cars[0]===c);
  for(let i=0;i<60;i++) {
    const dt=[1/144,1/30,.05,.083][i%4];
    me.z-=me.speed*dt;
    const a=pose(c);tick(dt);physical(c,a,dt);
    assert.ok(Math.abs(c.heading)<.25);
    assert.equal(c.pursuit.mode,'rail');
  }
  assert.ok(c.z<before.z-9);
});

test('reject the twin, brake for a real turn, keep the chosen exit when the aim changes',()=>{
  const {c,pol,e,tick,me}=rig({cross:true,z:53,speed:19});
  me.x=95;me.z=0;me.heading=-Math.PI/2;
  tick();
  assert.equal(pol._pickNext(e,2,130).fdx,1);
  let slow=false;
  for(let i=0;i<170;i++){
    const a=pose(c);
    if(c.z<5 && c.x<5) me.x=-100;
    tick();physical(c,a,.05);
    if(Math.abs(c.heading)>.4 && Math.abs(c.heading)<1.1) {
      assert.ok(c.speed<7);slow=true;
    }
  }
  assert.ok(slow && c.x>12 && Math.abs(c.z-2.1)<1.2,JSON.stringify(pose(c)));
});

test('a narrow dead end stops the patrol without rotating or creeping through the wall',()=>{
  const {c,tick,pol,e}=rig({z:35});
  assert.equal(pol._pickNext(e,2,110),null);
  for(let i=0;i<180;i++) {
    const a=pose(c);tick();physical(c,a,.05);
  }
  assert.ok(c.speed===0 && c.z>2 && Math.abs(c.heading)<.01);
  pol.city={buildingAt:(x,z)=>x>2.8 && z<1};
  assert.ok(blockedMove(pol,c,2.1,1,0));
});

test('an active shunt survives recruitment and is not pulled back to a lane',()=>{
  const {c,tick}=rig();
  c._rammedT=.2;c.heading=-.35;c.speed=-3;
  tick();
  assert.equal(c._rammedT,.2);
  assert.equal(c.speed,-3);
  const a=pose(c); tick();
  assert.ok(c.z>a.z && c.speed<0 && c.heading===a.h);
});

test('no valid lane on release, hold through timeout then retire out of sight',()=>{
  const {pol,tr,e,c,tick,me,vehicles,wanted,passTime}=rig();
  tick();
  c.pursuit.mode='free';
  tr.edges=[e.twin];
  assert.ok(!rejoin(pol,c.pursuit));
  wanted.stars=0;
  tick();
  passTime(26);tick();
  assert.ok(pol.cars.includes(c) && vehicles.cars.has(c));
  assert.equal(pol.units.length,0);
  me.z=600;
  tr.setViewer({x:0,z:600,dirX:0,dirZ:1});
  passTime(7);tick();
  assert.ok(!pol.cars.includes(c) && !vehicles.cars.has(c));
});

test('visible damaged car survives road recut, wreck timeout and slot refill, then leaves offscreen',()=>{
  const {tr,p,c,roads,vehicles}=rig({patrol:false});
  const id=carId(c);
  damageCar({part:'body',object:c});
  p.fixed=null;
  tr._pool.set(p.key,p);
  tr._uncut(new Set(roads));
  assert.ok(p.ghost && tr._ghosts.has(p));
  tr._wreck(p);
  tr._t=125;tr._ghostSweep(125);
  assert.equal(tr._liveTrips.get(p.trip),p);
  assert.ok(vehicles.cars.has(c) && tr.cars.has(c));
  assert.equal(c.damage,.016);
  assert.equal(carId(c),id);
  tr._attach({...p,key:'0,0/9',car:null},100,{x:0,z:0,dx:0,dz:-1});
  assert.equal(vehicles.cars.size,1);
  tr.setViewer({x:0,z:500,dirX:0,dirZ:1});
  tr._t+=7;tr._ghostSweep(7);
  assert.equal(vehicles.cars.size,0);
});

test('leaving traffic for a player keeps repair ID and damage through abandonment',()=>{
  const {tr,c,vehicles}=rig({patrol:false});
  const id=carId(c);
  damageCar({part:'body',object:c});
  tr.steal(c);
  tr._ghostSweep(180);
  assert.equal(carId(c),id);
  assert.ok(!tr.cars.has(c) && vehicles.cars.has(c) && c.damage===.016);
});

test('solo traffic cannot replay six steps against a single clamped player step',()=>{
  const {tr,c,me,passTime}=rig({patrol:false});
  for(const [wall,dt] of [[.02,.02],[.26,.05],[.02,.02],[.45,.05],[.016,.016]]) {
    const a=pose(c);passTime(wall);tr.update(dt,me,null);
    assert.ok(Math.hypot(c.x-a.x,c.z-a.z)<=15*dt+.01);
    assert.ok(turn(c,a)<.01);
  }
});

test('let an overtaking driver finish, never commandeer a wreck',()=>{
  const {tr,p,c,tick,pol}=rig();
  tr.spawnPatrol=null;
  p.pass={moving:true};
  tick();
  assert.ok(c.ai===p && !pol.cars.length);
  p.pass=null;
  tr._wreck(p);
  for(let i=0;i<100;i++) tick();
  assert.ok(c.ai===p && !pol.cars.length);
});

test('ordinary traffic passes at uneven frame intervals without a pose jump',()=>{
  const {tr,c,p,me,passTime}=rig({patrol:false,z:80,speed:11});
  tr.actors=[{x:2.1,z:35,y:0,footId:'p'}];
  let moving=false;
  for(let i=0;i<1250 && c.z>16;i++) {
    const dt=[1/144,1/30,.05,.016][i%4];
    const a=pose(c);
    passTime(i%48===0 ? .19 : dt);
    tr.update(dt,me,null);
    moving ||= !!p.pass?.moving;
    const ds=Math.hypot(c.x-a.x,c.z-a.z);
    assert.ok(ds <= (Math.max(a.v,c.speed)+.85)*dt+.001,'distance '+ds);
    assert.ok(turn(c,a)<1.5*dt+.001);
    assert.ok(Math.abs(c.speed-a.v)<.85);
    assert.ok(tr.cars.has(c) && c.mesh.position.z===c.z);
  }
  assert.ok(moving && c.z<17 && !p.pass);
});

test('boxed driver brakes before reversing, stops without a jump',async()=>{
  const {makeRoom}=await import('../js/traffic-clearance.js');
  const {tr,p,c}=rig({patrol:false,speed:.28});
  const b=p.body;
  p.reverse=2;
  for(let i=0;i<90 && p.reverse;i++) {
    const old=b.speed;
    assert.ok(makeRoom(tr,p,[],.05));
    assert.ok(Math.abs(b.speed-old)<=.101);
    assert.equal(b.heading,p.sh);
    p.sx=b.x;p.sz=b.z;
  }
  assert.ok(!p.reverse && Math.abs(b.speed)<.11 && Math.abs(p.sz-c.z-2)<.002);
});

test('an isolated body hit persists through distance streaming',async()=>{
  const {rememberParts,recallParts}=await import('../js/shot-car.js');
  const {tr,c}=rig({patrol:false});
  damageCar({part:'body',object:c});
  rememberParts(tr,'spot',c);
  const next={kind:c.kind,mesh:{userData:{lod:{}}}};
  recallParts(tr,'spot',next);
  assert.equal(next.damage,.016);
});

test('ordinary overtime cannot force a U-turn through a narrow dead end',()=>{
  const {tr,p,c,me,passTime}=rig({patrol:false,z:40,speed:9});
  tr._toGhost(p);
  for(let i=0;i<220;i++) {
    passTime(.05);
    tr.update(.05,me,null);
    assert.ok(tr.cars.has(c) && Math.abs(c.heading)<.05 && c.z>2);
  }
  assert.equal(p.route.length,1);
  assert.ok(c.speed<.05);
});

test('first star midway through a signalled turn preserves the chosen branch and indicator',()=>{
  const {p,c,e,me,tick}=rig({cross:true,z:16,speed:7});
  const exit=e.b.out.find(n=>n.fdx===1);
  p.route.push({e:exit,base:16,turnIn:Math.PI/2,turnOut:0});
  p.turn={side:1,exit,end:23};
  p.bArc=p.sR;
  c.blink=1;
  me.z=-120;
  tick();
  assert.equal(c.pursuit.nextEdge,exit);
  for(let i=0;i<120;i++) {
    const a=pose(c);
    tick();
    physical(c,a,.05);
    if(c.z>7) assert.equal(c.blink,1);
  }
  assert.ok(c.x>10 && c.blink===0);
});
