import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
register(new URL('./three-alias.mjs', import.meta.url));

const T = await import('three');
const { RainTyres } = await import('../js/rain-tyres.js');
const { basin, filmDepth, hasPuddles } = await import('../js/puddles.js');
const { SURF } = await import('../js/surfaces.js');
const climate = { wet: 1, snow: 0 };
const asphalt = { up: 1, across: .5, v: 0, id: SURF.asphalt };

test('snow and fog alone leave no standing water, residual rain does', () => {
  assert.equal(hasPuddles({wet:.43, snow:1}), false);
  assert.equal(hasPuddles({wet:.22, snow:0}), false);
  assert.equal(hasPuddles({wet:.68, snow:0, rain:0}), true);
  assert.equal(hasPuddles({wet:1, snow:.48, rain:1}), true);
});

test('water follows the world wrap, grows with wetness and skips porous or steep ground', () => {
  const lengths = [];
  let run = 0;
  for (let i=0; i<6000; i++) {
    const z = i * .05;
    const level = basin(.2, z, 1);
    assert.ok(Math.abs(level - basin(4800.2, z - 4800, 1)) < 1e-10);
    const depth = filmDepth(level, asphalt, 1, 0);
    assert.ok(depth >= filmDepth(basin(.2, z, .6), asphalt, .6, 0));
    if (depth > .32) run++;
    else if (run) { lengths.push(run*.05); run = 0; }
  }
  assert.ok(lengths.some(l => l > 3) && lengths.some(l => l < .3));
  assert.equal(filmDepth(1, asphalt, 0, 0), 0);
  assert.equal(filmDepth(1, asphalt, 1, 1), 0);
  for (const id of [null, -1, SURF.meadow, SURF.gravel, SURF.ballast])
    assert.equal(filmDepth(1, { ...asphalt, id }, 1, 0), 0);
  assert.equal(filmDepth(1, { ...asphalt, up: .84 }, 1, 0), 0);
  assert.ok(filmDepth(.54, { ...asphalt, across: 0, v: 1 }, 1, 0) > .9);
});

function road(id = SURF.asphalt) {
  const scene = new T.Scene(), group = new T.Group();
  const g = new T.PlaneGeometry(24, 24).rotateX(-Math.PI/2);
  g.setAttribute('surf', new T.Uint8BufferAttribute([id,id,id,id],1));
  g.deleteAttribute('uv');
  group.add(new T.Mesh(g, new T.MeshBasicMaterial()));
  const world = { built: new Map([['0,0',group]]), surfaceY: () => ({ y:0, road:true }) };
  const car = { speed:-20, x:0, z:0, y:0, heading:0, len:4, wid:2,
    wheels: [[-.8,-1.3],[.8,-1.3],[-.8,1.3],[.8,1.3]].map(([x,z])=>({ position:{x,z} })) };
  const events = [];
  const tyres = new RainTyres(scene, (...args) => events.push(args));
  const move = (z, own=true, dt=.02) => {
    car.z = z;
    tyres.update(dt, world, car, own ? car : null, own ? [] : [car], climate, false);
  };
  return { scene, tyres, car, world, move, events };
}

test('reversing into water on one rear wheel, then the second, gives one spatial hit and two fans', () => {
  const {move, events, tyres, scene} = road();
  move(0);
  move(.4);
  assert.equal(events.length, 1);
  const [x,y,z,speed,depth,own] = events[0];
  assert.equal(x,-.8);
  assert.ok(z > 1.4 && z <= 1.7 && Math.abs(y) < .001 && speed === 20 && own);
  assert.equal(depth, filmDepth(basin(x,z,1),asphalt,1,0));
  const spray = tyres.spray;
  assert.ok(spray.n > 0 && spray.drops.slice(0,spray.n).every(q => q.vx < 0));
  move(.8); move(1.2);
  assert.ok(spray.drops.slice(0,spray.n).some(q => q.vx > 0));
  assert.equal(events.length,1);
  assert.equal(scene.children.length,1);
  for (let i=0; i<60; i++) tyres.update(.02, null, null, null, null, null, false);
  assert.equal(spray.n, 0);
  assert.equal(spray.mesh.visible, false);
});

test('sweep catches a pool skipped between frames and works for nearby traffic', () => {
  const {move,events,car} = road();
  car.speed = -60;
  move(0,false);
  move(2.6,false,.05);
  assert.equal(events.length,1);
  assert.equal(events[0][5],false);
  assert.ok(events[0][2] > 1.4 && events[0][2] < 3.6);
});

test('no splash while stopped, airborne, in a garage, off pavement or across a teleport', () => {
  for (const condition of ['park','air','garage','grass','no mesh','teleport','wrong deck','dry']) {
    const {move,events,world,car,tyres} = road(condition === 'grass' ? SURF.grass : SURF.asphalt);
    if (condition==='garage') world.interiors = { palac: { driveY: () => 0 } };
    if (condition==='air') car.air = 1;
    if (condition==='park') car.speed = 0;
    if (condition==='no mesh') world.built.clear();
    if (condition==='wrong deck') car.y = 5;
    if (condition==='dry') car.x = 2;
    move(condition==='teleport' ? -12 : 0);
    move(.4);
    assert.equal(events.length,0,condition);
    assert.equal(tyres.spray,undefined,condition);
  }
});

test('a faster pass throws denser water and droplet counts remain bounded', () => {
  const count = speed => {
    const { car, move, tyres } = road();
    car.speed = -speed;
    move(0);
    for (let i=1; i<=4; i++) move(.1*i,true,.1/speed);
    return tyres.spray.n;
  };
  assert.ok(count(21) > count(3));
  const { move, tyres } = road();
  for (let i=0; i<150; i++) move(.5 + .32*Math.sin(i));
  assert.ok(tyres.spray.n <= tyres.spray.drops.length);
  assert.equal(tyres.spray.mesh.geometry.instanceCount, tyres.spray.n);
});

test('all four rain layers and six crossing sounds are distinct local recordings',async()=>{
  const keys=['rain_street','rain_roof','rain_glass','rain_body'];
  for (const size of ['light','mid','heavy']) for(const n of [1,2]) keys.push('puddle_'+size+n);
  const sizes=new Set();
  for (const key of keys) {
    const bytes=await readFile(new URL('../public/assets/sounds/'+key+'.mp3', import.meta.url));
    assert.ok(bytes.length>8000,key);
    sizes.add(bytes.length);
  }
  assert.equal(sizes.size,keys.length);
});
