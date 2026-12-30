import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { stubVehicles } from './flow-harness.mjs';
import * as wanted from '../js/wanted.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Traffic } = await import('../js/traffic.js');
const { Police } = await import('../js/police.js');
const { Group, BoxGeometry, Mesh, MeshLambertMaterial } = await import('three');

const vehicle = () => ({kind:'octavia', color:0x444444, x:-2, z:0, y:0, heading:Math.PI,
  speed:14, len:4.6, wid:1.82});
const pose = c => [c.x,c.y,c.z,c.heading,c.speed,c.steer];

function rig(t) {
  wanted.reset();
  const vehicles = stubVehicles();
  const road = {t:'primary', w:8, d:1, v:50, p:[[0,900],[0,-900]]};
  const traffic = new Traffic({roads:[road],signals:[],onTileLoaded(){}},vehicles);
  const e = traffic.edges.find(e => e.a.z===900);
  const city = {};
  const me = vehicle();
  let time=100, seq=0, down=false;
  const police = new Police({traffic,vehicles,city,wanted,vitals:{down:()=>down},rnd:()=>.95});
  police.clock = traffic.clock = () => time;
  traffic._simT = time;
  traffic.actors = [];
  police._recruitAt = Infinity; // A passing patrol cannot rely on the dispatch clock.
  t.after(() => { police.dispose(); wanted.reset(); });
  function patrol(z) {
    const startS = 900-z;
    const p = traffic._fixed({key:'0,0/'+(++seq),kind:'octavia',seed:25+seq,t0:time,tEnd:time+300,vK:1,
      route:[{e,base:-startS,turnIn:0,turnOut:0}],startS,len:e.len-startS,stops:[]});
    p.stops = null;
    p.police = 1;
    traffic._nomTo(p,time);
    traffic._attach(p,time,traffic._nomPose(p,time));
    assert.ok(p.car && traffic.patrols.has(p.car));
    return p.car;
  }
  function step(car=me, dt=.05) {
    time += dt;
    const ctx = {...(car ?? me), car, police, onFoot:!car};
    wanted.update(dt,ctx); // main.js advances the wanted clock before Police.
    police.update(dt,ctx);
  }
  function search() {
    wanted.add('kradez');
    for (let n=0;n<50;n++) step();
    assert.ok(wanted.searching());
  }
  return {me,police,traffic,city,patrol,step,search,die() { down=true; }};
}

test('an ambient patrol witnesses boarding and follows the new car in the same step', t => {
  const {me,police,patrol,step} = rig(t);
  wanted.restore({heat:210,victims:4});
  step();
  const c = patrol(48);
  const other = {...vehicle(),z:-6,heading:0};
  for (let i=0;i<40;i++) {
    me.z -= .15;
    step(null);
  }
  assert.ok(c.ai && police.sees && wanted.seen());
  step(other);
  assert.ok(c.pursuit?.sees && c.siren && !police.recognition.unknown);
  assert.equal(police.recognition.vehicleChange,other);
  const start = c.z;
  for (let i=0;i<60;i++) {
    other.z -= .7;
    step(other);
    assert.ok(police.sees && wanted.seen() && wanted.stars()===4);
    assert.equal(police.search.fix.z,other.z);
  }
  assert.ok(c.z < start);
});

test('a passing traffic patrol replaces a distant unit immediately beyond the last fix', t => {
  const {me,police,traffic,patrol,step} = rig(t);
  const old = patrol(16);
  wanted.add('kradez');
  step();
  assert.ok(old.siren && wanted.seen());
  me.z = 600;
  for (let i=0;i<60;i++) step();
  assert.ok(wanted.searching() && police.units.length===1 && police._lastZ<100);
  const c = patrol(618);
  const before = pose(c);
  const heat = wanted.heat();
  let audible;
  police.warning.update = u => { audible = u?.car; };
  police.rnd = () => assert.fail('known car rolled');
  step();
  assert.deepEqual(pose(c),before);
  assert.equal(audible,c);
  assert.equal(police.units.length,1);
  assert.equal(police.units[0].car,c);
  assert.ok(c.siren && c.pursuit.sees && police.sees && wanted.seen());
  assert.ok(!wanted.searching() && wanted.searchLeft()===60 && wanted.heat()===heat);
  assert.ok(!traffic.patrols.has(c) && !traffic.cars.has(c));
  assert.ok((!old.pursuit || old.pursuit.release) && !old.siren);
  assert.equal(police._lastZ,600);
  step();
  assert.ok(c.z < before[2] && Math.abs(c.heading-before[3])<.05);
});

test('no active search, no takeover, even for the old car after expiry', t => {
  const {patrol,search,step,police} = rig(t);
  search();
  for (let i=0;i<1200;i++) step();
  assert.equal(wanted.stars(),0);
  const c = patrol(9);
  step();
  assert.ok(!police.sees && !wanted.seen() && c.ai && !c.siren);
  assert.equal(police.recognition.known.size,0);
});

