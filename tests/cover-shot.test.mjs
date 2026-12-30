import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Armory } from '../js/armory.js';
import { takeCover, leaveCover } from '../js/player-cover.js';
import { GardenContacts } from '../js/brozanska-ultra/contacts.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene, PerspectiveCamera, Vector3, Quaternion } = await import('three');
const { Player } = await import('../js/player.js');
const { CityWorld } = await import('../js/city.js');
const { FootCombat } = await import('../js/foot-combat.js');
const { Hands } = await import('../js/handguns.js');
const { installDummies } = await import('../js/characters/dummy.js');
installDummies();

function setup(t,{side=0,slot=1,wall=!!side,dt=1/60}={}) {
  const scene = new Scene(), camera = new PerspectiveCamera(55,1,.075,350);
  const player = new Player(scene,side*1.78,.74,0,'cover-shot:1');
  const cars = wall ? [] : [{x:0,z:-.9,y:0,len:4.7,wid:1.8,heading:Math.PI/2,height:1.48}];
  const buildings = wall ? [{o:[[-2,0],[2,0],[2,-3],[-2,-3]],h:8,y:0}] : [];
  const world = Object.assign(Object.create(CityWorld.prototype),{
    city:{chunkIndex:{get:()=>({buildings})}}, scene, terrain:{heightAt:()=>0},
    carHulls:()=>cars, gardenContacts:new GardenContacts(),
    supportY:()=>0, _base:()=>0, _top:b=>b.h, heightAt:()=>0,
    interiors:{hidden:new Set(),isActive:()=>false,pushOut:()=>false,traceImpact:()=>null,
      visit:{frame(cam,p,dt,yaw,pitch){cam.rotation.set(.16-pitch,yaw,0,'YXZ');}}},
  });
  const input = {keys:new Set(),mouse:{right:false},moveX:0,moveZ:0,attackHeld:false,
    cancelCombat(){this.mouse.right=this.leftPressed=this.attackHeld=false;}};
  const arms = new Armory(), hands = new Hands(), shots = [];
  const foot = Object.assign(Object.create(FootCombat.prototype),{
    world, arms, hands, cars:()=>cars, pitch:0, stats:{shots:0}, combat:{targets:[],now:1},
    sounds:{fire(){}}, report(){}, hud:{update(){},feedback(){}}, fx:{update(){},impact(){},
      fire(start,end){shots.push({start:start.clone(),end,peek:player.cover?.peek});}},
  });
  t.after(()=>{hands.restore(); hands.dispose(); player.dispose();});
  arms.equip(slot,false);
  assert.ok(takeCover(player,world));
  // Match main's input order. A tap can begin and end between game ticks.
  function step(n=1,firstPerson=false,yaw=0) {
    for (let i=0;i<n;++i) {
      hands.restore();
      player.update(dt,{input,world,camYaw:yaw,armed:foot.armed});
      if (foot.armed) foot.frame(camera,player,yaw,0,dt,firstPerson);
      foot.update(dt,player,camera,input,true,input.leftPressed);
      input.leftPressed = false;
    }
  }
  return {player,foot,input,arms,hands,cars,camera,shots,world,step};
}

for (const dt of [1/120,1/30,1/15]) test('one released tap clears a car during draw at '+1/dt+' Hz',t=>{
  const {input,player,shots,arms,step} = setup(t,{dt});
  input.leftPressed = true;
  step();
  assert.equal(arms.ammo.rounds,12);
  assert.equal(player.coverTrigger,true);
  step(Math.ceil(1/dt));
  assert.equal(shots.length,1);
  assert.ok(shots[0].peek>.88 && shots[0].start.y>1.48);
  assert.equal(arms.ammo.rounds,11);
  assert.equal(player.cover.peek,0);
  assert.equal(player.coverTrigger,false);
});

const forward = bone => new Vector3(0,0,-1).applyQuaternion(bone.getWorldQuaternion(new Quaternion()));
const position = bone => bone.getWorldPosition(new Vector3());

