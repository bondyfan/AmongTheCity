import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));

function storage() {
  const rows = new Map();
  return {
    rows,
    getItem:key => rows.get(key) ?? null,
    setItem(key, value) {
      if (this.denied) throw Error('quota');
      rows.set(key, String(value));
    },
    removeItem:key => rows.delete(key),
  };
}
const disk = storage(), tab = storage();
for (const [name,value] of Object.entries({ localStorage:disk, sessionStorage:tab }))
  Object.defineProperty(globalThis, name, { configurable:true, value });
const dom = new Proxy(function(){}, {
  get:(_,k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function*(){} :
    k === 'length' ? 0 : k === 'hidden' ? true : dom,
  set:() => true, apply:() => dom, construct:() => dom,
});
globalThis.document = globalThis.window = dom;
let loads = 0;
globalThis.location = { href:'https://example.test/?tp=0,0', hash:'', search:'', reload(){ loads++; } };
globalThis.history = { replaceState(state, title, url) {
  this.state = state;
  if (url) location.href = String(url);
} };
mock.timers.enable({ apis:['setTimeout'] });

const career = await import('../js/career.js');
const wallet = await import('../js/wallet.js');
const vitals = await import('../js/vitals.js');
const { automaticTod, setSoloTime } = await import('../js/worldclock.js');
const { setCatalog } = await import('../js/characters/cast.js');
const { useSaves, accountSaves, soloKey, soloStore } = await import('../js/account-saves.js');
const { blank, SAVE_KEY, welcomeState } = await import('../js/savegame.js');
const { freeSlot } = await import('../js/free-slots.js');
const { welcomeStore, welcomeKey } = await import('../js/welcome/return.js');
const { retry } = await import('../js/story-retry.js');
const { street } = await import('../js/prologue-route.js');
const { start } = await import('../js/heist-route.js');
const { memoryHost, resumeMemory } = await import('../js/welcome/memories/index.js');
const { fatherLook, restoreLoan } = await import('../js/welcome/memories/world.js');
const { quitWords } = await import('../js/campaignmenu.js');

const freeId = 'c'.repeat(32);
const stored = () => ({
  ...blank(), money:8642, savedAt:20, played:900, tod:.61,
  look:'1-hg_iva-hg_iva', freeCharacter:{ name:'Iva', realistic:true, bag:{water:2} },
  pos:{x:884.7,z:114.1,h:2.1,y:220},
  car:{kind:'octavia',x:856.7,z:109.8,h:1.04,y:220,damage:.27,fuel:8.12,color:0xe60e41},
  welcome:welcomeState({phase:'life', kuba:{outcome:'delivered',paid:true},
    next:{won:true,completed:true,interlude:true,story:{through:7},past:0}}),
});

beforeEach(() => {
  useSaves(null);
  setCatalog(['iva','radim','petr'].map(id => ({
    id:'hg_'+id, hg:true, kind:'adult', creator:true, sex:id==='iva'?'f':'m',
  })));
  loads = 0;
  disk.denied = tab.denied = false;
  disk.rows.clear();
  tab.rows.clear();
  history.state = { keep:true };
  location.hash = '';
  location.href = 'https://example.test/?tp=0,0';
  disk.setItem('atc-look','1-hg_petr-hg_petr');
  disk.setItem('atc-bag','{"water":99}');
  disk.setItem('atc-last-platform','2');
  disk.setItem('atc-story-retry','1');
});

async function open(choice) {
  wallet.reset();
  vitals.reset();
  career.choose(choice);
  const {x,z,heading} = career.startPoint();
  const h = {
    career, vitals, active:true, hint(msg){this.message=msg;},
    player:{pos:{x,z}, y:220, heading, grounded:true},
    game:{mode:'play'}, input:{onKey(){}}, parked:[], parkedFleet:[],
    world:{city:{pois:[],paved:[],chunkIndex:{get:()=>({})}},heightAt:()=>220},
    vehicles:{add:(kind,x,z,heading,color) => ({kind,x,z,heading,color}), remove(){}},
  };
  await career.spawn(h.player,h.world.city);
  career.attach(h);
  career.update(1/60);
  assert.ok(career.welcomeReady());
  if (choice.memoryResult !== undefined) {
    const time = automaticTod();
    setSoloTime(.33);
    career.revealMemoryReturn();
    assert.ok(Math.abs(automaticTod() - time) < .001);
  }
  h.past = memoryHost(h, () => !h.game.car);
  return h;
}

async function present(type = 'free', past = 0) {
  const state = stored();
  state.welcome.next.past = past;
  const id = type === 'roster' ? freeId : undefined;
  const local = type === 'welcome';
  const store = local ? welcomeStore() : soloStore(freeSlot(id));
  assert.ok(store.save(state,20));
  const h = await open({ mode:'single', start:null, freeroam:true, realistic:type !== 'roster',
    ...(local ? {welcome:true,welcomeOwner:welcomeKey()} : {freeOwner:soloKey(freeSlot(id)),freeId:id}) });
  return { h, store };
}

function clean() {
  assert.deepEqual(history.state,{keep:true});
  assert.equal(tab.rows.size,0);
  assert.equal(disk.getItem('atc-look'),'1-hg_petr-hg_petr');
  assert.equal(disk.getItem('atc-bag'),'{"water":99}');
  assert.equal(disk.getItem('atc-last-platform'),'2');
  assert.equal(disk.getItem('atc-story-retry'),'1');
}

test('a Přelouč checkpoint keeps midnight across loading and releases the clock exactly once', async () => {
  const store = soloStore(freeSlot());
  const state = stored();
  state.welcome = welcomeState({phase:'station',kuba:{outcome:'delivered'},next:{transfer:'drive'}});
  state.tod = 0;
  assert.ok(store.save(state,20));
  await open({mode:'single',start:null,freeroam:true,realistic:true});
  assert.equal(career.kubaCampaign().next.transfer,'drive');
  assert.equal(career.campaignTime,0);
  setSoloTime(.3);
  career.revealMemoryReturn();
  const restored = automaticTod();
  assert.ok(Math.min(restored,1-restored)<.001);
  setSoloTime(.94);
  career.revealMemoryReturn();
  assert.ok(Math.abs(automaticTod()-.94)<.001);
  assert.ok(career.saveWelcome());
  assert.ok(Math.abs(store.peek().state.tod-.94)<.001);
});

test('7A starts the prologue in Kolín and returns to the exact local welcome checkpoint without starting 7B', async () => {
  const { h,store } = await present('welcome');
  h.player.pos.x = 885.2;
  wallet.setMoney(4381);
  setSoloTime(.78);
  h.loanCar = {kind:'golf4',x:1602,y:222,z:-4235,heading:-1,damage:.33};
  assert.equal(h.past.start(2),false);
  assert.equal(h.past.start(1),true);
  assert.equal(h.past.start(1),false);
  assert.equal(loads,1);
  assert.ok(!location.href.includes('tp='));
  const before = store.peek().state;
  const choice = resumeMemory();
  assert.equal(choice.memory.part,1);
  assert.equal(fatherLook(choice.memory.presentLook),'1-hg_radim-hg_radim');
  assert.equal(fatherLook('1-hg_radim-hg_radim'),'1-hg_petr-hg_petr');
  const father = await open(choice);
  assert.equal(career.activeStory(),'bridge');
  assert.equal(career.isFreePlay(),false);
  assert.deepEqual(father.player.pos,{x:street.x,z:street.z});
  assert.equal(career.heistPending(),false);
  assert.equal(career.ownedVehicle(),null);
  assert.equal(career.autosave('mission'),false);
  assert.equal(career.kubaCampaign(),null);
  assert.equal(career.canDress(),false);
  assert.equal(retry.on,false);
  const platform = career.storyTrip().platform;
  retry.mark();
  assert.notEqual(career.restartStory().platform,platform);
  retry.clear();
  wallet.setMoney(2);
  setSoloTime(.07);
  for (const stage of ['station','coach','arrival','forecourt']) career.checkpointStory(stage);
  assert.equal(loads,1);
  retry.mark();
  career.checkpointStory('done');
  assert.equal(retry.on,false);
  assert.equal(loads,2);
  assert.equal(career.nextPart(),null);
  assert.equal(career.autosave('mission'),false);
  const back = resumeMemory();
  assert.equal(back.welcomeOwner,welcomeKey());
  assert.equal(back.memoryResult,1);
  const life = await open(back);
  assert.equal(wallet.money(),4381);
  assert.equal(career.heistPending(),false);
  assert.equal(career.activeStory(),null);
  assert.equal(career.kubaCampaign().next.past,1);
  assert.equal(career.ownedVehicle().x,before.car.x);
  assert.deepEqual(life.player.pos,{x:885.2,z:114.1});
  assert.ok(Math.abs(automaticTod() - .78) < .001);
  const after = store.peek().state;
  assert.notEqual(before.welcome.revision,after.welcome.revision);
  before.savedAt = after.savedAt;
  before.welcome.revision = after.welcome.revision;
  before.welcome.next.past = 1;
  assert.deepEqual(after,before);
  assert.equal(restoreLoan(life,back.memoryLoan),true);
  assert.equal(life.car.x,1602);
  assert.equal(life.car.damage,.33);
  assert.ok(life.car.unlocked);
  assert.equal(disk.getItem(SAVE_KEY),null);
  clean();
});

test('7B uses the heist start, preserves the roster slot and pays no briefcase money, even on repeat', async () => {
  const original = JSON.stringify({...blank(), prologue:'done', money:310, savedAt:4});
  disk.setItem(SAVE_KEY,original);
  let { h,store } = await present('roster',1);
  assert.equal(h.past.known(),1);
  for (const part of [2,2,1]) {
    assert.ok(h.past.start(part));
    const before = store.peek().state;
    const choice = resumeMemory();
    const father = await open(choice);
    assert.equal(career.canReplay('part1'),false);
    if (part === 2) {
      assert.deepEqual(father.player.pos,{x:start.x,z:start.z});
      assert.equal(career.heistPending(),true);
      assert.equal(career.heistReward(),0);
      assert.match(career.heistRewardNote(),/operaci/);
      assert.equal(career.campaigns().running,'part2');
      career.checkpointStory('done');
      assert.ok(career.heistPending());
      const money = wallet.money();
      retry.mark();
      career.completeHeist();
      assert.equal(retry.on,false);
      assert.equal(wallet.money(),money);
      assert.equal(career.heistPending(),false);
    } else {
      assert.ok(retry.on);
      career.checkpointStory('done');
    }
    const back = resumeMemory();
    assert.equal(back.freeId,freeId);
    assert.equal(back.realistic,false);
    assert.equal(back.freeName,'Iva');
    assert.equal(back.freeLook,stored().look);
    h = await open(back);
    const after = store.peek().state;
    before.welcome.next.past = 2;
    before.savedAt = after.savedAt;
    assert.deepEqual(after,before);
    assert.equal(wallet.money(),8642);
    assert.equal(h.past.known(),1);
    assert.equal(disk.getItem(SAVE_KEY),original);
    clean();
  }
});

test('quit and an interrupted boot return without granting credit or replacing the checkpoint', async () => {
  for (const part of [1,2]) {
    const {h,store} = await present('free',part-1);
    assert.ok(h.past.start(part));
    const before = store.peek().state;
    await open(resumeMemory());
    assert.equal(quitWords(career.campaigns()).label,'Ukončit vzpomínku');
    if (part === 2) assert.equal(career.quitCampaign(),true);
    const back = resumeMemory();
    assert.equal(back.memoryResult,0);
    await open(back);
    assert.deepEqual(store.peek().state,before);
    assert.equal(resumeMemory(),null);
    clean();
  }
});

test('known only peeks at the current account, including corrupt and newer slots', async () => {
  const {h} = await present();
  for (const [raw,expected] of [['{',0],['{"v":99}',0],[JSON.stringify({...blank(),prologue:'done'}),1],
    [JSON.stringify({...blank(),prologue:'done',heist:'done'}),2]]) {
    disk.setItem(SAVE_KEY,raw);
    const before = [...disk.rows];
    assert.equal(h.past.known(),expected);
    assert.deepEqual([...disk.rows],before);
  }
  useSaves(accountSaves({uid:'someone-else'},()=>Promise.resolve(),assert.fail));
  assert.equal(h.past.known(),0);
  assert.equal(h.past.start(1),false);
  assert.equal(loads,0);
});

test('checking a signed-in campaign never sends, removes or quarantines its pending write', async () => {
  const sent = [];
  const account = {uid:'iva',saves:{[SAVE_KEY]:{revision:'abc',state:{...blank(),prologue:'done'}}}};
  useSaves(accountSaves(account,async (_,row) => sent.push(row.slot),assert.fail));
  const key = 'iva:'+SAVE_KEY+':pending';
  const past = memoryHost({}, () => false, () => account);
  assert.equal(past.known(),1);
  for (const [base,expected] of [['abc',2],['stale',1]]) {
    disk.setItem(key,JSON.stringify({base,revision:'next',state:{...blank(),prologue:'done',heist:'done'}}));
    const before = [...disk.rows];
    assert.equal(memoryHost({}, () => false, () => null).known(),0);
    assert.equal(past.known(),expected);
    assert.deepEqual([...disk.rows],before);
    assert.deepEqual(sent,[]);
  }
});

test('invalid starts, unavailable storage and concurrent saves fail closed and show a hint', async () => {
  const { h,store } = await present();
  const fail = part => {
    h.message = null;
    assert.equal(h.past.start(part),false);
    assert.ok(h.message);
    clean();
  };
  fail('1');
  fail(0);
  fail(3);
  career.kubaCampaign().next.story.through = 6;
  fail(1);
  career.kubaCampaign().next.story.through = 7;
  h.game.car = {};
  fail(1);
  h.game.car = null;
  tab.denied = true;
  fail(1);
  tab.denied = false;
  disk.denied = true;
  fail(1);
  disk.denied = false;
  store.save({...stored(),money:19},45);
  fail(1);
  assert.equal(store.peek().state.money,19);
  assert.equal(loads,0);
});

test('completion without space for progress reopens the original character without claiming success', async () => {
  const { h,store } = await present('welcome',1);
  assert.ok(h.past.start(2));
  const before = store.peek().state;
  await open(resumeMemory());
  wallet.setMoney(0);
  career.completeHeist();
  disk.denied = true;
  const back = resumeMemory();
  assert.equal(back.memoryResult,-1);
  assert.deepEqual(store.peek().state,before);
  await open(back);
  assert.equal(wallet.money(),before.money);
  assert.equal(career.kubaCampaign().next.past,1);
  clean();
});

test('a full session store at the end can return through the original history entry', async () => {
  const { h,store } = await present('roster');
  assert.ok(h.past.start(1));
  await open(resumeMemory());
  tab.denied = true;
  career.checkpointStory('done');
  const back = resumeMemory();
  assert.equal(back.memoryResult,1);
  assert.equal(store.peek().state.welcome.next.past,1);
  clean();
});

test('a ticket is scoped to one history entry and never takes over a direct link', async () => {
  const { h,store } = await present('welcome');
  for (const change of [()=>{location.hash='#kampan';},()=>{history.state.kubaMemory='stale';}]) {
    assert.ok(h.past.start(1));
    const before = store.peek().state;
    change();
    assert.equal(resumeMemory(),null);
    assert.deepEqual(store.peek().state,before);
    clean();
    location.hash = '';
  }
});

test('account or revision changed across either reload cannot reopen or overwrite a different save', async () => {
  const { h,store } = await present('roster',1);
  assert.ok(h.past.start(2));
  const before = store.peek().state;
  const other = accountSaves({uid:'other'},()=>Promise.resolve(),assert.fail);
  useSaves(other);
  assert.equal(resumeMemory(),null);
  useSaves(null);
  assert.deepEqual(store.peek().state,before);
  clean();
  assert.ok(h.past.start(2));
  const choice = resumeMemory();
  useSaves(other);
  assert.equal(career.ownsChoice(choice),false);
  useSaves(null);
  await open(choice);
  career.completeHeist();
  store.save({...before,money:321},before.savedAt+100);
  assert.equal(resumeMemory(),null);
  assert.equal(store.peek().state.money,321);
  assert.equal(store.peek().state.welcome.next.past,1);
  clean();
});

test('an authenticated slot receives only its own checkpoint and credit, never a campaign write', async () => {
  const sent = [];
  const original = {...blank(),savedAt:5,prologue:'done',heist:'done',heistPaid:true};
  const account = {uid:'iva',saves:{[SAVE_KEY]:{revision:'abc',state:original}}};
  useSaves(accountSaves(account,
    async (action,row) => sent.push(row.slot),assert.fail));
  const {h,store} = await present('roster',1);
  h.past = memoryHost(h, () => true, () => account);
  assert.equal(h.past.known(),2);
  assert.ok(h.past.start(2));
  await open(resumeMemory());
  career.completeHeist();
  const back = resumeMemory();
  assert.equal(back.freeOwner,'iva:'+freeSlot(freeId));
  await open(back);
  assert.equal(store.peek().state.welcome.next.past,2);
  assert.ok(sent.length && sent.every(slot => slot === freeSlot(freeId)));
  assert.equal(soloStore().peek().state.money,original.money);
  clean();
});

test('the original standalone career can still finish both parts and pay only once', async () => {
  await open({mode:'single',campaign:true,start:null});
  career.checkpointStory('done');
  assert.equal(career.nextPart().id,'part2');
  assert.ok(career.beginPart('part2'));
  const before = wallet.money();
  career.completeHeist();
  assert.equal(wallet.money(),before+250000);
  assert.equal(soloStore().peek().state.heistPaid,true);
  assert.ok(career.beginReplay('part2'));
  career.completeHeist();
  assert.equal(wallet.money(),before+250000);
  assert.equal(loads,0);
});
