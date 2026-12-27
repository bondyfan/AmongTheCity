import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
register(new URL('./three-alias.mjs', import.meta.url));

const { driveMoto, startMotor } = await import('../js/motocross/drive.js');
const { MX, YZ } = await import('../js/motocross/spec.js');
const { engineMix, MotoSound } = await import('../js/motocross/sound.js');
const { climate } = await import('../js/climate.js');
const { clearance } = await import('../js/bikedrive.js');

function rig(road = false, height = () => 0) {
  const b = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, gear: 0, steer: 0, spin: 0, v: 0,
    floor: 0, stand: 1, scale: .9, sampleIn: 0, type: MX };
  const world = { city: { chunkIndex: new Map() }, supportY: height, heightAt: height,
    surfaceY: (x, z) => ({ road, y: height(x,z) }), collide: () => false };
  const env = { world };
  assert.ok(clearance(env, b, 0, 0, 0));
  startMotor(b);
  function step(seconds, moveZ = -1, moveX = 0, held = [], fps = 60) {
    const input = { moveZ, moveX, keys: new Set(held) };
    for (let i = 0; i < Math.round(seconds * fps); i++) driveMoto(b, 1 / fps, input, env);
  }
  return { b, step, world };
}

test('YZ250F shifts five speeds and cuts the engine note on each upshift', () => {
  const { b, step } = rig(true);
  assert.ok(engineMix(b).idle[0] > .2 && !engineMix(b).race[0]);
  const changes = [];
  for (let i = 0; i < 600; i++) {
    const last = b.gear, pitch = b.rpm;
    step(1 / 60);
    if (b.gear > last) {
      assert.ok(b.cut > 0);
      step(.1);
      assert.ok(b.rpm < pitch);
      changes.push(b.gear);
    }
  }
  assert.deepEqual(changes, [1,2,3,4]);
  assert.ok(b.v > 26 && b.v <= 35 && engineMix(b).race[0] > .44);
  step(4, 1);
  assert.equal(b.v, 0);
  assert.equal(b.gear, 0);
  assert.ok(b.rpm < 2100);
});

test('opening, cutting and releasing the throttle change the timbre at the same RPM', () => {
  const { b } = rig();
  for (const rpm of [1950, 3300, 4950, 7300, 9000, 11300, 13600]) {
    for (const throttle of [0, .45, 1]) {
      const mix = engineMix({ ...b, rpm, throttle });
      let energy = 0;
      for (const [layer, [gain, rate]] of Object.entries(mix)) {
        assert.ok(Number.isFinite(gain) && gain >= 0 && rate > 0);
        if (!layer.includes('_')) energy += gain * gain;
      }
      assert.ok(energy > .08 && energy < .95);
    }
  }
  b.rpm = 11200;
  const gas = engineMix({ ...b, throttle: 1 });
  const shift = engineMix({ ...b, throttle: 1, cut: .05 });
  const coast = engineMix(b);
  assert.equal(gas.race[1], coast.race[1]);
  assert.ok(gas.race[0] > 3 * shift.race[0]);
  assert.ok(coast.overrun[0] > 3 * gas.overrun[0]);
});

test('the release sample plays once after a loaded roll-off, ignoring shifts and throttle flutter', async t => {
  const { b } = rig();
  const releases = [];
  t.mock.method(globalThis, 'fetch', async path => ({
    arrayBuffer: () => readFile(new URL('../public/' + path, import.meta.url)),
  }));
  const ctx = {
    currentTime: 0, decodeAudioData: data => data,
    createGain: () => ({ connect() {}, gain: { setTargetAtTime() {} } }),
    createBufferSource: () => ({ connect: node => node, start() {}, stop() {}, playbackRate: { setTargetAtTime() {} } }),
  };
  const m = new MotoSound(() => ({ ctx, master: {} }));
  m.mount();
  await Promise.all(m.samples.values());
  assert.deepEqual(Object.keys(m.voices).sort(), Object.keys(engineMix(b)).sort());
  assert.ok(m.release?.length && m.jump_land?.length);
  t.after(() => m.stop());
  m.once = (buffer, gain, rate) => {
    assert.equal(buffer, m.release);
    releases.push({ gain, rate });
  };
  function tick(t, throttle, rpm, cut = 0) {
    m.ctx.currentTime = t;
    m.update({ ...b, throttle, rpm, cut });
  }
  tick(0, 1, 4150);
  tick(.25, 0, 3600);
  tick(.5, 1, 11900);
  tick(.55, 1, 9500, .07);
  tick(.6, .48, 9400);
  assert.equal(releases.length, 0);
  tick(.75, .1, 9100);
  tick(.85, 0, 8800);
  tick(1, .9, 8900);
  tick(1.1, 0, 8800);
  assert.equal(releases.length, 1);
  tick(2, 1, 12300);
  tick(2.2, 0, 11800);
  assert.equal(releases.length, 2);
  assert.ok(releases[1].gain > releases[0].gain && releases[1].rate > releases[0].rate);
});

