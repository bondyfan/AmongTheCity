import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { accountSaves, guestCopies, soloStore, useSaves } from '../js/account-saves.js';
import { blank, FREE_SAVE_KEY, SAVE_KEY } from '../js/savegame.js';
import { accountProxy } from '../server-city/account-proxy.js';
import { account, request, restoreAccount } from '../js/account.js';
import { deleteFreeProfile, freeNameConflict, freeProfiles } from '../js/free-profiles.js';

const disk = new Map();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:k => disk.get(k) ?? null, setItem:(k,v) => disk.set(k,v), removeItem:k => disk.delete(k),
}});
afterEach(() => { useSaves(null); disk.clear(); });
const tick = () => new Promise(resolve => setImmediate(resolve));
const login = (uid, send, saves={}, warn=()=>{}) => {
  const account = accountSaves({uid,saves},send,warn);
  useSaves(account);
  return account;
};

test('guest progress is copied only on request, never to another account automatically',async()=>{
  soloStore().save({...blank(),money:8123},500);
  const sent=[];
  login('a',async (_,row)=>sent.push(row));
  assert.equal(soloStore().has(),false);
  assert.equal(guestCopies()[0].copy(),true);
  assert.equal(guestCopies().length,0);
  assert.equal(sent[0].state.money,8123);
  assert.equal(sent[0].state.savedAt,500);
  await tick();
  const old=soloStore();
  login('b',async()=>assert.fail());
  assert.equal(old.save(blank()),false);
  assert.equal(soloStore().has(),false);
  useSaves(null);
  assert.equal(soloStore().summary().money,8123);
});

test('a later checkpoint queues behind the first, reset keeps a revision',async()=>{
  const writes=[];
  login('a',(_,row)=>new Promise(resolve=>writes.push({row,resolve})));
  const s=soloStore(FREE_SAVE_KEY);
  s.save(blank(),1);
  s.save({...blank(),money:3012},2);
  assert.equal(writes.length,1);
  writes[0].resolve(); await tick();
  assert.equal(writes[1].row.base,writes[0].row.revision);
  assert.equal(writes[1].row.state.money,3012);
  s.clear();
  writes[1].resolve(); await tick();
  assert.equal(writes[2].row.state,null);
  assert.equal(writes[2].row.base,writes[1].row.revision);
  writes[2].resolve(); await tick();
  assert.equal(disk.size,0);
});

test('failed save retries only for the owner and never overwrites a newer remote save',async()=>{
  const warnings=[], sent=[];
  const fail=async()=>{throw Error('offline');};
  login('a',fail,{},m=>warnings.push(m));
  soloStore().save({...blank(),money:4299});
  await tick();
  assert.equal(warnings.length,1);
  login('b',async(_,r)=>sent.push(r));
  assert.equal(soloStore().has(),false);
  login('a',fail);
  assert.equal(soloStore().summary().money,4299);
  await tick();
  login('a',async(_,r)=>sent.push(r),{[SAVE_KEY]:{revision:'newer',state:{...blank(),money:7191}}},m=>warnings.push(m));
  assert.equal(soloStore().summary().money,7191);
  assert.equal(warnings.length,2);
  assert.equal(sent.length,0);
  assert.equal(JSON.parse(disk.get('a:atc-save:pending:conflict')).state.money,4299);
});

