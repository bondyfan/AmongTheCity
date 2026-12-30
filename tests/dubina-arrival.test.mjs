import {test} from 'node:test';
import assert from 'node:assert/strict';
import {region} from '../js/regions.js';
import {DAY_LENGTH, START_TOD} from '../js/config.js';
import {sampleClimate} from '../js/climate.js';
import {NOON} from '../js/race/traffic.js';
import {arrivalClock,dissolve,raceLight,RACE_WEATHER,resetRaceInventory} from '../js/race/arrival.js';
import * as wallet from '../js/wallet.js';
import {tickets} from '../js/tickets.js';
import {Bag} from '../js/stores/cart.js';
import {Pocket} from '../js/prism/inventory.js';
import {blank,welcomeState} from '../js/savegame.js';
import {createWelcome} from '../js/welcome/flow.js';
import {choices} from '../js/welcome/next/choices.js';
import {STATION_HOST} from '../js/welcome/station-meet.js';
import {trip,OFFER_AT} from '../js/welcome/kuba/trip.js';
import {welcomeStore,welcomeRoute,hasWelcomeRace,returnToWelcome} from '../js/welcome/return.js';
import {FINISH} from '../server-city/races/course.js';

test('a visitor uses the menu race inventory without touching the previous bag',()=>{
  const rows=new Map([['room-bag','{"voda":2}']]);
  const disk={getItem:k=>rows.get(k),setItem:(k,v)=>rows.set(k,v)};
  const bag=new Bag(disk,'room-bag'), pocket=new Pocket(wallet);
  const player={},calls=[];
  pocket.restore(3);
  tickets.restore({os:2,r:1});
  wallet.setMoney(2198);
  resetRaceInventory({bag,traders:{pocket}},{restoreWeapons:(...args)=>calls.push(args)},player);
  assert.equal(wallet.money(),wallet.START);
  assert.deepEqual(tickets.snapshot(),{os:0,r:0});
  assert.deepEqual(calls,[[[],player]]);
  assert.equal(pocket.count,0);
  assert.equal(bag.count(),0);
  bag.takeAll([{id:'voda',n:1}]);
  assert.equal(new Bag(disk,'room-bag').count(),2);
});

test('night, wet autumn and a clear summer noon all reach the same race light',()=>{
  assert.equal(START_TOD+NOON/DAY_LENGTH,7.5);
  const date = Date.UTC(2026,11,26);
  const to = sampleClimate(date,region(),RACE_WEATHER);
  for (const [hour,season,weather] of [[.93,'winter','snow'],[.01,'autumn','rain'],
    [.42,'spring','fog'],[.5,'summer','clear']]) {
    const from = sampleClimate(date,region(),{season,weather});
    const out = {};
    for (const reduced of [false,true]) {
      dissolve(out,from,to,0,reduced);
      assert.deepEqual(out,from);
      assert.equal(raceLight(hour,0,reduced),hour);
      dissolve(out,from,to,.35,reduced);
      assert.equal(out.cropDay,from.cropDay);
      if (!reduced) {
        assert.ok(out.wind>1.5);
        assert.ok(Math.abs(raceLight(hour,.35,false)-hour)>.06);
      } else if (hour===.5) assert.equal(raceLight(hour,.35,true),hour);
      if (weather==='rain') assert.ok(out.rain>0 && out.rain<from.rain);
      if (weather==='snow') assert.ok(out.snow>0 && out.snow<from.snow);
      dissolve(out,from,to,1,reduced);
      assert.equal(out.cropDay,to.cropDay);
      for (const k of ['snow','wet','cloud','rain','flakes','fog','soilWet']) assert.equal(out[k],0);
      assert.equal(out.bare,false);
      assert.equal(raceLight(hour,1,reduced)%1,.5);
      for (const k of Object.keys(to.solar)) assert.ok(Math.abs(out.solar[k]-to.solar[k])<1e-10);
    }
  }
});

