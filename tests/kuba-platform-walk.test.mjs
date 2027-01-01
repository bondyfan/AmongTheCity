import test from 'node:test';
import assert from 'node:assert/strict';
import { WALK, INTERIOR } from '../js/config.js';
import { distance } from '../js/welcome/kuba/route.js';
import { walking, besidePlayer } from '../js/welcome/story/m2/walk.js';
import { towardsCars } from '../js/welcome/story/m2/forecourt.js';
import { start as lot } from '../js/welcome/story/m2/drive/site.js';

const platform = {x:-12994.85,z:-861.06};
const origin = {x:0,z:0};
const flat = {supportY:()=>0,collide:()=>false};
function walk(dt=.05, world=flat, start=origin) {
  const pos = {...start};
  const player = {pos,y:world.supportY(pos.x,pos.z,Infinity)};
  const ctx = {player,world};
  const spot = start===origin ? {x:0,z:-1} : besidePlayer(ctx,towardsCars(pos));
  let speed;
  const mesh = {rotation:{},position:{set(x,y,z){ Object.assign(this,{x,y,z}); }}};
  const body = {pos:spot,heading:Math.PI,y:player.y,walkT:0,mesh,
    _cit:{walk(t,k,run,v){ speed=v; }}};
  const walker = walking(ctx,body).platform();
  const frames = [];
  function tick() {
    const before = {...spot};
    walker.track();
    const ready = walker.update(dt);
    const step = distance(spot,before);
    assert.ok(step<=6*dt+1e-6,'no jump');
    assert.ok(Math.abs(speed*dt-step)<.002,'the stride uses actual displacement');
    assert.equal(distance(spot,mesh.position),0);
    const gap = distance(spot,pos);
    assert.equal(ready,gap<3);
    frames.push({...spot,y:body.y,speed,gap});
  }
  function advance(goal,pace) {
    const n = Math.ceil(distance(pos,goal)/(dt*pace));
    for (let i=n;i>0;i--) {
      pos.x += (goal.x-pos.x)/i;
      pos.z += (goal.z-pos.z)/i;
      tick();
    }
  }
  function wait(seconds) {
    for (let i=0;i<Math.round(seconds/dt);i++) tick();
  }
  function together() {
    const stop = {...spot};
    wait(3);
    assert.equal(distance(stop,spot),0,'no creeping after settling');
    assert.ok(distance(stop,pos)>.76 && distance(stop,pos)<2.2,'comfortable spacing');
    assert.ok(Math.cos(body.heading-Math.atan2(stop.x-pos.x,stop.z-pos.z))>.99);
  }
  return {frames,advance,wait,together,player,spot,tick};
}

for (const dt of [1/15,1/60]) test('Přelouč has a reaction delay, independent gait and catch-up at '+1/dt+' Hz',()=>{
  const {player,advance,wait,frames,together} = walk(dt);
  // A tap of sprint or a few steps around the companion are not a command.
  player.speed = WALK.sprint;
  advance({x:1.35,z:0},WALK.sprint);
  advance(origin,WALK.jog);
  wait(1);
  assert.ok(frames.every(f=>!f.speed));
  frames.length = 0;
  advance({x:25,z:0},WALK.sprint);
  const first = frames.findIndex(f=>f.speed>0);
  assert.ok(first*dt>.3 && first*dt<1);
  assert.ok(frames[first].speed<=4*dt);
  assert.ok(frames.at(-1).speed>4.5);
  player.speed = 0;
  wait(.4);
  assert.ok(frames.at(-1).speed>4,'he keeps running after the player stops');
  wait(4);
  together();
  for (let i=1;i<frames.length;i++) {
    const change = frames[i].speed-frames[i-1].speed;
    assert.ok(change<=4*dt+1e-6 && change>=-6.1*dt,'accelerate and brake gradually');
  }
});

