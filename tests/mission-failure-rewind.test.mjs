import test from 'node:test';
import assert from 'node:assert/strict';
import { missionStart, returnToStart } from '../js/welcome/mission-return.js';
import { clearFailure, failureFrame, failureLocked, failureOpen, failureSpeed,
  missionFailed, showFailureMotion } from '../js/mission-failed.js';
import { clearWalk, releaseFailed, stepWalk, walkAway } from '../js/welcome/kuba/walk-away.js';

const win = new EventTarget();
function mount(t) {
  const elements = [];
  class Node extends EventTarget {
    constructor() {
      super();
      this.classList = new Set();
      this.classList.remove = key => this.classList.delete(key);
      this.style = {};
      elements.push(this);
    }
    append() {}
    appendChild() {}
    remove() { this.removed = true; }
    setAttribute() {}
    focus() {}
    click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
  }
  globalThis.window = win;
  globalThis.document = {
    createElement:()=>new Node(),body:{dataset:{},appendChild(){}},querySelector:()=>null,
  };
  t.after(()=>{ clearFailure(); delete globalThis.window; delete globalThis.document; });
  const calls = [];
  let ready = false;
  const car = { speed:9, heading:0, mesh:{visible:true,position:{x:0,z:13}} };
  const ctx = {
    player:{pos:{x:2,z:5}}, vehicles:{cars:[car]}, wanted:{stars:()=>1},
    failureCamera:dt=>{ ctx.camera += dt; }, camera:0, failureReady:()=>ready,
  };
  const handlers = {ctx,restore:()=>calls.push('restore'),retry:()=>calls.push('retry'),free:()=>calls.push('free')};
  function show() { missionFailed(1,'Hledá tě policie.',handlers); }
  const button = text=>elements.find(el=>el.textContent===text);
  function frame(n) {
    for (let i=0;i<n;i++) {
      const dt = failureFrame(.025);
      if (failureLocked()) assert.equal(dt,0);
      showFailureMotion();
    }
  }
  return {ctx,car,frame,show,handlers,calls,elements,load:()=>{ready=true;},
    again:()=>button('Opakovat misi'),leave:()=>button('Pokračovat ve volné hře')};
}

test('live pursuit, no simulation while deciding, one transfer, tile gate and smooth resume',async t=>{
  const f=mount(t);
  let resolve;
  f.handlers.retry=()=>new Promise(done=>{resolve=done;f.calls.push('retry');});
  f.show();
  assert.ok(failureOpen() && !f.again().disabled);
  f.frame(2);
  assert.ok(failureSpeed()>.4 && failureSpeed()<1);
  f.frame(40);
  assert.ok(failureSpeed()>0 && failureSpeed()<.005);
  assert.ok(f.ctx.camera>1 && f.car.mesh.position.z<13);
  f.again().click(); f.again().click(); f.leave().click();
  assert.ok(failureLocked() && !failureOpen());
  assert.deepEqual(f.calls,[]);
  f.frame(50);
  assert.deepEqual(f.calls,['restore']);
  assert.equal(f.car.mesh.position.z,13);
  f.load();
  f.frame(40);
  assert.ok(failureLocked());
  assert.deepEqual(f.calls,['restore','retry']);
  resolve();
  await Promise.resolve();
  f.frame(29);
  assert.ok(failureSpeed()<.05);
  f.frame(18);
  assert.ok(failureSpeed()>.25 && failureSpeed()<.8);
  f.frame(35);
  assert.equal(failureSpeed(),1);
  assert.equal(failureLocked(),false);
  assert.ok(f.elements.find(e=>e.className==='kb-rewind panel').removed);
  assert.deepEqual(f.calls,['restore','retry']);
});

test('continue retains the pursuit, ignores stale retry and releases the street once',t=>{
  const f=mount(t);
  f.show();
  f.frame(35);
  f.leave().click(); f.again().click();
  f.frame(12);
  assert.ok(failureSpeed()>.01 && failureSpeed()<.5);
  assert.equal(f.ctx.wanted.stars(),1);
  f.frame(50);
  assert.equal(failureSpeed(),1);
  assert.deepEqual(f.calls,['free']);
  assert.equal(f.car.mesh.position.z,13);
});

test('continuing a moving car absorbs the visual lead without reversing',t=>{
  const f=mount(t);
  f.show(); f.frame(800);
  f.leave().click();
  const pos=f.car.mesh.position;
  for (let i=0;i<55;i++) {
    const previous=pos.z;
    const speed=failureFrame(.025);
    pos.z-=speed*.025*f.car.speed;
    showFailureMotion();
    assert.ok(pos.z<previous);
  }
});

