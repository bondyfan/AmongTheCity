import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { garments, layers, ownedOutfit, readCloset, readWardrobe, togglePiece, validOutfit } from '../js/characters/clothes.js';
import { decodeLook, encodeLook, validLook, withCut } from '../js/characters/appearance.js';
import { coldRate } from '../js/characters/cold.js';
import { setCatalog } from '../js/characters/cast.js';
import { parse, serialize, blank } from '../js/savegame.js';
import { hasCut, editions, monthEdition } from '../js/premium/style/catalog.js';
import { commitStyle, firstEmpty, styleChange } from '../js/premium/style/model.js';
import { install, styleSession } from '../js/premium/style/install.js';
import { authorizeStyleLook, authorizeWardrobe, allowedStylePacket } from '../js/premium/style/authorize.js';

const change = (c, a, premium, now) => commitStyle(c, styleChange(c, a, premium, now), () => true);
const jan = Date.UTC(2026, 11, 31, 23);
const uid = 'p' + 'a'.repeat(32);
const env = { PREMIUM_ACCOUNTS: { getByName: id => ({
  status: async () => ({ uid:id, mode:'test', active:true, expiresAt:Date.now()+60000, plan:'monthly' }),
}) } };

test('all eleven retail garments, both economies and legacy looks survive migration', () => {
  const old = { paid:{owned:2047, worn:8+128+512}, free:{owned:1, worn:1} };
  const save = parse(JSON.stringify({v:3,look:'2-m01-m03-wave',wardrobe:old, money:105})).state;
  assert.deepEqual(save.wardrobe, old);
  assert.equal(garments.length, 11);
  const c = save.wardrobe.paid;
  assert.ok(change(c,{kind:'save',id:0,name:'Do práce'},false));
  const next = parse(serialize(save)).state;
  assert.equal(next.look, '2-m01-m03-wave');
  assert.equal(next.money, 105);
  assert.deepEqual(next.wardrobe.free, old.free);
  assert.deepEqual(next.wardrobe.paid.outfits, [{name:'Do práce',worn:648}]);
  assert.deepEqual(readWardrobe(next.wardrobe), next.wardrobe);
});

test('Prague month rollover, limited releases, twelve different wearable pairs and no winter bonus', () => {
  assert.equal(monthEdition(jan-1).id,12);
  assert.equal(monthEdition(jan).id,1);
  assert.equal(monthEdition(Date.UTC(2027,5,30,22)).id,7);
  const c = readCloset({owned:2047,worn:128+512+1024+64+1});
  for (const e of editions) {
    const date = Date.UTC(2027,e.id-1,15);
    const claim = {kind:'claim',id:e.id};
    assert.equal(change(c,claim,false,date),false);
    assert.equal(change(c,claim,'true',date),false);
    assert.equal(change(c,claim,true,Date.UTC(2027,e.id,15)),false);
    assert.equal(change(c,{kind:'set',id:e.id},true,date),false);
    assert.ok(change(c,claim,true,date));
    assert.equal(change(c,claim,true,date),false);
    assert.ok(change(c,{kind:'set',id:e.id},false,date));
    assert.equal(c.worn, e.worn+128+512+1024);
    assert.equal(coldRate(c.worn), coldRate(128+512+1024+8+1));
    assert.equal(coldRate(e.worn), coldRate(8+1));
    assert.equal(layers(c.worn).tee,e.tee);
    assert.equal(layers(c.worn).legs,e.legs);
  }
  assert.equal(new Set(editions.map(e=>e.tee.color)).size,12);
  assert.equal(new Set(editions.map(e=>e.legs.color)).size,12);
  assert.equal(c.collections,4095);
  assert.equal(c.owned,2047);
});

test('expired player mixes editions, regular clothing, travel and restores saved clothing', () => {
  const c = {owned:2047,collections:3,worn:editions[0].worn};
  assert.ok(change(c,{kind:'piece',id:2,slot:0},false));
  assert.equal(layers(c.worn).tee,editions[1].tee);
  assert.equal(layers(c.worn).legs,editions[0].legs);
  const mixed = c.worn;
  const save = {kind:'save',id:0,name:'Mix'};
  assert.ok(change(c,save,false));
  assert.equal(change(c,{kind:'piece',id:3,slot:0},false),false);
  c.worn = togglePiece(c.worn,garments[0]);
  assert.equal(layers(c.worn).tee,garments[0]);
  assert.equal(layers(c.worn).legs,editions[0].legs);
  c.worn = togglePiece(c.worn,garments[6]);
  assert.equal(c.worn,65);
  const carried = readWardrobe({free:c});
  const restored = parse(serialize({...blank(),wardrobe:carried})).state.wardrobe.free;
  assert.ok(change(restored,{kind:'wear',id:0},false));
  assert.equal(restored.worn,mixed);
  assert.equal(ownedOutfit({owned:0,collections:1},mixed),editions[0].worn & (15 << 16));
});

