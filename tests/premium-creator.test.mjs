import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import { setCatalog } from '../js/characters/cast.js';
import { creatorLook, creatorOptions, decodeLook, encodeLook, loadMyLook, saveMyLook,
  selectLookSlot, withCut } from '../js/characters/appearance.js';
import { neutralFace } from '../js/characters/face-code.js';
import { FREE_PRESETS, availableIdentities, allowedChoice, freeIdentities, starterLook } from '../js/premium/creator/model.js';
import { authorizeCharacterLook } from '../js/premium/creator/authorize.js';
import { bindPremiumAccount, hasPremium, refreshPremium } from '../js/premium/access.js';
import { parse, serialize } from '../js/savegame.js';
import { freeChoice, freeProfiles } from '../js/free-profiles.js';

const assets = new URL('../public/assets/',import.meta.url);
const hg = JSON.parse(readFileSync(new URL('people/hg/manifest.json',assets))).avatars;
const legacy = {id:'m01',sex:'m',kind:'adult'};
const uid = 'p'+'1'.repeat(32);
const base = body => encodeLook({body});
const face = neutralFace();
face[13] = -3;
const edited = encodeLook({body:'hg_owen',face,proportions:[2,-1,3,1]});
const styled = withCut(edited,'wave');

beforeEach(() => setCatalog([legacy,...hg]));

test('eight men for free and the full Premium catalogue, all with complete morph assets', () => {
  const people = freeIdentities();
  assert.deepEqual(people.map(a=>a.id),FREE_PRESETS);
  assert.equal(new Set(FREE_PRESETS).size,8);
  const women = availableIdentities(true).filter(a=>a.sex==='f');
  assert.equal(women[0].id,'hg_kamila');
  assert.equal(women.length,60);
  assert.equal(new Set(availableIdentities(true).map(a=>a.id)).size,120);
  assert.ok(people.every(a=>a.sex==='m'));
  for (const group of [people,women]) {
    for (const key of ['build','tone']) assert.equal(new Set(group.map(a=>a[key])).size,4);
    for (const a of group) {
      for (const file of [a.file,a.detail,a.atlas]) assert.ok(existsSync(new URL('people/'+file,assets)),file);
      assert.ok(existsSync(new URL('creator/morph/'+a.id+'.bin',assets)));
      assert.equal(allowedChoice(base(a.id),null,false),a.sex==='m');
      assert.ok(allowedChoice(base(a.id),null,true));
    }
  }
});

test('partial banks and reordered catalogs never unlock other identities', () => {
  const seeds = Array.from({length:64},(_,i)=>'seed'+i);
  const picks = seeds.map(s=>starterLook(s,false));
  assert.deepEqual(new Set(picks),new Set(freeIdentities().filter(a=>a.sex==='m').map(a=>base(a.id))));
  assert.ok(picks.every(code=>allowedChoice(code,null,false)));
  setCatalog([...hg].reverse());
  assert.deepEqual(seeds.map(s=>starterLook(s,false)),picks);
  setCatalog(hg.filter(a=>['hg_zoey','hg_petra'].includes(a.id)));
  assert.equal(starterLook('u',false),'');
  assert.ok([base('hg_petra'),base('hg_zoey')].includes(starterLook('u',true)));
  assert.equal(allowedChoice(base('hg_owen'),null,false),false);
  setCatalog(hg.filter(a=>a.id==='hg_zoey'));
  assert.equal(starterLook('u',false),'');
  assert.equal(starterLook('u',true),base('hg_zoey'));
});

