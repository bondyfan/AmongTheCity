import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
const { Police } = await import('../js/police.js');
const { bodyGap } = await import('../js/traffic-clearance.js');
const { driveStep } = await import('../js/vehicles.js');
const flat = {collide:()=>false, surfaceY:()=>({y:0,road:true}), heightAt:()=>0};

const east = -Math.PI / 2;
const node = (x,z) => ({x,z,out:[]});
function link(a,b,mw) {
  const len = Math.hypot(b.x-a.x,b.z-a.z);
  const dx = (b.x-a.x)/len, dz = (b.z-a.z)/len;
  const e = {a,b,len,pts:[[a.x,a.z],[b.x,b.z]],cum:[0,len],vertAng:[0,0],
    offSign:1,off0:0,road:{w:8},speed:mw ? 36 : 14,mw,
    fdx:dx,fdz:dz,ldx:dx,ldz:dz};
  a.out.push(e);
  return e;
}

// A deterministic dispatch on the chosen arm. From the first update the
// production pursuit, sight, orders, vehicle weapons and foot crew own it.
function scene({mw=0,junction=false,buildingAt,stars=4}={}) {
  const end = node(junction ? 0 : 300,0);
  const road = link(node(-300,0),end,mw);
  const edges = [road];
  if (junction) {
    end.deg = 4;
    edges.push(link(end,node(150,0)),link(end,node(0,150)),link(end,node(0,-150)));
  }
  const traffic = {edges,cars:new Set(),parkedHulls:[],
    spawnPatrol:(x,z,heading)=>({x,z,heading,len:4.6,wid:1.82,y:0,speed:0})};
  const me = {x:0,z:2,y:0,speed:0,heading:east,len:4.6,wid:1.82,
    kind:'octavia',steer:0,_lat:0,yaw:0,mesh:{userData:{}}};
  const pol = new Police({traffic,city:{buildingAt},vehicles:{remove(){}},wanted:{stars},
    rnd:()=>.4,vitals:{down:()=>false,damage(){}}});
  let now = 100;
  pol.clock = ()=>now;
  pol._t = now;
  pol._recruitAt = Infinity;
  pol._spawnRail = ()=>road;
  const awayShots = [];
  pol.gunfire.shoot = (...args)=>{
    const car = args.at(-1)?.shooter;
    if (car && car.speed*((car.x-me.x)*Math.sin(car.heading)+(car.z-me.z)*Math.cos(car.heading)) < -.01)
      awayShots.push([car.x,car.z,car.speed]);
    return 'miss';
  };
  function add(x,speed,slot=5,z=2) {
    pol._recruit(me.x,me.z,slot);
    const u = pol._pool.find(u=>!u.free && u.slot===slot);
    const pose = {x,z,speed,heading:east};
    if (slot===5) Object.assign(pose,{len:5.4,wid:2.32});
    if (slot===7) Object.assign(pose,{len:6.4,wid:3.12});
    Object.assign(u,pose,{s:x+300});
    Object.assign(u.car,pose);
    return u;
  }
  function step(dt=.05,gas) {
    now += dt;
    if (gas!=null) driveStep(me,{gas,steer:0,brake:false},dt,flat,pol.cars);
    else {
      me.x -= Math.sin(me.heading)*me.speed*dt;
      me.z -= Math.cos(me.heading)*me.speed*dt;
    }
    pol.update(dt,{...me,car:me});
  }
  return {pol,me,traffic,add,step,awayShots};
}

function physical(u,step,dt=.05) {
  const {x,z,heading,speed} = u;
  step(dt);
  const ds = Math.hypot(u.x-x,u.z-z);
  const turn = Math.abs(Math.atan2(Math.sin(u.heading-heading),Math.cos(u.heading-heading)));
  assert.ok(ds <= Math.max(Math.abs(speed),Math.abs(u.speed))*dt+1e-6,'jump');
  assert.ok(Math.abs(speed-u.speed) <= 15*dt+1e-6,'speed '+speed+' to '+u.speed);
  assert.ok(turn <= ds*Math.tan(.62)/(.6*u.len)+1e-6,'turned in place');
  assert.ok(turn*Math.abs(u.speed) <= 5.41*dt,'lateral grip');
}