test('road steering enters a city corner promptly without a larger lean or a long release', t => {
  const { snow, wet } = climate;
  t.after(() => Object.assign(climate,{snow,wet}));
  climate.snow = climate.wet = 0;
  for (const fps of [20,60,120]) {
    const {b,step}=rig(true);
    b.stand=b.roll=0;
    const tick=steer=>{
      b.v=60/3.6;
      step(1/fps,0,steer,[],fps);
    };
    for(let i=0;i<fps/4;i++) tick(1);
    assert.ok(-b.heading>.16 && -b.heading<.23);
    for(let i=0;i<fps*1.25;i++) tick(1);
    assert.ok(-b.heading>Math.PI/2 && -b.heading<1.7);
    assert.ok(b.roll>.25 && b.roll<.4);
    const atRelease=b.heading;
    for(let i=0;i<fps*.25;i++) tick(0);
    assert.ok(Math.abs(atRelease-b.heading)<.08 && Math.abs(b.steer)<.002);
  }
});

test('partial steering preserves fine control and swapping sides quickly changes course', () => {
  const run = amount => {
    const {b,step}=rig(true);
    for (let i=0;i<30;i++) { b.v=14; step(1/60,0,amount); }
    return {b,step};
  };
  const {b,step}=run(1);
  assert.ok(Math.abs(run(.25).b.heading/b.heading-.25)<.02);
  step(.1,0,-1);
  assert.ok(b.steer<0 && b.roll>0);
  const old=b.heading;
  step(.1,0,-1);
  assert.ok(b.heading>old+.05);
});

test('loose soil and snow affect drive, rear slip, steering and braking independently', () => {
  const results = [];
  try {
    for (const [road,snow] of [[true,0],[false,0],[false,1]]) {
      climate.snow = snow;
      const { b, step } = rig(road);
      step(1,-1,.4);
      const { v, wheelSlip, surface } = b;
      b.v = 12;
      step(.5,1);
      results.push({ v, wheelSlip, surface, coast: b.v });
    }
  } finally { climate.snow = 0; }
  const [a,d,s] = results;
  assert.deepEqual(results.map(r => r.surface), ['road','dirt','snow']);
  assert.ok(a.v > d.v && d.v > s.v && s.v > 2);
  assert.ok(a.wheelSlip < d.wheelSlip && d.wheelSlip < s.wheelSlip);
  assert.ok(s.coast > a.coast);
});

test('rear lock lets the tail step out, countersteer recovers, throttle lifts the fork', () => {
  const { b, step } = rig();
  step(1.1);
  const rear = b.rearSpin;
  step(.32,0,1,['Space']);
  assert.equal(b.rearSpin, rear);
  assert.ok(b.drift > .3 && b.roll > .2 && b.heading < 0);
  step(.12,-1,-1);
  step(.5,-1,0,['ShiftLeft']);
  assert.ok(Math.abs(b.drift) < .02 && b.lift > .32 && b.y > .18);
  step(.8, 0);
  assert.ok(b.lift < .01 && b.y < .03 && b.crank > .5);
});

test('a hillside crest launches the frame, both wheels settle after touchdown', () => {
  for (const fps of [20, 60, 120]) {
    const { b, step } = rig(false, (x,z) => Math.min(-z * .26, 4));
    let flight = 0, hit = 0, squat = 0;
    for (let i=0; i<fps*5; i++) {
      step(1/fps,-1,0,[],fps);
      flight = Math.max(flight, b.y - b.floor);
      hit = Math.max(hit, b.impact);
      squat = Math.max(squat,b.squat);
    }
    assert.ok(flight > .12 && hit > 1 && squat > .04, JSON.stringify({fps,flight,hit,squat}));
    assert.ok(!b.air && Math.abs(b.y - 4) < .04);
  }
});

test('swept probes stop before a trunk even on a long frame', () => {
  const { b, world, step } = rig();
  step(2);
  const z = b.z - 1.7;
  world.collide = (p,r) => Math.abs(p.z-z) < r;
  step(.2,-1,0,[],5);
  assert.ok(b.hit > 9 && b.v === 0 && b.z - z > YZ.frontF * b.scale);
});