test('free and premium capacity, archive after expiry, explicit overwrite and renewal', () => {
  const c = readCloset({owned:2047,worn:1});
  for (let id=0;id<20;id++) {
    const action = {kind:'save',id,name:'Město '+id};
    assert.equal(firstEmpty(c,true),id);
    if (id>=2) assert.equal(change(c,action,false),false);
    assert.ok(change(c,action,id>=2));
    assert.equal(change(c,action,true),false);
  }
  assert.equal(firstEmpty(c,true),-1);
  assert.equal(change(c,{kind:'save',id:20,name:'21'},true),false);
  c.worn = 2;
  for (const kind of ['delete','save']) assert.equal(change(c,{kind,id:19,name:'x',replace:true},false),false);
  assert.ok(change(c,{kind:'wear',id:19},false));
  assert.equal(c.worn,1);
  assert.ok(change(c,{kind:'save',id:0,name:'Nové',replace:true},false));
  assert.equal(c.outfits[19].name,'Město 19');
  assert.ok(change(c,{kind:'delete',id:0},false));
  assert.equal(firstEmpty(c,false),0);
  assert.ok(change(c,{kind:'save',id:19,name:'Znovu',replace:true},true));
  assert.equal(c.outfits[19].name,'Znovu');
  assert.deepEqual(readCloset(c),c);
});

test('denied or throwing saves roll back, malformed slots cannot grant items', () => {
  const c = {owned:1,worn:1};
  for (const save of [()=>false,()=>{throw Error('quota');}]) {
    for (const patch of [{worn:0},{salon:3},{collections:1},{outfits:[{name:'a',worn:1}]}]) {
      assert.equal(commitStyle(c,patch,save),false);
      assert.deepEqual(c,{owned:1,worn:1});
    }
  }
  for (const n of [2048,13<<12,14<<16,editions[0].worn|8,editions[1].worn|1,2**32+1]) assert.equal(validOutfit(n),0);
  const bad = readCloset({...c,collections:-1,salon:4,outfits:[{worn:1,name:'OK'},{name:'x',worn:2},{name:'x',worn:editions[0].worn}]});
  assert.deepEqual(bad.outfits,[{name:'OK',worn:1},null,null]);
  assert.ok(!bad.salon && !bad.collections);
  assert.equal(change(c,{kind:'save',id:-1,name:'x'},true),false);
});

test('COCO preserves HG edits and legacy haircuts and lifetime rights', () => {
  setCatalog(JSON.parse(readFileSync(new URL('../public/assets/people/hg/manifest.json',import.meta.url))).avatars);
  const base = encodeLook({body:'hg_owen',preset:'frank',face:Array(50).fill(1),proportions:[1,-1,2,-2]});
  const c = readCloset();
  for (const cut of ['','crop','crest','wave']) assert.equal(hasCut(c,cut),true);
  for (const cut of ['quiff','bob']) {
    assert.equal(hasCut(c,cut),false);
    assert.equal(change(c,{kind:'cut',id:cut},false),false);
    assert.ok(change(c,{kind:'cut',id:cut},true));
    assert.equal(hasCut(readCloset(c),cut),true);
    const code = withCut(base,cut);
    assert.equal(validLook(code),code);
    assert.deepEqual(decodeLook(code),{...decodeLook(base),cut});
    assert.equal(withCut(code,''),base);
    assert.ok(code.length<40);
  }
});

test('server guard uses stored ownership and authenticated entitlement, even after expiry',async()=>{
  setCatalog(JSON.parse(readFileSync(new URL('../public/assets/people/hg/manifest.json',import.meta.url))).avatars);
  const profile = {uid,character:{version:1,look:encodeLook({body:'hg_owen'})}};
  const request = {version:1,look:withCut(profile.character.look,'bob'),premium:true};
  assert.equal(await authorizeStyleLook({},profile,request),null);
  assert.equal(await authorizeStyleLook(env,profile,{...request,version:2}),null);
  const salon = await authorizeStyleLook(env,profile,request);
  assert.equal(salon,2);
  assert.equal(await authorizeStyleLook({},{...profile,salon},request),2);
  assert.equal(await authorizeStyleLook({},profile,{...request,look:withCut(profile.character.look,'wave')}),0);
  const e = monthEdition(), c = {salon,collections:e.flag,worn:e.worn};
  const proposed = {paid:c};
  assert.equal(await authorizeWardrobe({},uid,{},proposed),false);
  assert.ok(await authorizeWardrobe(env,uid,{},proposed));
  assert.equal(await authorizeWardrobe(env,uid,{}, {paid:{collections:4095}}),false);
  assert.ok(await authorizeWardrobe({},uid,proposed,proposed));
  assert.equal(await authorizeWardrobe({},uid,proposed,{}),false);
  assert.equal(await authorizeWardrobe({},uid,{}, {free:{outfits:[null,null,{name:'a',worn:0}]}}),false);
  assert.equal(allowedStylePacket({salon},e.worn,'bob'),false);
  assert.ok(allowedStylePacket(c,e.worn,'bob'));
  assert.equal(allowedStylePacket(c,e.worn,'quiff'),false);
  assert.equal(allowedStylePacket(c,0,'bogus'),false);
  assert.equal(allowedStylePacket(c,128,'wave'),false);
  assert.ok(allowedStylePacket({...c,owned:128},128,'wave'));
});

test('a replaced or logged-out world cannot grant a new item', () => {
  const player = {};
  const old = install({player,profileKey:()=> 'first'});
  const controller = new AbortController();
  let key = 'second';
  const ctx = {player,profileKey:()=>key,signal:controller.signal};
  const current = install(ctx);
  old.dispose();
  assert.equal(styleSession(player),ctx);
  key = null;
  assert.equal(styleSession(player),null);
  key = 'second';
  controller.abort();
  assert.equal(styleSession(player),null);
  current.dispose();
  assert.equal(styleSession(player),null);
});
