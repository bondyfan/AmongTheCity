import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const { Group, Scene } = await import('three');
const { Ambulance } = await import('../js/ambulance.js');
const { actors } = await import('../js/npc-impact.js');

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
function fixture(dead=false, roll=.5) {
  const scene = new Scene(), cars = new Set(), lights = new Set(), transfers = [], rolls = [];
  const traffic = {edges:[],cars:new Set(),setSiren:(c,on)=>on ? lights.add(c) : lights.delete(c)};
  let a = {x:-300,z:0,out:[],inn:[]};
  for (let x=-250;x<=400;x+=50) {
    const b = {x,z:0,out:[],inn:[]};
    const e = {a,b,len:50,speed:14,fdx:1,fdz:0,ldx:1,ldz:0,
      pts:[[a.x,0],[x,0]],cum:[0,50],offSign:1};
    traffic.edges.push(e); a.out.push(e); b.inn.push(e); a=b;
  }
  const vehicles = {cars,add(kind,x,z,heading) {
    const car = {kind,x,z,heading,mesh:new Group()};
    cars.add(car); scene.add(car.mesh); return car;
  },remove(car) { cars.delete(car); scene.remove(car.mesh); }};
  const p = {x:3,z:6,heading:1.2,mesh:new Group(),free:1,hp:0,dead,state:dead?'dead':'down'};
  p.mesh.position.set(p.x,0,p.z);
  scene.add(p.mesh);
  const peds = {peds:[p],groundAt:()=>0,transfer(q) {
    assert.ok(this.peds.includes(q));
    this.peds.splice(this.peds.indexOf(q),1); scene.remove(q.mesh); transfers.push(q);
  }};
  const s = new Ambulance({scene,traffic,vehicles,peds,hospital:{x:308,z:4}});
  const ctx = {x:3,z:10,car:null};
  let t = 0;
  s.clock = ()=>t;
  s.rescueRoll = ()=>{rolls.push(t);return roll;};
  s._ambientAt = Infinity;
  s.request(p);
  const job = p.rescueCase;
  function run(frames=1) {
    for (let i=0;i<frames;i++) { t+=1/30; s.update(1/30,ctx); }
  }
  function until(done,limit=150) {
    for (let i=0;i<limit*30;i++) {
      run();
      if (done(job.unit)) return job.unit;
    }
    assert.fail('Timed out at '+[t,job.unit?.mode,job.unit?.crew?.phase,job.foot?.crew.phase,job.attempt]);
  }
  const phase = (name,time=0)=>until(u=>u?.crew?.phase===name && u.crew.time>=time);
  function take(u) {
    const car = u.car;
    assert.ok(s.reserve(car,true) && s.steal(car));
    assert.ok(!car.rescue && !lights.has(car) && cars.has(car));
    assert.equal(s.steal(car),false);
    ctx.car=car;
    return car;
  }
  return {s,p,job,scene,cars,ctx,run,until,phase,take,transfers,rolls};
}

function visible(scene,groups) {
  const meshes = new Set();
  scene.traverseVisible(o=>{ if (o.isMesh) meshes.add(o); });
  assert.equal(actors(scene).size,2);
  for (const g of groups) {
    assert.equal(g.parent,scene);
    assert.ok([...actors(scene)].some(q=>q.mesh===g));
    let drawn = false;
    g.traverse(o=>{ if (meshes.has(o)) drawn=true; });
    assert.ok(drawn,'original medic has visible geometry in the scene');
  }
}

test('the original pair stays visible at the patient as the player drives the ambulance away',()=>{
  const {s,p,job,scene,ctx,phase,take,run,until,transfers}=fixture();
  const u=phase('aid',.2), crew=u.crew, people=crew.actors.map(a=>a.body.group);
  visible(scene,people);
  const van=take(u), startTime=crew.time;
  assert.notEqual(crew.u,u);
  assert.notEqual(crew.van,van);
  assert.equal(crew.u.job,job);
  assert.equal(u.crew,null);
  assert.equal(u.job,null);
  // A fresh job can take this exact slot while the first pair is still treating.
  const q={...p,x:73,mesh:new Group(),rescueCase:null};
  s.peds.peds.push(q);
  s.request(q);
  for (let i=0;i<90;i++) {
    ctx.x=van.x+=.45;
    // Pull off the only lane so the two transports can pass later.
    ctx.z=van.z+=.08;
    van.speed=13.5;
    van.mesh.position.set(van.x,0,van.z);
    run();
    assert.equal(p.rescueCase,job);
    visible(scene,people);
    assert.ok(people.every(g=>distance(g.position,p)<1.4));
  }
  assert.ok(distance(van,p)>25 && crew.time>startTime);
  assert.equal(q.rescueCase.unit,u);
  assert.equal(crew.u.job,job);
  const location=van.x;
  Object.freeze(van);
  until(()=>!s.calls.jobs.size);
  assert.equal(transfers.filter(r=>r===p).length,1);
  assert.equal(van.x,location);
  assert.equal(van.speed,13.5);
  assert.equal(van.mesh.parent,scene);
  assert.equal(actors(scene).size,0);
  s.reset();
});

