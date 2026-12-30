import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { stubVehicles } from './flow-harness.mjs';
import { bodyGap } from '../js/traffic-clearance.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Traffic }=await import('../js/traffic.js');
const { kindOf }=await import('../js/vehicles.js');
const dt=.05;
const gap=(a,b)=>bodyGap(a.x,a.z,a.heading,a.len,a.wid,b.x,b.z,b.heading??0,b.len??1.1,b.wid??1.1);

function fixture({width=7,kind='octavia',other='octavia',offset=0,swap=false,far=false,stops=[]}={}) {
  const vehicles=stubVehicles(), add=vehicles.add;
  vehicles.add=function(kind,...args) {
    const {len,wid}=kindOf(kind);
    return Object.assign(add.call(this,kind,...args),{len,wid});
  };
  const road={t:'residential',d:1,w:width,v:40,p:[[0,300],[0,-300]]};
  const t=new Traffic({roads:[road],signals:[]},vehicles);
  let now=100;
  t.clock=()=>now;
  t._simT=now;
  t.actors=[];
  t.maxCars=0;
  t._scanT=Infinity;
  function put(key,sign,kind,d,shift,stops=[]) {
    const e=t.edges.find(e=>e.fdz===-sign);
    const startS=300-d;
    const p=t._fixed({key,seed:42,kind,t0:now,tEnd:now+200,vK:1,
      route:[{e,base:-startS,turnIn:0,turnOut:0}],startS,len:e.len-startS,stops});
    if (!stops.length) p.stops=null;
    t._nomTo(p,now);
    p.nwait=1; // admit as stationary, including the tail of a standing queue
    t._attach(p,now,t._nomPose(p,now));
    p.nwait=0;
    assert.ok(p.car,key);
    // Initial condition only. Both drivers have strayed towards the
    // middle and are still facing along their own scheduled routes.
    if (shift!=null) p.body.x=p.sx=p.px=p.car.x=sign*shift;
    p.car.speed=p.body.speed=0;
    return p;
  }
  const a=put('a',1,other,kindOf(other).len/2+.18,offset);
  const b=put('b',-1,kind,kindOf(kind).len/2+.18,offset,stops);
  if (swap) { t.cars.delete(a.car); t.cars.add(a.car); }
  const cars=[a,b], reversed=new Set();
  let min=Infinity, peak=0;
  function tick(n=1) {
    for(let i=0;i<n;i++) {
      now+=dt;
      t.update(dt,{x:far ? 205 : 10,y:0,z:0},null);
      for (const [j,p] of cars.entries()) {
        assert.ok(p.car && t.cars.has(p.car));
        const c=p.body;
        if (c.speed<-.01) reversed.add(p.fixed.key);
        assert.ok(Math.hypot(p.sx-p.px,p.sz-p.pz)<1.25);
        assert.equal(p.car.mesh.position.z,p.car.z);
        assert.equal(c.z,p.sz);
        if (p.meet) peak=Math.max(peak,Math.abs(c.x)+(c.wid+Math.abs(Math.sin(c.heading))*c.len)/2);
        for(const other of cars.slice(j+1)) min=Math.min(min,gap(c,other.body));
      }
    }
  }
  return {a,b,t,tick,reversed,
    follow(sign,d) { const p=put('tail'+cars.length,sign,'octavia',d); cars.push(p); return p; },
    report:()=>({min,peak,cars:cars.map(p=>[p.key,p.sx,p.sz,p.sh,p.body.speed,p.noseTime,p.meet?.left,p.sR])})};
}

for (const swap of [false,true]) test('nose to nose, equal seeds, order '+swap,()=>{
  const {tick,a,b,reversed,report}=fixture({swap,far:swap});
  tick(24);
  assert.equal(reversed.size,0);
  tick(480);
  assert.deepEqual([...reversed],['a'],JSON.stringify(report()));
  assert.ok(a.sR>20 && b.sR>20 && !a.meet && !b.meet,JSON.stringify(report()));
  assert.ok(report().min>.08 && report().peak<3.5);
});

