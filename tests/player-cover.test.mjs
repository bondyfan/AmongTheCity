import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { GardenContacts } from '../js/brozanska-ultra/contacts.js';
import { canCover, takeCover, leaveCover } from '../js/player-cover.js';
import { pushWalkBox } from '../js/walk-box.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { CityWorld } = await import('../js/city.js');
const { Player } = await import('../js/player.js');
const { installDummies } = await import('../js/characters/dummy.js');
installDummies();

function setup(x = 0, z = .85) {
  const p = new Player(new Scene(), x, z, 0, 'cover:1');
  const input = {
    keys:new Set(), moveX:0, moveZ:0, mouse:{ right:false },
    cancelCombat() { this.mouse.right = this.attackHeld = this.leftPressed = false; },
  };
  const cars = [], boxes = [], buildings = [];
  const world = Object.assign(Object.create(CityWorld.prototype), {
    city:{ chunkIndex:{ get:() => ({buildings}) } },
    carHulls:() => cars, gardenContacts:new GardenContacts(),
    supportY:() => 0, heightAt:() => 0, surfaceY:() => ({ road:true }), _top:b => b.h,
    interiors:{
      isActive:() => false,
      pushOut(pos,r,lo,hi) {
        return boxes.some(b => b.height > lo && pushWalkBox(pos,r,b,lo,hi));
      },
    },
  });
  const step = (frames = 1, armed = false, camYaw = 0) => {
    for (let i=0; i<frames; ++i) p.update(1/60,{ input, world, camYaw, armed });
  };
  return { p, input, world, step, cars, boxes, buildings };
}

for (const sign of [-1,1]) test('high building stops at the open corner ' + sign, () => {
  const { p, input, world, step, buildings } = setup();
  buildings.push({ o:[[-2,0],[2,0],[2,-3],[-2,-3]], h:8, y:0 });
  assert.ok(takeCover(p,world));
  input.mouse.right = true;
  step(20,true);
  assert.deepEqual(p.cover,{ nx:0,nz:1,low:false,blend:1,move:0,peek:0,side:0 });
  assert.ok(Math.abs(p.pos.z-.43) < .001);
  input.moveX = sign;
  step(24,true);
  assert.ok(p.cover.move*sign > .95);
  step(100,true);
  assert.ok(p.pos.x*sign > 1.75 && p.pos.x*sign < 1.96);
  assert.equal(p.cover.move,0);
  assert.equal(p.cover.side,sign);
  assert.equal(p.cover.peek,1);
  // A return wall closes the lean without moving the feet.
  const remove = world.gardenContacts.segment(2.4*sign,0,2.4*sign,2,.1,0,2);
  step(1,true);
  assert.equal(p.cover.side,0);
  assert.equal(p.cover.peek,0);
  remove();
  input.moveX = -sign;
  step(30,true);
  assert.equal(p.cover.side,0);
  assert.equal(p.cover.peek,0);
  buildings.length = 0;
  step(1,true);
  assert.equal(p.cover,null);
  assert.equal(input.mouse.right,false);
});

test('a rotated car supports sideways movement, a tap and a held peek only while armed', () => {
  const h = .53, nx = Math.cos(h), nz = -Math.sin(h);
  const { p, world, cars, input, step } = setup(nx*1.6,nz*1.6);
  const car = { x:0,z:0,y:0,heading:h,len:4.7,wid:1.8,speed:0 };
  cars.push(car);
  assert.ok(takeCover(p,world));
  input.attackHeld = true;
  step(20);
  assert.equal(p.cover.low,true);
  assert.equal(p.cover.side,0);
  assert.equal(p.cover.peek,0);
  assert.ok(-Math.sin(p.heading)*nx-Math.cos(p.heading)*nz > .999);
  input.attackHeld = false;
  input.leftPressed = true;
  step(1,true);
  assert.ok(p.cover.peek > 0);
  input.leftPressed = false;
  p.coverTrigger = true;
  step(9,true);
  assert.ok(p.cover.peek > .4 && p.cover.peek < .7);
  step(8,true);
  assert.equal(p.cover.peek,1);
  p.coverTrigger = false;
  step(17,true);
  assert.equal(p.cover.peek,0);
  input.mouse.right = true;
  input.moveX = 1;
  step(30,true,h+Math.PI/2);
  assert.ok(p.cover.move > .99 && p.cover.peek === 1);
  assert.ok(Math.abs(p.pos.x*nx+p.pos.z*nz-1.33) < .001);
  step(1);
  assert.equal(p.cover.peek,0);
  car.speed = 2;
  step();
  assert.equal(p.cover,null);
  assert.equal(takeCover(p,world),false);
  car.speed = 0;
  assert.ok(takeCover(p,world));
  cars.length = 0;
  step();
  assert.equal(p.cover,null);
});