const THREE = await import('three');
const { SkidMarks } = await import('../js/skidmarks.js');
const { makeCitizen } = await import('../js/citizen.js');
const { PlayerBikes } = await import('../js/playerbike.js');
const { BikeRoom } = await import('../js/bikeroom.js');
const { Travel } = await import('../js/first-person/travel.js');
const { MotoFleet } = await import('../js/motocross/model.js');

test('the drawn front and rear tread cut into powder under power and on overrun', t => {
  const old = climate.snow;
  t.after(() => { climate.snow = old; });
  climate.snow = 1;
  const slope = .05, height = (x,z) => -slope*z;
  const { b, step } = rig(false,height);
  const fleet = new MotoFleet(new THREE.Scene()), v = new THREE.Vector3();
  b.v = 8;
  step(.5);
  for (const throttle of [-1,0,-1]) {
    step(.25,throttle);
    fleet.begin();
    fleet.put(b);
    const {front,rear,body,shade} = fleet.slots[0];
    body.updateMatrixWorld(true);
    assert.ok(!b.air && !b.lift && b.snow > .85);
    assert.ok(shade.visible && shade.material.isMeshBasicMaterial);
    for (const mesh of [front,rear]) {
      const positions = mesh.geometry.attributes.position;
      let cut = -Infinity;
      for (let i=0; i<positions.count; i++) {
        v.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld);
        cut = Math.max(cut,height(v.x,v.z)-v.y);
      }
      assert.ok(cut > .025 && cut < .13,'powder penetration '+cut);
    }
  }
  climate.snow = 0;
  step(.9,0);
  assert.equal(b.front.rut,0);
  assert.equal(b.rear.rut,0);
});

function snowRide(t) {
  const { b, world } = rig();
  const old = climate.snow;
  climate.snow = 1;
  const marks = new SkidMarks(new THREE.Scene());
  t.after(() => { climate.snow = old; marks.dispose(); });
  const frame = () => marks.update(.04, null, world, b);
  b.v = 8;
  frame();
  const segments = [], { ruts } = marks.snow;
  const add = ruts.add.bind(ruts);
  ruts.add = (chain, from, to, dx, dz, distance, width, slip, pitch) => {
    segments.push({ x: to.x, z: to.z, start: from.z, width, slip, pitch });
    add(chain, from, to, dx, dz, distance, width, slip, pitch);
  };
  function move() {
    b.z -= .32;
    assert.equal(frame(), 0); // isolated from the car audio
  }
  return { b, world, marks, segments, ruts, move };
}

test('only the loaded front tyre parts deep powder in front of a bare rear tyre', async t => {
  const { Roost } = await import('../js/motocross/roost.js');
  const { publishWheels } = await import('../js/offroad-contact.js');
  const { b } = rig();
  const spray = new Roost(new THREE.Scene());
  t.after(() => spray.snow?.dispose());
  b.v = 8;
  for (const p of [b.front,b.rear]) Object.assign(p,{x:0,y:0,sx:0,sz:0,grounded:true,depth:0});
  Object.assign(b.front,{depth:1,rut:.08});
  function advance() {
    b.z -= .2;
    b.front.z = b.z-.7;
    b.rear.z = b.z+.65;
    publishWheels(b,b.terrain);
    spray.step(.025,b);
  }
  advance();
  advance();
  assert.ok(spray.snow.n>0);
  for (const particle of spray.snow.particles.slice(0,spray.snow.n)) {
    assert.ok(particle.z < b.z && particle.y < .1);
  }
  spray.snow.clear();
  b.front.grounded = false;
  advance();
  assert.equal(spray.snow.n,0);
});

test('one narrow line on a straight, two motorcycle contacts in a slide and no duplicate spray', t => {
  const { b, marks, segments, move, ruts } = snowRide(t);
  move();
  const [front, rear] = segments;
  assert.equal(segments.length, 2);
  assert.ok(front.x === 0 && rear.x === 0 && front.z < b.z && rear.z > b.z);
  assert.ok(front.width < rear.width && rear.width < .07);
  assert.ok(front.pitch > rear.pitch && rear.pitch > .35);
  assert.ok(ruts.mesh.geometry.attributes.uv.getX(4) > .5);
  b.heading = .17;
  b.slip = .9;
  move();
  assert.ok(segments[2].x < 0 && segments[3].x > 0);
  assert.ok(segments[3].width > rear.width && segments[3].slip === .9);
  assert.ok(ruts.mesh.visible && ruts.data.array.every(Number.isFinite));
  assert.equal(marks.snow.spray.n, 0);
});

