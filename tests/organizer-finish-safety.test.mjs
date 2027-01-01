import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { runInNewContext } from 'node:vm';
import './car-canvas.mjs';
import * as vitals from '../js/vitals.js';
import { parkMotion } from '../js/carcontrol.js';
import { shouldEject } from '../js/ejection.js';
import { FINISH, distance } from '../server-city/races/course.js';
import { finishOrder } from '../js/race/timing.js';
import { betResult } from '../js/welcome/organizer-bet.js';
import { isPursued, watchPolice } from '../js/welcome/police-rule.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {organizerFinishMs}=await import('../js/race/organizer-driver.js');

// Use the running game's finish lock and race controller. Stand in for the
// other driver, storage and presentation, while keeping the real HP model.
const read=name=>readFileSync(new URL('../js/'+name,import.meta.url),'utf8');
const main=read('main.js'), run=read('race/organizer-run.js');
const lock=main.slice(main.indexOf('function lockFinish('),main.indexOf('function activateRace('));
const controller=run.slice(run.indexOf('function startOrganizerRace('));
const noop=()=>{};
const el=()=>({append:noop,remove:noop});
const dt=.05;
let active;
vitals.onDown(()=>active?.onDown());

async function fixture(t,{go=true,mission=true}={}) {
  const game={}, player={}, panels=[], ledger=[], actions={};
  const wanted={stars:()=>game.stars||0,searching:()=>game.searching,onStars:fn=>{game.report=fn;}};
  const racer=()=>({x:FINISH.x-9,z:FINISH.z,speed:38,_lat:11,_vy:3,yaw:.7,
    vGround:39.56,_drift:{},_hbPrev:true,damage:.2,driveLoad:1});
  const driver={car:racer(),finishMs:null,step:noop,reset:noop,dispose:noop};
  const bet={stake:mission ? 2891 : 891,balance:2891,mission};
  const worldMap={setWaypoint:noop};
  const start={ready:()=>true,tune:noop,reset:noop,finish:noop,fans:noop};
  const panel={body:{replaceChildren:noop},root:el(),open(){this.isOpen=true;},close(){this.isOpen=false;}};
  const ctx={
    game,player,worldMap,parkMotion,vitals,Event,window:{dispatchEvent:noop},phone:null,
    clearRaceControls:noop,fpCabin:noop,carStop:noop,fpView:true,
    document:{body:{...el(),dataset:{}}},el,kc:String,button:(name,fn)=>{actions[name]=fn;},
    racePanel:()=>panel,raceWorld:()=>noop,ghostLabels:()=>noop,createOrganizerDriver:()=>driver,
    organizerWaypoint:()=>({start:noop,clear:noop}),warmSpeech:noop,resultLine:noop,
    distance,finishOrder,organizerFinishMs,hasWelcomeRace:()=>true,isPursued,watchPolice,
    returnToWelcome(finished) { (game.returns ??= []).push(finished); return true; },
    setMoney:n=>{game.money=n;},
    settleOrganizerBet(outcome) { ledger.push(outcome); return betResult(bet,outcome); },
    retryOrganizerBet(stake) { Object.assign(bet,{balance:game.money,stake}); return bet; },
    createOrganizerFinale(args) {
      const state={...args,frames:0,closes:0};
      panels.push(state);
      return {update(){state.frames++;},compose:noop,dispose(){state.closes++;}};
    },
  };
  const begin=runInNewContext(lock+controller+'\nstartOrganizerRace',ctx);
  const session=begin({organizerBet:bet},{
    wanted,cancel(error){game.cancelled=error.message;},
    game,worldMap,starter:{start,countdown:el()},radio:{stop:noop},traffic:{reset:noop,advance:noop},
    lockFinish:ctx.lockFinish,spawn() {
      vitals.reset();
      game.car=player.inCar=racer();
      player.speed=game.car.speed;
      vitals.update(dt,game);
      vitals.damage(17);
      return game.car;
    },
  });
  active=session;
  t.after(()=>{active=null;session.dispose();vitals.reset();});
  function tick() {
    session.updateTraffic(dt);
    session.ghostView({},dt);
    vitals.update(dt,game);
    session.update();
  }
  await Promise.resolve();
  await Promise.resolve();
  if (go) session.update();
  return {session,game,player,driver,panels,ledger,tick,actions};
}

