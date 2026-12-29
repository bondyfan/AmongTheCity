import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import { castFor, setCatalog } from '../js/characters/cast.js';
import { creatorLook, creatorOptions, decodeLook, defaultLook, describeLook, encodeLook, loadMyLook, lookCodeFor,
  lookOf, missingModel, newPlayerLook, sanitizeLook, saveMyLook, selectLookSlot, setLookFor,
  validLook, withCut } from '../js/characters/appearance.js';
import { parse, serialize } from '../js/savegame.js';
import { Room } from '../server-city/room.js';

const adult = {sex:'m',kind:'adult',tone:0,style:'casual'};
const old = [{...adult,id:'m01'},{...adult,id:'m03'}];
const hg = {...adult,hg:true,creator:true,build:'regular'};
const people = [{...hg,id:'hg_owen'},{...hg,id:'hg_ben',build:'broad'},{...hg,id:'hg_tara',sex:'f'}];
const owen = '1-hg_owen-hg_owen', tara = '1-hg_tara-hg_tara', legacy = '2-m03-m01-crest';
beforeEach(() => setCatalog([...old,...people]));

test('verified HG adults are complete identities, never heads or outfits', () => {
  const hidden = [{...hg,id:'hg_test',creator:undefined},{...hg,id:'hg_bad',creator:false},
    {...hg,id:'hg_npc',head:false},{...hg,id:'hg_role',kind:'police'},{...hg,id:'hg_kid',kind:'child'},
    {...adult,id:'hg_partial'},{...hg,id:'hg_1234567890'},{...hg,id:'hg_err',sex:null}];
  setCatalog([...people,...hidden,...old]);
  assert.deepEqual(creatorOptions(),{identities:people});
  for (const a of hidden) assert.equal(validLook('1-'+a.id+'-'+a.id),null);
  for (const uid of ['a','b','f','other']) {
    assert.ok(describeLook(defaultLook(uid)).body.hg);
    assert.equal(describeLook(newPlayerLook(uid)).sex,'m');
    assert.ok(describeLook(newPlayerLook(uid)).body.hg);
  }
  setCatalog([people[2]]);
  assert.equal(newPlayerLook('first'),tara);
  setCatalog([...old,...hidden]);
  assert.equal(newPlayerLook('first'),'');
  assert.match(defaultLook('peer'),/^1-m0[13]-m0[13]$/);
  setCatalog(hidden);
  assert.equal(newPlayerLook('first'),'');
  assert.equal(defaultLook('peer'),'');
});

test('only canonical HG codes can be imported, edited or confirmed in a creator', () => {
  const face=Array(50).fill(0);
  face[13]=2;
  for (const code of [owen,tara,'4-frank',encodeLook({body:'hg_owen',face}),
    encodeLook({body:'hg_owen',preset:'frank',face})]) {
    assert.equal(creatorLook(code),code);
  }
  for (const code of [legacy,'1-m01-m01','1-hg_owen-m01','1-m01-hg_owen','2-hg_owen-hg_owen-wave',
    '1-hg_missing-hg_missing',null,'','bad']) assert.equal(creatorLook(code),null);
  assert.equal(validLook(legacy),legacy);
  setCatalog(old);
  assert.equal(creatorLook('4-frank'),null);
  assert.equal(creatorLook(owen),null);
  assert.equal(validLook(legacy),legacy);
});

test('same tone never permits mixing HG with another rig, even before catalogue load', () => {
  for (const [sent,safe] of [['1-hg_ben-hg_owen',owen],['2-m01-hg_owen-wave',owen],
    ['2-hg_owen-hg_owen-crest',owen],['2-hg_ben-m01-wave','1-m01-m01']]) {
    setCatalog([]);
    assert.equal(sanitizeLook(sent),safe);
    setLookFor('remote',sent);
    setCatalog([...people,...old]);
    assert.equal(lookCodeFor('remote'),safe);
    assert.equal(validLook(sent),safe);
    assert.deepEqual(castFor({uid:'remote'},17,lookOf('remote')),{body:decodeLook(safe).body,head:null});
  }
  const different = {...adult,id:'other',family:'other'};
  const fixed = {...adult,id:'fixed',headSwap:false};
  setCatalog([...old,different,fixed]);
  assert.equal(validLook('1-m01-fixed'),'1-fixed-fixed');
  assert.equal(validLook('1-fixed-m01'),'1-m01-m01');
  assert.equal(validLook('1-other-m01'),'1-m01-m01');
  assert.deepEqual(creatorOptions().identities,[]);
  assert.equal(validLook(legacy),legacy);
});