for (const reduced of [true,false]) test('one activation, no hidden-tab advance, no early intro, reduced='+reduced,async()=>{
  const pending = Promise.withResolvers(), calls = [];
  const clock = arrivalClock(reduced,pending.promise,ok=>calls.push(ok));
  clock.step(90,false);
  assert.ok(clock.t<.11);
  for (let i=0;i<200;i++) assert.equal(clock.step(.05,false),false);
  assert.ok(clock.waiting);
  assert.deepEqual(calls,[]);
  pending.resolve(!reduced);
  await pending.promise;
  assert.equal(clock.step(0,true),false);
  assert.deepEqual(calls,[]);
  for (let i=0;i<200;i++) assert.equal(clock.step(.05,false),false);
  assert.equal(clock.t,1);
  assert.equal(clock.step(0,true),false);
  assert.equal(clock.step(.02,true),true);
  assert.deepEqual(calls,[!reduced]);
});

function fixture(launchRace,phase='station',kuba={outcome:'delivered'}) {
  for (const key of ['localStorage','sessionStorage']) {
    const rows = new Map();
    Object.defineProperty(globalThis,key,{configurable:true,value:{
      getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k),
    }});
  }
  let reloads = 0;
  globalThis.location = Object.assign(new URL('https://game.example/?tp=prague'),{reload(){reloads++;}});
  globalThis.history = {state:{other:1},replaceState(state,title,url){
    this.state = state;
    location.href = url;
  }};
  const s = {...blank(), money:2901, pos:{...STATION_HOST,h:3},tod:.94,
    car:{kind:'fabia',fuel:17,x:40,z:-135,h:2.9,color:123,damage:.24},
    welcome:welcomeState({phase,kuba,elapsed:OFFER_AT-1,next:phase==='life'?{passed:true}:{}})};
  const store = welcomeStore();
  let ctx;
  const host={player:{pos:s.pos,y:221},world:{walkY:()=>221},game:{mode:'play'},
    vitals:{down:()=>false,hp:()=>100},vehicles:{cars:new Set()}};
  const calls=[];
  function mount(c) {
    return trip(c,{incoming:()=>({show:()=>calls.push('ring'),dispose(){}}),
      display:()=>({update(){},dispose(){}})});
  }
  const resume=state=>createWelcome({...host}, {state,ready:()=>true,active:()=>true,
    save:()=>store.save({...s,welcome:state}),launchRace,modules:{kuba:mount,next:c=>{ctx=c; return {};}}});
  const flow=resume(s.welcome);
  flow.update(.01);
  return {ctx,store,reloads:()=>reloads,flow,resume,calls};
}

for (const [phase,kuba] of [['explore',{}],['kuba',{deadline:221}],['station',{outcome:'missed'}],
  ['station',{outcome:'declined'}],['life',{outcome:'delivered'}]]) {
  test('the organizer keeps the original mission and clock through a race '+JSON.stringify(kuba),()=>{
    const launches=[];
    const {ctx,store,flow,resume,calls}=fixture(c=>{launches.push(c);return true;},phase,kuba);
    const plan=choices(ctx), choice={name:'Test',soundtrack:null,musicMode:'radio'};
    assert.equal(plan.update(.01),'meet');
    const before=structuredClone(ctx.state);
    assert.equal(plan.start(choice),true);
    assert.equal(plan.start(choice),false);
    assert.deepEqual(launches,[choice]);
    flow.update(180);
    flow.dispose();
    assert.deepEqual(calls,[]);
    assert.ok(returnToWelcome(false));
    assert.equal(welcomeRoute(),'resume');
    const {money,welcome}=store.load().state;
    assert.equal(money,2901);
    assert.equal(welcome.phase,phase);
    for (const key of ['kuba','elapsed','next','discovery']) assert.deepEqual(welcome[key],before[key]);
    const back=resume(welcome);
    back.update(.5);
    assert.deepEqual(calls,[]);
    back.update(.5);
    assert.deepEqual(calls,phase==='explore'?['ring']:[]);
    back.dispose();
  });
}

