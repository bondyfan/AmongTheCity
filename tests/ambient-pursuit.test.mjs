import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import * as wanted from '../js/wanted.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene} = await import('three');
const {Vehicles} = await import('../js/vehicles.js');
const {Police} = await import('../js/police.js');
const {Traffic} = await import('../js/traffic.js');
const {AmbientPursuit} = await import('../js/ambient-pursuit.js');
const {shootTyre} = await import('../js/ambient-pursuit-effects.js');

// Use the game's actual wheels, collision ray, reactive traffic and police
// controller. Only the map, time, orders to the speakers and RNG are fixed.
function fixture(t,roll=0) {
  wanted.reset();
  const scene = new Scene(), vehicles = new Vehicles(scene);
  const player = {pos:{x:10,z:0,y:0}};
  const world = {scene,walkY:()=>0,buildingAt:()=>false};
  const roads = [{t:'primary',w:7,d:1,v:50,p:[[0,300],[0,-700]]}];
  const traffic = new Traffic({roads,signals:[],onTileLoaded(){}},vehicles);
  let time=100;
  traffic.clock=()=>time;
  traffic._simT=time;
  traffic.setViewer({x:10,z:0,dirX:0,dirZ:-1,hideR:220});
  traffic._scanT=Infinity;
  traffic.maxCars=0;
  traffic.actors=[];
  const e=traffic.edges.find(e=>e.fdz<0);
  const p=traffic._sched('0,0/0',4321,time,1,e,220);
  p.routeM=p.routeEnd=700;
  p.kind='octavia';
  traffic._nomTo(p,time);
  traffic._attach(p,time,traffic._nomPose(p,time));
  const car=p.car;
  const police = new Police({scene,city:world,traffic,vehicles,wanted,rnd:()=>.4,
    cars:()=>[...vehicles.cars],vitals:{down:()=>false,damage:()=>assert.fail('player hurt')}});
  police.clock=()=>time;
  const pursuit = new AmbientPursuit({traffic,player,police,wanted,world,random:()=>roll});
  const voices=[],reports=[];
  police.gunfire.onReport=(...args)=>reports.push(args);
  pursuit.audio.say=name=>voices.push(name);
  function tick(seconds) {
    const dt=1/30;
    for (let i=0;i<Math.round(seconds/dt);i++) {
      time+=dt;
      pursuit.update(dt);
      traffic.blockers=police.blockers;
      traffic.update(dt,player.pos,null);
      const state={...player.pos,onFoot:true,car:null,police};
      wanted.update(dt,state);
      police.update(dt,state);
    }
  }
  t.after(()=>{
    pursuit.clear(true);
    police.dispose();
    for (const c of vehicles.cars) vehicles.remove(c);
    wanted.reset();
  });
  return {pursuit,traffic,police,player,car,p,world,voices,reports,tick};
}

test('patrol follows a real driver, punctures the rear tyre, stops and addresses the driver',t=>{
  const {pursuit,police,car,p,tick,voices,reports}=fixture(t);
  assert.ok(pursuit.start());
  const patrol=pursuit.patrol;
  assert.equal(pursuit.suspect,car);
  assert.equal(pursuit.start(),false);
  assert.ok(patrol.siren);
  const z=patrol.z;
  tick(3);
  assert.equal(pursuit.phase,'chasing');
  assert.ok(patrol.z<z-25 && car.z<patrol.z);
  assert.equal(police.units.length,0);
  assert.ok(police.cars.includes(patrol));
  tick(4);
  assert.equal(reports.length,1);
  assert.ok(pursuit.shot && car.flats?.rear===1 && !car.flats.front);
  assert.ok(p.ambientStop && Math.abs(car.speed)<.35);
  tick(5);
  assert.equal(pursuit.phase,'talking');
  assert.equal(police.officers.out.length,2);
  assert.ok(Math.abs(patrol.speed)<.35 && patrol.z-car.z>4.7);
  assert.deepEqual(voices,['voice_police_driver_stop','voice_police_out','voice_police_hands']);
  tick(10);
  assert.ok(p.ambientStop && Math.abs(car.speed)<.35);
  tick(8);
  assert.equal(pursuit.phase,'idle');
  assert.equal(wanted.stars(),0);
  assert.ok(!patrol.siren && !p.ambientStop && !p.ambientChase);
  assert.equal(p.vK,1);
  assert.ok(car.flats?.rear===1 && car.speed>0 && car.speed<=9.05);
});

