import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { ARMS, Armory } from '../js/armory.js';
import { trace, shotPath, applySurface, pointAt } from '../js/foot-trace.js';
import { Combat } from '../js/combat.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { FootCombat } = await import('../js/foot-combat.js');

const o = {x:0,y:1.4,z:0}, forward = {x:0,y:0,z:-1};
function crowd(...people) {
  return {
    nearest(x,z,r,want) { return people.filter(want).sort((a,b)=>b.z-a.z)[0]; },
    hurt(p,b) { p.hp -= b.dmg; p.dead = p.hp <= 0; },
  };
}
const walker = (z,x=0) => ({x,z,y:0,state:'walk',hp:100,mesh:{position:{y:0}}});
function fixture(distance) {
  const calls = [];
  const hit = {kind:'door',distance,point:pointAt(o,forward,distance)};
  const interiors = {
    traceImpact(origin,dir,range) { return distance <= range ? hit : null; },
    applyImpact(p, action) { calls.push({p,action}); return {handled:true,destroyed:true}; },
  };
  return {interiors,hit,calls};
}

test('interior API receives the unchanged winning object exactly once',()=>{
  const w = fixture(2), src = crowd(walker(-4));
  const result = trace(w,o,forward,8,[],[src]);
  assert.equal(w.calls.length,0);
  assert.equal(result.kind,'door');
  assert.equal(applySurface(w,result,'bullet',25).destroyed,true);
  assert.deepEqual(w.calls,[{p:w.hit,action:{kind:'bullet',direction:forward,damage:25}}]);
  assert.equal(w.calls[0].p,w.hit);
  assert.equal(applySurface({},result,'bullet',25),undefined);
});

test('near people, car roof, terrain, trunks and walls compete with the door',()=>{
  const w = fixture(5), car = {x:0,y:0,z:-3,len:3,wid:2,heading:Math.PI/2};
  const p = walker(-1.5);
  assert.equal(trace(w,o,forward,6,[car],[crowd(p)]).object,p);
  assert.equal(trace(w,o,forward,6,[car],[crowd(walker(-4))]).object,car);
  assert.equal(trace({...w,heightAt:()=>1.5},o,forward,6,[car]).kind,'ground');
  assert.equal(trace({...w,trunksNear(x,z,r,y,out){out.splice(0,3,0,-1,.16);return 1}},o,forward,6,[car]).kind,'tree');
  assert.equal(trace({...w,buildingHitAt:(x,y,z)=>z<-.5},o,forward,6,[car]).kind,'wall');
  assert.equal(w.calls.length,0);
  assert.equal(trace({solidAt:(x,y,z)=>z<-.45},o,forward,6).kind,'wall');
  assert.equal(trace({},o,forward,6),null);
});

test('a corner visible from the shoulder camera still stops the real shot',()=>{
  const eye = {...o,x:.6,z:1}, person = walker(-4,.6);
  const w = {buildingHitAt:(x,y,z)=>x<.3 && z<-.05 && z>-.5};
  assert.equal(trace(w,eye,forward,10,[],[crowd(person)]).object,person);
  const actual = shotPath(w,eye,forward,o,10,[],[crowd(person)]);
  assert.equal(actual.hit.kind,'wall');
  assert.ok(actual.end.z>-.06);
});

test('residents and cars stop a shot, only the front object reacts',()=>{
  const w = fixture(5), resident = {mesh:{visible:true},x:0,y:0,z:-1.5};
  const car = {x:0,y:0,z:-3.6,len:2};
  let panic = 0;
  w.interiors.occupants = [resident];
  w.interiors._panic = () => ++panic;
  const f = Object.assign(Object.create(FootCombat.prototype),{world:w,stats:{},hud:{feedback(){}},fx:{impact(){}}});
  f.surface(trace(w,o,forward,6,[car]),'bullet',25);
  assert.equal(panic,1);
  assert.equal(car.damage,undefined);
  resident.mesh.visible = false;
  f.surface(trace(w,o,forward,6,[car]),'bullet',25);
  assert.equal(car.damage,.016);
  assert.equal(w.calls.length,0);
});

test('opening a panel drops the buffered trigger and cancels an incomplete reload',()=>{
  const a = new Armory();
  a.equip(1,false);
  a.step(.02,{pressed:true});
  a.step(.03,{blocked:true,held:true});
  for(let i=0;i<10;i++) assert.equal(a.step(.05,{held:true}),undefined);
  assert.equal(a.ammo.rounds,12);
  a.step(.03,{held:false});
  assert.equal(a.step(.05,{held:true}),'shot');
  a.startReload();
  a.step(.4,{held:false});
  a.step(.05,{blocked:true});
  a.step(1.5,{held:false});
  assert.deepEqual(a.ammo,{rounds:11,reserve:72});
});