test('only exact unedited presets and this slot’s original are Free, including after expiry', () => {
  for (const {id,sex} of creatorOptions().identities) {
    assert.equal(allowedChoice(base(id),null,false),FREE_PRESETS.includes(id));
    assert.equal(allowedChoice(base(id),null,true),true);
    assert.equal(allowedChoice(base(id),base(id),false),true);
  }
  for (const value of ['4-frank',base('hg_gwen'),edited,styled,encodeLook({body:'hg_gwen',face}),
    encodeLook({body:'hg_petra',proportions:[1,0,0,0]}),withCut('4-frank','crop')]) {
    assert.equal(creatorLook(value),value);
    assert.equal(allowedChoice(value,null,true),true);
    assert.equal(allowedChoice(value,null,false),false);
    assert.equal(allowedChoice(value,null,'true'),false);
    assert.equal(allowedChoice(value,base('hg_owen'),false),false);
    assert.equal(allowedChoice(value,value,false),true);
  }
  for (const invalid of ['',null,'not-a-look',base('m01'),'1-hg_owen-hg_gwen','6Cmissing']) {
    assert.equal(allowedChoice(invalid,invalid,true),false);
  }
});

test('a formerly retired preset can now be edited with Premium in any slot', async () => {
  const saved = base('hg_zoey');
  const updated = encodeLook({body:'hg_zoey',face});
  assert.equal(allowedChoice(saved,saved,false),true);
  assert.equal(allowedChoice(updated,saved,false),false);
  assert.equal(allowedChoice(updated,null,true),true);
  assert.equal(allowedChoice(updated,base('hg_vera'),true),true);
  assert.equal(allowedChoice(updated,saved,true),true);
  const profile = {uid,character:{look:saved,version:4}};
  const change = {uid,look:updated,version:4};
  const env = {PREMIUM_ACCOUNTS:{getByName:()=>({status:async()=>({
    uid,mode:'test',active:true,plan:'monthly',expiresAt:Date.now()+60000
  })})}};
  assert.equal(await authorizeCharacterLook(env,profile,change),true);
  assert.equal(await authorizeCharacterLook({},profile,change),false);
});

test('profile guard uses only the authenticated entitlement and preserves renames, old looks and barber cuts', async () => {
  const p = {uid,character:{look:styled,version:3}};
  const change = {uid,version:3,look:edited,active:true,premium:true};
  const calls = [];
  let active = true;
  const env = {PREMIUM_ACCOUNTS:{getByName(key) {
    calls.push(key);
    return {status:async id=>({uid:id,mode:'test',active,plan:'monthly',expiresAt:Date.now()+60000})};
  }}};
  for (const look of [base('hg_owen'),styled,edited,withCut(edited,'crop')]) {
    assert.equal(await authorizeCharacterLook(env,p,{...change,look}),true);
  }
  assert.equal(await authorizeCharacterLook(env,{uid,character:{look:base('m01'),version:3}},
    {...change,look:withCut(base('m01'),'wave')}),true);
  for (const diff of [{uid:'another'},{version:2},{look:'4-unknown'},{look:base('m01')}]) {
    assert.equal(await authorizeCharacterLook(env,p,{...change,...diff}),false);
  }
  assert.deepEqual(calls,[]);
  const fresh = {...change,look:'4-frank'};
  assert.equal(await authorizeCharacterLook(env,p,fresh),true);
  assert.deepEqual(calls,[uid]);
  active=false;
  assert.equal(await authorizeCharacterLook(env,p,fresh),false);
  assert.equal(await authorizeCharacterLook({},p,fresh),false);
  assert.equal(await authorizeCharacterLook({},p,{...change,look:styled}),true);
  assert.equal(await authorizeCharacterLook({}, {uid}, {look:styled}),false);
  assert.equal(await authorizeCharacterLook({}, {uid}, {look:base('hg_vera')}),false);
  assert.equal(await authorizeCharacterLook({}, {uid}, {look:base('hg_ben')}),true);
  const old = {uid,character:{look:base('hg_vera'),version:1}};
  assert.ok(await authorizeCharacterLook({},old,{version:1,look:base('hg_vera')}));
  assert.equal(await authorizeCharacterLook({},old,{version:1,look:base('hg_petra')}),false);
});

