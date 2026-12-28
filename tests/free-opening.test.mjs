import { beforeEach, test } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { useSaves } from '../js/account-saves.js';
import { _setRegionForTest } from '../js/regions.js';
import { blank, browserStore, FREE_SAVE_KEY, SAVE_KEY } from '../js/savegame.js';
import { freeActions, freeFilm, freeMenu, freeStart, replayChoice } from '../js/welcome/free-menu.js';
import { createWelcome } from '../js/welcome/flow.js';
import { hasWelcomeRace, startVisit, resumeVisit, returnToWelcome, welcomeKey } from '../js/welcome/return.js';

const start = {mode:'single',start:'pardubice',freeroam:true,realistic:false,freeOpening:'start'};
beforeEach(()=>{
  useSaves(null);
  _setRegionForTest('cz');
  for (const key of ['localStorage','sessionStorage']) {
    const rows = new Map();
    Object.defineProperty(globalThis,key,{configurable:true,value:{
      getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k),
    }});
  }
  globalThis.location = Object.assign(new URL('https://game.example/'),{reload(){}});
  globalThis.history = {state:null,replaceState(state,title,url){this.state=state;location.href=url;}};
});

test('only a new Czech free game goes straight to the station, rules stay as chosen',()=>{
  assert.equal(freeMenu(true,null,null).direct,true);
  assert.equal(freeMenu(true,null,null).title,'Město a pravidla');
  assert.equal(freeMenu(false,null,null).direct,false);
  assert.equal(freeMenu(true,null,{}).secondary,'replay');
  for (const [free,welcome] of [[{},null],[{},{}],[null,{}]]) {
    assert.equal(freeMenu(true,free,welcome).direct,false);
    const actions=freeActions(welcome && 'Pokračovat');
    assert.ok(actions.some(a=>a.choice.replay));
    assert.equal(actions.some(a=>a.choice.welcome),!!welcome);
    assert.equal(freeStart(replayChoice,false,true).freeOpening,'replay');
  }
  for (const realistic of [true,false]) {
    const choice={id:'pardubice',realistic};
    assert.deepEqual(freeStart(choice,true,true),{...choice,freeOpening:'start'});
    assert.equal(freeStart(choice,false,true),choice);
    assert.equal(freeStart(choice,true,false),choice);
    for (const id of ['praha','brno','zlin',null])
      assert.equal(freeStart({id,realistic},true,true).freeOpening,undefined);
  }
  assert.equal(freeFilm(start,'cz',null),'start');
  assert.equal(freeFilm(start,'cz',{}),null);
  assert.equal(freeFilm(start,'mahe',null),null);
  for (const change of [{mode:'server'},{race:{}},{campaign:true},{welcome:true},{start:null},{freeroam:false}])
    assert.equal(freeFilm({...start,...change},'cz',null),null);
});

for (const path of ['end','skip','unavailable','replay','resume']) test('film and meet in ordinary slot, '+path,()=>{
  let actor, host, active=true, releases=0, visits=0, unexpected=0, stops=0;
  const forbidden=()=>{unexpected++;};
  const modules={
    film:ctx=>{actor=ctx; return {skip:ctx.finishFilm,update(){},dispose(){stops++;}};},
    next:ctx=>{host=ctx; return {use:()=>true};},kuba:forbidden,discovery:forbidden,
  };
  if (path==='unavailable') delete modules.film;
  const scene=createWelcome({loanCar:{},trains:{},camReset(){}},{
    modules,active:()=>active,ready:()=>true,save:forbidden,cinema(){},launchRace:forbidden,
    free:{opening:path==='resume' ? null : path==='replay' ? 'replay' : 'start',
      finish(){releases++;},startRace(){visits++;return true;}},
  });
  scene.update(.1);
  if (actor) {
    assert.equal(scene.use(),false);
    assert.equal(scene.startRace({}),false);
    if (path==='skip') scene.skip(); else actor.finishFilm();
    actor.finishFilm();
    assert.equal(stops,1);
  }
  scene.update(.1,150);
  assert.equal(releases,path==='resume'?0:1);
  assert.equal(scene.filming,false);
  assert.equal(unexpected,0);
  if (path==='replay') {
    assert.ok(!host);
    assert.equal(scene.startRace({}),false);
  } else {
    assert.equal(host.phase,'explore');
    active=false;
    assert.equal(scene.use(),false);
    active=true;
    assert.ok(scene.use());
    host.setPhase('station');
    assert.ok(host.startRace({musicMode:'radio'}));
    assert.equal(host.startRace({}),false);
    assert.equal(visits,1);
  }
  scene.dispose();
});

function visit() {
  const store=browserStore(FREE_SAVE_KEY);
  store.save({...blank(),money:9312,pos:{x:135,z:-74,h:1}},4000);
  assert.equal(startVisit({...start,uid:null},()=>true),true);
  assert.ok(hasWelcomeRace());
  return store;
}

