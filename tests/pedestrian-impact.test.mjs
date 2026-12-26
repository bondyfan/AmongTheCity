import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { carBlow } from '../js/npc-impact.js';
import { hullContains } from '../js/carhull.js';
import { stepAside } from '../js/pedestrian-impact.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Group, Vector3 } = await import('three');
const { Pedestrians } = await import('../js/pedestrians.js');
const { makeHuman } = await import('../js/characters/human.js');
const { installDummies } = await import('../js/characters/dummy.js');
const [man] = installDummies();

function scene(t, {x=0, z=0, v=0, facing=0, grade=0, rig=false, ...vehicle}={}) {
  const heightAt=(x,z)=>214-z*grade;
  const car={x:0,z:2.6,y:214,len:4.5,wid:1.8,speed:12,heading:0,...vehicle};
  const cit=rig ? makeHuman(man,{}, {near:true,seed:.35}) : {group:new Group()};
  t.after(()=>cit.dispose?.());
  const mesh=cit.group;
  mesh.scale.setScalar(.9);
  mesh.position.set(x,heightAt(x,z),z);
  mesh.rotation.y=facing;
  if (v) cit.walk?.(1,1,0,v);
  cit.pose?.();
  const p={mesh,cit,x,z,y:0,heading:facing,free:1,hitCd:0,lieY:0,pose:v ? 0 : 1,
    state:'walk',hp:100,dead:false,speed:v,ragdollPose(){},standPose(){},animate(){}};
  const hits=[], deaths=[], decals=[];
  const sys=Object.assign(Object.create(Pedestrians.prototype),{
    playerCar:car,cars:[car],peds:[p],terrain:{heightAt},world:{footing:{heightAt}},
    onPedHit(...args){ hits.push(args); }, onPedKilled(p){ deaths.push(p); },
    _spawnBlood(...args){ decals.push(args); }, panic(){},
  });
  function tick(dt) {
    const {vx,vz}=carBlow(car);
    car.x+=vx*dt; car.z+=vz*dt;
    car.y=heightAt(car.x,car.z);
    sys._hitPass(dt);
    if (p.hitCd>0) p.hitCd-=dt;
    if (p.state==='rag') sys._ragStep(p,dt);
    else if (p.state==='walk') {
      p.x=x; p.z=z;
      if (p.sidestep) stepAside(p,dt,sys);
    }
  }
  return {sys,p,car,hits,deaths,decals,tick,heightAt};
}

test('creeping and brushing let the walker step clear and return without a launch',t=>{
  for (const speed of [.5,1.5,2,2.95]) {
    const {p,car,tick,hits,deaths,decals}=scene(t,{speed});
    const schedule=p.sch={body:p};
    let side=0;
    for (let i=0;i<60*(8/speed+2);i++) {
      const {x,z}=p;
      tick(1/60);
      assert.equal(p.state,'walk');
      assert.ok(Math.hypot(p.x-x,p.z-z)<.11);
      assert.ok(!hullContains(car,p.x,p.z,.34));
      side=Math.max(side,Math.abs(p.x));
    }
    assert.ok(side>1.2 && side<1.6);
    assert.ok(Math.hypot(p.x,p.z)<.01);
    assert.equal(p.sidestep,null);
    assert.equal(p.sch,schedule);
    assert.equal(p.hp,100);
    assert.equal(hits.length,speed<=1.5 ? 0 : 1);
    assert.equal(deaths.length+decals.length,0);
  }
});

test('passing, departing, speed-matched and elevated vehicles do not hit',t=>{
  for (const options of [{x:1.12,z:2.6}, {z:5.1}, {speed:-12},
    {v:4,speed:4}, {y:220}, {speed:0}, {x:1.26}]) {
    const {sys,p,hits}=scene(t,options);
    sys._hitPass(1/60);
    assert.equal(hits.length,0,JSON.stringify(options));
    assert.equal(p.state,'walk');
  }
});