for (const slot of [0,1,5]) test('backs against the car, looks along it and steps both ways, slot '+slot,t=>{
  const {player,input,step} = setup(t,{slot});
  const j = player._cit.parts;
  step();
  assert.ok(forward(j.chest).z < -.95);
  step(8);
  assert.ok(Math.abs(forward(j.chest).z)<.5);
  step(14);
  assert.ok(forward(j.chest).z>.95);
  assert.ok(position(j.chest).z < player.pos.z-.12);
  for (const sign of [-1,1]) {
    input.moveX = sign;
    const heights = [];
    for (let i=0;i<32;i++) {
      step();
      const left = position(j.footL), right = position(j.footR);
      heights.push(right.y-left.y);
      assert.ok(left.x-right.x>.11, 'shoes stay apart on the closing step');
      assert.ok(forward(j.chest).z>.9);
    }
    assert.ok(Math.min(...heights)<-.035 && Math.max(...heights)>.035);
    assert.ok(forward(j.head).x*sign>.6);
    assert.equal(player.cover.peek,0);
  }
});

for (const sign of [-1,1]) test('pivot, sight and return over the car on shoulder '+sign,t=>{
  const {player,input,step,shots} = setup(t);
  const j = player._cit.parts;
  step(30,false,sign*.25);
  const low = position(j.head).y;
  const floor = position(j.footL).y;
  let prev = forward(j.chest), raised = 0;
  input.mouse.right = true;
  for (let i=0;i<21;i++) {
    // Cross the ambiguous half turn while still stepping. The feet and
    // torso must not suddenly start rotating the other way.
    const yaw = sign*(.25-i*.025);
    step(1,false,yaw);
    const dir = forward(j.chest);
    assert.ok(dir.angleTo(prev)<.52);
    if (i===6) assert.ok(dir.x*sign<-.65);
    const left = position(j.footL).y, right = position(j.footR).y;
    assert.ok(Math.abs(Math.min(left,right)-floor)<.01);
    raised = Math.max(raised,Math.abs(left-right));
    prev = dir;
  }
  assert.ok(raised>.04);
  assert.ok(position(j.head).y-low>.32);
  assert.ok(prev.dot(new Vector3(-Math.sin(player.heading),0,-Math.cos(player.heading)))>.999);
  input.mouse.right = false;
  step(20,false,-sign*.25);
  assert.ok(forward(j.chest).z>.95);
  assert.ok(Math.abs(position(j.head).y-low)<.025);
  assert.equal(shots.length,0);
});

test('armed Q release unlocks movement immediately and unwinds the body without a snap',t=>{
  const {player,input,step,hands,shots} = setup(t);
  const j = player._cit.parts;
  step(30);
  const prev = forward(j.chest);
  leaveCover(player,input);
  input.moveX=1;
  step();
  assert.ok(player.pos.x>0 && !player.cover);
  assert.ok(prev.angleTo(forward(j.chest))<.2);
  step(20);
  assert.ok(forward(j.chest).z<-.95 && j.body.position.y>-.08);
  assert.equal(shots.length,0);
  hands.restore();
  assert.ok(Math.abs(j.body.position.z)<1e-6);
});

for (const side of [-1,1]) test('hold aim, shoot past the '+side+' corner, lower the gun and restore the walk',t=>{
  const {player,input,step,shots,camera,hands,foot} = setup(t,{side});
  step(30);
  const j = player._cit.parts, at = bone=>bone.getWorldPosition(new Vector3());
  const hidden = at(j.head);
  assert.ok(j.body.position.y<-.3);
  input.mouse.right=true;
  step(45);
  assert.equal(shots.length,0);
  assert.equal(player.cover.peek,1);
  assert.ok((at(j.head).x-hidden.x)*side>.33);
  assert.ok((camera.position.x-player.pos.x)*side>.5);
  input.leftPressed=true;
  step(15);
  assert.equal(shots.length,1);
  assert.ok(shots[0].start.x*side>2);
  assert.equal(player.cover.peek,1);
  step(2,true);
  assert.ok(camera.position.x*side>2);
  input.mouse.right=false;
  step(25);
  assert.equal(player.cover.peek,0);
  assert.ok(at(j.head).distanceTo(hidden)<.02);
  hands.restore();
  assert.ok(Math.abs(j.body.position.z)<1e-6);
  assert.ok(Math.abs(j.torso.rotation.y)<1e-6);
  leaveCover(player,input);
  step();
  assert.ok(foot.armed && j.body.position.y>-.08);
});

