import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const THREE = await import('three');
const { PlayerBikes } = await import('../js/playerbike.js');
const { BIKES } = await import('../js/bikemodel.js');
const { BikeRoom } = await import('../js/bikeroom.js');
const { bikeMix } = await import('../js/bikesound.js');
const { makeCitizen } = await import('../js/citizen.js');
const { placeVehicle } = await import('../js/spawn-life.js');
const { driveBike } = await import('../js/bikedrive.js');
const { driveMoto, startMotor } = await import('../js/motocross/drive.js');
const { MX, YZ } = await import('../js/motocross/spec.js');
const { climate } = await import('../js/climate.js');

function rig(grade = 0) {
  const scene = new THREE.Scene();
  const c = makeCitizen({ archetype: 'm30' });
  c.group.scale.setScalar(.9);
  const p = { pos: { x: 0, z: 0 }, y: 0, canReskin: () => !p.inCar && !p.boarding && !p.ragdoll,
    mesh: c.group, _cit: c };
  const height = (x, z) => -z * grade;
  const w = { city: { chunkIndex: new Map() }, supportY: height, heightAt: height,
    surfaceY: () => ({ road: true }), collide: () => false };
  // Both riders discover the same rack IDs, with one bike in reach facing -Z.
  w.city.chunkIndex.set('0,-1', { furniture: [
    { k: 'bikerack', p: [[2.4, -1.3]], a: -180 },
    { k: 'bikerack', p: [[6, -1.3]], a: -180 },
  ] });
  const alerts = [];
  const sys = new PlayerBikes(scene, w, p, { peds: [] }, { riders: [] }, null, s => alerts.push(s), () => {});
  sys.draw(.05, 1);
  const step = (s, moveZ = -1, moveX = 0, keys = new Set()) => {
    const input = { moveZ, moveX, keys };
    for (let i = 0; i < s * 60 && p.bike; i++) sys.move(1 / 60, input);
  };
  return { sys, p, w, alerts, step };
}

for (const [kind,type] of [['bike',0],[YZ.key,MX]]) {
  test(kind + ' can be placed, ridden, parked, remounted and expires only when idle', () => {
    const { sys, p, step } = rig();
    p.pos.x = 11;
    const at = (x) => placeVehicle({ bikes: sys }, {kind,x,y:0,z:0,heading:0});
    const b = at(12), unused = at(30);
    assert.equal(sys.nearest(), b);
    assert.equal(b.type, type);
    sys.use();
    assert.equal(p.bike.id,b.id);
    step(.9);
    assert.ok(p.bike.v > 1 && p.bike.z < 0);
    const now = unused.spawnLife.born + 1800000;
    sys.room.expireSpawns(p,sys.active,now);
    assert.ok(!sys.room.parked.has(unused.id));
    sys.use();
    step(3);
    sys.draw(.4,0);
    const parked = sys.nearest();
    assert.ok(parked.spawnLife.used && parked.z < 0);
    sys.use();
    assert.equal(p.bike.id,b.id);
    sys.use();
    step(.1);
    p.pos.x += 1200;
    sys.room.expireSpawns(p,null,now);
    assert.ok(sys.room.parked.has(b.id));
    sys.room.expireSpawns(p,null,now+300000);
    assert.ok(!sys.room.parked.has(b.id));
  });

  test(kind + ' absorbs taps, changes lean progressively and recentres at 20, 60 and 120 fps', t => {
    const { w:world } = rig(), moto=type===MX, speed=moto?16:8;
    const {snow,wet}=climate;
    t.after(() => Object.assign(climate,{snow,wet}));
    climate.snow=climate.wet=0;
    const peaks=[];
    for (const fps of [20,60,120]) {
      const b={type,x:0,y:0,z:0,heading:0,grade:0,stand:0,gear:0,steer:0,spin:0,
        crank:0,pitch:0,v:speed,floor:0,scale:.9,sampleIn:0};
      if (moto) startMotor(b);
      b.roll=0;
      const drive=moto?driveMoto:driveBike;
      const run=(time,moveX)=>{
        let peak=0;
        for (let i=0;i<Math.round(time*fps);i++) {
          b.v=speed;
          const previous=b.roll;
          drive(b,1/fps,{keys:new Set(),moveX,moveZ:0},{world});
          assert.ok(Math.abs(b.roll-previous)*fps < (moto?3.5:2.2));
          peak=Math.max(peak,Math.abs(b.roll));
        }
        return peak;
      };
      const tap=Math.max(run(.1,1),run(.6,0));
      peaks.push(tap);
      assert.ok(tap > .04 && tap < (moto ? .16 : .1));
      assert.ok(b.heading<0 && Math.abs(b.roll)<.004);
      run(1,1);
      assert.ok(b.roll > .2 && b.roll <= (moto ? .44 : .30));
      run(.2,-1);
      assert.ok(b.roll>0 && b.steer<0);
      run(.8,-1);
      assert.ok(b.roll<-.2);
      run(.6,0);
      assert.ok(Math.abs(b.roll)<.005);
    }
    assert.ok(Math.max(...peaks)-Math.min(...peaks)<.005);
  });
}

