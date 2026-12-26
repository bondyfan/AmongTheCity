import { test, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { useSaves } from '../js/account-saves.js';
import { _setRegionForTest } from '../js/regions.js';
import { FINISH } from '../server-city/races/course.js';
import { blank, welcomeState, serialize, parse, FREE_SAVE_KEY, SAVE_KEY } from '../js/savegame.js';
import { createWelcome, prepareWelcome } from '../js/welcome/flow.js';
import { welcomeStore, welcomeRoute, hasWelcomeRace, returnToWelcome, startWelcomeRace } from '../js/welcome/return.js';

function storage() {
  const rows = new Map();
  return { getItem: key => rows.get(key) ?? null, setItem: (key,v) => rows.set(key,v),
    removeItem: key => rows.delete(key) };
}
beforeEach(() => {
  for (const key of ['localStorage','sessionStorage'])
    Object.defineProperty(globalThis, key, { configurable:true, value:storage() });
  globalThis.location = Object.assign(new URL('https://game.example/?tp=prague'), { reload() {} });
  globalThis.history = { state:null, replaceState(state, title, url) {
    this.state = state;
    location.href = url;
  } };
  useSaves(null);
  _setRegionForTest('cz');
});

function station() {
  return { ...blank(), money:714, pos:{x:12,z:-120,h:0}, played:511,
    car:{kind:'octavia', color:0x2061aa, x:32, z:-111, h:2.1, fuel:35, damage:0.2},
    welcome: welcomeState({phase:'station',elapsed:124.23,discovery:{seen:['a']},
      kuba:{paid:true},next:{offered:true}}) };
}

test('ordinary v3 slots remain ordinary, nested activity progress survives serialization', () => {
  assert.deepEqual(parse(serialize(blank())).state, blank());
  const s = station();
  s.welcome.phase = 'kuba';
  s.welcome.kuba = { stage:'drive', point:{ x:1.75,z:2 }, remaining:90, paid:false };
  assert.deepEqual(parse(serialize(s)).state.welcome,s.welcome);
  assert.deepEqual(welcomeState({elapsed:Infinity,phase:'?',discovery:null,next:[]}),welcomeState());
});

test('guest, two accounts, older slots, newer data and changed revisions stay isolated', () => {
  localStorage.setItem(FREE_SAVE_KEY,'old free');
  localStorage.setItem(SAVE_KEY,'old campaign');
  const s = station(), guest = welcomeStore();
  assert.ok(guest.save(s));
  const stale = guest.load().state;
  s.money = 3;
  assert.ok(guest.save(s));
  assert.equal(guest.save(stale),false);
  useSaves({uid:'A'});
  const a = welcomeStore();
  assert.equal(a.has(),false);
  assert.equal(guest.save(s),false);
  assert.ok(a.save(station()));
  useSaves({uid:'B'});
  assert.equal(welcomeStore().has(),false);
  for (const raw of ['{','{"v":99}','{"v":3,"welcome":{"v":2}}']) {
    localStorage.setItem(welcomeStore().key,raw);
    assert.equal(welcomeStore().save(station()),false);
    assert.equal(localStorage.getItem(welcomeStore().key),raw);
  }
  useSaves({uid:'A'});
  assert.equal(welcomeStore().summary().money,714);
  useSaves(null);
  assert.equal(welcomeStore().summary().money,3);
  assert.equal(localStorage.getItem(FREE_SAVE_KEY),'old free');
  assert.equal(localStorage.getItem(SAVE_KEY),'old campaign');
});

test('ordinary Dubina link and a missing session store never redirect into welcome', () => {
  const store = welcomeStore(), s = station();
  assert.ok(store.save(s));
  location.hash = '#dubina';
  assert.equal(welcomeRoute(),null);
  location.hash = '';
  sessionStorage.setItem = () => { throw Error('unavailable'); };
  assert.equal(startWelcomeRace(s.welcome.revision),false);
  assert.equal(location.hash,'');
  assert.equal(welcomeRoute(),null);
  assert.equal(store.load().state.welcome.revision,s.welcome.revision);
});

function race() {
  const store = welcomeStore(), s = station();
  assert.ok(store.save(s));
  assert.ok(startWelcomeRace(s.welcome.revision));
  assert.equal(location.hash,'#dubina');
  assert.equal(location.search,'');
  assert.equal(welcomeRoute(),'race');
  location.hash = '';
  assert.ok(hasWelcomeRace());
  return store.load().state;
}

for (const outcome of [true,false,'reload']) test('one-use race return ' + outcome, () => {
  const before = race();
  if (outcome !== 'reload') assert.ok(returnToWelcome(outcome));
  assert.equal(welcomeRoute(),'resume');
  assert.equal(welcomeRoute(),null);
  assert.equal(returnToWelcome(true),false);
  const after = welcomeStore().load().state;
  assert.equal(after.welcome.phase,outcome === true ? 'life' : 'station');
  assert.deepEqual(after.pos,outcome === true ? {x:FINISH.x,z:FINISH.z,h:-.83} : before.pos);
  for (const key of ['money','car','played','vitals']) assert.deepEqual(after[key],before[key]);
  for (const key of ['discovery','kuba','next','elapsed']) assert.deepEqual(after.welcome[key],before.welcome[key]);
});

for (const change of ['profile','region','challenge','campaign','history','revision','expiry']) {
  test('race cannot redirect after change of ' + change, () => {
    const saved = race();
    if (change === 'profile') useSaves({uid:'B'});
    if (change === 'region') _setRegionForTest('mahe');
    if (change === 'challenge') location.hash = '#dubina/a';
    if (change === 'campaign') location.hash = '#kampan';
    if (change === 'history') history.state = null;
    if (change === 'revision') assert.ok(welcomeStore().save(saved));
    if (change === 'expiry') {
      const key = 'atc-welcome-race';
      sessionStorage.setItem(key,JSON.stringify({...JSON.parse(sessionStorage.getItem(key)),time:1}));
    }
    assert.equal(hasWelcomeRace(),false);
    assert.equal(returnToWelcome(true),false);
    assert.equal(welcomeRoute(),null);
  });
}

test('preloaded film sound has one owner even if the player leaves before mount', () => {
  for (const stage of ['boot','skip','play']) {
    let disposed = 0;
    const sound = {dispose(){disposed++;}};
    const modules = {filmSound:sound,film:null};
    if (stage === 'play') modules.film = (ctx,track) => {
      assert.equal(track,sound);
      return {update(){},skip:ctx.finishFilm,dispose:()=>track.dispose()};
    };
    const f = createWelcome({loanCar:{},trains:{},camReset(){}}, {
      state:welcomeState(),modules,ready:()=>true,active:()=>true,cinema(){},save:()=>true,
    });
    if (stage !== 'boot') { f.update(.02); f.skip(); }
    f.dispose();
    assert.equal(disposed,1);
    assert.equal(modules.filmSound,undefined);
  }
});

test('mount once per active module, maintain live getters, skip and count only active seconds', () => {
  const events = [], state = welcomeState();
  let open = false, ready = false, player = 1, ctx;
  const modules = Object.fromEntries(['film','discovery','kuba','next'].map(name => [name, c => {
    events.push('+'+name);
    ctx = c;
    return { skip() { events.push('skip'); c.finishFilm(); },
      update() { events.push('update:'+name); }, afterCamera() { events.push('camera:'+name); },
      use() { events.push('use:'+name); return true; }, dispose() { events.push('-'+name); } };
  }]));
  const f = createWelcome({get player() {return player;},loanCar:{},trains:{},camReset() {events.push('camera');}},
    {state,modules,ready:()=>ready,active:()=>!open,cinema:on=>events.push(on),save:()=>true});
  f.update(1);
  assert.deepEqual(events,[true]);
  ready = true;
  f.update(.02); f.afterCamera(.02);
  assert.equal(f.use(),false);
  f.skip(); f.skip();
  assert.deepEqual(events,[true,'+film','update:film','camera:film','skip','-film',false,'camera']);
  player = 2;
  f.update(.05,119);
  assert.equal(ctx.player,2);
  assert.equal(ctx.state,state);
  assert.equal(ctx.elapsed,119);
  open = true;
  f.update(.05,60); f.afterCamera(.05);
  assert.equal(f.use(),false);
  assert.equal(ctx.elapsed,119);
  assert.equal(events.at(-1),'camera:kuba');
  open = false;
  ctx.setPhase('kuba');
  assert.equal(ctx.phase,'kuba');
  f.update(.05,1);
  assert.equal(ctx.elapsed,120);
  assert.ok(f.use());
  ctx.setPhase('station'); f.update(.05);
  ctx.setPhase('life'); f.update(.05);
  f.dispose(); f.dispose();
  assert.deepEqual(events.filter(x=>typeof x==='string' && /^[+-]/.test(x)),
    ['+film','-film','+discovery','+kuba','-discovery','-kuba','+next','-next']);
});

test('missing, failed and stuck films release control, failed write never starts race', t => {
  t.mock.method(console,'warn',()=>{});
  for (const film of [undefined,()=>{throw Error('offline');},()=>({update(){throw Error('scene');}}),
    ()=>({update(){},skip(){}})]) {
    const state = welcomeState();
    let activeFilm, ctx;
    const modules = {...prepareWelcome(),film,discovery:c=>{ctx=c; return {};}};
    const f = createWelcome({loanCar:{},trains:{},camReset(){}},{state,modules,ready:()=>true,
      active:()=>true,cinema:on=>{activeFilm=on;},save:()=>false});
    f.update(.05); f.skip(); f.update(2); f.update(.05);
    assert.equal(activeFilm,false);
    assert.equal(ctx.phase,'explore');
    ctx.setPhase('station');
    assert.equal(ctx.startRace(),false);
    assert.equal(location.hash,'');
  }
});

test('real career restores a distant welcome mission and never consumes the ordinary free save', async t => {
  register(new URL('./three-alias.mjs',import.meta.url));
  t.mock.timers.enable({apis:['setTimeout']});
  const dom = new Proxy(function(){}, {
    get: (_,key)=>key===Symbol.toPrimitive ? ()=>'' : key===Symbol.iterator ? function*(){} :
      key==='length' ? 0 : key==='hidden' ? true : dom,
    set: ()=>true, apply: ()=>dom, construct: ()=>dom,
  });
  globalThis.document = globalThis.window = dom;
  const wallet = await import('../js/wallet.js');
  const rules = await import('../js/playrules.js');
  const old = serialize({...blank(),savedAt:1,money:7352,pos:{x:61062,z:93091,h:2.1}});
  localStorage.setItem(FREE_SAVE_KEY,old);
  const choice = {mode:'single',freeroam:true,realistic:true,welcome:true};
  const career = await import('../js/career.js?welcome-entry');
  career.choose(choice);
  assert.equal(career.welcome().phase,'film');
  assert.equal(career.startPoint().place.id,'pardubice');
  assert.equal(rules.relaxed,false);
  assert.equal(career.saveWelcome(),false);
  const host = {game:{mode:'play'},input:{onKey(){}},parked:[],parkedFleet:[],world:{city:{pois:[],paved:[]}},
    player:{pos:{x:-95668,z:-6192},heading:1,y:220,grounded:true}};
  career.attach(host);
  career.update(.02);
  assert.ok(career.saveWelcome());
  const afterFilm = await import('../js/career.js?welcome-interrupted');
  afterFilm.choose(choice);
  assert.equal(afterFilm.welcome().phase,'explore');
  const state = career.welcome();
  state.phase = 'kuba';
  state.elapsed = 135;
  state.kuba.deadline = 305;
  wallet.setMoney(1287);
  assert.ok(career.saveWelcome());
  const next = await import('../js/career.js?welcome-resumed');
  next.choose(career.live().choice);
  assert.equal(next.startPoint().place.id,'praha');
  assert.equal(next.debug.state.money,1287);
  assert.deepEqual(next.welcome(),state);
  const saved = localStorage.getItem(welcomeStore().key);
  next.choose({mode:'single',freeroam:true,race:{}});
  assert.equal(next.welcome(),null);
  assert.equal(next.saveWelcome(),false);
  assert.equal(localStorage.getItem(welcomeStore().key),saved);
  next.choose({mode:'single',freeroam:true});
  assert.equal(next.startPoint().place.id,'brno');
  assert.equal(next.debug.state.money,7352);
  assert.equal(rules.relaxed,false);
  assert.equal(localStorage.getItem(FREE_SAVE_KEY),old);
  next.choose({mode:'single',campaign:true,welcome:true});
  assert.equal(next.welcome(),null);
  next.choose({mode:'server',welcome:true,realistic:true,freeroam:true});
  assert.equal(next.welcome(),null);
  _setRegionForTest('mahe');
  next.choose(choice);
  assert.equal(next.welcome(),null);
  assert.equal(localStorage.getItem(welcomeStore().key),saved);
});