test('wheelies, flight, bare ground and resets break the right motorcycle tracks', t => {
  const { b, world, marks, ruts, segments, move } = snowRide(t);
  b.lift = .25;
  move(); move();
  assert.equal(segments.length, 2);
  assert.ok(segments.every(s => s.width === YZ.rearHalf * b.scale));
  b.lift = 0;
  move();
  assert.equal(segments.length, 3);
  move();
  assert.equal(segments.length, 5);
  b.air = true;
  move(); move();
  b.air = false;
  move();
  b.z -= 20;
  move();
  world.stores = { covered: () => true };
  move(); move();
  world.stores = null;
  move();
  assert.equal(ruts.count, 5);
  move();
  assert.equal(ruts.count, 7);
  assert.ok(segments.every(s => Math.abs(s.start - s.z) < .33));
  marks.update(1, null, world);
  assert.equal(ruts.count, 7);
  marks.update(151, null, world);
  assert.equal(ruts.mesh.visible, false);
  move(); move();
  assert.equal(ruts.count, 2);
  climate.snow = 0;
  move();
  assert.equal(ruts.count, 0);
});

test('switching from motorcycle to car keeps old prints but starts separate car tracks', t => {
  const { world, marks, ruts, move } = snowRide(t);
  move();
  const { geometry } = ruts.mesh;
  const start = geometry.index.getX(geometry.drawRange.count);
  const car = { speed: 8, x: 7, y: 0, z: 0, heading: 0, wid: 1.8, len: 4.3 };
  marks.update(.04, car, world);
  assert.equal(ruts.count, 2);
  car.z -= .32;
  assert.ok(marks.update(.04, car, world) > .9);
  assert.equal(ruts.count, 4);
  const { position, uv } = geometry.attributes;
  assert.ok(uv.getX(start + 4) < .5 && position.getX(start + 4) > 5);
  move();
  assert.equal(ruts.count, 4);
  move();
  assert.equal(ruts.count, 6);
});

test('narrow tread stays centred at Provodov world coordinates', t => {
  const { b, move, ruts } = snowRide(t);
  b.x = 140448.8;
  b.z = 96618.1;
  move(); move();
  const p = ruts.mesh.geometry.attributes.position;
  const origin = ruts.mesh.position;
  assert.ok(Math.abs((p.getX(4) + p.getX(5)) / 2 + origin.x - b.x) < .0001);
  assert.ok(Math.abs(p.getZ(14) + origin.z - (b.z - YZ.frontF * b.scale)) < .0001);
  for (let i = 3; i <= 7; i++) assert.ok(p.getX(i) > p.getX(i - 1));
});

function playerAt(x,z) {
  const scene = new THREE.Scene();
  const c = makeCitizen({archetype:'m30'});
  c.group.scale.setScalar(.9);
  const p = {pos:{x,z},y:0,heading:0,mesh:c.group,_cit:c,canReskin:()=>true};
  const {world}=rig();
  const bikes = new PlayerBikes(scene,world,p,null,null,null,()=>{},()=>{});
  bikes.draw(.05,0);
  return {p,bikes,world};
}

