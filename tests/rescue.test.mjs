import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const THREE = await import('three');
const { Ambulance } = await import('../js/ambulance.js');
const { hospitalRoute, approach } = await import('../js/rescue-route.js');

function street() {
  const edges = [], nodes = [];
  for (let x=-300; x<=400; x+=50) {
    const a = nodes.at(-1), b = { x, z:0, out:[], inn:[] };
    nodes.push(b);
    if (!a) continue;
    const e = { a,b, len:50, speed:14, fdx:1,fdz:0,ldx:1,ldz:0,
      pts:[[a.x,0],[b.x,0]],cum:[0,50],offSign:1 };
    edges.push(e); a.out.push(e); b.inn.push(e);
  }
  return {edges, nodes, cars:new Set()};
}

function fixture(dead=false) {
  const scene = new THREE.Scene(), traffic = street(), cars = new Set(), lights = new Set();
  traffic.setSiren = (c,on) => on ? lights.add(c) : lights.delete(c);
  const vehicles = {
    add(kind,x,z,heading) {
      const c = { kind,x,z,heading,mesh:new THREE.Group() };
      scene.add(c.mesh); cars.add(c); return c;
    },
    remove(c) { scene.remove(c.mesh); cars.delete(c); },
  };
  const p = { x:3,z:6,heading:1.2,mesh:new THREE.Group(),free:1,dead,state:dead?'dead':'down',hp:dead?0:18 };
  scene.add(p.mesh);
  const peds = {peds:[p],groundAt:()=>0,transfer(person) {
    assert.equal(this.peds.pop(),person); scene.remove(person.mesh);
  }};
  const s = new Ambulance({scene,traffic,vehicles,peds,hospital:{x:308,z:4}});
  s.rescueRoll = () => .5;
  let time=0;
  s.clock = () => time;
  s._ambientAt = Infinity;
  const phases = [];
  function until(done,limit=120) {
    for(let i=0;i<limit*30;i++) {
      time+=1/30;
      s.update(1/30,{x:3,z:10,car:null});
      const u=s.units.find(a=>a.job);
      const state=u && u.car.service+'/'+(u.crew?.phase ?? u.mode);
      if (state && phases.at(-1)!==state) phases.push(state);
      if (done(u)) return u;
    }
    assert.fail('Deadline exceeded in '+phases.join(', '));
  }
  assert.equal(s.request(p),true);
  assert.equal(s.request(p),true);
  assert.equal(s.calls.jobs.size,1);
  return { s,p,scene,cars,lights,phases,until };
}

test('connected one-way approach and forward route to hospital',()=>{
  const t=street(), r=approach(t,{x:7,z:3});
  assert.equal(r.length,175);
  assert.equal(r.walk,3);
  assert.equal(r.path.at(-1).a.x,0);
  const path = hospitalRoute(r.path.at(-1).b,308,4).next().value;
  assert.equal(path.path.at(-1).b.x,300);
});

for (const [dead,revive,name] of [[false,false,'injury'],[true,false,'death'],[true,true,'revival']])
test('physical response and handover for '+name,()=>{
  const {s,p,until,scene,cars,lights,phases}=fixture(dead);
  let rolls=0;
  s.rescueRoll = () => { rolls++; return revive ? .499999 : .5; };
  const funeral = dead && !revive, job = p.rescueCase;
  const crew = until(u=>u?.crew?.phase==='aid').crew;
  assert.equal(crew.actors.length,2);
  assert.equal(crew.actors[0].body.group.parent,scene);
  assert.equal(cars.size,1);
  assert.equal(lights.size,1);
  const unit=until(u=>u?.crew?.phase==='carry');
  assert.equal(unit.job,job);
  assert.equal(unit.funeral,funeral);
  assert.equal(unit.car.siren,!funeral);
  assert.equal(!!unit.crew.bed.userData.lid,funeral);
  assert.equal(p.dead,funeral);
  assert.equal(p.hp>0,!funeral);
  assert.equal(job.confirmed,funeral);
  assert.equal(job.loaded,false);
  assert.ok(p.carried && p.mesh.visible && p.mesh.position.y>.6);
  assert.equal(phases.includes('funeral/exit'),funeral);
  const load=until(u=>u?.crew?.phase==='load');
  assert.ok(Math.hypot(load.x-p.x,load.z-p.z)<4.2);
  const ride=until(u=>u?.mode===5 && u.speed>1);
  assert.equal(ride.job,job);
  assert.equal(job.loaded,true);
  assert.equal(p.mesh.visible,false);
  assert.equal(ride.tx,308);
  until(()=>s.units.length===0);
  assert.equal(rolls,Number(dead));
  assert.equal(s.peds.peds.length,0);
  assert.equal(s.calls.jobs.size,0);
  assert.equal(scene.children.length,0);
  assert.equal(cars.size+lights.size,0);
});

