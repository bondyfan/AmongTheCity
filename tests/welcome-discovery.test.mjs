import assert from 'node:assert/strict';
import test from 'node:test';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene, Group, BufferGeometry, PerspectiveCamera } = await import('three');
const { mount } = await import('../js/welcome/discovery/index.js');
const { makeBall } = await import('../js/welcome/discovery/ball.js');

function station(overrides = {}) {
  const scene = new Scene(), lamp = new BufferGeometry(), mesh = new Group();
  mesh.userData.indicator = {near:lamp};
  scene.add(mesh);
  let saved = null;
  const ctx = {
    phase:'explore', elapsed:0, active:true, camera:new PerspectiveCamera(), scene,
    world:{walkY:()=>221,collide:()=>false},
    game:{mode:'play'}, player:{pos:{x:25,z:-122},y:221,grounded:true},
    loanCar:{x:27.3,z:-119.7,y:221,kind:'octavia',mesh,unlocked:true},
    state:{discovery:{},kuba:Object.freeze({}),next:Object.freeze({})},
    save() { saved = structuredClone(ctx.state); },
    setPhase() { assert.fail('Only the phone may advance explore'); },
    ...overrides,
  };
  const play = mount(ctx);
  function advance(seconds, move = null, hz = 60) {
    for (let i=0; i<Math.round(seconds*hz); i++) {
      if (ctx.active) ctx.elapsed += 1/hz;
      move?.(ctx.player,1/hz);
      play.update?.(1/hz);
      play.afterCamera?.(1/hz);
    }
  }
  const get = name=>scene.getObjectByName('welcome-'+name);
  function empty() {
    assert.deepEqual(scene.children,[mesh]);
    assert.equal(mesh.children.length,0);
    assert.equal(play.use?.() ?? false,false);
    assert.equal(ctx.player.ragdoll,undefined);
  }
  return {ctx,advance,get,play,empty,lamp,saved:()=>saved};
}

for (const hz of [20,60]) test('walking into the pass makes the keeper fall and recover at '+hz+' Hz',()=>{
  const {ctx,advance,get,empty} = station();
  advance(3.2,null,hz);
  const ball = get('football'), actor = get('keeper');
  const from = actor.position.clone();
  assert.ok(Math.abs(ball.position.x-22.63)<.02 && Math.abs(ball.position.z+119.12)<.02);
  advance(1.55,({pos},dt)=>{
    pos.x -= dt*2.3/Math.SQRT2;
    pos.z += dt*2.3/Math.SQRT2;
  },hz);
  assert.ok(ball.position.x<22.5 && ball.position.y>221.13);
  const fixed = structuredClone(ctx.player);
  advance(.95,null,hz);
  assert.ok(actor.position.distanceTo(from)>.3);
  assert.ok(Math.abs(actor.quaternion.w)<.94);
  advance(2,null,hz);
  assert.ok(Math.abs(actor.rotation.x)<.001 && actor.position.y===221);
  advance(20,null,hz);
  assert.deepEqual(ctx.player,fixed);
  assert.equal(ctx.phase,'explore');
  empty();
});

test('stand on the drawn granite, preserve a higher physical floor',()=>{
  const world = {terrain:{heightAt:()=>221},walkY:x=>x>22 ? 221.23 : 221,collide:()=>false};
  const {advance,get,play} = station({world});
  advance(3.2);
  assert.equal(get('keeper').position.y,221.196);
  assert.ok(Math.abs(get('football').position.y-221.346)<.002);
  play.dispose();
});

test('ignore from handover, get the car cue, keep control and never replay on resume',()=>{
  const {ctx,advance,get,play,empty,saved} = station();
  const before = structuredClone(ctx.player);
  advance(.2);
  const ball = get('football'), keeper = get('keeper');
  const standing = keeper.position.clone();
  let freed = 0;
  for (const resource of [ball.geometry,ball.material]) resource.addEventListener('dispose',()=>freed++);
  advance(4.95);
  assert.ok(get('indicators').visible);
  assert.equal(play.use?.() ?? false,false);
  assert.deepEqual(saved(),{discovery:{seen:true},kuba:{},next:{}});
  advance(3);
  assert.equal(get('indicators'),undefined);
  assert.deepEqual(keeper.position,standing);
  advance(1.5);
  assert.ok(keeper.position.distanceTo(standing)>1);
  advance(12);
  empty();
  assert.equal(freed,2);
  play.dispose();
  assert.equal(freed,2);
  assert.deepEqual(ctx.player,before);
  assert.equal(ctx.phase,'explore');
  assert.deepEqual(mount({...ctx,elapsed:0,state:saved()}),{});
});

test('a panel delays the offer and hides the flash, and the pause cannot launch a pass',()=>{
  const {ctx,get,advance,play} = station({active:false});
  advance(12);
  assert.equal(get('discovery'),undefined);
  ctx.active = true;
  advance(5.1);
  const ball = get('football').position.clone();
  ctx.active = false;
  Object.assign(ctx.player.pos,{x:23.2,z:-119.8});
  advance(10);
  assert.equal(get('indicators').visible,false);
  ctx.active = true;
  advance(1);
  assert.deepEqual(get('football').position,ball);
  play.dispose();
});

test('a sideways kick can miss, and crossing above the ball never triggers a save',()=>{
  for (const grounded of [false,true]) {
    const {ctx,advance,get,play} = station();
    advance(3.2);
    const ball = get('football').position, actor = get('keeper').position;
    const start = actor.clone();
    ctx.player.pos = {x:ball.x-1,z:ball.z};
    ctx.player.grounded = grounded;
    advance(.6,({pos},dt)=>{pos.x+=2.3*dt;});
    assert.equal(ball.x>23.5,grounded);
    advance(.4);
    assert.deepEqual(actor,start);
    play.dispose();
  }
});

test('boarding, leaving, phone handover and early teardown free only owned resources',()=>{
  for (const leave of [
    ({player,loanCar})=>{player.boarding={veh:loanCar};},
    ({game,loanCar})=>{game.car=loanCar;},
    ({player})=>{player.bike={};},
    ({player})=>{player.pos.x=70;},
    ctx=>{ctx.active=false;ctx.phase='kuba';},
    (_,play)=>play.dispose(),
  ]) {
    const {ctx,play,lamp,advance,get,empty} = station();
    lamp.addEventListener('dispose',()=>assert.fail('The loan car owns this geometry'));
    advance(5.1);
    assert.ok(get('indicators'));
    leave(ctx,play);
    advance(.1);
    empty();
    play.dispose();
    advance(1);
    empty();
  }
});

test('no film, late save, other mode, blocked path or distant spawn starts the event',()=>{
  for (const overrides of [
    {phase:'film'}, {phase:'kuba'}, {elapsed:75}, {game:{mode:'menu'}},
    {world:{walkY:()=>221,collide:()=>true}}, {player:{pos:{x:98,z:-122},grounded:true}},
  ]) {
    const {advance,empty,saved} = station(overrides);
    advance(.25);
    empty();
    assert.equal(saved(),null);
  }
});

test('a solid surface redirects the ball without moving any world object',()=>{
  const root = new Group();
  const ball = makeBall(root,{walkY:()=>0,collide(p,r) {
    if (p.x+r<=1) return false;
    p.x = 1-r;
    return true;
  }},{x:0,z:0});
  ball.kick(1,0,9,1.8);
  for (let i=0; i<8; i++) {
    ball.update(.05);
    assert.ok(ball.p.x<=.885 && ball.p.y>=.116);
  }
  assert.ok(ball.p.x<0);
  ball.dispose();
  assert.equal(root.children.length,0);
});
