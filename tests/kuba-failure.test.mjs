import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { partOf } from '../js/campaignparts.js';
import { overCard, dueMove, dueLift, MOVE_AT } from '../js/story-over.js';
import { createWelcome } from '../js/welcome/flow.js';
import { trip } from '../js/welcome/kuba/trip.js';
import { clearVictory } from '../js/mission-passed.js';
import { clearFailure, failureOpen, missionFailed } from '../js/mission-failed.js';
import { blank, browserStore, FREE_SAVE_KEY, welcomeState } from '../js/savegame.js';
import { startWelcomeRace, startVisit, resumeVisit, returnToWelcome, welcomeRoute, welcomeStore,
  settleOrganizerBet, takeRaceFailure } from '../js/welcome/return.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { releaseCar } = await import('../js/welcome/story/car-release.js');

const events = new EventTarget();
const escape = () => events.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'}));
function screen(t) {
  const live = new Set();
  function createElement(tag) {
    const listeners = {};
    return {
      tag, style:{}, children:[], classList:new Set(),
      append(...nodes) { this.children.push(...nodes); },
      appendChild(node) { this.append(node); },
      addEventListener(name,fn) { listeners[name] = fn; },
      send(name,pointerId=1,target=this) { listeners[name]({pointerId,target}); },
      click() { if (!this.disabled) this.send('click'); },
      focus() { document.activeElement = this; },
      setAttribute(k,v) { this[k] = v; },
      querySelector() { return {}; },
      remove() { live.delete(this); this.isConnected = false; },
    };
  }
  const doc = new EventTarget();
  doc.body = { dataset:{}, classList:{remove(){}}, append(el) { live.add(el); el.isConnected = true; },
    appendChild(el) { this.append(el); } };
  doc.querySelector = () => null;
  doc.elementFromPoint = () => doc.hit;
  doc.createElement = tag => {
    const el = createElement(tag);
    el.classList.remove = name => el.classList.delete(name);
    return el;
  };
  globalThis.window = events;
  globalThis.document = doc;
  t.after(() => { clearFailure(); clearVictory(); delete globalThis.document; delete globalThis.window; });
  const tree = el => el.children ? [el, ...el.children.flatMap(tree)] : [];
  const visible = role => [...live].flatMap(tree).filter(el => el.role === role || el.tag === role);
  visible.button = title => visible('button').find(el => el.textContent === title);
  visible.back = () => [...live].find(el => el.classList.has('kb-failure'));
  return visible;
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
    assert.match(notices[0].textContent,pattern);
    assert.match(visible('dialog')[0]['aria-label'],new RegExp('Mise '+n+' · Mise selhala'));
    assert.ok(visible.button('Opakovat misi'));
    assert.equal(document.activeElement,visible.button('Pokračovat ve volné hře'));
    assert.equal(document.body.dataset.panelOpen,'1');
    assert.equal(visible('status').length,0);
    assert.equal(flow.marker,null);
    assert.equal(host.worldMap.waypoint,null);
    assert.equal(flow.campaign().continuation.number,undefined);
    assert.equal(saved.length,1);
    assert.deepEqual(saved[0].next,state.next);
    assert.equal(host.game.car,null);
    assert.ok(!host.player.inCar && !host.player.exiting && !host.player.boarding && !host.player.doorAnim);
    assert.equal(host.transferred,undefined);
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
  f.alert(/^Odtahovka vám ujela\.$/);
  assert.deepEqual(host.player.pos,{x:1000,z:-400});
  assert.equal(car.seats[0],null);
  assert.equal(car.ctl,null);
  assert.equal(car.speed,0);
  tick(); tick();
  assert.deepEqual(removed,[car]);
  const again = f.visible.button('Opakovat misi'), first = host.mission;
  again.click();
  again.click();
  await Promise.resolve();
  assert.equal(f.visible('alert').length,0);
  tick();
  assert.notEqual(host.mission,first);
  assert.equal(f.flow.campaign().continuation.number,4);
  assert.deepEqual(host.player.pos,{x:4,z:2});
  assert.deepEqual(host.transferred,{x:4,z:2,y:32});
  assert.equal(host.camera,.8);
  assert.equal(host.player.speed,0);
  assert.equal(host.player.vy,0);
  assert.equal(document.body.dataset.panelOpen,undefined);
  host.mission.complete();
  tick();
  assert.equal(f.saved.length,3);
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
  f.alert(/^Hledá tě policie/);
  assert.equal(f.host.player.pos.x,900);
  assert.deepEqual(f.removed,[f.car]);
});

test('M2 clears only on explicit retry, even while the star is live',async t=>{
  const f = await setup(t,2);
  let stars = 1;
  f.host.wanted.stars = () => stars;
  f.host.wanted.clear = () => { stars = 0; };
  f.host.star(1);
  await Promise.resolve();
  const again = f.visible.button('Opakovat misi');
  assert.ok(!again.disabled);
  f.tick();
  f.alert(/policie/);
  assert.equal(stars,1);
  again.click();
  assert.equal(stars,0);
  await Promise.resolve();
  f.tick();
  assert.equal(f.flow.campaign().continuation.number,2);
  assert.equal(failureOpen(),false);
});

