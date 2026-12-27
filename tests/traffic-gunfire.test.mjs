import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { stubVehicles } from './flow-harness.mjs';
import { WORLD_EPOCH_MS } from '../js/config.js';
import { setEpoch, resetClock } from '../js/worldclock.js';
import { RoomChanges } from '../js/room-changes.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Traffic, pedalTrapped }=await import('../js/traffic.js');
const { bodyGap }=await import('../js/traffic-clearance.js');
const { kindOf }=await import('../js/vehicles.js');
const { RoomCars }=await import('../js/room-cars.js');
const { combatEvent, streetShot, hearShot }=await import('../js/room-combat.js');
const { responsePlan, endResponse }=await import('../js/emergency-lane.js');

const pos={x:7,y:0,z:0};
const muzzle={x:3,y:1.5,z:0}, end={x:1,y:1.2,z:0};
const gap=(a,b)=>bodyGap(a.x,a.z,a.heading,a.len,a.wid,b.x,b.z,b.heading,b.len,b.wid);
const stamp=seconds=>WORLD_EPOCH_MS+Math.round(seconds*1000);
const shot=(t,id='s')=>t.onGunfire({id,...muzzle,end,at:stamp(t.now())});

// Real planner, fixed-step physics and admission. Only vehicle meshes and
// the ambient population are replaced. All participants are synthetic.
function street(width=7,spacing=12) {
  const vehicles=stubVehicles(), add=vehicles.add;
  vehicles.add=function(kind,...args) {
    const c=add.call(this,kind,...args);
    c.len=kindOf(kind).len; c.wid=kindOf(kind).wid;
    return c;
  };
  const roads=[0,spacing].map(x=>({t:'primary',w:width,d:1,v:50,p:[[x,300],[x,-900]]}));
  const t=new Traffic({roads,signals:[],onTileLoaded(){}},vehicles);
  const lane=t.edges.find(e=>e.a.x===0 && e.fdz<0);
  const parallel=t.edges.find(e=>e.a.x===spacing && e.fdz<0);
  let time=100,n=0;
  t.clock=()=>time;
  t._simT=time; t.maxCars=0; t._scanT=Infinity; t.actors=[];
  function put(z,v=10,e=lane,kind='octavia',defer=false) {
    const startS=(z-e.a.z)/e.fdz;
    const route=[{e,base:-startS,turnIn:0,turnOut:0}];
    let seed=++n;
    if (!v) while (pedalTrapped(seed,0)) seed++;
    const p=t._fixed({key:'0,0/'+n,kind,seed,t0:time,tEnd:time+180,vK:1,
      route,startS,len:e.len-startS,stops:[]});
    p.stops=null;
    if (!v) p.nwait=120;
    if (defer) { t._pool.set(p.key,p); return p; }
    t._nomTo(p,time);
    t._attach(p,time,t._nomPose(p,time));
    if (p.car) p.body.speed=p.car.speed=v;
    return p;
  }
  function tick(dt=.05) { time+=dt; t.update(dt,pos,null); }
  function wreck() {
    const p=put(0,0);
    assert.ok(t.driverHealth(p.car,0));
    assert.equal(p.car.driver.gasTime,0);
    return p;
  }
  return {t,lane,parallel,put,tick,wreck};
}

test('one shot on both sides of the local protocol, ahead vs behind, quiet control and expiry',()=>{
  const roles=['shooter','listener','quiet'].map(()=>{
    const s=street();
    const front=s.put(24,9),away=s.put(-13,6),side=s.put(24,9,s.parallel);
    const foot={traffic:s.t,combat:{},fx:{fire(){}},sounds:{fire(){}}};
    return {...s,front,away,side,foot};
  });
  const [a,b,quiet]=roles;
  const ev=combatEvent(1,muzzle,end);
  ev.at=stamp(100);
  const peer={...muzzle,state:{joined:1}};
  try {
    setEpoch(ev.at);
    streetShot(ev,a.foot);
    hearShot(structuredClone(ev),peer,b.foot,{pos});
    hearShot(structuredClone(ev),peer,b.foot,{pos});
  } finally { resetClock(); }
  assert.ok(a.front.gunfire.brake && !a.away.gunfire.brake);
  assert.notEqual(a.front.gunfire.start,a.away.gunfire.start);
  assert.deepEqual(a.front.gunfire,b.front.gunfire);
  assert.deepEqual(a.away.gunfire,b.away.gunfire);
  assert.ok(!a.side.gunfire && !b.side.gunfire);
  assert.equal(b.t._heardShots.size,1);
  for (let i=0;i<200;i++) {
    for (const r of roles) r.tick();
    for (const name of ['front','away','side']) {
      assert.equal(a[name].sz,b[name].sz);
      assert.equal(a[name].car.speed,b[name].car.speed);
      assert.ok(!a[name].car.driver && !b[name].car.driver);
    }
    assert.equal(a.side.sz,quiet.side.sz);
    if (i===19) {
      const speeds=roles.map(s=>[s.front.car.speed,s.away.car.speed]);
      console.log('1 s, approaching and leaving, m/s',speeds);
      assert.ok(speeds[0][0]+2<speeds[2][0]);
      assert.ok(speeds[0][1]>speeds[2][1]+.3);
    }
  }
  assert.ok(!a.front.gunfire && !b.away.gunfire && a.front.car.speed>10);
});