test('a compliant driver brakes without a shot',t=>{
  const {pursuit,car,tick,reports}=fixture(t,.5);
  assert.ok(pursuit.start());
  tick(9);
  assert.equal(pursuit.phase,'talking');
  assert.ok(!car.flats && reports.length===0);
  assert.equal(wanted.stars(),0);
});

test('a blocked lane prevents firing, even on the shooting branch',t=>{
  const {pursuit,car,tick,reports,world}=fixture(t);
  world.solidAt=()=>true;
  assert.ok(pursuit.start());
  tick(10);
  assert.ok(!car.flats && reports.length===0);
  assert.equal(wanted.stars(),0);
});

test('a player crossing the line of fire prevents a shot, including on a clear street',t=>{
  const {pursuit,player,car,tick,reports}=fixture(t);
  assert.ok(pursuit.start());
  tick(3);
  player.pos.x=car.x+1;
  player.pos.z=(pursuit.patrol.z+car.z)/2;
  assert.equal(shootTyre(pursuit.ctx,pursuit.patrol,car),false);
  assert.ok(!car.flats && reports.length===0);
  player.pos.x=10;
  assert.equal(shootTyre(pursuit.ctx,pursuit.patrol,car),true);
  assert.equal(wanted.stars(),0);
});

test('a fallback entry in view is cancelled before a patrol appears',t=>{
  const {pursuit,police,traffic,p}=fixture(t);
  // The unoccupied lane centre is hidden, the actual right lane is visible.
  traffic._visibleForAttach=x=>x>1;
  assert.ok(!pursuit.start());
  assert.ok(!p.ambientChase && !p.ambientStop);
  assert.equal(police.cars.length,0);
  assert.equal(traffic._sirens.size,0);
});

test('an escaping driver continues, reset disposes the patrol, and a real warrant has priority',t=>{
  const {pursuit,police,p,tick}=fixture(t,.95);
  assert.ok(pursuit.start());
  tick(8);
  assert.equal(pursuit.phase,'chasing');
  assert.ok(!p.ambientStop);
  pursuit.clear(true);
  pursuit.clear(true);
  assert.equal(police.cars.length,0);
  assert.ok(!p.ambientChase);
  wanted.add(30,'test');
  assert.ok(!pursuit.start());
});

test('never commandeer fixed trips, a visible spawn, an occupied car or a multiplayer trip',t=>{
  const {pursuit,traffic,p,car}=fixture(t);
  p.fixed={};
  assert.ok(!pursuit.start());
  p.fixed=null;
  traffic.street={};
  assert.ok(!pursuit.start());
  traffic.street=null;
  traffic.setViewer({x:10,z:0,dirX:0,dirZ:1,hideR:220});
  assert.ok(!pursuit.start());
  traffic.setViewer(null);
  assert.ok(pursuit.start());
  traffic.steal(car);
  assert.ok(!pursuit.update(.05));
  assert.ok(!p.ambientStop && !p.ambientChase);
});

test('a live player pursuit takes priority without clearing a reassigned unit',t=>{
  const {pursuit,p,tick}=fixture(t,.5);
  assert.ok(pursuit.start());
  tick(4.5);
  const patrol=pursuit.patrol;
  assert.ok(p.ambientStop);
  patrol.pursuit.cordon=null;
  wanted.add(30,'test');
  assert.ok(!pursuit.update(1/30));
  assert.ok(!p.ambientStop && !p.ambientChase);
  assert.ok(patrol.siren && !patrol.pursuit.release);
});

