import test from 'node:test';
import assert from 'node:assert/strict';
import { byName, inserts } from '../js/welcome/film/cut.js';
import { contact, drives, heading, HIT, streetTime, suspension } from '../js/welcome/film/pursuit/motion.js';
import { clearJunction } from '../js/welcome/film/pursuit/traffic.js';

const duration = byName.pursuit.duration;
const speed = p => Math.hypot(p.vx, p.vz);
const offset = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

test('A scheduled bus cannot mask the crash, even on a multi-step frame or a skip', async ()=>{
  const bus = {x:340,z:-242,mesh:{visible:true},speed:11};
  const van = {x:214,z:-197,mesh:{visible:true}};
  const outside = {x:25,z:-122,mesh:{visible:true}};
  const prior = {x:340,z:-242,mesh:{visible:false}};
  const cars = new Set([bus,prior,outside]);
  const shadow = {visible:true}, lamps = {visible:false};
  const view = clearJunction({traffic:{cars},vehicles:{_blobs:shadow,_rear:{mesh:lamps}}},342.5,-243.7);
  const visible = ()=>[bus.mesh,van.mesh,outside.mesh,prior.mesh,shadow,lamps].map(o=>o.visible);
  const initial = visible();
  view.frame();
  cars.add(van);
  view.frame();
  assert.deepEqual(visible(),[false,false,true,false,false,false]);
  assert.deepEqual([bus.x,bus.z,bus.speed,cars.size],[340,-242,11,4]);
  await Promise.resolve();
  assert.deepEqual(visible(),initial);
  view.frame();
  view.restore();
  assert.deepEqual(visible(),initial);
  bus.mesh.visible=false;
  await Promise.resolve();
  assert.equal(bus.mesh.visible,false);
});

// Project the four car footprints on both pairs of body axes. The
// corners of these rectangles include some air around each bumper.
function clearance(a,b) {
  const u = heading(a), v = heading(b);
  const extent = angle => 2.345*Math.abs(Math.cos(angle))+.915*Math.abs(Math.sin(angle));
  return Math.max(...[u,v,u+Math.PI/2,v+Math.PI/2].map(angle =>
    Math.abs((a.x-b.x)*Math.cos(angle)+(a.z-b.z)*Math.sin(angle)) -
      extent(u-angle) - extent(v-angle)));
}

test('One overhead pursuit, the bend before the sound cue, two colliding patrols',()=>{
  assert.deepEqual(inserts.filter(c=>c.name==='pursuit'),[byName.pursuit]);
  assert.equal(drives.length,4);
  const [runner,first,second,third] = drives;
  assert.ok(runner(4.8).slip>.4 && runner(0).vx>20 && runner(duration).vz>20);
  assert.equal(streetTime(6),HIT);
  assert.ok(streetTime(6.25)-HIT<.22);
  const a=first(HIT), b=second(HIT);
  assert.ok(Math.abs(clearance(a,b))<.16);
  assert.ok(offset(a,contact)<1.6 && offset(b,contact)<2.5);
  for (const drive of [first,second]) {
    const before=drive(HIT-.0001), hit=drive(HIT);
    assert.ok(offset(before,hit)<.003);
    assert.ok(Math.abs(heading(before)-heading(hit))<.001);
    assert.ok(Math.hypot(hit.vx-before.vx, hit.vz-before.vz)>5);
    assert.ok(offset(hit,drive(HIT+.4))>1);
    assert.ok(speed(drive(duration))<.01);
  }
  assert.ok(third(duration).vz>14 && third(duration).z>30);
});

test('The driver and the avoiding patrol remain clear through the entire turn',()=>{
  for(let i=0;i<=Math.round(duration*120);i++) {
    const t=streetTime(i/120);
    const cars=drives.map(drive=>drive(t));
    for (const [a,b] of [[0,1],[0,2],[0,3],[1,3],[2,3]]) {
      assert.ok(clearance(cars[a],cars[b])>0,'overlap of '+a+' and '+b+' at '+t);
    }
    if (t<HIT-.03) assert.ok(clearance(cars[1],cars[2])>0,'premature contact at '+t);
  }
});

test('Car poses can be rehearsed, rewound and sampled again after an impact',()=>{
  for(const drive of drives){
    const pose=suspension(drive,2.7);
    const first=pose(0), after=pose(HIT+.16);
    for(let i=0;i<=Math.round(duration*60);i++)assert.ok(pose(i/60).every(Number.isFinite));
    assert.deepEqual(pose(0),first);
    assert.deepEqual(pose(HIT+.16),after);
  }
});