test('late stop in the opposite lane: brake through a miss and recover, no departing shots',()=>{
  const {add,step,me,awayShots,pol} = scene();
  me.z = -2; me.heading = -east;
  const u = add(-5,30);
  let far = 0, reversed = false;
  for (let i=0;i<240 && u.mode!=='parked';i++) {
    physical(u,step);
    far = Math.max(far,u.x);
    reversed ||= u.speed<0;
  }
  assert.equal(awayShots.length,0,JSON.stringify({far,shots:awayShots,x:u.x,mode:u.mode}));
  assert.ok(far>15 && far<30 && reversed && u.x>6 && u.x<16,JSON.stringify({far,x:u.x}));
  assert.equal(u.mode,'parked');
  assert.equal(pol.officers.out.length,2);
});

test('high-speed approach on the motorway preserves bumper space and both officers dismount',()=>{
  const {add,step,pol} = scene({mw:1});
  const u = add(-96,34);
  for (let i=0;i<190 && u.mode!=='parked';i++) {
    physical(u,step,i%2 ? .083 : .033);
    assert.ok(u.x < -6,'passed the safe gap at '+u.x);
  }
  assert.ok(u.x > -14);
  assert.equal(u.mode,'parked');
  assert.equal(pol.officers.out.length,2);
});

test('do not pass a stopped target on a side arm and dismount down the next street',()=>{
  const {add,step,me} = scene({junction:true});
  me.z = 13;
  const u = add(-59,18);
  for (let i=0;i<210 && u.mode!=='parked';i++) physical(u,step);
  assert.equal(u.mode,'parked');
  const d = Math.hypot(u.x-me.x,u.z-me.z);
  assert.ok(d<18 && d>5 && (u.x < -6 || u.z>6),JSON.stringify({d,x:u.x,z:u.z}));
});

test('stationary obstacle before the driver leaves space at the doors',()=>{
  const {traffic,add,step,pol} = scene();
  const parked = {x:-10,z:2,y:0,len:5,wid:2,heading:east};
  traffic.parkedHulls.push(parked);
  const u = add(-55,18);
  for (let i=0;i<200 && u.mode!=='parked';i++) physical(u,step);
  assert.ok(u.x<-16 && u.x>-24,'stopped at '+u.x);
  assert.equal(pol.officers.out.length,2);
});

test('two reinforcements queue without contact or circling the stopped car',()=>{
  const {add,step,pol} = scene();
  const a = add(-47,17,0), b = add(-68,21);
  for (let i=0;i<230;i++) {
    physical(b,step);
    const gap = bodyGap(a.x,a.z,a.heading,a.len,a.wid,b.x,b.z,b.heading,b.len,b.wid);
    assert.ok(gap>.8,'gap '+gap);
  }
  assert.ok(a.x < -6 && b.x > -25 && b.x < a.x);
  assert.equal(pol.stats.deploys,2);
  assert.equal(pol.officers.out.length,4);
});

test('a short pause followed by a rolling restart cancels the stop before dismount',()=>{
  const {me,add,step,pol} = scene();
  const u = add(-10,4);
  me.speed = 14;
  for (let i=0;i<8;i++) step();
  me.speed = 0;
  for (let i=0;i<10;i++) physical(u,step);
  assert.equal(u.sub,'stop');
  const start = u.x;
  me.speed = 4;
  for (let i=0;i<30;i++) physical(u,step);
  assert.ok(u.x>start+2 && u.speed>2);
  assert.equal(pol.stats.deploys,0);
  assert.notEqual(u.sub,'stop');
});

test('both officers board after a restart and the same military car resumes pursuit',()=>{
  const {me,add,step,pol} = scene();
  const u = add(-38,16);
  for (let i=0;i<180;i++) step();
  const car = u.car, at = u.x;
  assert.equal(u.mode,'parked');
  assert.equal(pol.officers.out.length,2);
  me.speed = 5;
  for (let i=0;i<250 && u.x<at+4;i++) {
    physical(u,step);
    if (!pol.officers.allIn(u)) assert.equal(u.x,at);
  }
  assert.equal(u.car,car);
  assert.ok(u.x>at+3 && u.speed>2 && !u.release);
  assert.equal(pol.officers.out.length,0);
});

test('no unloading through a building or on another deck',()=>{
  for (const deck of [true,false]) {
    const {me,add,step,pol} = scene({buildingAt:(x,z)=>!deck && z<-1 && z>-4});
    if (deck) me.y = 7;
    else me.z = -7;
    const u = add(-24,10);
    for (let i=0;i<80;i++) step();
    assert.equal(pol.stats.deploys,0);
    assert.equal(pol.stats.passengerShots,0);
    assert.ok(u.x>0);
  }
});