const {installDummies}=await import('../js/characters/dummy.js');
const {makeCitizen}=await import('../js/citizen.js');
const {CopTargets,copBody}=await import('../js/copfists.js');
const {hasTrafficDriver,driverOf}=await import('../js/shot-driver.js');
const {woundDriver}=await import('../js/cardoor.js');
const {SceneDraws}=await import('../js/webgpu/scene.js');
const {PerspectiveCamera,Frustum,Matrix4}=await import('three');
let people;

function stop(t,size=2) {
  const f=fixture(t,.5);
  people ??= installDummies();
  let i=0;
  f.police.officers.makeBody=()=>i<size ? makeCitizen({avatar:people[i++].id}) : null;
  assert.ok(f.pursuit.start());
  const car=f.pursuit.patrol, u=car.pursuit, crew=car.patrolCrew;
  const [driver,partner]=crew.members;
  const until=condition=>{
    for (let i=0;i<900;i++) {
      if (condition()) return;
      f.tick(1/30);
    }
    assert.fail('Timed out at '+[f.pursuit.phase,u.mode,driver.state,partner?.state,crew.motion?.step.phase]);
  };
  return {...f,patrol:car,u,crew,driver,partner,until,st:car.mesh.userData.carState};
}

test('the same two bodies cross their own sills, ride separately and leave together in the WebGPU cabin',t=>{
  const {patrol:c,crew,driver,partner,st,police,u,tick,pursuit}=stop(t);
  const scene=police.scene, draws=new SceneDraws(), view=draws.seats.crew;
  const camera=new PerspectiveCamera(65,1,.05,110), frustum=new Frustum();
  const ids=[...c.crewIds], bodies=[driver.body,partner.body], order=[], visited=new Set();
  t.after(()=>view.dispose());
  let frame=0, last, departed=false;
  function cabin(distance=4) {
    camera.position.set(c.x,c.y+1.35,c.z-distance);
    camera.lookAt(c.x,c.y+1,c.z);
    camera.updateMatrixWorld(true);
    frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    scene.updateMatrixWorld(true);
    view.prepare(scene,camera,frustum,null,{preset:'low'},++frame);
    draws.count=draws.boneCount=0;
    draws.instance(st.body,st.body.geometry,st.body.material,0,camera.position);
    const entry=view.active.get(st.body);
    if (distance>21) {
      assert.ok(!entry);
      for (let i=0;i<2;i++) assert.equal(draws.instances[28+i]!==-1,!!crew.seats[i]);
      return;
    }
    assert.ok(entry?.shown && draws.instances[28]===-3);
    assert.equal(entry.rig?.cit,crew.seats[0] ?? undefined);
    const passenger=crew.seats[1];
    if (passenger) {
      const {group,parts,headTop}=passenger;
      assert.ok(group.position.y+(parts.body.position.y+headTop)*group.scale.y<entry.cabin.userData.spec.linerY);
    }
    for (const body of bodies) {
      let n=0;
      view.traverse(scene,o=>{ if (o===body.group) n++; });
      assert.equal(n,1,'each officer is drawn exactly once');
      assert.ok(body.group.parent===(crew.seats.includes(body) ? entry.root : scene));
    }
  }
  for (let i=0;i<900;i++) {
    const seats=crew.seats.map(Boolean).map(Number).join('');
    assert.equal(st.driver,seats[0]==='1' ? undefined : null);
    assert.equal(hasTrafficDriver(c),!!crew.seats[0]);
    assert.ok(st.passenger===crew.seats[1]);
    for (const [k,r] of [driver,partner].entries()) {
      assert.ok(r.body===bodies[k] && r.casualty===ids[k] && c.crewIds[k]===ids[k]);
      if (crew.seats[k]) assert.ok(crew.seats[k]===r.body);
    }
    const m=crew.motion, key=[pursuit.phase,u.mode,seats,m?.step.seat,m?.step.phase,!!c._door].join('/');
    if (!visited.has(key)) { visited.add(key); cabin(25); cabin(); }
    if (m) {
      assert.equal(u.mode,'parked');
      assert.equal(c.speed,0);
      assert.ok(!police.officers.allIn(u));
      if (m.step.motion && m.record===partner) assert.equal(m.step.motion.lift,partner.seatLift);
      if (c._door) assert.equal(c._door.seat,m.record.slot);
      const x=m.actor.mesh.position.x-c.x, y=m.actor.mesh.position.y-c.y;
      if (last?.m===m) assert.ok(Math.hypot(x-last.x,y-last.y)<.22,'body jumped');
      last={m,x,y};
      if (Math.abs(x)>.65 && Math.abs(x)<1.12 && y<-.03 && c._door?.k>.65) {
        assert.equal(Math.sign(x),m.record.slot ? 1 : -1);
        const label=(m.leaving?'out':'in')+m.record.slot;
        if (order.at(-1)!==label) order.push(label);
      }
    }
    if (u.release && c.speed>1) {
      assert.equal(u.mode,'rail');
      assert.equal(seats,'11');
      assert.ok(!c._door && !c.mesh.userData.cabin && !police.officers.out.length);
      assert.equal(st.tint.dKey,'dummy-m+dummy-m:d');
      assert.equal(st.tint.pKey,'dummy-f+dummy-f:p');
      cabin(25);
      cabin();
      departed=true;
      break;
    }
    tick(1/30);
  }
  assert.ok(departed);
  assert.deepEqual(order,['out0','out1','in1','in0']);
  assert.ok([...visited].some(k=>k.startsWith('idle/parked/01')));
  assert.equal(wanted.stars(),0);
});