test('no second draw from dispatch, sight scans, a short occlusion or sitting beside a patrol', t => {
  const {search,police,me,patrol,step,city} = rig(t);
  search();
  const c = patrol(10), other = vehicle();
  let draws = 0;
  police.rnd = () => ++draws===1 ? .20 : .01;
  police._recruitAt = 0;
  for (let n=0;n<180;n++) {
    other.z = n===3 ? -18 : 0;
    city.buildingAt = () => n>25 && n<45;
    step(other);
    assert.ok(c.ai && !c.siren && !wanted.seen() && !police.sees);
  }
  assert.ok(wanted.searchLeft()<52);
  assert.equal(draws,1);
  other.z = 95;
  step(other);
  other.z = 0;
  step(other);
  assert.ok(c.siren && c.pursuit.sees && wanted.seen());
  assert.equal(draws,2);
  // Both identified cars remain known after getting out and back in.
  step(null);
  for (const car of [other,me,other]) {
    step(car);
    assert.ok(police.sees);
  }
  assert.equal(draws,2);
});

test('one patrol recognizes the replacement for everyone, including a reloaded trip', t => {
  const {me,search,police,patrol,step} = rig(t);
  me.cid = 't:0,1/7#g2';
  search();
  const other = {...me,cid:'t:0,1/7#g3'};
  const a = patrol(16);
  let draws = 0;
  police.rnd = () => ++draws===1 ? .9 : .199999;
  step(other);
  assert.ok(a.ai && !wanted.seen());
  const b = patrol(-16);
  step(other);
  assert.ok(b.siren && wanted.seen());
  other.z = 300;
  for (let n=0;n<50;n++) step(other);
  assert.ok(wanted.searching());
  const c = patrol(318);
  step({...other});
  assert.ok(c.siren && c.pursuit.sees && wanted.seen());
  assert.equal(draws,2);
});

test('an active unit cannot retain sight or learn the new position after a failed roll', t => {
  const {search,police,patrol,step} = rig(t);
  search();
  const c = patrol(20);
  step();
  const other = vehicle();
  other.z = 4;
  let draws = 0;
  police.rnd = () => ++draws===1 ? .8 : 0;
  for (let i=0;i<65;i++) {
    step(other);
    assert.ok(!c.pursuit.sees && !police.sees);
    assert.equal(police._lastZ,0);
  }
  assert.equal(draws,1);
  assert.ok(!wanted.seen() && wanted.searching());
});

test('a wall, an overpass and an empty or wrecked patrol cannot identify the driver', t => {
  const {search,police,patrol,step,city} = rig(t);
  search();
  const c = patrol(12);
  const other = vehicle();
  let draws = 0;
  police.rnd = () => { draws++; return 0; };
  const hidden = () => {
    step(other);
    assert.ok(!wanted.seen() && !police.sees && c.ai && !c.siren && !draws);
  };
  city.buildingAt = (x,z) => z>4 && z<7;
  hidden();
  city.buildingAt = null;
  city.solidAt = (x,y,z) => Math.abs(z-6)<.2;
  hidden();
  city.solidAt = null;
  c.y = 6;
  hidden();
  c.y = 0;
  c.driver = {dead:true};
  hidden();
  c.driver = null;
  c.ai.wreck = 1;
  hidden();
  c.ai.wreck = 0;
  c.mesh.userData.carState = {driver:null};
  hidden();
  c.mesh.userData.carState = {};
  step(other);
  assert.ok(c.siren && wanted.seen() && draws===1);
});

test('a reversing patrol reports instantly and hands off only after finishing the manoeuvre', t => {
  const {search,patrol,step,police} = rig(t);
  search();
  const c = patrol(12);
  c.ai.reverse = 1;
  step();
  assert.ok(c.ai && c.siren && police.sees && wanted.seen());
  c.ai.reverse = 0;
  const before = pose(c);
  step();
  assert.deepEqual(pose(c),before);
  assert.ok(!c.ai && c.pursuit.sees && c.siren);
});

test('a thin freestanding wall blocks a known car until the view opens', t => {
  const {search,patrol,step,city,police} = rig(t);
  search();
  const c = patrol(12);
  const chunk = new Group();
  const wall = new Mesh(new BoxGeometry(10,4,.08),new MeshLambertMaterial());
  wall.position.set(0,2,6.42);
  chunk.add(wall);
  city.built = new Map([['0,0',chunk]]);
  city.mats = {};
  step();
  assert.ok(c.ai && !c.siren && !wanted.seen() && !police.sees);
  wall.visible = false;
  step();
  assert.ok(c.siren && wanted.seen());
});

