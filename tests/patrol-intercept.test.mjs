import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {stubVehicles} from './flow-harness.mjs';
import * as wanted from '../js/wanted.js';
import {PoliceRadio} from '../js/police-radio/dispatch.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {Traffic}=await import('../js/traffic.js');
const {Police}=await import('../js/police.js');
const {driveStep}=await import('../js/vehicles.js');
const {through}=await import('../js/patrol-drive.js');
const {pointInPolygon}=await import('../js/geo.js');

const dt=.05;
const road=p=>({t:'primary',w:8,d:1,v:50,p});
const pose=c=>[c.x,c.z,c.heading,c.speed];
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

function rig(t,roads=[road([[0,1500],[0,-2500]])]) {
  const vehicles=stubVehicles();
  const tr=new Traffic({roads,signals:[],onTileLoaded(){}},vehicles);
  const city={collide:()=>false,surfaceY:()=>({y:0,road:true}),heightAt:()=>0};
  const police=new Police({traffic:tr,vehicles,wanted,city,rnd:()=>.95,
    vitals:{down:()=>false,damage(){}}});
  let now=100,seq=0;
  police.clock=tr.clock=()=>now;
  tr._simT=now;
  tr.actors=[];
  police._recruitAt=Infinity;
  const me={x:2.1,z:0,y:0,speed:32,heading:0,kind:'octavia',len:4.6,wid:1.82,
    _lat:0,yaw:0,steer:0,mesh:{userData:{}}};
  wanted.reset();
  t.after(()=>{police.dispose();wanted.reset();});
  function step(car=me) {
    now+=dt;
    const ctx={x:car.x,z:car.z,car,police,onFoot:false,y:NaN};
    wanted.update(dt,ctx);
    police.update(dt,ctx);
  }
  function patrol(z,south=false) {
    const e=tr.edges.find(e=>e.a.z===(south?-2500:1500));
    const s=Math.abs(z-e.a.z);
    const p=tr._fixed({key:'0,0/'+(++seq),kind:'octavia',seed:25+seq,t0:now,tEnd:now+300,vK:1,
      route:[{e,base:-s,turnIn:0,turnOut:0}],startS:s,len:e.len-s,stops:[]});
    p.police=1;p.stops=null;
    tr._nomTo(p,now);
    tr._attach(p,now,tr._nomPose(p,now));
    assert.ok(tr.patrols.has(p.car));
    return p.car;
  }
  const five=()=>wanted.restore({heat:250,victims:12});
  return {police,tr,city,me,step,patrol,five};
}

test('two traffic patrols outside the search area, same and opposite headings, no dispatch',t=>{
  const {police,me,step,patrol}=rig(t);
  wanted.restore({heat:210,victims:4});
  assert.equal(wanted.stars(),4);
  me.z=850;
  for(let i=0;i<80;i++)step();
  assert.ok(wanted.searching());
  me.z=0;
  const cars=[patrol(44),patrol(-36,true)];
  const before=cars.map(pose);
  step();
  assert.deepEqual(cars.map(pose),before);
  console.log('paired sightings',cars.map(c=>[Math.round(gap(c,me)),!!c.pursuit?.sees]));
  assert.ok(cars.every(c=>c.siren && c.pursuit?.sees));
  assert.ok(wanted.seen() && !wanted.searching() && police._lastZ===0);
  for(let i=0;i<30;i++){
    const old=cars.map(pose);
    me.z-=me.speed*dt;
    step();
    cars.forEach((c,j)=>{
      assert.ok(Math.hypot(c.x-old[j][0],c.z-old[j][1])<=c.speed*dt+1e-6);
      assert.ok(Math.cos(c.heading-old[j][2])>.99);
      assert.ok(c.pursuit.sees);
    });
  }
  assert.ok(cars[1].z>before[1][1]);
  wanted.clear();
  step();
  assert.ok(!police.sees && !police.units.length && cars.every(c=>!c.siren));
});

function building(city,z) {
  const b={o:[[-5,z],[5,z],[5,z+.12],[-5,z+.12]]};
  const buildings=[b];
  city.city={chunkIndex:new Map([['0,0',{buildings}]])};
  city.buildingAt=(x,z)=>buildings.some(b=>pointInPolygon(x,z,b.o));
  return open=>{buildings.length=0;if(!open)buildings.push(b);};
}