test('saved mixed legacy head, haircut and HG identity survive scoped loads and temporary model loss', t => {
  const disk = new Map();
  globalThis.localStorage = {getItem:k => disk.get(k),setItem:(k,v) => disk.set(k,v),removeItem:k=>disk.delete(k)};
  t.after(() => { delete globalThis.localStorage; });
  selectLookSlot(false,legacy,k=>'owner:'+k);
  assert.equal(loadMyLook(),legacy);
  selectLookSlot(true,tara,k=>'owner:'+k);
  setCatalog(old);
  assert.equal(missingModel(loadMyLook()),true);
  setLookFor('lost',loadMyLook());
  assert.equal(validLook(tara),null);
  assert.ok(old.some(a => a.id === lookOf('lost').body));
  const saved = parse(serialize({v:3,look:lookCodeFor('lost'),money:404,played:50})).state;
  assert.equal(saved.look,tara);
  setCatalog([...people,...old]);
  assert.equal(missingModel(saved.look),false);
  assert.equal(encodeLook(lookOf('lost')),tara);
  assert.equal(saveMyLook(saved.look),tara);
  selectLookSlot(false,'',k=>'owner:'+k);
  assert.equal(loadMyLook(),legacy);
  assert.equal(describeLook(loadMyLook()).cut,'crest');
});

test('a pinned multiplayer HG face accepts only a known live haircut, never another head', () => {
  for (const world of ['realistic','relaxed']) {
    const room = new Room(world,world,303);
    room.restore('p',{player:{ap:owen,nm:'Player',world}},null,1,true);
    for (const cut of ['wave','crop','crest','',{},'constructor']) {
      assert.ok(room.onState('p',{x:0,z:0,ap:legacy,cut}));
      const packet = room.players.get('p').lastState;
      assert.equal(packet.ap,owen);
      const styled = withCut(packet.ap,packet.cut);
      const expected = ['wave','crop','crest'].includes(cut) ? {cut} : {};
      assert.deepEqual(decodeLook(styled),{...decodeLook(owen),...expected});
      assert.equal(creatorLook(styled),styled);
      assert.equal(withCut(styled,''),owen);
    }
  }
});

test('all offered identities in the local manifests fit the wire format', () => {
  const {avatars} = JSON.parse(readFileSync(new URL('../public/assets/people/manifest.json',import.meta.url)));
  const extra = new URL('../public/assets/people/hg/manifest.json',import.meta.url);
  if (existsSync(extra)) avatars.push(...JSON.parse(readFileSync(extra)).avatars);
  setCatalog(avatars);
  const approved = avatars.filter(a => a.hg && a.creator === true);
  assert.deepEqual(creatorOptions().identities,approved);
  for (const a of avatars.filter(a => a.hg)) {
    const code = encodeLook({body:a.id});
    assert.ok(code && code.length < 40);
    if (a.creator === true) assert.notEqual(a.head,false);
    assert.equal(validLook(code),a.creator === true ? code : null);
    assert.deepEqual(decodeLook(code),{head:a.id,body:a.id});
  }
});

test('portrait strands follow the selected mesh without modifying shared geometry', async () => {
  register(new URL('./three-alias.mjs',import.meta.url));
  const {BufferAttribute,BufferGeometry} = await import('three');
  const {portraitGeometry} = await import('../js/characters/portrait-detail.js');
  const g = new BufferGeometry();
  const positions = [], uv = [], indices = [];
  for (let i=0;i<8;i++) {
    positions.push(-.001,i*.005,0,.001,i*.005,0);
    uv.push(26500,55900,26500,55900);
    const k=2*i;
    if (i<7) indices.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  g.setIndex(indices);
  g.setAttribute('position',new BufferAttribute(new Float32Array(positions),3));
  g.setAttribute('uv',new BufferAttribute(new Uint16Array(uv),2,true));
  g.setAttribute('feature',new BufferAttribute(new Uint8Array(16).fill(2),1));
  g.userData.hgLevel=1;
  assert.equal(portraitGeometry(g),g);
  g.userData.hgLevel=0;
  const detail = portraitGeometry(g);
  assert.equal(detail,portraitGeometry(g));
  assert.deepEqual(detail.locks,[{start:0,count:42}]);
  assert.equal(detail.index,g.index);
  assert.equal(g.attributes.pbr,undefined);
  assert.equal(detail.attributes.pbr.getX(0),-1);
  assert.equal(detail.attributes.pbr.getX(1),1);
  assert.ok(detail.guides.every(Number.isFinite));
  assert.ok(Math.abs(detail.guides[0]-.001)<1e-8);
});

test('the portrait shares garment deformation without the city vertex interface', async () => {
  const {portraitLight} = await import('../js/characters/portrait-light.js');
  const {garmentVertexShader} = await import('../js/webgpu/garments.js');
  assert.match(portraitLight, /fn garmentPoint/);
  assert.match(portraitLight, /@vertex fn pose/);
  assert.doesNotMatch(portraitLight, /fn garmentVertex|\bVarying\b/);
  assert.match(garmentVertexShader, /@vertex fn garmentVertex/);
});