test('a rear obstacle blocks recovery, the crew stays on the near side of it',()=>{
  const {me,add,step,traffic,pol} = scene();
  me.z = -2;
  const u = add(23,0);
  const b = {x:15,z:2,y:0,len:5,wid:2,heading:east};
  traffic.parkedHulls.push(b);
  for (let i=0;i<100 && u.mode!=='parked';i++) physical(u,step);
  assert.ok(u.x > 21 && u.speed===0);
  assert.equal(pol.officers.out.length,2);
});

test('the tank keeps its crew and stand-off, without firing as it moves away',()=>{
  const {add,step,pol,awayShots} = scene({stars:5});
  const u = add(-58,20,7);
  for (let i=0;i<170;i++) step();
  assert.ok(u.x < -18 && u.x > -21 && u.speed===0);
  assert.ok(pol.stats.cannonShots>0);
  assert.equal(pol.stats.deploys,0);
  assert.equal(awayShots.length,0);
});

test('normal moving pursuit stays active, passenger can fire while closing',()=>{
  const {add,step,pol,me} = scene();
  const u = add(-32,15);
  me.speed=13;
  for (let i=0;i<95;i++) {
    physical(u,step);
    assert.ok(u.speed>5);
  }
  assert.equal(pol.stats.deploys,0);
  assert.ok(pol.stats.passengerShots>0);
});

test('crew uses separate doors on the open side when the pavement is blocked',()=>{
  const wall = (x,z)=>z<.7 && x>-18;
  const {add,step,pol,me} = scene({buildingAt:wall});
  const u = add(-56,18);
  for (let i=0;i<180 && u.mode!=='parked';i++) physical(u,step);
  const crew = pol.officers.out;
  assert.equal(crew.length,2);
  assert.ok(crew.every(r=>!wall(r.x,r.z) && r.z>u.z+u.wid/2));
  assert.ok(Math.hypot(crew[0].x-crew[1].x,crew[0].z-crew[1].z)>1);
  me.speed=12;
  for (let i=0;i<170 && u.mode==='parked';i++) step();
  assert.ok(pol.officers.allIn(u) && u.mode!=='parked');
});

test('a tank already passing a stopped driver brakes with the cannon silent while departing',()=>{
  const {add,step,pol,awayShots} = scene({stars:5});
  const u = add(13,16,7);
  for (let i=0;i<110;i++) physical(u,step);
  assert.equal(awayShots.length,0);
  assert.ok(u.x>13 && u.x<24 && u.speed===0);
  assert.ok(pol.stats.cannonShots>0);
});

test('a flanking army unit follows the actual side street once the suspect has stopped',()=>{
  const {me,add,step,pol} = scene({junction:true});
  me.z=28;
  add(-178,5,0);
  add(-134,5,2);
  const u = add(-65,16);
  for (let i=0;i<260 && u.mode!=='parked';i++) physical(u,step);
  assert.equal(u.role,2);
  assert.ok(u.z>16 && u.z<23 && Math.abs(u.x)<3);
  assert.ok(Math.cos(u.heading)<-.94);
  assert.equal(pol.officers.out.filter(r=>r.unit===u).length,2);
});

test('a narrow opening fits the vehicle but requires an earlier stop to open the doors',()=>{
  const wall = (x,z)=>x>-13 && (z<.7 || z>3.5);
  const {add,step,pol} = scene({buildingAt:wall});
  const u = add(-55,18);
  for (let i=0;i<180 && u.mode!=='parked';i++) physical(u,step);
  assert.ok(u.x<-13 && u.x>-18);
  assert.equal(pol.officers.out.length,2);
  assert.ok(pol.officers.out.every(r=>!wall(r.x,r.z)));
});