test('a group walker stays beside a braking car without accumulating the offset',t=>{
  const {p,sys,car,hits}=scene(t,{speed:2.4});
  const r={p:[[0,5,0,-1,0],[0,-5,0,-1,0]],_pedCum:[0,10]};
  const flow={steps:[{r}],pass:.3,span:10,offset:0};
  const schedule={flow,span:10,speed:1.3,body:p};
  Object.assign(p,{sch:schedule,free:0,gy:null,rArc:5,rush:0,rushT:0,stepT:0,
    stride:{at:1,speed:0,metres:0}});
  Object.assign(sys,{now:()=>1,_sweep(){},_scanCells(){},crossers:[],_blood:[],
    batches:{begin(){},draw(){},end(){}},
    _arcAt:()=>({arc:5,sign:1,v:0,kind:0,walked:5})});
  for (let i=0;i<360;i++) {
    if (i===16) car.speed=0;
    if (i===120) car.speed=2.4;
    car.z-=car.speed/60;
    const {x,z}=p;
    sys.update(1/60,{x:0,z:0});
    assert.ok(Math.hypot(p.x-x,p.z-z)<.11);
    assert.ok(Math.abs(p.x)<1.5);
    assert.equal(p.x,p.mesh.position.x);
    assert.ok(!hullContains(car,p.x,p.z,.34));
    if(i===110) assert.ok(Math.abs(p.x)>1.2);
  }
  assert.equal(p.sch,schedule);
  assert.equal(hits.length,1);
  assert.ok(Math.hypot(p.x,p.z)<.01);
});

test('round corners deflect to opposite sides, a shallow clip is survivable',t=>{
  for (const side of [-1,1]) {
    const {p,hits,tick,car}=scene(t,{x:side*1.19});
    for (let i=0;i<6;i++) tick(1/60);
    assert.equal(hits.length,1);
    assert.equal(hits[0].length,2);
    assert.equal(hits[0][0],p);
    assert.equal(p.by,car);
    assert.equal(p.state,'rag');
    assert.equal(p.dead,false);
    assert.ok(hits[0][1]>3 && hits[0][1]<6);
    assert.ok(p.vx*side>Math.abs(p.vz));
    assert.ok(p.vz<0);
  }
});

test('rear, rotated nose and sliding door use the incoming surface velocity',t=>{
  for (const [options,axis,sign] of [
    [{z:5.1,speed:-9},'vz',1],
    [{x:-2.5,z:2.6,heading:Math.PI/2},'vx',-1],
    [{x:1.17,z:2.6,speed:0,_lat:10},'vx',1],
    [{x:-1.17,z:2.6,speed:0,_lat:-10,vGround:10},'vx',-1],
  ]) {
    const {sys,p,hits}=scene(t,options);
    sys._hitPass(1/60);
    assert.equal(hits.length,1);
    assert.ok(p[axis]*sign>7);
    if (options.heading) assert.ok(p.vy>1 && p.vy<2);
    else assert.ok(p.vy<1);
  }
  const {sys,p,hits}=scene(t,{x:1.17,z:2.6,speed:25,_lat:4});
  sys._hitPass(1/60);
  assert.equal(hits[0][1],4);
  assert.equal(p.dead,false);
  assert.ok(p.vx>3 && Math.abs(p.vz)<1.1);
});

test('a fast car cannot skip the whole walker in a long frame',t=>{
  const {sys,car,hits,p}=scene(t,{speed:85});
  car.z=-3.2;
  sys._hitPass(.08);
  assert.equal(hits.length,1);
  assert.equal(hits[0][1],85);
  assert.ok(Math.hypot(p.vx,p.vz)<15 && p.vy<3);
  assert.equal(p.dead,true);
});

test('a late contact only spends the remaining fraction of this tick falling',t=>{
  const {sys,car,p}=scene(t,{speed:10});
  car.z=2.55;
  sys._hitPass(.05);
  sys._ragStep(p,.05);
  assert.ok(-p.z>.02 && -p.z<.04);
});

test('a survivor waits for space to stand and recovers when the vehicle leaves',t=>{
  const {p,car,sys,hits}=scene(t,{speed:5});
  sys._hitPass(1/60);
  for (let i=0;i<100;i++) {
    car.z=p.z+2.35;
    sys._hitPass(1/60);
    sys._ragStep(p,1/60);
  }
  assert.equal(p.state,'down');
  p.downT=.01;
  car.speed=0;
  sys._ragStep(p,.05);
  assert.equal(p.state,'down');
  sys.cars=[];
  sys.playerCar=null;
  p.steps=[{base:0,len:10,dir:1,off:0,r:{p:[[0,0],[0,-10]]}}];
  p.fSpan=10;
  sys._hitPass(.05);
  sys._ragStep(p,.05);
  assert.equal(p.state,'walk');
  assert.equal(p.contactCars,null);
  assert.equal(hits.length,1);
});

