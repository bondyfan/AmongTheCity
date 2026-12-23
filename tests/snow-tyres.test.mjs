import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { climate } from '../js/climate.js';
import { SnowRoll, snowBand } from '../js/snow-audio.js';
register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { SkidMarks } = await import('../js/skidmarks.js');
const { SnowContact, snowCover } = await import('../js/snow-contact.js');
const { SURF, surfaceMaterial } = await import('../js/surfaces.js');
const { orthoDetail } = await import('../js/orthodetail.js');
const { driveStep } = await import('../js/vehicles.js');

const dt = 1/50;
const close = (x, y, e = 1e-5) => assert.ok(Math.abs(x - y) < e, x + ' vs ' + y);
const field = { surfaceY: () => ({ y: 0, road: false }), collide: () => false };
function fixture(t) {
  const old = climate.snow;
  climate.snow = 1;
  const scene = new T.Scene(), marks = new SkidMarks(scene);
  const car = { kind: 'octavia', x: 0, y: 0, z: 0, speed: 15, steer: 0, heading: 0, wid: 1.8, len: 4.7,
    wheels: [[-.7,-1.3],[.7,-1.3],[-.76,1.35],[.76,1.35]].map(([x,z]) => ({position:{x,z}})) };
  t.after(() => {
    climate.snow = old;
    marks.dispose();
    assert.equal(scene.children.length, 0);
  });
  return { car, marks };
}

test('fresh snow, a ploughed lane, paint and the bank on the same road', () => {
  const layer = { id: SURF.asphalt, up: 1, v: .8, u: .25 + .25/16, across: .32 };
  assert.equal(snowCover(1, -3, 5, layer), 0);
  layer.across = 0;
  assert.ok(snowCover(1, -3, 5, layer) > .79);
  layer.v = -1;
  assert.equal(snowCover(1, -3, 5, layer), 0);
  layer.id = SURF.paint;
  assert.equal(snowCover(1, -3, 5, layer), 0);
  layer.id = SURF.forest;
  assert.ok(snowCover(1, -3, 5, layer) > .9);
  assert.equal(snowCover(0, -3, 5, layer), 0);
  assert.equal(snowCover(1, -3, 5, {...layer, up:.3}), 0);
  close(snowCover(.6, -3, 5, layer), snowCover(.6, 4797, -4795, layer));
});

