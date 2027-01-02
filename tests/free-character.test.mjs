import { beforeEach, test } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { accountSaves, useSaves, soloKey } from '../js/account-saves.js';
import { _setRegionForTest } from '../js/regions.js';
import { blank, browserStore, FREE_SAVE_KEY, SAVE_KEY, welcomeState } from '../js/savegame.js';
import { welcomeKey, welcomeStore } from '../js/welcome/return.js';
import { createFreeCharacter, freeChoice, freeProfiles, nameFreeProfile } from '../js/free-profiles.js';
import { preparePardubice, fetchCityData } from '../js/free-preload.js';
import { FREE_LOOK_KEY, LOOK_KEY, loadMyLook } from '../js/characters/appearance.js';
import { setCatalog } from '../js/characters/cast.js';
import { SPAWN } from '../js/config.js';

const old = { v:3, freeCharacter:{name:"Eva Nová",realistic:true}, pos:{x:-95668,z:-6192,h:1}, savedAt:5000, money:7843, look:'1-f01-f01' };
const edited = '2-m01-m01-wave';
const hg = '1-hg_owen-hg_owen';
let disk;
beforeEach(() => {
  useSaves(null);
  _setRegionForTest('cz');
  disk = new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    get length(){return disk.size;}, key:i=>[...disk.keys()][i],
    getItem:k => disk.get(k) ?? null, setItem:(k,v) => disk.set(k,v), removeItem:k => disk.delete(k),
  }});
  setCatalog([{id:'m01',sex:'m',kind:'adult'},{id:'f01',sex:'f',kind:'adult'},
    {id:'hg_owen',sex:'m',kind:'adult',hg:true,creator:true}]);
});

test('first play requires a custom name and a complete creator look before reserving a new ID', () => {
  assert.deepEqual(freeProfiles(),{profiles:[],blocked:false});
  for (const name of ['', '  ', '<b>X</b>', 'A\nB','A\u202eB','a'.repeat(33),null]) {
    assert.equal(createFreeCharacter(name,hg,true,''),null);
  }
  for (const code of [edited,old.look,'']) assert.equal(createFreeCharacter('Test',code,true,''),null);
  assert.equal(disk.size,0);
  const choice = createFreeCharacter('  Jiří   Vlk  ',hg,false,'');
  assert.equal(choice.realistic,false);
  assert.equal(choice.freeOpening,'start');
  assert.equal(choice.start,'pardubice');
  assert.equal(choice.freeName,'Jiří Vlk');
  assert.equal(choice.freeOwner,'atc-save-free-p-'+choice.freeId);
  assert.equal(freeProfiles().profiles[0].name,choice.freeName);
  assert.equal(createFreeCharacter('Jiří Vlk',hg,true,''),null);
  assert.equal(createFreeCharacter('Jan Vlk','4-frank',true,''),null);
  assert.equal(createFreeCharacter('Jan Vlk',hg,true,'').freeName,'Jan Vlk');
  assert.equal(freeProfiles().profiles.length,2);
  assert.ok(!disk.has(FREE_SAVE_KEY) && !disk.has(welcomeKey()));
});

test('reopening a new character after an interrupted load still starts the film', () => {
  for (const realistic of [true,false]) {
    const first = createFreeCharacter('Test ' + Number(realistic),hg,realistic,'');
    const profile = freeProfiles().profiles.find(p => p.freeId === first.freeId);
    assert.ok(profile.state.freeCharacter.initial && !profile.resume);
    assert.equal(freeChoice(profile,hg,'resume'),null);
    const retry = freeChoice(profile,hg,'start',realistic);
    assert.equal(retry.freeOpening,'start');
    assert.equal(retry.freeId,first.freeId);
    assert.equal(retry.realistic,realistic);
  }
});

