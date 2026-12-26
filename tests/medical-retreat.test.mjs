import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { Combat } from '../js/combat.js';
import { CrimeLaw } from '../js/crimelaw.js';
import { actorSource, actors, stepActor } from '../js/npc-impact.js';
import { takeMedicAlerts, clearMedicAlerts } from '../js/incidents/medic-alert.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Group, Scene, Vector3 } = await import('three');
const { Ambulance } = await import('../js/ambulance.js');
const { Vehicles, cabinGlass } = await import('../js/vehicles.js');
const { trace, applySurface } = await import('../js/foot-trace.js');
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

function fixture({dead=false,roll=0,real=false}={}) {
  clearMedicAlerts();
  const scene=new Scene(), cars=new Set(), transfers=[];
  const traffic={edges:[],cars:new Set(),world:{scene}};
  let a={x:-300,z:0,out:[],inn:[]};
  for(let x=-250;x<=400;x+=50) {
    const b={x,z:0,out:[],inn:[]};
    const edge={a,b,len:50,speed:14,fdx:1,fdz:0,ldx:1,ldz:0,pts:[[a.x,0],[x,0]],cum:[0,50],offSign:1};
    traffic.edges.push(edge); a.out.push(edge); b.inn.push(edge); a=b;
  }
  const vehicles=real ? new Vehicles(scene) : {cars,add(kind,x,z,heading) {
    const v={kind,x,z,heading,mesh:new Group()};
    cars.add(v); scene.add(v.mesh); return v;
  },remove(v) { cars.delete(v); scene.remove(v.mesh); }};
  const p={x:3,z:6,heading:1.2,mesh:new Group(),free:1,hp:dead ? 0 : 20,dead,state:dead?'dead':'down'};
  scene.add(p.mesh);
  const peds={peds:[p],groundAt:()=>0,transfer(q) {
    assert.ok(this.peds.includes(q));
    this.peds.splice(this.peds.indexOf(q),1); scene.remove(q.mesh); transfers.push(q);
  }};
  const s=new Ambulance({scene,traffic,vehicles,peds,hospital:{x:308,z:4}});
  const ctx={x:3,z:10,car:null};
  let t=0,rolls=0;
  s.clock=()=>t;
  s.rescueRoll=()=>{ rolls++; return roll; };
  s._ambientAt=Infinity;
  s.request(p);
  const job=p.rescueCase;
  function tick(n=1) {
    for(let i=0;i<n;i++) {
      t+=1/30;
      for(const q of actors(scene) ?? []) if (q.fall) stepActor(q,1/30);
      s.update(1/30,ctx);
    }
  }
  function until(done,limit=140) {
    for(let i=0;i<limit*30;i++) {
      tick();
      if(done(job.unit)) return job.unit;
    }
    assert.fail('Deadline at '+[t,job.unit?.mode,job.unit?.crew?.phase,job.attempt,
      ...Array.from(s.calls.retreats,r=>r.crew.phase)]);
  }
  const phase=(name,time=0)=>until(u=>u?.crew?.phase===name && u.crew.time>=time);
  const hit=(actor,blow={})=>actorSource(traffic.world).hurt(actor.body.casualty,
    {dmg:100,by:'bullet',vx:1,vy:.6,vz:0,...blow});
  return {s,p,job,scene,cars,ctx,tick,until,phase,transfers,hit,rolls:()=>rolls};
}

for (const index of [0,1]) test('ordinary call, either medic can escape as the sole driver '+index,()=>{
  const {s,p,job,scene,phase,hit,tick,until,transfers}=fixture();
  const u=phase('aid',1), c=u.crew, car=u.car;
  const fallen=c.actors[index], survivor=c.actors[1-index];
  const start=survivor.body.group.position.clone();
  assert.ok(hit(fallen));
  assert.equal(hit(fallen),false);
  tick();
  assert.equal(c.phase,'startle');
  assert.equal(job.unit,null);
  assert.equal(u.job,null);
  assert.ok(!p.carried && p.mesh.visible && !car.speed);
  assert.equal(takeMedicAlerts().length,1);
  until(()=>c.phase==='escapeRun' && distance(start,survivor)>1,3);
  assert.ok(survivor.body.group.visible && fallen.body.group.visible);
  assert.ok(hit(survivor,{dmg:23}));
  until(()=>c.phase==='escapeBoard',6);
  assert.ok(distance(survivor,car)<2 && survivor.body.group.visible);
  until(()=>u.speed>1,3);
  assert.equal(car.rescueDriver.person,survivor.body.casualty);
  assert.equal(car.rescueDriver.person.hp,77);
  assert.ok(!survivor.body.group.visible && u.mode===5);
  assert.equal(u.car,car);
  const replacement=until(v=>!!v?.crew);
  assert.notEqual(replacement.car,car);
  assert.equal(fallen.body.group.parent,scene);
  assert.equal(s.calls.jobs.size,1);
  until(()=>!s.calls.jobs.size);
  assert.deepEqual(transfers,[p]);
  s.reset();
  assert.equal(actors(scene).size+s.calls.retreats.size+scene.children.length,0);
});