test('persistent overlap is one event, separation permits a grounded second hit',t=>{
  const {sys,p,car,hits,deaths,decals}=scene(t);
  sys._hitPass(1/60);
  assert.equal(deaths.length,1);
  for (let i=0;i<180;i++) {
    car.z=p.z+2.35;
    p.hitCd-=1/60;
    sys._hitPass(1/60);
    sys._ragStep(p,1/60);
  }
  assert.equal(p.state,'dead');
  assert.equal(hits.length,1);
  const rest=p.mesh.quaternion.clone();
  car.speed=0;
  sys._hitPass();
  car.speed=12;
  sys._hitPass();
  assert.equal(hits.length,1);
  car.z=p.z+10;
  sys._hitPass();
  car.z=p.z+2.75;
  sys._hitPass();
  assert.equal(hits.length,2);
  assert.equal(deaths.length,1);
  assert.equal(p.vy,0);
  assert.ok(Math.hypot(p.vx,p.vz)<5);
  sys._ragStep(p,.05);
  assert.ok(p.mesh.quaternion.angleTo(rest)<.00001);
  assert.equal(decals.length,0);
});

function fall(t,{hz=60,...opts}) {
  const {p,tick,hits,decals,heightAt}=scene(t,{rig:true,...opts});
  let peak=0,wrap=0,landing=null,maxStep=0,prev=p.cit.joints();
  let time=0;
  for (;time<5;time+=1/hz) {
    tick(1/hz);
    const j=p.cit.joints();
    const y=a=>a.y-heightAt(a.x,a.z);
    for (const a of [j.head,j.hips,j.chest,j.footL,j.footR]) {
      assert.ok(Number.isFinite(a.x+a.z) && y(a)>-.025 && y(a)<2.4);
    }
    maxStep=Math.max(maxStep,j.head.distanceTo(prev.head)*hz);
    peak=Math.max(peak,y(j.hips));
    wrap=Math.max(wrap,j.head.z-j.hips.z);
    if (landing==null && y(j.hips)<.21) landing=-p.z;
    prev=j;
    if (p.state==='down' || p.state==='dead') break;
  }
  assert.ok(time<4.2);
  assert.equal(hits.length,1);
  assert.equal(decals.length,0);
  assert.ok(maxStep<19);
  assert.ok(landing>0 && -p.z>landing+.04);
  const hips=prev.hips.y-heightAt(p.x,p.z);
  const head=prev.head.y-heightAt(prev.head.x,prev.head.z);
  assert.ok(hips>.095 && hips<.24 && head>.055 && head<.45);
  return {peak,wrap,travel:-p.z,state:p.state};
}

test('skinned hips lead the torso, roll off the bonnet and slide to rest on both grades',t=>{
  const slow=fall(t,{speed:5});
  assert.equal(slow.state,'down');
  assert.ok(slow.peak<1.18);
  const fast=fall(t,{speed:16});
  assert.equal(fast.state,'dead');
  assert.ok(fast.peak>slow.peak && fast.peak<1.85);
  assert.ok(fast.travel>slow.travel+2 && fast.wrap>.35);
  for (const grade of [-.08,.08]) fall(t,{speed:16,grade});
});

test('the moving skeleton stays bounded from 20 to 120 Hz',t=>{
  const runs=[20,30,60,120].map(hz=>fall(t,{speed:16,v:1.4,facing:Math.PI/2,hz}));
  const distances=runs.map(r=>r.travel);
  assert.ok(Math.max(...distances)-Math.min(...distances)<.85);
});

test('the fallback falls continuously with its feet swept ahead and remains on the road',t=>{
  const distances=[];
  for (const hz of [20,60,120]) {
    const {p,tick,heightAt}=scene(t,{speed:6,grade:.08});
    let last=new Vector3(0,1,0);
    for(let i=0;i<hz*2;i++) {
      tick(1/hz);
      const up=new Vector3(0,1,0).applyQuaternion(p.mesh.quaternion);
      assert.ok(last.angleTo(up)<.32);
      assert.ok(p.mesh.position.y>=heightAt(p.x,p.z));
      last=up;
    }
    assert.equal(p.state,'down');
    assert.ok(last.z>.99);
    assert.ok(Math.abs(p.mesh.position.y-heightAt(p.x,p.z)-.13)<1e-6);
    distances.push(-p.z);
  }
  assert.ok(Math.max(...distances)-Math.min(...distances)<.001);
});
