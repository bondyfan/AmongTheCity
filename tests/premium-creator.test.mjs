import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import { setCatalog } from '../js/characters/cast.js';
import { creatorLook, creatorOptions, decodeLook, encodeLook, loadMyLook, saveMyLook,
  selectLookSlot, withCut } from '../js/characters/appearance.js';
import { neutralFace } from '../js/characters/face-code.js';
import { FREE_PRESETS, allowedChoice, freeIdentities, starterLook } from '../js/premium/creator/model.js';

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

test('eight fixed HG adults, four of each sex and all four builds and tones, with detail and morph assets', () => {
  const people = freeIdentities();
  assert.deepEqual(people.map(a=>a.id),FREE_PRESETS);
  assert.equal(new Set(FREE_PRESETS).size,8);
  for (const sex of ['m','f']) {
    const group = people.filter(a=>a.sex===sex);
    assert.equal(group.length,4);
    for (const key of ['build','tone']) assert.equal(new Set(group.map(a=>a[key])).size,4);
    for (const a of group) {
      for (const file of [a.file,a.detail,a.atlas]) assert.ok(existsSync(new URL('people/'+file,assets)),file);
      assert.ok(existsSync(new URL('creator/morph/'+a.id+'.bin',assets)));
      assert.ok(allowedChoice(base(a.id),null,false));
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
  assert.equal(starterLook('u',false),base('hg_petra'));
  assert.equal(allowedChoice(base('hg_owen'),null,false),false);
  setCatalog(hg.filter(a=>a.id==='hg_zoey'));
  assert.equal(starterLook('u',false),'');
  assert.equal(starterLook('u',true),base('hg_zoey'));
});

test('only exact unedited presets and this slot’s original are Free, including after expiry', () => {
  for (const {id} of creatorOptions().identities) {
    assert.equal(allowedChoice(base(id),null,false),FREE_PRESETS.includes(id));
    assert.equal(allowedChoice(base(id),null,true),true);
  }
  for (const value of ['4-frank',base('hg_zoey'),edited,styled,encodeLook({body:'hg_gwen',face}),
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