test('a solid low box supports a peek, a disappearing box releases it', () => {
  const { p, input, world, step, boxes } = setup();
  boxes.push({x:0,z:-.2,yaw:0,hx:1,hz:.2,height:1.05});
  assert.ok(takeCover(p,world));
  input.attackHeld = true;
  step(30,true);
  assert.equal(p.cover.peek,1);
  assert.equal(p.cover.side,0);
  boxes[0].height = 2;
  step(1,true);
  assert.equal(p.cover.low,false);
  assert.equal(p.cover.peek,0);
  boxes[0].height = .42;
  step(1,true);
  assert.equal(p.cover,null);
  assert.equal(input.attackHeld,false);
});

test('no attachment to empty ground, a post, a high deck, a short step or a distant wall', () => {
  const { p, world, cars } = setup();
  assert.equal(takeCover(p,world),false);
  world.gardenContacts.disc(0,.1,.07,0,4);
  world.gardenContacts.segment(-2,0,2,0,.06,0,.4);
  world.gardenContacts.segment(-2,-.6,2,-.6,.06,0,2);
  cars.push({ x:0,z:-1,y:4,heading:Math.PI/2,len:4.6,wid:1.8 });
  assert.equal(takeCover(p,world),false);
});

test('a rounded pillar catches a run, a fresh Shift with movement escapes', () => {
  const { p, input, world, step } = setup();
  world.gardenContacts.disc(0,-.47,.47,0,3);
  input.moveZ = -1;
  input.keys.add('ShiftLeft');
  step(3);
  assert.ok(takeCover(p,world,input));
  step(20);
  assert.ok(p.cover && !p.cover.low);
  assert.ok(Math.abs(p.pos.z-.43) < .001);
  input.keys.clear();
  step();
  input.keys.add('ShiftLeft');
  input.moveZ = 1;
  step();
  assert.equal(p.cover,null);
});

test('an inside corner selects one face, blocks the lean and stops sideways movement', () => {
  const { p, input, world, step } = setup(.51,.61);
  world.gardenContacts.segment(-2,0,4,0,.06,0,2);
  world.gardenContacts.segment(0,-2,0,4,.06,0,2);
  assert.ok(takeCover(p,world,input));
  const { nx, nz } = p.cover;
  assert.ok(nx > .99 || nz > .99);
  input.mouse.right = true;
  input.moveX = -1;
  input.moveZ = -1;
  step(60,true);
  assert.ok(p.pos.x >= .439 && p.pos.z >= .439);
  assert.equal(p.cover.peek,0);
  assert.equal(p.cover.side,0);
  assert.equal(p.cover.move,0);
});

test('release, sprint, jump, loss of ground and blocked player states', () => {
  const { p, world, step, input } = setup();
  world.gardenContacts.segment(-2,0,2,0,.07,0,2);
  for (const [key,value] of Object.entries({
    held:0, bike:{}, huntLoad:{}, boarding:{}, exiting:{}, inCar:{}, swimming:true,
    doorAnim:{}, ragdoll:{}, grounded:false, landT:0, vault:{},
  })) {
    assert.equal(canCover({...p,[key]:value}),false,key);
  }
  assert.ok(takeCover(p,world));
  step(20);
  p.coverTrigger = input.attackHeld = true;
  leaveCover(p,input);
  assert.equal(p.cover,null);
  assert.equal(p.coverTrigger,false);
  assert.equal(input.attackHeld,false);
  assert.ok(takeCover(p,world));
  input.keys.add('ShiftLeft');
  input.moveZ = 1;
  step(4);
  assert.equal(p.cover,null);
  assert.ok(p.pos.z > .5);
  input.keys.clear();
  input.moveZ = 0;
  assert.ok(takeCover(p,world));
  world.supportY = () => -3;
  step();
  assert.equal(p.cover,null);
  const other = setup();
  other.world.gardenContacts.segment(-2,0,2,0,.07,0,2);
  assert.ok(takeCover(other.p,other.world));
  other.input.keys.add('Space');
  other.step();
  assert.equal(other.p.cover,null);
  assert.equal(other.p.grounded,false);
});