test('early recall lets the driver finish the step and leaves the waiting passenger seated',t=>{
  const {u,patrol,crew,driver,partner,pursuit,until}=stop(t);
  until(()=>patrol._door?.k>.5);
  pursuit.clear();
  assert.equal(driver.state,'exit');
  assert.equal(partner.state,'aboard');
  until(()=>driver.state==='enter');
  assert.ok(crew.seats[1]===partner.body && !crew.seats[0]);
  until(()=>patrol.speed>1);
  assert.ok(u.release && crew.seats[0]===driver.body && crew.seats[1]===partner.body);
});

test('a slower partner keeps the seated driver parked and retains injuries when boarding',t=>{
  const {u,patrol,crew,driver,partner,police,until,pursuit,st}=stop(t);
  const targets=new CopTargets(police.officers);
  until(()=>driver.state==='cordon' && partner.state==='cordon');
  targets.hurt(copBody(partner),{dmg:16});
  targets.react(copBody(partner),'down');
  pursuit.clear();
  until(()=>driver.state==='aboard');
  assert.ok(crew.seats[0]===driver.body && !crew.seats[1] && !st.passenger);
  assert.equal(patrol.speed,0);
  assert.ok(!police.officers.allIn(u));
  until(()=>patrol.speed>1);
  assert.ok(crew.seats[1]===partner.body);
  assert.equal(partner.hp,84);
});

test('a single officer handles the stop alone without adding a passenger',t=>{
  const {driver,partner,patrol,st,crew,until,police,u}=stop(t,1);
  assert.ok(!partner && !crew.seats[1] && !st.passenger);
  until(()=>driver.state==='cordon');
  assert.ok(!crew.seats.some(Boolean));
  assert.equal(police.officers.count(u),1);
  until(()=>u.release && patrol.speed>1);
  assert.ok(crew.seats[0]===driver.body && !crew.seats[1] && !st.tint.pKey);
});

test('no crew available leaves no assignment and ordinary police cars keep their own seating',t=>{
  const {pursuit,traffic,police,p}=fixture(t,.5);
  const ordinary=traffic.spawnPatrol(36,20);
  police.officers.makeBody=()=>null;
  assert.ok(!pursuit.start());
  assert.ok(!p.ambientChase && !p.ambientStop && !police.cars.length);
  assert.ok(!ordinary.patrolCrew && !ordinary.mesh.userData.carState.passenger);
});

