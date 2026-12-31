import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { useSaves } from '../js/account-saves.js';
import { blank, browserStore, FREE_SAVE_KEY, SAVE_KEY, welcomeState } from '../js/savegame.js';
import { _setRegionForTest } from '../js/regions.js';
import { money, setMoney } from '../js/wallet.js';
import { FINISH } from '../server-city/races/course.js';
import { organizerMission, validStake } from '../js/welcome/organizer-bet.js';
import {
  hasWelcomeRace, resumeVisit, retryOrganizerBet, returnToWelcome, settleOrganizerBet,
  startVisit, startWelcomeRace, welcomeKey, welcomeRoute, welcomeStore,
} from '../js/welcome/return.js';

function memory() {
  const rows = new Map();
  return {
    getItem:key => rows.get(key) ?? null,
    setItem:(key,value) => rows.set(key,value),
    removeItem:key => rows.delete(key),
  };
}
beforeEach(() => {
  for (const key of ['localStorage','sessionStorage'])
    Object.defineProperty(globalThis,key,{configurable:true,value:memory()});
  globalThis.location = Object.assign(new URL('https://game.example/'),{reload() {}});
  globalThis.history = {state:{other:5}, replaceState(state, title, url) {
    this.state = state;
    location.href = url;
  }};
  _setRegionForTest('cz');
  useSaves(null);
  setMoney(2500);
});

const ticketKey = 'atc-welcome-race';
const visit = {uid:null,mode:'single',freeroam:true,realistic:false};
const finish = {x:FINISH.x,z:FINISH.z,h:-.83};
const station = {x:91,z:-125,h:1};
const choice = (stake,mission=false) => ({organizerBet:{stake,mission}});
function fixture(local, phase='station', balance=1301, next={}) {
  const store = local ? welcomeStore() : browserStore(FREE_SAVE_KEY);
  const other = local ? FREE_SAVE_KEY : welcomeKey();
  localStorage.setItem(other,'other character');
  localStorage.setItem(SAVE_KEY,'old story');
  const welcome = welcomeState({phase,next,kuba:phase==='explore' ? {called:123,outcome:'missed'} :
    {outcome:'delivered',paid:true}});
  const state = {...blank(),pos:station,money:balance,played:99,welcome,
    car:{kind:'octavia',x:10,z:90,h:0,damage:.3,fuel:12,color:0x123456}};
  assert.ok(store.save(state,110));
  const saved = () => store.load().state;
  const before = saved();
  const enter = (pick,launch=()=>true) => local
    ? startWelcomeRace(saved().welcome.revision,pick,launch)
    : startVisit(visit,launch,pick);
  const back = finished => {
    assert.ok(returnToWelcome(finished));
    assert.equal(returnToWelcome(finished),false);
    if (local) assert.equal(welcomeRoute(),'resume');
    else assert.deepEqual(resumeVisit(),{mode:'single',freeroam:true,start:null,realistic:false});
    assert.equal(settleOrganizerBet('win'),null);
    assert.equal(retryOrganizerBet(1),null);
    assert.deepEqual(history.state,{other:5});
    assert.equal(localStorage.getItem(other),'other character');
    assert.equal(localStorage.getItem(SAVE_KEY),'old story');
    assert.deepEqual(saved().car,before.car);
    return saved();
  };
  return {store,before,saved,enter,back};
}

