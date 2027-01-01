import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { blank, parse, serialize, welcomeState } from '../js/savegame.js';
import { Onboarding } from '../js/onboarding.js';
import { createStory } from '../js/welcome/story/controller.js';
import { STATION_DROPOFF as start } from '../js/welcome/station-meet.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene, PerspectiveCamera } = await import('three');
const { Player } = await import('../js/player.js');
const { installDummies } = await import('../js/characters/dummy.js');
const m2 = await import('../js/welcome/story/m2/index.js');
const { board, walkIn } = await import('../js/welcome/story/m2/train/station.js');
installDummies();

function setup(t) {
  const elements = new Set();
  const find = name => [...elements].find(node=>node.className===name);
  globalThis.innerWidth = 1280;
  globalThis.innerHeight = 720;
  globalThis.document = {
    createElement:()=>({
      style:{}, setAttribute(){}, append(){},
      remove(){ elements.delete(this); this.isConnected=false; },
    }),
    body:{append(node){ elements.add(node); node.isConnected=true; }},
    querySelector:selector=>selector.includes('.kb-subtitle') && find('kb-subtitle'),
  };
  const input = {keys:new Set(['KeyW']), moveX:0, moveZ:-1, touch:{}};
  const world = {walkY:()=>0,supportY:()=>0,collide:()=>false};
  const player = new Player(new Scene(),start.x,start.z,Math.PI/2,'sprint:1');
  const state = welcomeState({phase:'station',kuba:{outcome:'delivered'},next:{transfer:'train'}});
  const ctx = {active:true,phase:state.phase,player,input,world,state,game:{},trains:{opts:{}},express:{_origin:()=>null},
    camera:new PerspectiveCamera(),phone:{close(){}},worldMap:{setWaypoint(x,z){this.waypoint={x,z};}},
    tickets:{fareMode:()=>'tickets',marked:()=>false,has:()=>false},wallet:{money:()=>850},
    speakClip:()=>({stop(){}}),hint(){},save:()=>assert.fail('the tip cannot create a checkpoint')};
  const story = createStory(ctx,{'./m2/index.js':async()=>m2});
  const dt = 1/60;
  function step(n=1) {
    for (let i=0;i<n;i++) {
      if (ctx.active) player.update(dt,{input,world,camYaw:Math.PI/2});
      story.update(dt);
      story.afterCamera(dt);
    }
  }
  async function begin() {
    Object.assign(player.pos,start);
    assert.ok(await story.select(2));
    step();
    assert.equal(story.marker.label,'Hlavní vchod');
  }
  t.after(()=>{
    story.dispose();
    assert.ok(!find('kb-sprint'));
    delete globalThis.document;
    delete globalThis.innerWidth;
    delete globalThis.innerHeight;
  });
  return {ctx,story,begin,step,player,input,tip:()=>find('kb-sprint')};
}

test('the first approach explains both paces without changing the route, right Shift sprints and releases', async t=>{
  const {ctx,story,begin,step,player,input,tip}=setup(t);
  assert.match(new Onboarding().view().keys,/Shift<\/kbd> běh/);
  await begin();
  const objective=story.card().hint, pin=ctx.worldMap.waypoint;
  assert.deepEqual(pin,walkIn[0]);
  step(58);
  assert.ok(!tip());
  step(30);
  assert.match(tip().innerHTML,/Běh.*Shift.*Sprint.*rychle 2×.*Shift.*podruhé drž/);
  assert.equal(story.card().hint,objective);
  assert.equal(ctx.worldMap.waypoint,pin);
  const shift='ShiftRight';
  input.keys.add(shift);
  step(32);
  assert.equal(player.speed,5.6);
  assert.ok(!player.sprinting && tip());
  input.keys.delete(shift);
  step(3);
  input.keys.add(shift);
  step(4);
  input.keys.delete(shift);
  step(3);
  input.keys.add(shift);
  step();
  assert.ok(player.sprinting && !tip());
  step(25);
  assert.equal(player.speed,8.8);
  assert.ok(player.stamina<1);
  input.keys.delete(shift);
  step(35);
  assert.equal(player.speed,2.3);
  assert.ok(!player.sprinting && !tip());
});