test('a corner between samples blocks both a passing and an active patrol inside 72 m',t=>{
  const {city,police,step,me,patrol}=rig(t);
  wanted.add('kradez');
  const open=building(city,14.4);
  const c=patrol(71.9);
  step();
  assert.ok(c.ai && !police.sees);
  open(true);
  me.z=-1;
  step();
  assert.ok(c.ai && !police.sees);
  me.z=0;
  step();
  assert.ok(c.pursuit?.sees);
  open(false);
  me.z=2;
  step();
  assert.ok(!c.pursuit.sees && !police.sees);
  assert.equal(police.search.fix.z,0);
  me.x=9;
  assert.ok(gap(me,c)<72);
  step();
  assert.ok(c.pursuit.sees);
});

for (const roll of [.1999,.2]) test('only a visible successful face match calls in a new plate, roll '+roll,t=>{
  const {city,police,step,me,patrol}=rig(t);
  wanted.add('kradez');
  step();
  const open=building(city,7.45);
  const calls=[];
  let busy=true,draws=0;
  const radio=new PoliceRadio({ready:()=>true,busy:()=>busy,duck(){},release(){},
    play:parts=>calls.push(parts.map(([id])=>id))},false,()=>0);
  const car={...me,kind:'bmw',color:0x15171b,mesh:{userData:{registration:'5E3 7082'}}};
  const tick=()=>{step(car);radio.update(wanted,{car,police,onFoot:false},true);};
  patrol(18);
  police.rnd=()=>{draws++;return roll;};
  for(let i=0;i<8;i++)tick();
  assert.equal(draws,0);
  open(true);
  tick();
  assert.equal(draws,1);
  open(false);
  for(let i=0;i<65;i++)tick();
  assert.deepEqual(calls,[]);
  busy=false;
  for(let i=0;i<12;i++)tick();
  if(roll<.2) {
    assert.deepEqual(calls[0],['switched']);
    assert.deepEqual(calls[1],['alert2','bmw','black','plate','5','E','3','7','0','8','final2']);
  }
  open(true);
  for(let i=0;i<16;i++)tick();
  assert.equal(draws,1);
  assert.equal(calls.filter(a=>a.includes('switched')).length,Number(roll<.2));
  assert.equal(calls.filter(a=>a.includes('plate')).length,Number(roll<.2));
});

test('a later unrecognized car cannot inherit the queued description',t=>{
  const {police,step,me,patrol}=rig(t);
  wanted.add('kradez');
  step();
  patrol(15);
  const calls=[];
  const radio=new PoliceRadio({ready:()=>true,busy:()=>false,duck(){},release(){},
    play:parts=>calls.push(parts[0][0])});
  const tick=car=>{step(car);radio.update(wanted,{car,police,onFoot:false},true);};
  const other={...me};
  police.rnd=()=>0;
  for(let i=0;i<8;i++)tick(other);
  assert.deepEqual(calls,['switched']);
  const third={...me,kind:'bmw'};
  police.rnd=()=>.8;
  for(let i=0;i<30;i++)tick(third);
  assert.ok(police.recognition.unknown);
  assert.deepEqual(calls,['switched']);
});

test('same cabin ray before and after takeover, changed vehicle still needs a single close draw',t=>{
  const {police,city,me,step,patrol}=rig(t);
  wanted.restore({heat:200,victims:4});
  const c=patrol(44);
  const wall=(x,y,z)=>Math.abs(z-17)<.14;
  city.solidAt=wall;
  step();
  assert.ok(!police.sees && c.ai);
  city.solidAt=null;
  c.y=6;
  city.supportY=()=>6;
  step();
  assert.ok(!police.sees && c.ai);
  c.y=0;
  step();
  assert.ok(c.pursuit?.sees);
  city.solidAt=wall;
  step();
  assert.ok(!police.sees);
  city.solidAt=null;
  const other={...me};
  let draws=0;
  police.rnd=()=>{draws++;return .2;};
  step(other);
  assert.equal(draws,0);
  other.z=30;
  for(let i=0;i<10;i++)step(other);
  assert.equal(draws,1);
  assert.ok(!police.sees);
  step(me);
  assert.ok(police.sees);
});

