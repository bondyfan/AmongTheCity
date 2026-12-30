import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {castFor, entry, setCatalog} from '../js/characters/cast.js';

const {avatars,named}=JSON.parse(readFileSync(new URL('../public/assets/people/manifest.json',import.meta.url)));
const roles=[
  ['welcome-kuba','m06','m','adult'],['welcome-tereza','f08','f','adult'],
  ['vasek','m07','m','adult'],['jarda','m16','m','adult'],['kupec','bm02','m','adult'],
  ['kolin-dcera','cf01','f','child'],['kolin-pruvodci','pi01','m','conductor'],
  ['welcome-patrol-1','pm03','m','police'],['welcome-patrol-2','pm06','m','police'],
];

test('named actors keep their own bodies on foot, in the car and on the train despite a player default',()=>{
  setCatalog(avatars,named);
  for (const [uid,id,sex,kind] of roles) {
    const other=sex==='m'?'f01':'m01';
    for (const look of [{uid},{uid,avatar:other},{uid,archetype:'m30',role:'police'}]) {
      const actual=castFor(look,37,{body:other,head:other});
      assert.deepEqual(actual,{body:id,head:null},uid);
      assert.equal(entry(id).sex,sex);
      assert.equal(entry(id).kind,kind);
    }
  }
  assert.equal(castFor({uid:'free-driver'},0,{body:'f01'}).body,'f01');
});

test('missing models or invalid named aliases cannot swap the sex or role of a scripted actor',()=>{
  for (const [uid,id,sex,kind] of roles) {
    const other=sex==='m'?'f01':'m01';
    const available=avatars.filter(a=>a.id!==id);
    setCatalog(available,{[uid]:other});
    const actual=castFor({uid},12,{body:other});
    if (available.some(a=>a.sex===sex && a.kind===kind)) {
      assert.equal(entry(actual.body).sex,sex);
      assert.equal(entry(actual.body).kind,kind);
    } else assert.equal(actual,null);
    setCatalog(available.filter(a=>a.sex!==sex));
    assert.equal(castFor({uid,avatar:other},12,{body:other}),null);
  }
});