test('a solid wall, a tall vehicle and an obstructed shoulder never spend a round',t=>{
  for (const opts of [{wall:true},{},{side:1}]) {
    const {input,step,arms,shots,player,cars,world,foot,camera} = setup(t,opts);
    if (cars.length) cars[0].height=2.2;
    if (opts.side) world.buildingHitAt=(x,y,z)=>x>1.97 && x<2.1 && z>.25;
    input.leftPressed=true;
    step(60);
    assert.equal(shots.length,0);
    assert.equal(arms.ammo.rounds,12);
    assert.equal(arms.kick,0);
    assert.equal(player.cover.peek,0);
    foot.fire(player,camera,0);
    assert.equal(shots.length,0);
  }
});

test('a brief click reaches the target once from the leaning first-person view',t=>{
  const {input,player,foot,step,shots}=setup(t,{side:-1});
  const target={x:player.pos.x-.55,y:0,z:-5};
  const hits=[];
  foot.combat.targets.push({nearest(x,z,r,want){want(target);}});
  foot.combat.bullet=(hit,damage)=>hits.push([hit.object,damage]);
  step(30,true);
  input.leftPressed=true;
  step(45,true);
  assert.deepEqual(hits,[[target,34]]);
  assert.equal(shots.length,1);
  assert.equal(player.cover.peek,0);
});

test('leaving or holstering drops the buffered tap before a free shot',t=>{
  for (const leave of [true,false]) {
    const {player,input,step,arms,shots,foot} = setup(t);
    input.leftPressed=true;
    step();
    if (leave) leaveCover(player,input);
    else foot.select(0,player,input);
    step(48);
    assert.equal(shots.length,0);
    assert.equal(arms.inventory[1].rounds,12);
    assert.equal(player.coverTrigger,false);
  }
});

test('a gate in the line of fire rejects the tap even when it opens immediately afterwards',t=>{
  const {input,player,world,step,arms,shots}=setup(t,{side:1});
  input.mouse.right=true;
  step(40);
  const open=world.gardenContacts.segment(2.05,-.46,3,-.46,.06,0,2);
  input.leftPressed=true;
  step();
  assert.equal(player.cover.peek,1);
  open();
  step(15);
  assert.equal(arms.ammo.rounds,12);
  assert.equal(shots.length,0);
  input.leftPressed=true;
  step();
  assert.equal(shots.length,1);
});

test('an automatic fires one released click and a sustained burst only while exposed',t=>{
  const {input,player,step,shots,arms}=setup(t,{slot:5});
  step(20);
  input.leftPressed=true;
  step(42);
  assert.equal(shots.length,1);
  assert.equal(player.cover.peek,0);
  input.attackHeld=true;
  step(40);
  assert.ok(shots.length>=5 && shots.length<=7);
  assert.ok(shots.every(s=>s.peek>.88));
  input.attackHeld=false;
  const rounds=arms.ammo.rounds;
  step(30);
  assert.equal(arms.ammo.rounds,rounds);
  assert.equal(player.cover.peek,0);
});

test('unarmed sidesteps bend both knees and lift alternating feet, without peeking',t=>{
  const {player,input,step} = setup(t,{slot:0,wall:true});
  const j = player._cit.parts, foot = bone=>bone.getWorldPosition(new Vector3()).y;
  input.mouse.right=true;
  step(20);
  assert.ok(j.kneeL.rotation.x<-1.3 && j.kneeR.rotation.x<-1.3);
  const diff=[];
  input.moveX=1;
  for (let i=0;i<42;i++) {
    step();
    diff.push(foot(j.footR)-foot(j.footL));
    assert.equal(player.cover.peek,0);
  }
  assert.ok(Math.min(...diff)<-.035 && Math.max(...diff)>.035);
});
