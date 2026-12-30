import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { stubVehicles } from './flow-harness.mjs';
import { cityStreet, hornDelay, lateNight } from '../js/traffic-drivers.js';
import { CTL } from '../js/roadrules.js';
register(new URL('./three-alias.mjs', import.meta.url));
const { Traffic, VIEW_TUNING } = await import('../js/traffic.js');

const speed = 50 / 3.6;
const road = { t:'primary', w:9, d:1, v:50 };

function street({ hour = 2, density = .18, bend = false } = {}) {
  const roads = [
    { ...road, p:[[0,0],[0,-280]] },
    { ...road, p:[[0,-280],bend ? [600,-280] : [0,-880]] },
  ];
  const t = new Traffic({ roads, signals:[] }, stubVehicles());
  t.hour = hour;
  t._densK = density;
  t._wt = 100;
  t._pz = -120;
  const e = t.edges.find(e => e.a.z === 0);
  const next = t.edges.find(o => o.a === e.b && o.b !== e.a);
  const horns = [];
  t.onHonk = (x,z) => horns.push({x,z});
  function put(start = 5, pace = .999) {
    const seed = t.cars.size + 1;
    const p = t._sched('0,0/' + seed, seed, t._wt, .72 + pace * .46, e, start);
    p.kind = 'octavia';
    t._cityTraits(p, e, pace);
    p.hornDelay = hornDelay(.015);
    p.routeM = p.routeEnd = e.len - start + next.len;
    const turn = bend ? Math.PI/2 : 0;
    p.route[0].turnOut = turn;
    p.route.push({e:next, base:e.len-start, turnIn:turn, turnOut:0});
    t._nomTo(p, t._wt);
    t._attach(p,t._wt,t._nomPose(p,t._wt));
    assert.ok(p.car);
    return p;
  }
  function tick() {
    t._wt += .05;
    t._step(.05, t._wt);
  }
  return { t, e, put, tick, horns };
}

test('passenger car profiles repeat by trip, patrols and commercial vehicles keep their cruise', () => {
  const { t, e } = street();
  e.a.deg = e.b.deg = 2;
  t._culDirty = false;
  e.cul = false;
  const c = { ci:0, cj:0, edges:[e] };
  let cars = 0, night = 0, polite = 0, goods = 0;
  const profiles = [];
  for (let k=0; k<800; k++) {
    const key = 'slot' + k;
    t._birth(key,c,0,k,3,100,100);
    const p = t._pool.get(key);
    assert.ok(p);
    if (p.kind === 'semi') assert.equal(p.cityK,0);
    if (!p.cityK) {
      assert.match(p.kind,/^(van|truck|semi|ranger)$/);
      assert.equal(p.nightK,0);
      const cruise = e.speed*p.vK;
      assert.equal(p.vMax, p.kind === 'semi' ? Math.min(cruise,e.speed) : cruise);
      goods++;
      continue;
    }
    profiles.push(p.cityK);
    cars++;
    if (p.nightK) night++;
    if (!Number.isFinite(p.hornDelay)) polite++;
    assert.ok(p.cityK>=.78 && p.cityK<=1.2);
    assert.ok(!p.nightK || p.nightK>=1.4 && p.nightK<=1.9);
    t._birth(key,c,0,k,3,100,100);
    const repeat = t._pool.get(key);
    for (const prop of ['cityK','nightK','hornDelay','vMax']) assert.equal(repeat[prop],p[prop]);
  }
  assert.ok(cars>500 && goods>100);
  assert.ok(Math.max(...profiles)*50>59.9 && Math.min(...profiles)*50<42);
  assert.ok(night/cars>.025 && night/cars<.095);
  assert.ok(polite/cars>.6 && polite/cars<.8);
  t._birth('police',c,0,9,3,100,100,1);
  const patrol = t._pool.get('police');
  assert.equal(patrol.vMax,e.speed*patrol.vK);
  assert.equal(patrol.cityK,0);
});

test('a rural 50 near a motorway does not give a trip a city profile', () => {
  const { t, e } = street();
  e.a.deg = e.b.deg = 2;
  t._culDirty = e.cul = false;
  const c = { ci:0, cj:0, edges:[e] };
  for (const [urbanAt, settlement, mx, expected] of [
    [null, 1, 50000, false], [() => .15, .15, 0, false], [() => .9, .9, 50000, true],
  ]) {
    t.urbanAt = urbanAt;
    c._u = settlement;
    e.mx = mx;
    let profiled = 0;
    for (let k=0; k<50; k++) {
      t._birth('test',c,0,k,3,100,100);
      if (t._pool.get('test').cityK) profiled++;
    }
    assert.equal(profiled > 0, expected);
  }
});

test('night eligibility excludes narrow streets, ramps, other limits and roundabouts', () => {
  for (const hour of [22,23.999,0,4.99]) assert.ok(lateNight(hour));
  for (const hour of [5,12,21.99]) assert.ok(!lateNight(hour));
  for (const t of ['motorway','primary_link','service','living_street','trunk'])
    assert.equal(cityStreet({...road,t},speed,200),0);
  assert.equal(cityStreet({...road,rb:true},speed,200),0);
  for (const kmh of [20,30,70,90]) assert.equal(cityStreet(road,kmh/3.6,200),0);
  assert.equal(cityStreet({...road,w:5},speed,200),1);
  assert.equal(cityStreet(road,speed,40),1);
  assert.equal(cityStreet(road,speed,200),2);
});