test('old saves without a height, standalone looks and v1 migration stay selectable', () => {
  disk.set(LOOK_KEY,old.look);
  assert.equal(freeProfiles().profiles.length,0);
  disk.set(FREE_LOOK_KEY,edited);
  const solo = freeProfiles().profiles[0];
  assert.ok(!solo.saved && !solo.resume && !solo.local);
  assert.equal(nameFreeProfile(solo,'Žofie').code,edited);
  assert.equal(disk.get(LOOK_KEY),old.look);
  disk.set(FREE_SAVE_KEY,JSON.stringify(old));
  const before = [...disk];
  const saved = freeProfiles().profiles[0];
  assert.ok(saved.resume && !saved.local);
  assert.equal(saved.code,edited);
  assert.equal(freeChoice(saved,edited,'resume').start,null);
  assert.equal(freeChoice(saved,edited,'start'),null);
  assert.deepEqual([...disk],before);
});

test('invalid positions do not offer resume, unreadable data is never cleared', () => {
  for (const pos of [null,{x:null,z:2},{x:0,z:1e10},{x:0,z:2,rg:'unknown'}]) {
    disk.set(FREE_SAVE_KEY,JSON.stringify({...old,pos}));
    const saved = freeProfiles().profiles[0];
    assert.equal(saved.resume,false);
    assert.equal(freeChoice(saved,edited,'start').start,'pardubice');
  }
  disk.set(welcomeKey(),JSON.stringify(old));
  disk.set(FREE_SAVE_KEY,'{"v":99}');
  const before = [...disk];
  assert.deepEqual(freeProfiles(),{profiles:[],blocked:true});
  assert.deepEqual([...disk],before);
});

test('stale tab, owner switch and a fictional account never mutate other slots', () => {
  disk.set(FREE_SAVE_KEY,JSON.stringify(old));
  const guest = freeProfiles().profiles[0];
  browserStore(FREE_SAVE_KEY).save({...old,pos:{x:1,z:2}},5001);
  assert.equal(freeChoice(guest,edited,'resume'),null);
  const writes = [];
  const fake = accountSaves({uid:'test-player',saves:{[FREE_SAVE_KEY]:{revision:'rev',state:old}}},
    async (...args)=>writes.push(args),assert.fail);
  useSaves(fake);
  assert.equal(freeChoice(guest,edited,'restart'),null);
  const account = freeProfiles().profiles[0];
  assert.equal(account.key,soloKey(FREE_SAVE_KEY));
  assert.equal(freeChoice(account,edited,'resume').freeOwner,'test-player:'+FREE_SAVE_KEY);
  useSaves(null);
  assert.equal(freeChoice(account,edited,'restart'),null);
  assert.deepEqual(writes,[]);
  assert.equal(browserStore(FREE_SAVE_KEY).load().state.pos.x,1);
});

test('a same-profile change in another tab cannot approve a stale restart', () => {
  welcomeStore().save({...old,welcome:welcomeState({phase:'life'})});
  const first = freeProfiles().profiles[0];
  assert.ok(first.local && first.resume);
  welcomeStore().save({...first.state,money:12999});
  assert.equal(freeChoice(first,edited,'restart'),null);
  assert.equal(welcomeStore().peek().state.money,12999);
});

test('a saved haircut and a guest profile do not leak across account keys', () => {
  const fake = accountSaves({uid:'second',saves:{}},assert.fail,assert.fail);
  disk.set(FREE_LOOK_KEY,edited);
  disk.set('second:'+LOOK_KEY,edited);
  useSaves(fake);
  assert.ok(freeProfiles().profiles.every(p=>!p.code));
  disk.set(soloKey(FREE_LOOK_KEY),old.look);
  assert.equal(freeProfiles().profiles[0].code,old.look);
  useSaves(null);
  assert.equal(freeProfiles().profiles[0].code,edited);
});