test('mount, roll by wheel circumference, shift, coast without pedalling, stop and remount', () => {
  const { sys, p, step } = rig();
  assert.match(sys.hint(), /nasednout/);
  assert.equal(sys.fleet.lamp.count, 0);
  assert.ok(sys.use());
  const b = p.bike, z = b.z;
  sys.draw(.02, 1);
  assert.equal(sys.fleet.count, 2);
  assert.equal(sys.fleet.lamp.count, 2);
  step(4);
  assert.ok(b.gear >= 2 && b.v > 6);
  assert.ok(Math.abs((z - b.z) - b.spin * BIKES[b.type].wheelR * b.scale) < 1e-6);
  assert.ok(bikeMix(b).chain > 0 && !bikeMix(b).pawl);
  const { crank, spin, v } = b;
  step(1, 0);
  assert.ok(b.v < v && b.v > 0 && b.spin > spin && b.crank === crank);
  assert.ok(bikeMix(b).pawl > 0 && !bikeMix(b).chain);
  step(.15, 1);
  assert.ok(bikeMix(b).shoe > 0 && !bikeMix(b).pawl);
  sys.use();
  step(2);
  assert.equal(p.bike, null);
  assert.equal(p.mesh.rotation.order, 'XYZ');
  assert.equal(p.speed, 0);
  assert.ok(Math.abs(p.pos.x - b.x) > .6);
  sys.draw(.01, 0);
  assert.ok(sys.use());
  assert.equal(p.bike.id, b.id);
  assert.equal(p.bike.z, b.z);
});

test('grade, surface, sprint, steering and lean follow the actual controls', () => {
  const speeds = [];
  for (const grade of [.09, 0, -.09]) {
    const { sys, p, step } = rig(grade);
    sys.use(); step(3);
    speeds.push(p.speed);
    assert.ok(Math.abs(p.y + p.pos.z * grade) < .04);
    assert.ok(Math.abs(p.bike.pitch - Math.atan(grade)) < .001);
  }
  assert.ok(speeds[0] < speeds[1] && speeds[1] < speeds[2]);
  const { sys, p, step, w } = rig();
  sys.use(); step(3, -1, 0, new Set(['ShiftLeft']));
  assert.ok(p.speed > speeds[1]);
  step(.4, -1, 1);
  assert.ok(p.bike.roll > .1 && p.heading < 0 && p.bike.steer > 0);
  w.surfaceY = () => ({ road: false });
  step(.3);
  assert.ok(bikeMix(p.bike).grit > 0);
  step(2, 0, 0, new Set(['Space']));
  assert.equal(p.speed, 0);
  assert.equal(bikeMix(p.bike).pawl, 0);
});

test('a thin wall stops the front wheel, a blocked exit leaves the player in control', () => {
  const { sys, p, w, step, alerts } = rig();
  p.boarding = {}; assert.equal(sys.use(), false); p.boarding = null;
  sys.use(); step(3);
  const b = p.bike, wall = b.z - 1;
  w.collide = (q, radius) => Math.abs(q.z - wall) < radius;
  sys.move(.25, { moveZ: -1, moveX: 0, keys: new Set() });
  assert.ok(b.hit > 4 && b.v === 0 && b.z - wall > .6);
  w.collide = () => true;
  sys.use(); step(.2, 0);
  assert.ok(p.bike && !b.stopping && alerts.length === 1);
  w.collide = q => q.x < b.x;
  sys.use(); step(.2, 0);
  assert.ok(!p.bike && p.pos.x > b.x);
});

test('people on the same road block the bike without receiving a car hit', () => {
  const { sys, p, step } = rig();
  sys.use();
  const ped = { state: 'walk', x: p.pos.x, y: 0, z: -6 };
  sys.env.peds.peds.push(ped);
  step(4);
  assert.ok(p.pos.z > -5 && p.speed < 1 && ped.state === 'walk');
  ped.y = 5; step(3);
  assert.ok(p.pos.z < -7);
});