test('a bus passes, then the car and queue leave',()=>{
  const {tick,a,b,follow,reversed,report}=fixture({kind:'bus'});
  const c=follow(-1,21),d=follow(-1,42);
  tick(760);
  assert.deepEqual([...reversed],['a'],JSON.stringify(report()));
  assert.ok(a.sR>25 && b.sR>25 && c.sR>40 && d.sR>60,JSON.stringify(report()));
  assert.ok(report().min>.08 && report().peak<3.5);
});

test('if the preferred rear is occupied the other driver yields',()=>{
  const {tick,t,a,b,reversed,report}=fixture();
  const wall={x:.9,y:0,z:7.8,heading:0,len:4.7,wid:1.9};
  t.parkedHulls=[wall];
  for(let i=0;i<500;i++) {
    tick();
    assert.ok(gap(a.body,wall)>.15 && gap(b.body,wall)>.15);
  }
  assert.deepEqual([...reversed],['b'],JSON.stringify(report()));
  assert.ok(a.sR>10 && b.sR>10,JSON.stringify(report()));
});

test('both rears occupied by a player and a pedestrian, retry after they leave',()=>{
  const {tick,t,a,b,reversed,report}=fixture();
  t.people=[{x:0,z:6,y:0}];
  t.actors=[{x:0,z:-6,y:0,footId:'player'}];
  tick(180);
  assert.equal(reversed.size,0);
  assert.ok(!a.meet && !b.meet);
  t.people[0].y=5; // a pedestrian on a separate level
  t.actors=[];
  tick(500);
  assert.ok(a.sR>10 && b.sR>10,JSON.stringify(report()));
});

test('a late pedestrian pauses a reverse and the same manoeuvre resumes',()=>{
  const {tick,t,a,b,reversed,report}=fixture();
  for(let i=0;i<120 && a.body.speed>=-.6;i++) tick();
  assert.ok(a.meet && a.body.speed<-.5,JSON.stringify(report()));
  const pedestrian={x:1,z:a.sz+a.body.len/2+1.35,y:0};
  t.people=[pedestrian];
  tick(60);
  assert.ok(gap(a.body,pedestrian)>.19 && !a.body.speed,JSON.stringify(report()));
  const left=a.meet.left;
  tick(40);
  assert.equal(left,a.meet.left);
  t.people=[];
  tick(500);
  assert.deepEqual([...reversed],['a']);
  assert.ok(a.sR>10 && b.sR>10,JSON.stringify(report()));
});

test('a red light is not a mutual blockage, retry only after green',()=>{
  const {tick,a,b,reversed,report}=fixture();
  // The actual schedule sees red at 100 s and green at 110 s.
  Object.assign(b.edge,{sig:{off:15},sigPh:0,sigStop:b.na+.35});
  tick(180);
  assert.equal(reversed.size,0);
  assert.ok(b.nwait>0 && !a.meet && !b.meet && b.sR<.35,JSON.stringify(report()));
  tick(540);
  assert.ok(a.sR>10 && b.sR>10,JSON.stringify(report()));
});

test('a real bottleneck narrower than two bodies never authorises a reverse',()=>{
  const {tick,a,b,reversed,report}=fixture({width:3.5});
  tick(500);
  assert.ok(!a.meet && !b.meet && !reversed.size && report().min>.08,JSON.stringify(report()));
});

test('two full-length buses can pass on a wide road',()=>{
  const {tick,a,b,reversed,report}=fixture({kind:'bus',other:'bus',width:8.5});
  tick(880);
  assert.deepEqual([...reversed],['a'],JSON.stringify(report()));
  assert.ok(a.sR>10 && b.sR>10 && report().peak<4.25,JSON.stringify(report()));
});