test('one burst has a fixed end, stale, invalid and elevated shots cannot restart it',()=>{
  const {t,put,tick}=street();
  const p=put(20,0);
  shot(t);
  const until=p.gunfire.until;
  for (let i=0;i<50;i++) {
    tick(); shot(t,'burst'+i);
    assert.equal(p.gunfire.until,until);
  }
  for (let i=0;i<110;i++) tick();
  t.onGunfire({...muzzle,id:'past',end,at:stamp(100)});
  t.onGunfire({...muzzle,id:'bad',end:{...end,z:NaN},at:stamp(t.now())});
  t.onGunfire({...muzzle,y:7,id:'bridge',end:{...end,y:7},at:stamp(t.now())});
  assert.ok(!p.gunfire);
  assert.ok(Math.abs(p.car.speed)<.05 && Math.abs(p.sz-20)<.1,'stopped at '+p.sz+', speed '+p.car.speed);
  t.onGunfire({x:-70,y:1.5,z:21,end:{x:4,y:1,z:21},at:stamp(t.now()),id:'cross'});
  assert.ok(p.gunfire,'a distant muzzle can still send a bullet across this road');
});

test('a remote driver hit alerts witnesses once, no new hit or penalty on the observing client',()=>{
  const {t,put,tick}=street(),sent=[];
  const changes=new RoomChanges({uid:'observer',net:{sendEvent:e=>sent.push(e)}});
  new RoomCars(changes,{traffic:t});
  const driver=put(0,0),witness=put(43);
  assert.ok(witness.car);
  const receive=(n,hp)=>changes.receive({type:'change',from:'peer',row:['driver','t:'+driver.trip,n,'peer',[hp]]});
  receive(1,63);
  assert.ok(witness.gunfire.brake && !driver.wreck);
  const limit=witness.gunfire.until;
  tick();
  receive(2,0); receive(2,0);
  assert.equal(witness.gunfire.until,limit);
  assert.ok(driver.wreck && driver.car.driver.dead);
  assert.deepEqual(sent,[]);
  assert.equal(witness.car.driver,undefined);
});

for (const hz of [5,20]) test('queue signals, clears a driverless car and rejoins, '+hz+' fps',()=>{
  const {t,put,wreck,tick}=street();
  const a=put(40),b=put(84),w=wreck(),home=a.sx;
  assert.ok(a.gunfire?.brake && !b.gunfire);
  let min=Infinity,signal,move,stop,maxTurn=0,jump=0;
  for (let i=0;i<47*hz;i++) {
    const {x,z,heading:h,speed:v}=a.car;
    tick(1/hz);
    assert.ok(t.cars.has(w.car) && t.cars.has(a.car) && t.cars.has(b.car));
    min=Math.min(min,gap(a.car,w.car),gap(b.car,w.car),gap(a.car,b.car));
    maxTurn=Math.max(maxTurn,Math.abs(a.car.heading-h)*hz);
    jump=Math.max(jump,Math.hypot(a.car.x-x,a.car.z-z)-Math.max(v,a.car.speed)/hz);
    if (a.car.speed<.1) stop??=i/hz;
    if (a.car.blink<0) signal??=i/hz;
    if (a.pass?.moving) move??=i/hz;
    if (b.sz< -35) break;
  }
  console.log('bypass',{stop,signal,move,min,maxTurn,jump,front:a.sz,tail:b.sz});
  assert.ok(stop<signal && signal-stop<3 && move-signal>=1.2);
  assert.ok(min>.2 && maxTurn<1 && jump<.11);
  assert.ok(a.sz< -40 && b.sz< -30 && Math.abs(b.sx-home)<.2 && !b.pass);
  assert.ok(!a.shotQueue && !b.shotQueue && !a.gunfire);
});