for (const finish of [false,true]) test('handoff keeps live promises, saves once and restores station or finish '+finish,()=>{
  const choice = {name:'Test',personal:Promise.resolve(null),soundtrack:Promise.resolve(null),
    rival:{id:'local'},musicMode:'speed'};
  const calls = [];
  const {ctx,store,reloads} = fixture(c=>{calls.push(c); return true;});
  assert.ok(ctx.startRace(choice));
  const before = store.load().state;
  assert.equal(ctx.startRace(choice),false);
  assert.equal(ctx.save(),false);
  assert.equal(calls.length,1);
  assert.equal(calls[0],choice);
  assert.equal(reloads(),0);
  assert.equal(location.hash,'');
  assert.ok(hasWelcomeRace());
  assert.doesNotMatch(sessionStorage.getItem('atc-welcome-race'),/soundtrack|personal|rival|name/);
  assert.ok(returnToWelcome(finish));
  assert.equal(returnToWelcome(finish),false);
  assert.equal(reloads(),1);
  assert.equal(welcomeRoute(),'resume');
  assert.equal(welcomeRoute(),null);
  assert.deepEqual(history.state,{other:1});
  const after = store.load().state;
  assert.deepEqual(after.pos,finish?{x:FINISH.x,z:FINISH.z,h:-.83}:before.pos);
  assert.equal(after.welcome.phase,'station','a ghost cannot complete the organizer mission');
  assert.deepEqual(after.welcome.kuba,before.welcome.kuba);
  for (const key of ['money','car','tod','guns','lsd','tickets','vitals']) assert.deepEqual(after[key],before[key]);
});

test('a finish before the first call restores the pending call at Lidl',()=>{
  const {ctx,store,resume,calls}=fixture(()=>true,'explore',{});
  assert.ok(choices(ctx).start({name:'Test'}));
  assert.ok(returnToWelcome(true));
  assert.equal(welcomeRoute(),'resume');
  const {welcome,pos,money}=store.load().state;
  assert.equal(welcome.phase,'explore');
  assert.equal(pos.x,FINISH.x);
  assert.equal(pos.z,FINISH.z);
  assert.equal(money,2901);
  const back=resume(welcome);
  back.update(1);
  assert.deepEqual(calls,['ring']);
  back.dispose();
});

test('a guest finishing from an active fare returns exactly where they accepted',()=>{
  const {ctx,store}=fixture(()=>true,'kuba',{deadline:221});
  assert.ok(ctx.startRace({name:'Test',live:{role:'guest'}}));
  const saved=store.load().state;
  assert.ok(returnToWelcome(true));
  assert.equal(welcomeRoute(),'resume');
  assert.deepEqual(store.load().state,saved);
});

test('a rejected launch leaves the original phase, activity and return address available',()=>{
  let failed=true;
  const {ctx,store}=fixture(()=>{if (failed) throw Error('unavailable');return true;},'life',{outcome:'missed'});
  const plan=choices(ctx);
  assert.equal(plan.start({name:'Test'}),false);
  assert.equal(ctx.phase,'life');
  assert.equal(ctx.state.next.passed,true);
  assert.equal(ctx.active,true);
  assert.equal(hasWelcomeRace(),false);
  assert.equal(store.load().state.welcome.kuba.outcome,'missed');
  failed=false;
  assert.equal(plan.start({name:'Test'}),true);
});

test('storage or takeover failure keeps control with the host and permits another attempt',()=>{
  let accept = false;
  const {ctx,reloads} = fixture(()=>accept);
  assert.equal(ctx.startRace({}),false);
  assert.equal(ctx.active,true);
  assert.equal(hasWelcomeRace(),false);
  const set = sessionStorage.setItem;
  sessionStorage.setItem = ()=>{throw Error('quota');};
  assert.equal(ctx.startRace({}),false);
  assert.equal(ctx.active,true);
  sessionStorage.setItem = set;
  accept = true;
  assert.ok(ctx.startRace({}));
  assert.equal(reloads(),0);
  assert.equal(welcomeRoute(),'resume');
  assert.equal(welcomeRoute(),null);
});
