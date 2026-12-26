import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
const {Player} = await import('../js/player.js');
const {Scene, Group} = await import('three');
const {installDummies} = await import('../js/characters/dummy.js');

let skins;
function setup(slope = 0, skinned = true) {
  if (skinned) skins ??= installDummies();
  const scene = new Scene();
  const p = new Player(scene,0,0,0,'patient');
  const floor = (x,z) => 204 + slope*z + .025*x;
  const world = {supportY:floor, walkY:floor, collide:()=>false};
  const input = {keys:new Set(), moveZ:0, moveX:0, touch:{}};
  const step = (dt=1/60) => p.update(dt,{input,camYaw:0,world});
  p.y = 204;
  step();
  return {scene,p,floor,world,input,step};
}

test('the fallback figure falls, stays down even with input and can stand again', () => {
  const {p,world,step,input} = setup(0,false);
  p.die(world);
  input.moveZ = -1;
  for (let i=0; i<400; i++) step();
  assert.ok(p.ragdoll.stay && p.ragdoll.phase==='lie');
  assert.ok(Math.abs(Math.cos(p.mesh.rotation.x)) < .001);
  assert.equal(p.speed,0);
  p.endRagdoll();
  step();
  assert.ok(p.speed>0);
  p.dispose();
});

test('the last displayed pose falls with its stride, settles on the slope, then releases the skin', () => {
  for (const [speed,slope] of [[0,0],[1.7,-.12],[4.5,.15],[5,-.17]]) {
    const {p,world,floor,input,step} = setup(slope);
    p.speed = speed;
    p._animate(.6, speed/5.6, speed>3 ? 1 : 0, speed);
    p._cit.pose();
    const before = p._cit.joints().head;
    p.die(world);
    input.moveZ = -1;
    const stride = p.walkT;
    assert.ok(before.distanceTo(p._cit.joints().head)<.01);
    let mid = false;
    for (let i=0; i<300; i++) {
      step();
      const head = p._cit.joints().head;
      const height = head.y-floor(head.x,head.z);
      if (height>.4 && height<1.1) mid = true;
      assert.ok(height>.04, 'head clears the ground at '+height);
      assert.equal(p.walkT,stride);
    }
    const settled = p._cit.joints();
    assert.ok(mid && p.ragdoll.phase==='lie' && p.speed===0);
    for (const k of ['head','hips','chest','footL','footR']) {
      const q=settled[k], delta=q.y-floor(q.x,q.z);
      assert.ok(delta>-.02 && delta<.6,k+' relative height '+delta);
    }
    if (speed>3) assert.ok(p.pos.z < -1);
    for(let i=0;i<60;i++) step();
    assert.deepEqual(p._cit.joints().head,settled.head);
    p.endRagdoll();
    step();
    p._cit.pose();
    assert.ok(p._cit.joints().head.y>p.y+1.3 && p.speed>0);
    p.dispose();
  }
});

test('death vacates the seat and restores a visible actor to world space',()=>{
  const {p,scene,step,world} = setup();
  const car = {mesh:new Group(),x:2,z:5,y:204,heading:0,speed:2,kind:'octavia'};
  scene.add(car.mesh);
  p.setInCar(car);
  p.mesh.visible=false;
  p._cit.pose();
  p.die(world);
  assert.ok(p.mesh.visible && p.mesh.parent===scene && !car.seats[0] && !p.inCar);
  for(let i=0;i<300;i++) step();
  assert.ok(p.pos.x>car.x+1.2 && p.ragdoll.phase==='lie');
  const head=p._cit.joints().head;
  assert.ok(head.y-p.y < .5 && head.x>car.x+1);
  p.dispose();
});

test('a fatal landing inside the ragdoll step cannot start a second flight or a get-up',()=>{
  const {p,world,step,floor} = setup(.13);
  p.tumble(5,1,2,{onHit:()=>p.die(world)});
  const flight = p.ragdoll;
  for(let i=0;i<400;i++) step();
  assert.equal(p.ragdoll,flight);
  assert.ok(flight.fatal && flight.stay && flight.phase==='lie');
  const q = p._cit.joints().head;
  assert.ok(q.y > floor(q.x,q.z) && q.y-floor(q.x,q.z)<.55);
  p.endRagdoll();
  p.tumble(1,1);
  for(let i=0;i<240 && p.ragdoll.phase!=='rise';i++) step();
  assert.equal(p.ragdoll.phase,'rise');
  p.die(world);
  for(let i=0;i<320;i++) step();
  assert.ok(p.ragdoll.fatal && p.ragdoll.phase==='lie');
  p.dispose();
});

test('waiting for local rescue releases the pose in place, H chooses a hospital once on the next fall', async()=>{
  const {RoomAid} = await import('../js/room-aid.js');
  const vitals = await import('../js/vitals.js?down-pose');
  const {p,world,step} = setup(.05);
  const net = {uid:'patient', net:{code:'local',joined:1}, remotes:new Map()};
  let visits = 0;
  const revive = () => {p.endRagdoll(); vitals.revive();};
  const aid = new RoomAid({net,player:p,vitals,clock:()=>1000,show(){},
    service:{peds:{peds:[]}},revive,hospital(){visits++;revive();}});
  vitals.onDown(()=>{p.die(world); aid.down();});
  vitals.damage(5);
  assert.ok(!aid.mine && !p.ragdoll);
  vitals.damage(400);
  for(let i=0;i<400;i++) step();
  aid.tick(.03);
  const site={...p.pos};
  assert.ok(aid.mine && vitals.down() && p.ragdoll.phase==='lie');
  aid.finish(false);
  step();
  assert.deepEqual(p.pos,site);
  assert.ok(!vitals.down() && !p.ragdoll && !visits);
  vitals.damage(400);
  step();
  assert.ok(aid.press());
  assert.ok(!aid.press() && !vitals.down() && !p.ragdoll);
  assert.equal(visits,1);
  p.dispose();
});