test('no width to pass, new arrivals join the queue, then leave when the wreck is removed',()=>{
  const {t,put,tick,wreck}=street(3.9);
  const w=wreck(),a=put(52);
  for (let i=0;i<180;i++) tick();
  assert.ok(a.shotQueue && a.car.speed<.1 && !a.pass);
  assert.equal(put(a.sz+3).car,null);
  const b=put(68);
  assert.ok(b.car && !b.gunfire);
  for (let i=0;i<600;i++) {
    tick();
    if (i%5===0) t._ghostSweep(.25);
    assert.ok(w.car && a.car && b.car && !a.pass && !b.pass);
    assert.ok(gap(a.car,w.car)>1 && gap(a.car,b.car)>1);
  }
  console.log('blocked after 39 s',w.sz,a.sz,b.sz);
  assert.ok(a.shotQueue && b.shotQueue && b.car.speed<.1);
  t._detach(w);
  for (let i=0;i<120;i++) tick();
  assert.ok(a.sz<0 && b.sz<0 && !a.shotQueue && !b.shotQueue);
});

test('admission checks the occupied lane only, not the opposite or neighbouring street',()=>{
  const {t,lane,parallel,put,tick,wreck}=street();
  const w=wreck();
  tick();
  const near=put(16,10,lane,'van',true);
  const reverse=put(-16,10,lane.twin,'van',true);
  const beside=put(16,10,parallel,'van',true);
  t._sweepPool(t.now(),pos.x,pos.z);
  assert.ok(!near.car && reverse.car && beside.car);
  for (let i=0;i<80;i++) {
    tick();
    assert.ok(!reverse.shotQueue && !beside.shotQueue && !reverse.pass && !beside.pass);
    assert.ok(gap(reverse.car,w.car)>1);
  }
  assert.ok(reverse.sz>16 && beside.sz< -16);
});

test('a blocked bypass waits for the oncoming lane and a pedestrian, checks again while steering',()=>{
  const {t,put,tick,wreck,lane}=street();
  const p=put(45),w=wreck(),opposite=put(-6,0,lane.twin);
  assert.ok(opposite.car);
  for (let i=0;i<260;i++) { tick(); assert.ok(!p.pass?.moving); }
  assert.ok(p.shotQueue && p.sz>10 && p.car.speed<.1);
  const person={x:-.7,z:0,y:0,len:.85,wid:.85,heading:0};
  t.people=[person];
  opposite.nwait=0;
  for (let i=0;i<130;i++) { tick(); assert.ok(!p.pass?.moving); }
  assert.ok(opposite.sz>25);
  t.people=[];
  for (let i=0;i<240 && !(p.pass?.moving && p.sz<6);i++) tick();
  assert.ok(p.pass?.moving);
  t.people=[person];
  let min=Infinity;
  for (let i=0;i<90;i++) {
    tick(); min=Math.min(min,gap(p.car,person),gap(p.car,w.car));
  }
  assert.ok(min>.1 && p.car.speed<.1 && p.sz>2);
  t.people=[];
  for (let i=0;i<300;i++) tick();
  assert.ok(p.sz< -20 && !p.pass);
});

test('the ambulance corridor wins over both a burst and a possible bypass',()=>{
  const {t,put,tick,wreck,lane}=street(8);
  const p=put(45);
  wreck();
  for (let i=0;i<108;i++) tick();
  const unit={x:1,y:0,z:30,heading:0,len:5.6,wid:2,speed:5};
  const route=[{e:lane,base:0}];
  responsePlan(t,unit,route,0,270);
  shot(t);
  for (let i=0;i<120;i++) {
    tick();
    assert.ok(p.refuge?.out && !p.pass?.moving && gap(p.car,unit)>0);
  }
  assert.ok(p.sx>2.42 && p.car.speed<.1);
  endResponse(t,unit);
  for (let i=0;i<650 && p.sz> -25;i++) tick();
  assert.ok(!p.refuge && !p.pass && p.sz< -20);
});

test('a fleeing driver brakes for a runner outside the crosswalk, then resumes',()=>{
  const {t,put,tick}=street();
  const p=put(-5,9),runner={x:p.sx,y:0,z:-21,heading:0,len:.85,wid:.85};
  t.people=[runner];
  shot(t);
  let min=Infinity;
  for (let i=0;i<100;i++) {
    tick();
    min=Math.min(min,gap(p.car,runner));
  }
  assert.ok(min>.1 && p.car.speed<.1 && p.sz>runner.z);
  t.people=[];
  for (let i=0;i<80;i++) tick();
  assert.ok(p.sz< -30 && !p.gunfire);
});