test('a late profile cannot restore a deleted name or override a newer snapshot for the same owner',async t=>{
  const uid='A', slot=FREE_SAVE_KEY;
  const saved={revision:'first',state:{...blank(),savedAt:1,freeCharacter:{name:'Frank',realistic:true}}};
  const replies=[];
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    if (path==='/account/logout') return Response.json({});
    if (path==='/account/profile') return new Promise(resolve=>replies.push(data=>resolve(Response.json({uid,...data}))));
    if (path==='/account/save') return Response.json({revision:JSON.parse(options.body).revision});
    if (path==='/account/character') return Response.json({character:null});
    assert.fail(path);
  });
  t.after(()=>request('logout'));
  const start=restoreAccount();
  replies.shift()({saves:{[slot]:saved}});
  await start;
  const late=request('profile');
  assert.ok(await deleteFreeProfile(freeProfiles().profiles[0]));
  assert.ok(disk.has('atc-character-change'));
  replies.shift()({saves:{[slot]:saved}});
  await late;
  assert.equal(freeNameConflict('Frank'),null);
  const older=restoreAccount(), newer=restoreAccount(true);
  replies.pop()({saves:{[slot]:{revision:'gone',state:null}},character:{name:'Frank',version:1}});
  await newer;
  replies.shift()({saves:{[slot]:saved},character:null});
  await older;
  assert.equal(account().character.name,'Frank');
  assert.equal(freeNameConflict('Frank'),null);
  const stale=request('profile');
  await request('character',{remove:true,version:1});
  replies.shift()({character:{name:'Frank',version:1}});
  await stale;
  assert.equal(account().character,null);
  assert.equal(freeNameConflict('Frank'),null);
  const added=restoreAccount();
  replies.shift()({saves:{[slot]:saved}});
  await added;
  assert.equal(freeNameConflict('Frank'),'solo');
  const removed=restoreAccount();
  replies.shift()({saves:{[slot]:{revision:'removed',state:null}}});
  await removed;
  assert.equal(freeNameConflict('Frank'),null);
});

test('name conflicts report the actual mode supplied by the account service',async t=>{
  for (const [action,mode,pattern] of [['save','solo',/volné hře/],['character',undefined,/jiná postava/]]) {
    const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({error:'name_taken',mode},{status:409}));
    await assert.rejects(request(action,{name:'Frank'}),{status:409,code:'name_taken',mode,message:pattern});
    fetch.mock.restore();
  }
});

test('the Pages account route refuses cross-origin requests and treats an empty browser as a guest',async()=>{
  const origin='https://game.example';
  const ask=(action,from=origin)=>accountProxy(new Request(origin+'/account/'+action,{
    method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:'{}',
  }),action,'');
  assert.equal((await ask('profile','https://other.example')).status,403);
  assert.equal((await ask('join')).status,401);
  assert.deepEqual(await (await ask('profile')).json(),{});
});

test('Pages calls the bound Worker and returns its game session only as a cookie',async()=>{
  const { onRequestPost } = await import('../functions/account/[action].js');
  const origin='https://game.example';
  const session='a'.repeat(64)+'.'+'b'.repeat(32);
  const request = new Request(origin+'/account/login',{ method:'POST',body:'{}',
    headers:{Origin:origin,Authorization:'Bearer example','Content-Type':'application/json'} });
  let calls=0;
  const response = await onRequestPost({request,params:{action:'login'},env:{GAME_ACCOUNTS:{
    async fetch(req) {
      calls++;
      assert.equal(new URL(req.url).pathname,'/account/login');
      assert.equal(req.headers.get('Authorization'),'Bearer example');
      assert.equal(req.headers.get('Cookie'),null);
      return Response.json({uid:'a',session});
    },
  }}});
  assert.equal(calls,1);
  assert.deepEqual(await response.json(),{uid:'a'});
  assert.match(response.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict/);
});

test('Pages relays only a recognized name conflict mode and never another account',async()=>{
  const {onRequestPost}=await import('../functions/account/[action].js');
  const origin='https://game.example', token='a'.repeat(64)+'.'+'b'.repeat(32);
  for (const [action,mode] of [['save','solo'],['save','multiplayer'],['character','solo'],['character',undefined]]) {
    const request=new Request(origin+'/account/'+action,{method:'POST',body:'{}',
      headers:{Origin:origin,Cookie:'__Secure-atc='+token,'Content-Type':'application/json'}});
    const response=await onRequestPost({request,params:{action},env:{GAME_ACCOUNTS:{
      fetch:async()=>Response.json({error:'name_taken',mode,uid:'private'},{status:409}),
    }}});
    assert.equal(response.status,409);
    assert.deepEqual(await response.json(),{error:'name_taken',
      ...(action==='save' && mode==='solo' && {mode})});
  }
});