for (const [phaseName,elapsed] of [
  ['exit',.55],['approach',.1],['examine',.5],['fetch',.25],['unload',1.9],
  ['bring',.25],['lift',2.8],['secure',1.2],['carry',.4],['load',2.2],
  ['return',.25],['board',1.35],
]) test('same crew and litter complete a single transport after theft during '+phaseName,()=>{
  const {s,p,job,scene,phase,take,until,transfers}=fixture();
  const u=phase(phaseName,elapsed), crew=u.crew, bed=crew.bed, hadBed=bed.visible;
  const pos=bed.position.clone(), patient=p.mesh.position.clone();
  const car=take(u);
  assert.ok(p.mesh.visible && p.mesh.position.equals(patient));
  assert.ok(bed.position.equals(pos) && (!hadBed || bed.visible));
  assert.equal(crew.u.job,job);
  assert.equal(job.loaded,false);
  car.x+=65;
  const replacement=until(v=>{
    assert.equal(actors(scene).size,2);
    assert.equal(crew.bed,bed);
    assert.equal(p.rescueCase,job);
    assert.ok(p.mesh.visible && (!hadBed || bed.visible));
    if (bed.visible && hadBed) {
      assert.ok(bed.position.distanceTo(pos)<.2,'litter moves continuously');
      pos.copy(bed.position);
    }
    return !!v?.crew;
  });
  assert.equal(replacement.crew,crew);
  assert.notEqual(replacement.car,car);
  assert.equal(crew.van,replacement.car);
  until(()=>!s.calls.jobs.size);
  assert.deepEqual(transfers,[p]);
  assert.equal(actors(scene).size,0);
  assert.equal(bed.parent,null);
  s.reset();
});

test('automatic yield, failed replacement trip, cancellation and reset leave no duplicates',()=>{
  const {s,p,job,scene,ctx,phase,until,run,take}=fixture();
  const u=phase('carry',.2), crew=u.crew;
  assert.ok(s.reserve(u.car,true));
  const time=crew.time;
  run(24);
  assert.equal(crew.time,time);
  assert.equal(s.reserve(u.car,false),true);
  run();
  assert.ok(crew.time>time);
  ctx.car=u.car;
  run();
  ctx.car.x+=50;
  const next=until(v=>!!v);
  take(next).x+=90;
  assert.ok(p.carried && crew.bed.visible);
  assert.equal(job.foot.crew,crew);
  assert.equal(s.calls.jobs.size,1);
  s.reset();
  assert.equal(s.calls.jobs.size+s.calls.departing.size+actors(scene).size,0);
  assert.ok(!p.carried && p.mesh.visible && !p.rescueCase);
  assert.equal(crew.bed.parent,null);
  assert.equal(scene.children.length,3);
});

test('a blocked handover waits for the ambulance to drive away before the hearse sets out',()=>{
  const {s,job,phase,run,until,transfers,p}=fixture(true);
  const u=phase('board'), car=u.car, stop={x:car.x,z:car.z};
  until(()=>!job.unit);
  u.waitForGraph=8;
  run(120);
  assert.equal(job.unit,null);
  assert.equal(s.units.length,1);
  const hearse=until(v=>v?.funeral);
  assert.ok(distance(car,stop)>7);
  assert.equal(hearse.job,job);
  until(()=>!s.calls.jobs.size);
  assert.deepEqual(transfers,[p]);
  s.reset();
});

test('after medical handover the original team walks away and is only retired out of sight',()=>{
  const {s,scene,p,job,phase,take,run,until,transfers,ctx,rolls}=fixture(true);
  const u=phase('aid',.5), crew=u.crew;
  const car=take(u);
  car.x+=46;
  s.peds._hidden=()=>false;
  until(()=>s.calls.departing.size===1);
  assert.ok(job.funeralCall?.acknowledged && job.funeralCall.completed && job.confirmed);
  assert.equal(distance(job.funeralCall,p),0);
  const first=crew.actors[0].body.group.position.clone();
  run(45);
  assert.ok(distance(first,crew.actors[0])>1);
  const hearse=phase('carry');
  assert.ok(hearse.funeral && hearse.job===job);
  assert.ok(crew.actors.every(a=>a.body.group.parent===scene));
  const bearers=hearse.crew, coffin=bearers.bed;
  take(hearse).x+=75;
  assert.ok(p.carried && coffin.visible && coffin.userData.lid);
  assert.equal(until(v=>!!v?.crew).crew,bearers);
  until(()=>!s.calls.jobs.size);
  assert.deepEqual(transfers,[p]);
  assert.equal(rolls.length,1);
  assert.equal(actors(scene).size,2);
  ctx.x=-200;
  s.peds._hidden=()=>true;
  run();
  assert.equal(actors(scene).size+s.calls.departing.size,0);
  s.reset();
});