test('finishing an overtake after the pass takes over without claiming sight through a wall', t => {
  const {search,police,me,patrol,step,city} = rig(t);
  search();
  const c = patrol(12);
  c.ai.pass = {moving:true};
  step();
  assert.ok(c.ai && c.siren && wanted.seen());
  me.z = 90;
  city.buildingAt = (x,z) => z>35 && z<45;
  for (let i=0;i<50;i++) step();
  assert.ok(c.ai && c.siren && !wanted.seen());
  c.ai.pass = null;
  step();
  assert.ok(c.siren && c.pursuit && !c.pursuit.sees && wanted.searching());
  assert.equal(police._lastZ,0);
});

test('a crew on foot shares one decision and cannot arrest a missed driver', t => {
  const {me,search,police,patrol,step} = rig(t);
  search();
  const c = patrol(9);
  me.speed = 0;
  step();
  police._deploy(c.pursuit,2);
  step();
  assert.equal(police.officers.out.length,2);
  const other = vehicle();
  other.speed = 0;
  let draws = 0;
  police.rnd = () => ++draws===1 ? .75 : 0;
  police.officers.onArrest = () => assert.fail('arrest without identification');
  for (let i=0;i<100;i++) step(other);
  assert.equal(draws,1);
  assert.ok(wanted.searching() && !police.sees && !c.pursuit.sees);
  assert.ok(police.officers.out.every(r => !r.sees && !r.cuffT));
});

test('air and vehicle sight caches cannot undo a missed recognition', t => {
  const {police,patrol,step} = rig(t);
  wanted.restore({heat:250,victims:12});
  const c = patrol(10);
  step();
  assert.ok(wanted.seen() && police.air.units.length===2);
  const other = vehicle();
  other.z = -5;
  let draws = 0;
  police.rnd = () => ++draws===1 ? .25 : 0;
  for (let i=0;i<65;i++) {
    step(other);
    assert.ok(!police.sees && !police.air.sees && !c.pursuit.sees);
    assert.ok(!police._copCtx.canFire);
  }
  assert.ok(wanted.searching() && !wanted.seen());
  assert.equal(draws,1);
});

test('a withdrawn patrol on its way home can reacquire without a new car', t => {
  const {search,police,patrol,step} = rig(t);
  search();
  const c = patrol(22);
  step();
  const u = c.pursuit;
  police._letGo(u);
  assert.ok(!c.siren);
  step();
  assert.ok(c.siren && !u.release && wanted.seen());
  assert.equal(c.pursuit,u);
  assert.equal(police.stats.recruits,1);
});

test('a known vehicle below a bridge remains hidden even from an assigned unit', t => {
  const {city,me,search,police,patrol,step} = rig(t);
  search();
  const c = patrol(14);
  c.y = 6;
  step();
  assert.ok(!c.siren && !police.sees && !wanted.seen());
  c.y = 0;
  step();
  assert.ok(c.siren && police.sees);
  me.y = -6;
  city.supportY = () => 0;
  for (let i=0;i<52;i++) {
    me.z -= 1.6;
    step();
    assert.equal(police.sees,false);
  }
  assert.ok(wanted.searching());
});

test('clear and re-report between steps, police reset and death discard recognition', t => {
  const {me,search,police,patrol,step,die} = rig(t);
  search();
  const c = patrol(10), other = vehicle();
  step(other);
  assert.ok(c.ai && !wanted.seen());
  wanted.clear();
  wanted.add('kradez');
  step(other);
  assert.ok(c.siren && wanted.seen());
  step(me);
  assert.ok(!police.sees);
  police.reset();
  assert.equal(police.recognition.known.size,0);
  assert.equal(police.recognition.passes.size,0);
  const fresh = patrol(12);
  step();
  assert.ok(fresh.siren);
  die();
  step();
  assert.ok(!fresh.siren && !police.sees && !police.recognition.known.size);
  assert.equal(wanted.stars(),1); // retained until hospital settlement
});

for (const fps of [20,30,60,144]) test('20 of 100 stratified draws at '+fps+' FPS, one per pass', t => {
  const {police,me,patrol,step} = rig(t);
  const other = vehicle();
  let draws = 0, hits = 0;
  police.rnd = () => (draws++ + .5)/100;
  for (let i=0;i<100;i++) {
    wanted.reset();
    police.reset();
    police._recruitAt = Infinity;
    wanted.add('kradez');
    step(me,1/fps);
    const c = patrol(18);
    for (let n=0;n<=fps;n++) {
      other.z = -18+72*n/fps;
      step(other,1/fps);
    }
    if (c.pursuit) hits++;
    else { police.traffic.steal(c); police.vehicles.remove(c); }
  }
  assert.deepEqual([draws,hits],[100,20]);
});
