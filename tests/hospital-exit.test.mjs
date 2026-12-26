import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { HOSPITALS } from '../js/config.js';
import { nearestHospital } from '../js/startplace.js';
import { hospitalWalk, underHospitalCanopy } from '../js/hospital-pardubice/exit.js';
import { HOSPITAL_EXIT } from '../js/hospital-pardubice/site.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Player } = await import('../js/player.js');
const { PerspectiveCamera, Scene } = await import('three');
const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
const route = { door: {x: 2, z: 3}, outside: {x: 5, z: 7} };

function setup(path = route) {
  const { outside } = path;
  const player = new Player(new Scene(), outside.x, outside.z, 0, 'patient');
  const floor = (x,z) => 4 + .01 * z;
  const world = { walkY:floor, supportY:floor, collide:()=>false, terrain:{ready:()=>true}, built:{has:()=>true} };
  const input = { keys:new Set(), moveX:0, moveZ:0, touch:{} };
  const exit = hospitalWalk(HOSPITALS[0], player, input, path);
  player.heading = exit.heading;
  return { player, world, exit, input };
}

for (const dt of [.05, 1/60, 1/144]) test('real player and camera reach the apron at dt=' + dt, () => {
  const {door, outside} = HOSPITAL_EXIT;
  const {player:p, world, exit, input} = setup(HOSPITAL_EXIT);
  const camera = new PerspectiveCamera();
  const x = Math.sin(exit.heading) * 4.7, z = Math.cos(exit.heading) * 4.7;
  let t = 0, last = 0, peak = 0, angle = 0, turn = 0;
  while (exit.step(dt, world)) {
    t += dt;
    assert.ok(t < 4);
    const travelled = distance(p.pos,door);
    assert.ok(travelled >= last && travelled - last <= 1.8 * dt);
    assert.ok(Math.abs(travelled + distance(p.pos,outside) - distance(door,outside)) < .001);
    assert.ok(p.grounded && p.mesh.position.y === p.y && p.mesh.position.x === p.pos.x);
    assert.ok(Math.abs(p.walkT - travelled * 1.6) < .001);
    peak = Math.max(peak, p.speed);
    last = travelled;
    camera.position.set(p.pos.x + x, p.y + 3.6, p.pos.z + z);
    exit.frame(camera);
    const yaw = Math.atan2(camera.position.x-p.pos.x,camera.position.z-p.pos.z);
    if (t > dt) turn = Math.max(turn,Math.abs(yaw - angle) / dt);
    angle = yaw;
    assert.ok(distance(camera.position,p.pos) > 2.3);
  }
  assert.ok(t > 2.8 && peak > 1.6 && turn < 2.2);
  assert.ok(distance(p.pos,outside) < .001 && p.speed === 0);
  assert.ok(Math.abs(angle - exit.heading) < 1e-6);
  assert.ok(Math.abs(camera.position.y - p.y - 3.6) < 1e-6);
  input.moveZ = -1;
  for (let i=0; i<20; i++) p.update(.03, {input, camYaw:exit.heading, world});
  assert.ok(distance(p.pos,door) > last + 1);
});

test('only the Pardubice hospital destination starts the walk', () => {
  const {player, input} = setup();
  assert.ok(hospitalWalk(nearestHospital(0,0),player,input,route));
  assert.equal(hospitalWalk(nearestHospital(-95701,-6742),player,input,route),null);
  assert.equal(hospitalWalk({name:'Odpočívka'},player,input,route),null);
  assert.equal(hospitalWalk(HOSPITALS[0],player,input,{door:route.door,outside:route.door}),null);
});

test('the loan search starts beyond the pedestrian strip and the follow boom clears the canopy', () => {
  const {exit,player} = setup(HOSPITAL_EXIT);
  const {door, outside} = HOSPITAL_EXIT;
  assert.ok(distance(exit.parking,outside)>9 && distance(exit.parking,door)>distance(exit.parking,outside));
  const eye = {x:door.x, y:player.y+3.6, z:door.z};
  underHospitalCanopy(eye,player);
  assert.ok(distance(eye,door)>.5 && eye.y-player.y < 2.8);
  const elsewhere = {x:25,y:224,z:-118};
  underHospitalCanopy(elsewhere,player);
  assert.deepEqual(elsewhere,{x:25,y:224,z:-118});
});

test('held movement must be released first, then the stick, space or jump skips safely', () => {
  for (const skip of [i=>i.moveX=.8, i=>i.keys.add('Space'), i=>i.touch.jump=true]) {
    const {player, input, world} = setup();
    input.moveZ = -1;
    const exit = hospitalWalk(HOSPITALS[0],player,input,route);
    assert.ok(exit.step(.05,world));
    input.moveZ = 0;
    assert.ok(exit.step(.05,world));
    skip(input);
    assert.equal(exit.step(.05,world),false);
    assert.deepEqual(player.pos,route.outside);
    assert.ok(player.grounded && !input.touch.jump && !input.keys.has('Space'));
  }
});

test('late terrain delays departure and a missing tile cannot keep controls', () => {
  for (const loads of [false,true]) {
    const {player, exit, world} = setup();
    world.terrain.ready = ()=>false;
    for (let i=0;i<15;i++) assert.ok(exit.step(.05,world));
    assert.deepEqual(player.pos,route.door);
    world.terrain.ready = ()=>loads;
    for (let i=0;i<16;i++) if (!exit.step(.05,world)) break;
    if (loads) assert.ok(distance(player.pos,route.door) > .5 && distance(player.pos,route.outside) > 2);
    else assert.deepEqual(player.pos,route.outside);
  }
});

test('timer catch-up between two visible frames cannot skip the doorway', () => {
  const {player, exit, world} = setup();
  for (let i=0;i<30;i++) assert.ok(exit.step(.05,world,false));
  assert.ok(exit.waiting);
  assert.deepEqual(player.pos,route.door);
  assert.ok(exit.step(.05,world,true));
  assert.ok(!exit.waiting);
  const at = {...player.pos};
  for (let i=0;i<20;i++) assert.ok(exit.step(.05,world,false));
  assert.deepEqual(player.pos,at);
  assert.ok(exit.step(.05,world,true));
  assert.ok(distance(at,player.pos)>0);
});

test('new injury, boarding and outside teleports take priority over the exit', () => {
  for (const interrupt of [p=>p.lieDown(), p=>p.boarding={}, p=>p.pos.x+=8, p=>p.held=0]) {
    const {player, exit, world} = setup();
    assert.ok(exit.step(.05,world));
    interrupt(player);
    const at = {...player.pos};
    assert.equal(exit.step(.05,world),false);
    assert.deepEqual(player.pos,at);
  }
});

test('a blocked apron falls back to the original hospital point', () => {
  const {player, exit, world} = setup();
  world.collide = p => distance(p,route.outside) < .4;
  assert.equal(exit.step(.05,world),false);
  assert.equal(distance(player.pos,HOSPITALS[0]),0);
});

test('a vehicle crossing the route stops scripted motion at the collision', () => {
  const {player, exit, world} = setup();
  assert.ok(exit.step(.05,world));
  const at = {...player.pos};
  world.collide = p => Object.assign(p,at);
  for (let i=0;i<10;i++) if (!exit.step(.05,world)) break;
  assert.equal(player.speed,0);
  assert.deepEqual(player.pos,at);
});
