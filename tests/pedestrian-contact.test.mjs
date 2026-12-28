import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Chatter } from '../js/chatter.js';
import { BY_ID, clipId } from '../js/chatterlines.js';
import { existsSync } from 'node:fs';
import { PedestrianContact, giveWay } from '../js/pedestrian-contact.js';
import { PassingGesture } from '../js/pedestrian-gesture.js';
import { WALK } from '../js/config.js';
import { venueActor } from '../js/npc-impact.js';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { installDummies } = await import('../js/characters/dummy.js');
const { makeCitizen } = await import('../js/citizen.js');
installDummies();

function setup(x=0,z=2) {
  const scene = new T.Scene();
  const world = {scene, collide:()=>false, supportY:()=>0};
  const contact = new PedestrianContact();
  const player = {pos:{x,z}, y:0, speed:0, grounded:true, heading:0, mesh:new T.Group()};
  const p = {x:0,z:0,pid:3,state:'walk',mesh:new T.Group(),heading:Math.PI,hp:100};
  scene.add(player.mesh,p.mesh);
  const walkers = [p];
  const step = (speed,dt=1/60,pose=true) => {
    contact.resetFrame();
    player.speed = speed;
    contact.begin(player,world);
    player.pos.z -= speed*dt;
    player.mesh.position.set(player.pos.x,player.y,player.pos.z);
    contact.resolve(dt,walkers,pose);
    return contact.bumps;
  };
  return {scene,world,contact,player,p,walkers,step};
}

for (const fps of [20,60,120]) test('walk, jog and sprint pass a stationary walker at '+fps+' Hz',()=>{
  for (const speed of [WALK.walk,WALK.jog,WALK.sprint]) {
    const {player,p,step}=setup();
    const hits=[];
    let min=Infinity;
    for (let i=0;i<Math.ceil(fps*5/speed);i++) {
      const {x,z}=player.pos;
      hits.push(...step(speed,1/fps));
      const dist=Math.hypot(player.pos.x,player.pos.z);
      min=Math.min(min,dist);
      assert.ok(Math.hypot(player.pos.x-x,player.pos.z-z)<=speed/fps*1.04,'abrupt correction');
      assert.equal(player.mesh.position.x,player.pos.x);
      assert.equal(player.mesh.position.z,player.pos.z);
    }
    assert.ok(min>=.569 && min<.61, String(min));
    assert.ok(player.pos.z < -1,'stuck on centreline');
    assert.equal(hits.length,1);
    assert.equal(hits[0].ped,p);
    assert.equal(hits[0].force>=.62,speed>WALK.walk);
    assert.equal(p.hp,100);
    assert.equal(p.state,'walk');
  }
});

test('a long step and an opposite step cannot tunnel, a clean pass stays silent',()=>{
  const a=setup(0,1.1);
  a.step(0);
  a.p.z=.22;
  assert.equal(a.step(12,.15).length,1);
  assert.ok(Math.hypot(a.player.pos.x,a.player.pos.z-a.p.z)>=.569);
  for (const side of [-1,1]) {
    const b=setup(side*.8);
    for (let i=0;i<90;i++) assert.equal(b.step(4).length,0);
    assert.equal(b.player.pos.x,side*.8);
    const c=setup(side*.46);
    for (let i=0;i<90;i++) c.step(4);
    assert.ok(c.player.pos.x*side >= .56);
  }
});

test('a close pass turns the shoulders silently and respects an occupied player pose',t=>{
  for (const free of [true,false]) {
    const {player,step}=setup(.64,1.3);
    const c=player._cit=makeCitizen({seed:321,archetype:'m30'});
    t.after(()=>c.dispose());
    c.standPose();
    let turn=0;
    for(let i=0;i<80;i++) {
      assert.equal(step(2.3,1/60,free).length,0);
      turn=Math.max(turn,Math.abs(c.parts.chest.rotation.y));
    }
    assert.equal(turn>.1,free);
    assert.equal(c.parts.chest.rotation.y,0);
  }
});

test('a held direction does not repeat the bump, backing off enables another contact',()=>{
  const {world,step}=setup(0,.61);
  world.collide=pos=>{pos.x=0;return true;};
  const hits=[];
  for(let i=0;i<500;i++) hits.push(...step(2));
  assert.equal(hits.length,1);
  for(let i=0;i<20;i++) hits.push(...step(-2));
  for(let i=0;i<32;i++) hits.push(...step(2));
  assert.equal(hits.length,2);
});

test('a sprint cannot squeeze between two overlapping shoulder clearances',()=>{
  for(const half of [.38,.46,.54,.56]) {
    const {player,p,walkers,step,scene}=setup();
    p.x=-half;
    const other={...p,x:half,pid:4,mesh:new T.Group()};
    scene.add(other.mesh);
    walkers.push(other);
    for(let i=0;i<60;i++) {
      step(WALK.sprint,.05);
      for (const q of walkers) {
        const d=Math.hypot(player.pos.x-q.x,player.pos.z-q.z);
        assert.ok(d>=.569,'gap '+(half*2)+', clearance '+d);
      }
    }
    assert.ok(player.pos.z>0 || Math.abs(player.pos.x)>half+.56);
  }
});