test('first ray entry wins across sources, including nearly vertical shots',()=>{
  const p = walker(-3), other = walker(-4);
  assert.equal(trace({},o,forward,10,[],[crowd(other),crowd(p)]).object,p);
  assert.equal(trace({},{...o,y:1.62},forward,10,[],[crowd(p)]).kind,'head');
  assert.equal(trace({},{x:0,y:4,z:-3},{x:0,y:-1,z:0},10,[],[crowd(p)]).kind,'head');
  assert.equal(trace({},{...o,y:5},forward,10,[],[crowd(p)]),null);
});

test('pistol edge, automatic cadence, partial refill and cancelling a reload',()=>{
  const a = new Armory();
  const hold = () => a.step(.05,{held:true,aim:true});
  a.equip(1,false);
  for (let i=0;i<20;i++) hold();
  assert.equal(a.ammo.rounds,11);
  assert.ok(a.startReload());
  assert.equal(a.startReload(),false);
  hold();
  a.equip(2,true);
  for (let i=0;i<10;i++) hold();
  assert.equal(a.ammo.rounds,30);
  a.step(.05,{held:false});
  assert.equal(hold(),'shot');
  for (let i=0;i<19;i++) hold();
  assert.equal(a.ammo.rounds,20);
  a.equip(1,false);
  assert.deepEqual(a.ammo,{rounds:11,reserve:72});
  a.ammo.reserve = 1;
  a.ammo.rounds = 0;
  a.step(.25,{held:false});
  assert.equal(hold(),'loading');
  for (let i=0;i<27;i++) hold();
  assert.deepEqual(a.ammo,{rounds:1,reserve:0});
  a.step(.05,{held:false});
  assert.equal(hold(),'shot');
  a.step(.3,{held:false});
  assert.equal(hold(),'empty');
  a.equip(0,true);
  assert.equal(hold(),undefined);
});

test('one melee impact per swing, a blocked fighter cannot reach back through the door',()=>{
  const w = fixture(.63), p=walker(-1.1), people=crowd(p);
  const c = new Combat({peds:people});
  const player = {pos:{x:0,z:0},y:0,heading:0};
  const f = Object.assign(Object.create(FootCombat.prototype),{world:w,cars:()=>[],combat:c,stats:{blows:0},
    fx:{impact(){}},hud:{feedback(){}}});
  c.impacts = f;
  c.update(.01,{player});
  assert.equal(f.separated(player,p),true);
  c.strike('heavy');
  for (let i=0;i<60;i++) c.update(.02,{player});
  assert.equal(p.hp,100);
  assert.equal(w.calls.length,1);
  assert.equal(w.calls[0].action.kind,'melee');
  assert.equal(w.calls[0].action.damage,42);
  w.interiors.traceImpact = () => null;
  c.strike();
  for (let i=0;i<30;i++) c.update(.02,{player});
  assert.equal(p.hp,88);
});

test('timed guard opens one counter, switching weapons drops a pending punch',()=>{
  const p = walker(-1), c = new Combat({peds:crowd(p)});
  const ctx = {player:{pos:{x:0,z:0},heading:0},block:true};
  c.update(.02,ctx);
  assert.equal(c.takeHit(15,0,-1).dmg,0);
  ctx.block = false;
  c.update(.02,ctx);
  c.strike();
  for(let i=0;i<35;i++) c.update(.02,ctx);
  assert.equal(p.hp,72);
  c.strike();
  ctx.armed = true;
  ctx.input = {attackHeld:true};
  for(let i=0;i<35;i++) c.update(.02,ctx);
  assert.equal(p.hp,72);
  assert.equal(c.busy,false);
});

test('character damage uses hurt, one crime and no remote pocket reward',()=>{
  const person=walker(-1), people=crowd(person), crimes=[];
  const c = new Combat({peds:people,wallet:{earn(){assert.fail('ranged loot');}}});
  c.onCrime(k=>crimes.push(k));
  for (let i=0;i<3;i++) {
    const hit=trace({},o,forward,5,[],[people]);
    c.bullet(hit,34,{pos:o});
  }
  assert.equal(person.dead,true);
  assert.deepEqual(crimes,['postreleni','postreleni','zabiti']);
  assert.equal(trace({},o,forward,5,[],[people]),null);
});

test('dev weapon grant fills just the selected slot and rejects invalid choices', () => {
  const a = new Armory();
  a.equip(1, false);
  a.ammo.rounds = 0;
  a.inventory[2].reserve = 1;
  assert.ok(a.startReload());
  for (const slot of [0, -1, ARMS.length, 1.5, '1', NaN]) assert.equal(a.refillSlot(slot), false);
  assert.equal(a.ammo.rounds, 0);
  assert.ok(a.refillSlot(1));
  assert.deepEqual(a.ammo, { rounds: 12, reserve: 72 });
  assert.equal(a.reload, 0);
  assert.equal(a.inventory[2].reserve, 1);
});