test('expired edits remain playable with the exact code, inventory, progress and scoped slot', async t => {
  const disk = new Map();
  globalThis.localStorage = {get length(){return disk.size;},key:i=>[...disk.keys()][i],
    getItem:k=>disk.get(k)??null,setItem:(k,v)=>disk.set(k,v),removeItem:k=>disk.delete(k)};
  t.after(()=>{delete globalThis.localStorage;});
  register(new URL('./three-alias.mjs',import.meta.url));
  const {commitLook,myLook} = await import('../js/characters/creator.js');
  const before = serialize({v:3,freeCharacter:{name:'Klára',realistic:true,bag:{voda:2}},
    pos:{x:50,z:-132,h:.6},money:7854,played:401,look:styled});
  disk.set('atc-save-free',before);
  let active=true;
  const fetch=globalThis.fetch;
  globalThis.fetch=async()=>Response.json({uid,active,mode:'test',plan:'monthly',serverTime:Date.now(),expiresAt:Date.now()+60000});
  t.after(async()=>{globalThis.fetch=fetch;await bindPremiumAccount(null);});
  await bindPremiumAccount(uid,true);
  selectLookSlot(false,'',key=>'A:'+key);
  assert.equal(commitLook(styled),styled);
  active=false;
  await refreshPremium();
  assert.equal(hasPremium(),false);
  assert.equal(commitLook('4-frank'),'');
  assert.equal(commitLook(edited),'');
  assert.equal(myLook(),styled);
  assert.equal(commitLook(styled),styled);
  selectLookSlot(false,'',key=>'B:'+key);
  assert.equal(commitLook(styled),'');
  assert.equal(loadMyLook(),'');
  assert.equal(commitLook(base('hg_gwen')),'');
  assert.equal(commitLook(base('hg_ben')),base('hg_ben'));
  selectLookSlot(false,'',key=>'A:'+key);
  assert.equal(loadMyLook(),styled);
  const profile=freeProfiles().profiles[0];
  assert.equal(freeChoice(profile,base('hg_gwen'),'resume').freeLook,styled);
  assert.equal(profile.state.money,7854);
  assert.equal(profile.state.freeCharacter.bag.voda,2);
  assert.deepEqual(profile.state,parse(before).state);
  assert.equal(disk.get('atc-save-free'),before);
  assert.deepEqual(decodeLook(profile.code).proportions,[2,-1,3,1]);
  saveMyLook('');
});

test('v7 measurements round-trip at packet limits and survive a haircut',()=>{
  for (const [age,cm,kg,bust,seat] of [[15,140,45,0,0],[60,200,150,3,3],[18,177,71,-3,2],[36,187,94,0,0]]) {
    const size={age,cm,kg,bust,seat};
    const face=neutralFace().map((_,i)=>i%7-3);
    const code=encodeLook({body:'hg_kamila',size,face});
    assert.deepEqual(decodeLook(code).size,size);
    assert.deepEqual(decodeLook(code).face,face);
    assert.equal(creatorLook(code),code);
    assert.equal(allowedChoice(code,null,false),false);
    assert.equal(withCut(withCut(code,'wave'),''),code);
    const big=encodeLook({body:'hg_abcdefghi',face:face.map(()=>3),size,cut:'bob'});
    assert.equal(big.length,39);
    assert.deepEqual(decodeLook(big).size,size);
    assert.equal(decodeLook(big.slice(0,-4)+'____'),null);
  }
  for (const invalid of [{age:14},{age:61},{age:17,seat:1},{age:16,bust:-1},{kg:151},{cm:201},{cm:139},{seat:4}]) {
    assert.equal(encodeLook({body:'hg_kamila',size:{age:20,cm:160,kg:65,...invalid}}),'');
  }
  assert.equal(creatorLook(encodeLook({body:'hg_owen',size:{age:29,cm:160,kg:65,seat:1}})),null);
});