for (const [result,rivalMs,money] of [['win',25.01,5782],['loss',24.99,0],['draw',25,2891]]) {
  test('high speed with lateral slip: '+result+' stops both cars and pays once',async t=>{
    const {session,game,driver,player,panels,ledger,tick}=await fixture(t);
    driver.finishMs=rivalMs;
    game.car.x+=2;
    for (let i=0;i<60;i++) tick();
    assert.ok(session.finished && session.locked);
    assert.equal(player.inCar,game.car);
    assert.equal(player.speed,0);
    assert.equal(vitals.hp(),83);
    assert.equal(vitals.down(),false);
    for (const car of [game.car,driver.car]) {
      for (const key of ['speed','_lat','yaw','_vy','vGround','driveLoad']) assert.equal(car[key],0,key);
      assert.equal(car._drift,null);
      assert.equal(shouldEject(car),false);
      assert.equal(car.damage,.2);
    }
    assert.deepEqual(ledger,[result]);
    assert.equal(game.money,money);
    if (result==='loss') {
      assert.deepEqual(game.returns,[false]);
      assert.equal(panels.length,0);
      return;
    }
    assert.equal(panels.length,1);
    const film=panels[0], frames=film.frames;
    assert.ok(frames>0);
    vitals.damage(100);
    tick();
    session.dispose();
    assert.equal(film.closes,1);
    assert.equal(film.frames,frames);
    assert.equal(film.onRetry(0),false);
    assert.equal(film.onContinue(),false);
    assert.deepEqual(ledger,[result]);
  });
}

test('a blinking search cancels the grid before the stake is at risk',async t=>{
  const {game,session,ledger}=await fixture(t,{go:false});
  game.searching=true;
  session.update();
  assert.match(game.cancelled,/policie/);
  assert.ok(session.locked);
  assert.deepEqual(ledger,[]);
});

test('a transient report during the crossing step wins over a pending victory',async t=>{
  const {game,driver,tick,ledger}=await fixture(t);
  driver.finishMs=40;
  game.car.x+=2;
  game.report(1);
  game.report(0);
  tick();
  await Promise.resolve();
  assert.deepEqual(ledger,['forfeit']);
  assert.deepEqual(game.returns,[false]);
});

test('a lethal velocity loss on the crossing step still counts as a crash',async t=>{
  const {game,tick,panels,ledger}=await fixture(t);
  game.car.x+=2;
  game.car.speed=0;
  tick();
  tick();
  assert.equal(vitals.down(),true);
  assert.deepEqual(ledger,['forfeit']);
  assert.equal(game.money,0);
  assert.equal(panels.length,0);
});

test('a survivable impact is charged before the stop and never charged twice',async t=>{
  const {game,tick,ledger}=await fixture(t);
  game.car.x+=2;
  game.car.speed-=13;
  tick();
  const hp=vitals.hp();
  assert.ok(hp>0 && hp<83);
  tick();
  assert.equal(vitals.hp(),hp);
  assert.deepEqual(ledger,['win']);
});

test('a mission forfeit at speed returns to the station immediately and only once',async t=>{
  const {session,game,panels,actions,ledger,tick}=await fixture(t);
  session.menu();
  actions['Vzdát závod']();
  actions['Vzdát závod']();
  tick();
  assert.equal(vitals.hp(),83);
  assert.deepEqual(ledger,['forfeit']);
  assert.deepEqual(game.returns,[false]);
  assert.equal(panels.length,0);
});

test('an ordinary bet still offers a confirmed rematch with fresh timing',async t=>{
  const {session,game,panels,actions,ledger,tick}=await fixture(t,{mission:false});
  session.menu();
  actions['Vzdát závod']();
  tick();
  assert.equal(game.returns,undefined);
  assert.equal(panels[0].onRetry(100),true);
  await Promise.resolve();
  await Promise.resolve();
  session.update();
  assert.equal(panels[0].onRetry(100),false);
  game.car.x+=2;
  tick();
  assert.deepEqual(ledger,['forfeit','win']);
  assert.equal(game.money,2100);
});

test('death before GO cancels without a stake or speech',async t=>{
  const {game,tick,ledger,panels}=await fixture(t,{go:false});
  vitals.damage(100);
  tick();
  assert.deepEqual(ledger,['cancel']);
  assert.equal(game.money,2891);
  assert.equal(panels.length,0);
});