test('lone five-star patrol closes on a 115 km/h car with the real collision solver',t=>{
  const {police,me,city,step,patrol,five}=rig(t);
  five();
  const c=patrol(19);
  step();
  assert.ok(c.pursuit);
  let nearest=Infinity,top=0,contact=null;
  for(let i=1;i<=600;i++){
    const old=pose(c);
    driveStep(me,{gas:Math.min(1,(32-me.speed)*.8),brake:0,steer:0},dt,city,police.cars);
    step();
    const speed=Math.hypot(c.x-old[0],c.z-old[1])/dt;
    top=Math.max(top,speed);
    nearest=Math.min(nearest,gap(c,me));
    assert.ok(speed<=52.01 && speed-old[3]<=8.51*dt);
    if(police.stats.contacts){contact=i*dt;break;}
  }
  console.log('straight',JSON.stringify({peakKmh:Math.round(top*3.6),minimumMetres:nearest,contact}));
  assert.ok(contact && contact<18 && nearest<6 && top>34);
});

test('a pursuit approaching from the opposite lane follows a connected loop, never the twin',t=>{
  const {police,tr}=rig(t,[road([[0,400],[0,0],[0,-100],[0,-220],[0,-900]]),
    road([[0,0],[80,0],[80,-100],[0,-100]])]);
  const search=police.search;
  search.observe({x:2,z:-145,y:0,fx:0,fz:-1,speed:24,car:{}},100);
  search.update(tr,100,9);
  const edge=tr.edges.find(e=>e.a.z===-100&&e.b.z===0&&e.a.x===0&&e.b.x===0);
  assert.ok(edge);
  const job=search.route({slot:0,mode:'rail',s:40,edge,sees:true},true);
  assert.ok(job);
  let e=edge;
  for(let i=0;i<5 && !job.offsets.has(e);i++) {
    const n=job.next.get(e);
    assert.ok(through(e,n)&&n.a===e.b);
    e=n;
  }
  assert.ok(job.offsets.has(e) && e.fdz<0);
});

test('a blocked unit yields only after an off-camera replacement is available',t=>{
  const {police,tr,me,step,five}=rig(t);
  five();
  police._recruitAt=0;
  tr.setViewer({x:0,z:0,dirX:0,dirZ:-1});
  for(let i=0;i<210;i++){me.z-=me.speed*dt;step();}
  assert.equal(police.units.length,9);
  const u=police.units.find(u=>u.slot===7);
  const old=u.car;
  tr._visible=()=>true;
  const block={x:u.x,y:u.y,z:u.z-13,len:5,wid:2,heading:0,speed:0};
  tr.cars.add(block);
  for(let i=0;i<135;i++)step();
  assert.ok(u.stuckT>4 && !u.release && old.siren);
  assert.ok(gap(block,u)>=(block.len+u.len)/2);
  tr._visible=()=>false;
  for(let i=0;i<110&&!u.release&&u.car===old;i++)step();
  assert.equal(new Set(police.units.map(p=>p.slot)).size,9);
  assert.ok(police.units.some(p=>p.slot===7&&p.car!==old));
  assert.ok(!old.siren);
});

test('late vehicle ID preserves recognition, a new generation does not',t=>{
  const {me,step,patrol,police}=rig(t);
  wanted.restore({heat:200,victims:4});
  const c=patrol(12);
  step();
  me.cid='t:0,1/7#g2';
  step();
  assert.ok(c.pursuit?.sees && !police.recognition.unknown);
  me.cid='t:0,1/7#g3';
  step();
  assert.ok(!police.sees && police.recognition.unknown);
});

test('high alert searches past 34 seconds without learning a hidden turn and still expires',t=>{
  const {me,city,police,step}=rig(t);
  wanted.restore({heat:200,victims:4});
  police._recruitAt=0;
  step();
  const report={...police.search.fix};
  me.x=600;
  city.buildingAt=(x,z)=>x>150&&x<160;
  for(let i=0;i<800;i++)step();
  assert.deepEqual(police.search.fix,report);
  assert.ok(wanted.searching() && police.units.length && !police.sees);
  for(let i=0;i<460;i++)step();
  assert.equal(wanted.stars(),0);
  assert.ok(!police.sees && !police.units.length && !police.search.fix);
});