test('Provodov offers the YZ, posing both cameras, parking and reclaiming one bike', () => {
  const {p,bikes}=playerAt(140448.8,96618.1);
  assert.match(bikes.hint(), /Yamaha YZ250F/);
  assert.ok(bikes.use());
  const b=p.bike;
  bikes.move(.05,{moveX:0,moveZ:-1,keys:new Set()});
  bikes.draw(.4,0);
  assert.equal(bikes.motos.count,1);
  assert.equal(bikes.fleet.count,0);
  assert.ok(p.mesh.getObjectByName('MX helmet'));
  const model=bikes.motos.slots[0];
  model.body.updateMatrixWorld(true);
  for (const mesh of Object.values(model)) {
    assert.ok(mesh.matrixWorld.elements.every(Number.isFinite));
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  const view=new Travel(), camera=new THREE.PerspectiveCamera();
  assert.ok(view.select(p));
  view.frame(camera,p,0,.26);
  assert.ok(camera.position.y>1.1 && camera.position.y<1.9);
  const room=new BikeRoom();
  const r={uid:'a',state:bikes.room.packet(b),near:true,cit:makeCitizen({archetype:'m30'}),x:b.x,z:b.z,y:b.y,h:b.heading};
  const peers=new Map([['a',r]]);
  room.sync(peers,null,'b');
  assert.ok(room.pose(r,.05));
  assert.equal(r.cycle.type,MX);
  bikes.use();
  bikes.move(.1,{moveX:0,moveZ:0,keys:new Set()});
  assert.equal(p.bike,null);
  assert.ok(!p.mesh.getObjectByName('MX helmet'));
  r.state=bikes.room.packet(null);
  room.sync(peers,null,'b');
  assert.equal(room.pose(r,.03),false);
  assert.equal(room.parked.size,1);
  bikes.draw(.4,0);
  assert.equal(bikes.motos.count,1);
  assert.equal(bikes.nearest().id,b.id);
  assert.ok(bikes.use());
  assert.equal(p.bike.rev,3);
  bikes.leave();
  Object.assign(p.pos,{x:140357.94,z:96618.1});
  bikes.draw(.4,0);
  assert.equal(bikes.motos.count,1);
  assert.equal(bikes.nearest().id,'mx:provodov-trat');
});

test('riding switches on the lenses, brakes brighten the tail locally and on the peer, parking turns them off', () => {
  const {p,bikes}=playerAt(140448.8,96618.1);
  const slot=bikes.motos.slots[0];
  assert.ok(!slot.head.visible && !slot.tail.visible);
  assert.ok(bikes.use());
  bikes.draw(.05,0);
  assert.ok(slot.head.visible && slot.tail.visible);
  const red=slot.tail.material.color.r;
  assert.equal(bikes.fleet.lamp.count,0);
  bikes.draw(.05,1);
  assert.equal(bikes.fleet.lamp.count,2);
  bikes.move(.05,{moveX:0,moveZ:1,keys:new Set()});
  bikes.draw(.05,1);
  assert.ok(slot.tail.material.color.r>red*2);
  const room=new BikeRoom(), r={uid:'a',cit:makeCitizen({archetype:'m30'}),x:p.pos.x,y:p.y,z:p.pos.z,h:0};
  const peers=new Map([['a',r]]);
  const send=()=>{
    r.state=bikes.room.packet(p.bike);
    room.sync(peers,null,'b');
    assert.ok(room.pose(r,.04));
    assert.ok(r.cycle.lit);
    return r.cycle.brake;
  };
  assert.equal(send(),1);
  bikes.move(.05,{moveX:0,moveZ:0,keys:new Set()});
  assert.equal(send(),0);
  bikes.leave();
  bikes.draw(.05,1);
  assert.ok(!slot.head.visible && !slot.tail.visible);
  assert.equal(bikes.fleet.lamp.count,0);
});

test('a hard impact drops the rider, parks the motorcycle and silences its engine', () => {
  const {p,bikes,world}=playerAt(140448.8,96618.1);
  bikes.use();
  const b=p.bike;
  b.v=12; b.heading=0;
  p.tumble=(x,z)=>{p.impact=[x,z]};
  const wall=b.z-1.6;
  world.collide=(q,r)=>Math.abs(q.z-wall)<r;
  bikes.move(.12,{moveZ:-1,moveX:0,keys:new Set()});
  assert.equal(p.bike,null);
  assert.ok(p.impact[1]<-3);
  assert.equal(bikes.room.parked.get(b.id).y,b.floor);
  assert.ok(!bikes.motor.bus);
});

test('unstreamed unpaved tracks retain loose grip until the material mesh arrives', () => {
  const {world,step,b}=rig(true);
  world.surfaceY=(x,z,y,track)=>{
    if(track)track.loose=.56;
    return {road:true,y:0};
  };
  step(.1);
  assert.equal(b.surface,'dirt');
  assert.ok(b.loose>.5);
});

test('woodland polygons classify orthophotos while leaving clearings and mapped roads alone', () => {
  const {world,step,b}=rig();
  const g={t:'wood',o:[[-5,-8],[6,-8],[6,9],[-5,9]]};
  for(const key of ['0,0','0,-1'])world.city.chunkIndex.set(key,{green:[g]});
  step(.1,0);
  assert.equal(b.surface,'forest');
  const grip=b.gripR;
  g.i=[[[-2,-2],[2,-2],[2,2],[-2,2]]];
  step(.1,0);
  assert.equal(b.surface,'dirt');
  assert.ok(b.gripR>grip);
  g.i=[];
  world.surfaceY=()=>({road:true,y:0});
  step(.1,0);
  assert.equal(b.surface,'road');
});