test('a snow-covered track ends without a rectangular change of cover at the terrain seam', () => {
  const layer = { up: .999, u: 0, v: 0, across: 0 };
  for (const depth of [.23, .72, 1]) for (const [x,z] of [[2380,-5576.6], [0,0], [-93931,432]]) {
    const cover = id => snowCover(depth, x, z, { ...layer, id });
    assert.ok(cover(-1) > 0);
    for (const id of [SURF.dirt, SURF.gravel, SURF.forest]) close(cover(id), cover(-1));
  }
  const source = (mat, type) => {
    const shader = { ...T.ShaderLib[type], uniforms: {} };
    mat.onBeforeCompile(shader);
    mat.dispose();
    return shader.fragmentShader;
  };
  const photo = source(orthoDetail(new T.MeshLambertMaterial()), 'lambert');
  const track = source(surfaceMaterial(), 'standard');
  assert.match(photo, /blanket = atcLooseCover \* atcSnowDepth\(atcSnowGrit\(mix\(bank.rg, ripple.rg, .28\)/);
  assert.match(track, /materialId < 5\.5 \? atcLooseCover/);
  assert.match(track, /snowK = drift \* cover \* atcSnowDepth\(grit\)/);
});

test('powder fades before the quad boundary and tracks the slope and vehicle footprint', t => {
  const { car, marks } = fixture(t);
  const slope = { surfaceY: (x,z) => ({ y: .13*x - .07*z, road: false }) };
  car.heading = .43;
  marks.update(dt,car,slope);
  car.z -= .35;
  marks.update(dt,car,slope);
  marks.update(dt,car,slope);
  const { mesh } = marks.snow.spray;
  const { width, height, data } = mesh.material.map.image;
  const alpha = (x,y) => data[(y*width+x)*4+3];
  assert.ok(alpha(width/2,height/2) > 120);
  for (let i=0;i<width;i++) {
    assert.equal(alpha(i,0)+alpha(i,height-1)+alpha(0,i)+alpha(width-1,i),0);
  }
  const { ground } = mesh.geometry.attributes;
  assert.ok(mesh.visible && mesh.geometry.instanceCount > 0);
  for (let i=0;i<mesh.geometry.instanceCount;i++) {
    close(ground.getX(i),.064);
    close(ground.getY(i),.13);
    close(ground.getZ(i),-.07);
  }
  const shader = { ...T.ShaderLib.lambert, uniforms: {} };
  mesh.material.onBeforeCompile(shader);
  assert.deepEqual(shader.uniforms.uSprayHalfSize.value.toArray(),[car.wid/2,car.len/2]);
  assert.deepEqual(shader.uniforms.uSprayPose.value.toArray(),
    [car.x,car.z,Math.cos(car.heading),-Math.sin(car.heading)]);
  assert.match(shader.fragmentShader, /diffuseColor.a \*= smoothstep.*gap.*smoothstep.*vContact.z/);
  assert.match(shader.fragmentShader, /atcLampDirect\(/);
  assert.equal(mesh.material.depthTest,true);
  assert.equal(mesh.material.depthWrite,false);
});

test('indexed, rebased sloping deck and bare overpass use the actual wheel level', () => {
  const group = new T.Group(), x = 1387, z = -7488;
  group.position.set(x-4,0,z-2);
  for (const [y,id] of [[225,SURF.forest],[230,SURF.paint]]) {
    const g = new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
    const p = g.attributes.position;
    for (let i=0;i<4;i++) p.setY(i, p.getX(i)*.08 - p.getZ(i)*.15);
    g.setAttribute('surf',new T.Uint8BufferAttribute([id,id,id,id],1));
    const mesh = new T.Mesh(g,new T.MeshBasicMaterial());
    mesh.position.set(4,y,2);
    mesh.scale.setScalar(10);
    group.add(mesh);
  }
  const key = Math.floor(x/120) + ',' + Math.floor(z/120);
  const world = { built:new Map(), _farRibbons:new Map([['home',group]]),
    city:{chunkIndex:new Map([[key,{roads:[{_home:'home'}]}]])},
    surfaceY:(x,z,near) => ({y:near, road:true}) };
  const contact = new SnowContact(), out = {};
  contact.prepare(world,x,z,dt);
  contact.sample(out,world,{y:225},x+1,z-1,1);
  close(out.y,225.23); close(out.sx,.08); close(out.sz,-.15);
  assert.ok(out.depth > .9);
  contact.sample(out,world,{y:230},x+1,z-1,1);
  close(out.y,230.23);
  assert.equal(out.depth,0);
});

test('two joined profiles follow the real wheels through a turn without slip', t => {
  const { car, marks } = fixture(t);
  marks.update(dt,car,field);
  for (let i = 0; i < 50; i++) {
    car.heading += .012;
    car.x -= .3 * Math.sin(car.heading); car.z -= .3 * Math.cos(car.heading);
    assert.ok(marks.update(dt,car,field) > .9);
  }
  const {ruts,spray} = marks.snow;
  const {position:p} = ruts.mesh.geometry.attributes;
  assert.equal(ruts.count, 100);
  assert.equal(marks._n, 0);
  close((p.getX(4)+p.getX(5))/2,-.76);
  close((p.getX(24)+p.getX(25))/2,.76);
  close(p.getZ(4),1.35,.005);
  assert.ok(p.getY(1) > p.getY(4) + .015);
  for (let i=2;i<100;i++) for (let k=0;k<10;k++) {
    const a = i*20+k, b = a-30;
    assert.equal(p.getX(a),p.getX(b));
    assert.equal(p.getY(a),p.getY(b));
    assert.equal(p.getZ(a),p.getZ(b));
  }
  assert.ok(spray.mesh.geometry.instanceCount > 40);
});

test('reverse uses the front axle and throws snow out of both sides against travel', t => {
  const { car, marks } = fixture(t);
  car.speed = -15;
  marks.update(dt,car,field);
  for (let i=0;i<12;i++) { car.z += .3; marks.update(dt,car,field); }
  const {ruts,spray} = marks.snow;
  const p = ruts.mesh.geometry.attributes.position;
  close((p.getX(4)+p.getX(5))/2,-.7);
  close(p.getZ(4),-1.3);
  assert.equal(ruts.count,24);
  const live = spray.particles.slice(0, spray.n);
  assert.ok(live.some(a => a.vx < 0));
  assert.ok(live.some(a => a.vx > 0));
  assert.ok(live.every(a => a.vz < 0));
  car.speed = 15; car.z -= .3;
  marks.update(dt,car,field);
  close(p.getZ(24*20+4),car.z+.3+1.35);
});

test('stationary, airborne, car changes, teleport and thaw break emission', t => {
  const { car, marks } = fixture(t);
  marks.update(dt,car,field);
  car.z -= .3; marks.update(dt,car,field);
  const {ruts,spray} = marks.snow;
  assert.equal(ruts.count,2);
  for (let i=0;i<60;i++) assert.equal(marks.update(dt,car,field),0);
  assert.equal(spray.n,0);
  car.z -= .3; car.air = .01;
  assert.equal(marks.update(dt,car,field),0);
  car.z -= .3; car.air = 0; marks.update(dt,car,field);
  car.z -= 10; marks.update(dt,car,field);
  marks.update(dt,{...car,z:car.z-.4},field);
  marks.update(dt,null,field);
  car.z -= .4; marks.update(dt,car,field);
  assert.equal(ruts.count,2);
  car.z -= .3; marks.update(dt,car,field);
  assert.equal(ruts.count,4);
  climate.snow = 0;
  marks.update(dt,car,field);
  assert.equal(ruts.mesh.visible,false);
  assert.equal(spray.n,0);
  assert.equal(marks.snow.mask,0);
});

test('slow rolling after a long stop starts two fresh, visible tracks', t => {
  const { car, marks } = fixture(t);
  marks.update(dt,car,field);
  for (let i=0;i<5;i++) { car.z -= .3; marks.update(dt,car,field); }
  car.speed = 0;
  for (let i=0;i<1510;i++) marks.update(.1,car,field);
  const ruts = marks.snow.ruts;
  assert.equal(ruts.count,0);
  car.speed = 1;
  for (let i=0;i<14;i++) { car.z -= dt; marks.update(dt,car,field); }
  assert.equal(ruts.count,2);
  const laid = ruts.mesh.geometry.attributes.laid;
  for (let i=0;i<40;i++) close(laid.getX(i), ruts.last);
});

test('fast passes on a cross slope stay on the ground, with bounded geometry', t => {
  const { car, marks } = fixture(t);
  const y = (x,z) => .21*x - .1*z;
  const world = {surfaceY:(x,z) => ({y:y(x,z),road:false})};
  car.speed = 58;
  for (let i=0;i<600;i++) {
    car.z -= car.speed * .05;
    car.y = y(car.x,car.z);
    marks.update(.05,car,world);
  }
  const {ruts,spray} = marks.snow;
  assert.equal(ruts.count,2048);
  assert.ok(spray.n <= 384);
  assert.ok(ruts.data.updateRanges.length <= 2);
  const p = ruts.mesh.geometry.attributes.position;
  for (let i=0;i<p.count;i++) {
    const h = p.getY(i) - y(p.getX(i),p.getZ(i));
    assert.ok(h > .009 && h < .09, String(h));
  }
  marks.update(151,null,world);
  assert.equal(ruts.mesh.visible,false);
});

test('bare road still leaves only sliding rubber, a snowy verge only the snowy tyres', t => {
  const {car,marks} = fixture(t);
  const road = { surfaceY:x => ({y:0,road:x>0}) };
  car.slipF = car.slipR = 4;
  marks.update(dt,car,road);
  car.speed = 20;
  for (let i=0;i<12;i++) {
    car.z -= .4;
    close(marks.update(dt,car,road),.485);
  }
  assert.equal(marks.snow.mask,5);
  assert.equal(marks.snow.ruts.count,12);
  assert.equal(marks._n,24);
  climate.snow = 0;
  car.slipF = car.slipR = 0;
  const n = marks._n;
  for (let i=0;i<20;i++) {
    driveStep(car,{gas:.4,brake:0,steer:0},dt,field,[]);
    marks.update(dt,car,field);
  }
  assert.equal(marks._n,n);
});

test('snow audio has distinct seamless layers, speed and slip control and a gated stop', () => {
  for (const crust of [false,true]) {
    const pcm = snowBand(crust);
    assert.equal(Math.abs(pcm[0]),0);
    assert.equal(Math.abs(pcm.at(-1)),0);
    const energy = pcm.reduce((s,x)=>s+x*x,0)/pcm.length;
    assert.ok(energy > .005 && energy < .03);
  }
  const param = () => ({setTargetAtTime(v){this.value=v;}});
  const outputs = [];
  const ctx = { currentTime:0, createBuffer:(_,n,r) => ({duration:n/r,getChannelData:()=>new Float32Array(n)}),
    createGain:()=>({gain:param(),connect:dest=>outputs.push(dest)}),
    createBufferSource:()=>({playbackRate:param(),connect(){},start(){},stop(){this.stopped=true;}}) };
  const roll = new SnowRoll(), master = {};
  const play = (speed, cover, slip) => roll.set(ctx,master,speed,cover,slip);
  play(0,1,1); play(15,0,1);
  assert.equal(outputs.length,0);
  play(3,1,0);
  const [bed,crack] = roll.bands;
  const slow = bed.gain.value, low = crack.player.playbackRate.value;
  play(-22,1,0);
  assert.ok(bed.gain.value > slow && crack.player.playbackRate.value > low);
  const rolling = crack.gain.value;
  play(22,1,.85);
  assert.ok(crack.gain.value > rolling);
  play(22,.2,0);
  assert.ok(crack.gain.value < rolling);
  assert.deepEqual(outputs,[master,master]);
  play(0,1,0);
  assert.equal(crack.gain.value,0);
  ctx.currentTime += .6; play(0,1,0);
  assert.ok(bed.player.stopped && crack.player.stopped);
  assert.equal(roll.bands,null);
});