test('a retired trip survives a glance back until the car leaves the fog range', () => {
  const { t, put } = street();
  const p = put();
  t.setViewer({ x:0, z:0, dirX:0, dirZ:-1, hideR:500 });
  p.ghost = 1;
  t._t = 0;
  p.sz = -450;
  assert.ok(t._heldVisible(p));
  t.setViewer({ x:0, z:0, dirX:0, dirZ:1, hideR:500 });
  t._t = VIEW_TUNING.LOOK_BACK - .05;
  assert.ok(t._heldVisible(p));
  p.sz = -505;
  assert.equal(t._heldVisible(p),false);
  p.sz = -450;
  t._t += .05;
  assert.equal(t._heldVisible(p),false);
});

test('only a clear, quiet night allows 95 km/h, including when catching up', () => {
  for (const [hour, density, expected] of [[2,.18,95],[2,.9,60],[12,.18,60]]) {
    const {put,tick} = street({hour,density});
    // Join the street at its entrance. A daytime trip first seen halfway
    // through a block also pays the start from rest in its timetable.
    const p = put(0);
    assert.ok(p.car.speed*3.6<=60.01);
    let peak = 0;
    for (let i=0;i<120;i++) {
      tick();
      peak = Math.max(peak,p.car.speed*3.6);
    }
    assert.ok(peak <= expected+.1 && peak >= expected-1, JSON.stringify({hour,density,peak}));
  }
});

test('a late join reconstructs the hour of entry, dawn and a blocked lane cancel the sprint', () => {
  const {t,e,put,tick} = street({hour:23});
  const p = put();
  const earlier = t._desire(p,e,100);
  t._wt = 220;
  t.hour = 1;
  assert.equal(t._desire(p,e,100),earlier);
  assert.ok(earlier*3.6>94);
  t._wt = 100;
  for (let i=0;i<60;i++) tick();
  assert.ok(p.car.speed*3.6>94);
  t._obst.push(p.sx,p.sz-88,3.9,p.sy);
  for (let i=0;i<30;i++) tick();
  assert.ok(p.car.speed*3.6<60.2);
  t._obst.length = 0;
  t.hour = 5;
  for (let i=0;i<35;i++) tick();
  assert.ok(p.car.speed*3.6<60.2);
  p.ambientChase = true;
  p.vK = 1.15;
  assert.equal(t._desire(p,e),e.speed*p.vK);
});

test('night driver slows before the bend and stops for a stop sign', () => {
  for (const bend of [false,true]) {
    const {e,put,tick} = street({bend});
    if (!bend) { e.ctl=CTL.STOP; e.ctlBack=5; }
    const p = put();
    let peak = 0, apex = 0, stood = 0;
    for (let i=0;i<440;i++) {
      tick();
      peak = Math.max(peak,p.car.speed);
      if (p.sh < -.4 && p.sh > -1.15) apex = Math.max(apex,p.car.speed);
      if (p.sz < -270 && p.sz > -274 && p.car.speed<.4) stood++;
    }
    assert.ok(peak*3.6>75, JSON.stringify({bend,peak,apex,stood}));
    if (bend) assert.ok(apex>0 && apex<6 && p.sx>15, JSON.stringify({apex,x:p.sx}));
    else assert.ok(stood>=18 && p.sz < -280, JSON.stringify({stood,z:p.sz}));
  }
});

test('slow civilian ahead rules out a sprint, occasional horn uses the follower position and cooldown', () => {
  for (const quiet of [true,false]) {
    const {put,tick,horns} = street();
    const lead = put(77,0);
    const p = put();
    if (quiet) p.hornDelay=Infinity;
    let gap = Infinity, peak = 0;
    for (let i=0;i<320;i++) {
      tick();
      gap = Math.min(gap,p.sz-lead.sz-p.car.len);
      peak = Math.max(peak,p.car.speed);
    }
    assert.ok(gap>2 && peak*3.6<=60.1, JSON.stringify({gap,peak}));
    assert.equal(horns.length,quiet ? 0 : 1);
    if (!quiet) {
      assert.ok(Math.abs(horns[0].x-p.sx)<.1 && horns[0].z < -90);
      assert.ok(p.car._hornCd>0);
    }
  }
});

test('red lights and an NPC police stop keep the queue quiet', () => {
  for (const police of [false,true]) {
    const {e,put,tick,horns} = street();
    if (!police) { e.sig = {off:1}; e.sigStop = 240; }
    const lead = put(95);
    const p = put();
    if (police) lead.ambientStop=true;
    let gap = Infinity;
    for (let i=0;i<470;i++) {
      tick();
      gap = Math.min(gap,p.sz-lead.sz-p.car.len);
    }
    assert.ok(gap>1.5 && lead.sz>=-240.5 && p.car.speed<.15, JSON.stringify({gap,z:lead.sz,speed:p.car.speed}));
    assert.equal(horns.length,0);
    assert.ok(lead.sigQ && p.sigQ);
  }
});