test('real career resumes old coordinates and restarts only the confirmed profile at the station', async t => {
  register(new URL('./three-alias.mjs',import.meta.url));
  t.mock.timers.enable({apis:['setTimeout']});
  const dom = new Proxy(function(){},{
    get:(_,key)=>key===Symbol.toPrimitive?()=>'':key===Symbol.iterator?function*(){}:
      key==='length'?0:key==='hidden'?true:dom,
    set:()=>true,apply:()=>dom,construct:()=>dom,
  });
  globalThis.document=globalThis.window=dom;
  const career = await import('../js/career.js?free-character');
  for (const key of [SAVE_KEY,FREE_SAVE_KEY]) disk.set(key,JSON.stringify(old));
  welcomeStore().save({...blank(),freeCharacter:{name:'Marek'},look:old.look,pos:{x:37,z:-116,h:1},welcome:welcomeState({phase:'life'})});
  const saved = [SAVE_KEY,FREE_SAVE_KEY,welcomeKey()].map(key => disk.get(key));
  const [welcome,free] = freeProfiles().profiles;
  career.choose(freeChoice(free,old.look,'resume'));
  assert.equal(career.startPoint().x,old.pos.x);
  const player = {pos:{}};
  await career.spawn(player,{});
  assert.deepEqual(player.pos,{x:old.pos.x,z:old.pos.z});
  assert.equal(player.heading,old.pos.h);
  career.choose(freeChoice(welcome,edited,'resume'));
  assert.equal(career.startPoint().x,37);
  assert.equal(loadMyLook(),old.look);
  const restored = freeProfiles().profiles[0];
  career.choose(freeChoice(restored,edited,'restart'));
  assert.equal(career.startPoint().x,SPAWN.x);
  assert.equal(career.welcome().phase,'film');
  assert.equal(career.welcome().revision,welcome.state.welcome.revision);
  assert.equal(career.debug.state.money,blank().money);
  const ordinary = freeProfiles().profiles[1];
  career.choose(freeChoice(ordinary,edited,'restart'));
  assert.equal(career.startPoint().z,SPAWN.z);
  assert.equal(career.freeOpening(),'start');
  assert.equal(loadMyLook(),old.look);
  assert.deepEqual([SAVE_KEY,FREE_SAVE_KEY,welcomeKey()].map(key=>disk.get(key)),saved);
  assert.equal(career.debug.state.pos,null);
  const host={game:{mode:'play'},input:{onKey(){}},parked:[],parkedFleet:[],world:{city:{pois:[],paved:[]}},
    player:{pos:{x:SPAWN.x,z:SPAWN.z},heading:1,y:220,grounded:true}};
  career.attach(host);
  career.update(.02);
  assert.equal(career.saveFreeOpening(),true);
  assert.equal(career.saveFreeOpening(),false);
  const restarted = browserStore(FREE_SAVE_KEY).peek().state;
  assert.equal(restarted.money,blank().money);
  assert.equal(restarted.look,old.look);
  assert.equal(disk.get(SAVE_KEY),saved[0]);
  assert.equal(disk.get(welcomeKey()),saved[2]);
});

test('station data is reused once, cancelled or failed downloads fall back to normal boot', async t => {
  const manifest = 'data/regions/cz/manifest.json', file = 'data/regions/cz/tiles/0_-1.atc';
  const calls = [];
  t.mock.method(globalThis,'fetch',async (url,options) => {
    calls.push([url,options]);
    return url === manifest ? Response.json({tile:4800,tiles:[{tx:0,tz:-1,f:file}]}) : new Response('station');
  });
  const finish = preparePardubice();
  await new Promise(resolve => setTimeout(resolve,30));
  assert.deepEqual(calls.map(c=>c[0]),[manifest,file]);
  assert.ok(calls.every(c=>c[1].priority==='low'));
  finish(true);
  assert.equal((await (await fetchCityData(manifest)).json()).tile,4800);
  assert.equal(await (await fetchCityData(file)).text(),'station');
  assert.equal(calls.length,2);
  preparePardubice()(false);
  assert.ok(calls[2][1].signal.aborted);
  await fetchCityData(manifest);
  assert.equal(calls.at(-1)[1],undefined);
  globalThis.fetch.mock.mockImplementationOnce(async () => { throw Error('offline'); });
  const stop = preparePardubice();
  await fetchCityData(manifest);
  assert.equal(calls.at(-1)[1],undefined);
  stop(false);
});
