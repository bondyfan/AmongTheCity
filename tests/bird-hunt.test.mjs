import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { Birds } = await import('../js/birds.js');
const { FALL_ROWS } = await import('../js/birdhunt.js');
const { BIRD_MAX } = await import('../js/birdmodel.js');
const { KIND, SPECIES } = await import('../js/birdsites.js');
const { MODE } = await import('../js/birdflight.js');
const { PATTERN } = await import('../js/birdfeathers.js');
const { FootCombat } = await import('../js/foot-combat.js');
const { Armory } = await import('../js/armory.js');
const { shotPath, trace } = await import('../js/foot-trace.js');

const here = {x: 0, z: 0}, up = {x: 0, y: 1, z: 0}, forward = {x: 0, y: 0, z: -1};
function habitat({height = 0, canopy = 0, hour = 12, focus = here} = {}) {
  const env = {city: {chunkIndex: new Map()}, hourOf: () => hour,
    world: {terrain: {heightAt: () => height}, canopy: {heightAt: () => canopy}, walkY: () => height}};
  const birds = new Birds(new THREE.Scene(), env);
  env.world.birds = birds;
  function tick(seconds, step = 1/60, pos = focus) {
    for (let i = 0; i < Math.round(seconds/step); i++) birds.update(step, pos);
  }
  tick(.1);
  return {birds, world: env.world, tick};
}

function seat(birds, n = 1, species = 'pigeon') {
  const cand = {kind: KIND.LAMP, x: 0, y: 2, z: -8, dx: 1, dz: 0, len: 4};
  const f = {id: 44, seed: 33, species, n, home: cand, cand, x: cand.x, z: cand.z, sp: SPECIES[species], roam: 90};
  birds.flocks.set(f.id, f);
  birds._seat(f);
  birds.update(1/60, here);
  return f;
}

function center(birds, b) {
  const m = new THREE.Matrix4();
  birds.mesh.getMatrixAt(b.row, m);
  return new THREE.Vector3(0, .108, 0).applyMatrix4(m);
}

function checkRows(birds) {
  assert.ok(birds.count <= BIRD_MAX);
  assert.equal(birds.mesh.count, birds.count);
  for (const [i, b] of birds.live.entries()) {
    assert.equal(b.row, i);
    assert.equal(birds.kind.getX(i), PATTERN[b.sp.key] * (b.fall ? -1 : 1));
  }
  assert.ok(birds.mesh.instanceMatrix.array.every(Number.isFinite));
}

test('live bird competes with hard cover, only the winning ray can hurt it', () => {
  const {birds, world, tick} = habitat();
  const flock = seat(birds, 3), b = flock.birds[1];
  const eye = new THREE.Vector3(.2, 1.7, 0), shoulder = new THREE.Vector3(0, 1.4, 0);
  const d = center(birds, b).sub(eye).normalize();
  const path = () => shotPath(world,eye,d,shoulder,40,[],[{}]);
  assert.equal(path().hit.object, b);
  assert.equal(path().hit.kind, 'bird');
  assert.equal(trace(world,eye,d,40), null, 'noncombat probe');
  assert.equal(birds.trace(eye,d,4), null, 'out of range');
  world.buildingHitAt = (x,y,z) => z < -3 && z > -4;
  assert.equal(path().hit.kind, 'wall');
  assert.equal(b.mode, MODE.SEAT);
  delete world.buildingHitAt;
  const {hit} = path();
  const packet = hit.source.hit(hit.object, hit.direction);
  assert.equal(packet.species, 'pigeon');
  assert.equal(birds.hit(b,d), null, 'multiple pellets cannot kill the same bird twice');
  assert.equal(birds.trace(eye,d,40), null);
  assert.equal(birds.hunt.falls.size, 1);
  assert.equal(b.mode, MODE.GONE);
  tick(1);
  assert.ok(flock.birds.some(q => q !== b && q.mode === MODE.FLY));
  tick(8);
  assert.equal([...birds.hunt.falls][0].resting, true);
  checkRows(birds);
});