test('give way to someone standing still, resume the original route without moving the player',()=>{
  const {contact,player,world,p}=setup(0,0);
  let max=0;
  for(let i=0;i<=300;i++) {
    contact.resetFrame();
    contact.begin(player,world);
    p.z=-3+i/40;
    p.x=0;
    giveWay(p,contact,0,1,1/60,true);
    contact.resolve(1/60,[p],true);
    max=Math.max(max,Math.abs(p.x));
    assert.equal(contact.bumps.length,0);
    assert.ok(Math.hypot(p.x,p.z)>.57);
  }
  assert.ok(max>.6 && max<.8);
  assert.deepEqual(player.pos,{x:0,z:0});
  assert.equal(p.passStep,null);
});

test('the world keeps priority at a wall and an unwalkable drop',()=>{
  const a=setup(.1,1);
  a.world.collide=pos=>{if(pos.x>.18){pos.x=.18;return true;}return false;};
  const hits=[];
  for(let i=0;i<250;i++) {
    hits.push(...a.step(4));
    assert.ok(a.player.pos.x<=.18 && a.player.pos.z>.52);
  }
  assert.equal(hits.length,1);
  const b=setup(0,.61);
  b.world.supportY=()=>-3;
  b.step(4);
  assert.deepEqual(b.player.pos,{x:0,z:.61});
  assert.equal(b.player.y,0);
});

test('skip another floor, hidden, carried, seated and incapacitated people, and airborne motion',()=>{
  for(const set of [a=>a.p.mesh.position.y=3,a=>a.p.mesh.visible=false,a=>a.p.carried=true,
      a=>a.p.pose=2,a=>a.p.state='rag',a=>a.p.state='held',a=>a.player.grounded=false]) {
    const a=setup(0,.6);
    set(a);
    assert.equal(a.step(5,.05).length,0);
    assert.equal(a.player.pos.z,.35);
  }
});

test('registered venue and indoor visitors participate without writing to their positions',()=>{
  for(const venue of [false,true]) {
    const {scene,world,walkers,p,step}=setup(0,.6);
    walkers.length=0;
    const actor=venue ? venueActor(scene,{group:p.mesh},0,world) : p;
    if(!venue) world.interiors={occupants:[p]};
    assert.equal(step(3,.05)[0].ped,actor);
    assert.equal(actor.x,0);
    assert.equal(actor.z,0);
  }
});

test('gesture folds the near arm, leaves legs and occupied hands alone and restores a standing pose',t=>{
  for (const side of [-1,1]) {
    const c=makeCitizen({seed:1234,archetype:'m30'});
    t.after(()=>c.dispose());
    const j=c.parts, g=new PassingGesture();
    c.standPose();
    const near=side===1?'R':'L', far=side===1?'L':'R';
    const idle=j['elbow'+near].rotation.x;
    const knee=j.kneeL.rotation.x;
    const hand=j['hand'+near];
    c.pose();
    const wrist=hand.matrix.elements[13];
    const other=j['arm'+far].rotation.clone();
    g.start(side,1);
    g.apply({...c,hold:{[far]:'phone'}},.16,true);
    c.pose();
    assert.ok(j['elbow'+near].rotation.x>1.8);
    assert.ok(hand.matrix.elements[13] > wrist+.25,'raised wrist on the resolved skeleton');
    assert.ok(side*j.chest.rotation.y<-.3);
    assert.ok(j['arm'+far].rotation.equals(other));
    assert.equal(knee,j.kneeL.rotation.x);
    j.head.rotation.y=1.2;
    g.restore();
    assert.equal(j.head.rotation.y,1.2,'overwrote a subsequent pose');
    assert.equal(j['elbow'+near].rotation.x,idle);
    assert.equal(j.chest.rotation.y,0);
  }
});

test('each intensity has distinct recorded reactions for both voices and three cooldowns',()=>{
  for (const arch of ['m30','f30']) for (const force of [.35,.96]) {
    const c=new Chatter();
    c.voiceOn=false;
    const people=Array.from({length:3},()=>Object.assign(setup().p,{arch}));
    const touch=ped=>c._bumps([{ped,force}]);
    touch(people[0]);
    touch(people[1]);
    assert.equal(c._live.length,1,'street cooldown');
    c._t+=4;
    c._bumpCd=c._reactCd=0;
    touch(people[0]);
    assert.equal(c._live.length,1,'personal cooldown');
    touch(people[1]);
    assert.equal(c._live.length,2);
    assert.notEqual(c._live[0].text,c._live[1].text,'sentence cooldown');
    for(const u of c._live) {
      const line=BY_ID.get(u.id);
      assert.equal(line.cat,'bump');
      assert.equal(['neutral','friendly'].includes(line.mood),force<.62);
      assert.ok(line.g==='a'||line.g===arch[0]);
      const clip=clipId(u.id,c._pedVoice(u.ped).cast);
      assert.ok(existsSync(new URL('../public/assets/voices/'+clip+'.mp3',import.meta.url)),clip);
    }
  }
});
