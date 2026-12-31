import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createWelcome } from '../js/welcome/flow.js';
import { trip } from '../js/welcome/kuba/trip.js';
import { clearVictory } from '../js/mission-passed.js';
import { missionFailed } from '../js/mission-failed.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { releaseCar } = await import('../js/welcome/story/car-release.js');

function screen(t) {
  const live = new Set();
  function createElement() {
    return {
      style:{}, children:[],
      append(...nodes) { this.children.push(...nodes); },
      setAttribute(k,v) { this[k] = v; },
      remove() { live.delete(this); this.isConnected = false; },
    };
  }
  const doc = new EventTarget();
  doc.body = { append(el) { live.add(el); el.isConnected = true; } };
  doc.createElement = createElement;
  globalThis.document = doc;
  t.after(() => { clearVictory(); delete globalThis.document; });
  return role => [...live].filter(el => el.role === role);
}

async function setup(t, n = 4) {
  const visible = screen(t);
  const state = { phase:'life', elapsed:0, kuba:{paid:true,outcome:'delivered'},
    next:{completed:true,won:true,transfer:'done',story:{through:8}} };
  const start = {x:0,z:0,label:'Start'};
  const car = { ...start, seats:[], speed:0, story:true, mesh:{parent:{},userData:{}} };
  const removed = [], saved = [];
  const host = {
    player:{pos:{x:4,z:2},y:32,heading:.8}, game:{car:null}, phone:{close(){}}, hint(){},
    worldMap:{setWaypoint(x,z) { this.waypoint = x == null ? null : {x,z}; }},
    wanted:{ onStars(fn) { host.star = fn; }, stars:()=>0 },
    vitals:{down:()=>!!host.down},
    career:{transferred(at) { host.transferred = at; }},
    resetMissionPlayer() { host.down = false; },
    camReset() { host.camera = host.player.heading; },
    storyCars:{
      exitCar() {
        const {player,game} = host;
        if (game.car) { game.car.ctl = null; game.car.speed = 0; }
        if (player.inCar?.seats) player.inCar.seats[player.seat] = null;
        game.car = player.inCar = player.exiting = null;
      },
      removeCar(c) { removed.push(c); },
    },
    wallet:{earn:assert.fail},
    speakClip(id,lines,{done}) { host.finish = done; return {stop(){}}; },
  };
  const story = { ['./m'+n+'/index.js']: async () => ({
    start,
    mount(ctx, mission) {
      host.mission = mission;
      mission.say('line','Kuba','Počkej',()=>mission.complete());
      mission.hint('Jeď');
      mission.target({x:10,z:25});
      return { dispose() { releaseCar(ctx, mission, car); } };
    },
  }) };
  const flow = createWelcome(host,{ state, modules:{story}, ready:()=>true, active:()=>!host.paused,
    save() { saved.push(structuredClone(state)); return true; } });
  t.after(()=>flow.dispose());
  const tick = () => flow.update(.04);
  const select = () => flow.campaign().continuation.select(n);
  tick();
  assert.ok(await select());
  tick();
  function sit(seat = 0) {
    car.seats[seat] = host.player;
    host.player.inCar = car;
    host.player.seat = seat;
    if (!seat) host.game.car = car;
    car.speed = 22;
  }
  function alert(pattern) {
    const notices = visible('alert');
    assert.equal(notices.length,1);
    const [text] = notices[0].children;
    assert.match(text.textContent,pattern);
    assert.match(text.children[0].textContent,new RegExp('Mise '+n+' .*Kampaně'));
    assert.match(notices[0].style.cssText,/pointer-events:none/);
    assert.equal(visible('status').length,0);
    assert.equal(flow.marker,null);
    assert.equal(host.worldMap.waypoint,null);
    assert.equal(flow.campaign().continuation.number,undefined);
    assert.equal(saved.length,1);
    assert.deepEqual(saved[0].next,state.next);
    assert.equal(host.game.car,null);
    assert.ok(!host.player.inCar && !host.player.exiting && !host.player.boarding && !host.player.doorAnim);
    assert.deepEqual(host.player.pos,{x:4,z:2});
    assert.deepEqual(host.transferred,{x:4,z:2,y:32});
    assert.equal(host.camera,.8);
    assert.equal(host.player.speed,0);
    assert.equal(host.player.vy,0);
  }
  return {host,flow,car,removed,saved,tick,select,alert,sit,visible};
}