test('sprint before accepting M2 is remembered for this character even after full recovery', async t=>{
  const {ctx,begin,step,player,input,tip}=setup(t);
  ctx.phase=ctx.state.phase='explore';
  ctx.state.kuba={};
  delete ctx.state.next.transfer;
  input.keys.add('ShiftLeft');
  step(3);
  input.keys.delete('ShiftLeft');
  step(3);
  input.keys.add('ShiftLeft');
  step(6);
  assert.ok(player.sprinting);
  input.keys.delete('ShiftLeft');
  step(60);
  assert.equal(player.stamina,1);
  ctx.phase=ctx.state.phase='station';
  ctx.state.kuba.outcome='delivered';
  ctx.state.next.transfer='train';
  await begin();
  step(120);
  assert.ok(!tip());
  assert.equal(ctx.state.next.sprintHintDone,true);
});

test('a late second press only runs, a second press inside 340 ms skips the upcoming tip', async t=>{
  const {ctx,begin,step,player,input,tip}=setup(t);
  await begin();
  input.keys.add('ShiftLeft');
  step();
  input.keys.delete('ShiftLeft');
  step(20);
  input.keys.add('ShiftLeft');
  step();
  assert.ok(!player.sprinting && !ctx.state.next.sprintHintDone);
  input.keys.delete('ShiftLeft');
  step(19);
  input.keys.add('ShiftLeft');
  step();
  assert.ok(player.sprinting && ctx.state.next.sprintHintDone);
  input.keys.delete('ShiftLeft');
  step(140);
  assert.ok(!tip());
});

test('no stationary, analog, touch or blocked prompt, no time borrowed from interrupted movement', async t=>{
  const {ctx,begin,step,input,tip}=setup(t);
  input.moveZ=0;
  await begin();
  step(120);
  input.moveZ=1;
  step(85);
  input.moveZ=-1;
  input.keys.clear();
  step(95);
  input.touch.active=true;
  input.keys.add('ShiftLeft');
  step(90);
  input.touch.active=false;
  input.keys.clear();
  input.keys.add('ArrowUp');
  ctx.worldMap.open=true;
  step(95);
  ctx.worldMap.open=false;
  const subtitle=document.createElement('div');
  subtitle.className='kb-subtitle';
  document.body.append(subtitle);
  step(90);
  subtitle.remove();
  step(48);
  ctx.active=false;
  step(90);
  ctx.active=true;
  step(42);
  assert.ok(!tip() && !ctx.state.next.sprintHintDone);
  step(40);
  assert.ok(tip());
  document.body.append(subtitle);
  step();
  assert.ok(!tip());
  subtitle.remove();
  step(120);
  assert.ok(!tip());
});

test('a stopped player can finish reading, the five-second tip expires and stays gone on retry or reload', async t=>{
  const {ctx,story,begin,step,input,tip}=setup(t);
  await begin();
  step(90);
  input.moveZ=0;
  step(240);
  assert.ok(tip());
  step(65);
  assert.ok(!tip());
  story.card().cancel();
  input.moveZ=-1;
  await begin();
  step(110);
  assert.ok(!tip());
  const saved=parse(serialize({...blank(),welcome:ctx.state})).state.welcome;
  assert.deepEqual(saved.next,{transfer:'train',sprintHintDone:true});
  assert.equal(welcomeState().next.sprintHintDone,undefined);
});

test('a police interruption removes the tip before the return checkpoint and a retry stays quiet', async t=>{
  const {ctx,story,begin,step,tip}=setup(t);
  let stars=0, saved;
  ctx.wanted={stars:()=>stars};
  ctx.save=()=>{
    assert.ok(!tip());
    saved=welcomeState(ctx.state);
    return true;
  };
  await begin();
  step(90);
  assert.ok(tip());
  stars=1;
  step();
  assert.ok(!story.active && !tip());
  assert.deepEqual(saved.next,{transfer:'train',sprintHintDone:true});
  stars=0;
  await begin();
  step(120);
  assert.ok(!tip());
});

for (const reason of ['cancel','pause','car','hall','dispose']) {
  test('removes the tip on '+reason, async t=>{
    const {ctx,story,begin,step,player,tip}=setup(t);
    await begin();
    step(90);
    assert.ok(tip());
    if (reason==='cancel') story.card().cancel();
    if (reason==='dispose') story.dispose();
    if (reason==='pause') ctx.active=false;
    if (reason==='car') ctx.game.car={};
    if (reason==='hall') Object.assign(player.pos,board);
    if (story.active) step();
    assert.ok(!tip());
    if (reason==='hall') assert.match(story.card().hint,/Jízdenky/);
  });
}