test('cancelled boarding resumes care, theft mid-lift gives a single replacement',()=>{
  const {s,p,until,scene,cars,lights}=fixture();
  const unit = until(u=>u?.crew?.phase==='lift');
  const car=unit.car;
  assert.equal(s.reserve(car,true),true);
  for(let i=0;i<60;i++) s.update(.05,{x:3,z:10});
  assert.equal(unit.crew.phase,'lift');
  s.reserve(car,false);
  until(u=>u?.crew?.phase==='carry');
  const crew=unit.crew;
  s.reserve(car,true);
  assert.ok(s.steal(car));
  assert.equal(s.units.length,0);
  assert.equal(lights.size,0);
  assert.equal(cars.size,1);
  assert.equal(car.rescue,false);
  assert.ok(p.mesh.visible && p.carried && crew.bed.visible);
  assert.ok(crew.actors.every(a=>a.body.group.parent===scene && a.body.group.visible));
  assert.equal(scene.children.length,5);
  const replacement=until(u=>!!u?.crew);
  assert.equal(replacement.crew,crew);
  assert.notEqual(replacement.car,car);
  assert.equal(s.calls.jobs.size,1);
  s.reset();
  assert.equal(s.calls.jobs.size,0);
  assert.equal(p.rescueCase,null);
  assert.equal(scene.children.length,2);
  assert.ok(cars.has(car));
});

test('a change in condition during first aid is evaluated before dispatching a hearse',()=>{
  const {s,p,until}=fixture();
  until(u=>u?.crew?.phase==='aid');
  p.dead=true; p.state='dead';
  s.request(p);
  assert.equal(s.calls.jobs.size,1);
  assert.ok(!s.units.some(u=>u.funeral));
  const hearse=until(u=>u?.funeral);
  assert.equal(hearse.job.confirmed,true);
  assert.equal(hearse.car.siren,false);
  s.reset();
});

test('a fallen officer and an ejected driver change owners once, after the fall',()=>{
  const {s,p}=fixture();
  const officer = {body:{group:new THREE.Group()},x:12,y:0,z:10,heading:1,state:'down',fist:{mode:'fall'}};
  const driver = {body:{group:new THREE.Group()},x:22,y:0,z:14,heading:0,dead:true};
  const drivers=[driver], body=officer.body;
  s.recover([officer],drivers);
  assert.equal(drivers.length,0);
  assert.equal(officer.body,body);
  officer.fist.mode='dead';
  s.recover([officer],drivers);
  s.recover([officer],drivers);
  assert.equal(officer.body,null);
  assert.equal(s.calls.jobs.size,3);
  assert.deepEqual(s.peds.peds.map(q=>q.mesh),[p.mesh,driver.body.group,body.group]);
  s.reset();
  assert.ok(s.peds.peds.every(q=>!q.rescueCase));
});

test('theft after loading releases the patient and transfers only the original van',()=>{
  const {s,p,until,cars}=fixture();
  const u = until(u=>u?.mode===5 && u.speed>1), car=u.car;
  s.reserve(car,true);
  assert.equal(car._driverIn,true);
  s.steal(car);
  assert.ok(p.mesh.visible && !p.carried);
  assert.ok(Math.hypot(p.x-car.x,p.z-car.z)>3);
  assert.equal(s.calls.jobs.size,1);
  assert.ok(cars.has(car));
  s.reset();
});

test('an unfinished route search cannot retain the crew or a hidden patient forever',()=>{
  const {s,p,until,scene}=fixture();
  const u = until(u=>u?.mode===5);
  u.waitForGraph=10;
  u.dropAt=s.clock();
  until(()=>!s.units.length,1);
  assert.equal(s.calls.jobs.size,0);
  assert.equal(p.rescueCase,null);
  assert.equal(scene.children.length,0);
});

test('a blocked approach can be replaced via a parallel street',()=>{
  const t=street(), side=street();
  for (const e of side.edges) for (const a of e.pts) a[1]=9;
  t.edges.push(...side.edges);
  const target={x:7,z:1};
  const first=approach(t,target);
  assert.equal(first.walk,1);
  const next=approach(t,target,1,new Set([first.e,...first.path]));
  assert.equal(next.walk,8);
  assert.ok(side.edges.includes(next.e));
});

test('the bearers leave space for the moving coffin and return to the handles',()=>{
  const {s,p,until}=fixture(true);
  const u = until(u=>u?.crew?.phase==='lift' && u.crew.time>3);
  const {actors,bed,site}=u.crew;
  const along = a => (a.x-site.x)*Math.sin(site.heading)+(a.z-site.z)*Math.cos(site.heading);
  assert.ok(along(actors[0]) < -1.12 && along(actors[1]) > 1.12);
  assert.ok(bed.userData.lid.rotation.z<-1.5);
  assert.ok(p.mesh.position.y > bed.position.y+.32);
  until(u=>u?.crew?.phase==='secure' && u.crew.time>2.65);
  assert.ok(actors.every(a=>Math.abs(along(a))<.12));
  assert.equal(Math.abs(bed.userData.lid.rotation.z),0);
  s.reset();
});

test('a transport clears a stationary car only when the adjacent strip is free',()=>{
  const {s,until}=fixture();
  const u = until(u=>u?.mode===5 && u.speed>1);
  const stopped={x:82,z:u.z,speed:0}, opposite={x:82,z:u.z-2.24,speed:0};
  s.traffic.cars.add(stopped); s.traffic.cars.add(opposite);
  until(u=>u?.stuckT>5);
  assert.ok(!u.bypass);
  s.traffic.cars.delete(opposite);
  until(u=>u?.x>=82,14);
  assert.ok(Math.abs(stopped.z-u.z)>2);
  until(()=>s.units.length===0);
  assert.equal(s.calls.jobs.size,0);
});