for (const choice of ['free','escape','outside','close']) {
  test('free play on '+choice+' leaves no car, mission or stale retry button',async t=>{
    const f = await setup(t);
    f.sit();
    f.host.mission.fail('Ujeli.');
    f.tick();
    f.alert(/Ujeli/);
    const again = f.visible.button('Opakovat misi');
    const back = document.hit = f.visible.back();
    if (choice==='outside') {
      back.send('pointerdown'); back.send('pointerup'); back.click();
    } else if (choice==='escape') escape();
    else f.visible.button(choice==='close' ? '✕' : 'Pokračovat ve volné hře').click();
    assert.equal(failureOpen(),false);
    again.click();
    await Promise.resolve();
    for (let i=0;i<50;i++) f.tick();
    assert.equal(f.flow.campaign().continuation.number,undefined);
    assert.equal(f.visible('alert').length,0);
    assert.equal(f.host.game.car,null);
    assert.deepEqual(f.removed,[f.car]);
    assert.deepEqual(f.host.player.pos,{x:4,z:2});
    assert.equal(f.saved.length,1);
  });
}

test('selection, touch capture, cancellation and another pointer cannot dismiss the dialog',t=>{
  const visible = screen(t);
  let count = 0;
  missionFailed('7B','Ztratil jsi Jardu.',{retry:assert.fail,free:()=>count++});
  const back = document.hit = visible.back(), card = visible('dialog')[0];
  back.send('pointerdown',1,card); back.send('pointerup'); back.click();
  back.send('pointerdown'); back.send('pointerup',2); back.click();
  back.send('pointerdown'); back.send('pointercancel'); back.send('pointerup'); back.click();
  document.hit = card;
  back.send('pointerdown'); back.send('pointerup'); back.click();
  assert.ok(failureOpen());
  assert.equal(count,0);
  escape();
  escape();
  assert.equal(count,1);
  missionFailed(4,'Konec.',{retry:assert.fail,free:assert.fail});
  clearFailure();
  assert.equal(failureOpen(),false);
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
  assert.deepEqual(f.removed,[f.car]); // Stop the escape animation and retire its mesh now.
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

test('M1 replay waits for an explicit retry and preserves the original win',t=>{
  const visible = screen(t);
  const ctx = {state:{phase:'kuba',kuba:{paid:true},next:{completed:true}},
    get phase() { return this.state.phase; }, setPhase(p) { this.state.phase=p; },
    player:{held:0,pos:{x:0,z:0}}, game:{}, vitals:{down:()=>false,hp:()=>90}, save(){}};
  const ride = trip(ctx,{notify(text,sub,failed) {
    assert.ok(failed);
    missionFailed(1,text,failed);
  }});
  t.mock.timers.enable({apis:['setTimeout']});
  document.hidden = true;
  ride.update(.04);
  t.mock.timers.tick(10000);
  assert.match(visible('alert')[0].textContent,/Zadržela tě policie/);
  assert.equal(ctx.state.kuba.outcome,'delivered');
  assert.equal(ctx.phase,'life');
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(7000);
  assert.equal(visible('alert').length,1);
  visible.button('Opakovat misi').click();
  assert.equal(ctx.phase,'kuba');
  assert.equal(ctx.state.kuba.outcome,undefined);
  assert.equal(ctx.state.kuba.paid,true);
  assert.equal(ctx.state.next.completed,true);
  assert.equal(visible('alert').length,0);
  ride.dispose();
});

// Run the actual card handlers with the two disposable scenes. Loading the
// rest of main.js would create a renderer and boot the whole game.
const main = readFileSync(new URL('../js/main.js',import.meta.url),'utf8');
const handlers = main.slice(main.indexOf('function failStory('),main.indexOf('let roadWorks'));
for (const part of [1,2]) for (const action of ['retry','escape','free']) {
  test('M7'+(part===1?'A':'B')+' · '+action+' releases the old scene before offering a choice',t=>{
    const visible = screen(t), nop = () => {};
    let closed = 0, quits = 0, restarts = 0;
    const scene = {
      document, missionFailed, partOf, overCard, dueMove, dueLift, MOVE_AT,
      failureHost:()=>({}), chapterPolice:null, police:null, vehicles:null,
      storyOver:null, retry:{mark:nop}, storyClock:{release:nop}, setTimeout:nop,
      player:{pos:{x:80,z:56},mesh:{position:{set:nop}}}, statusbar:{hideBanner:nop},
      vitals:{down:()=>false,revive:nop}, crimeLaw:null, wanted:{clear:nop}, resetMissionPlayer:nop,
      phone:null, worldMap:null, trains:null, vasekCar:null, camInit:true, campaignGate:{armed:true},
      world:{city:{},terrain:{heightAt:()=>42,ready:()=>true},built:{has:()=>true}}, chunkKey:nop,
      heistHost:{exitCar:nop}, meeting:null, journey:part===1 ? {dispose(){closed++;}} : null,
      heist:part===2 ? {failText:()=>['Zemřel jsi','Zpátky na Dražkovickou'],close(){closed++;}} : null,
      career:{memoryPart:()=>part,activeStory:()=>part===1?'bridge':'done',
        quitCampaign(){quits++;}, restartStory(){restarts++;}},
      startJourney:stage=>({stage}),
    };
    runInNewContext(handlers+'\nfailStory("death"); pumpStoryOver(.05);',scene);
    const {x,z} = partOf('part'+part).at;
    assert.deepEqual(scene.player.pos,{x:80,z:56});
    assert.equal(closed,1);
    scene.pumpStoryOver(50);
    assert.equal(restarts+quits,0);
    assert.equal(scene.heist,null);
    assert.equal(scene.journey,null);
    assert.ok(scene.storyOver);
    const again = visible.button('Opakovat misi');
    if (action==='retry') again.click();
    else if (action==='escape') escape();
    else visible.button('Pokračovat ve volné hře').click();
    again.click();
    scene.pumpStoryOver(4);
    assert.deepEqual(scene.player.pos,action==='retry'?{x,z}:{x:80,z:56});
    assert.equal(failureOpen(),false);
    assert.equal(closed,1);
    assert.equal(quits,action==='retry'?0:1);
    assert.equal(restarts,action==='retry' && part===1?1:0);
    // Part two mounts downstream only after this card lifts.
    assert.equal(scene.storyOver===null,action==='retry');
    assert.equal(scene.journey?.stage,action==='retry' && part===1?'bridge':undefined);
  });
}

for (const local of [false,true]) for (const action of ['retry','escape','changed']) {
  test('M3 '+(local?'welcome':'free slot')+' · '+action+' consumes one receipt and no extra stake',t=>{
    const visible = screen(t);
    for (const key of ['localStorage','sessionStorage','history','location']) {
      const before = Object.getOwnPropertyDescriptor(globalThis,key);
      t.after(()=>{ if (before) Object.defineProperty(globalThis,key,before); else delete globalThis[key]; });
      const rows = new Map();
      const value = key==='location' ? {href:'https://example.test/',hash:'',reload(){}} :
        key==='history' ? {state:{},replaceState(state){this.state=state;}} :
        {getItem:k=>rows.get(k) ?? null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)};
      Object.defineProperty(globalThis,key,{configurable:true,value});
    }
    const store = local ? welcomeStore() : browserStore(FREE_SAVE_KEY);
    const station = {x:136,z:-74.3,h:1};
    const welcome = welcomeState({phase:'station',kuba:{outcome:'delivered',paid:true},next:{transfer:'done'}});
    assert.ok(store.save({...blank(),welcome,money:1301,pos:station},110));
    const visit = {uid:null,mode:'single',freeroam:true,realistic:false};
    const bet = {organizerBet:{mission:true,stake:1301}};
    assert.ok(local ? startWelcomeRace(welcome.revision,bet,()=>true) : startVisit(visit,()=>true,bet));
    assert.equal(settleOrganizerBet(local?'loss':'forfeit').balance,0);
    const road = {x:472,z:190,y:204,heading:.8};
    assert.ok(returnToWelcome(false,[road],local ? null : {heat:18}));
    assert.ok(local ? welcomeRoute()==='resume' : resumeVisit());
    const saved = store.load().state;
    assert.deepEqual(saved.pos,station);
    assert.equal(saved.money,0);
    const launches = [], hints = [];
    let stars=0;
    const wanted={clear(){stars=0;},restore({heat}){stars=heat===18 ? 1 : 0;},stars:()=>stars};
    const host = {wanted,game:{},player:{pos:{...station}},hint:m=>hints.push(m),wallet:{money:()=>action==='changed'?11:0}};
    const launchRace = pick => { launches.push(pick.organizerBet); return true; };
    const flow = createWelcome(host,{
      state:saved.welcome,modules:{},ready:()=>true,active:()=>!failureOpen(),
      save:()=>store.save(saved),launchRace,
      free:local ? null : { startRace:pick=>startVisit(visit,()=>launchRace(pick),pick) },
    });
    t.after(()=>flow.dispose());
    flow.update(.04);
    assert.ok(failureOpen());
    if (!local) {
      assert.equal(stars,1);
      assert.equal(host.player.pos.x,road.x);
      assert.match(visible('alert')[0].textContent,/policie/);
    }
    assert.equal(takeRaceFailure(),null);
    assert.equal(launches.length,0);
    assert.equal(settleOrganizerBet('win'),null);
    const again = visible.button('Opakovat misi');
    if (action==='escape') escape();
    again.click();
    again.click();
    flow.update(.04);
    assert.equal(failureOpen(),false);
    assert.deepEqual(launches,action==='retry'?[{stake:0,mission:true}]:[]);
    const pursued = !local && action==='escape';
    assert.equal(stars,pursued ? 1 : 0);
    assert.equal(host.player.pos.x,pursued ? road.x : station.x);
    assert.equal(hints.length,action==='changed'?1:0);
    if (action==='retry') {
      assert.equal(settleOrganizerBet('win').delta,0);
      assert.equal(store.load().state.welcome.next.won,true);
    } else assert.equal(store.load().state.welcome.next.won,undefined);
    assert.equal(store.load().state.money,0);
  });
}