test('Kuba pauses of his own accord, stays offset, then closes up on a continuous walk',()=>{
  const {player,advance,frames,wait,together} = walk();
  Object.defineProperty(player,'speed',{get(){ assert.fail('reading the player gait'); }});
  advance({x:39,z:0},WALK.walk);
  const stop = frames.findIndex(f=>f.x>8 && !f.speed);
  assert.ok(stop>0);
  assert.ok(frames.slice(stop,stop+6).every(f=>!f.speed),'a real pause');
  assert.ok(frames.slice(stop).some(f=>f.speed>3),'closes the gap');
  assert.ok(frames.some(f=>f.x>6 && f.gap<2.6 && Math.abs(f.z)>.65));
  assert.ok(frames.every(f=>f.gap<6.5));
  wait(4);
  together();
});

test('an about-turn abandons the old trail, gives way and waits off the suggested path',()=>{
  const {advance,spot,wait,together,frames} = walk();
  advance({x:24,z:0},WALK.sprint);
  const turn = frames.length;
  advance({x:-6,z:0},WALK.jog);
  assert.ok(Math.max(...frames.slice(turn).map(f=>f.x))<21,'does not visit the abandoned end');
  assert.ok(frames.every(f=>f.gap>2*WALK.radius),'room to pass on the way back');
  wait(5);
  together();
  assert.ok(spot.x< -4);
  advance({x:-6,z:14},WALK.walk);
  wait(4);
  together();
  assert.ok(spot.z>12,'can follow a detour in another direction');
});

test('a narrow path closes the shoulder without pulling him through the wall',()=>{
  let contacts = 0;
  const world = {...flat,collide(p,r,band) {
    assert.ok(band.interior);
    if (p.x<=3 || p.x>15 || p.z>=-.65+r) return false;
    contacts++;
    if (p.x-3 < -.65+r-p.z) p.x = 3;
    else p.z = -.65+r;
    return true;
  }};
  const {advance,frames,wait,together} = walk(.05,world);
  advance({x:21,z:0},WALK.walk);
  wait(4);
  together();
  assert.ok(contacts);
  assert.ok(frames.every(f=>f.x<=3 || f.x>15 || f.z>=-.65+WALK.radius));
});

test('Přelouč follows the actual CZ station footway, including a return around the west wall',async t=>{
  const {localWorld} = await import('./bridge-world.mjs');
  const world = await localWorld(t,['-3,-1'],platform);
  world.built = new Map();
  world.interiors = {hidden:new Set(),models:new Map(),isActive:()=>false,pushOut:()=>false,supportY:()=>-Infinity};
  const route = [];
  for (let at=towardsCars(platform); at!==lot && route.length<6; at=towardsCars(at)) route.push(at);
  assert.equal(route.length,5);
  assert.equal(world.buildingAt(-13017,-859).t,'transportation');
  for (const pace of [WALK.walk,WALK.sprint,null]) {
    const {advance,wait,together,frames,player} = walk(.05,world,platform);
    if (pace) {
      for (const at of route) advance(at,pace);
      wait(6);
      together();
      advance(lot,pace);
      wait(4);
    } else {
      // No observed steps during an interruption across the station.
      Object.assign(player.pos,lot);
      wait(20);
    }
    together();
    assert.ok(frames.some(f=>f.x < -13045),'walks around the end of the station');
    for (const at of [...route].reverse()) advance(at,pace ?? WALK.jog);
    advance(platform,pace ?? WALK.jog);
    wait(8);
    together();
    assert.equal(distance(player.pos,platform),0);
    for (const f of frames) {
      const probe = {x:f.x,z:f.z};
      world.collide(probe,WALK.radius,{interior:true,yLo:f.y+INTERIOR.stepUp-.06,
        yHi:f.y+INTERIOR.headroom,aboveY:f.y+.3});
      assert.ok(distance(probe,f)<.001,'clear of walls and tracks');
      assert.ok(Math.abs(f.y-world.supportY(f.x,f.z,f.y+INTERIOR.stepUp))<.04,'feet on the paving');
    }
  }
});