for (const local of [false,true]) {
  const slot = local ? 'welcome' : 'offline free';
  for (const won of [false,true]) test(slot+' · M3 keeps the station hour through a '+(won?'win':'loss'),()=>{
    const {store,saved,enter,back}=fixture(local);
    const tod = won ? .979 : 0;
    assert.ok(store.save({...saved(),tod},111));
    const pick = choice(1301,true);
    let handed;
    assert.ok(enter(pick,(candidate,time)=>{ handed={candidate,time}; return true; }));
    assert.deepEqual(handed,{candidate:pick,time:tod});
    assert.ok(settleOrganizerBet(won?'win':'loss'));
    assert.equal(back(won).tod,tod);
  });
  test(slot+' · a mission must be all in, loss stays playable and a free win completes it',()=>{
    const {saved,enter,back} = fixture(local);
    for (const stake of [-1,0,1,1300,1302,1301.5,NaN,'1301',Infinity])
      assert.equal(enter(choice(stake,true)),false);
    assert.equal(enter(choice(1301,false)),false);
    assert.ok(enter(choice(1301,true)));
    assert.equal(retryOrganizerBet(1301),null);
    setMoney(33);
    const receipt = settleOrganizerBet('loss');
    assert.deepEqual(receipt,{outcome:'loss',stake:1301,mission:true,delta:-1301,balance:0});
    assert.equal(money(),33);
    assert.deepEqual(settleOrganizerBet('win'),receipt);
    assert.equal(saved().welcome.phase,'station');
    assert.equal(saved().welcome.next.completed,undefined);
    assert.equal(retryOrganizerBet(1),null);
    assert.deepEqual(retryOrganizerBet(0),{stake:0,mission:true});
    assert.equal(retryOrganizerBet(0),null);
    assert.equal(settleOrganizerBet('loss').delta,0);
    assert.deepEqual(retryOrganizerBet(0),{stake:0,mission:true});
    assert.deepEqual(settleOrganizerBet('win'),{outcome:'win',stake:0,mission:true,delta:0,balance:0});
    const after = back(true);
    assert.equal(after.money,0);
    assert.deepEqual(after.pos,finish);
    assert.equal(after.welcome.phase,'life');
    assert.deepEqual(after.welcome.next,{completed:true,won:true});
  });
  test(slot+' · repeat a partial stake before Kuba, forfeit then return to the station',()=>{
    const {saved,before,enter,back} = fixture(local,'explore');
    assert.ok(enter(choice(9)));
    const result = settleOrganizerBet('forfeit');
    assert.deepEqual(result,{outcome:'forfeit',stake:9,mission:false,delta:-9,balance:1292});
    assert.deepEqual(settleOrganizerBet('cancel'),result);
    for (const value of [0,-5,1.5,'1',1293,undefined]) assert.equal(retryOrganizerBet(value),null);
    assert.deepEqual(retryOrganizerBet(1),{stake:1,mission:false});
    assert.equal(settleOrganizerBet('draw').balance,1292);
    assert.deepEqual(retryOrganizerBet(1292),{stake:1292,mission:false});
    assert.equal(settleOrganizerBet('loss').balance,0);
    assert.equal(retryOrganizerBet(0),null);
    const after = back(false);
    assert.deepEqual(after.pos,station);
    assert.deepEqual(after.welcome.kuba,before.welcome.kuba);
    assert.equal(after.welcome.phase,'explore');
    assert.equal(saved().money,0);
    assert.equal(enter(choice(1)),false);
  });
  test(slot+' · free win before Kuba arrives at Lidl with the original driver',()=>{
    const {before,enter,back} = fixture(local,'explore');
    assert.ok(enter(choice(1011)));
    assert.deepEqual(settleOrganizerBet('win'),{outcome:'win',mission:false,stake:1011,delta:1011,balance:2312});
    const after = back(true);
    assert.equal(after.money,2312);
    assert.deepEqual(after.pos,finish);
    assert.deepEqual(after.welcome.kuba,before.welcome.kuba);
    assert.equal(after.welcome.phase,'explore');
    assert.deepEqual(after.welcome.next,{});
  });
  test(slot+' · an old prize flag does not pay again or cap a new all-in win',()=>{
    const next = {completed:true,won:true,prizePaid:true};
    const {enter,back} = fixture(local,'life',999999999,next);
    assert.ok(enter(choice(999999999)));
    const result = settleOrganizerBet('win');
    assert.equal(result.balance,1999999998);
    const after = back(true);
    setMoney(after.money);
    assert.equal(money(),result.balance);
    assert.deepEqual(after.welcome.next,next);
  });
  test(slot+' · cancellation, failed launch, public runs and stale session cannot pay',()=>{
    const {before,enter,saved,back} = fixture(local);
    const pick = choice(1301,true);
    for (const extra of [{live:{}},{rival:{}},{personal:Promise.resolve(null)}])
      assert.equal(enter({...pick,...extra}),false);
    assert.equal(enter(pick,()=>false),false);
    assert.equal(enter(pick,()=>{throw Error('load');}),false);
    assert.equal(hasWelcomeRace(),false);
    assert.equal(settleOrganizerBet('loss'),null);
    assert.ok(enter(pick));
    assert.equal(settleOrganizerBet('cancel').delta,0);
    assert.equal(retryOrganizerBet(1301),null);
    assert.deepEqual(back(false),before);
    assert.ok(enter({rival:{}}));
    assert.equal(settleOrganizerBet('win'),null);
    assert.deepEqual(back(false),before);
    assert.ok(enter(pick));
    const stale = sessionStorage.getItem(ticketKey);
    assert.equal(settleOrganizerBet('win').balance,2602);
    sessionStorage.setItem(ticketKey,stale);
    assert.equal(settleOrganizerBet('win'),null);
    assert.equal(saved().money,2602);
  });
  test(slot+' · a newer save or another profile invalidates payout and return',()=>{
    const {store,enter,saved} = fixture(local,'explore');
    assert.ok(enter(choice(100)));
    useSaves({uid:'different'});
    assert.equal(settleOrganizerBet('loss'),null);
    assert.equal(returnToWelcome(true),false);
    useSaves(null);
    assert.ok(store.save({...saved(),money:537},200));
    assert.equal(settleOrganizerBet('win'),null);
    assert.equal(returnToWelcome(true),false);
    assert.equal(saved().money,537);
  });
  test(slot+' · storage failure and a concurrent save during settlement preserve funds',()=>{
    const {store,enter,saved,before} = fixture(local);
    assert.ok(enter(choice(1301,true)));
    const set = sessionStorage.setItem;
    sessionStorage.setItem = () => { throw Error('quota'); };
    assert.equal(settleOrganizerBet('loss'),null);
    assert.deepEqual(saved(),before);
    sessionStorage.setItem = set;
    const disk = localStorage.setItem;
    localStorage.setItem = () => { throw Error('quota'); };
    assert.equal(settleOrganizerBet('loss'),null);
    assert.deepEqual(saved(),before);
    localStorage.setItem = () => {};
    assert.equal(settleOrganizerBet('win'),null);
    assert.deepEqual(saved(),before);
    localStorage.setItem = disk;
    sessionStorage.setItem = (key,value)=>{
      sessionStorage.setItem = set;
      assert.ok(store.save({...saved(),money:851},200));
      set(key,value);
    };
    assert.equal(settleOrganizerBet('loss'),null);
    assert.equal(saved().money,851);
    assert.equal(returnToWelcome(false),false);
  });
}

test('ordinary old free save without welcome data keeps its slot and position on cancellation',()=>{
  const store = browserStore(FREE_SAVE_KEY);
  store.save({...blank(),money:47,pos:station},55);
  assert.equal(organizerMission(store.load().state.welcome),false);
  assert.equal(startVisit({...visit,uid:undefined},()=>true,choice(1)),false);
  assert.equal(startVisit({...visit,mode:'server'},()=>true,choice(1)),false);
  assert.equal(startVisit(visit,()=>true,choice(1,true)),false);
  assert.ok(startVisit(visit,()=>true,choice(1)));
  assert.equal(settleOrganizerBet('cancel').balance,47);
  assert.ok(returnToWelcome(false));
  assert.ok(resumeVisit());
  assert.deepEqual(store.load().state.pos,station);
  assert.equal(store.load().state.welcome,undefined);
});

test('only the final mission can be played with no money and a debt cannot grow',()=>{
  const {enter,back} = fixture(true,'station',-5);
  assert.equal(validStake(0,false,0),false);
  assert.equal(validStake(0,true,-5),true);
  assert.ok(enter(choice(0,true)));
  assert.equal(settleOrganizerBet('loss').delta,0);
  assert.equal(back(false).money,-5);
});