test('a live warrant during exit takes over the same bodies without a second deployment',t=>{
  const {patrol,crew,driver,partner,u,police,until,tick,pursuit}=stop(t);
  until(()=>patrol._door?.k>.45);
  const motion=crew.motion, people=[driver.body,partner.body];
  wanted.add(30,'test');
  // The police dispatch runs before the ambient controller yields this unit.
  police.update(1/30,{x:10,y:0,z:0,onFoot:true,car:null,police});
  assert.ok(!u.cordon && !u.release);
  assert.ok(!pursuit.update(1/30));
  assert.ok(crew.motion===motion && patrol.siren);
  tick(3.2);
  assert.ok(driver.body===people[0] && partner.body===people[1]);
  assert.ok(!crew.motion && !crew.seats.some(Boolean));
  assert.equal(police.officers.out.filter(r=>r.unit===u).length,2);
  wanted.reset();
  until(()=>u.release && patrol.speed>1);
  assert.ok(crew.seats[0]===people[0] && crew.seats[1]===people[1]);
});

test('a wounded seated driver keeps the same portrait, health and identity on foot and back',t=>{
  const {patrol,traffic,st,driver,police,u,until}=stop(t);
  const id=driver.casualty;
  assert.ok(traffic.driverHealth(patrol,76,null,true));
  woundDriver(patrol,{head:false});
  assert.equal(st.injured.dKey,'dummy-m+dummy-m:d');
  until(()=>driver.state==='cordon');
  assert.equal(driver.hp,76);
  const target=copBody(driver);
  new CopTargets(police.officers).hurt(target,{dmg:11});
  until(()=>driver.state==='enter');
  assert.ok(target.gone && !police.officers.out.includes(driver));
  until(()=>u.release && patrol.speed>1);
  assert.equal(driverOf(patrol).hp,65);
  assert.ok(driverOf(patrol).casualty===id);
});

test('a fatal hit through the glass leaves the partner seated and the car driverless',t=>{
  const {patrol,traffic,st,partner,u,tick,pursuit}=stop(t);
  assert.ok(traffic.driverHealth(patrol,0,null,true));
  tick(6);
  assert.ok(u.dead && !pursuit.active && !hasTrafficDriver(patrol));
  assert.equal(st.fallen.dKey,'dummy-m+dummy-m:d');
  assert.ok(st.passenger===partner.body && partner.state==='aboard');
  assert.equal(patrol.speed,0);
});

for (const loss of ['driver','partner','both','late driver']) {
  test('roadside loss: '+loss,t=>{
    const {patrol,crew,driver,partner,police,u,until,pursuit,st,tick}=stop(t);
    const targets=new CopTargets(police.officers);
    const down=r=>targets.hurt(copBody(r),{dmg:120});
    until(()=>driver.state==='cordon' && partner.state==='cordon');
    if (loss==='late driver') {
      // A wounded driver still on the road when the partner sits down.
      targets.react(copBody(driver),'down');
      pursuit.clear();
      until(()=>partner.state==='aboard');
      assert.equal(driver.fist?.mode,'lie');
    }
    if (loss!=='partner') down(driver);
    if (loss==='partner' || loss==='both') down(partner);
    pursuit.clear();
    if (loss==='both') {
      tick(5);
      assert.ok(u.dead && !patrol.speed && !crew.seats.some(Boolean));
      assert.equal(st.driver,null);
      return;
    }
    const survivor=loss==='partner' ? driver : partner;
    until(()=>u.mode==='rail' && patrol.speed>1);
    assert.ok(patrol.crewIds[0]===survivor.casualty && crew.seats[0]===survivor.body);
    assert.ok(!crew.seats[1] && !st.passenger && !st.tint.pKey);
    assert.equal(police.officers.dead(u),1);
    assert.ok(!police.officers.allDown(u));
  });
}

test('immediate reset during the open door releases one cabin and both pooled officers',t=>{
  const {patrol,driver,partner,police,until,pursuit}=stop(t);
  until(()=>patrol._door?.k>.7);
  const bodies=[driver.body,partner.body];
  pursuit.clear(true);
  assert.ok(!patrol._door && !patrol.mesh.userData.cabin && !patrol.patrolCrew);
  assert.ok(driver.free && partner.free);
  for (const body of bodies) {
    assert.ok(!body.group.visible && body.group.parent===police.scene);
    assert.equal(police.officers._bodies.filter(b=>b===body).length,1);
  }
});