test('failure removes a moving mission car and restores the actual start before a clean retry',async t=>{
  const f = await setup(t);
  const {host,car,tick,removed} = f;
  f.sit();
  car.ctl = {};
  Object.assign(host.player.pos,{x:1000,z:-400});
  Object.assign(host.player,{y:18,heading:1.9,speed:14,vy:-5});
  const stale = host.finish;
  host.mission.fail('Odtahovka vám ujela.');
  host.mission.fail('Pozdě');
  tick();
  stale();
  f.alert(/^Mise selhala · Odtahovka vám ujela\.$/);
  assert.equal(car.seats[0],null);
  assert.equal(car.ctl,null);
  assert.equal(car.speed,0);
  tick(); tick();
  assert.deepEqual(removed,[car]);
  assert.ok(await f.select());
  assert.equal(f.visible('alert').length,0);
  tick();
  host.mission.complete();
  tick();
  assert.equal(f.saved.length,2);
  assert.equal(f.visible('status').length,1);
});

test('a short police star wins over the M2 final line with the phone open',async t=>{
  const f = await setup(t,2);
  f.sit();
  f.host.player.pos.x = 900;
  f.host.paused = true;
  f.host.finish();
  f.host.star(1);
  f.host.star(3);
  await Promise.resolve();
  f.alert(/^Mise selhala · Hledá tě policie/);
  assert.deepEqual(f.removed,[f.car]);
});

test('a sinking mission car cannot return to its pickup or carry the player away',async t=>{
  const f = await setup(t,5);
  f.sit();
  f.car.sinking = true;
  f.car.dryStart = {x:1,z:2};
  f.host.game.car = null;
  f.host.mission.fail('Auto je ve vodě.');
  f.tick();
  f.alert(/ve vodě/);
  assert.equal(f.car.dryStart,null);
  assert.equal(f.removed.length,0); // WaterPlay already retired it from the fleet.
});

test('the scripted passenger returns on foot when the chase fails',async t=>{
  const f = await setup(t,7);
  f.car.seats[0] = {};
  f.sit(1);
  f.host.player.pos.z = 672;
  f.host.mission.fail('Třetí náraz vyřadil Terezino auto.');
  f.tick();
  f.alert(/Třetí náraz/);
  assert.equal(f.car.seats[1],null);
  assert.deepEqual(f.removed,[f.car]);
});

test('death parks the personal vehicle, removes only the mission vehicle and returns on foot',async t=>{
  const f = await setup(t,6);
  const own = f.host.game.car = f.host.player.inCar = {speed:20};
  f.host.down = f.host.paused = true;
  f.tick();
  f.alert(/zranění/);
  assert.deepEqual(f.removed,[f.car]);
  assert.equal(own.speed,0);
  assert.equal(f.host.down,false);
});

test('failure interrupts the exit animation without leaving a pending removal',async t=>{
  const f = await setup(t);
  const p = f.host.player;
  p.exiting = p.doorAnim = {veh:f.car};
  f.host.mission.fail('Kuba odešel.');
  f.tick();
  f.alert(/Kuba odešel/);
  assert.deepEqual(f.removed,[f.car]);
});

test('an aborted boarding releases only the claimed seat, manual cancellation is not a failure',async t=>{
  const f = await setup(t);
  const p = f.host.player;
  p.boarding = {veh:f.car};
  p.cancelBoarding = () => { p.boarding=null; };
  f.host.mission.fail('Kuba odešel.');
  f.tick();
  assert.equal(p.boarding,null);
  assert.deepEqual(f.removed,[f.car]);
  await f.select();
  f.tick();
  f.sit();
  f.flow.campaign().continuation.cancel();
  assert.equal(f.visible('alert').length,0);
  assert.equal(f.host.game.car,f.car);
  assert.equal(f.saved.length,1);
});

test('M1 replay shows the reason even if the previous win is retained',t=>{
  const visible = screen(t);
  const ctx = {state:{phase:'kuba',kuba:{paid:true},next:{completed:true}},
    get phase() { return this.state.phase; }, setPhase(p) { this.state.phase=p; },
    player:{held:0,pos:{x:0,z:0}}, game:{}, vitals:{down:()=>false,hp:()=>90}, save(){}};
  const ride = trip(ctx,{notify(text,sub,failed) {
    assert.ok(failed);
    missionFailed(1,text,sub);
  }});
  t.mock.timers.enable({apis:['setTimeout']});
  document.hidden = true;
  ride.update(.04);
  t.mock.timers.tick(10000);
  assert.match(visible('alert')[0].children[0].textContent,/Mise selhala · Zadržela tě policie/);
  assert.equal(ctx.state.kuba.outcome,'delivered');
  assert.equal(ctx.phase,'life');
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(7000);
  assert.equal(visible('alert').length,0);
  ride.dispose();
});