for (const stage of ['foot','theft','wreck','door','stalled','collision']) test('retreat continues on foot after '+stage,()=>{
  const {s,p,job,scene,cars,phase,hit,tick,until,transfers}=fixture();
  const u=phase('carry',.1), car=u.car, c=u.crew;
  const [a,b]=c.actors;
  if (stage==='foot') assert.ok(s.steal(car));
  hit(a); tick();
  if (stage==='theft') {
    until(()=>c.phase==='escapeRun',2);
    assert.ok(s.reserve(car,true) && s.steal(car));
  } else if (stage==='wreck') car.damage=1;
  else if (stage==='door') s.traffic.world.buildingHitAt=(_x,_y,z)=>Math.abs(z-(car.z-1.6))<.2;
  else if (stage==='stalled') s.traffic.cars.add({x:car.x+5,z:car.z,speed:0});
  else if (stage==='collision') {
    until(()=>u.speed>1,8);
    car._rammedT=1;
  }
  const stolen=stage==='foot' || stage==='theft';
  if (stolen) {car.x+=55;Object.freeze(car);}
  assert.ok(!p.carried && p.mesh.visible && !job.foot);
  until(()=>c.phase==='cover',12);
  const pos=b.body.group.position.clone();
  tick(40);
  assert.ok(distance(pos,b)>2 && b.body.group.visible);
  assert.equal(a.body.group.parent,scene);
  assert.ok(cars.has(car) && !car.rescueDriver);
  if (!stolen) assert.equal(car.speed,0);
  s.traffic.cars.clear();
  s.traffic.world.buildingHitAt=null;
  until(()=>!s.calls.jobs.size);
  assert.deepEqual(transfers,[p]);
  s.reset();
  assert.equal(actors(scene).size,0);
  assert.equal(cars.size,Number(stolen));
});

for (const stage of ['together','running','driving']) test('a second fatal hit stops the escape during '+stage,()=>{
  const {s,p,phase,hit,until,tick,scene,transfers}=fixture();
  const u=phase('aid'), c=u.crew, car=u.car, [a,b]=c.actors;
  hit(a);
  if (stage==='running') until(()=>c.phase==='escapeRun',3);
  if (stage==='driving') until(()=>u.speed>1,8);
  hit(b);
  tick(90);
  assert.ok(!car.rescueDriver && !car.speed && !car.siren);
  for(const person of [a,b]) assert.ok(person.body.group.visible && person.body.group.parent===scene);
  assert.equal(takeMedicAlerts().length,2);
  until(()=>!s.calls.jobs.size);
  assert.deepEqual(transfers,[p]);
  s.reset();
  assert.equal(actors(scene).size,0);
});

for (const roll of [0,.8]) test('replacement continues the same CPR and handover '+roll,()=>{
  const {s,p,job,phase,hit,tick,until,rolls,transfers}=fixture({dead:true,roll});
  const u=phase('aid',13), care=job.cpr;
  hit(u.crew.actors[0]);
  const elapsed=care.elapsed;
  tick(90);
  assert.equal(care.elapsed,elapsed);
  until(()=>!s.calls.jobs.size,230);
  assert.equal(rolls(),1);
  assert.equal(job.cpr,care);
  assert.equal(job.confirmed,roll>.5);
  assert.deepEqual(transfers,[p]);
  s.reset();
});