test('a successful CPR continues on foot, then one crew takes the revived patient to hospital',()=>{
  const {s,p,job,phase,take,until,transfers,rolls}=fixture(true,0);
  const u=phase('aid',14), crew=u.crew, attempt=job.cpr;
  assert.ok(attempt && p.dead);
  take(u).x+=42;
  until(()=>!p.dead);
  assert.equal(job.unit,null);
  assert.ok(job.cpr===attempt && attempt.revived && p.hp>0);
  const ride=phase('carry');
  assert.ok(ride.crew===crew && ride.job===job && !ride.funeral);
  assert.ok(!job.funeralCall && !job.confirmed);
  until(()=>!s.calls.jobs.size);
  assert.deepEqual(transfers,[p]);
  assert.equal(rolls.length,1);
  s.reset();
});

for (const stage of ['call','return','board']) test('theft during '+stage+' preserves one completed funeral call',()=>{
  const {s,p,job,phase,take,until,transfers,rolls,run}=fixture(true);
  const u=stage==='call' ? until(()=>job.cpr?.stage==='call') : phase(stage,.5);
  const attempt=job.cpr, car=take(u);
  until(()=>job.confirmed && !job.foot);
  run(120);
  assert.ok(job.funeralCall.completed && !job.unit && !s.units.length);
  car.x+=45;
  const hearse=until(v=>!!v);
  assert.ok(hearse.funeral && hearse.job===job && job.cpr===attempt);
  assert.ok(hearse.tx===p.x && hearse.tz===p.z);
  until(()=>!s.calls.jobs.size);
  assert.deepEqual(transfers,[p]);
  assert.equal(rolls.length,1);
  s.reset();
});

for (const roll of [0,.5]) test('theft on a long hospital leg keeps one '+(roll?'funeral':'revived')+' patient',()=>{
  const {s,p,job,take,until,transfers,rolls}=fixture(true,roll);
  const ride=until(u=>u?.mode===5 && u.job.loaded && u.speed>1);
  const mesh=p.mesh;
  job.age=287;
  const car=take(ride);
  assert.ok(!p.carried && !job.loaded && mesh.visible && distance(car,p)>3);
  car.x+=38;
  const next=until(v=>!!v);
  assert.equal(next.funeral,roll===.5);
  assert.ok(next.job===job && job.p.mesh===mesh);
  until(()=>!s.calls.jobs.size);
  assert.equal(rolls.length,1);
  assert.deepEqual(transfers,[p]);
  s.reset();
});

test('deterioration while relief is approaching sends the spare ambulance home before a hearse',()=>{
  const {s,p,job,phase,take,until,transfers,rolls}=fixture();
  take(phase('fetch')).x+=40;
  const spare=until(v=>!!v);
  const car=spare.car;
  p.dead=true;
  p.state='dead';
  assert.ok(s.request(p));
  until(()=>job.confirmed && !job.foot);
  assert.ok(job.funeralCall.completed && job.unit===null);
  assert.equal(spare.job,null);
  const hearse=until(v=>!!v);
  assert.ok(hearse.funeral && hearse.car!==car && hearse.job===job);
  until(()=>!s.calls.jobs.size);
  assert.equal(rolls.length,1);
  assert.deepEqual(transfers,[p]);
  s.reset();
});

test('unreachable replacement frees the ticket and leaves visible actors until out of view',()=>{
  const {s,scene,p,phase,take,until,run,ctx}=fixture();
  const u=phase('carry'), crew=u.crew;
  take(u).x+=50;
  s.traffic.edges.length=0;
  const patient=p.mesh.position.clone(), bed=crew.bed.position.clone();
  until(()=>{
    assert.ok(p.mesh.position.distanceTo(patient)<.12 && crew.bed.position.distanceTo(bed)<.12);
    patient.copy(p.mesh.position);
    bed.copy(crew.bed.position);
    return !s.calls.jobs.size;
  },30);
  assert.ok(!p.rescueCase && !p.carried && p.mesh.visible);
  assert.equal(crew.bed.parent,scene);
  visible(scene,crew.actors.map(a=>a.body.group));
  ctx.x=220;
  run();
  assert.equal(actors(scene).size,0);
  assert.equal(crew.bed.parent,null);
  s.reset();
});

test('a stolen van left parked after the phone call cannot hold the hearse forever',()=>{
  const {s,p,job,phase,take,until,transfers,ctx,run}=fixture(true);
  take(phase('return'));
  ctx.car=null;
  run(300);
  assert.ok(job.confirmed && !job.unit && job.funeralCall.completed);
  assert.ok(until(v=>!!v,30).funeral);
  until(()=>!s.calls.jobs.size);
  assert.deepEqual(transfers,[p]);
  s.reset();
});

test('a fallen medic on foot releases the lift without losing the patient or the next crew',()=>{
  const {s,p,job,phase,take,until,transfers,scene}=fixture();
  const u=phase('carry'), first=u.crew;
  take(u).x+=46;
  first.actors[0].body.casualty.dead=true;
  const replacement=until(v=>!!v?.crew);
  assert.ok(!p.carried && p.mesh.visible && replacement.job===job);
  assert.notEqual(replacement.crew,first);
  assert.equal(first.actors[0].body.group.parent,scene);
  until(()=>!s.calls.jobs.size);
  assert.deepEqual(transfers,[p]);
  s.reset();
  assert.equal(actors(scene).size,0);
});