test('a bus at a scheduled stop stays put until the doors close',()=>{
  const {tick,a,b,reversed,report}=fixture({kind:'bus',stops:[{arc:.3,dwell:8}]});
  tick(95);
  assert.ok(!a.meet && !b.meet && b.atStop===0 && !reversed.size,JSON.stringify(report()));
  tick(820);
  assert.ok(a.sR>10 && b.sR>10 && b.stand===1,JSON.stringify(report()));
});

test('a car arriving behind each side leaves enough space to manoeuvre',()=>{
  const {tick,a,b,follow,report}=fixture({width:6.5});
  const c=follow(-1,15),d=follow(1,15);
  tick(720);
  assert.ok(a.sR>20 && b.sR>20 && c.sR>35 && d.sR>35,JSON.stringify(report()));
  assert.ok(report().min>.08 && report().peak<3.25);
});

test('a short correction fits on a narrower road',()=>{
  const {tick,a,b,reversed,report}=fixture({width:5.2,offset:.77});
  tick(510);
  assert.ok(a.sR>10 && b.sR>10 && reversed.size===1,JSON.stringify(report()));
  assert.ok(report().min>.08 && report().peak<2.6);
});

test('two existing queues, the nearest follower makes room once',()=>{
  const {tick,a,b,follow,report,reversed}=fixture();
  const c=follow(-1,9.8),d=follow(1,9.8);
  tick(810);
  assert.deepEqual([...reversed],['tail3','a'],JSON.stringify(report()));
  assert.ok(a.sR>20 && b.sR>20 && c.sR>35 && d.sR>35,JSON.stringify(report()));
  assert.ok(report().min>.08 && report().peak<3.5);
});

test('a player vehicle entering the passing line stops progress until clear',()=>{
  const {tick,a,b,t,report}=fixture();
  for(let i=0;i<240 && (!a.meet || a.meet.left>.01);i++) tick();
  assert.ok(a.meet && a.meet.left<.01);
  const player={x:-1.6,y:0,z:2,passId:'me',heading:Math.PI,len:3.8,wid:1.75};
  t.actors=[player];
  tick(120);
  assert.ok(a.meet && !b.body.speed && gap(b.body,player)>.15,JSON.stringify(report()));
  t.actors=[];
  tick(400);
  assert.ok(a.sR>10 && b.sR>10 && !a.meet,JSON.stringify(report()));
});

test('driver removed during a reverse releases the other immediately',()=>{
  const {tick,a,b,t}=fixture();
  for(let i=0;i<160 && a.body.speed>=-.6;i++) tick();
  assert.ok(a.meet);
  t.steal(b.car);
  assert.ok(!a.meet && !b.meet);
});

test('no reversal into another car, even when both queues could otherwise help',()=>{
  const {tick,t,a,b,follow,reversed,report}=fixture();
  const c=follow(-1,9.8),d=follow(1,9.8);
  t.parkedHulls=[{x:1.9,z:15.5,heading:0,len:5,wid:2,y:0},
    {x:-1.9,z:-15.5,heading:0,len:5,wid:2,y:0}];
  tick(250);
  assert.ok(!a.meet && !b.meet && !reversed.size && report().min>.08,JSON.stringify(report()));
  t.parkedHulls=[];
  tick(820);
  assert.ok(a.sR>10 && b.sR>10 && c.sR>15 && d.sR>15,JSON.stringify(report()));
});

test('both turn paths are checked before either driver commits',()=>{
  const {tick,t,a,b,reversed,report}=fixture();
  // Clear directly behind both cars. Block only their swept outer corners.
  t.world={buildingHitAt:(x,y,z)=>Math.abs(z)>6 && Math.abs(x)>1.95};
  tick(160);
  assert.ok(!reversed.size && !a.meet && !b.meet,JSON.stringify(report()));
  t.world=null;
  tick(560);
  assert.ok(a.sR>15 && b.sR>15,JSON.stringify(report()));
});