test('one police alert per local hit including a shot through the broken ambulance window',()=>{
  const {s,phase,hit,until,tick}=fixture({real:true});
  const u=phase('aid'), c=u.crew, car=u.car, [a,b]=c.actors;
  hit(a,{dmg:10,by:{},byPlayer:false});
  hit(a,{dmg:10,remote:true});
  assert.equal(takeMedicAlerts(),null);
  const law=new CrimeLaw({wanted:{add:()=>assert.fail('duplicate witness penalty')},policeAt:()=>true});
  const combat=new Combat();
  combat.onCrime((...args)=>law.report(...args));
  const fire=h=>combat.bullet(h,34,{pos:{x:1,z:0}});
  fire({object:a.body.casualty,source:actorSource(s.traffic.world),kind:'head',direction:{x:1,z:0},point:a});
  until(()=>u.speed>1,9);
  assert.equal(car.mesh.userData.carState.driver.cit,b.body);
  const body=car.mesh.userData.carState.body, glass=cabinGlass(car.kind,car.color);
  const x=Math.sign(glass.W[0])*glass.C[0], y=glass.C[1]+.70;
  const aim=()=>{
    const from=body.localToWorld(new Vector3(x,y,-8));
    return trace({},from,new Vector3(0,0,1).transformDirection(body.matrixWorld),20,[car]);
  };
  for(let stage=1;stage<=3;stage++) {
    const h=aim();
    assert.equal(h.part,'glass');
    assert.equal(applySurface({},h,'bullet',34).stage,stage);
  }
  assert.equal(aim().object,b.body.casualty);
  assert.equal(fire(aim()),'down');
  tick();
  assert.equal(car.speed,0);
  assert.deepEqual(takeMedicAlerts().map(alert=>alert.victim),[a.body.casualty,b.body.casualty]);
  assert.equal(law.calls.length,0);
  s.reset();
});

test('repeated attacks exhaust one ticket and never generate a call for the next crew',()=>{
  const {s,phase,hit,tick,p,job}=fixture();
  for(let i=0;i<4;i++) {
    const u=phase('aid');
    hit(u.crew.actors[0]); tick();
  }
  tick(600);
  assert.equal(job.attempt,4);
  assert.equal(s.calls.jobs.size,0);
  assert.ok(!p.rescueCase && p.mesh.visible);
  s.reset();
});

test('a player-aid call cannot continue on the first ETA after a fatal hit',async()=>{
  const { RoomAmbulances, approachLine }=await import('../js/room-ambulance.js');
  const {s,p,job,hit,tick,until,scene}=fixture();
  s.calls.finish(job);
  const responses=new RoomAmbulances(s);
  const patient={x:p.x,y:0,z:p.z,h:p.heading};
  const call={id:'fall',eta:20000,line:approachLine(s,patient)};
  const draw=now=>responses.draw('uid',patient,call,now,1/30);
  draw(26000);
  const r=responses.active.get('uid'), old=r.unit, crew=old.crew;
  const [a,b]=crew.actors;
  hit(a);
  assert.equal(draw(27000),undefined);
  assert.equal(s.responses.size,0);
  assert.ok(r.eta>call.eta+7000);
  until(()=>crew.phase==='escapeDrive',10);
  assert.ok(a.body.group.parent===scene && !b.body.group.visible);
  assert.equal(draw(r.eta),'exit');
  assert.notEqual(r.unit.crew,crew);
  assert.equal(draw(r.eta+30000),'done');
  responses.clear();
  tick();
  s.reset();
  assert.equal(actors(scene).size,0);
});

for (const stage of ['load','return','board']) test('no invisible or stowed patient after a hit during '+stage,()=>{
  const {s,p,job,phase,hit,tick,until,transfers}=fixture();
  const u=phase(stage,stage==='load'?2:.35),car=u.car,c=u.crew;
  assert.ok(p.carried);
  hit(c.actors[0]);
  tick();
  assert.ok(!p.carried && !job.loaded && p.mesh.visible && !c.bed.parent);
  assert.ok(distance(p,car)>3.5);
  until(()=>!s.calls.jobs.size);
  assert.deepEqual(transfers,[p]);
  s.reset();
});

test('loss during an existing replacement approach reuses that unit and leaves the stolen van alone',()=>{
  const {s,p,job,phase,hit,tick,until,transfers}=fixture();
  const u=phase('carry'), c=u.crew, car=u.car;
  s.reserve(car,true);
  s.steal(car);
  car.x+=50;
  Object.freeze(car);
  const relief=until(v=>!!v);
  assert.ok(job.foot && p.carried);
  hit(c.actors[1]);
  tick();
  assert.equal(job.unit,relief);
  assert.ok(!job.foot && !p.carried && p.mesh.visible);
  assert.equal(job.attempt,1);
  until(()=>!s.calls.jobs.size);
  assert.deepEqual(transfers,[p]);
  s.reset();
});
