import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { setCatalog } from '../js/characters/cast.js';
import { decodeLook, encodeLook, validLook, sanitizeLook, withCut, lookOf, setLookFor,
  cuts, loadMyLook, saveMyLook, selectLookSlot } from '../js/characters/appearance.js';
import { seatKey } from '../js/characters/seatrows.js';
import { parse, serialize } from '../js/savegame.js';
import { Room } from '../server-city/room.js';

const manifest = JSON.parse(readFileSync(new URL('../public/assets/people/manifest.json',import.meta.url)));
manifest.avatars.push(...JSON.parse(readFileSync(new URL('../public/assets/people/hg/manifest.json',import.meta.url))).avatars);
setCatalog(manifest.avatars);

test('all playable faces keep their identity, even with no separate hair mesh', () => {
  for (const a of manifest.avatars.filter(a=>a.kind==='adult' && a.creator!==false && a.head!==false)) {
    const original = encodeLook({body:a.id});
    for (const cut of Object.keys(cuts)) {
      const styled = withCut(original,cut);
      if (a.hg && a.creator !== true) {
        assert.equal(validLook(styled),null);
        continue;
      }
      assert.equal(validLook(styled),styled);
      assert.deepEqual(decodeLook(styled),{body:a.id,head:a.id,cut});
      assert.equal(withCut(styled,''),original);
    }
  }
  for (const bad of ['2-m01-m01', '2-m01-m01-evil','2-m01-m01-toString','1-m01-m01-wave','2-m01-m01-crop-','2-m01-m01-__proto__',
    '6Zowen','6C','6Hhg_owen','6Wm01','6CF-','6Wgwen-'+'b'.repeat(25),'6HF-'+'_'.repeat(27)]) {
    assert.equal(sanitizeLook(bad),'');
  }
  assert.equal(encodeLook({body:'m01',cut:[]}), '');
});

test('legacy saves and mixed heads survive a wardrobe change and repeated cut', () => {
  const prior = parse(JSON.stringify({v:3,look:'1-m01-m03',money:7252,played:1305,prologue:'done',
    pos:{x:930,z:-520,h:0},wardrobe:{free:{owned:513,worn:512}}})).state;
  const look = withCut(prior.look,'wave');
  const next = parse(serialize({...prior,look,point:'haircut'})).state;
  assert.deepEqual(next,{...prior,look:'2-m01-m03-wave',point:'haircut'});
  const dressed = parse(serialize({...next,wardrobe:{free:{owned:513,worn:1}},point:'clothing'})).state;
  assert.equal(dressed.look,look);
  assert.equal(withCut(dressed.look,'crop'),'2-m01-m03-crop');
  assert.equal(seatKey({human:true,avatar:{id:'m03'},headAvatar:{id:'m01'},worn:1,cut:'wave'}),'m03+m01:d:1:wave');
});

test('campaign, free play and online accounts keep independent appearances', () => {
  const storage=new Map();
  globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  try {
    selectLookSlot(false,'1-f01-f01');
    selectLookSlot(true,'1-m11-m11');
    assert.equal(loadMyLook(),'1-m11-m11');
    saveMyLook('2-m11-m11-crest');
    selectLookSlot(false,'');
    assert.equal(loadMyLook(),'1-f01-f01');
    saveMyLook('2-f01-f01-crop');
    selectLookSlot(true,'');
    assert.equal(loadMyLook(),'2-m11-m11-crest');
    setLookFor('a','2-m01-m01-crop');
    setLookFor('b','2-f01-f01-wave');
    assert.equal(lookOf('a').cut,'crop');
    assert.equal(lookOf('b').cut,'wave');
    assert.equal(loadMyLook(),'2-m11-m11-crest');
  } finally { delete globalThis.localStorage; }
});

test('the room pins the login identity and permits only known cosmetic ids on that face', () => {
  for (const world of ['realistic','relaxed']) {
    const room=new Room(world,world,303);
    room.restore('p',{player:{ap:'1-f01-f01',nm:'Eva',world}},null,1,true);
    for (const cut of ['wave','m04','',{},'constructor']) {
      assert.ok(room.onState('p',{x:0,z:0,ap:'1-m04-m04',cut}));
      const packet=room.players.get('p').lastState;
      assert.equal(packet.ap,'1-f01-f01');
      assert.equal(withCut(packet.ap,packet.cut),cut==='wave'?'2-f01-f01-wave':'1-f01-f01');
    }
  }
});

test('COCO serves a complete HG actor and previews only on that instance',async t=>{
  register(new URL('./three-alias.mjs',import.meta.url));
  const { Scene, Texture } = await import('three');
  const { loadHG } = await import('../js/characters/hg.js');
  const { clearPeople, setPeopleReady } = await import('../js/characters/avatars.js');
  const { makeHuman } = await import('../js/characters/human.js');
  const { Salon } = await import('../js/palac/coco/service.js');
  const { location, floor } = await import('../js/palac/coco/staff.js');
  t.mock.method(globalThis,'fetch',async f=>new Response(readFileSync(new URL('../public/'+f,import.meta.url))));
  const entry = manifest.avatars.find(a=>a.id==='hg_owen');
  const av = await loadHG('assets/people/',entry,new Texture(),true);
  setPeopleReady(true);
  const actor = makeHuman(av,{uid:'customer'},{near:true});
  const player = {_cit:actor,pos:location(-1.51,3.98),y:floor};
  const salon = new Salon({scene:new Scene()});
  const doc = globalThis.document;
  t.after(()=>{
    globalThis.document=doc;
    salon.dispose();
    actor.dispose();
    clearPeople();
  });
  // The staff apron paints a wordmark on a canvas.
  globalThis.document={createElement:()=>({getContext:()=>({fillText(){}})})};
  assert.equal(av.ranges.head,undefined);
  // A partial bank with only uniforms has no fallback for the staff.
  av.kind='police';
  salon.step(1/60,player);
  assert.equal(salon.staff.length,0);
  av.kind='adult';
  salon.step(1/60,player);
  assert.equal(salon.staff.length,6);
  const barber = salon.nearest(player);
  assert.equal(barber.name,'Adam');
  const mesh = actor.parts.cluster;
  const { baseId } = await import('../js/identity.js');
  const host={available:()=>true,unavailable:t.mock.fn()};
  setLookFor(baseId(),'1-hg_unloaded-hg_unloaded');
  assert.ok(salon.use(player,host));
  setLookFor(baseId(),'');
  mesh.hgFace=g=>g;
  assert.ok(salon.use(player,host));
  delete mesh.hgFace;
  assert.equal(host.unavailable.mock.callCount(),2);
  assert.ok(!salon.visit);
  const original = av.geometry.index;
  for (const cut of Object.keys(cuts)) {
    actor.haircut(cut,true);
    const locks=actor.group.children.filter(m=>m.name===cuts[cut]);
    assert.equal(locks.length,1);
    assert.ok(locks[0].visible && locks[0].geometry.index.count>0);
    assert.equal(locks[0].skeleton,mesh.skeleton);
    assert.ok(mesh.hgCut(mesh.geometry).index.count<original.count);
    assert.equal(barber.actor.parts.cluster.hgCut,undefined);
    assert.equal(av.geometry.index,original);
    actor.haircut('');
    assert.equal(locks[0].parent,null);
    assert.equal(mesh.hgCut,null);
    assert.equal(mesh.geometry,av.geometry);
  }
});