// A warned driver has to be able to brake with the normal car solver live.
// Measure bumper clearance every frame, including the first one after slowing.
for (const stars of [2,3]) {
  for (const [speed,tail,start,mw,brakeAt] of [[15,19,-19,0,2],[34,42,-55,1,2],[15,19,-19,0,8.5]]) {
    test(stars+' stars: brake after '+brakeAt+' s from '+speed+' m/s to arrest without being pushed by either patrol',()=>{
      const {pol,me,add,step} = scene({stars,mw});
      const lead = add(start,tail,0), partner = add(start-35,tail,stars===3?2:1);
      const orders = [];
      pol.orders.say = (line,cue)=>{ orders.push(cue); };
      let arrested = false;
      pol.officers.onArrest = ()=>{arrested=true;};
      me.speed = speed;
      pol._sync();
      let min = Infinity, elapsed = 0;
      for (let i=0;i<750 && !arrested;i++) {
        const dt = i%2 ? .05 : 1/60;
        step(dt,elapsed<brakeAt ? Math.min(1,(speed-me.speed)*.5) : -1);
        elapsed += dt;
        assert.equal(pol.P.giveSpace,true);
        for (const u of [lead,partner]) {
          min = Math.min(min,bodyGap(u.x,u.z,u.heading,u.len,u.wid,me.x,me.z,me.heading,me.len,me.wid));
          assert.ok(!['pit','pitAlign','ram','block'].includes(u.sub));
          assert.ok(!u.car._rammedT);
        }
      }
      assert.ok(min>2,'minimum bumper gap '+min);
      assert.equal(pol.stats.ramTries+pol.stats.pitTries+pol.stats.contacts,0);
      assert.equal(pol.stats.passengerShots,0);
      assert.ok(orders.length && arrested);
      if (brakeAt>8) assert.equal(orders.length,2);
      assert.equal(lead.mode,'parked');
    });
  }
}

test('a withdrawing military car still leaves room to surrender when the heat drops',()=>{
  const {me,pol,add,step}=scene({stars:4});
  me.speed=15;
  const u=add(-21,19,5);
  add(-60,14,0);
  step();
  pol.wanted.stars=3;
  for (let i=0;i<80;i++) {
    step(.05,i<30 ? 0 : -1);
    assert.ok(pol.P.giveSpace && u.release);
    assert.ok(u.x<me.x-6 && !u.car._rammedT);
  }
});

test('the first warning cancels live ram, PIT and block decisions before steering or contact bonuses',()=>{
  for (const sub of ['ram','pitAlign','pit','block']) {
    const {pol,me,add,step} = scene({stars:4});
    me.speed=14;
    const u = add(-14,17,0);
    step();
    Object.assign(u,{mode:'free',sub,subAt:pol._t-1.5,contactAt:-1e9});
    if (sub==='pit') u.car._rammedT=2.5;
    pol.wanted.stars=3;
    step();
    assert.equal(pol.P.giveSpace,true);
    assert.equal(me.yaw,0);
    assert.equal(pol.stats.rams+pol.stats.pits+pol.stats.ramTries+pol.stats.pitTries,0);
    assert.equal(u.mode,'rail');
    assert.ok(u.speed<17);
  }
});

test('a patrol beside the rear wheel waits for space before merging back into the lane',()=>{
  for (const gas of [0,-1]) {
    const {me,pol,add,step}=scene({stars:3});
    me.speed=15;
    const u=add(-1.5,15,0,4.4);
    Object.assign(u,{mode:'free',sub:'pitAlign',subAt:pol._t-1.5});
    pol._sync();
    for (let i=0;i<60;i++) {
      step(.05,gas);
      assert.ok(pol.P.giveSpace && !u.car._rammedT);
      assert.ok(bodyGap(u.x,u.z,u.heading,u.len,u.wid,me.x,me.z,me.heading,me.len,me.wid)>.3);
    }
    if (!gas) assert.ok(u.mode==='rail' && u.x<me.x-6);
  }
});

test('three stars: an oncoming reinforcement stays in its own lane while the driver responds',()=>{
  const {me,pol,traffic,add,step} = scene({stars:3});
  const e=traffic.edges[0];
  const reverse=link(e.b,e.a,0);
  e.twin=reverse; reverse.twin=e;
  traffic.edges.push(reverse);
  me.speed=14;
  add(-85,12,0); add(-120,14,2);
  const u = add(60,17,3,-2);
  Object.assign(u,{edge:reverse,s:240,heading:-east});
  u.car.heading=-east;
  for (let i=0;i<60;i++) {
    step(.05,0);
    assert.equal(pol.P.giveSpace,true);
    assert.ok(u.z < -1.6 && u.speed>8,'crossed the road or stopped in a clear lane');
    assert.notEqual(u.sub,'block');
  }
  assert.ok(u.x<me.x && pol.stats.contacts===0);
});

test('the warning and the driving restriction survive a change from two to three stars',()=>{
  const {me,pol,add,step}=scene({stars:2});
  const u=add(-20,17,0);
  me.speed=15;
  for(let i=0;i<75;i++){
    if(i===20) pol.wanted.stars=3;
    step(.04);
    assert.ok(pol.P.giveSpace && u.mode==='rail');
  }
  pol.wanted.stars=4;
  step();
  assert.ok(!pol.P.giveSpace);
  assert.equal(u.mode,'free');
});