for (const point of ['panel','rewind','loading','resume']) {
  test('interruption during '+point+' cancels the effect and previous callbacks',t=>{
    const f=mount(t);
    f.show();
    const old=f.again();
    f.frame(34);
    if (point==='resume') f.leave().click();
    else if (point!=='panel') old.click();
    f.frame(point==='loading'?30:2);
    clearFailure();
    f.load();
    old.click();
    f.frame(60);
    assert.deepEqual(f.calls,point==='loading'?['restore']:point==='resume'?['free']:[]);
    assert.equal(failureSpeed(),1);
    assert.equal(failureLocked(),false);
    assert.equal(f.car.mesh.position.z,13);
  });
}

test('a missing street releases the controls without starting on unloaded terrain',t=>{
  const f=mount(t);
  f.show(); f.frame(34); f.again().click();
  f.frame(1260);
  assert.deepEqual(f.calls,['restore','free']);
  assert.equal(failureSpeed(),1);
  assert.ok(!failureLocked());
});

test('a late import cannot restart a cancelled shot or leave the veil up',async t=>{
  const f=mount(t);
  let resolve;
  f.handlers.retry=()=>new Promise(done=>{resolve=done;});
  f.handlers.cancel=()=>f.calls.push('cancel');
  f.load(); f.show(); f.frame(34); f.again().click(); f.frame(40);
  clearFailure();
  resolve();
  await Promise.resolve();
  f.frame(50);
  assert.deepEqual(f.calls,['restore','cancel']);
  assert.equal(failureSpeed(),1);
  assert.ok(f.elements.find(e=>e.className==='kb-rewind panel').removed);
});

test('retry restores the ring-time car, nearby parked cars and health by identity only',()=>{
  const driver={kind:'octavia',x:200,z:18,y:3,heading:.1,speed:14,owned:true,ignition:'running',_fuel:33,_fuelGen:2};
  const neighbour={kind:'van',x:212,z:17,y:3,heading:1};
  const scene={...neighbour,story:true};
  const remote={...neighbour,x:714};
  const player={pos:{x:200,z:18},y:3,inCar:driver};
  const cars=new Set([driver,neighbour,scene,remote]);
  const ctx={player,game:{car:driver},parked:[neighbour,scene,remote],vehicles:{cars},
    vitals:{hp:()=>73,energy:()=>35,armour:()=>6,restore:v=>{ctx.body=v;}},
    wallet:{earn:assert.fail,pay:assert.fail},wanted:{clear(){ctx.clear=true;}},
    police:{reset(){ctx.reset=true;}},clearMissionCrime(){ctx.clean=true;},
    storyCars:{exitCar(){player.inCar=ctx.game.car=null;},mend(){ctx.fixed=true;}},
    resumeMissionCar(car){player.inCar=ctx.game.car=car;}};
  const at=missionStart(ctx);
  JSON.stringify(at);
  Object.assign(driver,{x:630,z:92,damage:.9,ignition:'off',_fuel:22});
  neighbour.x=scene.x=remote.x=911;
  returnToStart(ctx,at);
  assert.deepEqual(ctx.body,{hp:73,energy:35,armour:6});
  assert.ok(ctx.clear && ctx.reset && ctx.clean && ctx.fixed);
  assert.equal(player.inCar,driver);
  assert.deepEqual(player.pos,{x:200,z:18});
  assert.deepEqual([driver.ignition,driver._fuel,driver.speed,driver.damage],['running',33,0,0]);
  assert.deepEqual([neighbour.x,scene.x,remote.x],[212,911,911]);
  driver.owned=false;
  driver.x=530;
  returnToStart(ctx,at);
  assert.equal(player.inCar,null);
  assert.equal(driver.x,530);
  driver.owned=true;
  cars.delete(driver);
  returnToStart(ctx,at);
  assert.equal(player.inCar,null);
  assert.equal(cars.size,3);
  assert.ok(Math.hypot(player.pos.x-200,player.pos.z-18)<3);
});

test('the scene releases its passenger exactly once, restart cancels the walk',()=>{
  const ctx={}, events=[];
  const actor={start(){events.push('exit');return true;},step(){events.push('step');},dispose(){events.push('dispose');}};
  assert.equal(walkAway(ctx,actor),false);
  releaseFailed(ctx,()=>{assert.ok(walkAway(ctx,actor));assert.equal(walkAway(ctx,actor),false);});
  stepWalk(ctx,.02);
  clearWalk(ctx); clearWalk(ctx); stepWalk(ctx,.02);
  assert.deepEqual(events,['exit','step','dispose']);
});