test('a moving victim coasts, the next driver waits for the real stopping point and passes',()=>{
  const {t,put,tick}=street();
  const victim=put(0,10),following=put(38,11);
  assert.ok(victim.car && following.car);
  while (pedalTrapped(victim.seed,0)) victim.seed++;
  assert.ok(t.driverHealth(victim.car,0));
  let min=Infinity,stopped=false,passed=false;
  for (let i=0;i<580;i++) {
    tick();
    assert.ok(t.cars.has(victim.car) && t.cars.has(following.car));
    min=Math.min(min,gap(victim.car,following.car));
    if (victim.car.speed<.05) stopped=true;
    if (following.pass?.moving) assert.ok(stopped);
    if (following.sz<victim.sz-24 && !following.pass) { passed=true; break; }
  }
  console.log('moving hit',{stop:victim.sz,min,passed});
  assert.ok(stopped && victim.sz< -1 && min>.2 && passed);
});

test('restoring historical health never frightens a new driver',()=>{
  const {t,put}=street();
  const changes=new RoomChanges({uid:'observer',net:{sendEvent:()=>assert.fail('echo')}});
  new RoomCars(changes,{traffic:t});
  const victim=put(0,0),witness=put(43);
  assert.ok(witness.car);
  changes.asked='peer';
  changes.receive({type:'changes',from:'peer',rows:[['driver','t:'+victim.trip,1,'peer',[0]]]});
  assert.ok(victim.wreck && victim.car.driver.dead && !victim.car.driver.gasTime);
  assert.ok(!witness.gunfire);
});

test('shot stays on its own street beside another carriageway until it crosses the median',()=>{
  const {t,put,parallel}=street(7,8);
  const driver=put(20),next=put(-15,8,parallel.twin);
  assert.ok(driver.car && next.car);
  shot(t);
  assert.ok(driver.gunfire && !next.gunfire);
  t.onGunfire({id:'across',...muzzle,end:{x:next.sx,y:1,z:next.sz},at:stamp(t.now())});
  assert.ok(next.gunfire);
});

test('the shot clock wins if an observer gets the health message first',()=>{
  function run(healthFirst) {
    const {t,put,tick}=street();
    const victim=put(0,0),witness=put(43);
    const fire=()=>t.onGunfire({id:'s',...muzzle,z:12,end,at:stamp(100)});
    const hit=()=>t.driverHealth(victim.car,0);
    if (healthFirst) { tick(.1); hit(); fire(); }
    else { fire(); tick(.1); hit(); }
    return witness.gunfire;
  }
  assert.deepEqual(run(false),run(true));
});

test('a shot from outside hearing range is threatening only if it reaches the lane ahead',()=>{
  const {t,put}=street();
  const p=put(24);
  const fire=x=>t.onGunfire({id:'cross'+x,x:-62,y:1.5,z:14,end:{x,y:1.4,z:14},at:stamp(t.now())});
  fire(-4);
  assert.ok(!p.gunfire);
  fire(4);
  assert.ok(p.gunfire?.brake);
});

test('on a wide street the driver prefers the clear side away from the shooter',()=>{
  for (const closed of [false,true]) {
    const {t,put,tick,wreck}=street(13);
    const w=wreck(),p=put(46);
    for (let i=0;i<95 && !p.footWait;i++) tick();
    const person={x:4.7,y:0,z:0,heading:0,wid:.9,len:.9};
    if (closed) t.people=[person];
    t.onGunfire({id:'side',x:-3,y:1.6,z:0,end,at:stamp(t.now())});
    assert.equal(p.gunfire.away,1);
    let side,min=Infinity;
    for (let i=0;i<540;i++) {
      tick();
      if (p.pass?.moving) side??=p.pass.side;
      min=Math.min(min,gap(p.car,w.car),closed ? gap(p.car,person) : Infinity);
      if (p.sz< -24) break;
    }
    assert.equal(side,closed ? -1 : 1);
    assert.ok(min>.2 && p.sz< -20 && !p.pass);
  }
});

test('a removed wreck does not draw the first driver out into a newly occupied opposite lane',()=>{
  const {t,put,tick,wreck}=street();
  const p=put(44),w=wreck(),home=p.sx;
  for (let i=0;i<300 && !p.pass?.moving;i++) tick();
  assert.ok(p.pass?.moving && p.pass.d<.2);
  t._detach(w);
  t.people=[{x:-1,y:0,z:0}];
  for (let i=0;i<110;i++) {
    tick();
    assert.ok(!p.pass && Math.abs(p.sx-home)<.15);
  }
  assert.ok(p.sz< -10);
});