test('scoped AWP hits a bird in a passing flight, emits a single replay, retains momentum then settles', () => {
  const {birds, world, tick} = habitat({height: 5});
  const b = birds.live.find(b => b.sky && b.mode === MODE.FLY);
  assert.ok(b);
  const at = center(birds,b);
  const player = {pos:{x:at.x,z:at.z+48},y:5,heading:0};
  const camera = new THREE.PerspectiveCamera(8,1,.05,480);
  camera.position.set(player.pos.x+.38,6.65,player.pos.z+1);
  camera.lookAt(at);
  const events = [], messages = [], arms = new Armory();
  arms.equip(3,false);
  arms.zoom = 1;
  const f = Object.assign(Object.create(FootCombat.prototype), {
    arms,world,hands:{},combat:{targets:[{}],now:1},cars:()=>[],sounds:{fire(){}},fx:{fire(){}},
    stats:{shots:0,hunted:0},hud:{feedback:s=>messages.push(s)},emit:e=>events.push(e),
  });
  f.fire(player,camera,0);
  assert.equal(f.stats.hunted,1);
  assert.ok(messages[0].includes(birds.name(b.sp.key)));
  const hunts=events.filter(e=>e.type==='hunt');
  assert.equal(hunts.length,1);
  const p=hunts[0].row;
  assert.equal(p.id,b.id);
  const fallen=[...birds.hunt.falls][0];
  const other=habitat({height:5});
  assert.equal(other.birds.remote(JSON.parse(JSON.stringify(p))),true);
  assert.equal(other.birds.remote(p),false);
  assert.equal(other.birds.live.find(q=>q.id===b.id).mode,MODE.GONE);
  tick(.4);
  assert.ok(fallen.y < p.y && fallen.y > 5);
  assert.ok((fallen.x-p.x)*b.vx+(fallen.z-p.z)*b.vz > 0);
  assert.ok(Math.abs(fallen.bank - p.bank) > .4);
  assert.ok(fallen.amp < b.amp);
  assert.equal(b.mode, MODE.GONE, 'the shared sky clock must not revive it next frame');
  tick(8.6);
  other.tick(9,1/30);
  const remote=[...other.birds.hunt.falls][0];
  assert.ok(fallen.resting && remote.resting);
  assert.equal(fallen.y,5 + .06*b.sp.size);
  assert.ok(Math.hypot(fallen.x-remote.x,fallen.z-remote.z)<.2);
  assert.deepEqual([fallen.vx,fallen.vy,fallen.vz,fallen.amp],[0,0,0,0]);
  const rest = {...fallen};
  tick(3);
  assert.equal(rest.x,fallen.x);
  assert.equal(rest.bank,fallen.bank);
  tick(60,1/15);
  assert.equal(birds.hunt.falls.size,0);
  checkRows(birds);
});

test('a takeoff remains hittable mid-flight and a body stays on a roof after its flock departs', () => {
  const {birds,tick} = habitat();
  const f = seat(birds,1,'crow'), b = f.birds[0];
  birds.scare(0,0);
  tick(1.3);
  assert.equal(b.mode, MODE.FLY);
  const at = center(birds,b);
  const hit = birds.trace({...at,y:0},up,30);
  assert.equal(hit.object,b);
  birds.topAt=()=>3;
  birds.hit(b,up);
  tick(7);
  const fallen=[...birds.hunt.falls][0];
  assert.equal(f.birds,null);
  assert.ok(fallen.resting);
  assert.equal(fallen.y,3+.06*SPECIES.crow.size);
  assert.equal(birds.hit(fallen,up),null);
  checkRows(birds);
});

test('daylight over woodland gives shared circling hawks and occasional eagles, both shootable', () => {
  assert.equal(habitat({canopy:0}).birds.sky.raptors.size,0);
  assert.equal(habitat({canopy:14,hour:1}).birds.sky.raptors.size,0);
  const {birds,tick}=habitat({canopy:14}), other=habitat({canopy:14});
  const seen=new Set();
  for(let i=0;i<42 && seen.size<2;i++) {
    const focus={x:i*680,z:0};
    tick(2,1/15,focus);other.tick(2,1/15,focus);
    for(const [seed,b] of birds.sky.raptors) {
      const o=other.birds.sky.raptors.get(seed);
      assert.equal(b.id,o.id);
      assert.equal(b.x,o.x);
      if (seen.has(b.sp.key)) continue;
      assert.ok(b.y>14 && Math.abs(b.bank)>.01);
      const at=center(birds,b);
      const hit=birds.trace({...at,y:0},up,90);
      assert.equal(hit.object,b);
      birds.scare(b.x,b.z);
      tick(.4,1/30,focus);other.tick(.4,1/30,focus);
      assert.ok(b.lift>0 && b.y>o.y);
      assert.ok(birds.hit(b,up));
      seen.add(b.sp.key);
    }
    tick(1/60,1/60,focus);other.tick(1/60,1/60,focus);
    checkRows(birds);
  }
  assert.deepEqual(seen,new Set(['hawk','eagle']));
});

test('remote events reject invalid data, repeated messages and impossible ranges, keeping the draw pool bounded', () => {
  const {birds,tick}=habitat();
  const packet={id:'s:54:1',species:'pigeon',x:0,y:20,z:0,vx:8,vy:0,vz:3,yaw:0,pitch:0,bank:0,seed:.3,spread:1};
  for (const change of [{x:400},{vy:Infinity},{vx:82},{y:NaN},{species:'__proto__'},{id:'missing'},{spread:8}]) {
    assert.equal(birds.remote({...packet,...change}),false);
  }
  birds.enabled=false;
  assert.equal(birds.remote(packet),false);
  birds.enabled=true;
  for(let i=0;i<80;i++) assert.equal(birds.remote({...packet,id:'s:'+i+':1'}),true);
  tick(.2);
  assert.equal(birds.hunt.falls.size,FALL_ROWS);
  checkRows(birds);
  tick(2,1/15,{x:900,z:0});
  assert.equal(birds.hunt.falls.size,0);
  checkRows(birds);
  birds.dispose();
  assert.equal(birds.scene.children.length,0);
});