for (const finished of [false,true]) test('offline race returns once to the free driver, finish='+finished,()=>{
  const store=visit(), saved=store.load().state;
  assert.ok(returnToWelcome(finished));
  assert.deepEqual(resumeVisit(),{mode:'single',start:null,freeroam:true,realistic:false});
  assert.equal(resumeVisit(),null);
  assert.deepEqual(store.load().state,saved);
  assert.equal(localStorage.getItem(welcomeKey()),null);
});
test('guest return ticket is invalid after a profile or save change',()=>{
  const store=visit();
  useSaves({uid:'different'});
  assert.equal(returnToWelcome(false),false);
  useSaves(null);
  store.save({...store.load().state,money:2100},4001);
  assert.equal(returnToWelcome(true),false);
  assert.equal(resumeVisit(),null);
  assert.equal(startVisit({...start,uid:undefined},()=>true),false);
  assert.equal(startVisit({...start,uid:null,freeroam:false},()=>true),false);
});

test('real career isolates film replay, saved cities, account changes and fresh handover',async t=>{
  register(new URL('./three-alias.mjs',import.meta.url));
  t.mock.timers.enable({apis:['setTimeout']});
  const dom=new Proxy(function(){},{
    get:(_,key)=>key===Symbol.toPrimitive?()=>'':key===Symbol.iterator?function*(){}:
      key==='length'?0:key==='hidden'?true:dom,
    set:()=>true,apply:()=>dom,construct:()=>dom,
  });
  globalThis.document=globalThis.window=dom;
  const career=await import('../js/career.js?free-opening');
  const rules=await import('../js/playrules.js');
  const old={...blank(),pos:{x:-95666,z:-6192,h:1},money:7920};
  for (const key of [SAVE_KEY,FREE_SAVE_KEY,welcomeKey()]) browserStore(key).save(old,4301);
  const original=()=>[SAVE_KEY,FREE_SAVE_KEY,welcomeKey()].map(key=>localStorage.getItem(key));
  const before=original();
  career.choose({...start,freeOpening:'replay'});
  assert.equal(career.freeOpening(),'replay');
  assert.equal(career.kubaCampaign(),null);
  assert.equal(career.freeMeet(),false);
  assert.equal(career.saveFreeVisit(),false);
  career.debug.store.save(blank());
  assert.deepEqual(original(),before);
  career.choose(start);
  assert.equal(career.freeOpening(),null);
  assert.equal(career.saveFreeOpening(),false);
  assert.deepEqual(original(),before);
  career.choose({...start,start:'praha'});
  assert.equal(career.freeMeet(),false);
  assert.equal(career.startPoint().x,old.pos.x);
  assert.equal(career.debug.state.money,old.money);
  browserStore(FREE_SAVE_KEY).clear();
  career.choose(start);
  assert.ok(career.freeMeet());
  assert.equal(career.welcome(),null);
  assert.equal(career.kubaCampaign().phase,'film');
  career.kubaCampaign().phase='explore';
  assert.equal(rules.relaxed,true);
  const host={game:{mode:'play'},input:{onKey(){}},parked:[],parkedFleet:[],world:{city:{pois:[],paved:[]}},
    player:{pos:{x:25,z:-122},heading:1,y:220,grounded:true}};
  career.attach(host);
  career.update(.02);
  useSaves({uid:'different'});
  assert.equal(career.saveFreeOpening(),false);
  assert.equal(career.autosave('mission'),false);
  useSaves(null);
  assert.ok(career.saveFreeOpening());
  assert.equal(career.saveFreeOpening(),false);
  assert.equal(browserStore(FREE_SAVE_KEY).load().state.welcome.phase,'explore');
  Object.assign(career.kubaCampaign(),{phase:'kuba',kuba:{called:120,picked:true}});
  assert.ok(career.saveWelcome());
  assert.equal(browserStore(FREE_SAVE_KEY).load().state.welcome.kuba.picked,true);
  assert.equal(original()[2],before[2]);
  assert.ok(career.saveFreeVisit());
  browserStore(FREE_SAVE_KEY).save(old,4303);
  assert.equal(career.saveFreeVisit(),false);
  assert.equal(career.saveWelcome(),false);
  assert.equal(browserStore(FREE_SAVE_KEY).load().state.money,old.money);
  career.choose({...start,realistic:true});
  assert.equal(career.freeOpening(),null);
  assert.ok(career.freeMeet());
  assert.equal(rules.relaxed,false);
  for (const patch of [{race:{}},{mode:'server'},{welcome:true,realistic:true},{start:'brno'}]) {
    career.choose({...start,...patch});
    assert.equal(career.freeMeet(),false);
  }
});