test('dev selection waits for foot controls and never treats the settings click as a shot', () => {
  const a = new Armory(), player = {};
  const f = Object.assign(Object.create(FootCombat.prototype), {
    arms: a, fx: { update() {} }, hud: { update() {}, feedback() {} }, combat: {},
    hands: { pose() {}, hide() {} }, fire() { assert.fail('settings click fired a shot'); },
  });
  const input = { mouse: {}, attackHeld: true, cancelCombat() { this.attackHeld = false; } };
  const frame = (available, pressed) => f.update(0.1, player, {}, input, available, pressed);
  assert.ok(f.giveWeapon(1));
  a.inventory[2].rounds = 0;
  assert.ok(f.giveWeapon(2));
  assert.equal(f.giveWeapon(0), false);
  frame(false, true);
  frame(false, false);
  assert.equal(a.slot, 0);
  frame(true, true);
  for (let i = 0; i < 6; i++) frame(true, false);
  assert.equal(a.slot, 2);
  assert.deepEqual(a.ammo, { rounds: 30, reserve: 150 });
  frame(false, false);
  frame(true, false);
  assert.equal(a.slot, 0);
});

test('Scoped long guns rise to the face, preserving the unscoped grip and stance', async t=>{
  const {makeCitizen}=await import('../js/citizen.js');
  const {Hands}=await import('../js/handguns.js');
  const body=makeCitizen({uid:'probe-m',archetype:'m30'}),hands=new Hands();
  t.after(()=>{hands.dispose();body.dispose();});
  function grip(slot,zoom){
    hands.restore();
    hands.pose({_cit:body},{slot,gun:ARMS[slot],kick:0,zoom,draw:0,reloadPhase:0},0);
    body.group.updateMatrixWorld(true);
    const {root}=hands.current;
    return root.getWorldPosition(root.position.clone());
  }
  for(const slot of [3,4]){
    const low=grip(slot,0), half=grip(slot,.5), eye=grip(slot,1);
    assert.ok(eye.y>half.y&&half.y>low.y);
    assert.ok(eye.x<half.x&&half.x<low.x);
    assert.ok(eye.z>half.z&&half.z>low.z);
    assert.ok(low.distanceTo(grip(5,0))<1e-6);
  }
  for(const slot of [1,5])assert.ok(Math.abs(grip(slot,1).x-grip(slot,0).x)<1e-6);
});

test('the local casing stays outside the scope while the tracer and muzzle flash remain', async () => {
  const { Scene, Vector3 } = await import('three');
  const { ShotFx } = await import('../js/shot-fx.js');
  const effects = new ShotFx(new Scene());
  const start = new Vector3(0,1.4,-1), end = new Vector3(0,1,-62);
  effects.fire(start,end,true,0,true);
  assert.deepEqual(effects.pool.map(r=>r.ttl),[.065,.065]);
  effects.fire(start,end,true,0);
  assert.deepEqual(effects.pool.slice(2).map(r=>r.ttl),[.065,.065,.46]);
});

test('only the local pistol uses a feathered forward flash and the next pooled shot resets its materials', async () => {
  const { Scene, Vector3 } = await import('three');
  const { ShotFx } = await import('../js/shot-fx.js');
  const effects = new ShotFx(new Scene());
  const start = new Vector3(.1, 1.4, -.7), end = new Vector3(0, 1.5, -12);
  effects.fire(start, end, false, 0, false, true);
  const [line, flash, shell] = effects.pool;
  const dir = end.clone().sub(start).normalize();
  const { color, position } = flash.m.geometry.attributes;
  assert.equal(color.itemSize, 4);
  assert.equal(color.getW(0), 1);
  assert.equal(color.getW(color.count - 1), 0);
  for (let i = 0; i < position.count; i++) {
    const p = new Vector3().fromBufferAttribute(position, i).applyQuaternion(flash.m.quaternion);
    assert.ok(p.dot(dir) > 0);
  }
  assert.ok(line.m.position.distanceTo(start.clone().lerp(end, .5)) < 1e-8);
  const p = shell.m.position.clone();
  effects.update(.06);
  assert.ok(!flash.m.visible && shell.m.visible && shell.m.position.x > p.x);
  effects.cursor = 0;
  effects.fire(start, end, false, 0);
  assert.ok(!flash.m.material.vertexColors && !shell.m.material.vertexColors);
  assert.equal(flash.ttl, .065);
});