test('rack eviction and rediscovery never duplicate or reclaim a ridden or reparked bike', () => {
  const { sys, p, w, step } = rig();
  const rack = { k: 'bikerack', p: [[10, 0]], a: 0 };
  const put = () => w.city.chunkIndex.set('0,0', { furniture: [rack, { ...rack }] });
  put(); p.pos.x = 11;
  sys.draw(.5, 0);
  sys.use(); step(3);
  const id = p.bike.id;
  assert.match(id, /^rack:/);
  w.city.chunkIndex.clear();
  sys.draw(.5, 0);
  assert.equal(sys.fleet.count, 1);
  put(); sys.draw(.5, 0);
  assert.equal(sys.fleet.count, 1);
  sys.use(); step(2);
  const z = p.pos.z;
  p.pos.z = 1000; sys.draw(.5, 0);
  assert.equal(sys.fleet.count, 0);
  p.pos.z = z; sys.draw(.5, 0);
  assert.equal(sys.shown.filter(o => o.id === id).length, 1);
  assert.equal(sys.nearest().z, z);
});

test('two riders agree on one claim, the peer poses and returns the same machine', () => {
  const a = rig(), b = rig();
  a.sys.use(); b.sys.use(); a.step(1);
  const packet = () => a.sys.room.packet(a.p.bike);
  const r = { uid: 'a', near: true, state: packet(), cit: makeCitizen({ archetype: 'm30' }),
    x: a.p.pos.x, y: a.p.y, z: a.p.pos.z, h: 0 };
  const peers = new Map([['a', r]]);
  const other = { uid: 'b', state: b.sys.room.packet(b.p.bike) };
  a.sys.sync({ uid: 'a', remotes: new Map([['b', other]]) });
  b.sys.sync({ uid: 'b', remotes: peers });
  assert.ok(a.p.bike && !b.p.bike);
  assert.ok(b.sys.room.pose(r, .05));
  b.sys.draw(.33, 1);
  assert.equal(b.sys.fleet.count, 2);
  assert.equal(r.cycle.id, a.p.bike.id);
  a.sys.use(); a.step(2);
  r.state = packet();
  b.sys.sync({ uid: 'b', remotes: peers });
  assert.equal(b.sys.room.pose(r, .05), false);
  assert.equal(r.cit.group.rotation.order, 'XYZ');
  assert.equal(b.sys.room.parked.size, 1);
  assert.equal(b.sys.room.taken.size, 0);
  r.state = { bike: ['rack:2:2', 2, 99, 1, NaN, 0, 0, 0, 0, 0] };
  const room = new BikeRoom();
  room.sync(peers, null, 'b');
  assert.equal(room.taken.size, 0);
});

test('a remote turn blends between sparse updates but resets on a bike change', () => {
  const room = new BikeRoom();
  const r = { uid:'a', x:0, y:0, z:0, h:0, cit:makeCitizen({archetype:'m30'}) };
  const peers = new Map([['a',r]]);
  const update = (id,angle) => {
    r.state = { bike:[id,1,0,1,0,angle,angle,0,0,0] };
    room.sync(peers,null,'b');
    assert.ok(room.pose(r,1/60));
  };
  update('rack:1:1',0);
  update('rack:1:1',.2);
  assert.ok(r.cycle.roll > 0 && r.cycle.roll < .1);
  for (let i=0;i<20;i++) room.pose(r,1/60);
  assert.ok(Math.abs(r.cycle.steer-.2)<.001);
  update('rack:2:2',-.2);
  assert.equal(r.cycle.roll,-.2);
});

test('paved cycle paths and cobbles override unsealed verge, road wins at the crossing', async () => {
  const { bikeSurface } = await import('../js/roadsurface.js');
  const { w } = rig();
  w.surfaceY = () => ({ road: false });
  const path = { s: 'cobble', w: 2, p: [[0, 0], [4, 0]] };
  const cell = { roads: [path] };
  w.city.chunkIndex.set('0,0', cell);
  assert.equal(bikeSurface(w, 1, 0, 0), 'sett');
  assert.equal(bikeSurface(w, 1, 4, 0), 'dirt');
  cell.roads.push({ ...path, s: 'asphalt', d: 1 });
  assert.equal(bikeSurface(w, 1, 0, 0), 'road');
});

test('passing traffic on a different level is harmless, a side impact frees the rider', () => {
  const { sys, p, w, step } = rig();
  sys.use();
  const car = { heading: 1.57, x: p.pos.x, z: p.pos.z, speed: 10, y: 6, len: 4, wid: 2 };
  w.carHulls = () => [car];
  p.tumble = (x, z) => { p.fall = [x, z]; };
  step(.1, 0);
  assert.ok(p.bike);
  car.y = 0;
  step(.1, 0);
  assert.ok(!p.bike && p.fall[0] < -4);
  assert.equal(sys.room.parked.size, 1);
});
